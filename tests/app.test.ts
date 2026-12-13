import { beforeEach, describe, expect, it } from 'vitest';
import { hashText as hashNode } from '../scripts/hash.mjs';
import { GRAMMAR_FORMS, GRAMMAR_SECTIONS, HANGUL_UNIT, RULES, ruleMatches, sectionOfRule, STEP_BY_ID, TOPIC_UNITS, UNITS, WORDS } from '../src/content';
import { db, dayKey, exportBackup, importBackup, isBackup, resetAll, startOfDay, streakOf } from '../src/db';
import { applyAnswer, buildItems, introducedWords, isExercise, isFinished, newSession, nextStepFor } from '../src/engine';
import { ACHIEVEMENTS, applyCombo, awardAnswer, awardGame, awardReview, awardReviewDone, awardStep, backfill, EMPTY_GAME, ensureGame, isComeback, levelOf, quizXp, starsOf, stepXp, TOPIC_BONUS, xpToReach, type GameState } from '../src/game';
import { makePairs, makeQuiz, seconds } from '../src/games';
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

const kvSetDays = (days: Record<string, number>) => db.kv.put({ k: 'days', v: days });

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

  it('у каждого правила есть прямой русский перевод самой конструкции', () => {
    for (const r of RULES.values()) {
      expect(r.g.means.length, r.g.id).toBeGreaterThan(0);
      for (const [ko, ru] of r.g.means) {
        expect(ko, r.g.id).toMatch(/[가-힣ㄱ-ㅎ]/);
        expect(ru, r.g.id).toMatch(/[а-яё]/i);
      }
    }
    expect(RULES.get('t1g1')!.g.means[0][1]).toContain('являюсь');
    expect(RULES.get('t1g3')!.g.means[0][1]).toContain('не являюсь');
    expect(ruleMatches(RULES.get('t1g3')!, 'не являюсь')).toBe(true);
    expect(ruleMatches(RULES.get('t4g1')!, 'хочу')).toBe(true);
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

describe('игра: очки, уровни, звёзды', () => {
  it('уровни дорожают на 20 очков, звание растёт вместе с уровнем', () => {
    expect([1, 2, 3, 4, 10].map(xpToReach)).toEqual([0, 40, 100, 180, 1080]);
    expect(levelOf(0)).toMatchObject({ level: 1, into: 0, need: 40 });
    expect(levelOf(39).level).toBe(1);
    expect(levelOf(40)).toMatchObject({ level: 2, into: 0, need: 60 });
    expect(levelOf(1080).level).toBe(10);
    expect(levelOf(0).rank.ru).toBe('Турист');
    expect(levelOf(xpToReach(6)).rank.ko).toBe('이웃');
    expect(levelOf(xpToReach(45)).rank.ru).toBe('Местный');
  });

  it('звёзды и очки за шаг', () => {
    expect(starsOf(8, 8)).toBe(3);
    expect(starsOf(0, 0)).toBe(3);
    expect(starsOf(8, 10)).toBe(2);
    expect(starsOf(7, 10)).toBe(1);
    expect(stepXp(8, 8, false)).toBe(23);
    expect(stepXp(6, 8, false)).toBe(16);
    expect(stepXp(0, 0, false)).toBe(10);
    expect(stepXp(8, 8, true)).toBe(3);
    expect([0, 1, 2, 15, 60].map(quizXp)).toEqual([0, 1, 1, 8, 15]);
  });

  it('серия верных ответов: бонус за каждые пять подряд, ошибка обнуляет', () => {
    let g: GameState = EMPTY_GAME;
    const bonuses: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      const r = applyCombo(g, true, NOW);
      g = r.game;
      bonuses.push(r.bonus);
    }
    expect(bonuses).toEqual([0, 0, 0, 0, 2, 0, 0, 0, 0, 2]);
    expect(g).toMatchObject({ combo: 10, bestCombo: 10, xp: 4 });
    g = applyCombo(g, false, NOW).game;
    expect(g).toMatchObject({ combo: 0, bestCombo: 10, xp: 4 });
    expect(EMPTY_GAME.combo).toBe(0);
  });

  it('возвращение после перерыва считается только с недели', () => {
    const days = { [dayKey(NOW - 9 * DAY)]: 1 };
    expect(isComeback(days, NOW)).toBe(true);
    expect(isComeback({ [dayKey(NOW - 3 * DAY)]: 1 }, NOW)).toBe(false);
    expect(isComeback({ ...days, [dayKey(NOW)]: 1 }, NOW)).toBe(false);
    expect(isComeback({}, NOW)).toBe(false);
  });

  it('список достижений без повторов id, у каждого есть цель', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(30);
  });

  it('старый прогресс превращается в очки, достижения за него открываются молча', async () => {
    const steps = TOPIC_UNITS[0].steps.slice(0, 3).map((s, i) => ({ id: s.id, unit: 't1', doneAt: NOW - i * DAY, correct: 4, total: 4 }));
    expect(backfill(steps, 7)).toMatchObject({ xp: 57, counts: { reviews: 7 } });
    expect(backfill([{ ...steps[0], skipped: true }], 0).xp).toBe(0);
    await db.steps.bulkPut(steps);
    const game = await ensureGame(NOW);
    expect(game.xp).toBe(57);
    expect(Object.keys(game.unlocked).sort()).toEqual(['perfect-1', 'step-1']);
    expect(game.byDay[dayKey(NOW)]).toBe(19);
    // повторный вызов ничего не пересчитывает
    await db.steps.clear();
    expect((await ensureGame(NOW)).xp).toBe(57);
  });

  it('пройденный шаг даёт очки и достижения, каждое достижение один раз', async () => {
    const [s1, s2] = TOPIC_UNITS[0].steps;
    await ensureGame(NOW);
    await db.steps.put({ id: s1.id, unit: 't1', doneAt: NOW, correct: 5, total: 5 });
    const a = await awardStep({ firstTry: 5, exercises: 5, replay: false, topicBonus: false }, NOW);
    expect(a).toMatchObject({ gained: 20, xp: 20, levelUp: false, combo: 0 });
    expect(a.unlocked.map((x) => x.id).sort()).toEqual(['perfect-1', 'step-1']);
    await db.steps.put({ id: s2.id, unit: 't1', doneAt: NOW, correct: 3, total: 5 });
    const b = await awardStep({ firstTry: 3, exercises: 5, replay: false, topicBonus: true }, NOW);
    expect(b.gained).toBe(13 + TOPIC_BONUS);
    expect(b).toMatchObject({ xp: 53, levelUp: true });
    expect(b.level.level).toBe(2);
    expect(b.unlocked).toEqual([]);
    const replay = await awardStep({ firstTry: 5, exercises: 5, replay: true, topicBonus: false }, NOW);
    expect(replay.gained).toBe(3);
  });

  it('ночной шаг и возвращение после перерыва отмечаются', async () => {
    await kvSetDays({ [dayKey(NOW - 10 * DAY)]: 1 });
    const night = new Date(2026, 11, 13, 23, 30).getTime();
    const a = await awardStep({ firstTry: 1, exercises: 2, replay: false, topicBonus: false }, night);
    expect(a.unlocked.map((x) => x.id).sort()).toEqual(['comeback', 'night']);
  });

  it('серия ответов хранится между шагами, повторения дают очки и бонус за пустую очередь', async () => {
    for (let i = 0; i < 4; i += 1) expect((await awardAnswer(true, NOW)).gained).toBe(0);
    expect(await awardAnswer(true, NOW)).toMatchObject({ gained: 2, combo: 5 });
    expect((await awardAnswer(false, NOW)).combo).toBe(0);
    await awardReview(NOW);
    await awardReview(NOW);
    expect((await awardReviewDone(false, NOW)).gained).toBe(0);
    const done = await awardReviewDone(true, NOW);
    expect(done.gained).toBe(5);
    expect(done.unlocked.map((x) => x.id)).toEqual(['cleared']);
    const game = await ensureGame(NOW);
    expect(game).toMatchObject({ xp: 9, bestCombo: 5, counts: { reviews: 2, cleared: 1 } });
  });

  it('рекорды игр: в спринте больше значит лучше, в парах меньше', async () => {
    expect(await awardGame({ kind: 'sprint', score: 12 }, NOW)).toMatchObject({ gained: 6, record: true });
    expect(await awardGame({ kind: 'sprint', score: 9 }, NOW)).toMatchObject({ gained: 5, record: false });
    const sprint = await awardGame({ kind: 'sprint', score: 16 }, NOW);
    expect(sprint.record).toBe(true);
    expect(sprint.unlocked.map((x) => x.id)).toEqual(['sprint-15']);
    expect(await awardGame({ kind: 'pairs', ms: 31_000 }, NOW)).toMatchObject({ gained: 5, record: true });
    expect((await awardGame({ kind: 'pairs', ms: 40_000 }, NOW)).record).toBe(false);
    const fast = await awardGame({ kind: 'pairs', ms: 18_500 }, NOW);
    expect(fast.record).toBe(true);
    expect(fast.unlocked.map((x) => x.id)).toEqual(['pairs-fast']);
    expect((await awardGame({ kind: 'listen', score: 0 }, NOW)).gained).toBe(0);
    const game = await ensureGame(NOW);
    expect(game.records).toEqual({ sprint: 16, pairs: 18_500, listen: 0 });
    expect(game.counts).toMatchObject({ sprints: 3, pairs: 3, listens: 1 });
  });

  it('игровые данные попадают в резервную копию', async () => {
    await awardGame({ kind: 'sprint', score: 4 }, NOW);
    const copy = await exportBackup();
    await resetAll();
    expect((await ensureGame(NOW)).xp).toBe(0);
    await importBackup(copy);
    expect((await ensureGame(NOW)).records.sprint).toBe(4);
  });
});

describe('мини-игры: вопросы', () => {
  const pool = [...WORDS.values()].slice(0, 40);

  it('в вопросе четыре разных варианта и верный ответ на своём месте', () => {
    const rnd = seeded(7);
    for (let i = 0; i < 50; i += 1) {
      const q = makeQuiz(pool, i % 2 ? 'ru' : 'ko', rnd);
      expect(q.options.length).toBe(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.options[q.answer]).toBe(i % 2 ? q.ru : q.ko);
    }
  });

  it('следующий вопрос не повторяет предыдущее слово, пары без одинаковых переводов', () => {
    const rnd = seeded(3);
    let prev = makeQuiz(pool, 'ru', rnd);
    for (let i = 0; i < 30; i += 1) {
      const q = makeQuiz(pool, 'ru', rnd, prev.ko);
      expect(q.ko).not.toBe(prev.ko);
      prev = q;
    }
    const pairs = makePairs(pool, 6, rnd);
    expect(pairs.length).toBe(6);
    expect(new Set(pairs.map((p) => p[0])).size).toBe(6);
    expect(new Set(pairs.map((p) => p[1])).size).toBe(6);
    expect(seconds(23_456)).toBe('23,5 с');
  });
});
