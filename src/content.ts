import grammarMapRaw from '../content/grammar-map.json';
import hangulRaw from '../content/hangul.json';
import roadmapRaw from '../content/roadmap.json';
import type { Dialogue, Grammar, GrammarRule, GrammarSection, HangulLesson, RoadmapTopic, Step, Unit, Word } from './types';

type RawTopic = Omit<Unit, 'words' | 'steps'> & {
  words: Omit<Word, 'unit'>[];
  steps: Omit<Step, 'unit' | 'n'>[];
};

const topicModules = import.meta.glob('../content/topics/*.json', { eager: true }) as Record<string, { default: RawTopic }>;

export const HANGUL_LESSONS = hangulRaw.lessons as unknown as HangulLesson[];
export const ROADMAP = roadmapRaw.topics as RoadmapTopic[];
export const PRIORITIES = roadmapRaw.priorities as Record<string, string>;

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  const parts = Math.max(1, Math.ceil(list.length / size));
  const per = Math.ceil(list.length / parts);
  for (let i = 0; i < list.length; i += per) out.push(list.slice(i, i + per));
  return out;
}

function buildHangulUnit(): Unit {
  const steps: Step[] = [];
  const words: Word[] = [];
  const push = (s: Omit<Step, 'unit' | 'n'>) => steps.push({ ...s, unit: 'h', n: steps.length + 1 });
  for (const l of HANGUL_LESSONS) {
    for (const w of l.words) {
      if (w.card) words.push({ ko: w.ko, ru: w.ru, en: w.en, emoji: w.emoji, tr: w.tr, unit: 'h' });
    }
    const hasLetters = l.letters.length > 0 || l.syllables.length > 0;
    const small = l.words.length < 4;
    if (hasLetters) {
      push({ id: `${l.id}.1`, kind: 'letters', title: l.title, lesson: l.id, words: small ? l.words.map((w) => w.ko) : [] });
    }
    if (!small) {
      const parts = chunk(l.words, 6);
      parts.forEach((part, i) => {
        push({
          id: `${l.id}.w${i + 1}`,
          kind: 'read',
          title: parts.length > 1 ? `${l.title}: читаем слова, часть ${i + 1}` : `${l.title}: читаем слова`,
          lesson: l.id,
          words: part.map((w) => w.ko),
        });
      });
    }
  }
  push({ id: 'h6', kind: 'hfinal', title: 'Проверка: читаем без подсказок' });
  return {
    id: 'h',
    n: 0,
    part: 1,
    title: hangulRaw.title,
    short: hangulRaw.title,
    sign: hangulRaw.sign,
    color: hangulRaw.color,
    summary: hangulRaw.summary,
    grammarLine: 'буквы, слоги, патчхим, правила чтения',
    words,
    grammar: [],
    dialogues: [],
    steps,
    phrasebook: [],
  };
}

function buildTopicUnit(raw: RawTopic): Unit {
  return {
    ...raw,
    words: raw.words.map((w) => ({ ...w, unit: raw.id })),
    steps: raw.steps.map((s, i) => ({ ...s, unit: raw.id, n: i + 1 })),
  };
}

export const HANGUL_UNIT = buildHangulUnit();
export const TOPIC_UNITS: Unit[] = Object.values(topicModules)
  .map((m) => buildTopicUnit(m.default))
  .sort((a, b) => a.n - b.n);

/** Все блоки с контентом по порядку: хангыль, затем темы */
export const UNITS: Unit[] = [HANGUL_UNIT, ...TOPIC_UNITS];
export const UNIT_BY_ID = new Map(UNITS.map((u) => [u.id, u]));
export const STEP_BY_ID = new Map(UNITS.flatMap((u) => u.steps.map((s) => [s.id, s] as const)));

/** Словарь: описание из темы важнее описания из блока хангыля */
export const WORDS = new Map<string, Word>();
for (const w of HANGUL_UNIT.words) WORDS.set(w.ko, w);
for (const u of TOPIC_UNITS) {
  for (const w of u.words) {
    const prev = WORDS.get(w.ko);
    if (!prev || prev.unit === 'h') WORDS.set(w.ko, { ...w, tr: prev?.tr });
  }
}

/** Все слова блока хангыля, включая те, что не идут в карточки (для упражнений на чтение) */
export const HANGUL_READING = new Map(HANGUL_LESSONS.flatMap((l) => l.words.map((w) => [w.ko, w] as const)));

export function unitOf(stepId: string): Unit {
  const step = STEP_BY_ID.get(stepId);
  const unit = step && UNIT_BY_ID.get(step.unit);
  if (!unit) throw new Error(`Неизвестный шаг ${stepId}`);
  return unit;
}

export function getGrammar(unitId: string, id: string): Grammar | undefined {
  return UNIT_BY_ID.get(unitId)?.grammar.find((g) => g.id === id);
}

export function getDialogue(unitId: string, id: string): Dialogue | undefined {
  return UNIT_BY_ID.get(unitId)?.dialogues.find((d) => d.id === id);
}

export function unitLabel(u: Unit): string {
  return u.id === 'h' ? 'Блок 0' : `Тема ${u.n}`;
}

export function hasContent(n: number): Unit | undefined {
  return TOPIC_UNITS.find((u) => u.n === n);
}

// ---------- справочник грамматики ----------

/** Все правила готовых тем с темой и шагом, где они вводятся */
export const RULES = new Map<string, GrammarRule>();
for (const u of TOPIC_UNITS) {
  for (const g of u.grammar) {
    const step = u.steps.find((s) => s.grammar === g.id);
    if (step) RULES.set(g.id, { g, unit: u, stepId: step.id });
  }
}

/** Разделы справочника: правила собраны по смыслу, а не по порядку тем */
export const GRAMMAR_SECTIONS: GrammarSection[] = grammarMapRaw.sections.map((s) => ({
  id: s.id,
  short: s.short,
  title: s.title,
  about: s.about,
  rules: s.items.map((id) => RULES.get(id)).filter((r): r is GrammarRule => Boolean(r)),
}));

export const GRAMMAR_INTRO = grammarMapRaw.intro;
export const GRAMMAR_FORMS = grammarMapRaw.forms;
export const GRAMMAR_VERBS = grammarMapRaw.verbs;

export function sectionOfRule(id: string): GrammarSection | undefined {
  return GRAMMAR_SECTIONS.find((s) => s.rules.some((r) => r.g.id === id));
}

/** Поиск по правилу: название, формула, объяснения, примеры */
export function ruleMatches(r: GrammarRule, q: string): boolean {
  if (!q) return true;
  const g = r.g;
  const hay = [g.title, g.pattern, ...g.means.flat(), ...g.explain, ...g.examples.flat(), ...(g.mistakes ?? [])].join(' ').toLowerCase();
  return hay.includes(q.toLowerCase());
}
