import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { hashText, normalizeText } from '../src/hash';
import { GRAMMAR_VERBS, TOPIC_UNITS } from '../src/content';
import { speak, speakAll, stopSpeaking } from '../src/audio';
import { generate, realtime, speech, mp3 } from '../scripts/generate-audio.mjs';

const read = async (path) => JSON.parse(await readFile(path, 'utf8'));
const manifest = await read('handoff/assets-manifest.json');
const { audio, images, scenes, badges } = manifest;
const dirs = [];
const temp = async () => {
  const d = await mkdtemp(join(tmpdir(), 'hangul-'));
  dirs.push(d);
  return d;
};
afterEach(async () => {
  stopSpeaking();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe('медиа уроков', () => {
  it('для каждого слова, диалога и достижения из списка есть WebP нужного размера', async () => {
    const list = [...images, ...scenes, ...badges];
    const names = await read('public/img/index.json');
    expect([images.length, scenes.length, badges.length]).toEqual([463, 44, 39]);
    expect(list.map((x) => x.file.slice(4, -5)).sort()).toEqual(names);
    expect(new Set(names).size).toBe(list.length);
    for (const item of list) {
      const meta = await sharp('public/' + item.file).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.width + 'x' + meta.height, item.file).toBe(item.size);
    }
  }, 20000);
  it('синхронизирует файлы с хешами и размечает все диалоги по ролям', () => {
    const rows = new Map(audio.map((row) => [row.file, row]));
    expect(rows.size).toBe(audio.length);
    for (const row of audio) {
      expect(row.file).toBe('audio/' + hashText(row.text) + '.mp3');
      expect(row.readAs || row.text).not.toMatch(/[а-яёa-z0-9]/i);
    }
    for (const u of TOPIC_UNITS) {
      const clips = [
        ...u.words.flatMap((w) => [w.ko, w.ex?.[0]].filter(Boolean)),
        ...u.grammar.flatMap((g) => g.examples.map((e) => e[0])),
        ...u.phrasebook.map((r) => r[0]),
      ];
      for (const text of clips) expect(rows.has('audio/' + hashText(text) + '.mp3'), text).toBe(true);
      for (const d of u.dialogues)
        for (const line of d.lines) expect(['me', 'partner']).toContain(rows.get('audio/' + hashText(line.ko) + '.mp3')?.speaker);
    }
  });
  it('весь курс, варианты обеих ролей и формы глаголов воспроизводятся из готовых MP3', async () => {
    const rows = [...audio, ...manifest.variants];
    const files = new Set(rows.map((r) => r.file.slice(6, -4)));
    const index = await read('public/audio/index.json');
    const catalog = await read('public/audio/offline.json');
    expect([...files].sort()).toEqual(index);
    expect(files.size).toBe(rows.length);
    expect(catalog.reduce((n, s) => n + s.count, 0)).toBe(files.size);
    for (const pack of catalog) {
      const subset = index.filter((id) => id + '.mp3' >= pack.first && id + '.mp3' <= pack.last);
      expect(subset).toHaveLength(pack.count);
    }
    for (const group of GRAMMAR_VERBS.groups)
      for (const row of group.rows) for (const form of row.f) expect(files.has(hashText(form)), form).toBe(true);
    const byRole = new Set(rows.filter((r) => r.speaker).map((r) => r.text + '|' + r.speaker));
    for (const unit of TOPIC_UNITS)
      for (const scene of unit.dialogues)
        for (const line of scene.lines)
          expect(byRole.has(normalizeText(line.ko) + '|' + (line.who === 'me' ? 'me' : 'partner')), line.ko).toBe(true);
    for (const row of rows) {
      const buf = await readFile('public/' + row.file);
      expect(mp3(buf), row.file).toBe(true);
    }
  }, 30000);
  it('отдельное слово останавливает сцену даже во время паузы между репликами', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        constructor(text) {
          this.text = text;
        }
      }
    );
    const spoken = [];
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], cancel: () => {}, speak: (u) => spoken.push(u) });
    const done = vi.fn();
    speakAll(['네', '아니요'], undefined, done);
    spoken[0].onend();
    speak('차');
    vi.advanceTimersByTime(1000);
    expect(spoken.map((s) => s.text)).toEqual(['네', '차']);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe('генератор озвучки без реальных запросов', () => {
  const sample = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(600)]);
  it('проверяет план без записи, затем соблюдает лимит и продолжает с нужного файла', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const dir = await temp();
    const rows = audio.slice(0, 3);
    const synth = vi.fn().mockResolvedValue(sample);
    expect(await generate(rows, dir, { dry: true, synth })).toMatchObject({ pending: 3, saved: 0 });
    expect(await readdir(dir)).toEqual([]);
    expect(synth).not.toHaveBeenCalled();
    expect(await generate(rows, dir, { synth, limit: 1 })).toMatchObject({ pending: 2, saved: 1 });
    expect(await generate(rows, dir, { synth })).toMatchObject({ ready: 1, pending: 0, saved: 2 });
    expect(synth).toHaveBeenCalledTimes(3);
    expect((await readdir(join(dir, 'audio'))).every((s) => s.endsWith('.mp3'))).toBe(true);
  });
  it('повторяет временную ошибку, но останавливается при отказе в доступе', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const dir = await temp(),
      pause = vi.fn();
    const synth = vi.fn().mockRejectedValueOnce({ status: 429 }).mockResolvedValueOnce(sample).mockRejectedValue({ status: 401 });
    await expect(generate(audio.slice(0, 3), dir, { synth, pause })).rejects.toMatchObject({ status: 401 });
    expect(synth).toHaveBeenCalledTimes(3);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(await readdir(join(dir, 'audio'))).toHaveLength(1);
  });
  it('отклоняет неверный путь и смешанный русский текст до отправки', async () => {
    const synth = vi.fn(),
      dir = await temp();
    await expect(generate([{ ...audio[0], file: 'audio/other.mp3' }], dir, { synth })).rejects.toThrow('манифест');
    const text = '네 (да)';
    await expect(generate([{ text, file: 'audio/' + hashText(text) + '.mp3' }], dir, { synth })).rejects.toThrow('манифест');
    expect(synth).not.toHaveBeenCalled();
  });
  it('сохраняет нормальную скорость и различает голоса в Speech API', async () => {
    const f = vi.fn().mockImplementation(async () => new Response(sample));
    vi.stubGlobal('fetch', f);
    for (const speaker of ['partner', 'me']) await speech({ text: '2호선', readAs: '이호선', speaker }, 'test-only');
    const calls = f.mock.calls.map(([, opts]) => JSON.parse(opts.body));
    expect(calls[0]).toMatchObject({ input: '이호선', speed: 1, response_format: 'mp3' });
    expect(calls[0].voice).not.toBe(calls[1].voice);
  });
  it('собирает поток Realtime и отбрасывает изменённый текст', async () => {
    let transcript = '안녕!';
    const events = [];
    class MockSocket extends EventEmitter {
      constructor() {
        super();
        queueMicrotask(() => this.event({ type: 'session.created' }));
      }
      event(o) {
        this.emit('message', JSON.stringify(o));
      }
      close() {}
      send(data) {
        const e = JSON.parse(data);
        events.push(e);
        if (e.type === 'session.update') this.event({ type: 'session.updated' });
        if (e.type === 'response.create') {
          this.event({ type: 'response.output_audio.delta', delta: Buffer.from('pcm').toString('base64') });
          this.event({ type: 'response.output_audio_transcript.done', transcript });
          this.event({ type: 'response.done', response: { status: 'completed' } });
        }
      }
    }
    const row = { text: '안녕', speaker: 'me' };
    expect((await realtime(row, 'test-only', MockSocket)).toString()).toBe('pcm');
    expect(events[0].session.audio.output.voice).toBe('cedar');
    expect(events[1].item.content[0].text).toBe(row.text);
    transcript = '다른 말';
    await expect(realtime(row, 'test-only', MockSocket)).rejects.toThrow('отличается');
  });
});
