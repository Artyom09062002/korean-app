import { PhraseShelf } from './Repeat';
import { Pronounce } from './Practice';
import { db } from '../db';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Go } from '../App';
import { speak, stopSpeaking } from '../audio';
import { UNIT_BY_ID, UNITS, WORDS } from '../content';
import { markActive, type CardRow } from '../db';
import { awardReview, awardReviewDone, type Award } from '../game';
import { useCards, useDueCards, useNow, useSettings } from '../hooks';
import { wordImage } from '../images';
import { sfx } from '../sfx';
import { direction, dueCards, dueCount, humanDue, preview, rate, Rating, type Grade } from '../srs';
import { Art, plural, sizeClass, SlowButton, SpeakButton, wordsN } from '../ui/common';
import { AwardSummary, pointsN } from '../ui/Game';
import { Icon } from '../ui/Icon';

export function Cards({ go }: { go: Go }) {
  const now = useNow();
  const cards = useCards();
  const due = useDueCards(now);
  const [filter, setFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  if (!cards || !due) return <div className="screen" />;

  const units = UNITS.filter((u) => cards.some((c) => (WORDS.get(c.ko)?.unit ?? c.unit) === u.id));
  const q = query.trim().toLowerCase();
  const rows = cards
    .map((c) => ({ c, w: WORDS.get(c.ko) }))
    .filter(({ c, w }) => w && (filter === 'all' || w.unit === filter) && (!q || c.ko.includes(q) || w.ru.toLowerCase().includes(q)))
    .sort((a, b) => a.c.due - b.c.due || a.c.added - b.c.added);
  const total = WORDS.size;
  const lapses = cards.reduce((n, c) => n + c.lapses, 0);
  const strong = cards.filter((c) => c.stability >= 21).length;
  const tomorrow = cards.filter((c) => c.due > now && humanDue(c.due, now) === 'завтра').length;

  return (
    <div className="screen">
      <div className="col" style={{ gap: 4 }}>
        <div className="eyebrow">Слова возвращаются сами, в нужный день</div>
        <h1 className="h1">Карточки</h1>
      </div>

      <PhraseShelf go={go} />
      <div className="hero">
        <div className="meta">{due.length > 0 ? `Сегодня ждут повторения: ${wordsN(due.length)}` : 'На сегодня всё повторено'}</div>
        <div className="hero-note" style={{ fontSize: 14 }}>
          {due.length > 0
            ? 'Посмотрите на слово, вспомните перевод и честно оцените, насколько легко это было. От оценки зависит, когда слово вернётся.'
            : cards.length === 0
              ? 'Карточки появятся после первого шага со словами.'
              : `Завтра ${plural(tomorrow, 'вернётся', 'вернутся', 'вернутся')} ${wordsN(tomorrow)}.`}
        </div>
        {due.length > 0 && (
          <button type="button" className="btn white" onClick={() => go({ name: 'review' })}>
            Повторить
          </button>
        )}
      </div>

      <div className="stats">
        <div className="stat">
          <b>{cards.length}</b>
          <span>в карточках из {total}</span>
        </div>
        <div className="stat">
          <b>{strong}</b>
          <span>помню дольше трёх недель</span>
        </div>
        <div className="stat">
          <b>{lapses}</b>
          <span>{plural(lapses, 'ошибка', 'ошибки', 'ошибок')} при повторении</span>
        </div>
      </div>

      {cards.length > 0 && (
        <>
          <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Найти слово или перевод" aria-label="Поиск по карточкам" />
          <div className="filters">
            <button type="button" className={`filter ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>
              Все
            </button>
            {units.map((u) => (
              <button type="button" key={u.id} className={`filter ${filter === u.id ? 'on' : ''}`} onClick={() => setFilter(u.id)}>
                {u.short}
              </button>
            ))}
          </div>
          <div className="list">
            {rows.map(({ c, w }) => (
              <button type="button" key={c.ko} className="list-row" onClick={() => speak(c.ko)}>
                <span className="thumb" aria-hidden="true">
                  <Art name={wordImage(c.ko)}>{w!.emoji ?? '·'}</Art>
                </span>
                <span className="col grow">
                  <span className="ko">{c.ko}</span>
                  <span className="ru">{w!.ru}</span>
                </span>
                <span className="when">{humanDue(c.due, now)}</span>
              </button>
            ))}
            {rows.length === 0 && <div className="list-row sub">Ничего не найдено.</div>}
          </div>
        </>
      )}
    </div>
  );
}

type QueueItem = { row: CardRow; again?: boolean };

const GRADES: { g: Grade; label: string; cls: string }[] = [
  { g: Rating.Again, label: 'Не помню', cls: 'g1' },
  { g: Rating.Hard, label: 'С трудом', cls: 'g2' },
  { g: Rating.Good, label: 'Помню', cls: 'g3' },
  { g: Rating.Easy, label: 'Легко', cls: 'g4' },
];

export function Review({ onExit }: { onExit: () => void }) {
  const settings = useSettings();
  const [queue, setQueue] = useState<QueueItem[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [shown, setShown] = useState(false);
  const [count, setCount] = useState(0);
  const [summary, setSummary] = useState<Award | null>(null);
  const finished = Boolean(queue) && idx >= (queue?.length ?? 0);

  // повторение закончено: бонус за пустую очередь и проверка достижений, один раз
  useEffect(() => {
    if (!finished || count === 0 || summary) return;
    let alive = true;
    (async () => {
      const award = await awardReviewDone((await dueCount()) === 0);
      if (!alive) return;
      sfx(settings.scores && award.levelUp ? 'level' : 'win');
      setSummary(award);
    })();
    return () => {
      alive = false;
    };
  }, [finished, count, summary]);

  useEffect(() => {
    let alive = true;
    dueCards().then((rows) => {
      if (alive) setQueue(rows.slice(0, 40).map((row) => ({ row })));
    });
    return () => {
      alive = false;
      stopSpeaking();
    };
  }, []);

  const grading = useRef(false);
  const [failed,setFailed] = useState(false);
  const item = queue?.[idx];
  const w = item && WORDS.get(item.row.ko);
  const dir = item ? (item.again ? 'kr' : direction(item.row)) : 'kr';
  const now = Date.now();
  const next = useMemo(() => (item && !item.again ? preview(item.row, now) : null), [item]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (item && dir === 'kr' && settings.autoplay) speak(item.row.ko);
  }, [item, dir, settings.autoplay]);

  if (!queue) return <div className="learn" />;

  if (!item || !w) {
    return (
      <div className="done">
        <div className="done-mark">
          <Icon name="check" size={46} stroke={2.5} />
        </div>
        <h1 className="h1" style={{ fontSize: 32 }}>{count > 0 ? 'Повторение закончено' : 'Повторять пока нечего'}</h1>
        {settings.scores && count > 0 && <span className="xp-pill">+{pointsN(count + (summary?.gained ?? 0))}</span>}
        <p style={{ fontSize: 16, lineHeight: 1.5, color: 'var(--ink-2)' }}>
          {count > 0
            ? `Вы повторили ${wordsN(count)}. ${settings.scores && summary && summary.gained > 0 ? 'Очередь пуста: за это бонус. ' : ''}Каждое слово вернётся в тот день, когда начнёт забываться.`
            : 'Новые карточки появляются после шагов со словами.'}
        </p>
        {settings.scores && summary && <AwardSummary award={summary} />}
        <button type="button" className="btn" onClick={onExit}>
          Готово
        </button>
      </div>
    );
  }

  const advance = () => {
    stopSpeaking();
    setShown(false);
    setIdx((i) => i + 1);
  };

  const grade = async (g: Grade) => {
    if (grading.current) return;
    grading.current = true;
    try {
      await db.transaction('rw', [db.kv,db.cards,db.steps,db.log], async () => {
        await rate(item.row.ko, g, 'review');
        await awardReview();
        if (count === 0) await markActive(Date.now());
      });
      setFailed(false);
    } catch {setFailed(true);return;}
    finally {grading.current=false;}
    setCount((n) => n + 1);
    if (g === Rating.Again) setQueue((q) => (q ? [...q, { row: item.row, again: true }] : q));
    advance();
  };

  const reveal = () => {
    setShown(true);
    if (dir === 'rk') speak(item.row.ko);
  };

  const unit = UNIT_BY_ID.get(w.unit);
  const progress = Math.round((idx / queue.length) * 100);

  return (
    <div className="learn" style={{ ['--topic' as string]: unit?.color ?? 'var(--primary)' }}>
      <div className="learn-head">
        <button type="button" className="icon-btn" aria-label="Закончить повторение" onClick={onExit}>
          <Icon name="close" size={20} stroke={2.5} />
        </button>
        <div className="bar light grow" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Прогресс повторения">
          <i style={{ width: `${progress}%` }} />
        </div>
        <div className="eyebrow" style={{ minWidth: 44, textAlign: 'right' }}>
          {idx + 1}/{queue.length}
        </div>
      </div>
      <div className="learn-body">
        <div className="label">{item.again ? 'Ещё раз: слово, которое не вспомнилось' : item.row.reps === 0 ? 'Новое слово из уроков чтения. Знаете его?' : dir === 'kr' ? 'Что значит это слово?' : 'Как это по-корейски?'}</div>
        <div className="flash">
          {dir === 'kr' ? (
            <>
              <div className={`word-ko ko ${sizeClass(w.ko)}`}>{w.ko}</div>
              <div className="row" style={{ gap: 8 }}>
                <SpeakButton text={w.ko} variant="big" />
                <SlowButton text={w.ko} />
                <Pronounce text={w.ko}/>
              </div>
            </>
          ) : (
            <>
              <div className="emoji" aria-hidden="true">
                <Art name={wordImage(w.ko)}>{w.emoji ?? ''}</Art>
              </div>
              <div className="word-ru" style={{ fontSize: 26 }}>{w.ru}</div>
            </>
          )}
          {shown && (
            <>
              <div style={{ height: 2, alignSelf: 'stretch', background: 'var(--line-soft)' }} />
              {dir === 'kr' ? (
                <div className="word-ru" style={{ fontSize: 24 }}>
                  <span className="thumb"><Art name={wordImage(w.ko)}>{w.emoji}</Art></span>{' '}
                  {w.ru}
                </div>
              ) : (
                <>
                  <div className={`word-ko ko ${sizeClass(w.ko)}`}>{w.ko}</div>
                  <div className="row" style={{ gap: 8 }}>
                    <SpeakButton text={w.ko} variant="big" />
                    <SlowButton text={w.ko} />
                <Pronounce text={w.ko}/>
                  </div>
                </>
              )}
            </>
          )}
        </div>
        {shown && w.ex && (
          <div className="example">
            <div className="col grow" style={{ gap: 4 }}>
              <div className="ko">{w.ex[0]}</div>
              <div className="ru">{w.ex[1]}</div>
            </div>
            <SpeakButton text={w.ex[0]} label="Слушать пример" />
          </div>
        )}
        {shown && w.note && <div className="note">{w.note}</div>}
      </div>
      <div className="learn-foot">
        {failed && <p className="note" role="alert">Не удалось сохранить оценку. Повторите попытку.</p>}
        {!shown ? (
          <button type="button" className="btn" onClick={reveal}>
            Показать ответ
          </button>
        ) : item.again ? (
          <button type="button" className="btn" onClick={advance}>
            Дальше
          </button>
        ) : (
          <>
            <div className="sub" style={{ textAlign: 'center' }}>Насколько легко вспомнилось?</div>
            <div className="grades">
              {GRADES.map(({ g, label, cls }) => (
                <button type="button" key={g} className={`grade ${cls}`} onClick={() => grade(g)}>
                  {label}
                  <small>{next ? humanDue(next[g], now) : ''}</small>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
