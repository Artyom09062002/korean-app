// Список картинок и озвучки для генерации (ChatGPT / OpenAI).
// Запуск: node scripts/asset-manifest.mjs → handoff/assets-manifest.json и handoff/ASSETS.md
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashText, normalizeText } from './hash.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const hangul = read('content/hangul.json');
const topics = readdirSync(join(root, 'content/topics')).filter((f) => f.endsWith('.json')).sort().map((f) => read(`content/topics/${f}`));

const STYLE =
  'Flat vector illustration, soft rounded shapes, calm limited palette, light background #F3F5F8, dark navy outlines #162033, one clear subject in the center, generous empty space around it, no text, no letters, no logos, friendly and modern, consistent with a mobile language-learning app.';

const images = new Map();
const audio = new Map();
const variants = new Map();
const say = (text, where, speaker) => {
  const clean = normalizeText(text);
  if (!clean || /[а-яё]/i.test(clean)) return;
  const hash = hashText(clean);
  if (!audio.has(hash)) audio.set(hash, { file: `audio/${hash}.mp3`, text: clean, where });
  const item = audio.get(hash);
  if (item.text !== clean) throw new Error(`Коллизия хеша ${hash}`);
  if (speaker && !item.speaker) item.speaker = speaker;
  // Чтение чисел и сокращений. Ключ и путь продолжают зависеть от исходной строки.
  const spoken = clean.replace(/119입니다/g, '일일구입니다').replace(/101동/g,'백일 동').replace(/201호/g,'이백일 호')
    .replace(/10번/g,'십 번').replace(/([1-9])(?=호선|층|번|주|정|회|일)/g, d => '영일이삼사오육칠팔구'[Number(d)])
    .replace(/L 사이즈/g, '엘 사이즈');
  if (spoken !== clean) item.readAs = spoken;
  if (speaker && speaker !== item.speaker) {
    const file = `audio/${hash}-${speaker}.mp3`;
    variants.set(file, { ...item, file, speaker, where });
  }
};
const picture = (ko, ru, en, unit, color) => {
  if (!en) return;
  const hash = hashText(ko);
  if (!images.has(hash)) {
    images.set(hash, { file: `img/${hash}.webp`, size: '1024x1024', ko, ru, unit, prompt: `${en}. Accent color ${color}. ${STYLE}` });
  }
};

for (const l of hangul.lessons) {
  for (const x of l.letters) say(x.say, `хангыль ${l.id}`);
  for (const s of l.syllables) say(s[0], `хангыль ${l.id}`);
  for (const w of l.words) {
    say(w.ko, `хангыль ${l.id}`);
    if (w.card) picture(w.ko, w.ru, w.en, 'h', hangul.color);
  }
}
const scenes = [];
for (const t of topics) {
  for (const w of t.words) {
    say(w.ko, t.id);
    if (w.ex) say(w.ex[0], t.id);
    picture(w.ko, w.ru, w.en, t.id, t.color); // описание из темы важнее описания из хангыля
    if (w.en) images.get(hashText(w.ko)).unit = t.id;
  }
  for (const g of t.grammar) for (const e of g.examples) say(e[0], t.id);
  for (const d of t.dialogues) {
    for (const line of d.lines) say(line.ko, `${t.id} ${d.id}`, line.who === 'me' ? 'me' : 'partner');
    if (d.en) scenes.push({ file: `img/scene-${d.id}.webp`, size: '1536x1024', dialogue: d.id, title: d.title, unit: t.id, prompt: `${d.en}. Accent color ${t.color}. ${STYLE}` });
  }
  for (const s of t.steps) {
    for (const e of s.exercises ?? []) {
      if (e.t === 'listen') say(e.ko, s.id);
      if (e.t === 'reply') say(e.said, s.id);
      if (e.t === 'gap') say(e.q.replace(/_+/, e.a), s.id);
      if (e.t === 'build') say(e.a.join(' '), s.id);
      if (e.t !== 'build' && /[가-힣]/.test(e.a)) say(e.a, s.id);
    }
  }
  for (const p of t.phrasebook) say(p[0], `${t.id} шпаргалка`);
}

