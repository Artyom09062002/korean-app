import { ROADMAP, RULES, TOPIC_UNITS, hasContent } from './content';
import { db, dayKey, startOfDay, streakOf, type StepRow } from './db';

/**
 * Игровой слой: очки, уровни, звёзды, серия верных ответов, достижения, рекорды мини-игр.
 * Всё хранится одной записью kv['game'], поэтому попадает в резервную копию без изменений схемы.
 * Правила намеренно простые и чистые (без обращения к базе), чтобы их можно было проверять тестами.
 */

export type GameState = {
  v: 1;
  /** все очки за всё время */
  xp: number;
  /** очки по дням: ключ дня → очки */
  byDay: Record<string, number>;
  /** текущая серия верных ответов подряд (живёт между шагами и днями) */
  combo: number;
  bestCombo: number;
  /** открытые достижения: id → время */
  unlocked: Record<string, number>;
  /** рекорды игр: спринт и слух в верных ответах, пары в миллисекундах (0 = ещё не играли) */
  records: { sprint: number; pairs: number; listen: number };
  counts: { reviews: number; cleared: number; sprints: number; pairs: number; listens: number; night: number; early: number; comeback: number };
};

export const EMPTY_GAME: GameState = {
  v: 1,
  xp: 0,
  byDay: {},
  combo: 0,
  bestCombo: 0,
  unlocked: {},
  records: { sprint: 0, pairs: 0, listen: 0 },
  counts: { reviews: 0, cleared: 0, sprints: 0, pairs: 0, listens: 0, night: 0, early: 0, comeback: 0 },
};

const clone = (g: GameState): GameState => ({
  ...EMPTY_GAME,
  ...g,
  byDay: { ...g.byDay },
  unlocked: { ...g.unlocked },
  records: { ...EMPTY_GAME.records, ...g.records },
  counts: { ...EMPTY_GAME.counts, ...g.counts },
});

// ---------- уровни ----------

/** Звания по уровням: русское название и корейское слово */
export const RANKS: { from: number; ru: string; ko: string }[] = [
  { from: 1, ru: 'Турист', ko: '여행자' },
  { from: 3, ru: 'Новичок', ko: '초보자' },
  { from: 6, ru: 'Сосед', ko: '이웃' },
  { from: 10, ru: 'Постоянный гость', ko: '단골' },
  { from: 15, ru: 'Знаток', ko: '고수' },
  { from: 20, ru: 'Сеулец', ko: '서울 사람' },
  { from: 30, ru: 'Местный', ko: '현지인' },
];

/** Сколько всего очков нужно, чтобы получить уровень. Каждый следующий уровень дороже на 20 очков. */
export function xpToReach(level: number): number {
  const n = Math.max(0, level - 1);
  return 40 * n + 10 * n * (n - 1);
}

export type LevelInfo = { level: number; into: number; need: number; rank: { from: number; ru: string; ko: string } };

export function levelOf(xp: number): LevelInfo {
  let level = 1;
  while (xpToReach(level + 1) <= xp) level += 1;
  const base = xpToReach(level);
  const rank = [...RANKS].reverse().find((r) => level >= r.from) ?? RANKS[0];
  return { level, into: xp - base, need: xpToReach(level + 1) - base, rank };
}

// ---------- очки и звёзды ----------

export const TOPIC_BONUS = 20;
export const COMBO_EVERY = 5;
export const COMBO_XP = 2;
export const CLEAR_BONUS = 5;

/** Звёзды за шаг: три без ошибок, две от 80% с первой попытки, иначе одна */
export function starsOf(correct: number, total: number): 1 | 2 | 3 {
  if (total <= 0 || correct >= total) return 3;
  return correct / total >= 0.8 ? 2 : 1;
}

/** Очки за шаг: 10 за сам шаг, по одному за ответ с первой попытки, ещё 5 за шаг без ошибок. Повтор шага даёт 3. */
export function stepXp(firstTry: number, exercises: number, replay: boolean): number {
  if (replay) return 3;
  return 10 + firstTry + (exercises > 0 && firstTry >= exercises ? 5 : 0);
}

/** Очки за спринт и за слух: одно очко за два верных ответа, не больше 15 за раунд */
export const quizXp = (score: number) => Math.min(15, Math.ceil(score / 2));
export const PAIRS_XP = 5;

// ---------- достижения ----------

