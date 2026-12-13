import { useEffect, useState } from 'react';
import type { Go } from '../App';
import { speak } from '../audio';
import { STEP_BY_ID, TOPIC_UNITS, UNIT_BY_ID, unitLabel, UNITS } from '../content';
import { useLiveQuery } from 'dexie-react-hooks';
import { AI_KEY, kvGet, kvSet, streakOf } from '../db';
import { estimateMinutes, nextStepFor, unitProgress } from '../engine';
import { useCards, useDone, useDueCards, useGame, useKv, useNow, useSettings } from '../hooks';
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
  const connected = useLiveQuery(async () => !!(await kvGet(AI_KEY, '')), []);
  const lastScene = useKv<string | null>('lastScene', null);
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
  const reviewFirst = dueCount > 50;
  const fresh = done.size === 0 && !resume;
  const practice = connected && (
    TOPIC_UNITS.find((t) => t.dialogues.some((d) => d.id === lastScene)) ??
    [...TOPIC_UNITS].reverse().find((t) => unitProgress(t, done).complete && t.dialogues.length) ??
    TOPIC_UNITS[0]
  );
  const scene = practice && (practice.dialogues.find((d) => d.id === lastScene) ?? practice.dialogues[0]);
  const date = DATE_FMT.format(now);
  const headline = !step ? 'Все шаги пройдены' : fresh ? 'Начнём с алфавита' : reviewFirst ? 'Сначала повторим старое' : `Продолжим: ${unit!.short.toLowerCase()}`;
  const allSteps = UNITS.reduce((n, u) => n + u.steps.length, 0);

  return (
    <>
    <div className="screen">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="col grow" style={{ gap: 4 }}>
          <div className="eyebrow">{date.charAt(0).toUpperCase() + date.slice(1)}</div>
          <h1 className="h1">{headline}</h1>
        </div>
        <button type="button" className="icon-btn" aria-label="Настройки" onClick={() => go({ name: 'settings' })}>
          <Icon name="gear" size={22} />
        </button>
      </div>

      {step && unit && prog ? (
        <div className="hero" style={{ ['--topic' as string]: unit.color }}>
          <div className="row" style={{ gap: 10 }}>
            <div className="chip ko">{unit.sign}</div>
            <div className="meta">
              {unitLabel(unit)} · {unit.short}
            </div>
          </div>
          <div className="line">
            Шаг {step.n} из {unit.steps.length}: {step.title.charAt(0).toLowerCase() + step.title.slice(1)}
          </div>
          <div className="bar" role="progressbar" aria-valuenow={prog.done} aria-valuemin={0} aria-valuemax={prog.total} aria-label="Прогресс темы">
            <i style={{ width: `${Math.round((prog.done / prog.total) * 100)}%` }} />
          </div>
          <button type="button" className="btn white" onClick={() => go({ name: 'learn', stepId: step.id })}>
            {resume ? 'Продолжить' : 'Учиться'}
          </button>
          <div className="hero-note">
            {resume
              ? `Вы остановились на упражнении ${session!.idx + 1} из ${session!.items.length}. Продолжим с этого места.`
              : `Около ${minutesN(estimateMinutes(step.kind === 'words' ? 16 : 12))}. Прогресс сохраняется после каждого упражнения, выйти можно в любой момент.`}
          </div>
        </div>
      ) : (
        <div className="card">
          <h2 className="h2">Готово: {allSteps} шагов из {allSteps}</h2>
          <p className="sub">Хангыль и темы 1–{TOPIC_UNITS.length} пройдены. Новые темы появятся со следующим обновлением, а пока держите слова в памяти через карточки.</p>
        </div>
      )}

      {practice && scene && (
        <button type="button" className="link-card quick-talk" onClick={() => go({ name: 'practice', unitId: practice.id, sceneId: scene.id })}>
          <span className="quick-mic"><Icon name="mic" /></span>
          <span className="grow">
            <b>Поговорить с ИИ</b>
            <span>{scene.title}</span>
          </span>
          <Icon name="chevron" />
        </button>
      )}

      {unit?.id === 'h' && (
        <button type="button" className="btn quiet" onClick={() => setSkip(true)}>
          Я уже знаю хангыль, пропустить
        </button>
      )}

      <LevelCard game={game} goal={settings.goal} now={now} onOpen={() => go({ name: 'awards' })} />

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

      <div className="card">
        <div className="col" style={{ gap: 2 }}>
          <h2 className="h2">Вспомнить старое</h2>
          <div className="sub">
            {dueCount > 0
              ? `${wordsN(dueCount)}, около ${minutesN(Math.max(1, Math.round(dueCount / 6)))}. Нажмите на слово, чтобы услышать.`
              : cards.length === 0
                ? 'Первые карточки появятся после первого шага со словами. Приложение само вернёт каждое слово в нужный день.'
                : 'На сегодня всё повторено. Следующие слова вернутся завтра.'}
          </div>
        </div>
        {dueCount > 0 && (
          <>
            <div className="word-chips">
              {due.slice(0, 6).map((c) => (
                <button type="button" key={c.ko} className="word-chip ko" onClick={() => speak(c.ko)}>
                  {c.ko}
                </button>
              ))}
            </div>
            <button type="button" className={reviewFirst ? 'btn small' : 'btn ghost small'} onClick={() => go({ name: 'review' })}>
              Повторить {wordsN(dueCount)}
            </button>
          </>
        )}
      </div>

      <button type="button" className="link-card" onClick={() => go({ name: 'games' })}>
        <span className="grow">
          <b>Игры на слова</b>
          <span>Спринт на минуту, пары на скорость и слова на слух. Из тех слов, что уже в карточках.</span>
        </span>
        <span style={{ color: 'var(--muted)' }}>
          <Icon name="chevron" />
        </span>
      </button>

      <button type="button" className="link-card" onClick={() => go({ name: 'map' })}>
        <span className="grow">
          <b>Срочно нужна тема</b>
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
            <span>В Safari нажмите «Поделиться», затем «На экран Домой». Приложение откроется на весь экран и будет работать без интернета.</span>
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
