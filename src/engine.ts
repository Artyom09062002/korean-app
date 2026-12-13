import { HANGUL_LESSONS, HANGUL_READING, UNIT_BY_ID, UNITS, WORDS } from './content';
import type { Exercise, HangulLesson, Item, Session, Step, Unit } from './types';

export type Rnd = () => number;

export function shuffle<T>(list: readonly T[], rnd: Rnd = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const uniq = <T,>(list: T[]) => [...new Set(list)];
const HANGUL_RE = /[가-힣ㄱ-ㆎ]/;
export const hasHangul = (s: string) => HANGUL_RE.test(s);

/** Правильный ответ плюс до трёх отвлекающих, перемешанные */
function withOptions(correct: string, near: string[], far: string[], rnd: Rnd, count = 3): { options: string[]; answer: number } {
  const taken = new Set([correct]);
  const wrong: string[] = [];
  for (const pool of [shuffle(uniq(near), rnd), shuffle(uniq(far), rnd)]) {
    for (const c of pool) {
      if (wrong.length >= count) break;
      if (taken.has(c)) continue;
      taken.add(c);
      wrong.push(c);
    }
  }
  const options = shuffle([correct, ...wrong], rnd);
  return { options, answer: options.indexOf(correct) };
}

type ChoiceItem = Extract<Item, { k: 'choice' }>;

function fromExercise(e: Exercise, rnd: Rnd): Item {
  if (e.t === 'build') {
    return { k: 'build', label: 'Порядок слов', ru: e.ru, tiles: shuffle([...e.a, ...(e.x ?? [])], rnd), answer: e.a, why: e.why };
  }
  const options = shuffle([e.a, ...e.x], rnd);
  const base = { k: 'choice' as const, options, answer: options.indexOf(e.a), why: e.why, koOptions: hasHangul(e.a) };
  switch (e.t) {
    case 'gap':
      return { ...base, label: 'Грамматика', prompt: 'Что пропущено?', stem: { s: 'gap', q: e.q, ru: e.ru } };
    case 'choice':
      return { ...base, label: 'Вопрос', prompt: e.q, stem: { s: 'text' } };
    case 'reply':
      return { ...base, label: 'Диалог', prompt: e.task ?? 'Что ответить?', stem: { s: 'chat', who: e.who, said: e.said, saidRu: e.saidRu } };
    case 'sign':
      return { ...base, label: 'Вывеска', prompt: e.q, stem: { s: 'sign', sign: e.sign } };
    case 'listen':
      return { ...base, label: 'На слух', prompt: 'Что вы услышали?', stem: { s: 'listen', ko: e.ko } };
  }
}

// ---------- вопросы по словам ----------

function ruPool(unit: Unit, kos: string[]): { near: string[]; far: string[] } {
  const near = kos.map((k) => WORDS.get(k)?.ru ?? '').filter(Boolean);
  const far = unit.words.map((w) => w.ru);
  return { near, far: far.length >= 6 ? far : [...far, ...[...WORDS.values()].map((w) => w.ru)] };
}

function meaningQuiz(ko: string, unit: Unit, stepWords: string[], rnd: Rnd, label = 'Проверка'): ChoiceItem {
  const w = WORDS.get(ko)!;
  const { near, far } = ruPool(unit, stepWords);
  return { k: 'choice', label, prompt: 'Что значит это слово?', stem: { s: 'ko', ko }, word: ko, ...withOptions(w.ru, near, far, rnd) };
}

function listenQuiz(ko: string, unit: Unit, stepWords: string[], rnd: Rnd, label = 'На слух'): ChoiceItem {
  const w = WORDS.get(ko)!;
  const { near, far } = ruPool(unit, stepWords);
  return { k: 'choice', label, prompt: 'Что значит слово, которое вы слышите?', stem: { s: 'listen', ko }, word: ko, ...withOptions(w.ru, near, far, rnd) };
}

function reverseQuiz(ko: string, unit: Unit, stepWords: string[], rnd: Rnd, label = 'Проверка'): ChoiceItem {
  const w = WORDS.get(ko)!;
  const far = unit.words.map((x) => x.ko);
  return {
    k: 'choice',
    label,
    prompt: `Как по-корейски «${w.ru}»?`,
    stem: { s: 'text' },
    word: ko,
    koOptions: true,
    ...withOptions(ko, stepWords, far.length >= 6 ? far : [...far, ...WORDS.keys()], rnd),
  };
}

function pairsOf(kos: string[], rnd: Rnd, label = 'Найдите пары'): Item | null {
  const seen = new Set<string>();
  const pairs: [string, string][] = [];
  for (const ko of shuffle(kos, rnd)) {
    const ru = WORDS.get(ko)?.ru;
    if (!ru || seen.has(ru)) continue;
    seen.add(ru);
    pairs.push([ko, ru]);
    if (pairs.length >= 5) break;
  }
  return pairs.length >= 3 ? { k: 'pairs', label, pairs } : null;
}

/** Слова темы, которые уже были введены в шагах до текущего */
function taughtBefore(unit: Unit, step: Step): string[] {
  const out: string[] = [];
  for (const s of unit.steps) {
    if (s.id === step.id) break;
    out.push(...(s.words ?? []));
  }
  return out;
}

// ---------- шаги тем ----------

function topicItems(unit: Unit, step: Step, rnd: Rnd): Item[] {
  const items: Item[] = [];
  const words = (step.words ?? []).filter((k) => WORDS.has(k));
  const authored = (step.exercises ?? []).map((e) => fromExercise(e, rnd));

  if (step.dialogue && step.kind === 'scene') items.push({ k: 'dialogue', label: 'Сцена', unit: unit.id, id: step.dialogue });
  if (step.dialogue && step.kind === 'practice') items.push({ k: 'dialogue', label: 'Вспомним сцену', unit: unit.id, id: step.dialogue });

  words.forEach((ko, i) => {
    items.push({ k: 'word', label: 'Новое слово', ko });
    if (i > 0) {
      const target = words[i - 1];
      items.push(i % 2 === 1 ? meaningQuiz(target, unit, words, rnd) : listenQuiz(target, unit, words, rnd));
    }
  });
  if (words.length > 0) items.push(meaningQuiz(words[words.length - 1], unit, words, rnd));

  if (step.grammar) items.push({ k: 'grammar', label: 'Грамматика', unit: unit.id, id: step.grammar });

  if (words.length >= 3) {
    const pairs = pairsOf(words, rnd);
    if (pairs) items.push(pairs);
    for (const ko of shuffle(words, rnd).slice(0, 2)) items.push(reverseQuiz(ko, unit, words, rnd));
  }

  items.push(...authored);

  const before = taughtBefore(unit, step);
  if (step.kind === 'practice' && before.length >= 4) {
    const sample = shuffle(before, rnd);
    items.push(listenQuiz(sample[0], unit, before, rnd));
    items.push(reverseQuiz(sample[1], unit, before, rnd));
    const pairs = pairsOf(sample.slice(2), rnd, 'Найдите пары');
    if (pairs) items.push(pairs);
  }
  if (step.kind === 'final') {
    const all = unit.words.map((w) => w.ko);
    const sample = shuffle(all, rnd);
    const extra: Item[] = [];
    sample.slice(0, 4).forEach((ko) => extra.push(meaningQuiz(ko, unit, all, rnd, 'Финал: слова')));
    sample.slice(4, 7).forEach((ko) => extra.push(reverseQuiz(ko, unit, all, rnd, 'Финал: слова')));
    sample.slice(7, 9).forEach((ko) => extra.push(listenQuiz(ko, unit, all, rnd, 'Финал: на слух')));
    const pairs = pairsOf(sample.slice(9), rnd);
    if (pairs) extra.push(pairs);
    // чередуем авторские сцены и проверку слов
    const mixed: Item[] = [];
    const a = [...authored];
    items.length = 0;
    while (a.length || extra.length) {
      if (extra.length) mixed.push(extra.shift()!);
      if (a.length) mixed.push(a.shift()!);
    }
    items.push(...mixed);
  }
  return items;
}

// ---------- хангыль ----------

function hintOptions(correct: string, lesson: HangulLesson, rnd: Rnd) {
  const near = [...lesson.letters.map((l) => l.hint), ...lesson.syllables.map((s) => s[1])];
  const far = HANGUL_LESSONS.flatMap((l) => [...l.letters.map((x) => x.hint), ...l.syllables.map((s) => s[1])]);
  return withOptions(correct, near, far, rnd);
}

function readingQuiz(ko: string, lesson: HangulLesson | undefined, rnd: Rnd, label = 'Чтение'): ChoiceItem {
  const w = HANGUL_READING.get(ko)!;
  const near = (lesson?.words ?? []).map((x) => x.tr);
  const far = [...HANGUL_READING.values()].map((x) => x.tr);
  return {
    k: 'choice',
    label,
    prompt: 'Как это читается?',
    stem: { s: 'ko', ko, mute: true },
    why: `${w.ko} читается «${w.tr}» и значит «${w.ru}».`,
    ...withOptions(w.tr, near, far, rnd),
  };
}

function hearWordQuiz(ko: string, pool: string[], rnd: Rnd): ChoiceItem {
  return {
    k: 'choice',
    label: 'На слух',
    prompt: 'Какое слово вы слышите?',
    stem: { s: 'listen', ko },
    koOptions: true,
    ...withOptions(ko, pool, [...HANGUL_READING.keys()], rnd),
  };
}

function lettersItems(step: Step, lesson: HangulLesson, rnd: Rnd): Item[] {
  const items: Item[] = [{ k: 'intro', label: 'Хангыль', title: lesson.title, lines: lesson.intro }];
  const letters = lesson.letters;
  letters.forEach((letter, i) => {
    items.push({ k: 'letter', label: 'Новая буква', letter });
    if (i % 2 === 1) {
      const target = letters[i - (rnd() < 0.5 ? 1 : 0)];
      items.push({ k: 'choice', label: 'Проверка', prompt: 'Как читается эта буква?', stem: { s: 'ko', ko: target.ch, mute: true }, ...hintOptions(target.hint, lesson, rnd) });
    }
  });
  for (const letter of shuffle(letters, rnd)) {
    items.push({ k: 'choice', label: 'Проверка', prompt: 'Как читается эта буква?', stem: { s: 'ko', ko: letter.ch, mute: true }, ...hintOptions(letter.hint, lesson, rnd) });
  }
  for (const letter of shuffle(letters, rnd).slice(0, 3)) {
    items.push({
      k: 'choice',
      label: 'На слух',
      prompt: 'Какую букву вы слышите?',
      stem: { s: 'listen', ko: letter.say },
      koOptions: true,
      ...withOptions(letter.ch, letters.map((l) => l.ch), HANGUL_LESSONS.flatMap((l) => l.letters.map((x) => x.ch)), rnd),
    });
  }
  for (const [ko, hint] of shuffle(lesson.syllables, rnd).slice(0, 6)) {
    items.push({ k: 'choice', label: 'Слоги', prompt: 'Как читается этот слог?', stem: { s: 'ko', ko, mute: true }, ...hintOptions(hint, lesson, rnd) });
  }
  for (const ko of step.words ?? []) {
    items.push(readingQuiz(ko, lesson, rnd));
    if (WORDS.has(ko) && HANGUL_READING.get(ko)?.card) items.push({ k: 'word', label: 'Новое слово', ko });
  }
  return items;
}

function readItems(step: Step, lesson: HangulLesson, rnd: Rnd): Item[] {
  const items: Item[] = [];
  const noLettersStep = lesson.letters.length === 0 && lesson.syllables.length === 0;
  if (noLettersStep && step.id.endsWith('.w1')) items.push({ k: 'intro', label: 'Хангыль', title: lesson.title, lines: lesson.intro });
  const kos = step.words ?? [];
  const cards = kos.filter((ko) => HANGUL_READING.get(ko)?.card && WORDS.has(ko));
  for (const ko of kos) {
    items.push(readingQuiz(ko, lesson, rnd));
    if (cards.includes(ko)) items.push({ k: 'word', label: 'Новое слово', ko });
  }
  const pairs = pairsOf(cards, rnd);
  if (pairs) items.push(pairs);
  for (const ko of shuffle(kos, rnd).slice(0, 3)) items.push(hearWordQuiz(ko, kos, rnd));
  return items;
}

function hangulFinalItems(rnd: Rnd): Item[] {
  const all = shuffle([...HANGUL_READING.keys()].filter((k) => k.length >= 2), rnd);
  const cards = shuffle(UNIT_BY_ID.get('h')!.words.map((w) => w.ko), rnd);
  const items: Item[] = [
    {
      k: 'intro',
      label: 'Хангыль',
      title: 'Проверка чтения',
      lines: ['Двадцать слов вперемешку: вывески, еда, места. Читайте без спешки, ошибки вернутся в конце шага.', 'После этой проверки открывается первая тема: знакомство и вежливые слова.'],
    },
  ];
  all.slice(0, 12).forEach((ko) => items.push(readingQuiz(ko, undefined, rnd, 'Проверка чтения')));
  all.slice(12, 16).forEach((ko) => items.push(hearWordQuiz(ko, all.slice(12, 24), rnd)));
  const unit = UNIT_BY_ID.get('h')!;
  cards.slice(0, 4).forEach((ko) => items.push(meaningQuiz(ko, unit, cards.slice(0, 12), rnd, 'Проверка слов')));
  return items;
}

// ---------- сборка шага ----------

/** Одно-два упражнения на старые слова в конце шага */
function recallItems(recall: string[], step: Step, rnd: Rnd): Item[] {
  const own = new Set(step.words ?? []);
  const out: Item[] = [];
  for (const ko of recall) {
    const w = WORDS.get(ko);
    if (!w || own.has(ko)) continue;
    const unit = UNIT_BY_ID.get(w.unit) ?? UNITS[0];
    const label = `Вспоминаем: ${unit.short}`;
    const pool = unit.words.map((x) => x.ko);
    out.push(out.length % 2 === 0 ? meaningQuiz(ko, unit, pool, rnd, label) : reverseQuiz(ko, unit, pool, rnd, label));
    if (out.length >= 2) break;
  }
  return out;
}

export function buildItems(step: Step, recall: string[] = [], rnd: Rnd = Math.random): Item[] {
  const unit = UNIT_BY_ID.get(step.unit);
  if (!unit) throw new Error(`Нет темы для шага ${step.id}`);
  let items: Item[];
  if (step.kind === 'letters' || step.kind === 'read') {
    const lesson = HANGUL_LESSONS.find((l) => l.id === step.lesson);
    if (!lesson) throw new Error(`Нет урока хангыля ${step.lesson}`);
    items = step.kind === 'letters' ? lettersItems(step, lesson, rnd) : readItems(step, lesson, rnd);
  } else if (step.kind === 'hfinal') {
    items = hangulFinalItems(rnd);
  } else {
    items = topicItems(unit, step, rnd);
  }
  return [...items, ...recallItems(recall, step, rnd)];
}

export function newSession(step: Step, recall: string[] = [], now = Date.now(), rnd: Rnd = Math.random): Session {
  const items = buildItems(step, recall, rnd);
  return { stepId: step.id, items, idx: 0, base: items.length, correct: 0, wrong: 0, firstWrong: 0, missed: [], startedAt: now };
}

export const isExercise = (item: Item) => item.k === 'choice' || item.k === 'build' || item.k === 'pairs';

/** Слова, которые шаг вводит впервые (по карточкам-презентациям) */
export function introducedWords(session: Session): string[] {
  return uniq(session.items.flatMap((i) => (i.k === 'word' ? [i.ko] : [])));
}

/** Результат ответа: ошибка возвращает упражнение в конец шага один раз */
export function applyAnswer(session: Session, ok: boolean): Session {
  const item = session.items[session.idx];
  const next: Session = { ...session, items: [...session.items], missed: [...session.missed] };
  if (isExercise(item)) {
    if (ok) next.correct += 1;
    else {
      next.wrong += 1;
      if (!('retry' in item && item.retry)) next.firstWrong += 1;
      if (item.k === 'choice' && item.word && !next.missed.includes(item.word)) next.missed.push(item.word);
      if ((item.k === 'choice' || item.k === 'build') && !item.retry) {
        const again = { ...item, retry: true, label: 'Ещё раз' };
        if (again.k === 'choice') {
          const correct = again.options[again.answer];
          again.options = shuffle(again.options);
          again.answer = again.options.indexOf(correct);
        } else {
          again.tiles = shuffle(again.tiles);
        }
        next.items.push(again);
      }
    }
  }
  next.idx += 1;
  return next;
}

export const isFinished = (session: Session) => session.idx >= session.items.length;

// ---------- порядок прохождения ----------

export function nextStepFor(done: ReadonlySet<string>, focus: string | null): Step | null {
  const order = focus ? [UNIT_BY_ID.get(focus), ...UNITS.filter((u) => u.id !== focus)] : UNITS;
  for (const unit of order) {
    if (!unit) continue;
    const step = unit.steps.find((s) => !done.has(s.id));
    if (step) return step;
  }
  return null;
}

export function unitProgress(unit: Unit, done: ReadonlySet<string>): { done: number; total: number; complete: boolean } {
  const count = unit.steps.filter((s) => done.has(s.id)).length;
  return { done: count, total: unit.steps.length, complete: count === unit.steps.length };
}

/** Оценка длительности шага в минутах для подписи на кнопке */
export function estimateMinutes(count: number): number {
  return Math.max(2, Math.round((count * 11) / 60));
}
