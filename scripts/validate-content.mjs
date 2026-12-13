// Проверка контента: структура, ссылки, однозначность упражнений.
// Запуск: node scripts/validate-content.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'content');
const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
const HANGUL = /[가-힣ㄱ-ㆎ]/;
const CYR = /[А-Яа-яЁё]/;
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

const hangul = read(join(root, 'hangul.json'));
const roadmap = read(join(root, 'roadmap.json'));
const topicFiles = readdirSync(join(root, 'topics')).filter((f) => f.endsWith('.json')).sort();
const topics = topicFiles.map((f) => ({ file: f, ...read(join(root, 'topics', f)) }));

// ---------- хангыль ----------
const known = new Set();
const lessonIds = new Set();
const alphabet = new Set();
for (const l of hangul.lessons) {
  const w = `hangul/${l.id}`;
  if (lessonIds.has(l.id)) err(w, 'повтор id урока');
  lessonIds.add(l.id);
  if (!isStr(l.title)) err(w, 'нет title');
  if (!Array.isArray(l.intro) || !l.intro.length) err(w, 'нет intro');
  for (const x of l.letters) {
    if (alphabet.has(x.ch)) err(w, `повтор буквы ${x.ch}`);
    alphabet.add(x.ch);
    if (!HANGUL.test(x.ch) || !HANGUL.test(x.say)) err(w, `буква без хангыля: ${JSON.stringify(x)}`);
    if (!isStr(x.hint) || !isStr(x.tip)) err(w, `у буквы ${x.ch} нет hint или tip`);
  }
  for (const s of l.syllables) if (!HANGUL.test(s[0]) || !isStr(s[1])) err(w, `плохой слог ${JSON.stringify(s)}`);
  for (const x of l.words) {
    if (!HANGUL.test(x.ko)) err(w, `слово без хангыля: ${x.ko}`);
    if (!isStr(x.tr) || !CYR.test(x.tr)) err(w, `у слова ${x.ko} нет чтения кириллицей`);
    if (!isStr(x.ru)) err(w, `у слова ${x.ko} нет перевода`);
    if (x.card) known.add(x.ko);
  }
}

for (const ch of 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ') {
  if (!alphabet.has(ch)) err('hangul', `пропущена буква ${ch}`);
}
const ruleIds = new Set();
const dialogueIds = new Set();
// ---------- темы ----------
const topicIds = new Set();
const stepIds = new Set();
/** слово → файл темы, где оно описано: одно слово принадлежит одной теме */
const ownedBy = new Map();
let totalWords = 0;
let totalSteps = 0;
let totalExercises = 0;
const EX_TYPES = new Set(['gap', 'choice', 'build', 'reply', 'sign', 'listen']);

function checkOptions(where, a, x) {
  if (!isStr(a)) return err(where, 'нет правильного ответа a');
  if (!Array.isArray(x) || x.length < 1) return err(where, 'нет неверных вариантов x');
  if (x.length > 3) err(where, 'больше трёх неверных вариантов');
  const all = [a, ...x].map((s) => String(s).normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[.!?…]+$/, '').toLowerCase());
  if (new Set(all).size !== all.length) err(where, `повторяющиеся варианты: ${all.join(' | ')}`);
}

