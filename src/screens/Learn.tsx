import { useEffect, useState } from 'react';
import { stopSpeaking } from '../audio';
import { STEP_BY_ID, UNIT_BY_ID, unitLabel } from '../content';
import { clearSession, db, getSession, kvDel, kvGet, markActive, saveSession } from '../db';
import { applyAnswer, introducedWords, isExercise, isFinished, newSession, nextStepFor, shuffle } from '../engine';
import { awardAnswer, awardStep, ensureGame, starsOf, type Award } from '../game';
import { useGame, useSettings } from '../hooks';
import { sfx } from '../sfx';
import { dueCards, introduce, touch } from '../srs';
import type { Session, Step } from '../types';
import { Sheet, wordsN } from '../ui/common';
import { AwardSummary, ComboBadge, Confetti, pointsN, Stars } from '../ui/Game';
import { Icon } from '../ui/Icon';
import { BuildView, ChoiceView, DialogueView, GrammarView, IntroView, LetterView, PairsView, WordView } from './items';

type DoneInfo = { added: number; firstTry: number; exercises: number; next: Step | null; unitComplete: boolean; stars: number; replay: boolean; award: Award };

/** Одно-два старых слова в конец шага: сначала те, что пора повторять */
async function pickRecall(step: Step): Promise<string[]> {
  if (step.kind === 'letters' || step.kind === 'hfinal') return [];
  const own = new Set(step.words ?? []);
  const due = (await dueCards()).filter((r) => !own.has(r.ko)).map((r) => r.ko);
  if (due.length >= 2) return shuffle(due.slice(0, 8)).slice(0, 2);
  const rest = (await db.cards.orderBy('due').limit(30).toArray()).filter((r) => !own.has(r.ko) && !due.includes(r.ko));
  return [...due, ...shuffle(rest).slice(0, 2 - due.length).map((r) => r.ko)];
}

export function Learn({ stepId, onExit, onNext }: { stepId: string; onExit: () => void; onNext: (stepId: string) => void }) {
  const step = STEP_BY_ID.get(stepId);
  const unit = step && UNIT_BY_ID.get(step.unit);
  const settings = useSettings();
  const game = useGame();
  const [session, setSession] = useState<Session | null>(null);
  const [done, setDone] = useState<DoneInfo | null>(null);
  const [reporting, setReporting] = useState(false);
  const [note, setNote] = useState('');
  const [reported, setReported] = useState(false);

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
      await saveSession(fresh);
      if (alive) setSession(fresh);
    })();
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
    await db.steps.put({ id: stepId, unit: step.unit, doneAt: prev?.doneAt ?? now, correct: keepOld ? prev!.correct : firstTry, total: keepOld ? prev!.total : exercises });
    const added = await introduce(introducedWords(final), new Set(final.missed), now);
    const doneIds = new Set([...before, stepId]);
    const unitComplete = unit.steps.every((s) => doneIds.has(s.id));
    const award = await awardStep({ firstTry, exercises, replay, topicBonus: unitComplete && !wasComplete }, now);
    await markActive(now);
    await clearSession();
    void navigator.storage?.persist?.();
    const focus = await kvGet<string | null>('focus', null);
    if (unitComplete && focus === unit.id) await kvDel('focus');
    const next = nextStepFor(doneIds, unitComplete ? null : unit.id);
    sfx(award.levelUp ? 'level' : 'win');
    setDone({ added, firstTry, exercises, next, unitComplete, stars: starsOf(firstTry, exercises), replay, award });
  };

  const answer = async (ok: boolean) => {
    if (!session) return;
    stopSpeaking();
    const item = session.items[session.idx];
    if (item.k === 'choice' && item.word && !item.retry) void touch(item.word, ok);
    if (isExercise(item)) {
      const res = await awardAnswer(ok);
      if (res.gained > 0) sfx('combo');
    }
    const next = applyAnswer(session, ok);
    if (isFinished(next)) {
      await finish(next);
      return;
    }
    await saveSession(next);
    setSession(next);
  };

  if (done) {
    const party = done.stars === 3 || done.unitComplete || done.award.levelUp;
    return (
      <div className="done" style={{ ['--topic' as string]: unit.color }}>
        {party && <Confetti />}
        <div className="row" style={{ gap: 16 }}>
          <div className="done-mark">
            <Icon name="check" size={46} stroke={2.5} />
          </div>
          <div className="col" style={{ gap: 8 }}>
            <Stars n={done.stars} size={36} pop />
            <span className="xp-pill">+{pointsN(done.award.gained)}</span>
          </div>
        </div>
        <h1 className="h1" style={{ fontSize: 32 }}>{done.unitComplete ? `${unitLabel(unit)} пройден${unit.id === 'h' ? '' : 'а'}` : 'Шаг пройден'}</h1>
        <p style={{ fontSize: 16, lineHeight: 1.5, color: 'var(--ink-2)' }}>
          {done.stars === 3 ? 'Без единой ошибки. ' : done.stars === 2 ? 'Почти без ошибок. ' : ''}
          {done.added > 0
            ? `В карточки ${done.added === 1 ? 'ушло' : 'ушли'} ${wordsN(done.added)}, первое повторение завтра.`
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

  if (!session) return <div className="learn" />;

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
        <div className="bar light grow" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Прогресс шага">
          <i style={{ width: `${progress}%` }} />
        </div>
        <ComboBadge combo={game.combo} />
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
          <h2 className="h2" style={{ fontSize: 20 }}>Ошибка в упражнении?</h2>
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
              <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Например: правильный ответ засчитан как ошибка" aria-label="Что не так" />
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
