import {Picnic} from './Picnic';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { speak, stopSpeaking } from '../audio';
import { WORDS } from '../content';
import { markActive } from '../db';
import { shuffle } from '../engine';
import { awardGame, type Award } from '../game';
import { LISTEN_N, makePairs, makeQuiz, MIN_POOL, PAIRS_N, PAIRS_PENALTY_MS, seconds, SPRINT_MS, SPRINT_PENALTY_MS, type Quiz } from '../games';
import { useCards, useGame } from '../hooks';
import { sfx } from '../sfx';
import type { Word } from '../types';
import { plural, sizeClass, wordsN } from '../ui/common';
import { AwardSummary, Confetti, pointsN } from '../ui/Game';
import { Icon } from '../ui/Icon';

type Mode = 'picnic' | 'menu' | 'sprint' | 'pairs' | 'listen';
type GameProps = { pool: Word[]; record: number; onAgain: () => void; onMenu: () => void };

/** Мини-игры на слова из карточек: спринт, пары на скорость, на слух */
export function Games({ onExit }: { onExit: () => void }) {
  const cards = useCards();
  const game = useGame();
  const [mode, setMode] = useState<Mode>('menu');
  const [round, setRound] = useState(0);
  const pool = useMemo(() => (cards ?? []).map((c) => WORDS.get(c.ko)).filter((w): w is Word => Boolean(w)), [cards]);
  useEffect(() => () => stopSpeaking(), []);
  if (!cards) return <div className="learn" />;

  const common = { pool, onAgain: () => setRound((r) => r + 1), onMenu: () => setMode('menu') };
  if (mode === 'picnic') return <Picnic onExit={()=>setMode('menu')}/>;
  if (mode === 'sprint') return <Sprint key={round} record={game.records.sprint} {...common} />;
  if (mode === 'pairs') return <PairsRush key={round} record={game.records.pairs} {...common} />;
  if (mode === 'listen') return <Listen key={round} record={game.records.listen} {...common} />;

  const ready = pool.length >= MIN_POOL;
  const start = (m: Mode) => {
    setRound((r) => r + 1);
    setMode(m);
  };
  const list: { mode: Mode; emoji: string; title: string; text: string; rec: string }[] = [
    {
      mode: 'sprint',
      emoji: '⏱️',
      title: 'Спринт',
      text: 'Минута на время: слово и четыре перевода. Каждая ошибка отнимает три секунды.',
      rec: game.records.sprint > 0 ? `Рекорд: ${game.records.sprint}` : 'Рекорда пока нет',
    },
    {
      mode: 'pairs',
      emoji: '🃏',
      title: 'Пары на скорость',
      text: 'Шесть слов и шесть переводов. Соедините их как можно быстрее, ошибка добавляет две секунды.',
      rec: game.records.pairs > 0 ? `Рекорд: ${seconds(game.records.pairs)}` : 'Рекорда пока нет',
    },
    {
      mode: 'listen',
      emoji: '👂',
      title: 'На слух',
      text: 'Десять слов звучат по очереди. Выберите, какое слово прозвучало. Спешить не нужно.',
      rec: game.records.listen > 0 ? `Рекорд: ${game.records.listen} из ${LISTEN_N}` : 'Рекорда пока нет',
    },
  ];

  return (
    <div className="learn">
      <div className="learn-head">
        <button type="button" className="icon-btn" aria-label="Закрыть игры" onClick={onExit}>
          <Icon name="close" size={20} stroke={2.5} />
        </button>
        <h1 className="h1 grow" style={{ fontSize: 24 }}>Игры</h1>
      </div>
      <div className="learn-body">
        <button type="button" className="link-card picnic-entry" onClick={()=>start('picnic')}>
         <Icon name="bag"/><span className="grow"><b>На пикник</b><span>Соберите сумку по картинкам. Без таймера.</span></span><Icon name="play"/>
        </button>

        <div className="sub">
          {ready
            ? `Ещё три игры используют ваши карточки, сейчас их ${pool.length}. На расписание повторений игры не влияют, за раунд дают очки.`
            : `Ещё три игры откроются, когда в карточках будет ${wordsN(MIN_POOL)}. Сейчас: ${pool.length}. Слова попадают в карточки после шагов со словами.`}
        </div>
        {ready && list.map((g) => (
          <div className="game-card" key={g.mode}>
            <div className="row">
              <span className="emoji" aria-hidden="true">
                {g.emoji}
              </span>
              <div className="col grow" style={{ gap: 2 }}>
                <h2 className="h2">{g.title}</h2>
                <span className="rec">{g.rec}</span>
              </div>
            </div>
            <div className="sub">{g.text}</div>
            <button type="button" className="btn small" disabled={!ready} onClick={() => start(g.mode)}>
              Играть: {g.title.toLowerCase()}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Общий финал раунда */
function Result({ title, big, line, award, missed, onAgain, onMenu }: { title: string; big: string; line: string; award: Award | null; missed: { ko: string; ru: string }[]; onAgain: () => void; onMenu: () => void }) {
  const unique = [...new Map(missed.map((m) => [m.ko, m])).values()];
  return (
    <div className="done">
      {award?.record && <Confetti />}
      <div className="label">{title}</div>
      <div className="score-big">{big}</div>
      <h1 className="h1" style={{ fontSize: 26 }}>{award?.record ? 'Новый рекорд!' : 'Раунд окончен'}</h1>
      {award && award.gained > 0 && <span className="xp-pill">+{pointsN(award.gained)}</span>}
      <p style={{ fontSize: 16, lineHeight: 1.5, color: 'var(--ink-2)' }}>{line}</p>
      {award && <AwardSummary award={award} />}
      {unique.length > 0 && (
        <div className="card">
          <h2 className="h2">Слова, в которых была ошибка</h2>
          <div className="word-chips">
            {unique.map((m) => (
              <button type="button" key={m.ko} className="word-chip" style={{ fontSize: 15, textAlign: 'left', padding: '6px 12px' }} onClick={() => speak(m.ko)}>
                <span className="ko">{m.ko}</span> · {m.ru}
              </button>
            ))}
          </div>
        </div>
      )}
      <button type="button" className="btn" onClick={onAgain}>
        Ещё раз
      </button>
      <button type="button" className="btn ghost" onClick={onMenu}>
        К играм
      </button>
    </div>
  );
}

function GameHead({ onMenu, children }: { onMenu: () => void; children: ReactNode }) {
  return (
    <div className="learn-head">
      <button type="button" className="icon-btn" aria-label="Выйти из игры" onClick={onMenu}>
        <Icon name="close" size={20} stroke={2.5} />
      </button>
      {children}
    </div>
  );
}

function Sprint({ pool, record, onAgain, onMenu }: GameProps) {
  const [quiz, setQuiz] = useState<Quiz>(() => makeQuiz(pool, 'ru'));
  const [picked, setPicked] = useState(-1);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(SPRINT_MS);
  const [missed, setMissed] = useState<Quiz[]>([]);
  const [award, setAward] = useState<Award | null>(null);
  const deadline = useRef(0);
  const scoreRef = useRef(0);
  const sent = useRef(false);
  const over = left <= 0;

  useEffect(() => {
    deadline.current = Date.now() + SPRINT_MS;
    const id = window.setInterval(() => {
      const rest = Math.max(0, deadline.current - Date.now());
      setLeft(rest);
      if (rest === 0) window.clearInterval(id);
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!over || sent.current) return;
    sent.current = true;
    void (async () => {
      const res = await awardGame({ kind: 'sprint', score: scoreRef.current });
      if (scoreRef.current > 0) await markActive(Date.now());
      sfx(res.levelUp ? 'level' : 'win');
      setAward(res);
    })();
  }, [over]);

  const pick = (i: number) => {
    if (picked >= 0 || over) return;
    const ok = i === quiz.answer;
    setPicked(i);
    if (ok) {
      scoreRef.current += 1;
      setScore(scoreRef.current);
      sfx('ok');
    } else {
      deadline.current -= SPRINT_PENALTY_MS;
      setMissed((m) => [...m, quiz]);
      sfx('bad');
    }
    window.setTimeout(
      () => {
        setPicked(-1);
        setQuiz((q) => makeQuiz(pool, 'ru', Math.random, q.ko));
      },
      ok ? 200 : 800,
    );
  };

  if (over) {
    const best = Math.max(record, score);
    return (
      <Result
        title="Спринт"
        big={String(score)}
        line={`${score} ${plural(score, 'верный ответ', 'верных ответа', 'верных ответов')} за минуту. Рекорд: ${best}.`}
        award={award}
        missed={missed}
        onAgain={onAgain}
        onMenu={onMenu}
      />
    );
  }

  const pct = Math.round((left / SPRINT_MS) * 100);
  return (
    <div className="learn" data-game="sprint" data-answer={quiz.answer}>
      <GameHead onMenu={onMenu}>
        <div className={`timebar grow ${left < 10_000 ? 'low' : ''}`} role="timer" aria-label={`Осталось ${Math.ceil(left / 1000)} секунд`}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="xp-pill" style={{ alignSelf: 'center' }} aria-label={`Верных ответов: ${score}`}>
          {score}
        </div>
      </GameHead>
      <div className="learn-body">
        <div className="label">Спринт · осталось {Math.ceil(left / 1000)} с · что значит слово?</div>
        <div className="quiz-word">
          <div className={`ko ${sizeClass(quiz.ko)}`}>{quiz.ko}</div>
        </div>
        <div className="options">
          {quiz.options.map((o, i) => {
            let cls = 'option compact';
            if (picked >= 0 && i === quiz.answer) cls += ' ok';
            else if (picked === i) cls += ' bad';
            return (
              <button type="button" key={`${quiz.ko}-${i}`} className={cls} onClick={() => pick(i)}>
                {o}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PairsRush({ pool, record, onAgain, onMenu }: GameProps) {
  const pairs = useMemo(() => makePairs(pool, PAIRS_N), [pool]);
  const left = useMemo(() => shuffle(pairs.map((p) => p[0])), [pairs]);
  const right = useMemo(() => shuffle(pairs.map((p) => p[1])), [pairs]);
  const map = useMemo(() => new Map(pairs), [pairs]);
  const [selKo, setSelKo] = useState<string | null>(null);
  const [selRu, setSelRu] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [miss, setMiss] = useState<[string, string] | null>(null);
  const [missed, setMissed] = useState<{ ko: string; ru: string }[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [award, setAward] = useState<Award | null>(null);
  const [total, setTotal] = useState(0);
  const startAt = useRef(0);
  const penalty = useRef(0);
  const sent = useRef(false);
  const complete = matched.length === pairs.length;

  useEffect(() => {
    startAt.current = Date.now();
    const id = window.setInterval(() => setElapsed(Date.now() - startAt.current + penalty.current), 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!complete || sent.current) return;
    sent.current = true;
    const ms = Date.now() - startAt.current + penalty.current;
    setTotal(ms);
    void (async () => {
      const res = await awardGame({ kind: 'pairs', ms });
      await markActive(Date.now());
      sfx(res.levelUp ? 'level' : 'win');
      setAward(res);
    })();
  }, [complete]);

  const tryMatch = (ko: string | null, ru: string | null) => {
    if (!ko || !ru) return;
    if (map.get(ko) === ru) {
      sfx('ok');
      setMatched((m) => [...m, ko]);
    } else {
      sfx('bad');
      penalty.current += PAIRS_PENALTY_MS;
      setMissed((m) => [...m, { ko, ru: map.get(ko) ?? '' }]);
      setMiss([ko, ru]);
      window.setTimeout(() => setMiss(null), 500);
    }
    setSelKo(null);
    setSelRu(null);
  };

  if (complete) {
    const best = record > 0 ? Math.min(record, total) : total;
    return <Result title="Пары на скорость" big={seconds(total)} line={`Шесть пар за ${seconds(total)}. Рекорд: ${seconds(best)}.`} award={award} missed={missed} onAgain={onAgain} onMenu={onMenu} />;
  }

  const matchedRu = matched.map((ko) => map.get(ko));
  return (
    <div className="learn" data-game="pairs">
      <GameHead onMenu={onMenu}>
        <div className="label grow">Пары на скорость</div>
        <div className="xp-pill" style={{ alignSelf: 'center' }} role="timer">
          {seconds(elapsed)}
        </div>
      </GameHead>
      <div className="learn-body">
        <h2 className="prompt">Соедините слово и перевод</h2>
        <div className="pairs">
          <div className="col" style={{ gap: 10 }}>
            {left.map((ko) => {
              const done = matched.includes(ko);
              const cls = done ? 'done' : miss?.[0] === ko ? 'miss shake' : selKo === ko ? 'sel' : '';
              return (
                <button
                  type="button"
                  key={ko}
                  className={`pair ko ${cls}`}
                  disabled={done}
                  data-pair={ko}
                  onClick={() => {
                    setSelKo(ko);
                    tryMatch(ko, selRu);
                  }}
                >
                  {ko}
                </button>
              );
            })}
          </div>
          <div className="col" style={{ gap: 10 }}>
            {right.map((ru) => {
              const done = matchedRu.includes(ru);
              const cls = done ? 'done' : miss?.[1] === ru ? 'miss shake' : selRu === ru ? 'sel' : '';
              return (
                <button
                  type="button"
                  key={ru}
                  className={`pair ${cls}`}
                  disabled={done}
                  data-pair={pairs.find((p) => p[1] === ru)?.[0]}
                  onClick={() => {
                    setSelRu(ru);
                    tryMatch(selKo, ru);
                  }}
                >
                  {ru}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function Listen({ pool, record, onAgain, onMenu }: GameProps) {
  const [n, setN] = useState(0);
  const [quiz, setQuiz] = useState<Quiz>(() => makeQuiz(pool, 'ko'));
  const [picked, setPicked] = useState(-1);
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState<Quiz[]>([]);
  const [over, setOver] = useState(false);
  const [award, setAward] = useState<Award | null>(null);
  const sent = useRef(false);

  useEffect(() => {
    speak(quiz.ko);
  }, [quiz]);

  const pick = (i: number) => {
    if (picked >= 0) return;
    const ok = i === quiz.answer;
    setPicked(i);
    sfx(ok ? 'ok' : 'bad');
    if (ok) setScore((s) => s + 1);
    else setMissed((m) => [...m, quiz]);
  };

  const next = () => {
    stopSpeaking();
    if (n + 1 >= LISTEN_N) {
      setOver(true);
      if (sent.current) return;
      sent.current = true;
      void (async () => {
        const res = await awardGame({ kind: 'listen', score });
        if (score > 0) await markActive(Date.now());
        sfx(res.levelUp ? 'level' : 'win');
        setAward(res);
      })();
      return;
    }
    setN(n + 1);
    setPicked(-1);
    setQuiz((q) => makeQuiz(pool, 'ko', Math.random, q.ko));
  };

  if (over) {
    const best = Math.max(record, score);
    return <Result title="На слух" big={`${score} из ${LISTEN_N}`} line={`Вы узнали на слух ${wordsN(score)} из ${LISTEN_N}. Рекорд: ${best}.`} award={award} missed={missed} onAgain={onAgain} onMenu={onMenu} />;
  }

  const checked = picked >= 0;
  return (
    <div className="learn" data-game="listen" data-answer={quiz.answer}>
      <GameHead onMenu={onMenu}>
        <div className="bar light grow" role="progressbar" aria-valuenow={n} aria-valuemin={0} aria-valuemax={LISTEN_N} aria-label="Прогресс раунда">
          <i style={{ width: `${Math.round((n / LISTEN_N) * 100)}%` }} />
        </div>
        <div className="eyebrow" style={{ minWidth: 44, textAlign: 'right' }}>
          {n + 1}/{LISTEN_N}
        </div>
      </GameHead>
      <div className="learn-body">
        <div className="label">На слух · какое слово прозвучало?</div>
        <div className="quiz-word">
          <button type="button" className="play-big" aria-label="Послушать ещё раз" onClick={() => speak(quiz.ko)}>
            <Icon name="speaker" size={32} />
          </button>
          {checked && (
            <div className="quiz-reveal">
              <span className="ko">{quiz.ko}</span> · {quiz.ru}
            </div>
          )}
        </div>
        <div className="options grid">
          {quiz.options.map((o, i) => {
            let cls = 'option ko';
            if (checked && i === quiz.answer) cls += ' ok';
            else if (checked && picked === i) cls += ' bad';
            else if (checked) cls += ' dim';
            return (
              <button type="button" key={`${n}-${i}`} className={cls} style={{ fontSize: o.length > 5 ? 18 : 22 }} onClick={() => pick(i)}>
                {o}
              </button>
            );
          })}
        </div>
      </div>
      <div className="learn-foot">
        <button type="button" className="btn" disabled={!checked} onClick={next}>
          {n + 1 >= LISTEN_N ? 'Итог' : 'Дальше'}
        </button>
      </div>
    </div>
  );
}
