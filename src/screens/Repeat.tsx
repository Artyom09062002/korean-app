import { useEffect, useRef, useState } from 'react';
import type { Go } from '../App';
import { speak, stopSpeaking } from '../audio';
import { UNIT_BY_ID } from '../content';
import { useKv, useNow, useSettings } from '../hooks';
import { RECALL, forgetLine, linesOf, rateLine, remember, selectSet, targetId, validTarget, type ReviewLine, type Target } from '../recall';
import { Icon } from '../ui/Icon';
import { SpeakButton, plural } from '../ui/common';

export function SaveLine({ unit, ko, ru, origin, preview = false }: Target & { preview?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);
  const rows = linesOf(useKv(RECALL, []));
  if (!validTarget(ko, ru)) return null;
  const isSaved = done && rows.some((r) => r.id === targetId(ko));
  return (
    <div className="save-line">
      {preview && (
        <>
          <div className="ko" lang="ko">
            {ko}
          </div>
          <p className="sub">{ru}</p>
        </>
      )}
      <button
        type="button"
        className="save-tomorrow"
        disabled={busy || isSaved}
        onClick={async () => {
          setBusy(true);
          setError(false);
          try {
            await remember({ unit, ko, ru, origin });
            setDone(true);
          } catch {
            setError(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Icon name={isSaved ? 'check' : 'clock'} size={18} />
        {isSaved ? 'В повторе на завтра' : 'Повторить завтра'}
      </button>
      {error && <p role="alert">Не удалось сохранить фразу.</p>}
    </div>
  );
}

const attribution = { lesson: 'Из урока', chat: 'Из диалога с ИИ', scene: 'Из репетиции' };
const countText = (n: number) => n + ' ' + plural(n, 'фраза', 'фразы', 'фраз');
export function PhraseShelf({ go }: { go: Go }) {
  const list = linesOf(useKv(RECALL, [])).sort((a, b) => a.due - b.due);
  const now = useNow();
  const [remove, setRemove] = useState('');
  const [error, setError] = useState(false);
  if (!list.length) return null;
  const due = selectSet(list, now);
  return (
    <section className="card saved-lines">
      <details>
        <summary>Трудные фразы · {list.length}</summary>
        <p className="sub">Здесь собраны образцы из уроков и фразы, которые вы сохранили. Они попадут в копию прогресса.</p>
        {list.map((row) => (
          <div key={row.id} className="saved-row">
            <div className="row">
              <div className="ko grow" lang="ko">
                {row.ko}
              </div>
              <SpeakButton text={row.ko} />
            </div>
            <p>{row.ru}</p>
            <div className="row">
              <span className="sub grow">
                {attribution[row.origin]} ·{' '}
                {row.due <= now ? 'сегодня' : new Date(row.due).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
              </span>
              {remove === row.id ? (
                <>
                  <button type="button" className="btn quiet" onClick={() => setRemove('')}>
                    Отмена
                  </button>
                  <button
                    type="button"
                    className="btn quiet"
                    onClick={async () => {
                      try {
                        await forgetLine(row.id);
                        setRemove('');
                      } catch {
                        setError(true);
                      }
                    }}
                  >
                    Удалить
                  </button>
                </>
              ) : (
                <button type="button" className="icon-btn" aria-label={'Убрать из повтора ' + row.ko} onClick={() => setRemove(row.id)}>
                  <Icon name="close" size={18} />
                </button>
              )}
            </div>
          </div>
        ))}
        {error && <p role="alert">Не удалось обновить список.</p>}
      </details>
      {due.length > 0 ? (
        <button className="btn small" onClick={() => go({ name: 'recall' })}>
          Вспомнить вслух · {due.length}
        </button>
      ) : (
        <div className="sub">Ближайший повтор {new Date(list[0].due).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</div>
      )}
    </section>
  );
}

export function Recall({ go }: { go: Go }) {
  const rows = useKv<ReviewLine[]>(RECALL, []);
  const { scores } = useSettings();
  const [batch, setBatch] = useState<ReviewLine[]>();
  const [idx, setIdx] = useState(0);
  const [shown, setShown] = useState(false);
  const [recalled, setRecalled] = useState(0);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    if (rows && !batch) setBatch(selectSet(linesOf(rows), Date.now()));
  }, [rows, batch]);
  useEffect(() => () => stopSpeaking(), []);
  const row = batch?.[idx];
  useEffect(() => {
    if (!row || shown) return;
    const id = window.setTimeout(
      () => {
        if (!document.hidden) {
          setShown(true);
          speak(row.ko, undefined, undefined, 'me');
        }
      },
      Math.max(5200, Math.min(15000, row.ko.length * 380))
    );
    return () => clearTimeout(id);
  }, [row, shown]);
  async function grade(yes: boolean) {
    if (!row || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(false);
    stopSpeaking();
    try {
      await rateLine(row.id, yes);
      if (yes) setRecalled((n) => n + 1);
      setShown(false);
      setIdx((n) => n + 1);
    } catch {
      setError(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const more = selectSet(linesOf(rows), Date.now());
  if (!batch)
    return (
      <div className="screen" role="status">
        Загружаем фразы…
      </div>
    );
  return (
    <div className="learn remember-screen">
      <div className="learn-head">
        <button type="button" className="icon-btn" aria-label="Закрыть повтор фраз" onClick={() => go({ name: 'today' })}>
          <Icon name="close" />
        </button>
        <div className="bar light grow">
          <i style={{ width: (idx / Math.max(1, batch.length)) * 100 + '%' }} />
        </div>
        <b>
          {Math.min(idx + 1, batch.length)} / {batch.length}
        </b>
      </div>
      {row ? (
        <>
          <div className="learn-body">
            <div className="eyebrow">
              {attribution[row.origin]} · {UNIT_BY_ID.get(row.unit)?.short}
            </div>
            <h1 className="h1">Скажите вслух</h1>
            <div className="card recall-line">
              <p>{row.ru}</p>
              {shown ? (
                <div className="row">
                  <div className="ko grow" lang="ko">
                    {row.ko}
                  </div>
                  <SpeakButton text={row.ko} speaker="me" />
                </div>
              ) : (
                <div className="sub">Через несколько секунд прозвучит образец.</div>
              )}
            </div>
            <p className="sub">
              {shown
                ? 'Оцените, удалось ли передать смысл своими словами. Дословное совпадение не требуется.'
                : 'Микрофон не нужен. Ответ останется у вас.'}
            </p>
            {error && <p role="alert">Не удалось сохранить оценку. Повторите попытку.</p>}
          </div>
          <div className="learn-foot">
            {shown ? (
              <div className="row">
                <button type="button" className="btn small ghost grow" disabled={busy} onClick={() => grade(false)}>
                  Ещё завтра
                </button>
                <button type="button" className="btn small grow" disabled={busy} onClick={() => grade(true)}>
                  Получилось
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setShown(true);
                  speak(row.ko, undefined, undefined, 'me');
                }}
              >
                Показать образец
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="screen">
          <div className="done-mark">
            <Icon name="check" size={38} />
          </div>
          <h1 className="h1">{batch.length ? 'Повтор завершён' : 'Фразы на сегодня закончились'}</h1>
          {batch.length > 0 && (
            <p>
              {scores ? `Без подсказки получилось ${recalled} из ${batch.length}. ` : 'Готово! '}
              {batch.length > recalled
                ? 'Фразы, с которыми нужна помощь, вернутся завтра.'
                : 'Следующий повтор будет через несколько дней.'}
            </p>
          )}
          {!!more.length && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setIdx(0);
                setBatch(more);
                setRecalled(0);
              }}
            >
              Ещё {countText(more.length)}
            </button>
          )}
          <button type="button" className="btn ghost" onClick={() => go({ name: 'today' })}>
            На сегодня хватит
          </button>
        </div>
      )}
    </div>
  );
}
