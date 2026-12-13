import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Mistake } from '../ai';
import { MistakeHelp, Pronounce } from './Practice';
import { speak, speakAll, stopSpeaking } from '../audio';
import { getDialogue, getGrammar, HANGUL_LESSONS, WORDS } from '../content';
import { shuffle } from '../engine';
import { sfx } from '../sfx';
import type { Grammar, Item } from '../types';
import { sceneImage, wordImage } from '../images';
import { Art, sizeClass, SlowButton, SpeakButton } from '../ui/common';
import { Icon } from '../ui/Icon';

type Done = (ok: boolean) => void;

function Frame({ label, children, foot }: { label: string; children: ReactNode; foot: ReactNode }) {
  return (
    <>
      <div className="learn-body">
        <div className="label">{label}</div>
        {children}
      </div>
      <div className="learn-foot">{foot}</div>
    </>
  );
}

function Next({ onClick, label = 'Дальше', disabled }: { onClick: () => void; label?: string; disabled?: boolean }) {
  return (
    <button type="button" className="btn" onClick={onClick} disabled={disabled}>
      {label}
    </button>
  );
}

function Feedback({ ok, answer, why, hear, mistake }: { ok: boolean; answer?: string; why?: string; hear?: string; mistake?: Mistake }) {
  return (
    <div className={`feedback ${ok ? 'ok' : 'bad'}`} role="status">
      <div className="row">
        <b className="grow">{ok ? 'Получилось!' : 'Попробуем ещё раз чуть позже'}</b>
        {hear && <SpeakButton text={hear} label="Слушать правильный ответ" />}
      </div>
      {!ok && answer && (
        <p>
          Подходит <span className="ko">{answer}</span>
        </p>
      )}
      {why && <p>{why}</p>}
      {!ok && mistake && <MistakeHelp mistake={mistake} />}
    </div>
  );
}

// ---------- презентации ----------

