import './course-audio.mjs';
import './restore-images.mjs';
// Собирает списки готовых картинок и озвучки.
// Запуск: node scripts/index-media.mjs → public/img/index.json и public/audio/index.json
// Приложение показывает картинку и играет mp3 только для имён из этих списков.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const list = (dir, ext) => {
  const full = join(root, 'public', dir);
  mkdirSync(full, { recursive: true });
  const names = existsSync(full) ? readdirSync(full).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)).sort() : [];
  writeFileSync(join(full, 'index.json'), JSON.stringify(names));
  return names.length;
};
console.log(`Картинок: ${list('img', '.webp')}, файлов озвучки: ${list('audio', '.mp3')}`);
