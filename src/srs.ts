import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs';
import { HANGUL_UNIT, STEP_BY_ID, WORDS } from './content';
import { db, getSession, startOfDay, type CardRow, type LogRow, type StepRow } from './db';

// Долгосрочный режим FSRS: без «шагов заучивания» внутри дня, интервалы в целых днях.
// Короткие повторы внутри занятия делает сам урок (ошибки возвращаются в конец шага).
const scheduler = fsrs(generatorParameters({ request_retention: 0.9, enable_fuzz: true, enable_short_term: false, maximum_interval: 365 }));

export { Rating };
export type { Grade };

type Stored = Omit<Card, 'due' | 'last_review'> & { due: string; last_review?: string };

function revive(json: string): Card {
  const c = JSON.parse(json) as Stored;
  return { ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined } as Card;
}

function toRow(ko: string, unit: string, card: Card, added: number): CardRow {
  return {
    ko,
    unit,
    due: startOfDay(card.due.getTime()),
    added,
    reps: card.reps,
    lapses: card.lapses,
    stability: card.stability,
    fsrs: JSON.stringify(card),
  };
}

/** Чистая функция: новая строка карточки после оценки */
export function schedule(row: CardRow | undefined, ko: string, unit: string, grade: Grade, now: number): CardRow {
  const at = new Date(now);
  const card = row ? revive(row.fsrs) : createEmptyCard(at);
  const next = scheduler.next(card, at, grade).card;
  return toRow(ko, unit, next, row?.added ?? now);
}

/** Когда карточка вернётся при каждой из оценок */
export function preview(row: CardRow, now: number): Record<number, number> {
  const out: Record<number, number> = {};
  for (const g of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[]) {
    out[g] = schedule(row, row.ko, row.unit, g, now).due;
  }
  return out;
}

export async function rate(ko: string, grade: Grade, src: LogRow['src'], now = Date.now()): Promise<CardRow> {
  const row = await db.cards.get(ko);
  const unit = row?.unit ?? WORDS.get(ko)?.unit ?? 'h';
  const next = schedule(row, ko, unit, grade, now);
  await db.transaction('rw', [db.cards, db.log], async () => {
    await db.cards.put(next);
    await db.log.add({ ts: now, ko, rating: grade, src });
  });
  return next;
}

/**
 * Новые слова шага уходят в карточки, первое повторение всегда завтра.
 * FSRS после оценки «с трудом» назначил бы два дня, для самого первого повторения это поздно,
 * поэтому срок сдвигается на завтра. Слово, в котором ошиблись, получает оценку «не вспомнил».
 */
export async function introduce(kos: string[], missed: Set<string>, now = Date.now()): Promise<number> {
  let added = 0;
  const tomorrow = startOfDay(startOfDay(now) + 36 * 3_600_000);
  for (const ko of kos) {
    const word = WORDS.get(ko);
    if (!word) continue;
    const existing = await db.cards.get(ko);
    if (existing) continue;
    const grade = missed.has(ko) ? Rating.Again : Rating.Hard;
    const row = schedule(undefined, ko, word.unit, grade, now);
    if (row.due > tomorrow) {
      const card = JSON.parse(row.fsrs) as Stored;
      card.due = new Date(tomorrow).toISOString();
      card.scheduled_days = 1;
      row.due = tomorrow;
      row.fsrs = JSON.stringify(card);
    }
    await db.transaction('rw', [db.cards, db.log], async () => {
      await db.cards.put(row);
      await db.log.add({ ts: now, ko, rating: grade, src: 'intro' });
    });
    added += 1;
  }
  return added;
}

/** Проверка старого слова внутри урока: верный ответ засчитывается только если карточке пора */
export async function touch(ko: string, ok: boolean, now = Date.now()): Promise<void> {
  const row = await db.cards.get(ko);
  if (!row) return;
  if (!ok) await rate(ko, Rating.Again, 'step', now);
  else if (row.due <= now) await rate(ko, Rating.Good, 'step', now);
}

export async function dueCards(now = Date.now()): Promise<CardRow[]> {
  return db.cards.where('due').belowOrEqual(now).sortBy('due');
}

export async function dueCount(now = Date.now()): Promise<number> {
  return db.cards.where('due').belowOrEqual(now).count();
}

/** В какую сторону спрашивать: сначала узнавание, потом попеременно с припоминанием */
export function direction(row: CardRow): 'kr' | 'rk' {
  return row.reps >= 2 && row.reps % 2 === 0 ? 'rk' : 'kr';
}

export function humanDue(due: number, now: number): string {
  const days = Math.round((startOfDay(due) - startOfDay(now)) / 86_400_000);
  if (days <= 0) return 'сегодня';
  if (days === 1) return 'завтра';
  if (days < 7) return `через ${days} дн.`;
  if (days < 30) return `через ${Math.round(days / 7)} нед.`;
  if (days < 365) return `через ${Math.round(days / 30)} мес.`;
  return 'через год';
}

/** Сколько слов из пропущенного блока хангыля приходит в карточки за один день */
export const SEED_PER_DAY = 12;

/** Слова блока хангыля, которые не вводятся заново ни в одной теме */
export function hangulOnlyWords(): string[] {
  return [...WORDS.values()].filter((w) => w.unit === 'h').map((w) => w.ko);
}

/**
 * Пропуск блока хангыля для тех, кто уже читает: все его шаги отмечаются пройденными.
 * Слова из уроков чтения по желанию уходят в карточки как новые, порциями по SEED_PER_DAY в день,
 * чтобы не свалиться на повторение разом.
 */
export async function skipHangul(withWords: boolean, now = Date.now()): Promise<{ steps: number; words: number }> {
  const done = new Set(await db.steps.where('unit').equals('h').primaryKeys());
  const rows: StepRow[] = HANGUL_UNIT.steps
    .filter((s) => !done.has(s.id))
    .map((s) => ({ id: s.id, unit: 'h', doneAt: now, correct: 0, total: 0, skipped: true }));
  const seeds: CardRow[] = [];
  if (withWords) {
    const have = new Set((await db.cards.toCollection().primaryKeys()) as string[]);
    const day0 = startOfDay(now);
    for (const ko of hangulOnlyWords()) {
      if (have.has(ko)) continue;
      const due = startOfDay(day0 + Math.floor(seeds.length / SEED_PER_DAY) * 86_400_000 + 12 * 3_600_000);
      seeds.push(toRow(ko, 'h', createEmptyCard(new Date(due)), now));
    }
  }
  const session = await getSession();
  const dropSession = session ? STEP_BY_ID.get(session.stepId)?.unit === 'h' : false;
  await db.transaction('rw', [db.steps, db.cards, db.kv], async () => {
    if (rows.length) await db.steps.bulkPut(rows);
    if (seeds.length) await db.cards.bulkPut(seeds);
    if (dropSession) await db.kv.delete('session');
  });
  return { steps: rows.length, words: seeds.length };
}

/** Возвращает пропущенные уроки хангыля в очередь. Карточки и пройденные уроки не трогает. */
export async function restoreHangul(): Promise<number> {
  const ids = await db.steps.where('unit').equals('h').filter((r) => r.skipped === true).primaryKeys();
  await db.steps.bulkDelete(ids);
  return ids.length;
}
