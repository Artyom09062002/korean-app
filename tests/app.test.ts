import { beforeEach, describe, expect, it } from 'vitest';
import { hashText as hashNode } from '../scripts/hash.mjs';
import { GRAMMAR_FORMS, GRAMMAR_SECTIONS, HANGUL_UNIT, RULES, ruleMatches, sectionOfRule, STEP_BY_ID, TOPIC_UNITS, UNITS, WORDS } from '../src/content';
import { db, dayKey, exportBackup, importBackup, isBackup, resetAll, startOfDay, streakOf } from '../src/db';
import { applyAnswer, buildItems, introducedWords, isExercise, isFinished, newSession, nextStepFor } from '../src/engine';
import { hashText } from '../src/hash';
import { direction, dueCards, hangulOnlyWords, humanDue, introduce, rate, Rating, restoreHangul, schedule, SEED_PER_DAY, skipHangul, touch } from '../src/srs';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 13, 14, 0, 0).getTime();

/** предсказуемый генератор случайных чисел для повторяемых тестов */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

beforeEach(async () => {
  await resetAll();
});

describe('контент', () => {
  it('содержит хангыль и темы по порядку номеров', () => {
    expect(UNITS[0].id).toBe('h');
    expect(TOPIC_UNITS.length).toBeGreaterThanOrEqual(4);
    expect(TOPIC_UNITS.map((u) => u.id)).toEqual(TOPIC_UNITS.map((_, i) => `t${i + 1}`));
    expect(TOPIC_UNITS.every((u) => u.steps.at(-1)?.kind === 'final')).toBe(true);
    expect(WORDS.size).toBeGreaterThan(200);
  });

  it('описание слова из темы важнее описания из хангыля, чтение сохраняется', () => {
    const w = WORDS.get('감사합니다')!;
    expect(w.unit).toBe('t1');
    expect(w.ex).toBeTruthy();
    expect(w.tr).toBeTruthy();
  });
});

describe('справочник грамматики', () => {
  it('каждое правило из тем стоит ровно в одном разделе', () => {
    const all = TOPIC_UNITS.flatMap((u) => u.grammar.map((g) => g.id));
    const placed = GRAMMAR_SECTIONS.flatMap((s) => s.rules.map((r) => r.g.id));
    expect(placed.length).toBe(all.length);
    expect(new Set(placed).size).toBe(placed.length);
    expect([...placed].sort()).toEqual([...all].sort());
    expect(RULES.size).toBe(all.length);
  });

  it('у правила есть шаг в теме, а строки таблицы форм ведут к правилам', () => {
    for (const r of RULES.values()) expect(STEP_BY_ID.get(r.stepId)?.grammar).toBe(r.g.id);
    for (const g of GRAMMAR_FORMS.groups) for (const row of g.rows) expect(sectionOfRule(row.g)).toBeTruthy();
    expect(sectionOfRule('t8g1')?.id).toBe('tense');
  });

  it('поиск находит правило по русскому слову и по корейскому окончанию', () => {
    const past = RULES.get('t8g1')!;
    expect(ruleMatches(past, 'прошедш')).toBe(true);
    expect(ruleMatches(past, '았어요')).toBe(true);
    expect(ruleMatches(past, 'иммиграц')).toBe(false);
    expect(ruleMatches(past, '')).toBe(true);
  });
});