export type Stats = {
  steps: number;
  topics: number;
  survival: boolean;
  district: boolean;
  words: number;
  strong: number;
  rules: number;
  streak: number;
  days: number;
  level: number;
  perfect: number;
  stars: number;
  reviews: number;
  cleared: number;
  bestCombo: number;
  sprint: number;
  pairs: number;
  listen: number;
  night: number;
  early: number;
  comeback: number;
  bestDay: number;
};

export type Achievement = {
  id: string;
  group: string;
  emoji: string;
  title: string;
  text: string;
  /** [сейчас, цель]: достижение открыто, когда первое число дошло до второго */
  progress: (s: Stats) => [number, number];
};

const flag = (on: boolean): [number, number] => [on ? 1 : 0, 1];
const upTo = (value: number, goal: number): [number, number] => [Math.min(value, goal), goal];

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'step-1', group: 'Путь', emoji: '👣', title: 'Первый шаг', text: 'Пройти первый шаг.', progress: (s) => upTo(s.steps, 1) },
  { id: 'step-10', group: 'Путь', emoji: '🚶', title: 'Десять шагов', text: 'Пройти 10 шагов.', progress: (s) => upTo(s.steps, 10) },
  { id: 'step-50', group: 'Путь', emoji: '🏃', title: 'Полсотни шагов', text: 'Пройти 50 шагов.', progress: (s) => upTo(s.steps, 50) },
  { id: 'step-150', group: 'Путь', emoji: '🏅', title: 'Марафонец', text: 'Пройти 150 шагов.', progress: (s) => upTo(s.steps, 150) },
  { id: 'topic-1', group: 'Путь', emoji: '🏠', title: 'Первая тема', text: 'Пройти тему целиком.', progress: (s) => upTo(s.topics, 1) },
  { id: 'topic-5', group: 'Путь', emoji: '🏘️', title: 'Пять тем', text: 'Пройти 5 тем.', progress: (s) => upTo(s.topics, 5) },
  { id: 'survival', group: 'Путь', emoji: '🧭', title: 'Набор выживания', text: 'Пройти все темы первой необходимости.', progress: (s) => flag(s.survival) },
  { id: 'district', group: 'Путь', emoji: '🏙️', title: 'Свой район', text: 'Пройти все 22 темы первого района.', progress: (s) => flag(s.district) },

  { id: 'words-50', group: 'Слова', emoji: '🌱', title: 'Первые 50 слов', text: 'Собрать 50 слов в карточках.', progress: (s) => upTo(s.words, 50) },
  { id: 'words-200', group: 'Слова', emoji: '🌿', title: 'Двести слов', text: 'Собрать 200 слов в карточках.', progress: (s) => upTo(s.words, 200) },
  { id: 'words-500', group: 'Слова', emoji: '🌳', title: 'Пятьсот слов', text: 'Собрать 500 слов в карточках.', progress: (s) => upTo(s.words, 500) },
  { id: 'words-1000', group: 'Слова', emoji: '🌲', title: 'Тысяча слов', text: 'Собрать 1000 слов в карточках.', progress: (s) => upTo(s.words, 1000) },
  { id: 'strong-50', group: 'Слова', emoji: '🧠', title: 'Долгая память', text: '50 слов помнятся дольше трёх недель.', progress: (s) => upTo(s.strong, 50) },
  { id: 'review-100', group: 'Слова', emoji: '🔁', title: 'Сто повторений', text: 'Повторить карточки 100 раз.', progress: (s) => upTo(s.reviews, 100) },
  { id: 'review-1000', group: 'Слова', emoji: '♻️', title: 'Тысяча повторений', text: 'Повторить карточки 1000 раз.', progress: (s) => upTo(s.reviews, 1000) },
  { id: 'cleared', group: 'Слова', emoji: '🧹', title: 'Чистый стол', text: 'Повторить все слова, которые ждали, до последнего.', progress: (s) => upTo(s.cleared, 1) },

  { id: 'rules-10', group: 'Грамматика', emoji: '📐', title: 'Десять правил', text: 'Пройти 10 правил грамматики.', progress: (s) => upTo(s.rules, 10) },
  { id: 'rules-30', group: 'Грамматика', emoji: '📚', title: 'Тридцать правил', text: 'Пройти 30 правил грамматики.', progress: (s) => upTo(s.rules, 30) },
  { id: 'rules-60', group: 'Грамматика', emoji: '🎓', title: 'Шестьдесят правил', text: 'Пройти 60 правил грамматики.', progress: (s) => upTo(s.rules, 60) },

  { id: 'streak-3', group: 'Ритм', emoji: '🔥', title: 'Три дня подряд', text: 'Заниматься 3 дня подряд.', progress: (s) => upTo(s.streak, 3) },
  { id: 'streak-7', group: 'Ритм', emoji: '📅', title: 'Неделя подряд', text: 'Заниматься 7 дней подряд.', progress: (s) => upTo(s.streak, 7) },
  { id: 'streak-30', group: 'Ритм', emoji: '🗓️', title: 'Месяц подряд', text: 'Заниматься 30 дней подряд.', progress: (s) => upTo(s.streak, 30) },
  { id: 'streak-100', group: 'Ритм', emoji: '💯', title: 'Сто дней', text: 'Заниматься 100 дней подряд.', progress: (s) => upTo(s.streak, 100) },
  { id: 'night', group: 'Ритм', emoji: '🦉', title: 'Сова', text: 'Пройти шаг после одиннадцати вечера.', progress: (s) => upTo(s.night, 1) },
  { id: 'early', group: 'Ритм', emoji: '🐦', title: 'Жаворонок', text: 'Пройти шаг до семи утра.', progress: (s) => upTo(s.early, 1) },
  { id: 'comeback', group: 'Ритм', emoji: '🚪', title: 'С возвращением', text: 'Вернуться к занятиям после перерыва в неделю или больше.', progress: (s) => upTo(s.comeback, 1) },

  { id: 'perfect-1', group: 'Точность', emoji: '⭐', title: 'Без единой ошибки', text: 'Пройти шаг на три звезды.', progress: (s) => upTo(s.perfect, 1) },
  { id: 'perfect-10', group: 'Точность', emoji: '🎯', title: 'Снайпер', text: 'Пройти 10 шагов на три звезды.', progress: (s) => upTo(s.perfect, 10) },
  { id: 'perfect-50', group: 'Точность', emoji: '💎', title: 'Ювелир', text: 'Пройти 50 шагов на три звезды.', progress: (s) => upTo(s.perfect, 50) },
  { id: 'combo-10', group: 'Точность', emoji: '⚡', title: 'Десять подряд', text: 'Дать 10 верных ответов подряд.', progress: (s) => upTo(s.bestCombo, 10) },
  { id: 'combo-30', group: 'Точность', emoji: '🌩️', title: 'Тридцать подряд', text: 'Дать 30 верных ответов подряд.', progress: (s) => upTo(s.bestCombo, 30) },

  { id: 'sprint-15', group: 'Игры', emoji: '⏱️', title: 'Спринтер', text: 'Набрать 15 верных ответов в спринте.', progress: (s) => upTo(s.sprint, 15) },
  { id: 'sprint-25', group: 'Игры', emoji: '🚀', title: 'Молния', text: 'Набрать 25 верных ответов в спринте.', progress: (s) => upTo(s.sprint, 25) },
  { id: 'pairs-fast', group: 'Игры', emoji: '🃏', title: 'Ловкие руки', text: 'Найти шесть пар быстрее 20 секунд.', progress: (s) => flag(s.pairs > 0 && s.pairs <= 20_000) },
  { id: 'listen-10', group: 'Игры', emoji: '👂', title: 'Абсолютный слух', text: 'Узнать на слух 10 слов из 10.', progress: (s) => upTo(s.listen, 10) },

  { id: 'level-5', group: 'Уровни', emoji: '🥉', title: 'Пятый уровень', text: 'Дойти до уровня 5.', progress: (s) => upTo(s.level, 5) },
  { id: 'level-10', group: 'Уровни', emoji: '🥈', title: 'Десятый уровень', text: 'Дойти до уровня 10.', progress: (s) => upTo(s.level, 10) },
  { id: 'level-20', group: 'Уровни', emoji: '🥇', title: 'Двадцатый уровень', text: 'Дойти до уровня 20.', progress: (s) => upTo(s.level, 20) },
  { id: 'level-30', group: 'Уровни', emoji: '👑', title: 'Местный', text: 'Дойти до уровня 30.', progress: (s) => upTo(s.level, 30) },
];

