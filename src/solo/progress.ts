import { db, kvGet, kvSet } from '../db';
import { scenes } from './course';

export const progressKey = 'solo.video.v1';
export type Result = 'heard' | 'hint' | 'miss';
export type Progress = Record<string, Result>;
export const clips = scenes.flatMap(scene => scene.lines.map((line, i) => ({
  scene, line, id: scene.id + '-' + i, index: i,
})));
export type Clip = typeof clips[number];
export function choices<T>(answers: T[]) {
  const list = [...answers];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
export function readProgress(raw: unknown): Progress {
  const results: Progress = {};
  for (const { id } of clips) {
    const v = (raw as Progress | null)?.[id];
    if (v === 'heard' || v === 'hint' || v === 'miss') results[id] = v;
  }
  return results;
}
export function reviewFor(p: Progress) {
  return clips.filter(({id}) => p[id] === 'miss' || p[id] === 'hint');
}
export function save(id:string, result: Result) {
  return db.transaction('rw', db.kv, async () => {
    const p = readProgress(await kvGet(progressKey, {}));
    p[id] = result;
    await kvSet(progressKey, p);
  });
}

// Keep a random round on one video instead of switching sources on every question.
export function raid() {
  const scene = choices(scenes)[0];
  return choices(clips.filter(c=>c.scene===scene)).slice(0,6);
}
