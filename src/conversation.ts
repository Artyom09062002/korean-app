import processorUrl from './microphone.js?url&no-inline';
import { Phrase } from './phrase';
import { speak, stopSpeaking } from './audio';

export const maxTurns = 12;
export type Stage = 'permission' | 'waiting' | 'hearing' | 'recognizing' | 'thinking' | 'speaking';
export const canTalk = () =>
  typeof navigator.mediaDevices?.getUserMedia === 'function' &&
  typeof AudioContext !== 'undefined' &&
  typeof AudioWorkletNode !== 'undefined';
export class VoiceIssue extends Error {}

const lostMic = 'Микрофон отключился. Проверьте доступ к нему и начните снова.';

// Одна сессия получает поток ровно один раз. Отмена действует и при открытом
// системном запросе разрешения, и во время запроса к модели или воспроизведения.
export async function openConversation(signal: AbortSignal, onLost: (reason: string) => void, longPause=false) {
  signal.throwIfAborted();
  const context = new AudioContext();
  let stream: MediaStream | undefined;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    stream?.getTracks().forEach((t) => t.stop());
    void context.close().catch(() => {});
    stopSpeaking();
  };
  signal.addEventListener('abort', close, { once: true });
  try {
    await Promise.all([
      context.resume(),
      context.audioWorklet.addModule(processorUrl),
      navigator.mediaDevices
        .getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        })
        .then((value) => {
          if (closed) {
            value.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = value;
          for (const track of value.getAudioTracks()) {
            track.enabled = false;
            track.onended = () => {
              if (!closed) onLost(lostMic);
            };
          }
        }),
    ]);
    signal.throwIfAborted();
    if (!stream || !stream.getAudioTracks().length) throw new VoiceIssue(lostMic);
    const source = context.createMediaStreamSource(stream);
    const tracks = stream.getAudioTracks();
    function listen(hearing: () => void): Promise<Blob> {
      signal.throwIfAborted();
      const phrase = new Phrase(longPause?2500:undefined);
      const node = new AudioWorkletNode(context, 'korean-microphone', { channelCount: 1, channelCountMode: 'explicit' });
      return new Promise((resolve, reject) => {
        let done = false;
        let heard = false;
        const abort = () => finish(signal.reason);
        const timeout = window.setTimeout(() => finish(new VoiceIssue(lostMic)), 36000);
        function finish(reason?: Error) {
          if (done) return;
          done = true;
          tracks.forEach((t) => {
            t.enabled = false;
          });
          window.clearTimeout(timeout);
          signal.removeEventListener('abort', abort);
          source.disconnect();
          node.disconnect();
          node.port.onmessage = null;
          node.port.postMessage('stop');
          node.port.close();
          if (reason) reject(reason);
          else resolve(phrase.audio(context.sampleRate));
        }
        signal.addEventListener('abort', abort, { once: true });
        node.onprocessorerror = () => finish(new VoiceIssue(lostMic));
        node.port.onmessage = ({ data }) => {
          if (done || signal.aborted) return;
          const detected = phrase.push(data);
          if (detected === 'hearing' && !heard) {
            heard = true;
            hearing();
          }
          if (detected === 'quiet') finish(new VoiceIssue('Пауза. За 15 секунд я не услышала речь. Запись не отправлена.'));
          if (detected === 'limit') finish(new VoiceIssue('Не удалось уловить паузу. Запись не отправлена. Попробуйте сказать короче.'));
          if (detected === 'finished') finish();
        };
        source.connect(node).connect(context.destination);
        tracks.forEach((t) => {
          t.enabled = true;
        });
      });
    }
    // Говорит только собеседник. После конца звука даём затихнуть эху.
    function play(text: string): Promise<boolean> {
      signal.throwIfAborted();
      return new Promise((resolve, reject) => {
        const abort = () => {
          clearTimeout(timer);
          reject(signal.reason);
        };
        let timer = window.setTimeout(() => {
          stopSpeaking();
          finish(false);
        }, 25000);
        const finish = (played: boolean) => {
          clearTimeout(timer);
          timer = window.setTimeout(
            () => {
              signal.removeEventListener('abort', abort);
              resolve(played);
            },
            played ? 240 : 400
          );
        };
        signal.addEventListener('abort', abort, { once: true });
        speak(
          text,
          undefined,
          () => finish(true),
          'partner',
          () => finish(false)
        );
      });
    }
    return { listen, play };
  } catch (err) {
    close();
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      throw new VoiceIssue('Разрешите доступ к микрофону или выберите ручной режим.');
    }
    throw new VoiceIssue('Микрофон недоступен. Проверьте настройки или выберите ручной режим.');
  }
}