export function IntroView({ item, onDone }: { item: Extract<Item, { k: 'intro' }>; onDone: Done }) {
  return (
    <Frame label={item.label} foot={<Next onClick={() => onDone(true)} label="Начать" />}>
      <h2 className="gram-title">{item.title}</h2>
      <div className="explain">
        {item.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </Frame>
  );
}

export function LetterView({ item, onDone }: { item: Extract<Item, { k: 'letter' }>; onDone: Done }) {
  const { letter } = item;
  useEffect(() => {
    speak(letter.say);
  }, [letter.say]);
  return (
    <Frame label={item.label} foot={<Next onClick={() => onDone(true)} />}>
      <div className="picture letter ko">{letter.ch}</div>
      <div className="row" style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div className="col" style={{ gap: 2 }}>
          <div className="word-ko ko">{letter.say}</div>
          <div className="word-ru">читается: {letter.hint}</div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <SpeakButton text={letter.say} variant="big" />
          <SlowButton text={letter.say} />
        </div>
      </div>
      <div className="note">{letter.tip}</div>
    </Frame>
  );
}

export function WordView({ item, onDone, autoplay }: { item: Extract<Item, { k: 'word' }>; onDone: Done; autoplay: boolean }) {
  const w = WORDS.get(item.ko);
  useEffect(() => {
    if (autoplay) speak(item.ko);
  }, [item.ko, autoplay]);
  if (!w) return <Frame label={item.label} foot={<Next onClick={() => onDone(true)} />}>{item.ko}</Frame>;
  return (
    <Frame label={item.label} foot={<Next onClick={() => onDone(true)} />}>
      <div className="picture" role="img" aria-label={w.ru}>
        <Art name={wordImage(w.ko)}>{w.emoji ?? w.ko.slice(0, 1)}</Art>
      </div>
      <div className="word-head">
        <div className={`word-ko ko ${sizeClass(w.ko)}`}>{w.ko}</div>
        {w.tr && <div className="reading">читается «{w.tr}»</div>}
        <div className="word-ru">{w.ru}</div>
      </div>
      <div className="word-actions">
        <SpeakButton text={w.ko} variant="big" />
        <SlowButton text={w.ko} />
        <Pronounce text={w.ko} />
      </div>
      {w.ex && (
        <div className="example">
          <div className="col grow" style={{ gap: 4 }}>
            <div className="ko">{w.ex[0]}</div>
            <div className="ru">{w.ex[1]}</div>
          </div>
          <div className="col"><SpeakButton text={w.ex[0]} label="Слушать пример" /><Pronounce text={w.ex[0]}/></div>
        </div>
      )}
      {w.note && <div className="note">{w.note}</div>}
    </Frame>
  );
}

/** Прямой перевод конструкции: что она значит сама по себе, без примера */
export function Means({ g }: { g: Grammar }) {
  return (
    <div className="means">
      <div className="means-label">Прямой перевод</div>
      {g.means.map(([ko, ru]) => (
        <div className="mean" key={ko}>
          <span className="ko">{ko}</span>
          <span className="mean-ru">{ru}</span>
        </div>
      ))}
    </div>
  );
}

export function GrammarView({ item, onDone }: { item: Extract<Item, { k: 'grammar' }>; onDone: Done }) {
  const g = getGrammar(item.unit, item.id);
  if (!g) return <Frame label={item.label} foot={<Next onClick={() => onDone(true)} />}>{item.id}</Frame>;
  return (
    <Frame label={item.label} foot={<Next onClick={() => onDone(true)} label="Понятно, к упражнениям" />}>
      <h2 className="gram-title">{g.title}</h2>
      <Means g={g} />
      <div className="pattern ko">{g.pattern}</div>
      <div className="explain">
        {g.explain.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      {g.examples.map(([ko, ru]) => (
        <div className="example" key={ko}>
          <div className="col grow" style={{ gap: 4 }}>
            <div className="ko">{ko}</div>
            <div className="ru">{ru}</div>
          </div>
          <div className="col"><SpeakButton text={ko} label="Слушать пример" /><Pronounce text={ko}/></div>
        </div>
      ))}
      {g.mistakes?.map((m) => (
        <div className="note" key={m}>
          <b>Частая ошибка. </b>
          {m}
        </div>
      ))}
    </Frame>
  );
}

export function DialogueView({ item, onDone }: { item: Extract<Item, { k: 'dialogue' }>; onDone: Done }) {
  const d = getDialogue(item.unit, item.id);
  const [showRu, setShowRu] = useState(false);
  const [playing, setPlaying] = useState(-1);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      stopRef.current?.();
      stopSpeaking();
    },
    [],
  );
  if (!d) return <Frame label={item.label} foot={<Next onClick={() => onDone(true)} />}>{item.id}</Frame>;
  const toggleAll = () => {
    if (stopRef.current) {
      stopRef.current();
      stopRef.current = null;
      setPlaying(-1);
      return;
    }
    stopRef.current = speakAll(
      d.lines,
      setPlaying,
      () => {
        stopRef.current = null;
        setPlaying(-1);
      },
    );
  };
  return (
    <Frame label={item.label} foot={<Next onClick={() => onDone(true)} />}>
      <Art name={sceneImage(d.id)} alt={d.title} />
      <div className="col" style={{ gap: 4 }}>
        <h2 className="gram-title">{d.title}</h2>
        <div className="sub">{d.place}. Послушайте сцену целиком, потом откройте перевод.</div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn small tight" style={{ flex: 1 }} onClick={toggleAll}>
          <Icon name={playing >= 0 ? 'stop' : 'play'} size={20} />
          {playing >= 0 ? 'Остановить' : 'Слушать сцену'}
        </button>
        <button type="button" className="btn ghost small tight" style={{ flex: 1 }} onClick={() => setShowRu((v) => !v)}>
          {showRu ? 'Скрыть перевод' : 'Показать перевод'}
        </button>
      </div>
      {d.lines.map((line, i) => {
        const me = line.who === 'me';
        const name = me ? 'Я' : d.cast[line.who];
        return (
          <div className={`chat-row ${me ? 'me' : ''}`} key={`${i}-${line.ko}`}>
            <div className="avatar-wrap">
              <div className="avatar" style={me ? { background: 'var(--primary)' } : undefined}>
                {me ? 'Я' : <Icon name="person" size={22} />}
              </div>
              {!me && <span>{name}</span>}
            </div>
            <div className={`bubble ${playing === i ? 'playing' : ''}`}>
              <div className="row" style={{ gap: 8 }}>
                <div className="ko grow">{line.ko}</div>
                <div className="col">
                  <SpeakButton text={line.ko} speaker={me ? "me" : "partner"} label="Слушать реплику" />
                  {me && playing < 0 && <Pronounce text={line.ko}/>}
                </div>
              </div>
              {showRu && <div className="ru">{line.ru}</div>}
            </div>
          </div>
        );
      })}
    </Frame>
  );
}

