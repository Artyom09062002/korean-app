/**
 * Короткие звуки игры: верно, ошибка, шаг пройден, новый уровень.
 * Синтезируются на лету через Web Audio, файлов нет. Если звук недоступен, игра просто молчит.
 */
type Tone = { f: number; at: number; len: number; type?: OscillatorType; gain?: number };

const SOUNDS: Record<string, Tone[]> = {
  ok: [
    { f: 660, at: 0, len: 0.09 },
    { f: 990, at: 0.08, len: 0.14 },
  ],
  bad: [{ f: 196, at: 0, len: 0.2, type: 'triangle', gain: 0.16 }],
  tap: [{ f: 520, at: 0, len: 0.05, gain: 0.08 }],
  combo: [
    { f: 784, at: 0, len: 0.08 },
    { f: 988, at: 0.07, len: 0.08 },
    { f: 1319, at: 0.14, len: 0.16 },
  ],
  win: [
    { f: 523, at: 0, len: 0.12 },
    { f: 659, at: 0.11, len: 0.12 },
    { f: 784, at: 0.22, len: 0.12 },
    { f: 1047, at: 0.33, len: 0.3 },
  ],
  level: [
    { f: 523, at: 0, len: 0.1 },
    { f: 784, at: 0.1, len: 0.1 },
    { f: 1047, at: 0.2, len: 0.1 },
    { f: 1319, at: 0.3, len: 0.1 },
    { f: 1568, at: 0.4, len: 0.35 },
  ],
};

export type Sfx = keyof typeof SOUNDS;

let ctx: AudioContext | null = null;
let enabled = true;

export function setSfxEnabled(on: boolean): void {
  enabled = on;
}

export function sfx(name: Sfx): void {
  if (!enabled) return;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime + 0.01;
    for (const tone of SOUNDS[name] ?? []) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const peak = tone.gain ?? 0.12;
      osc.type = tone.type ?? 'sine';
      osc.frequency.value = tone.f;
      gain.gain.setValueAtTime(0.0001, t0 + tone.at);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + tone.at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.at + tone.len);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + tone.at);
      osc.stop(t0 + tone.at + tone.len + 0.02);
    }
  } catch {
    // звук не обязателен
  }
}
