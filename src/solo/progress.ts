import { db, kvGet, kvSet } from '../db';
import { scenes, type Scene, type Track } from './course';

export const languageKey = 'solo.language';
export const progressKey = (track: Track) => 'solo.progress.' + track;
export const clipId = (scene: Scene, i: number) => scene.id + '-' + i;
export const clipUrl = (track: Track, id: string) => 'solo/' + track + '-' + id + '.mp3';
export type Result = 'heard' | 'hint' | 'miss';
export type Progress = {
  results: Record<string, Result>;
  watched: string[];
};
export const empty: Progress = {results: {}, watched: []};
export const clips = scenes.flatMap(scene => scene.lines.map((line, i) => ({
  scene, line, id: clipId(scene, i), index: i,
})));

export function choices<T>(answers: T[]) {
  const list = [...answers];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function readProgress(raw: unknown): Progress {
  const p = raw as Partial<Progress> | null;
  const results: Progress['results'] = {};
  for (const { id } of clips) {
    const v = p?.results?.[id];
    if (v === 'heard' || v === 'hint' || v === 'miss') results[id] = v;
  }
  return { results, watched: Array.isArray(p?.watched) ? p.watched.filter(v => typeof v === 'string') : [] };
}

export function reviewFor(p: Progress) {
  return clips.filter(({id}) => p.results[id] === 'miss' || p.results[id] === 'hint');
}
export function countDone(p: Progress, scene: Scene) {
  return scene.lines.filter((_, i) => p.results[clipId(scene, i)]).length;
}
export function nextScene(p: Progress) {
  return scenes.find(s => countDone(p, s) < s.lines.length);
}

type Change = { id: string; result: Result } | { grade: string };
export function save(track: Track, change: Change) {
  const key = progressKey(track);
  return db.transaction('rw', db.kv, async () => {
    const p = readProgress(await kvGet(key, empty));
    if ('id' in change) p.results[change.id] = change.result;
    else if (p.watched.includes(change.grade)) p.watched = p.watched.filter(g => g !== change.grade);
    else p.watched.push(change.grade);
    await kvSet(key, p);
  });
}
