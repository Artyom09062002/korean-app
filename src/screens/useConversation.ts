import { focusPhrases } from '../recall';
import { useCallback, useEffect, useRef, useState } from 'react';
import { converse, messageOf, transcribe, type Turn, type TutorReply } from '../ai';
import { stopSpeaking } from '../audio';
import { canTalk, maxTurns, openConversation, type Stage, VoiceIssue } from '../conversation';
import { keyForRequest } from '../key';
import { db, kvSet } from '../db';
import type { Dialogue, Unit } from '../types';

type Bubble = Turn & Partial<TutorReply>;
const firstMessages = (scene: Dialogue): Bubble[] => {
  const first = scene.lines[0];
  return first.who === 'me' ? [] : [{ role: 'assistant', text: first.ko, ru: first.ru }];
};

export function useConversation(unit: Unit, scene: Dialogue, available: boolean, longPause: boolean) {
  const [messages, setMessages] = useState(() => firstMessages(scene));
  const [draft, setDraft] = useState('');
  const [manual, setManual] = useState(!canTalk());
  const [stage, setStage] = useState<Stage | null>(null);
  const [pending, setPending] = useState('');
  const [notice, setNotice] = useState('');
  const [silent, setSilent] = useState(false);
  const run = useRef<AbortController | null>(null);
  const active = stage !== null;

  const stop = useCallback((reason = '') => {
    const current = run.current;
    if (!current) return;
    run.current = null;
    current.abort();
    setStage(null);
    setPending('');
    setNotice(reason);
  }, []);

  useEffect(() => {
    const hide = () => stop('Разговор остановлен при выходе из приложения.');
    const visibility = () => {
      if (document.hidden) hide();
    };
    const offline = () => stop('Связь прервалась. Продолжите, когда появится интернет.');
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', hide);
    window.addEventListener('offline', offline);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('offline', offline);
      run.current?.abort();
      run.current = null;
      stopSpeaking();
    };
  }, [stop]);

  useEffect(() => {
    if (!available) stop('Для диалога нужны интернет и личный ключ.');
  }, [available, stop]);

  function begin() {
    if (run.current || !available || document.hidden) return;
    stopSpeaking();
    setNotice('');
    const controller = new AbortController();
    run.current = controller;
    // Для быстрого входа достаточно идентификатора сцены. Реплики живут только на экране.
    void kvSet('lastScene', scene.id).catch(() => {});
    return controller.signal;
  }

  async function respond(history: Bubble[], text: string, key: string, signal: AbortSignal): Promise<Bubble[]> {
    if (text.length > 350) throw new VoiceIssue('Сократите реплику до 350 знаков.');
    setPending(text);
    const next: Bubble[] = [...history, { role: 'user', text }];
    const [rows, focus] = await Promise.all([db.steps.toArray(), focusPhrases(unit.id)]);
    signal.throwIfAborted();
    const reply = await converse(key, unit, scene, rows, next, signal, focus);
    signal.throwIfAborted();
    const updated: Bubble[] = [...next, { ...reply, role: 'assistant', text: reply.ko }];
    setMessages(updated);
    setPending('');
    return updated;
  }

  async function send() {
    const text = draft.trim();
    if (!text || text.length > 350) return;
    const signal = begin();
    if (!signal) return;
    try {
      const key = await keyForRequest();
      signal.throwIfAborted();
      await respond(messages, text, key, signal);
      if (!signal.aborted) {
        setDraft('');
        stop();
      }
    } catch (err) {
      if (!signal.aborted) stop(messageOf(err));
    }
  }

  async function start() {
    const signal = begin();
    if (!signal) return;
    setStage('permission');
    setSilent(false);
    let heard = '';
    let history = messages;
    try {
      const mic = await openConversation(signal, stop, longPause);
      signal.throwIfAborted();
      const play = async (text: string) => {
        setStage('speaking');
        const ok = await mic.play(text);
        signal.throwIfAborted();
        setSilent(!ok);
      };
      if (history.length === 1 && history[0].role === 'assistant') await play(history[0].text);
      for (let turn = 0; turn < maxTurns; turn++) {
        signal.throwIfAborted();
        setStage('waiting');
        const audio = await mic.listen(() => setStage('hearing'));
        signal.throwIfAborted();
        setStage('recognizing');
        const key = await keyForRequest();
        signal.throwIfAborted();
        heard = await transcribe(audio, key, signal);
        signal.throwIfAborted();
        setStage('thinking');
        history = await respond(history, heard, key, signal);
        signal.throwIfAborted();
        heard = '';
        await play(history[history.length - 1].text);
      }
      if (!signal.aborted) stop('Готово! Микрофон выключен. Можно продолжить с этого места.');
    } catch (err) {
      if (signal.aborted) return;
      // Если распознавание уже оплачено, даём отредактировать и дослать текст.
      if (heard) {
        setDraft(heard);
        setManual(true);
      }
      stop(err instanceof VoiceIssue ? err.message : messageOf(err));
    }
  }
  return { messages, draft, setDraft, manual, setManual, stage, active, pending, notice, silent, start, send, stop };
}
