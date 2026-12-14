import { readFileSync } from 'node:fs';
import { beforeEach, expect, it } from 'vitest';
import { exportBackup, importBackup, kvGet, resetAll } from '../src/db';
import { ranks, scenes, type Track } from '../src/solo/course';
import { choices, clips, clipUrl, countDone, empty, nextScene, progressKey, readProgress, reviewFor, save } from '../src/solo/progress';

beforeEach(resetAll);
async function read(track: Track) {
  return readProgress(await kvGet(progressKey(track), empty));
}

it('содержит 12 сцен, у каждой реплики есть разбор, два MP3 и три разных ответа', () => {
  expect(ranks.map(r => r.grade)).toEqual(['E','D','C','B','A','S']);
  expect(scenes).toHaveLength(12);
  expect(scenes.every(s => s.lines.length === 3)).toBe(true);
  expect(new Set(clips.map(c => c.id)).size).toBe(36);
  for (const {id,line} of clips) {
    expect(new Set(line.answers).size).toBe(3);
    expect(choices(line.answers).sort()).toEqual([...line.answers].sort());
    expect(line.kana).toMatch(/[ぁ-んァ-ン]/);
    for (const t of ['ko','ja'] as const) {
      expect(line[t].length).toBeGreaterThan(1);
      expect(line.tip[t].length).toBeGreaterThan(10);
      const audio = readFileSync('public/' + clipUrl(t,id));
      expect(audio.length).toBeGreaterThan(3000);
      expect([audio[0],audio[1]&224]).toEqual([255,224]);
    }
  }
});

it('возвращает подсказки и ошибки до правильного ответа без текста', async () => {
  const ids = clips.slice(0,3).map(c => c.id);
  await Promise.all((['heard','hint','miss'] as const).map((result,i) => save('ko',{id:ids[i],result})));
  const first = await read('ko');
  expect(countDone(first,scenes[0])).toBe(3);
  expect(nextScene(first)).toBe(scenes[1]);
  expect(reviewFor(first).map(c => c.id)).toEqual(ids.slice(1));
  await save('ko',{id:ids[1],result:'heard'});
  expect(reviewFor(await read('ko')).map(c => c.id)).toEqual([ids[2]]);
  expect(await read('ja')).toEqual(empty);
});

it('восстанавливает языки и задания на серии независимо из общей копии', async () => {
  await save('ja',{grade:'E'});
  await save('ko',{id:clips[0].id,result:'heard'});
  const data = await exportBackup();
  await resetAll();
  await importBackup(data);
  expect((await read('ja')).watched).toEqual(['E']);
  expect((await read('ko')).watched).toEqual([]);
  expect(countDone(await read('ko'),scenes[0])).toBe(1);
  expect(countDone(await read('ja'),scenes[0])).toBe(0);
  await save('ja',{grade:'E'});
  expect(await read('ja')).toEqual(empty);
  expect(readProgress({results:{bad:'heard'},watched:null})).toEqual(empty);
});
