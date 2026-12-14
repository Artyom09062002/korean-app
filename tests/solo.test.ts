import { beforeEach, expect, it } from 'vitest';
import { exportBackup, importBackup, kvGet, kvSet, resetAll } from '../src/db';
import { bounds, scenes } from '../src/solo/course';
import { choices, clips, progressKey, readProgress, reviewFor, save } from '../src/solo/progress';
import { parseSubtitles, translationFor } from '../src/solo/subtitles';

beforeEach(resetAll);
const read = async () => readProgress(await kvGet(progressKey, {}));
it('36 реплик привязаны к видео, с разбором и разными ответами', () => {
  expect(new Set(clips.map(c=>c.id)).size).toBe(36);
  for (const {scene,line,index} of clips) {
    expect(scene.video).toMatch(/^[a-zA-Z0-9_-]{11}$/);
    expect(line.ko).toMatch(/[가-힣]/);
    expect(line.tip.length).toBeGreaterThan(10);
    expect(line.end).toBeGreaterThan(line.start);
    expect(line.start).toBeGreaterThanOrEqual(scene.lines[index-1]?.end ?? 0);
    const answers = [line.ru,...line.alternatives];
    expect(new Set(answers).size).toBe(3);
    expect(choices(answers).sort()).toEqual([...answers].sort());
    expect(bounds(line,true).endSeconds).toBeGreaterThan(bounds(line).endSeconds);
  }
  expect(bounds(scenes[0].lines[0]).startSeconds).toBe(0);
});
it('отдельный прогресс по видео и очередь для ошибок и подсказок', async () => {
  const ids = clips.slice(0,3).map(c=>c.id);
  await Promise.all((['heard','miss','hint'] as const).map((r,i)=>save(ids[i],r)));
  expect(reviewFor(await read()).map(c=>c.id)).toEqual(ids.slice(1));
  await save(ids[1],'heard');
  expect(reviewFor(await read()).map(c=>c.id)).toEqual([ids[2]]);
  expect(readProgress({stale:'heard'})).toEqual({});
});
it('сохраняет старые результаты отдельно и переносит новые в копии', async () => {
  await kvSet('solo.progress.ko',{results:{'gate-0':'heard'}});
  expect(await read()).toEqual({});
  await save(clips[0].id,'heard');
  const backup=await exportBackup();
  await resetAll();
  await importBackup(backup);
  expect((await read())[clips[0].id]).toBe('heard');
  expect(await kvGet('solo.progress.ko',null)).toBeTruthy();
});
it('читает SRT, VTT, пропускает неверные метки и сопоставляет переводы по времени',()=>{
  const ko=parseSubtitles('\ufeff1\r\n00:00:01,050 --> 00:00:02,650\r\n<i>안녕!</i>\r\n\r\n2\r\n00:00:05,000 --> 00:00:04,000\r\nНет');
  const ru=parseSubtitles('WEBVTT\n\n00:00.300 --> 00:01.200\nДо\n\n00:01.200 --> 00:02.900 align:start\nПривет\nдруг!');
  expect(ko).toEqual([{text:'안녕!',start:1.05,end:2.65}]);
  expect(translationFor(ko[0],ru)).toBe('Привет друг!');
  expect(translationFor(ko[0],[])).toBe('');
});
