import { useMemo } from 'react';
import { dayKey } from '../db';
import { levelOf, type Achievement, type Award, type GameState } from '../game';
import { badgeImage } from '../images';
import { Icon } from './Icon';
import { Art, plural } from './common';

export const pointsN = (n: number) => `${n} ${plural(n, 'очко', 'очка', 'очков')}`;

const STAR = 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z';

/** Три звезды: закрашено столько, сколько заработано */
export function Stars({ n, size = 28, pop = false }: { n: number; size?: number; pop?: boolean }) {
  return (
    <span className={`stars ${pop ? 'pop' : ''}`} role="img" aria-label={`${n} ${plural(n, 'звезда', 'звезды', 'звёзд')} из трёх`}>
      {[1, 2, 3].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" className={i <= n ? 'on' : ''} style={{ animationDelay: `${i * 0.12}s` }} aria-hidden="true">
          <path d={STAR} />
        </svg>
      ))}
    </span>
  );
}

const CONFETTI_COLORS = ['#2952e3', '#f5a524', '#0b7a53', '#a3324a', '#6d3fc4', '#0e7490'];

/** Конфетти поверх экрана. При «уменьшении движения» в настройках телефона не показывается (см. CSS). */
export function Confetti({ pieces = 36 }: { pieces?: number }) {
  const items = useMemo(
    () =>
      Array.from({ length: pieces }, (_, i) => ({
        left: `${Math.round(Math.random() * 100)}%`,
        delay: `${(Math.random() * 0.5).toFixed(2)}s`,
        duration: `${(1.6 + Math.random() * 1.2).toFixed(2)}s`,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        tilt: `${Math.round(Math.random() * 360)}deg`,
        drift: `${Math.round(Math.random() * 80 - 40)}px`,
      })),
    [pieces],
  );
  return (
    <div className="confetti" aria-hidden="true">
      {items.map((p, i) => (
        <i key={i} style={{ left: p.left, background: p.color, animationDelay: p.delay, animationDuration: p.duration, ['--tilt' as string]: p.tilt, ['--drift' as string]: p.drift }} />
      ))}
    </div>
  );
}

/** Серия верных ответов в шапке урока: видна с трёх подряд */
export function ComboBadge({ combo }: { combo: number }) {
  if (combo < 3) return null;
  return (
    <span className="combo" key={combo} role="status" aria-label={`${combo} верных ответов подряд`}>
      <Icon name="flame" size={16} stroke={2.5} />
      {combo}
    </span>
  );
}

/** Полоска уровня: используется на «Сегодня» и в «Достижениях» */
export function LevelCard({ game, goal, now, onOpen }: { game: GameState; goal: number; now: number; onOpen?: () => void }) {
  const lv = levelOf(game.xp);
  const today = game.byDay[dayKey(now)] ?? 0;
  const pct = Math.round((lv.into / lv.need) * 100);
  const goalPct = goal > 0 ? Math.min(100, Math.round((today / goal) * 100)) : 0;
  const body = (
    <>
      <span className="level-num" aria-hidden="true">
        {lv.level}
      </span>
      <span className="col grow" style={{ gap: 6 }}>
        <span className="level-title">
          Уровень {lv.level} · {lv.rank.ru} <span className="ko">{lv.rank.ko}</span>
        </span>
        <span className="xpbar" role="progressbar" aria-valuenow={lv.into} aria-valuemin={0} aria-valuemax={lv.need} aria-label="Очки до следующего уровня">
          <i style={{ width: `${pct}%` }} />
        </span>
        <span className="level-sub">
          {lv.into} из {lv.need} до уровня {lv.level + 1} · сегодня +{today}
        </span>
        {goal > 0 && (
          <>
            <span className="xpbar goal" role="progressbar" aria-valuenow={Math.min(today, goal)} aria-valuemin={0} aria-valuemax={goal} aria-label="Цель на день">
              <i style={{ width: `${goalPct}%` }} />
            </span>
            <span className="level-sub">{today >= goal ? `Цель дня выполнена: ${pointsN(goal)}` : `Цель дня: ${today} из ${goal}`}</span>
          </>
        )}
      </span>
      {onOpen && (
        <span style={{ color: 'var(--muted)' }}>
          <Icon name="chevron" />
        </span>
      )}
    </>
  );
  return onOpen ? (
    <button type="button" className="level-card" onClick={onOpen} aria-label={`Уровень ${lv.level}, ${lv.rank.ru}. Открыть достижения`}>
      {body}
    </button>
  ) : (
    <div className="level-card">{body}</div>
  );
}

/** Значок достижения: кружок с рисунком */
export function Badge({ a, on, size = 48 }: { a: Achievement; on: boolean; size?: number }) {
  return (
    <span className={`badge ${on ? 'on' : ''}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }} aria-hidden="true">
      <Art name={badgeImage(a.id)}>{a.emoji}</Art>
    </span>
  );
}

/** Что принесло занятие: очки, новый уровень, новые достижения */
export function AwardSummary({ award }: { award: Award }) {
  return (
    <>
      {award.levelUp && (
        <div className="levelup" role="status">
          <span className="level-num" aria-hidden="true">
            {award.level.level}
          </span>
          <span className="col grow" style={{ gap: 2 }}>
            <b>Новый уровень: {award.level.level}</b>
            <span>
              {award.level.rank.ru} · <span className="ko">{award.level.rank.ko}</span>
            </span>
          </span>
        </div>
      )}
      {award.unlocked.map((a) => (
        <div className="unlocked" key={a.id} role="status">
          <Badge a={a} on />
          <span className="col grow" style={{ gap: 2 }}>
            <span className="eyebrow">Новое достижение</span>
            <b>{a.title}</b>
            <span>{a.text}</span>
          </span>
        </div>
      ))}
    </>
  );
}
