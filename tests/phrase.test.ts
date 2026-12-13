import { describe, expect, it } from 'vitest';
import { frameMs, pauseMs, Phrase } from '../src/phrase';

// Синус с заданной амплитудой на каждом 20-миллисекундном участке.
function feed(detector: Phrase, ms: number, amplitude = 0, rate = 16000) {
  const chunk = Float32Array.from({ length: (rate * frameMs) / 1000 }, (_, i) => amplitude * Math.sin((i * 2 * Math.PI * 250) / rate));
  let state;
  for (let i = 0; i < ms; i += frameMs) {
    state = detector.push(chunk);
    if (state === 'finished' || state === 'quiet' || state === 'limit') break;
  }
  return state;
}

describe('Пауза в разговоре', () => {
  it('15 секунд тишины и отдельный щелчок не запускают отправку', () => {
    const p = new Phrase();
    expect(feed(p, 4000)).toBe('waiting');
    expect(feed(p, 40, 0.4)).toBe('waiting');
    expect(feed(p, 10960)).toBe('quiet');
  });

  it('привыкает к фону, отличает фразу и даёт время вспомнить второе слово', () => {
    const p = new Phrase();
    expect(feed(p, 1200, 0.009)).toBe('waiting');
    expect(feed(p, 400, 0.09)).toBe('hearing');
    expect(feed(p, pauseMs - frameMs, 0.009)).toBe('hearing');
    expect(feed(p, 280, 0.06)).toBe('hearing');
    expect(feed(p, pauseMs, 0.009)).toBe('finished');
  });

  it('сохраняет тихое начало короткого ответа', () => {
    const p = new Phrase();
    feed(p, 200, 0.001);
    expect(feed(p, 100, 0.007)).toBe('hearing');
    expect(feed(p, pauseMs)).toBe('finished');
  });

  it('не отправляет длинную непрерывную запись', () => {
    const p = new Phrase();
    feed(p, 100, 0.001);
    expect(feed(p, 20000, 0.08)).toBe('limit');
  });

  it.each([16000, 44100, 48000])('записывает PCM16 на %i Гц без длинной тишины по краям', async (rate) => {
    const p = new Phrase();
    feed(p, 8000, 0, rate);
    feed(p, 480, 0.1, rate);
    expect(feed(p, pauseMs, 0, rate)).toBe('finished');
    const clip = p.audio(rate);
    expect(clip.type).toBe('audio/wav');
    const data = new DataView(await clip.arrayBuffer());
    expect(new TextDecoder().decode(new Uint8Array(data.buffer, 0, 4))).toEqual('RIFF');
    expect(data.getUint32(4, true)).toBe(clip.size - 8);
    expect(data.getUint16(22, true)).toBe(1);
    expect(data.getUint32(24, true)).toBe(rate);
    expect(data.getUint16(34, true)).toBe(16);
    expect(data.getUint32(40, true)).toBe(clip.size - 44);
    expect((clip.size - 44) / rate / 2).toBeCloseTo(1);
  });
});

it('в режиме длинных пауз ждёт 2,5 секунды после последнего слова', () => {
  const p = new Phrase(2500);
  expect(feed(p, 200, 0.09)).toBe('hearing');
  expect(feed(p, 2000)).toBe('hearing');
  expect(feed(p, 300, 0.06)).toBe('hearing');
  expect(feed(p, 2480)).toBe('hearing');
  expect(feed(p, 20)).toBe('finished');
});