// ---------- упражнения ----------

type ChoiceItem = Extract<Item, { k: 'choice' }>;

const letterAudio = new Map(HANGUL_LESSONS.flatMap(l=>l.letters.map(x=>[x.ch,x.say] as const)));
function correctAudio(item: ChoiceItem): string | undefined {
  const answer = item.options[item.answer];
  if (item.stem.s === 'gap') return item.stem.q.replace(/_+/, answer);
  if (item.stem.s === 'listen') return item.stem.ko;
  if (item.koOptions) return letterAudio.get(answer) ?? answer;
  if (item.stem.s === 'ko') return letterAudio.get(item.stem.ko) ?? item.stem.ko;
  if (item.stem.s === 'chat') return item.stem.said;
  return undefined;
}

function StemView({ item, checked }: { item: ChoiceItem; checked: boolean }) {
  const [showRu, setShowRu] = useState(false);
  const { stem } = item;
  if (stem.s === 'ko') {
    return (
      <div className="stem-ko">
        <div className={`ko ${stem.ko.length > 7 ? 'long' : ''}`}>{stem.ko}</div>
        {(!stem.mute || checked) && <SpeakButton text={letterAudio.get(stem.ko) ?? stem.ko} variant="big" />}
      </div>
    );
  }
  if (stem.s === 'listen') {
    return (
      <div className="stem-listen">
        <button type="button" className="play-big" aria-label="Слушать" onClick={() => speak(stem.ko)}>
          <Icon name="speaker" size={32} />
        </button>
        <SlowButton text={stem.ko} />
        {checked && <div className="ko grow" style={{ fontSize: 20, fontWeight: 700 }}>{stem.ko}</div>}
      </div>
    );
  }
  if (stem.s === 'sign') return <div className={`signboard ko ${stem.sign.includes('\n') ? 'small' : ''}`}>{stem.sign}</div>;
  if (stem.s === 'gap') {
    const [before, after] = stem.q.split(/_+/);
    return (
      <div className="gap-line">
        <div className="ko">
          {before}
          <span className="blank">{checked ? item.options[item.answer] : ' '}</span>
          {after}
        </div>
        <div className="ru">{stem.ru}</div>
      </div>
    );
  }
  if (stem.s === 'chat') {
    return (
      <div className="chat-row">
        <div className="avatar-wrap">
          <div className="avatar">
            <Icon name="person" size={22} />
          </div>
          <span>{stem.who}</span>
        </div>
        <div className="bubble">
          <div className="row" style={{ gap: 8 }}>
            <div className="ko grow">{stem.said}</div>
            <SpeakButton speaker="partner" text={stem.said} label="Слушать реплику" />
          </div>
          {(showRu || checked) && <div className="ru">{stem.saidRu}</div>}
          {!showRu && !checked && (
            <button type="button" className="btn quiet" onClick={() => setShowRu(true)}>
              Показать перевод
            </button>
          )}
        </div>
      </div>
    );
  }
  return null;
}

