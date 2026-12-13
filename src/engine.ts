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
  const base = { k: 'choice' as const, options, answer: options.indexOf(e.a), why: e.why, koOptions: hasHangul(e.a) && !/[а-яё]/i.test(e.a) };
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

// Совпадающие значения и одинаково звучащие буквы не должны конкурировать.
const soundGroups = ['ㅐㅔ', 'ㅒㅖ', 'ㅚㅙㅞ'];
const synonymPairs = [
  ['주차장', '주차'], ['어머니', '엄마'], ['아버지', '아빠'], ['다시', '또'], ['몰라요', '모르겠어요'],
  ['저', '나'], ['네', '응'], ['아니요', '아니'], ['죄송합니다', '미안해요'], ['안녕하세요', '안녕'],
  ['있어요', '계세요'], ['제', '내'], ['한글', '한국어'], ['저희', '우리'],
  ['오빠', '형'], ['언니', '누나'], ['나이', '연세'], ['생일', '생신'], ['집', '댁'],
  ['좋아요', '좋아해요'], ['아래', '밑'], ['결혼', '결혼식'], ['이름', '성함'], ['약국', '약국이요'],
  ...'일이삼사오육칠팔구십'.split('').map((ko, i) => [ko, '하나 둘 셋 넷 다섯 여섯 일곱 여덟 아홉 열'.split(' ')[i]]),
];
const ambiguous = new Map<string, Set<string>>();
for (const [a, b] of synonymPairs) {
  for (const [x, y] of [[a,b], [b,a]]) {
    if (!ambiguous.has(x)) ambiguous.set(x, new Set());
    ambiguous.get(x)!.add(y);
  }
}
export function distinctMeaning(a: string, b: string): boolean {
  return a !== b && !ambiguous.get(a)?.has(b) && (!WORDS.has(a) || !WORDS.has(b) || WORDS.get(a)?.ru !== WORDS.get(b)?.ru);
}

function ruPool(unit: Unit, kos: string[], target: string): { near: string[]; far: string[] } {
  const near = kos.filter(k => distinctMeaning(target, k)).map((k) => WORDS.get(k)?.ru ?? '').filter(Boolean);
  // Если в наборе осталось только одно слово, берём вариант из начала темы.
  const far = near.length ? [] : unit.words.filter(w => distinctMeaning(target, w.ko)).slice(0, 3).map(w => w.ru);
  return { near, far };
}

function meaningQuiz(ko: string, unit: Unit, stepWords: string[], rnd: Rnd, label = 'Проверка'): ChoiceItem {
  const w = WORDS.get(ko)!;
  const { near, far } = ruPool(unit, stepWords, ko);
  return { k: 'choice', label, prompt: 'Что значит это слово?', stem: { s: 'ko', ko }, word: ko, ...withOptions(w.ru, near, far, rnd) };
}

function listenQuiz(ko: string, unit: Unit, stepWords: string[], rnd: Rnd, label = 'На слух'): ChoiceItem {
  const w = WORDS.get(ko)!;
  const { near, far } = ruPool(unit, stepWords, ko);
  return { k: 'choice', label, prompt: 'Что значит слово, которое вы слышите?', stem: { s: 'listen', ko }, word: ko, ...withOptions(w.ru, near, far, rnd) };
}

function reverseQuiz(ko: string, unit: Unit, stepWords: string[], rnd: Rnd, label = 'Проверка'): ChoiceItem {
  const w = WORDS.get(ko)!;
  const near = stepWords.filter(k => distinctMeaning(ko, k));
  const far = near.length ? [] : unit.words.map(w => w.ko).filter(k => distinctMeaning(ko, k)).slice(0, 3);
  return {
    k: 'choice',
    label,
    prompt: `Как по-корейски «${w.ru}»?`,
    stem: { s: 'text' },
    word: ko,
    koOptions: true,
    ...withOptions(ko, near, far, rnd),
  };
}

function pairsOf(kos: string[], rnd: Rnd, label = 'Найдите пары'): Item | null {
  const seen = new Set<string>();
  const pairs: [string, string][] = [];
  for (const ko of shuffle(kos, rnd)) {
    const ru = WORDS.get(ko)?.ru;
    if (!ru || seen.has(ru) || pairs.some(([k]) => !distinctMeaning(k, ko))) continue;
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

  const before = taughtBefore(unit, step);
  const familiar = [...before, ...words];
  words.forEach((ko, i) => {
    items.push({ k: 'word', label: 'Новое слово', ko });
    if (i > 0) {
      const target = words[i - 1];
      const seen = [...before, ...words.slice(0, i + 1)];
      if (seen.some(k => distinctMeaning(k, target))) {
        items.push(i % 2 === 1 ? meaningQuiz(target, unit, seen, rnd) : listenQuiz(target, unit, seen, rnd));
      }
    }
  });
  if (words.length > 0) items.push(meaningQuiz(words[words.length - 1], unit, familiar, rnd));

  if (step.grammar) items.push({ k: 'grammar', label: 'Грамматика', unit: unit.id, id: step.grammar });

  if (words.length >= 3) {
    const pairs = pairsOf(words, rnd);
    if (pairs) items.push(pairs);
    for (const ko of shuffle(words, rnd).slice(0, 2)) items.push(reverseQuiz(ko, unit, familiar, rnd));
  }

  items.push(...authored);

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
  const far = HANGUL_LESSONS.slice(0, HANGUL_LESSONS.indexOf(lesson)).flatMap((l) => [...l.letters.map((x) => x.hint), ...l.syllables.map((s) => s[1])]);
  return withOptions(correct, near, far, rnd);
}

function readingQuiz(ko: string, lesson: HangulLesson | undefined, rnd: Rnd, label = 'Чтение'): ChoiceItem {
  const w = HANGUL_READING.get(ko)!;
  const near = (lesson?.words ?? []).map((x) => x.tr);
  const far = lesson
    ? ['а', 'у', ...HANGUL_LESSONS.slice(0, HANGUL_LESSONS.indexOf(lesson) + 1).flatMap(l => l.words.map(x => x.tr))]
    : [...HANGUL_READING.values()].map(x => x.tr);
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
    ...withOptions(ko, pool, [], rnd),
  };
}

function lettersItems(step: Step, lesson: HangulLesson, rnd: Rnd): Item[] {
  const items: Item[] = [{ k: 'intro', label: 'Хангыль', title: lesson.title, lines: lesson.intro }];
  const letters = lesson.letters;
  letters.forEach((letter, i) => {
    items.push({ k: 'letter', label: 'Новая буква', letter });
    if (i % 2 === 1 && letters.length < 6) {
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
      prompt: /[ㄱ-ㅎ]/.test(letter.ch)
        ? 'С какой буквы пишется этот слог?' : 'Какую гласную вы слышите?',
      stem: { s: 'listen', ko: letter.say },
      koOptions: true,
      ...withOptions(letter.ch, letters.filter((other) =>
        other.say !== letter.say && !soundGroups.some(group => group.includes(letter.ch) && group.includes(other.ch))
      ).map((l) => l.ch), [], rnd),
    });
  }
  for (const [ko, hint] of shuffle(lesson.syllables, rnd).slice(0, Math.min(6, 18 - letters.length * 2))) {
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
    const pool = recall.filter(k => WORDS.has(k));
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
  return [...items, ...recallItems(recall, step, rnd).slice(0, Math.max(0, 22 - items.length))];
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