describe('движок уроков', () => {
  it('собирает каждый шаг в корректные упражнения', () => {
    for (const unit of UNITS) {
      for (const step of unit.steps) {
        const items = buildItems(step, ['안녕하세요', '물'], seeded(7));
        expect(items.length, step.id).toBeGreaterThanOrEqual(4);
        expect(items.length, step.id).toBeLessThanOrEqual(34);
        for (const item of items) {
          if (item.k === 'choice') {
            expect(item.options.length, `${step.id}: ${item.prompt}`).toBeGreaterThanOrEqual(2);
            expect(new Set(item.options).size, `${step.id}: ${item.options.join('|')}`).toBe(item.options.length);
            expect(item.answer).toBeGreaterThanOrEqual(0);
            expect(item.answer).toBeLessThan(item.options.length);
          }
          if (item.k === 'build') {
            for (const t of item.answer) expect(item.tiles).toContain(t);
          }
          if (item.k === 'pairs') {
            expect(new Set(item.pairs.map((p) => p[1])).size).toBe(item.pairs.length);
          }
          if (item.k === 'word') expect(WORDS.has(item.ko), item.ko).toBe(true);
        }
      }
    }
  });

  it('шаг со словами показывает каждое новое слово и не длиннее четырёх минут', () => {
    const step = STEP_BY_ID.get('t3s2')!;
    const session = newSession(step, [], NOW, seeded(1));
    expect(introducedWords(session)).toEqual(step.words);
    expect(session.items.filter(isExercise).length).toBeLessThanOrEqual(16);
  });

  it('ошибка возвращает упражнение в конец шага один раз', () => {
    const step = STEP_BY_ID.get('t1s4')!;
    let s = newSession(step, [], NOW, seeded(3));
    const before = s.items.length;
    while (!isExercise(s.items[s.idx])) s = applyAnswer(s, true);
    s = applyAnswer(s, false);
    expect(s.items.length).toBe(before + 1);
    expect(s.firstWrong).toBe(1);
    while (s.idx < s.items.length - 1) s = applyAnswer(s, true);
    s = applyAnswer(s, false); // повтор тоже неверно: второй раз не возвращается
    expect(isFinished(s)).toBe(true);
    expect(s.items.length).toBe(before + 1);
    expect(s.firstWrong).toBe(1);
  });

  it('ведёт по порядку и уважает тему, открытую вне очереди', () => {
    expect(nextStepFor(new Set(), null)?.id).toBe('h1a.1');
    expect(nextStepFor(new Set(), 't3')?.id).toBe('t3s1');
    const allT3 = new Set(UNITS.find((u) => u.id === 't3')!.steps.map((s) => s.id));
    expect(nextStepFor(allT3, 't3')?.id).toBe('h1a.1');
    const everything = new Set(UNITS.flatMap((u) => u.steps.map((s) => s.id)));
    expect(nextStepFor(everything, null)).toBeNull();
  });
});

describe('повторения', () => {
  it('новое слово возвращается на следующий день', async () => {
    const added = await introduce(['봉투', '영수증'], new Set(['영수증']), NOW);
    expect(added).toBe(2);
    expect(await dueCards(NOW)).toHaveLength(0);
    const tomorrow = await dueCards(NOW + DAY);
    expect(tomorrow.map((c) => c.ko).sort()).toEqual(['봉투', '영수증'].sort());
    expect(await introduce(['봉투'], new Set(), NOW)).toBe(0); // второй раз не добавляется
  });

  it('интервалы растут при успехе и сбрасываются при ошибке', () => {
    let row = schedule(undefined, '물', 't2', Rating.Again, NOW);
    expect(row.due).toBe(startOfDay(NOW + DAY));
    let t = row.due;
    const gaps: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const next = schedule(row, '물', 't2', Rating.Good, t);
      gaps.push(Math.round((next.due - startOfDay(t)) / DAY));
      row = next;
      t = next.due;
    }
    expect(gaps[0]).toBeGreaterThanOrEqual(1);
    expect(gaps[3]).toBeGreaterThan(gaps[0]);
    const lapsed = schedule(row, '물', 't2', Rating.Again, t);
    expect(Math.round((lapsed.due - startOfDay(t)) / DAY)).toBeLessThanOrEqual(gaps[3]);
    expect(lapsed.lapses).toBe(1);
  });

  it('проверка слова в уроке двигает карточку только когда ей пора', async () => {
    await introduce(['물'], new Set(), NOW);
    const before = (await db.cards.get('물'))!;
    await touch('물', true, NOW); // ещё не пора: ничего не меняется
    expect((await db.cards.get('물'))!.fsrs).toBe(before.fsrs);
    await touch('물', true, NOW + DAY);
    const after = (await db.cards.get('물'))!;
    expect(after.reps).toBe(before.reps + 1);
    expect(after.due).toBeGreaterThan(before.due);
    await touch('물', false, NOW + DAY);
    expect((await db.cards.get('물'))!.lapses).toBe(1);
  });

  it('направление вопроса чередуется после первых повторений', async () => {
    const a = await rate('사과', Rating.Hard, 'intro', NOW);
    expect(direction(a)).toBe('kr');
    const b = await rate('사과', Rating.Good, 'review', NOW + 2 * DAY);
    expect(b.reps).toBe(2);
    expect(direction(b)).toBe('rk');
  });

  it('подписывает срок по-русски', () => {
    expect(humanDue(NOW, NOW)).toBe('сегодня');
    expect(humanDue(NOW + DAY, NOW)).toBe('завтра');
    expect(humanDue(NOW + 3 * DAY, NOW)).toBe('через 3 дн.');
    expect(humanDue(NOW + 14 * DAY, NOW)).toBe('через 2 нед.');
  });
});