export const isUnlocked = (a: Achievement, s: Stats) => {
  const [value, goal] = a.progress(s);
  return value >= goal;
};

/** Какие достижения выполнены, но ещё не записаны */
export function newlyUnlocked(game: GameState, stats: Stats): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !game.unlocked[a.id] && isUnlocked(a, stats));
}

// ---------- чистые изменения состояния ----------

/** Начислить очки: в общий счёт и в счёт дня */
export function addXp(game: GameState, amount: number, now: number): GameState {
  if (amount <= 0) return game;
  const next = clone(game);
  const key = dayKey(now);
  next.xp += amount;
  next.byDay[key] = (next.byDay[key] ?? 0) + amount;
  return next;
}

/** Ответ в упражнении: серия растёт или обнуляется; каждые пять подряд дают бонус */
export function applyCombo(game: GameState, ok: boolean, now: number): { game: GameState; bonus: number } {
  const next = clone(game);
  if (!ok) {
    next.combo = 0;
    return { game: next, bonus: 0 };
  }
  next.combo += 1;
  next.bestCombo = Math.max(next.bestCombo, next.combo);
  const bonus = next.combo % COMBO_EVERY === 0 ? COMBO_XP : 0;
  return { game: addXp(next, bonus, now), bonus };
}

/** Перерыв в неделю и больше перед сегодняшним занятием */
export function isComeback(days: Record<string, number>, now: number): boolean {
  const today = dayKey(now);
  if (days[today]) return false;
  const last = Object.keys(days).filter((k) => days[k] > 0 && k < today).sort().at(-1);
  if (!last) return false;
  const [y, m, d] = last.split('-').map(Number);
  const gap = Math.round((startOfDay(now) - new Date(y, m - 1, d).getTime()) / 86_400_000);
  return gap >= 8;
}

