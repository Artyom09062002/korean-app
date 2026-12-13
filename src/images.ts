import { useEffect, useState } from 'react';
import { hashText } from './hash';

/**
 * Картинки. Если имя файла (без расширения) перечислено в public/img/index.json,
 * приложение показывает img/<имя>.webp. Иначе остаётся эмодзи, как раньше.
 * Имена: слово = хеш корейского текста, сцена = scene-<id диалога>, значок = badge-<id достижения>.
 */
let index: Set<string> | null = null;
let loading: Promise<Set<string>> | null = null;

export function loadImageIndex(): Promise<Set<string>> {
  if (index) return Promise.resolve(index);
  loading ??= fetch('img/index.json')
    .then((res) => (res.ok ? res.json() : []))
    .then((data: unknown) => (index = new Set(Array.isArray(data) ? (data as string[]) : [])))
    .catch(() => (index = new Set<string>()));
  return loading;
}

export const wordImage = (ko: string): string => hashText(ko);
export const sceneImage = (dialogueId: string): string => `scene-${dialogueId}`;
export const badgeImage = (id: string): string => `badge-${id}`;

/** Адрес картинки, если она есть в списке, иначе null */
export function useImage(name: string | undefined): string | null {
  const [ready, setReady] = useState(index !== null);
  useEffect(() => {
    let alive = true;
    if (!ready) void loadImageIndex().then(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [ready]);
  return name && ready && index?.has(name) ? `img/${name}.webp` : null;
}
