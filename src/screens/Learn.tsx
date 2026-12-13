import { fromLesson, remember } from '../recall';
import { useEffect, useRef, useState } from 'react';
import { stopSpeaking } from '../audio';
import { STEP_BY_ID, UNIT_BY_ID, unitLabel } from '../content';
import { clearSession, db, getSession, kvDel, kvGet, markActive, saveSession } from '../db';
import { applyAnswer, introducedWords, isExercise, isFinished, newSession, nextStepFor, shuffle } from '../engine';
import { awardAnswer, awardStep, ensureGame, starsOf, type Award } from '../game';
import { useGame, useSettings, useKeyState } from '../hooks';
import { sfx } from '../sfx';
import { dueCards, introduce, touch } from '../srs';
import type { Session, Step } from '../types';
import { Sheet, wordsN } from '../ui/common';
import { AwardSummary, ComboBadge, Confetti, pointsN, Stars } from '../ui/Game';
import { Icon } from '../ui/Icon';
import { BuildView, ChoiceView, DialogueView, GrammarView, IntroView, LetterView, PairsView, WordView } from './items';

type DoneInfo = {
  added: number;
  firstTry: number;
  exercises: number;
  next: Step | null;
  unitComplete: boolean;
  stars: number;
  replay: boolean;
  award: Award;
};

/** Одно-два старых слова в конец шага: сначала те, что пора повторять */
async function pickRecall(step: Step): Promise<string[]> {
  if (step.kind === 'letters' || step.kind === 'hfinal') return [];
  const own = new Set(step.words ?? []);
  const due = (await dueCards()).filter((r) => !own.has(r.ko)).map((r) => r.ko);
  if (due.length >= 8) return shuffle(due.slice(0, 8));
  const rest = (await db.cards.orderBy('due').limit(30).toArray()).filter((r) => !own.has(r.ko) && !due.includes(r.ko));
  return [...due, ...shuffle(rest).map((r) => r.ko)].slice(0, 8);
}

