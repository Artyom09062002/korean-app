export type Word = {
  ko: string;
  ru: string;
  /** английское описание картинки для генерации изображений */
  en?: string;
  emoji?: string;
  ex?: [string, string];
  note?: string;
  /** чтение кириллицей, только у слов блока хангыля */
  tr?: string;
  /** id темы, где слово введено */
  unit: string;
};

export type Grammar = {
  id: string;
  title: string;
  pattern: string;
  /** прямой русский перевод самой конструкции: [корейская форма, по-русски] */
  means: [string, string][];
  explain: string[];
  examples: [string, string][];
  mistakes?: string[];
};

/** Правило в справочнике: само правило, его тема и шаг, где оно вводится */
export type GrammarRule = { g: Grammar; unit: Unit; stepId: string };

export type GrammarSection = { id: string; short: string; title: string; about: string; rules: GrammarRule[] };

export type Line = { who: string; ko: string; ru: string };

export type Dialogue = {
  id: string;
  title: string;
  place: string;
  en?: string;
  cast: Record<string, string>;
  lines: Line[];
};

export type Exercise =
  | { t: 'gap'; q: string; ru: string; a: string; x: string[]; why?: string }
  | { t: 'choice'; q: string; a: string; x: string[]; why?: string }
  | { t: 'build'; ru: string; a: string[]; x?: string[]; why?: string }
  | { t: 'reply'; who: string; said: string; saidRu: string; task?: string; a: string; x: string[]; why?: string }
  | { t: 'sign'; sign: string; q: string; a: string; x: string[]; why?: string }
  | { t: 'listen'; ko: string; a: string; x: string[]; why?: string };

export type StepKind = 'scene' | 'words' | 'grammar' | 'practice' | 'final' | 'letters' | 'read' | 'hfinal';

export type Step = {
  id: string;
  unit: string;
  /** порядковый номер шага внутри темы, с единицы */
  n: number;
  title: string;
  kind: StepKind;
  dialogue?: string;
  words?: string[];
  grammar?: string;
  exercises?: Exercise[];
  /** для шагов хангыля: id урока */
  lesson?: string;
};

export type Letter = { ch: string; say: string; hint: string; tip: string };

export type HangulLesson = {
  id: string;
  title: string;
  intro: string[];
  letters: Letter[];
  syllables: [string, string][];
  words: { ko: string; tr: string; ru: string; en?: string; emoji?: string; card: boolean }[];
};

export type Unit = {
  id: string;
  n: number;
  part: number;
  title: string;
  short: string;
  sign: string;
  color: string;
  summary: string;
  grammarLine: string;
  words: Word[];
  grammar: Grammar[];
  dialogues: Dialogue[];
  steps: Step[];
  phrasebook: [string, string][];
};

export type RoadmapTopic = {
  n: number;
  part: number;
  priority: number;
  title: string;
  short: string;
  sign: string;
  color: string;
  summary: string;
  grammarLine: string;
};

/** Стебель вопроса с выбором ответа */
export type Stem =
  | { s: 'text' }
  | { s: 'ko'; ko: string; /** не озвучивать до ответа: звук выдал бы чтение */ mute?: boolean }
  | { s: 'listen'; ko: string }
  | { s: 'sign'; sign: string }
  | { s: 'chat'; who: string; said: string; saidRu: string }
  | { s: 'gap'; q: string; ru: string };

export type Item =
  | { k: 'intro'; label: string; title: string; lines: string[] }
  | { k: 'letter'; label: string; letter: Letter }
  | { k: 'word'; label: string; ko: string }
  | { k: 'grammar'; label: string; unit: string; id: string }
  | { k: 'dialogue'; label: string; unit: string; id: string }
  | {
      k: 'choice';
      label: string;
      prompt: string;
      stem: Stem;
      options: string[];
      answer: number;
      why?: string;
      /** слово, знание которого проверяет вопрос (для карточек) */
      word?: string;
      /** варианты ответа на корейском: их можно озвучить */
      koOptions?: boolean;
      retry?: boolean;
    }
  | { k: 'build'; label: string; ru: string; tiles: string[]; answer: string[]; why?: string; retry?: boolean }
  | { k: 'pairs'; label: string; pairs: [string, string][] };

export type Session = {
  stepId: string;
  items: Item[];
  idx: number;
  /** сколько упражнений было в шаге изначально, без повторов ошибок */
  base: number;
  correct: number;
  wrong: number;
  /** ошибки с первой попытки */
  firstWrong: number;
  /** слова, в которых были ошибки в этом шаге */
  missed: string[];
  startedAt: number;
};