for (const group of read('content/grammar-map.json').verbs.groups)
  for (const row of group.rows)
    for (const form of row.f) say(form, 'справочник глаголов');
say('안녕하세요. 만나서 반갑습니다.', 'проверка звука');

// значки достижений: список берётся прямо из src/game.ts
const BADGE_STYLE =
  'Round achievement badge for a mobile language-learning app, flat vector, soft rounded shapes, one clear symbol in the center, warm gold rim, light background #F3F5F8, dark navy outlines #162033, no text, no letters.';
const gameSrc = readFileSync(join(root, 'src/game.ts'), 'utf8');
const badges = [...gameSrc.matchAll(/\{ id: '([^']+)', group: '([^']+)', emoji: '([^']+)', title: '([^']+)', text: '([^']+)'/g)].map((m) => ({
  file: `img/badge-${m[1]}.webp`,
  size: '512x512',
  id: m[1],
  group: m[2],
  emoji: m[3],
  title: m[4],
  text: m[5],
  prompt: `Symbol idea: ${m[3]} (achievement "${m[4]}": ${m[5]}). ${BADGE_STYLE}`,
}));

const manifest = {
  note: 'Имя файла = хеш корейского текста (scripts/hash.mjs). Готовые mp3 кладутся в public/audio, их хеши перечисляются в public/audio/index.json. Картинки кладутся в public/img, их имена без расширения перечисляются в public/img/index.json. Оба списка собирает команда npm run media.',
  style: STYLE,
  images: [...images.values()],
  scenes,
  badges,
  audio: [...audio.values()],
  variants: [...variants.values()],
};
mkdirSync(join(root, 'handoff'), { recursive: true });
writeFileSync(join(root, 'handoff/assets-manifest.json'), JSON.stringify(manifest, null, 1));
const md = [
  '# Ассеты для генерации',
  '',
  `Картинок к словам: ${manifest.images.length}. Иллюстраций к диалогам: ${scenes.length}. Значков достижений: ${badges.length}. Фраз для озвучки: ${manifest.audio.length}.`,
  '',
  'Полный список с готовыми промптами лежит в `handoff/assets-manifest.json`.',
  '',
  '## Единый стиль картинок',
  '',
  STYLE,
  '',
  '## Куда класть результат',
  '',
  '- Картинки: `public/img/<имя из поля file>`, формат WebP, квадрат 1024 для слов и 1536×1024 для сцен.',
  '- Озвучка: `public/audio/<хеш>.mp3`, естественный корейский голос, обычная скорость. Замедление делает само приложение.',
  '- Если одну фразу произносят оба персонажа, в variants хранится файл для второй роли с суффиксом -partner или -me.',
  '- Значки достижений: `public/img/badge-<id>.webp`, квадрат 512, рисунок по центру (приложение обрезает его кругом).',
  '- После добавления файлов запустите `npm run media`: команда сама перечислит найденные файлы в `public/img/index.json` и `public/audio/index.json`. Приложение показывает картинку и играет mp3 только для файлов из этих списков, для остальных остаются эмодзи и встроенный голос телефона.',
  '- Картинки и озвучку можно добавлять частями: всё, чего ещё нет, работает по-старому.',
  '',
  '## Иллюстрации к диалогам',
  '',
  ...scenes.map((s) => `- \`${s.file}\` · ${s.title}: ${s.prompt}`),
  '',
  '## Значки достижений',
  '',
  ...badges.map((b) => `- \`${b.file}\` · ${b.emoji} ${b.title}: ${b.text}`),
  '',
].join('\n');
writeFileSync(join(root, 'handoff/ASSETS.md'), md);
console.log(`Картинок: ${manifest.images.length}, сцен: ${scenes.length}, фраз для озвучки: ${manifest.audio.length}`);
