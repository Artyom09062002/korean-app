import { lineFile, speak, stopSpeaking } from './audio';
import { waitForLine, type Mode, type Round } from './rehearsal';

export type Stage = 'partner' | 'your-turn' | 'example' | 'repeat';
export type Position = { idx: number; stage: Stage; duration?: number };

// Вся серия использует один аудиоконтекст, открытый прямо нажатием на старт.
// Запросы к микрофону и распознавателю для этого режима не требуются.
export function playRound(
  round: Round,
  mode: Mode,
  rate: number,
  from: number,
  change: (where: Position) => void,
  complete: () => void,
  fail: () => void
) {
  const signal = new AbortController();
  let ctx: AudioContext | undefined;
  let timer: number | undefined;
  let slow: HTMLAudioElement | undefined;
  let serial = 0;
  let stopped = false;
  let source: AudioBufferSourceNode | undefined;
  try {
    if (typeof AudioContext !== 'undefined') {
      ctx = new AudioContext();
      void ctx.resume().catch(() => {});
    }
  } catch {
    ctx = undefined;
  }
  const stop = () => {
    if (stopped) return;
    stopped = true;
    signal.abort();
    if (slow) {
      slow.onended = slow.onerror = null;
      slow.pause();
      slow = undefined;
    }
    window.clearTimeout(timer);
    if (source) {
      source.onended = null;
      source.stop();
    }
    void ctx?.close().catch(() => {});
    stopSpeaking();
  };
  const later = (f: () => void, ms: number) => {
    timer = window.setTimeout(() => {
      if (!stopped) f();
    }, ms);
  };
  const finish = () => {
    if (!stopped) {
      stop();
      complete();
    }
  };
  function step(idx: number) {
    if (stopped) return;
    const line = round.scene.lines[idx];
    if (!line) {
      finish();
      return;
    }
    const mine = line.who === 'me';
    const wait = waitForLine(line.ko, rate);
    function play() {
      if (stopped) return;
      const seq = ++serial;
      change({ idx, stage: mine ? 'example' : 'partner' });
      const after = () => {
        if (stopped || seq !== serial) return;
        ++serial;
        source = undefined;
        window.clearTimeout(timer);
        if (mine && mode === 'headphones') {
          change({ idx, stage: 'repeat', duration: wait });
          later(() => step(idx + 1), wait);
        } else later(() => step(idx + 1), mine ? 650 : 350);
      };
      const error = () => {
        if (!stopped && seq === serial) {
          stop();
          fail();
        }
      };
      const speaker = mine ? 'me' : 'partner';
      const fallback = () => {
        if (stopped || seq !== serial) return;
        window.clearTimeout(timer);
        later(error, 30000);
        speak(line.ko, rate, after, speaker, error);
      };
      if (!ctx) {
        fallback();
        return;
      }
      const audio = ctx;
      later(error, 30000);
      void (async () => {
        const file = await lineFile(line.ko, speaker);
        if (!file || stopped) return fallback();
        // Для медленной речи медиапроигрыватель сохраняет высоту голоса.
        // Если браузер блокирует запуск, продолжаем через открытый аудиоконтекст.
        if (rate !== 1 && typeof Audio !== 'undefined') {
          const element = (slow ??= new Audio());
          element.src = file;
          element.preservesPitch = true;
          element.playbackRate = rate;
          element.onended = after;
          element.onerror = fallback;
          try {
            await element.play();
            return;
          } catch {
            element.onended = element.onerror = null;
            if (stopped || seq !== serial) return;
          }
        }
        const response = await fetch(file, { signal: signal.signal });
        if (!response.ok) return fallback();
        const buffer = await audio.decodeAudioData(await response.arrayBuffer());
        if (stopped) return;
        if (audio.state !== 'running') return fallback();
        source = audio.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = rate;
        source.connect(audio.destination);
        source.onended = after;
        source.start();
      })().catch(fallback);
    }
    if (mine && mode !== 'headphones') {
      change({ idx, stage: 'your-turn', duration: wait });
      later(play, wait);
    } else play();
  }
  step(from);
  return stop;
}
