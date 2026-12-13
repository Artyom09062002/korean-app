import { hashText, normalizeText } from './hash';

/**
 * Озвучка. Если для фразы есть готовый файл audio/<хеш>.mp3 (их делает OpenAI на следующем этапе),
 * играет файл. Иначе говорит встроенным корейским голосом устройства.
 */
let fileIndex: Set<string> | null = null;
let voice: SpeechSynthesisVoice | null = null;
let current: HTMLAudioElement | null = null;
let userRate = 1;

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
  current?.pause();
  current = null;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

function synth(text: string, rate: number, onEnd?: () => void): void {
  if (typeof speechSynthesis === 'undefined') {
    onEnd?.();
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ko-KR';
  voice = voice ?? pickVoice();
  if (voice) u.voice = voice;
  u.rate = SYNTH_RATE[String(rate)] ?? 0.9;
  if (onEnd) {
    u.onend = onEnd;
    u.onerror = onEnd;
  }
  speechSynthesis.speak(u);
}

/** Произнести корейский текст. rate: 1, 0.75 или 0.5; по умолчанию скорость из настроек */
export function speak(text: string, rate?: number, onEnd?: () => void): void {
  const clean = normalizeText(text);
  if (!clean) {
    onEnd?.();
    return;
  }
  const r = rate ?? userRate;
  stopSpeaking();
  const hash = hashText(clean);
  if (fileIndex?.has(hash)) {
    const audio = new Audio(`audio/${hash}.mp3`);
    audio.playbackRate = r;
    current = audio;
    if (onEnd) audio.onended = onEnd;
    audio.play().catch(() => synth(clean, r, onEnd));
    return;
  }
  synth(clean, r, onEnd);
}

/** Произнести реплики по очереди; возвращает функцию остановки */
export function speakAll(lines: string[], onLine?: (i: number) => void, onDone?: () => void): () => void {
  let stopped = false;
  const step = (i: number) => {
    if (stopped) return;
    if (i >= lines.length) {
      onDone?.();
      return;
    }
    onLine?.(i);
    speak(lines[i], undefined, () => window.setTimeout(() => step(i + 1), 350));
  };
  step(0);
  return () => {
    stopped = true;
    stopSpeaking();
  };
}
