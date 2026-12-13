import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { hasTemporaryKey, watchKey } from './key';
import { AI_KEY, kvGet, db, withDefaults, startOfDay, type CardRow, type Settings, type StepRow } from './db';
import { EMPTY_GAME, type GameState } from './game';

/** Множество пройденных шагов; undefined, пока база читается */
export function useDone(): Set<string> | undefined {
  const rows = useLiveQuery(() => db.steps.toArray(), []);
  return rows && new Set(rows.map((r) => r.id));
}

export function useKv<T>(k: string, fallback: T): T | undefined {
  return useLiveQuery(async () => {
    const row = await db.kv.get(k);
    return (row ? row.v : fallback) as T;
  }, [k]);
}

export function useSettings(): Settings {
  const stored = useKv<Partial<Settings>>('settings', {});
  return withDefaults(stored);
}

export function useCards(): CardRow[] | undefined {
  return useLiveQuery(() => db.cards.toArray(), []);
}

/** Текущее время, обновляется раз в минуту: чтобы «сегодня» сменилось в полночь без перезапуска */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    const onShow = () => document.visibilityState === 'visible' && setNow(Date.now());
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);
  return now;
}

export function useDueCards(now: number): CardRow[] | undefined {
  const day = startOfDay(now);
  return useLiveQuery(() => db.cards.where('due').belowOrEqual(day).sortBy('due'), [day]);
}

/** Сколько шагов хангыля отмечено пропущенными */
export function useHangulSkipped(): number | undefined {
  return useLiveQuery(
    () =>
      db.steps
        .where('unit')
        .equals('h')
        .filter((r) => r.skipped === true)
        .count(),
    []
  );
}

/** Пройденные шаги с результатами: для звёзд на карте тем */
export function useStepRows(): Map<string, StepRow> | undefined {
  const rows = useLiveQuery(() => db.steps.toArray(), []);
  return rows && new Map(rows.map((r) => [r.id, r]));
}

/** Игровое состояние: очки, серия ответов, достижения, рекорды */
export function useGame(): GameState {
  const stored = useKv<GameState | null>('game', null);
  return stored
    ? {
        ...EMPTY_GAME,
        ...stored,
        records: { ...EMPTY_GAME.records, ...stored.records },
        counts: { ...EMPTY_GAME.counts, ...stored.counts },
      }
    : EMPTY_GAME;
}

export function useKeyState() {
  const temporary = useSyncExternalStore(watchKey, hasTemporaryKey);
  const saved = useLiveQuery(async () => !!(await kvGet(AI_KEY, '')), []);
  return { temporary, connected: temporary || saved };
}
