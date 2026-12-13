import { SaveLine } from './Repeat';
import { JumpToLine, useDialogueScroll } from '../ui/DialogueHistory';
import { createPortal } from 'react-dom';
import { useKeyState, useKv, useSettings } from '../hooks';
import { applyKey, keyForRequest } from '../key';
import { useEffect, useRef, useState } from 'react';
import type { Go } from '../App';
import { checkKey, compareSpeech, explainMistake, messageOf, transcribe, type Mistake } from '../ai';
import { stopSpeaking } from '../audio';
import { canTalk, maxTurns, type Stage } from '../conversation';
import { useConversation } from './useConversation';
import { kvSet } from '../db';
import type { Dialogue, Unit } from '../types';
import { Art, Sheet, SpeakButton, plural } from '../ui/common';
import { sceneImage } from '../images';
import { Icon } from '../ui/Icon';

function useAccess() {
  const { connected, temporary } = useKeyState();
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
  return { connected, online, temporary };
}

export function KeySettings({ onChat }: { onChat: () => void }) {
  const { connected, online, temporary } = useAccess();
  const [persist, setPersist] = useState(false);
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
      await applyKey(key, persist);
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
      await applyKey('');
      setPersist(false);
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
          {!online
            ? 'Без сети'
            : connected === undefined
              ? 'Загрузка…'
              : connected
                ? temporary
                  ? 'На этот сеанс'
                  : 'Ключ сохранён'
                : 'По желанию'}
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
          <label className="key-opt">
            <input type="checkbox" checked={persist} disabled={busy} onChange={(e) => setPersist(e.target.checked)} />
            Запомнить на этом устройстве
          </label>
          <p className="sub">
            {persist
              ? 'Ключ сохранится в браузере без шифрования. Используйте только личное устройство.'
              : 'Ключ будет действовать в этой вкладке до перезагрузки или закрытия.'}{' '}
            В копию прогресса ключ не попадёт. ИИ-запросы оплачиваются с вашего баланса API.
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
                setPersist(!temporary);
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
          Сохранённый ключ могут прочитать другие страницы на этом домене. В одном профиле браузера его могут использовать все, у кого есть
          доступ к приложению. На общем устройстве удалите ключ после занятия.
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
      const key = await keyForRequest();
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
          const key = await keyForRequest();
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

const stageText: Record<Stage, string> = {
  permission: 'Подключаем микрофон…',
  waiting: 'Ваша очередь',
  hearing: 'Слушаю…',
  recognizing: 'Распознаём речь…',
  thinking: 'Собеседник думает…',
  speaking: 'Собеседник говорит',
};

function Chat({ unit, scene, translate }: { unit: Unit; scene: Dialogue; translate: boolean }) {
  const { connected, online } = useAccess();
  const { longPause } = useSettings();
  const pauseText = longPause ? '2,5' : '1,5';
  const chat = useConversation(unit, scene, !!connected && online, longPause);
  const { messages, stage, active, draft, manual, pending, setDraft } = chat;
  const [recording, setRecording] = useState(false);
  const busy = !!pending;
  const count = messages.filter((m) => m.role === 'user').length;
  const hint = scene.lines.find((l) => l.who === 'me');
  const transcript = useRef<HTMLDivElement>(null);
  const listening = stage === 'waiting' || stage === 'hearing';
  const fixes = messages.flatMap((m, i) =>
    m.correction ? [{ original: messages[i - 1]?.text, correction: m.correction, ko: m.fixKo, ru: m.fixRu }] : []
  );
  const history = useDialogueScroll(
    transcript,
    count || busy || active ? [count, busy, active, manual, recording, translate, chat.notice].join(':') : null
  );

  return (
    <>
      <div className="talk-history" ref={transcript} onScroll={history.onScroll} role="region" aria-label="История разговора">
        <div className="talk-place">
          <Art name={sceneImage(scene.id)} alt={scene.place} />
          <span>{Object.values(scene.cast).join(' · ')}</span>
        </div>
        {messages.length === 0 && !pending && <p className="note">Вы начинаете разговор. {hint?.ru}</p>}
        {messages.map((m, i) => (
          <div key={i} className={'message ' + m.role}>
            {m.correction && manual && (
              <div className="correction">
                {m.correction}
                {m.fixKo && m.fixRu && <SaveLine preview unit={unit.id} ko={m.fixKo} ru={m.fixRu} origin="chat" />}
              </div>
            )}
            <div className="row">
              <span lang="ko" className="ko grow">
                {m.text}
              </span>
              {!active && !recording && (
                <SpeakButton speaker={m.role === 'user' ? 'me' : 'partner'} text={m.text} label="Слушать реплику" />
              )}
            </div>
            {m.ru &&
              (translate ? (
                <div className="sub translation">{m.ru}</div>
              ) : (
                <details>
                  <summary>Показать перевод</summary>
                  {m.ru}
                </details>
              ))}
            {m.hint && (manual || i === messages.length - 1) && (
              <details
                onToggle={(e) => {
                  if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' });
                }}
              >
                <summary>Как ответить</summary>
                {m.hint}
              </details>
            )}
          </div>
        ))}
        {!count && !pending && hint && translate && (
          <div className="talk-example">
            <span className="eyebrow">Пример ответа</span>
            <div className="ko" lang="ko">
              {hint.ko}
            </div>
            <div className="sub">{hint.ru}</div>
          </div>
        )}
        {pending && (
          <div className="message user">
            <span lang="ko" className="ko">
              {pending}
            </span>
          </div>
        )}
        {!manual && !active && count > 0 && (
          <section className="talk-recap">
            <b>
              {count} {plural(count, 'ваша реплика', 'ваши реплики', 'ваших реплик')}
            </b>
            {fixes.length > 0 && (
              <div className="talk-notes">
                <div className="eyebrow">Что повторить</div>
                {fixes.map((fix, i) => (
                  <div key={i} className="talk-fix">
                    <span className="ko" lang="ko">
                      {fix.original}
                    </span>
                    <p>{fix.correction}</p>
                    {fix.ko && fix.ru && <SaveLine preview unit={unit.id} ko={fix.ko} ru={fix.ru} origin="chat" />}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
      {history.reading && <JumpToLine onClick={history.latest} />}
      <div className="talk-dock">
        {(chat.notice || !online) && (
          <div role="alert" className="talk-alert">
            {!online ? 'Для беседы нужен интернет.' : chat.notice}
          </div>
        )}
        {stage ? (
          <>
            <div role="status" className={'talk-status ' + stage}>
              <span className="talk-symbol">
                <Icon name={listening ? 'mic' : stage === 'speaking' ? 'speaker' : 'clock'} />
              </span>
              <div className="grow">
                <b>{stageText[stage]}</b>
                <p className="sub">
                  {listening
                    ? chat.silent
                      ? 'Ответ на экране. Говорите по-корейски.'
                      : `После паузы в ${pauseText} с фраза уйдёт в чат`
                    : stage === 'permission'
                      ? 'Нужен доступ к микрофону'
                      : 'Запись на паузе'}
                </p>
              </div>
            </div>
            <button className="btn small talk-stop" type="button" onClick={() => chat.stop()}>
              <Icon name="stop" />
              Остановить разговор
            </button>
          </>
        ) : manual ? (
          <>
            <div className="row talk-input">
              <textarea
                className="input grow"
                rows={1}
                value={draft}
                disabled={busy || recording}
                maxLength={350}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !recording) {
                    e.preventDefault();
                    void chat.send();
                  }
                }}
                placeholder="Ответ по-корейски"
                aria-label="Ваша реплика"
              />
              <button
                type="button"
                className="icon-btn big"
                aria-label="Отправить"
                disabled={busy || recording || !draft.trim() || !online || !connected || draft.length > 350}
                onClick={chat.send}
              >
                <Icon name="send" />
              </button>
            </div>
            {draft.length > 350 && <div className="sub">Сократите реплику до 350 знаков.</div>}
            {busy ? (
              <div role="status">Собеседник отвечает…</div>
            ) : (
              <Recorder onResult={(value) => setDraft((v) => (v ? v + ' ' + value : value))} onBusy={setRecording} />
            )}
            {canTalk() && !recording && !busy && (
              <button type="button" className="talk-switch" onClick={() => chat.setManual(false)}>
                <Icon name="mic" size={18} />К разговору
              </button>
            )}
          </>
        ) : (
          <>
            <p className="talk-caption">
              После паузы в {pauseText} с запись уйдёт в OpenAI. Ответ прозвучит вслух. До {maxTurns} ваших реплик за раз, оплата с баланса
              API.
            </p>
            <div className="row talk-controls">
              <button className="btn grow" type="button" disabled={!online || !connected} onClick={chat.start}>
                <Icon name="mic" size={22} />
                {count ? 'Продолжить' : 'Начать разговор'}
              </button>
              <button type="button" className="talk-switch" onClick={() => chat.setManual(true)}>
                <Icon name="keyboard" size={23} />
                Вручную
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export function Practice({ unit, go, initialScene }: { unit: Unit; go: Go; initialScene?: string }) {
  const { connected, online } = useAccess();
  const [scene, setScene] = useState<Dialogue | undefined>(() => unit.dialogues.find((d) => d.id === initialScene));
  const chatting = !!connected && !!scene;
  const translate = useKv('chat.translate', true) ?? true;
  return (
    <div className={'screen practice' + (chatting ? ' in-talk' : '')} style={{ ['--topic' as string]: unit.color }}>
      <div className="row talk-head">
        <button
          type="button"
          className="icon-btn"
          aria-label="Назад"
          onClick={() => (scene && connected ? setScene(undefined) : go({ name: initialScene ? 'today' : 'map' }))}
        >
          <Icon name="back" />
        </button>
        <div className="grow">
          <div className="eyebrow">Диалог с ИИ · {unit.short}</div>
          <h1 className="h2">{scene?.title ?? 'Выберите ситуацию'}</h1>
        </div>
        {chatting && (
          <button type="button" className="translation-switch" aria-pressed={translate} onClick={() => kvSet('chat.translate', !translate)}>
            Перевод
          </button>
        )}
      </div>
      {connected === false ? (
        <section className="card">
          <button
            type="button"
            className="btn ghost small"
            onClick={() => go({ name: 'rehearse', id: scene?.id ?? unit.dialogues[0]?.id })}
          >
            Репетиция без ключа
          </button>
          <p>Для свободного разговора добавьте свой ключ OpenAI. После этого в словах и фразах появится кнопка микрофона.</p>
          <button type="button" className="btn small" onClick={() => go({ name: 'settings', practiceUnit: unit.id })}>
            Открыть настройки
          </button>
        </section>
      ) : chatting ? (
        <Chat key={scene.id} unit={unit} scene={scene} translate={translate} />
      ) : (
        <>
          <p className="sub">
            {online
              ? 'Говорите по очереди с собеседником или пишите. Используйте вымышленные данные. OpenAI получает ваши реплики и пройденный материал. История исчезнет при выходе.'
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