/** Стартовое состояние по уже пройденным шагам: чтобы очки не начинались с нуля у того, кто уже занимался */
export function backfill(steps: StepRow[], reviews: number): GameState {
  let game = clone(EMPTY_GAME);
  for (const r of steps) {
    if (r.skipped) continue;
    game = addXp(game, stepXp(r.correct, r.total, false), r.doneAt);
  }
  game.counts.reviews = reviews;
  return game;
}

// ---------- работа с базой ----------

async function readGame(): Promise<GameState | null> {
  const row = await db.kv.get('game');
  return row ? clone(row.v as GameState) : null;
}

/** Все числа для достижений из уже прочитанных данных. Чистая функция: её зовут и база, и экран «Достижения». */
export function computeStats(game: GameState, rows: readonly StepRow[], cards: readonly { stability: number }[], days: Record<string, number>, now: number): Stats {
  const all = new Set(rows.map((r) => r.id));
  const real = rows.filter((r) => !r.skipped);
  const realIds = new Set(real.map((r) => r.id));
  const complete = (n: number) => {
    const u = hasContent(n);
    return Boolean(u && u.steps.every((s) => all.has(s.id)));
  };
  const first = ROADMAP.filter((r) => r.priority === 1);
  const part1 = ROADMAP.filter((r) => r.part === 1);
  return {
    steps: real.length,
    topics: TOPIC_UNITS.filter((u) => u.steps.every((s) => all.has(s.id))).length,
    survival: first.length > 0 && first.every((r) => complete(r.n)),
    district: part1.length > 0 && part1.every((r) => complete(r.n)),
    words: cards.length,
    strong: cards.filter((c) => c.stability >= 21).length,
    rules: [...RULES.values()].filter((r) => realIds.has(r.stepId)).length,
    streak: streakOf(days, now),
    days: Object.keys(days).length,
    level: levelOf(game.xp).level,
    perfect: real.filter((r) => r.total > 0 && r.correct >= r.total).length,
    stars: real.reduce((n, r) => n + starsOf(r.correct, r.total), 0),
    reviews: game.counts.reviews,
    cleared: game.counts.cleared,
    bestCombo: game.bestCombo,
    sprint: game.records.sprint,
    pairs: game.records.pairs,
    listen: game.records.listen,
    night: game.counts.night,
    early: game.counts.early,
    comeback: game.counts.comeback,
    bestDay: Math.max(0, ...Object.values(game.byDay)),
  };
}

export async function collectStats(game: GameState, now = Date.now()): Promise<Stats> {
  const [rows, cards, daysRow] = await Promise.all([db.steps.toArray(), db.cards.toArray(), db.kv.get('days')]);
  return computeStats(game, rows, cards, (daysRow?.v ?? {}) as Record<string, number>, now);
}

/** Создаёт игровую запись при первом запуске новой версии. Достижения за уже сделанное открываются молча. */
export async function ensureGame(now = Date.now()): Promise<GameState> {
  const existing = await readGame();
  if (existing) return existing;
  const [steps, log] = await Promise.all([db.steps.toArray(), db.log.toArray()]);
  const game = backfill(steps, log.filter((r) => r.src === 'review').length);
  const stats = await collectStats(game, now);
  for (const a of newlyUnlocked(game, stats)) game.unlocked[a.id] = now;
  await db.kv.put({ k: 'game', v: game });
  return game;
}

