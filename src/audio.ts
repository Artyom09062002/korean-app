import { hashText, normalizeText } from './hash';

/**
 * Озвучка. Если для фразы есть готовый файл audio/<хеш>.mp3,
 * играет файл. Иначе говорит встроенным корейским голосом устройства.
 */
export type Speaker = 'me' | 'partner';
let fileIndex: Set<string> | null = null;
let voice: SpeechSynthesisVoice | null = null;
let current: HTMLAudioElement | null = null;
let userRate = 1;
let finishScene: (() => void) | null = null;
let currentUtterance: SpeechSynthesisUtterance | null = null;

const SYNTH_RATE: Record<string, number> = { '1': 0.9, '0.75': 0.7, '0.5': 0.5 };

export function setUserRate(rate: number): void {
  userRate = rate;
}

async function loadIndex(): Promise<Set<string>> {
  if (fileIndex) return fileIndex;
  try {
    const res = await fetch('audio/index.json');
    const data: unknown = res.ok ? await res.json() : [];
    fileIndex = new Set(Array.isArray(data) ? (data as string[]) : []);
  } catch {
    fileIndex = new Set();
  }
  return fileIndex;
}

function clipPath(index: Set<string> | null, text: string, speaker?: Speaker) {
  const hash = hashText(text);
  if (!index?.has(hash)) return undefined;
  const name = speaker && index.has(hash + '-' + speaker) ? hash + '-' + speaker : hash;
  return `audio/${name}.mp3`;
}

export async function lineFile(text: string, speaker: Speaker) {
  return clipPath(await loadIndex(),text,speaker);
}

function pickVoice(): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === 'undefined') return null;
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('ko'));
  if (!voices.length) return null;
  const score = (v: SpeechSynthesisVoice) =>
    (/(premium|enhanced|улучш)/i.test(v.name) ? 4 : 0) + (/yuna|유나|sora|소라/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  return [...voices].sort((a, b) => score(b) - score(a))[0];
}

export function initAudio(): void {
  void loadIndex();
  if (typeof speechSynthesis === 'undefined') return;
  voice = pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', () => {
    voice = pickVoice();
  });
}

export function voiceInfo(): { supported: boolean; name: string | null } {
  if (typeof speechSynthesis === 'undefined') return { supported: false, name: null };
  voice = voice ?? pickVoice();
  return { supported: true, name: voice?.name ?? null };
}

export function stopSpeaking(): void {
  finishScene?.();
  stopClip();
}

function stopClip(): void {
  if (currentUtterance) {
    currentUtterance.onend = currentUtterance.onerror = null;
    currentUtterance = null;
  }
  if (current) {
    current.onended = null;
    current.onerror = null;
    current.pause();
  }
  current = null;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

function synth(text: string, rate: number, onEnd?: () => void, onError?: () => void): void {
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
    (onError ?? onEnd)?.();
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ko-KR';
  voice = voice ?? pickVoice();
  if (voice) u.voice = voice;
  u.rate = SYNTH_RATE[String(rate)] ?? 0.9;
  currentUtterance = u;
  const finish = (done?: () => void) => {
    if (currentUtterance !== u) return;
    currentUtterance = null;
    done?.();
  };
  u.onend = () => finish(onEnd);
  u.onerror = () => finish(onError ?? onEnd);
  try {
    speechSynthesis.speak(u);
  } catch {
    finish(onError ?? onEnd);
  }
}

/** Произнести корейский текст. rate: 1, 0.75 или 0.5; по умолчанию скорость из настроек */
export function speak(text: string, rate?: number, onEnd?: () => void, speaker?: Speaker, onError?: () => void): void {
  finishScene?.();
  playClip(text, rate, onEnd, speaker, onError);
}

function playClip(text: string, rate?: number, onEnd?: () => void, speaker?: Speaker, onError?: () => void): void {
  const clean = normalizeText(text);
  if (!clean) {
    onEnd?.();
    return;
  }
  const r = rate ?? userRate;
  stopClip();
  const path = clipPath(fileIndex,clean,speaker);
  if (path) {
    const audio = new Audio(path);
    audio.playbackRate = r;
    current = audio;
    audio.onended = () => {
      if (current !== audio) return;
      current = null;
      audio.onended = audio.onerror = null;
      onEnd?.();
    };
    const fallback = () => {
      if (current !== audio) return;
      current = null;
      audio.onended = audio.onerror = null;
      synth(clean, r, onEnd, onError);
    };
    audio.onerror = fallback;
    audio.play().catch(fallback);
    return;
  }
  synth(clean, r, onEnd, onError);
}

/** Произнести реплики по очереди; возвращает функцию остановки */
export function speakAll(lines: (string | { ko: string; who: string })[], onLine?: (i: number) => void, onDone?: () => void): () => void {
  stopSpeaking();
  let timer: number | undefined;
  const finish = () => {
    if (finishScene !== finish) return;
    finishScene = null;
    window.clearTimeout(timer);
    onDone?.();
  };
  finishScene = finish;
  const step = (i: number) => {
    if (finishScene !== finish) return;
    if (i >= lines.length) return finish();
    onLine?.(i);
    const line = lines[i];
    const speaker = typeof line === 'string' ? undefined : line.who === 'me' ? 'me' : 'partner';
    playClip(
      typeof line === 'string' ? line : line.ko,
      undefined,
      () => {
        timer = window.setTimeout(() => step(i + 1), 280);
      },
      speaker
    );
  };
  step(0);
  return () => {
    if (finishScene === finish) stopSpeaking();
  };
}
