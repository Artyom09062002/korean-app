import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import type { Go } from '../App';
import {
  checkKey,
  compareSpeech,
  converse,
  explainMistake,
  messageOf,
  transcribe,
  type Mistake,
  type Turn,
  type TutorReply,
} from '../ai';
import { stopSpeaking } from '../audio';
import { AI_KEY, db, kvDel, kvGet, kvSet } from '../db';
import type { Dialogue, Unit } from '../types';
import { Art, Sheet, SpeakButton } from '../ui/common';
import { sceneImage } from '../images';
import { Icon } from '../ui/Icon';

function useAccess() {
  const connected = useLiveQuery(async () => !!(await kvGet(AI_KEY, '')), []);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  return { connected, online };
}

export function KeySettings({ onChat }: { onChat: () => void }) {
  const { connected, online } = useAccess();
  const field = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [editing, setEditing] = useState(false);
  const [filled, setFilled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => () => pending.current?.abort(), []);
  function reset() {
    if (field.current) field.current.value = '';
    setFilled(false);
    setError('');
    setNotice('');
    setEditing(false);
  }
  async function apply() {
    const key = field.current?.value.trim();
    if (!key || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    setNotice('');
    let saving = false;
    try {
      const info = await checkKey(key, controller.signal);
      if (controller.signal.aborted) return;
      saving = true;
      await kvSet(AI_KEY, key);
      reset();
      setNotice(info || 'Ключ проверен. Можно начинать практику.');
    } catch (e) {
      if (!controller.signal.aborted)
        setError((saving ? 'Не удалось сохранить ключ на устройстве.' : messageOf(e)) + (connected ? ' Прежний ключ сохранён.' : ''));
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }
  async function remove() {
    if (pending.current) return;
    setBusy(true);
    try {
      await kvDel(AI_KEY);
      reset();
      setNotice('Ключ удалён с этого устройства.');
    } catch {
      setError('Не удалось удалить ключ. Проверьте доступ к хранилищу браузера.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card key-card" aria-label="Личный ключ OpenAI">
      <div className="row">
        <h2 className="h2 grow">OpenAI</h2>
        <span className={'key-state' + (connected && online ? ' active' : '')}>
          {connected && online && <Icon name="check" size={16} stroke={3} />}
          {!online ? 'Без сети' : connected === undefined ? 'Загрузка…' : connected ? 'Ключ сохранён' : 'По желанию'}
        </span>
      </div>
      <p className="sub">Для диалогов, проверки произношения и разбора ошибок. Записи курса доступны всем без ключа.</p>
      {connected !== undefined && (!connected || editing) && (
        <>
          <div className="row key-head">
            <label className="key-label grow" htmlFor="practice-key">
              {connected ? 'Новый ключ API' : 'Личный ключ API'}
            </label>
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">
              Создать ключ ↗
            </a>
          </div>
          <input
            ref={field}
            className="input"
            id="practice-key"
            type="password"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            placeholder="Вставьте ключ OpenAI"
            disabled={busy}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && online) void apply();
            }}
            onChange={(e) => {
              setFilled(!!e.currentTarget.value.trim());
              setError('');
              setNotice('');
            }}
          />
          <p className="sub">
            Ключ останется в этом браузере и не попадёт в копию прогресса. Используйте личное устройство. ИИ-запросы оплачиваются с
            вашего баланса API.
          </p>
          <div className="row">
            <button className="btn small grow" type="button" disabled={busy || !online || !filled} onClick={apply}>
              {busy ? 'Проверяем…' : 'Применить'}
            </button>
            {connected && (
              <button className="btn quiet" type="button" disabled={busy} onClick={reset}>
                Отмена
              </button>
            )}
          </div>
        </>
      )}
      {!online && <p className="sub">Для проверки ключа и работы с ИИ нужен интернет.</p>}
      {error && (
        <p className="note key-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="note" role="status">
          {notice}
        </p>
      )}
      {connected && !editing && (
        <>
          <div className="row key-demo">
            <button className="btn small grow" type="button" disabled={!online || busy} onClick={onChat}>
              Попробовать диалог
            </button>
            <Pronounce text="안녕하세요?" />
          </div>
          <div className="row key-actions">
            <button
              className="btn quiet"
              type="button"
              disabled={busy}
              onClick={() => {
                reset();
                setEditing(true);
              }}
            >
              Заменить ключ
            </button>
            <button className="btn quiet" type="button" disabled={busy} onClick={remove}>
              Удалить ключ
            </button>
          </div>
        </>
      )}
      <details className="sub">
        <summary>Как используются данные</summary>
        <p>
          Ключ хранится без шифрования. Его могут прочитать другие страницы на этом домене. Каждый профиль браузера использует свой
          ключ. На общем устройстве удалите ключ после занятия.
        </p>
        <p>
          При применении приложение запрашивает список моделей OpenAI. Проверка не расходует токены и не проверяет баланс. Аудиозаписи,
          реплики и задания отправляются напрямую в OpenAI только при использовании соответствующей функции.
        </p>
      </details>
    </section>
  );
}

export function MistakeHelp({ mistake }: { mistake: Mistake }) {
  const { connected, online } = useAccess();
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState('');
  const [error, setError] = useState('');
  useEffect(() => () => pending.current?.abort(), []);
  async function explain() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      const key = await kvGet(AI_KEY, '');
      if (controller.signal.aborted) return;
      const reply = await explainMistake(key, mistake, controller.signal);
      if (!controller.signal.aborted) setHelp(reply);
    } catch (e) {
      if (!controller.signal.aborted) setError(messageOf(e));
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }
  if (!connected) return null;
  if (help)
    return (
      <p className="ai-explanation" role="status">
        <b>Разбор ИИ</b> {help}
      </p>
    );
  return (
    <>
      <button className="ask-tutor" type="button" disabled={!online || busy} onClick={explain}>
        {!online ? 'Для разбора нужен интернет' : busy ? 'Разбираем ошибку…' : 'Объяснить ошибку с ИИ'}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

type State = 'idle' | 'permission' | 'recording' | 'sending';
type Recording = { mic?: MediaStream; recorder?: MediaRecorder; timer?: number; stop?: number; request: AbortController };
function release(rec: Recording) {
  clearInterval(rec.timer);
  clearTimeout(rec.stop);
  rec.mic?.getTracks().forEach((t) => t.stop());
}
function Recorder({
  onResult,
  disabled = false,
  onBusy,
}: {
  onResult: (value: string) => void;
  disabled?: boolean;
  onBusy?: (active: boolean) => void;
}) {
  const [state, setState] = useState<State>('idle');
  useEffect(() => {
    onBusy?.(state !== 'idle');
  }, [state, onBusy]);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const ref = useRef<Recording | null>(null);
  const { online, connected } = useAccess();
  const supported = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  const cancel = () => {
    const rec = ref.current;
    ref.current = null;
    if (!rec) return;
    rec.request.abort();
    if (rec.recorder?.state === 'recording') rec.recorder.stop();
    release(rec);
  };
  useEffect(() => {
    const hide = () => {
      if (document.hidden && ref.current) {
        cancel();
        setState('idle');
        setError('Запись отменена при сворачивании приложения.');
      }
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      cancel();
    };
  }, []);
  function stop() {
    const rec = ref.current;
    if (rec?.recorder?.state !== 'recording') return;
    rec.recorder.stop();
    release(rec);
    setState('sending');
  }
  async function start() {
    if (ref.current) return;
    const rec: Recording = { request: new AbortController() };
    ref.current = rec;
    setState('permission');
    setError('');
    setElapsed(0);
    stopSpeaking();
    try {
      rec.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
      if (ref.current !== rec) {
        release(rec);
        return;
      }
      const mimeType = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find((type) =>
        MediaRecorder.isTypeSupported?.(type)
      );
      const recorder = new MediaRecorder(rec.mic, mimeType ? { mimeType } : undefined);
      rec.recorder = recorder;
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      recorder.onerror = () => {
        if (ref.current !== rec) return;
        cancel();
        setState('idle');
        setError('Запись прервалась. Попробуйте ещё раз.');
      };
      recorder.onstop = async () => {
        release(rec);
        if (ref.current !== rec) return;
        setState('sending');
        try {
          const blob = new Blob(parts, { type: recorder.mimeType || parts[0]?.type });
          const key = await kvGet(AI_KEY, '');
          if (ref.current !== rec) return;
          const heard = await transcribe(blob, key, rec.request.signal);
          if (ref.current === rec) onResult(heard);
        } catch (e) {
          if (ref.current === rec) setError(messageOf(e));
        } finally {
          if (ref.current === rec) {
            ref.current = null;
            setState('idle');
          }
        }
      };
      recorder.start();
      setState('recording');
      rec.timer = window.setInterval(() => setElapsed((t) => t + 1), 1000);
      rec.stop = window.setTimeout(stop, 20000);
    } catch (e) {
      release(rec);
      if (ref.current !== rec) return;
      ref.current = null;
      setState('idle');
      setError(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Разрешите доступ к микрофону в настройках сайта и повторите попытку.'
          : 'Не удалось включить микрофон. Проверьте, свободен ли он.'
      );
    }
  }
  if (!supported) return <div className="note">Для записи откройте приложение по HTTPS в браузере с доступом к микрофону.</div>;
  return (
    <div className="col voice-pad">
      {state === 'idle' && (
        <>
          <button type="button" className="btn small ghost" disabled={!online || !connected || disabled} onClick={start}>
            <Icon name="mic" />
            Записать голос
          </button>
          <p className="sub">
            {!online
              ? 'Для распознавания нужен интернет.'
              : 'После остановки или через 20 секунд запись отправится в OpenAI. Можно отменить раньше.'}
          </p>
        </>
      )}
      {state === 'recording' && (
        <button type="button" className="btn small recording" onClick={stop}>
          <Icon name="stop" />
          Остановить и отправить · {elapsed} с
        </button>
      )}
      {state === 'permission' && <p role="status">Ожидаем разрешения на запись…</p>}
      {state === 'sending' && <p role="status">Распознаём речь…</p>}
      {state !== 'idle' && (
        <button
          type="button"
          className="btn quiet"
          onClick={() => {
            cancel();
            setState('idle');
          }}
        >
          Отменить
        </button>
      )}
      {error && (
        <div className="note" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

function Result({ text, heard }: { text: string; heard: string }) {
  const parts = compareSpeech(text, heard);
  const match = parts.every((p) => p.same);
  return (
    <div className="card speech-match" role="status">
      <b>{match ? 'Текст совпал' : 'Сравните выделенные слоги'}</b>
      <p className="sub">Распознано</p>
      <div className="ko" lang="ko">
        {heard}
      </div>
      {!match &&
        (['expected', 'heard'] as const).map((side) => (
          <div key={side}>
            <p className="sub">{side === 'expected' ? 'Образец' : 'Ваша запись'}</p>
            <div className="ko differences" lang="ko">
              {parts.map((p, i) => (
                <span className={p.same ? '' : side} key={i}>
                  {p[side] || '·'}
                </span>
              ))}
            </div>
          </div>
        ))}
      {!match && <p className="sub">Точка отмечает пропущенный или лишний слог.</p>}
    </div>
  );
}

export function Pronounce({ text }: { text: string }) {
  const { connected } = useAccess();
  const [open, setOpen] = useState(false);
  const [heard, setHeard] = useState('');
  if (!connected) return null;
  return (
    <>
      <button
        type="button"
        className="icon-btn soft"
        aria-label="Проверить произношение"
        onClick={() => {
          stopSpeaking();
          setHeard('');
          setOpen(true);
        }}
      >
        <Icon name="mic" />
      </button>
      {open &&
        createPortal(
          <Sheet onClose={() => setOpen(false)}>
            <div className="row">
              <h2 className="h2 grow">Проверка произношения</h2>
              <button className="icon-btn" type="button" aria-label="Закрыть проверку" onClick={() => setOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
            <div className="row">
              <div className="ko grow spoken" lang="ko">
                {text}
              </div>
              <SpeakButton text={text} label="Послушать образец" />
            </div>
            <p className="sub">
              Повторите фразу. Сравним слоги без пробелов и пунктуации. Распознавание может ошибаться и не оценивает акцент.
            </p>
            {heard && <Result text={text} heard={heard} />}
            <Recorder onResult={setHeard} />
          </Sheet>,
          document.querySelector('.app') ?? document.body
        )}
    </>
  );
}

type Bubble = Turn & Partial<TutorReply>;
function Chat({ unit, scene }: { unit: Unit; scene: Dialogue }) {
  const first = scene.lines[0];
  const [messages, setMessages] = useState<Bubble[]>(first.who === 'me' ? [] : [{ role: 'assistant', text: first.ko, ru: first.ru }]);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const { connected, online } = useAccess();
  const request = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      request.current?.abort();
      stopSpeaking();
    },
    []
  );
  useEffect(() => {
    if (messages.length > 1 || busy) end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, busy]);
  async function send() {
    const text = input.trim();
    if (!text || recording || request.current || text.length > 350) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    const next: Bubble[] = [...messages, { role: 'user', text }];
    try {
      const [key, rows] = await Promise.all([kvGet(AI_KEY, ''), db.steps.toArray()]);
      if (controller.signal.aborted) return;
      const reply = await converse(key, unit, scene, rows, next, controller.signal);
      if (!controller.signal.aborted) {
        setMessages([...next, { ...reply, role: 'assistant', text: reply.ko }]);
        setInput('');
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(messageOf(e));
    } finally {
      request.current = null;
      setBusy(false);
    }
  }
  const hint = scene.lines.find((l) => l.who === 'me');
  return (
    <>
      <Art name={sceneImage(scene.id)} alt={scene.title} />
      <h2 className="h2">{scene.title}</h2>
      <p className="sub">
        {scene.place}. Роль ИИ — {Object.values(scene.cast).join(', ')}. Используйте вымышленные данные. Текст беседы и пройденный
        материал отправляются в OpenAI. Диалог на устройстве не сохраняется.
      </p>
      {messages.length === 0 && <p className="note">Начните разговор. {hint?.ru}</p>}
      {messages.map((m, i) => (
        <div key={i} className={'message ' + m.role}>
          {m.correction && <div className="correction">{m.correction}</div>}
          <div className="row">
            <span lang="ko" className="ko grow">
              {m.text}
            </span>
            <SpeakButton speaker={m.role === 'user' ? 'me' : 'partner'} text={m.text} label="Слушать реплику" />
          </div>
          {m.ru && (
            <details>
              <summary>Перевод</summary>
              {m.ru}
            </details>
          )}
          {m.hint && (
            <details>
              <summary>Как ответить</summary>
              {m.hint}
            </details>
          )}
        </div>
      ))}
      {messages.length <= 1 && hint && (
        <details className="note">
          <summary>Пример ответа</summary>
          <span lang="ko" className="ko">
            {hint.ko}
          </span>{' '}
          · {hint.ru}
        </details>
      )}
      <div ref={end} role="status">
        {busy && 'Собеседник отвечает…'}
      </div>
      {error && (
        <div role="alert" className="note">
          {error}
        </div>
      )}
      <textarea
        className="input"
        value={input}
        disabled={busy}
        maxLength={350}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Напишите ответ по-корейски"
        aria-label="Ваша реплика"
      />
      <button
        type="button"
        className="btn small"
        disabled={busy || recording || !input.trim() || !online || !connected || input.length > 350}
        onClick={send}
      >
        Отправить
      </button>
      {input.length > 350 && <div className="note">Сократите реплику до 350 знаков.</div>}
      <Recorder onResult={(value) => setInput((v) => (v ? v + ' ' + value : value))} disabled={busy} onBusy={setRecording} />
    </>
  );
}

export function Practice({ unit, go }: { unit: Unit; go: Go }) {
  const { connected, online } = useAccess();
  const [scene, setScene] = useState<Dialogue>();
  return (
    <div className="screen practice" style={{ ['--topic' as string]: unit.color }}>
      <div className="row">
        <button
          type="button"
          className="icon-btn"
          aria-label="Назад"
          onClick={() => (scene ? setScene(undefined) : go({ name: 'map' }))}
        >
          <Icon name="back" />
        </button>
        <div>
          <div className="eyebrow">Диалог с ИИ · {unit.short}</div>
          <h1 className="h2">{scene ? 'Ваша очередь' : 'Выберите ситуацию'}</h1>
        </div>
      </div>
      {connected === false ? (
        <section className="card">
          <p>Для разговора добавьте свой ключ OpenAI. После этого в словах и фразах появится кнопка микрофона.</p>
          <button type="button" className="btn small" onClick={() => go({ name: 'settings', practiceUnit: unit.id })}>
            Открыть настройки
          </button>
        </section>
      ) : scene ? (
        <Chat unit={unit} scene={scene} />
      ) : (
        <>
          <p className="sub">
            {online
              ? 'Говорите или печатайте. После записи вы сможете исправить текст перед отправкой собеседнику.'
              : 'Для беседы нужен интернет. Пока можно повторить сцену в уроке.'}
          </p>
          {unit.dialogues.map((d) => (
            <button type="button" key={d.id} className="card scene-pick" disabled={!connected || !online} onClick={() => setScene(d)}>
              <Art name={sceneImage(d.id)} />
              <span className="row">
                <b className="grow">{d.title}</b>
                <Icon name="chevron" />
              </span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