describe('серия дней', () => {
  const days = (offsets: number[]) => Object.fromEntries(offsets.map((o) => [dayKey(NOW - o * DAY), 1]));
  it('считает дни подряд, включая сегодня', () => {
    expect(streakOf(days([0, 1, 2]), NOW)).toBe(3);
    expect(streakOf(days([1, 2]), NOW)).toBe(2); // сегодня ещё не занимались
    expect(streakOf({}, NOW)).toBe(0);
  });
  it('прощает один пропуск в неделю, но не два подряд', () => {
    expect(streakOf(days([0, 2, 3]), NOW)).toBe(3);
    expect(streakOf(days([0, 3, 4]), NOW)).toBe(1);
    expect(streakOf(days([0, 2, 4, 5]), NOW)).toBe(2);
  });
});

describe('резервная копия', () => {
  it('сохраняет и восстанавливает прогресс', async () => {
    await db.steps.put({ id: 't1s1', unit: 't1', doneAt: NOW, correct: 2, total: 2 });
    await introduce(['안녕하세요'], new Set(), NOW);
    const backup = JSON.parse(JSON.stringify(await exportBackup())) as unknown;
    expect(isBackup(backup)).toBe(true);
    await resetAll();
    expect(await db.steps.count()).toBe(0);
    if (isBackup(backup)) await importBackup(backup);
    expect(await db.steps.count()).toBe(1);
    expect((await dueCards(NOW + DAY)).map((c) => c.ko)).toEqual(['안녕하세요']);
    expect(isBackup({ app: 'other' })).toBe(false);
  });
});

describe('имена файлов озвучки', () => {
  it('хеш в приложении и в скриптах совпадает', () => {
    for (const text of ['안녕하세요', '물 한 병 주세요.', '저는 학생___ 아니에요.', '  이거   뭐예요? ']) {
      expect(hashText(text)).toBe(hashNode(text));
      expect(hashText(text)).toMatch(/^[0-9a-f]{14}$/);
    }
    expect(hashText('물')).not.toBe(hashText('불'));
  });
});

describe('пропуск блока хангыля', () => {
  beforeEach(async () => {
    await resetAll();
  });

  it('отмечает уроки пройденными и переводит очередь на первую тему', async () => {
    await db.steps.put({ id: HANGUL_UNIT.steps[0].id, unit: 'h', doneAt: NOW, correct: 5, total: 5 });
    await db.kv.put({ k: 'session', v: newSession(HANGUL_UNIT.steps[1], [], NOW, seeded(1)) });
    const res = await skipHangul(false, NOW);
    expect(res.steps).toBe(HANGUL_UNIT.steps.length - 1);
    expect(res.words).toBe(0);
    const done = new Set((await db.steps.toArray()).map((r) => r.id));
    expect(nextStepFor(done, null)?.id).toBe(TOPIC_UNITS[0].steps[0].id);
    expect(await db.kv.get('session')).toBeUndefined();
    expect(await db.cards.count()).toBe(0);
  });

  it('раздаёт слова блока в карточки порциями по дням', async () => {
    const words = hangulOnlyWords();
    expect(words.length).toBeGreaterThan(SEED_PER_DAY);
    await rate(words[0], Rating.Good, 'review', NOW);
    const res = await skipHangul(true, NOW);
    expect(res.words).toBe(words.length - 1);
    expect((await dueCards(NOW)).length).toBe(SEED_PER_DAY);
    expect((await dueCards(NOW + DAY)).length).toBe(SEED_PER_DAY * 2);
    const seeded = await db.cards.get(words[1]);
    expect(seeded?.reps).toBe(0);
    const next = await rate(words[1], Rating.Good, 'review', NOW);
    expect(next.reps).toBe(1);
    expect(next.due).toBeGreaterThan(NOW);
  });

  it('возвращает только пропущенные уроки', async () => {
    await db.steps.put({ id: HANGUL_UNIT.steps[0].id, unit: 'h', doneAt: NOW, correct: 5, total: 5 });
    await skipHangul(false, NOW);
    expect(await restoreHangul()).toBe(HANGUL_UNIT.steps.length - 1);
    const left = await db.steps.toArray();
    expect(left.map((r) => r.id)).toEqual([HANGUL_UNIT.steps[0].id]);
  });
});
