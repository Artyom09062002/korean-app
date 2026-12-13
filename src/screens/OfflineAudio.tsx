import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icon';

type Pack = { file: string; bytes: number; first: string; last: string; count: number; sha256: string };
type Plan = { entries: { pack: Pack; missing: Set<string> }[]; total: number; stored: number; bytes: number };
const cacheName = 'korean-course-v1';
const base = new URL('audio/', document.baseURI);
const clip = /^[a-f0-9]{14}(?:-me|-partner)?\.mp3$/;

async function plan(): Promise<Plan> {
  const cache = await caches.open(cacheName);
  const [index, catalog, keys] = await Promise.all([
    fetch('audio/index.json').then((r) => r.json()) as Promise<string[]>,
    fetch('audio/offline.json').then((r) => r.json()) as Promise<Pack[]>,
    cache.keys(),
  ]);
  const ready = new Set(keys.map((k) => k.url));
  const result: Plan = { entries: [], total: 0, stored: 0, bytes: 0 };
  for (const pack of catalog) {
    if (!/^[a-f0-9]{16}\.zip$/.test(pack.file)) throw Error();
    const names = index.map((id) => id + '.mp3').filter((name) => name >= pack.first && name <= pack.last && clip.test(name));
    if (names.length !== pack.count) throw Error();
    const missing = new Set(names.filter((name) => !ready.has(new URL(name, base).href)));
    if (missing.size) {
      result.entries.push({ pack, missing });
      result.bytes += pack.bytes;
    }
    result.stored += names.length - missing.size;
    result.total += names.length;
  }
  return result;
}

async function download(todo: Plan, signal: AbortSignal, progress: (n: number) => void) {
  const { unzipSync } = await import('fflate');
  const cache = await caches.open(cacheName);
  let saved = todo.stored;
  for (const { pack, missing } of todo.entries) {
    signal.throwIfAborted();
    const response = await fetch('audio/packs/' + pack.file, { signal, cache: 'no-store' });
    if (!response.ok) throw Error();
    const data = await response.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', data);
    const sha = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    if (data.byteLength !== pack.bytes || sha !== pack.sha256) throw Error();
    const entries = unzipSync(new Uint8Array(data), { filter: (e) => missing.has(e.name) && e.originalSize <= 1_048_576 });
    const names = Object.keys(entries);
    if (names.length !== missing.size) throw Error();
    for (let i = 0; i < names.length; i += 12) {
      signal.throwIfAborted();
      const chunk = names.slice(i, i + 12);
      await Promise.all(
        chunk.map((name) => {
          const track = entries[name];
          return cache.put(
            new URL(name, base),
            new Response(new Uint8Array(track), {
              headers: {
                'Content-Type': 'audio/mpeg',
                'Content-Length': String(track.length),
                'Accept-Ranges': 'bytes',
              },
            })
          );
        })
      );
      saved += chunk.length;
      progress(saved);
    }
  }
}

export function OfflineAudio() {
  const [todo, setTodo] = useState<Plan>();
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  const [message, setMessage] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    let disposed = false;
    if ('serviceWorker' in navigator && 'caches' in window && crypto.subtle)
      void plan()
        .then((p) => {
          if (!disposed) setTodo(p);
        })
        .catch(() => {
          if (!disposed) setMessage('Список записей недоступен. Откройте настройки при подключении к сети.');
        });
    return () => {
      disposed = true;
      active.current?.abort();
    };
  }, []);
  async function start() {
    if (!todo || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setCount(todo.stored);
    setMessage('');
    try {
      await download(todo, controller.signal, setCount);
    } catch (e) {
      setMessage(
        controller.signal.aborted
          ? 'Загрузка остановлена. Готовые записи сохранены.'
          : e instanceof DOMException && e.name === 'QuotaExceededError'
            ? 'Освободите место на устройстве и продолжите загрузку.'
            : 'Не удалось скачать все записи. Проверьте интернет и продолжите загрузку.'
      );
    } finally {
      try {
        setTodo(await plan());
      } catch {
        setMessage('Откройте настройки ещё раз, чтобы проверить загрузку.');
      }
      active.current = null;
      setBusy(false);
    }
  }
  if (!todo?.total) return message ? <p className="sub">{message}</p> : null;
  if (!busy && !todo.entries.length)
    return (
      <p className="downloaded" role="status">
        <Icon name="check" size={20} /> Все записи доступны офлайн
      </p>
    );
  const mb = (todo.bytes / 1_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
  return (
    <div className="offline-audio">
      {busy ? (
        <>
          <progress aria-label="Загрузка озвучки" value={count} max={todo.total} />
          <p className="sub">
            Сохранено {count} из {todo.total}. Оставьте настройки открытыми.
          </p>
          <button type="button" className="btn small ghost" onClick={() => active.current?.abort()}>
            Остановить загрузку
          </button>
        </>
      ) : (
        <>
          <button type="button" className="btn small" onClick={start}>
            Скачать озвучку · {mb} МБ
          </button>
          <p className="sub">
            Для занятий без сети. Уже на устройстве {todo.stored} из {todo.total} записей.
          </p>
        </>
      )}
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