export type Award = {
  gained: number;
  xp: number;
  level: LevelInfo;
  levelUp: boolean;
  unlocked: Achievement[];
  combo: number;
  /** побит личный рекорд игры */
  record: boolean;
};

type Change = { game: GameState; gained: number; record?: boolean };

/** Одно изменение игрового состояния: читает, применяет чистую функцию, пишет, при необходимости проверяет достижения */
async function commit(change: (g: GameState, days: Record<string, number>) => Change, now: number, check: boolean): Promise<Award> {
  const before = await ensureGame(now);
  const days = ((await db.kv.get('days'))?.v ?? {}) as Record<string, number>;
  const res = change(before, days);
  let game = res.game;
  await db.kv.put({ k: 'game', v: game });
  let unlocked: Achievement[] = [];
  if (check) {
    unlocked = newlyUnlocked(game, await collectStats(game, now));
    if (unlocked.length) {
      game = clone(game);
      for (const a of unlocked) game.unlocked[a.id] = now;
      await db.kv.put({ k: 'game', v: game });
    }
  }
  const level = levelOf(game.xp);
  return { gained: res.gained, xp: game.xp, level, levelUp: level.level > levelOf(before.xp).level, unlocked, combo: game.combo, record: Boolean(res.record) };
}

/**
 * Шаг пройден. Вызывать после записи шага в базу, но до markActive:
 * так достижения видят новый шаг, а «возвращение после перерыва» ещё видит старый календарь.
 */
export function awardStep(p: { firstTry: number; exercises: number; replay: boolean; topicBonus: boolean }, now = Date.now()): Promise<Award> {
  return commit(
    (g, days) => {
      const gained = stepXp(p.firstTry, p.exercises, p.replay) + (p.topicBonus ? TOPIC_BONUS : 0);
      const game = addXp(g, gained, now);
      const hour = new Date(now).getHours();
      if (hour >= 23 || hour < 4) game.counts.night += 1;
      else if (hour < 7) game.counts.early += 1;
      if (isComeback(days, now)) game.counts.comeback += 1;
      return { game, gained };
    },
    now,
    true,
  );
}

/** Ответ в упражнении урока: считает серию верных ответов */
export function awardAnswer(ok: boolean, now = Date.now()): Promise<Award> {
  return commit(
    (g) => {
      const res = applyCombo(g, ok, now);
      return { game: res.game, gained: res.bonus };
    },
    now,
    false,
  );
}

/** Одна карточка повторена: одно очко */
export function awardReview(now = Date.now()): Promise<Award> {
  return commit(
    (g, days) => {
      const game = addXp(g, 1, now);
      game.counts.reviews += 1;
      if (isComeback(days, now)) game.counts.comeback += 1;
      return { game, gained: 1 };
    },
    now,
    false,
  );
}

/** Повторение закончено: бонус, если не осталось слов, которые ждут */
export function awardReviewDone(cleared: boolean, now = Date.now()): Promise<Award> {
  return commit(
    (g) => {
      if (!cleared) return { game: g, gained: 0 };
      const game = addXp(g, CLEAR_BONUS, now);
      game.counts.cleared += 1;
      return { game, gained: CLEAR_BONUS };
    },
    now,
    true,
  );
}

export type GameResult = { kind: 'sprint'; score: number } | { kind: 'listen'; score: number } | { kind: 'pairs'; ms: number };

/** Раунд мини-игры закончен */
export function awardGame(r: GameResult, now = Date.now()): Promise<Award> {
  return commit(
    (g) => {
      if (r.kind === 'pairs') {
        const game = addXp(g, PAIRS_XP, now);
        game.counts.pairs += 1;
        const record = game.records.pairs === 0 || r.ms < game.records.pairs;
        if (record) game.records.pairs = r.ms;
        return { game, gained: PAIRS_XP, record };
      }
      const gained = quizXp(r.score);
      const game = gained > 0 ? addXp(g, gained, now) : clone(g);
      if (r.kind === 'sprint') game.counts.sprints += 1;
      else game.counts.listens += 1;
      const record = r.score > game.records[r.kind];
      if (record) game.records[r.kind] = r.score;
      return { game, gained, record };
    },
    now,
    true,
  );
}