for (const t of topics) {
  const w = `topics/${t.file}`;
  for (const k of ['id', 'title', 'short', 'sign', 'color', 'summary', 'grammarLine']) if (!isStr(t[k])) err(w, `нет поля ${k}`);
  if (!/^#[0-9A-Fa-f]{6}$/.test(t.color || '')) err(w, 'color не в формате #RRGGBB');
  if (topicIds.has(t.id)) err(w, `повтор id темы ${t.id}`);
  topicIds.add(t.id);
  const rm = roadmap.topics.find((r) => r.n === t.n);
  if (!rm) err(w, `темы №${t.n} нет в roadmap.json`);
  else if (rm.sign !== t.sign || rm.color !== t.color) err(w, 'sign или color не совпадают с roadmap.json');

  const own = new Set();
  for (const x of t.words) {
    if (!HANGUL.test(x.ko || '')) err(w, `слово без хангыля: ${JSON.stringify(x)}`);
    if (!isStr(x.ru) || !CYR.test(x.ru)) err(w, `у слова ${x.ko} нет русского перевода`);
    if (own.has(x.ko)) err(w, `слово ${x.ko} описано дважды`);
    own.add(x.ko);
    if (ownedBy.has(x.ko)) err(w, `слово ${x.ko} уже есть в теме ${ownedBy.get(x.ko)}`);
    else ownedBy.set(x.ko, t.file);
    if (x.ex) {
      if (!Array.isArray(x.ex) || x.ex.length !== 2 || !HANGUL.test(x.ex[0]) || !isStr(x.ex[1])) err(w, `плохой пример у слова ${x.ko}`);
    } else warn(w, `у слова ${x.ko} нет примера`);
    if (!x.emoji) warn(w, `у слова ${x.ko} нет emoji-заглушки`);
  }
  totalWords += t.words.length;
  for (const k of own) known.add(k);

  const gram = new Map(t.grammar.map((g) => [g.id, g]));
  for (const g of t.grammar) {
    if (ruleIds.has(g.id)) err(w, `повтор id правила ${g.id}`);
    ruleIds.add(g.id);
    for (const k of ['id', 'title', 'pattern']) if (!isStr(g[k])) err(w, `грамматика без ${k}`);
    if (!Array.isArray(g.explain) || g.explain.length < 2) err(w, `грамматика ${g.id}: мало объяснений`);
    if (!Array.isArray(g.means) || g.means.length < 1 || g.means.length > 4) err(w, `грамматика ${g.id}: нужен прямой перевод конструкции (means, от 1 до 4 пар)`);
    else
      for (const m of g.means) {
        if (!Array.isArray(m) || m.length !== 2 || !isStr(m[0]) || !isStr(m[1])) err(w, `грамматика ${g.id}: пара перевода должна быть [корейская форма, по-русски]`);
        else {
          if (!/[가-힣ㄱ-ㅎ]/.test(m[0])) err(w, `грамматика ${g.id}: в переводе «${m[0]}» нет корейской формы`);
          if (!/[а-яё]/i.test(m[1])) err(w, `грамматика ${g.id}: перевод «${m[1]}» должен быть по-русски`);
        }
      }
    if (!Array.isArray(g.examples) || g.examples.length < 2) err(w, `грамматика ${g.id}: мало примеров`);
    for (const e of g.examples || []) if (!HANGUL.test(e[0]) || !CYR.test(e[1] || '')) err(w, `грамматика ${g.id}: плохой пример ${JSON.stringify(e)}`);
  }
  const dial = new Map(t.dialogues.map((d) => [d.id, d]));
  for (const d of t.dialogues) {
    if (dialogueIds.has(d.id)) err(w, `повтор id диалога ${d.id}`);
    dialogueIds.add(d.id);
    if (!isStr(d.title) || !isStr(d.place)) err(w, `диалог ${d.id}: нет title или place`);
    if (!d.lines.some((l) => l.who === 'me')) err(w, `диалог ${d.id}: нет реплик героя`);
    for (const l of d.lines) {
      if (l.who !== 'me' && !d.cast[l.who]) err(w, `диалог ${d.id}: неизвестный участник ${l.who}`);
      if (!HANGUL.test(l.ko) || !isStr(l.ru)) err(w, `диалог ${d.id}: плохая реплика ${JSON.stringify(l)}`);
    }
  }

  const taught = new Set();
  const usedGram = new Set();
  const usedDial = new Set();
  for (const s of t.steps) {
    const sw = `${w} шаг ${s.id}`;
    if (stepIds.has(s.id)) err(sw, 'повтор id шага');
    stepIds.add(s.id);
    totalSteps += 1;
    if (!isStr(s.title)) err(sw, 'нет title');
    if (!['scene', 'words', 'grammar', 'practice', 'final'].includes(s.kind)) err(sw, `неизвестный kind ${s.kind}`);
    if (s.dialogue) { if (!dial.has(s.dialogue)) err(sw, `нет диалога ${s.dialogue}`); usedDial.add(s.dialogue); }
    if (s.grammar) { if (!gram.has(s.grammar)) err(sw, `нет грамматики ${s.grammar}`); usedGram.add(s.grammar); }
    if (s.kind === 'scene' && !s.dialogue) err(sw, 'сцена без диалога');
    if (s.kind === 'grammar' && !s.grammar) err(sw, 'шаг грамматики без grammar');
    if (s.kind === 'words' && !(s.words || []).length) err(sw, 'шаг слов без слов');
    if ((s.words || []).length > 6) err(sw, 'больше шести новых слов в шаге');
    for (const k of s.words || []) {
      if (!own.has(k)) err(sw, `слово ${k} не описано в этой теме`);
      if (taught.has(k)) err(sw, `слово ${k} вводится второй раз`);
      taught.add(k);
    }
    if (!s.words && !s.exercises?.length && !s.dialogue) err(sw, 'пустой шаг');
    for (const [i, e] of (s.exercises || []).entries()) {
      const ew = `${sw} упр. ${i + 1} (${e.t})`;
      totalExercises += 1;
      if (!EX_TYPES.has(e.t)) { err(ew, 'неизвестный тип'); continue; }
      if (e.t === 'build') {
        if (!isStr(e.ru)) err(ew, 'нет перевода ru');
        if (!Array.isArray(e.a) || e.a.length < 2) err(ew, 'ответ должен быть массивом из 2+ плиток');
        const bad = (e.x || []).filter((k) => (e.a || []).includes(k));
        if (bad.length) err(ew, `лишняя плитка совпадает с плиткой ответа: ${bad}`);
        if ((e.a || []).length + (e.x || []).length > 8) err(ew, 'больше восьми плиток');
        continue;
      }
      checkOptions(ew, e.a, e.x);
      if (e.t === 'gap') {
        if (!isStr(e.q) || e.q.match(/_+/g)?.length !== 1 || !e.q.includes('___')) err(ew, 'в q должен быть один пропуск ___');
        if (!isStr(e.ru)) err(ew, 'нет перевода ru');
      }
      if (e.t === 'choice' && !isStr(e.q)) err(ew, 'нет вопроса q');
      if (e.t === 'reply' && (!HANGUL.test(e.said || '') || !isStr(e.saidRu) || !isStr(e.who) || !isStr(e.task))) err(ew, 'нужны who, said, saidRu и конкретная задача task');
      if (e.t === 'sign' && (!isStr(e.sign) || !isStr(e.q))) err(ew, 'нужны sign и q');
      if (e.t === 'listen' && !HANGUL.test(e.ko || '')) err(ew, 'нужен корейский текст ko');
    }
  }
  for (const k of own) if (!taught.has(k)) err(w, `слово ${k} не вводится ни в одном шаге`);
  for (const k of gram.keys()) if (!usedGram.has(k)) err(w, `грамматика ${k} не используется в шагах`);
  for (const k of dial.keys()) if (!usedDial.has(k)) err(w, `диалог ${k} не используется в шагах`);
  if (t.steps.at(-1)?.kind !== 'final') err(w, 'последний шаг должен быть финалом');
  for (const p of t.phrasebook || []) if (!HANGUL.test(p[0]) || !CYR.test(p[1] || '')) err(w, `плохая фраза в шпаргалке: ${JSON.stringify(p)}`);
  if ((t.phrasebook || []).length < 8) err(w, 'в шпаргалке меньше восьми фраз');
}

// Ищем точные совпадения с ещё не показанными словами. Частицы, словоформы
// и омонимы всё равно требуют проверки редактором.
const visible = new Set(hangul.lessons.flatMap(l => l.words.map(w => w.ko)));
const tokens = value => JSON.stringify(value ?? '').match(/[가-힣]{2,}/gu) ?? [];
for (const t of topics) {
  for (const step of t.steps) {
    for (const word of step.words ?? []) visible.add(word);
    if (step.grammar) {
      const g = t.grammar.find(g => g.id === step.grammar);
      for (const token of tokens(g)) visible.add(token);
    }
    if (step.dialogue && ['scene','practice'].includes(step.kind)) {
      const dialogue = t.dialogues.find(d => d.id === step.dialogue);
      for (const token of tokens(dialogue?.lines.map(line => line.ko))) visible.add(token);
    }
    for (const [i, exercise] of (step.exercises || []).entries()) {
      if (isStr(exercise.why)) continue;
      const ahead = [...new Set(tokens(exercise).filter(token => ownedBy.has(token) && !visible.has(token)))];
      if (ahead.length) err(step.id + ' упр. ' + (i+1), 'объясните в why слова из следующих шагов: ' + ahead.join(', '));
    }
  }
}

// ---------- справочник грамматики ----------
// Каждое правило из тем стоит ровно в одном разделе справочника,
// а таблицы форм ссылаются только на существующие правила.
{
  const gmap = read(join(root, 'grammar-map.json'));
  const w = 'grammar-map.json';
  const allRules = new Set(topics.flatMap((t) => (t.grammar || []).map((g) => g.id)));
  const placed = new Map();
  const secIds = new Set();
  if (!isStr(gmap.intro?.title) || !Array.isArray(gmap.intro?.lines) || !gmap.intro.lines.length) err(w, 'нет intro');
  for (const s of gmap.sections || []) {
    if (secIds.has(s.id)) err(w, `повтор id раздела ${s.id}`);
    secIds.add(s.id);
    if (!isStr(s.short) || !isStr(s.title) || !isStr(s.about)) err(w, `у раздела ${s.id} нет short, title или about`);
    if (!Array.isArray(s.items) || !s.items.length) err(w, `раздел ${s.id} пуст`);
    for (const id of s.items || []) {
      if (!allRules.has(id)) err(w, `раздел ${s.id}: нет правила ${id}`);
      if (placed.has(id)) err(w, `правило ${id} стоит в двух разделах: ${placed.get(id)} и ${s.id}`);
      placed.set(id, s.id);
    }
  }
  for (const id of allRules) if (!placed.has(id)) err(w, `правило ${id} не попало ни в один раздел справочника`);
  for (const g of gmap.forms?.groups || []) {
    for (const r of g.rows || []) {
      if (!isStr(r.ru) || !HANGUL.test(r.a || '') || !HANGUL.test(r.b || '')) err(w, `таблица форм: плохая строка ${JSON.stringify(r)}`);
      if (!allRules.has(r.g)) err(w, `таблица форм: нет правила ${r.g}`);
    }
  }
  if ((gmap.forms?.head || []).length !== 3) err(w, 'в таблице форм должно быть три колонки');
  for (const g of gmap.verbs?.groups || []) {
    for (const r of g.rows || []) {
      if (!isStr(r.ru) || !Array.isArray(r.f) || r.f.length !== 4 || r.f.some((x) => !HANGUL.test(x || ''))) err(w, `таблица глаголов: плохая строка ${JSON.stringify(r)}`);
    }
  }
  if ((gmap.verbs?.head || []).length !== 4) err(w, 'в таблице глаголов должно быть четыре колонки');
}

if (roadmap.topics.length !== 42) err('roadmap.json', 'должно быть 42 темы');

for (const m of warnings) console.log('предупреждение  ' + m);
for (const m of errors) console.log('ОШИБКА  ' + m);
console.log(`\nКонтент: ${hangul.lessons.length} уроков хангыля, ${topics.length} тем, ${totalSteps} шагов, ${totalExercises} авторских упражнений.`);
console.log(`Слов в темах: ${totalWords}. Уникальных карточек вместе с хангылем: ${known.size}.`);
if (errors.length) { console.log(`\nОшибок: ${errors.length}`); process.exit(1); }
console.log('Проверка контента пройдена.');
