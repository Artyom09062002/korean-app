import { StoryTile } from './Stories';
import { useEffect, useState } from 'react';
import type { Go } from '../App';
import { RECALL, linesOf, selectSet } from '../recall';
import { CHECKS, SCENES, SKILLS, skillFor, type Skills } from '../rehearsal';
import { STEP_BY_ID, TOPIC_UNITS, UNIT_BY_ID, UNITS } from '../content';
import { kvSet, streakOf } from '../db';
import { estimateMinutes, nextStepFor, unitProgress } from '../engine';
import { useCards, useDone, useDueCards, useGame, useKv, useKeyState, useNow, useSettings } from '../hooks';
import type { Session } from '../types';
import { minutesN, plural, wordsN } from '../ui/common';
import { LevelCard } from '../ui/Game';
import { Icon } from '../ui/Icon';
import { SkipHangulSheet } from '../ui/SkipHangul';

const DATE_FMT = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return Boolean(nav.standalone) || window.matchMedia('(display-mode: standalone)').matches;
}

export function Today({ go }: { go: Go }) {
  const now = useNow();
  const done = useDone();
  const cards = useCards();
  const due = useDueCards(now);
  const focus = useKv<string | null>('focus', null);
  const session = useKv<Session | null>('session', null);
  const days = useKv<Record<string, number>>('days', {});
  const hintOff = useKv<boolean>('installHintOff', false);
  const { connected } = useKeyState();
  const lastScene = useKv<string | null>('lastScene', null);
  const lastRound = useKv<string | null>('lastRehearsal', null);
  const lines = linesOf(useKv(RECALL, []));
  const phrases = selectSet(lines, now);
  const skills = useKv<Skills>(SKILLS, {});
  const game = useGame();
  const settings = useSettings();
  const [standalone, setStandalone] = useState(true);
  const [skip, setSkip] = useState(false);
  useEffect(() => setStandalone(isStandalone()), []);

  if (!done || !cards || !due || focus === undefined || session === undefined || !days) return <div className="screen" />;

  const resume = session && session.idx < session.items.length ? STEP_BY_ID.get(session.stepId) : undefined;
  const step = resume ?? nextStepFor(done, focus);
  const unit = step ? UNIT_BY_ID.get(step.unit) : undefined;
  const prog = unit ? unitProgress(unit, done) : null;
  const streak = streakOf(days, now);
  const dueCount = due.length;
  const practice =
    TOPIC_UNITS.find((t) => t.dialogues.some((d) => d.id === lastScene)) ??
    [...TOPIC_UNITS].reverse().find((t) => unitProgress(t, done).complete && t.dialogues.length) ??
    TOPIC_UNITS[0];
  const scene = practice.dialogues.find((d) => d.id === lastScene) ?? practice.dialogues[0];
  const rehearsal = SCENES.find((x) => x.scene.id === lastRound) ?? SCENES.find((x) => x.unit.id === unit?.id) ?? SCENES[0];
  const passed = CHECKS.filter((c) => skillFor(skills, c.scene.id) === 'alone').length;
  const picnic = !lines.length && !cards.length;
  const repeats = phrases.length
    ? phrases.length + ' ' + plural(phrases.length, 'фраза', 'фразы', 'фраз')
    : dueCount
      ? wordsN(dueCount)
      : lines.length
        ? 'Мои фразы'
        : cards.length
          ? 'Мои карточки'
          : 'Слова и фразы';
  const date = DATE_FMT.format(now);
  const allSteps = UNITS.reduce((n, u) => n + u.steps.length, 0);

  return (
    <>
      <div className="screen home10">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="col grow" style={{ gap: 4 }}>
            <div className="eyebrow">{date.charAt(0).toUpperCase() + date.slice(1)}</div>
            <h1 className="h1">Сегодня</h1>
          </div>
          <button type="button" className="icon-btn" aria-label="Настройки" onClick={() => go({ name: 'settings' })}>
            <Icon name="gear" size={22} />
          </button>
        </div>

        {step && unit && prog ? (
          <div className="hero" style={{ ['--topic' as string]: unit.color }}>
            <div className="row" style={{ gap: 10 }}>
              <div className="chip ko">{unit.sign}</div>
              <div className="meta grow">{unit.short}</div>
              <div className="hero-time">
                {resume
                  ? `Задание ${session!.idx + 1}/${session!.items.length}`
                  : minutesN(estimateMinutes(step.kind === 'words' ? 16 : 12))}
              </div>
            </div>
            <div className="line">
              Шаг {step.n} из {unit.steps.length} · {step.title}
            </div>
            <div
              className="bar"
              role="progressbar"
              aria-valuenow={prog.done}
              aria-valuemin={0}
              aria-valuemax={prog.total}
              aria-label="Прогресс темы"
            >
              <i style={{ width: `${Math.round((prog.done / prog.total) * 100)}%` }} />
            </div>
            <button type="button" className="btn white" onClick={() => go({ name: 'learn', stepId: step.id })}>
              {resume ? 'Продолжить' : 'Начать урок'}
            </button>
          </div>
        ) : (
          <div className="card">
            <h2 className="h2">
              Готово: {allSteps} шагов из {allSteps}
            </h2>
            <p className="sub">Хангыль и темы 1–{TOPIC_UNITS.length} пройдены. Продолжайте говорить и возвращайтесь к трудным фразам.</p>
          </div>
        )}

        <StoryTile go={go} />
        <div className="today-pair">
          <button
            type="button"
            className="today-action"
            onClick={() => go({ name: picnic ? 'picnic' : phrases.length ? 'recall' : dueCount ? 'review' : 'cards' })}
          >
            <span className="today-icon">
              <Icon name={picnic ? 'bag' : 'replay'} size={23} />
            </span>
            <b>{picnic ? 'На пикник' : 'Повторить'}</b>
            <span>{picnic ? 'Игра с картинками' : repeats}</span>
          </button>
          <button type="button" className="today-action speak-tile" onClick={() => go({ name: 'rehearse', id: rehearsal.scene.id })}>
            <span className="today-icon">
              <Icon name="headphones" size={23} />
            </span>
            <b>Говорить</b>
            <span>{rehearsal.scene.title}</span>
          </button>
        </div>
        {connected && scene && (
          <button
            type="button"
            className="link-card quick-talk"
            onClick={() => go({ name: 'practice', unitId: practice.id, sceneId: scene.id })}
          >
            <span className="quick-mic">
              <Icon name="mic" />
            </span>
            <span className="grow">
              <b>Поговорить с ИИ</b>
              <span>{scene.title}</span>
            </span>
            <Icon name="chevron" />
          </button>
        )}
        <button type="button" className="link-card practice-stats" onClick={() => go({ name: 'rehearse' })}>
          <span className="grow">
            <b>Все ситуации</b>
            <span>
              {SCENES.length} диалога
              {passed ? ` · уже получается без подсказок — ${passed} из ${CHECKS.length}` : ' · от кафе до поездки в такси'}
            </span>
          </span>
          <Icon name="chevron" />
        </button>

        {unit?.id === 'h' && (
          <button type="button" className="btn quiet" onClick={() => setSkip(true)}>
            Я уже знаю хангыль, пропустить
          </button>
        )}

        {!picnic && (
          <button type="button" className="link-card" onClick={() => go({ name: 'games' })}>
            <span className="grow">
              <b>Игры на слова</b>
              <span>{cards.length < 8 ? 'Соберите сумку для прогулки' : 'Пикник, спринт, пары и слова на слух'}</span>
            </span>
            <span style={{ color: 'var(--muted)' }}>
              <Icon name="chevron" />
            </span>
          </button>
        )}

        {settings.scores && <LevelCard game={game} goal={settings.goal} now={now} onOpen={() => go({ name: 'awards' })} />}

        {settings.scores && (streak > 0 || cards.length > 0) && (
          <div className="stats">
            <div className="stat">
              <span style={{ color: 'var(--primary)' }}>
                <Icon name="clock" />
              </span>
              <b>{dueCount}</b>
              <span>{plural(dueCount, 'слово ждёт', 'слова ждут', 'слов ждут')} повторения</span>
            </div>
            <div className="stat">
              <span style={{ color: 'var(--amber-ink)' }}>
                <Icon name="flame" />
              </span>
              <b>{streak}</b>
              <span>{plural(streak, 'день', 'дня', 'дней')} подряд</span>
            </div>
            <div className="stat">
              <span style={{ color: 'var(--green)' }}>
                <Icon name="book" />
              </span>
              <b>{cards.length}</b>
              <span>{plural(cards.length, 'слово', 'слова', 'слов')} в карточках</span>
            </div>
          </div>
        )}

        <button type="button" className="link-card" onClick={() => go({ name: 'map' })}>
          <span className="grow">
            <b>Выбрать другую тему</b>
            <span>Завтра в кафе или в магазин? Откройте тему вне очереди.</span>
          </span>
          <span style={{ color: 'var(--muted)' }}>
            <Icon name="chevron" />
          </span>
        </button>

        {!standalone && !hintOff && (
          <div className="banner">
            <div className="col grow" style={{ gap: 6 }}>
              <b>Поставьте приложение на экран «Домой»</b>
              <span>
                В Safari нажмите «Поделиться», затем «На экран Домой». Приложение откроется на весь экран и будет работать без интернета.
              </span>
              <button type="button" className="btn quiet" onClick={() => kvSet('installHintOff', true)}>
                Понятно, скрыть
              </button>
            </div>
          </div>
        )}
      </div>
      {skip && <SkipHangulSheet onClose={() => setSkip(false)} />}
    </>
  );
}
