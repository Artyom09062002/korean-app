import { distinctMeaning, shuffle, type Rnd } from './engine';
import type { Word } from './types';

/** Вопросы для мини-игр. Чистые функции: слова приходят снаружи, случайность подменяется в тестах. */

export type Quiz = { ko: string; ru: string; options: string[]; answer: number };

/** Сколько слов нужно в карточках, чтобы игры открылись */
export const MIN_POOL = 8;
export const SPRINT_MS = 60_000;
export const SPRINT_PENALTY_MS = 3_000;
export const PAIRS_N = 6;
export const PAIRS_PENALTY_MS = 2_000;
export const LISTEN_N = 10;

function pick<T>(list: readonly T[], rnd: Rnd): T {
  return list[Math.floor(rnd() * list.length)];
}

/**
 * Вопрос с четырьмя вариантами. mode 'ru': варианты на русском (спринт),
 * mode 'ko': варианты на корейском (игра на слух). Варианты не повторяются по тексту.
 */
export function makeQuiz(pool: readonly Word[], mode: 'ru' | 'ko', rnd: Rnd = Math.random, avoid?: string): Quiz {
  const candidates = pool.length > 1 ? pool.filter((w) => w.ko !== avoid) : pool;
  const target = pick(candidates, rnd);
  const face = (w: Word) => (mode === 'ru' ? w.ru : w.ko);
  const seen = new Set([face(target)]);
  const wrong: string[] = [];
  for (const w of shuffle(pool, rnd)) {
    if (wrong.length === 3) break;
    if (w.ko === target.ko || seen.has(face(w)) || (mode === 'ru' && !distinctMeaning(w.ko, target.ko))) continue;
    seen.add(face(w));
    wrong.push(face(w));
  }
  const options = shuffle([face(target), ...wrong], rnd);
  return { ko: target.ko, ru: target.ru, options, answer: options.indexOf(face(target)) };
}

/** Набор пар «слово и перевод» без одинаковых переводов */
export function makePairs(pool: readonly Word[], n: number, rnd: Rnd = Math.random): [string, string][] {
  const out: [string, string][] = [];
  const seen = new Set<string>();
  for (const w of shuffle(pool, rnd)) {
    if (out.length === n) break;
    if (seen.has(w.ru) || out.some(([ko]) => !distinctMeaning(ko, w.ko))) continue;
    seen.add(w.ru);
    out.push([w.ko, w.ru]);
  }
  return out;
}

/** Секунды с одной цифрой после запятой: 23,4 с */
export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace('.', ',')} с`;
}
