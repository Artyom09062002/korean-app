import Dexie, { type EntityTable } from 'dexie';
import type { Session } from './types';

export type StepRow = { id: string; unit: string; doneAt: number; correct: number; total: number; /** шаг не пройден, а пропущен (блок хангыля) */ skipped?: boolean };
export type CardRow = {
  ko: string;
  unit: string;
  /** начало дня (местное время), когда карточку пора повторять */
  due: number;
  added: number;
  reps: number;
  lapses: number;
  /** устойчивость памяти в днях по FSRS */
  stability: number;
  /** состояние карточки ts-fsrs в виде JSON */
  fsrs: string;
};
export type LogRow = { id?: number; ts: number; ko: string; rating: number; src: 'intro' | 'review' | 'step' };
export type KvRow = { k: string; v: unknown };
export type ReportRow = { id?: number; ts: number; stepId: string; item: string; note: string };

export const db = new Dexie('korean-app') as Dexie & {
  steps: EntityTable<StepRow, 'id'>;
  cards: EntityTable<CardRow, 'ko'>;
  log: EntityTable<LogRow, 'id'>;
  kv: EntityTable<KvRow, 'k'>;
  reports: EntityTable<ReportRow, 'id'>;
};

db.version(1).stores({
  steps: 'id, unit, doneAt',
  cards: 'ko, due, unit',
  log: '++id, ts, ko',
  kv: 'k',
  reports: '++id, ts',
});

export type Settings = {
  /** скорость озвучки: 1, 0.75 или 0.5 */
  rate: number;
  /** проговаривать новое слово автоматически */
  autoplay: boolean;
  /** цель на день в очках; 0 значит свободный темп без цели */
  goal: number;
  /** короткие звуки игры: верно, ошибка, шаг пройден */
  sounds: boolean;
  /** Показывать на экране очки, звёзды, серии и цели. */
  scores: boolean;
  /** Дать время на паузу между словами. */
  longPause: boolean;
};
export const DEFAULT_SETTINGS: Settings = { rate: 1, autoplay: true, goal: 0, sounds: true, scores:false, longPause:false };
export function withDefaults(stored?:Partial<Settings>){
  return {...DEFAULT_SETTINGS,...stored,scores: stored?.scores ?? ((stored?.goal??0)>0)};
}

export async function kvGet<T>(k: string, fallback: T): Promise<T> {
  const row = await db.kv.get(k);
  return row ? (row.v as T) : fallback;
}
export async function kvSet(k: string, v: unknown): Promise<void> {
  await db.kv.put({ k, v });
}
export async function kvDel(k: string): Promise<void> {
  await db.kv.delete(k);
}

// Секрет хранится отдельно от настроек, которые участвуют в экспорте.
export const AI_KEY = 'private.openai';
export const getSession = () => kvGet<Session | null>('session', null);
export const saveSession = (s: Session) => kvSet('session', s);
export const clearSession = () => kvDel('session');
export const getSettings = async (): Promise<Settings> => withDefaults(await kvGet<Partial<Settings>>('settings', {}));

// ---------- дни занятий и серия ----------

export function dayKey(ts: number): string {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export async function markActive(now: number): Promise<void> {
  const days = await kvGet<Record<string, number>>('days', {});
  const key = dayKey(now);
  days[key] = (days[key] ?? 0) + 1;
  await kvSet('days', days);
}

/**
 * Серия дней подряд. Один пропущенный день за каждые семь не обрывает серию:
 * жизнь бывает разной, а привычка важнее идеального календаря.
 */
export function streakOf(days: Record<string, number>, now: number): number {
  let streak = 0;
  let sinceFreeze = 7;
  let cursor = startOfDay(now);
  const DAY = 86_400_000;
  const has = (ts: number) => Boolean(days[dayKey(ts)]);
  if (!has(cursor)) cursor -= DAY; // сегодня ещё не занимались: серия считается по вчера
  for (let guard = 0; guard < 3650; guard += 1) {
    if (has(cursor)) {
      streak += 1;
      sinceFreeze += 1;
    } else if (sinceFreeze >= 7 && has(cursor - DAY)) {
      sinceFreeze = 0;
    } else break;
    // переход через смену времени: берём полдень, чтобы не промахнуться мимо суток
    cursor = startOfDay(cursor - DAY / 2);
  }
  return streak;
}

// ---------- резервная копия ----------

export type Backup = {
  app: 'korean-app';
  version: 1;
  exportedAt: string;
  steps: StepRow[];
  cards: CardRow[];
  log: LogRow[];
  kv: KvRow[];
  reports: ReportRow[];
};

export async function exportBackup(): Promise<Backup> {
  return db.transaction('r', [db.steps, db.cards, db.log, db.kv, db.reports], async (): Promise<Backup> => {
    const [steps, cards, log, kv, reports] = await Promise.all([
      db.steps.toArray(),
      db.cards.toArray(),
      db.log.toArray(),
      db.kv.where('k').notEqual(AI_KEY).toArray(),
      db.reports.toArray(),
    ]);
    return { app: 'korean-app', version: 1, exportedAt: new Date().toISOString(), steps, cards, log, kv, reports };
  });
}

export function isBackup(data: unknown): data is Backup {
  if (!data || typeof data !== 'object') return false;
  const b = data as Record<string, unknown>;
  if (b.app !== 'korean-app' || b.version !== 1 || !Array.isArray(b.steps) || !Array.isArray(b.cards) || !Array.isArray(b.kv)) return false;
  if (b.log !== undefined && !Array.isArray(b.log) || b.reports !== undefined && !Array.isArray(b.reports)) return false;
  if (!b.steps.every(s => typeof s?.id === 'string' && typeof s?.unit === 'string' && Number.isFinite(s.doneAt))) return false;
  if (!b.kv.every(r => typeof r?.k === 'string' && (r.k !== 'session' || r.v === null ||
    (Array.isArray(r.v?.items) && typeof r.v.stepId === 'string' && Number.isInteger(r.v.idx) && r.v.idx >= 0 && r.v.idx < r.v.items.length)))) return false;
  try {
    return b.cards.every(c => typeof c?.ko === 'string' && Number.isFinite(c.due) && Number.isFinite(Date.parse(JSON.parse(c.fsrs).due)));
  } catch { return false; }
}

export async function importBackup(data: Backup): Promise<void> {
  if (!isBackup(data)) throw new Error('Повреждённая копия');
  await db.transaction('rw', [db.steps, db.cards, db.log, db.kv, db.reports], async () => {
    await Promise.all([db.steps.clear(), db.cards.clear(), db.log.clear(), db.kv.where('k').notEqual(AI_KEY).delete(), db.reports.clear()]);
    await db.steps.bulkPut(data.steps);
    await db.cards.bulkPut(data.cards);
    await db.log.bulkPut(data.log ?? []);
    await db.kv.bulkPut(data.kv.filter(row => row.k !== AI_KEY));
    await db.reports.bulkPut(data.reports ?? []);
  });
}

export async function resetAll(): Promise<void> {
  await db.transaction('rw', [db.steps, db.cards, db.log, db.kv, db.reports], async () => {
    await Promise.all([db.steps.clear(), db.cards.clear(), db.log.clear(), db.kv.clear(), db.reports.clear()]);
  });
}