export function Learn({
  stepId,
  onExit,
  onNext,
  onPractice,
  onRehearse,
}: {
  onRehearse: (scene: string) => void;
  onPractice: (unitId: string) => void;
  stepId: string;
  onExit: () => void;
  onNext: (stepId: string) => void;
}) {
  const step = STEP_BY_ID.get(stepId);
  const unit = step && UNIT_BY_ID.get(step.unit);
  const settings = useSettings();
  const { connected } = useKeyState();
  const game = useGame();
  const [session, setSession] = useState<Session | null>(null);
  const [done, setDone] = useState<DoneInfo | null>(null);
  const [reporting, setReporting] = useState(false);
  const [note, setNote] = useState('');
  const [reported, setReported] = useState(false);
  const submitting = useRef(false);
  const [failure, setFailure] = useState(false);

  useEffect(() => {
    let alive = true;
    setSession(null);
    setDone(null);
    (async () => {
      if (!step) return;
      const saved = await getSession();
      if (saved && saved.stepId === stepId && saved.idx < saved.items.length) {
        if (alive) setSession(saved);
        return;
      }
      const fresh = newSession(step, await pickRecall(step));
      if (!alive) return;
      await saveSession(fresh);
      if (alive) setSession(fresh);
    })().catch(() => {
      if (alive) setFailure(true);
    });
    return () => {
      alive = false;
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId]);

  if (!step || !unit) {
    return (
      <div className="done">
        <h1 className="h1">Шаг не найден</h1>
        <button type="button" className="btn" onClick={onExit}>
          На главную
        </button>
      </div>
    );
  }

  if (failure)
    return (
      <div className="done">
        <h1 className="h1">Не удалось сохранить шаг</h1>
        <p className="sub">Проверьте свободное место на устройстве. Заново откройте шаг с главной страницы.</p>
        <button className="btn" type="button" onClick={onExit}>
          На главную
        </button>
      </div>
    );

  const finish = async (final: Session) => {
    const now = Date.now();
    // игровая запись должна появиться до записи шага: иначе шаг посчитался бы дважды (как старый прогресс и как новый)
    await ensureGame(now);
    const rows = await db.steps.toArray();
    const prev = rows.find((r) => r.id === stepId);
    const before = new Set(rows.map((r) => r.id));
    const wasComplete = unit.steps.every((s) => before.has(s.id));
    const replay = Boolean(prev && !prev.skipped);
    const exercises = final.items.filter((i) => isExercise(i) && !('retry' in i && i.retry)).length;
    const firstTry = exercises - final.firstWrong;
    // при повторном прохождении в базе остаётся лучший результат: звёзды не пропадают
    const keepOld = replay && prev!.total > 0 && prev!.correct / prev!.total > firstTry / Math.max(1, exercises);
    await db.steps.put({
      id: stepId,
      unit: step.unit,
      doneAt: prev?.doneAt ?? now,
      correct: keepOld ? prev!.correct : firstTry,
      total: keepOld ? prev!.total : exercises,
    });
    const added = await introduce(introducedWords(final), new Set(final.missed), now);
    const doneIds = new Set([...before, stepId]);
    const unitComplete = unit.steps.every((s) => doneIds.has(s.id));
    const award = await awardStep({ firstTry, exercises, replay, topicBonus: unitComplete && !wasComplete }, now);
    await markActive(now);
    await clearSession();

    const focus = await kvGet<string | null>('focus', null);
    if (unitComplete && focus === unit.id) await kvDel('focus');
    const next = nextStepFor(doneIds, unitComplete ? null : unit.id);

    return { added, firstTry, exercises, next, unitComplete, stars: starsOf(firstTry, exercises), replay, award };
  };

  const answer = async (ok: boolean) => {
    if (!session || submitting.current) return;
    submitting.current = true;
    stopSpeaking();
    const item = session.items[session.idx];
    const next = applyAnswer(session, ok);
    try {
      let combo = false;
      // Оценка, очки, карточки и позиция шага фиксируются вместе.
      const result = await db.transaction('rw', [db.kv, db.steps, db.cards, db.log], async () => {
        if (!ok) {
          const target = fromLesson(item, step.unit);
          if (target) await remember(target);
        }
        if (item.k === 'choice' && item.word && !item.retry) await touch(item.word, ok);
        if (isExercise(item)) combo = (await awardAnswer(ok)).gained > 0;
        if (isFinished(next)) return finish(next);
        await saveSession(next);
      });
      if (result) {
        void navigator.storage?.persist?.().catch(() => {});
        sfx(settings.scores && result.award.levelUp ? 'level' : 'win');
        setDone(result);
      } else {
        if (combo && settings.scores) sfx('combo');
        setSession(next);
      }
    } catch {
      setFailure(true);
    } finally {
      submitting.current = false;
    }
  };

  if (done) {
    const party = done.unitComplete || (settings.scores && (done.stars === 3 || done.award.levelUp));
    return (
      <div className="done" style={{ ['--topic' as string]: unit.color }}>
        {party && <Confetti />}
        <div className="row" style={{ gap: 16 }}>
          <div className="done-mark">
            <Icon name="check" size={46} stroke={2.5} />
          </div>
          {settings.scores ? (
            <div className="col" style={{ gap: 8 }}>
              <Stars n={done.stars} size={36} pop />
              <span className="xp-pill">+{pointsN(done.award.gained)}</span>
            </div>
          ) : (
            <div className="grow">
              <div className="eyebrow">{unit.short}</div>
              <b>{step.title}</b>
            </div>
          )}
        </div>
        <h1 className="h1" style={{ fontSize: 32 }}>
          {done.unitComplete ? `${unitLabel(unit)} пройден${unit.id === 'h' ? '' : 'а'}` : 'Шаг пройден'}
        </h1>
        {settings.scores ? (
          <>
            <p style={{ fontSize: 16, lineHeight: 1.5, color: 'var(--ink-2)' }}>
              {done.stars === 3 ? 'Без единой ошибки. ' : done.stars === 2 ? 'Почти без ошибок. ' : ''}
              {done.added > 0
                ? `В карточках теперь ещё ${wordsN(done.added)}. Первое повторение завтра.`
                : done.replay
                  ? 'Шаг пройден повторно, в карточках всё на месте.'
                  : 'Новых слов в этом шаге не было.'}
            </p>
            <div className="tiles2">
              <div>
                <b>
                  {done.firstTry} из {done.exercises}
                </b>
                <span>с первой попытки</span>
              </div>
              <div>
                <b>
                  Шаг {step.n} из {unit.steps.length}
                </b>
                <span>{unit.short}</span>
              </div>
            </div>
            <AwardSummary award={done.award} />
          </>
        ) : (
          <p className="sub">
            {done.added > 0
              ? 'Завтра эти слова появятся в карточках. Можно заглянуть, когда будет настроение.'
              : 'Место сохранилось. Можно сделать перерыв или пойти дальше.'}
          </p>
        )}
        {done.unitComplete && unit.dialogues.length > 0 && (
          <button type="button" className="btn ghost" onClick={() => onRehearse(unit.dialogues[0].id)}>
            <Icon name="headphones" />
            Сыграть по ролям
          </button>
        )}
        {connected && done.unitComplete && unit.dialogues.length > 0 && (
          <button type="button" className="btn ghost" onClick={() => onPractice(unit.id)}>
            <Icon name="mic" />
            Диалог с ИИ
          </button>
        )}
        {done.next && (
          <button type="button" className="btn" onClick={() => onNext(done.next!.id)}>
            Ещё один шаг
          </button>
        )}
        <button type="button" className="btn ghost" onClick={onExit}>
          На сегодня хватит
        </button>
        {done.next && <p className="sub">Дальше: {done.next.title}.</p>}
      </div>
    );
  }

  if (!session)
    return (
      <div className="screen" role="status">
        Открываем шаг…
      </div>
    );

  const item = session.items[session.idx];
  const progress = Math.round((session.idx / session.items.length) * 100);
  const key = `${session.stepId}-${session.idx}`;
  const sendReport = async () => {
    await db.reports.add({ ts: Date.now(), stepId, item: JSON.stringify(item).slice(0, 2000), note: note.trim() });
    setNote('');
    setReported(true);
  };

  return (
    <div className="learn" data-step={session.stepId} data-idx={session.idx} style={{ ['--topic' as string]: unit.color }}>
      <div className="learn-head">
        <button type="button" className="icon-btn" aria-label="Закрыть урок, прогресс сохранится" onClick={onExit}>
          <Icon name="close" size={20} stroke={2.5} />
        </button>
        <div
          className="bar light grow"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Прогресс шага"
        >
          <i style={{ width: `${progress}%` }} />
        </div>
        {settings.scores && <ComboBadge combo={game.combo} />}
        <button
          type="button"
          className="icon-btn"
          aria-label="Сообщить об ошибке в упражнении"
          onClick={() => {
            setReported(false);
            setReporting(true);
          }}
        >
          <Icon name="flag" size={20} />
        </button>
      </div>
      {item.k === 'intro' && <IntroView key={key} item={item} onDone={answer} />}
      {item.k === 'letter' && <LetterView key={key} item={item} onDone={answer} />}
      {item.k === 'word' && <WordView key={key} item={item} onDone={answer} autoplay={settings.autoplay} />}
      {item.k === 'grammar' && <GrammarView key={key} item={item} onDone={answer} />}
      {item.k === 'dialogue' && <DialogueView key={key} item={item} onDone={answer} />}
      {item.k === 'choice' && <ChoiceView key={key} item={item} onDone={answer} />}
      {item.k === 'build' && <BuildView key={key} item={item} onDone={answer} />}
      {item.k === 'pairs' && <PairsView key={key} item={item} onDone={answer} />}
      {reporting && (
        <Sheet onClose={() => setReporting(false)}>
          <h2 className="h2" style={{ fontSize: 20 }}>
            Ошибка в упражнении?
          </h2>
          {reported ? (
            <>
              <p className="sub">Записано. Заметки хранятся на телефоне и попадают в резервную копию: их можно передать на исправление.</p>
              <button type="button" className="btn small" onClick={() => setReporting(false)}>
                Вернуться к уроку
              </button>
            </>
          ) : (
            <>
              <p className="sub">Опишите, что не так: перевод, озвучка, неверный ответ. Упражнение запишется вместе с заметкой.</p>
              <textarea
                className="input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Например: правильный ответ засчитан как ошибка"
                aria-label="Что не так"
              />
              <button type="button" className="btn small" onClick={sendReport}>
                Записать
              </button>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
