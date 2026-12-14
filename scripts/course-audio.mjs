// Git хранит небольшие наборы готовых MP3. Сайт раздаёт и отдельные
// дорожки для прослушивания, и те же наборы для быстрой офлайн-загрузки.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';

const root = fileURLToPath(new URL('../', import.meta.url));
const audio = join(root, 'public/audio');
const packs = join(audio, 'packs');
const catalog = join(audio, 'offline.json');
const valid = /^[a-f0-9]{14}(?:-me|-partner)?\.mp3$/;
const sum = (data) => createHash('sha256').update(data).digest('hex');

function verify(name, bytes) {
  if (
    !valid.test(name) ||
    bytes.length < 512 ||
    bytes.length > 1_048_576 ||
    !((bytes[0] === 255 && (bytes[1] & 224) === 224) || Buffer.from(bytes.subarray(0, 3)).toString() === 'ID3')
  ) {
    throw new Error('Неверная запись ' + name);
  }
}

function pack() {
  const { audio: list, variants } = JSON.parse(readFileSync(join(root, 'handoff/assets-manifest.json'), 'utf8'));
  const names = [...list, ...variants].map((row) => row.file.replace(/^audio\//, '')).sort();
  if (new Set(names).size !== names.length || !names.every((name) => valid.test(name))) throw Error('Проверьте список аудио');
  mkdirSync(packs, { recursive: true });
  const sets = [];
  let entries = {},
    size = 0;
  function flush() {
    const keys = Object.keys(entries);
    if (!keys.length) return;
    const data = zipSync(entries, { level: 0, mtime: new Date(2020, 0, 1) });
    const sha256 = sum(data);
    const file = sha256.slice(0, 16) + '.zip';
    writeFileSync(join(packs, file), data);
    sets.push({ file, sha256, bytes: data.length, count: keys.length, first: keys[0], last: keys.at(-1) });
    entries = {};
    size = 0;
  }
  for (const name of names) {
    const bytes = readFileSync(join(audio, name));
    verify(name, bytes);
    if (size + bytes.length > 4_400_000) flush();
    entries[name] = bytes;
    size += bytes.length;
  }
  flush();
  writeFileSync(catalog, JSON.stringify(sets, null, 2) + '\n');
  for (const old of readdirSync(packs)) {
    if (/^[a-f0-9]{16}\.zip$/.test(old) && !sets.some((p) => p.file === old)) unlinkSync(join(packs, old));
  }
  console.log('Записей ' + names.length + ', наборов ' + sets.length);
}

function restore() {
  if (!existsSync(catalog)) return;
  const seen = new Set();
  let restored = 0;
  for (const set of JSON.parse(readFileSync(catalog, 'utf8'))) {
    if (!/^[a-f0-9]{16}\.zip$/.test(set.file)) throw new Error('Проверьте имя архива');
    const data = readFileSync(join(packs, set.file));
    if (data.length !== set.bytes || sum(data) !== set.sha256) throw new Error('Повреждён набор ' + set.file);
    const entries = unzipSync(data, {
      filter: (entry) => {
        if (!valid.test(entry.name) || entry.originalSize > 1_048_576 || seen.has(entry.name)) throw Error('Проверьте ' + entry.name);
        seen.add(entry.name);
        return true;
      },
    });
    const names = Object.keys(entries).sort();
    if (set.count !== names.length || names[0] !== set.first || names.at(-1) !== set.last) throw Error('Неполный набор ' + set.file);
    for (const [name, bytes] of Object.entries(entries)) {
      verify(name, bytes);
      const path = join(audio, name);
      if (existsSync(path)) {
        if (readFileSync(path).equals(bytes)) continue;
        throw Error('Локальная запись отличается от набора. Сохраните её и обновите наборы через npm run audio:pack или уберите локальный файл — ' + name);
      }
      writeFileSync(path, bytes);
      restored++;
    }
  }
  if (restored) console.log('Распаковано записей курса — ' + restored);
}

if (process.argv.includes('--pack')) pack();
else restore();

// Standalone listening track, kept separate from the Korean flashcard catalog.
const solo = join(root, 'public/solo');
mkdirSync(solo, { recursive: true });
const tracks = unzipSync(readFileSync(join(root, 'content/solo.zip')), {
  filter: ({name, originalSize}) => {
    if (!/^(ko|ja)-[a-z]+-[0-2]\.mp3$/.test(name) || originalSize > 150000) throw Error('Invalid Solo clip ' + name);
    return true;
  }
});
for (const [name, bytes] of Object.entries(tracks)) writeFileSync(join(solo, name), bytes);
