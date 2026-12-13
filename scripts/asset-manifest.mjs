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
const say = (text, where) => {
  const clean = normalizeText(text);
  if (!clean) return;
  const hash = hashText(clean);
  if (!audio.has(hash)) audio.set(hash, { file: `audio/${hash}.mp3`, text: clean, where });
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
    for (const line of d.lines) say(line.ko, `${t.id} ${d.id}`);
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

const manifest = {
  note: 'Имя файла = хеш корейского текста (scripts/hash.mjs). Готовые mp3 кладутся в public/audio, их хеши перечисляются в public/audio/index.json. Картинки кладутся в public/img.',
  style: STYLE,
  images: [...images.values()],
  scenes,
  audio: [...audio.values()],
};
mkdirSync(join(root, 'handoff'), { recursive: true });
writeFileSync(join(root, 'handoff/assets-manifest.json'), JSON.stringify(manifest, null, 1));
const md = [
  '# Ассеты для генерации',
  '',
  `Картинок к словам: ${manifest.images.length}. Иллюстраций к диалогам: ${scenes.length}. Фраз для озвучки: ${manifest.audio.length}.`,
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
  '- После добавления mp3 впишите их хеши (без расширения) массивом в `public/audio/index.json`: приложение начнёт играть файлы вместо встроенного голоса.',
  '',
  '## Иллюстрации к диалогам',
  '',
  ...scenes.map((s) => `- \`${s.file}\` · ${s.title}: ${s.prompt}`),
  '',
].join('\n');
writeFileSync(join(root, 'handoff/ASSETS.md'), md);
console.log(`Картинок: ${manifest.images.length}, сцен: ${scenes.length}, фраз для озвучки: ${manifest.audio.length}`);
