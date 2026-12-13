import { useEffect, useRef, useState } from 'react';
import { speak, stopSpeaking } from '../audio';
import { WORDS } from '../content';
import { markActive } from '../db';
import { shuffle } from '../engine';
import { useSettings } from '../hooks';
import { wordImage } from '../images';
import { picnicSet, picnicWords } from '../picnic';
import { sfx } from '../sfx';
import { Art, SpeakButton } from '../ui/common';
import { Icon } from '../ui/Icon';

function rounds() {
  return shuffle(picnicSet)
    .slice(0, 5)
    .map((ko) => ({
      ko,
      options: shuffle([ko, ...shuffle(picnicSet.filter((s) => s !== ko)).slice(0, 3)]),
    }));
}
function Drawing({ ko }: { ko: string }) {
  return <Art name={wordImage(ko)}>{WORDS.get(ko)?.emoji}</Art>;
}

export function Picnic({ onExit }: { onExit: () => void }) {
  const [items, setItems] = useState(rounds);
  const [i, setI] = useState(0);
  const [miss, setMiss] = useState('');
  const [picked, setPicked] = useState(false);
  const [hint, setHint] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [error, setError] = useState(false);
  const { autoplay } = useSettings();
  const item = items[i];
  const words = items.map((it) => it.ko);
  const found = i + (picked ? 1 : 0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    setQuiet(false);
    if (autoplay && item && !document.hidden) speak(item.ko, undefined, undefined, undefined, () => setQuiet(true));
    return () => stopSpeaking();
  }, [item, autoplay]);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      stopSpeaking();
    },
    []
  );
  function choose(ko: string) {
    if (!item || picked) return;
    if (ko !== item.ko) {
      setMiss(ko);
      setHint(true);
      sfx('tap');
      return;
    }
    setPicked(true);
    setMiss('');
    setHint(true);
    sfx(i === items.length - 1 ? 'win' : 'ok');
    if (i === items.length - 1) void markActive(Date.now()).catch(() => setError(true));
    timer.current = window.setTimeout(() => {
      setI((n) => n + 1);
      setPicked(false);
      setHint(false);
    }, 1450);
  }
  const ending = words.includes('우산')
    ? 'Зонт с собой. Значит, дождя точно не будет.'
    : words.includes('책')
      ? 'Книга с собой. Идеально для чтения первых двух страниц и долгого сна под деревом.'
      : words.includes('젓가락')
        ? 'Палочки на месте. Теперь можно угоститься и из соседней корзинки.'
        : 'Осталось найти место у реки и уговорить голубей сесть за другой стол.';
  return (
    <div className="learn picnic">
      <div className="learn-head">
        <button type="button" className="icon-btn" aria-label="Закрыть пикник" onClick={onExit}>
          <Icon name="close" />
        </button>
        <h1 className="h2 grow">На пикник</h1>
        <b className="sub">
          В сумке {found} из {items.length}
        </b>
      </div>
      <div className="learn-body">
        <div className="picnic-bag" aria-label="В сумке">
          {words.map((ko, n) => (
            <div key={ko}>{n < found ? <Drawing ko={ko} /> : null}</div>
          ))}
        </div>
        {item ? (
          <>
            <div className="picnic-question">
              <p>Что возьмём с собой?</p>
              <div className="row">
                <div className="ko" lang="ko">
                  {item.ko}
                </div>
                <SpeakButton key={item.ko} text={item.ko} label="Слушать слово" />
              </div>
              <div aria-live="polite">
                {hint || quiet ? (
                  <b>{picnicWords[item.ko]}</b>
                ) : (
                  <button type="button" className="btn quiet" onClick={() => setHint(true)}>
                    Подсказка
                  </button>
                )}
              </div>
            </div>
            <div key={i} className="picnic-grid">
              {item.options.map((ko) => (
                <button
                  type="button"
                  key={ko}
                  aria-label={picnicWords[ko]}
                  className={picked && ko === item.ko ? 'found' : miss === ko ? 'other' : ''}
                  onClick={() => choose(ko)}
                  disabled={picked}
                >
                  <Drawing ko={ko} />
                </button>
              ))}
            </div>
            <p className="picnic-note" aria-live="polite">
              {picked ? (
                'В сумке!'
              ) : miss ? (
                <>
                  <span className="ko" lang="ko">
                    {miss}
                  </span>{' '}
                  — {picnicWords[miss]}. Попробуйте ещё.
                </>
              ) : (
                'Слушайте слово и выбирайте картинку.'
              )}
            </p>
          </>
        ) : (
          <>
            <h2 className="h1">Всё, идём к Хангану!</h2>
            <p>{ending}</p>
            <div className="card picnic-recap">
              {words.map((ko) => (
                <div className="row" key={ko}>
                  <Drawing ko={ko} />
                  <div className="grow">
                    <b className="ko" lang="ko">
                      {ko}
                    </b>
                    <div className="sub">{picnicWords[ko]}</div>
                  </div>
                  <SpeakButton text={ko} />
                </div>
              ))}
            </div>
            {error && <p role="alert">Не удалось отметить день занятия.</p>}
          </>
        )}
      </div>
      {!item && (
        <div className="learn-foot">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setItems(rounds());
              setI(0);
              setError(false);
            }}
          >
            Собрать ещё раз
          </button>
        </div>
      )}
    </div>
  );
}
