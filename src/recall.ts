import { WORDS } from './content';
import { db, kvGet, kvSet, startOfDay, markActive } from './db';
import { hashText } from './hash';
import type { Item } from './types';

export const RECALL = 'practice.phrases.v1';
export type Origin = 'lesson' | 'chat' | 'scene';
export type Target = { unit: string; ko: string; ru: string; origin: Origin };
export type ReviewLine = Target & { id: string; due: number; level: number };
const intervals = [1, 3, 7, 14, 30];

export function afterDays(now: number, days: number): number {
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function validTarget(ko: unknown, ru: unknown): boolean {
  return (
    typeof ko === 'string' &&
    typeof ru === 'string' &&
    ko.length <= 350 &&
    ru.length <= 450 &&
    /[가-힣]/.test(ko) &&
    !/[а-яё_]/i.test(ko) &&
    /[а-яё]/i.test(ru) &&
    !/sk-[a-z0-9_-]{16,}/i.test(ko + ru)
  );
}

// В хранилище попадает образец, а не введённый учеником текст или список вариантов.
export function fromLesson(item: Item, unit: string): Target | undefined {
  if (unit === 'h' || (item.k !== 'choice' && item.k !== 'build') || item.retry) return;
  const make = (ko: string, ru: string): Target | undefined => (validTarget(ko, ru) ? { ko, ru, unit, origin: 'lesson' } : undefined);
  if (item.k === 'build') return make(item.answer.join(' '), item.ru);
  const { stem, options, answer, word } = item;
  if (word) {
    const w = WORDS.get(word);
    if (w) return w.ex ? make(...w.ex) : make(word, w.ru);
  }
  const right = options[answer];
  if (stem.s === 'gap') return make(stem.q.replace(/_+/, right), stem.ru);
  if (stem.s === 'chat') return make(right, stem.saidRu + ' ' + item.prompt);
  if (stem.s === 'listen' || stem.s === 'ko') return make(stem.ko, right);
  if (stem.s === 'sign') return make(stem.sign, right);
  if (item.koOptions && !/[가-힣]/.test(item.prompt)) return make(right, item.prompt);
}

export function linesOf(value: unknown): ReviewLine[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (q) =>
      q &&
      typeof q.unit === 'string' &&
      typeof q.id === 'string' &&
      ['lesson', 'chat', 'scene'].includes(q.origin) &&
      validTarget(q.ko, q.ru) &&
      Number.isFinite(q.due) &&
      Number.isInteger(q.level) &&
      q.level >= 0 &&
      q.level < intervals.length
  );
}
export const targetId = (ko: string) => hashText(ko.normalize('NFC').replace(/[\s\p{P}]/gu, ''));
export function remember(target: Target, now = Date.now()) {
  return db.transaction('rw', db.kv, async () => {
    const { unit, origin } = target;
    const ko = target.ko.trim(),
      ru = target.ru.trim();
    if (!validTarget(ko, ru)) throw Error('Нет образца для повтора');
    const list = linesOf(await kvGet(RECALL, []));
    const id = targetId(ko);
    const i = list.findIndex((q) => q.id === id);
    const due = afterDays(now, 1);
    const item = { id, unit, ko, ru, origin, due, level: 0 };
    if (i < 0) list.push(item);
    else if (origin === 'lesson') {
      list[i] = { ...list[i], due: Math.min(list[i].due, due), level: 0 };
    } else list[i] = item;
    await kvSet(RECALL, list);
  });
}

export function selectSet(list: ReviewLine[], now: number): ReviewLine[] {
  const due = list.filter((q) => q.due <= now).sort((a, b) => a.due - b.due);
  const batch = due.slice(0, 3);
  const other = due.find((q) => q.origin !== batch[0]?.origin);
  if (other && !batch.some((q) => q.origin === other.origin)) batch[2] = other;
  return batch;
}

export function rateLine(id: string, recalled: boolean, now = Date.now()) {
  return db.transaction('rw', db.kv, async () => {
    const list = linesOf(await kvGet(RECALL, []));
    const row = list.find((q) => q.id === id);
    if (!row || row.due > now) return;
    row.level = recalled ? Math.min(row.level + 1, intervals.length - 1) : 0;
    row.due = afterDays(now, intervals[row.level]);
    await kvSet(RECALL, list);
    await markActive(now);
  });
}
export function forgetLine(id: string) {
  return db.transaction('rw', db.kv, async () => {
    await kvSet(
      RECALL,
      linesOf(await kvGet(RECALL, [])).filter((q) => q.id !== id)
    );
  });
}

// Подсказки для новой беседы берутся только из опубликованных упражнений курса.
export async function focusPhrases(unit: string) {
  const list = linesOf(await kvGet(RECALL, []));
  return list
    .filter((q) => q.unit === unit && q.origin === 'lesson' && q.level < 2)
    .sort((a, b) => a.due - b.due)
    .slice(0, 3)
    .map((q) => q.ko);
}