export function ChoiceView({ item, onDone }: { item: ChoiceItem; onDone: Done }) {
  const [picked, setPicked] = useState(-1);
  const checked = picked >= 0;
  const ok = picked === item.answer;
  const hear = correctAudio(item);
  const stem = item.stem;
  useEffect(() => {
    if (stem.s === 'listen') speak(stem.ko);
    if (stem.s === 'chat') speak(stem.said, undefined, undefined, 'partner');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const context = stem.s === 'chat' ? stem.said : stem.s === 'gap' ? stem.q + ' · ' + stem.ru :
    stem.s === 'sign' ? stem.sign : stem.s === 'text' ? item.word ?? '' : stem.ko;
  const pick = (i: number) => {
    if (checked) return;
    setPicked(i);
    sfx(i === item.answer ? 'ok' : 'bad');
    const auto = stem.s === 'gap' || item.koOptions || (stem.s === 'ko' && stem.mute);
    if (auto && hear) speak(hear);
  };
  const short = item.options.every((o) => o.length <= 3);
  return (
    <Frame
      label={item.label}
      foot={
        <>
          {checked && <Feedback ok={ok} answer={item.options[item.answer]} why={item.why} hear={hear}
            mistake={{ task: item.prompt, context, chosen: item.options[picked], answer: item.options[item.answer], rule: item.why }} />}
          <Next onClick={() => onDone(ok)} disabled={!checked} />
        </>
      }
    >
      <h2 className="prompt">{item.prompt}</h2>
      <StemView item={item} checked={checked} />
      <div className={`options ${short ? 'grid' : ''}`}>
        {item.options.map((o, i) => {
          let cls = 'option';
          if (checked && i === item.answer) cls += ' ok';
          else if (checked && i === picked) cls += ' bad';
          else if (checked) cls += ' dim';
          return (
            <button type="button" key={`${i}-${o}`} className={`${cls} ${item.koOptions ? 'ko' : ''}`} onClick={() => pick(i)} aria-pressed={i === picked}>
              {o}
            </button>
          );
        })}
      </div>
    </Frame>
  );
}

export function BuildView({ item, onDone }: { item: Extract<Item, { k: 'build' }>; onDone: Done }) {
  const [built, setBuilt] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const target = item.answer.join(' ');
  const ok = built.map((i) => item.tiles[i]).join(' ') === target;
  const check = () => {
    setChecked(true);
    sfx(ok ? 'ok' : 'bad');
    speak(target);
  };
  return (
    <Frame
      label={item.label}
      foot={
        <>
          {checked && <Feedback ok={ok} answer={target} why={item.why} hear={target}
            mistake={{ task: 'Соберите фразу', context: item.ru, chosen: built.join(' '), answer: target, rule: item.why }} />}
          {checked ? <Next onClick={() => onDone(ok)} /> : <Next onClick={check} label="Проверить" disabled={built.length === 0} />}
        </>
      }
    >
      <h2 className="prompt">Соберите фразу</h2>
      <div className="word-ru">«{item.ru}»</div>
      <div className="build-line" aria-label="Ваш ответ">
        {built.map((i) => (
          <button type="button" key={i} className="tile in ko" disabled={checked} onClick={() => setBuilt((b) => b.filter((x) => x !== i))}>
            {item.tiles[i]}
          </button>
        ))}
      </div>
      <div className="bank">
        {item.tiles.map((t, i) => (
          <button type="button" key={`${i}-${t}`} className={`tile ko ${built.includes(i) ? 'used' : ''}`} disabled={checked || built.includes(i)} onClick={() => setBuilt((b) => [...b, i])}>
            {t}
          </button>
        ))}
      </div>
      <div className="sub">Нажимайте на слова по порядку. Нажатие на слово в ответе убирает его.</div>
    </Frame>
  );
}

export function PairsView({ item, onDone }: { item: Extract<Item, { k: 'pairs' }>; onDone: Done }) {
  const left = useMemo(() => shuffle(item.pairs.map((p) => p[0])), [item]);
  const right = useMemo(() => shuffle(item.pairs.map((p) => p[1])), [item]);
  const map = useMemo(() => new Map(item.pairs), [item]);
  const [selKo, setSelKo] = useState<string | null>(null);
  const [selRu, setSelRu] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [miss, setMiss] = useState<[string, string] | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const matchedRu = matched.map((ko) => map.get(ko));
  const tryMatch = (ko: string | null, ru: string | null) => {
    if (!ko || !ru) return;
    if (map.get(ko) === ru) {
      sfx('ok');
      setMatched((m) => [...m, ko]);
    } else {
      sfx('bad');
      setMistakes((n) => n + 1);
      setMiss([ko, ru]);
      window.setTimeout(() => setMiss(null), 600);
    }
    setSelKo(null);
    setSelRu(null);
  };
  const complete = matched.length === item.pairs.length;
  return (
    <Frame label={item.label} foot={<Next onClick={() => onDone(mistakes === 0)} disabled={!complete} />}>
      <h2 className="prompt">Соедините слово и перевод</h2>
      <div className="pairs">
        <div className="col" style={{ gap: 10 }}>
          {left.map((ko) => {
            const done = matched.includes(ko);
            const cls = done ? 'done' : miss?.[0] === ko ? 'miss' : selKo === ko ? 'sel' : '';
            return (
              <button
                type="button"
                key={ko}
                className={`pair ko ${cls}`}
                disabled={done}
                onClick={() => {
                  speak(ko);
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
            const cls = done ? 'done' : miss?.[1] === ru ? 'miss' : selRu === ru ? 'sel' : '';
            return (
              <button
                type="button"
                key={ru}
                className={`pair ${cls}`}
                disabled={done}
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
    </Frame>
  );
}
