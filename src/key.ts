import { AI_KEY, kvGet, kvSet, kvDel } from './db';

// По умолчанию ключ существует только в памяти текущей вкладки.
// Компоненты подписываются на признак подключения и не получают сам ключ.
let temporary = '';
const listeners = new Set<() => void>();
export const hasTemporaryKey = () => !!temporary;
export function watchKey(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function forgetTemporaryKey() {
  temporary = '';
  listeners.forEach((update) => update());
}
export async function keyForRequest() {
  return temporary || (await kvGet(AI_KEY, ''));
}
export async function applyKey(key: string, save = false) {
  if (save && key) await kvSet(AI_KEY, key);
  else await kvDel(AI_KEY);
  temporary = save ? '' : key;
  listeners.forEach((update) => update());
}
