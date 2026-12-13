import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import clips from '../public/audio/index.json';
import images from '../public/img/index.json';
import { AI_KEY, db, exportBackup, importBackup, kvGet, resetAll } from '../src/db';
import { applyKey, forgetTemporaryKey, keyForRequest } from '../src/key';
import { hashText } from '../src/hash';
import {
  RECALL,
  afterDays,
  focusPhrases,
  forgetLine,
  fromLesson,
  linesOf,
  rateLine,
  remember,
  selectSet,
  targetId,
  validTarget,
  type Target,
} from '../src/recall';
import { CHECKS, SCENES, ROUNDS, SKILLS, recordSkill, skillFor, waitForLine } from '../src/rehearsal';
import { STORIES, ALBUM, saveCard, albumOf, turnOf, cardId } from '../src/stories';
import { playRound, type Position } from '../src/rolePlayer';
import type { Item } from '../src/types';

const now = new Date(2026, 11, 31, 23, 58).getTime();
const tomorrow = afterDays(now, 1);
const sample: Target = { ko: '커피 한 잔 주세요.', ru: 'Один кофе, пожалуйста.', origin: 'lesson', unit: 't4' };
const saved = async () => linesOf(await kvGet(RECALL, []));
beforeEach(async () => {
  forgetTemporaryKey();
  await resetAll();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Своя фраза', () => {
  it('сохраняет заполненную фразу один раз и не дублирует ошибки при повторе', async () => {
    const gap: Item = {
      k: 'choice',
      label: '',
      prompt: 'Вставьте',
      stem: { s: 'gap', q: '커피 한 ___ 주세요.', ru: sample.ru },
      answer: 1,
      options: ['개', '잔'],
    };
    expect(fromLesson(gap, 't4')).toEqual(sample);
    expect(fromLesson({ ...gap, retry: true }, 't4')).toBeUndefined();
    expect(fromLesson(gap, 'h')).toBeUndefined();
    expect(fromLesson({ k: 'build', label: '', ru: sample.ru, tiles: [], answer: sample.ko.split(' ') }, 't4')).toEqual(sample);
    await db.transaction('rw', [db.kv, db.cards], async () => remember(sample, now));
    await remember({ ...sample, ko: '커피 한잔 주세요!' }, now);
    expect(await saved()).toHaveLength(1);
    expect(selectSet(await saved(), now)).toEqual([]);
    expect(tomorrow).toBe(new Date(2027, 0, 1).getTime());
    expect(selectSet(await saved(), tomorrow)[0].ko).toBe(sample.ko);
  });
  it('сохраняет только выбранную пару без истории и аудио, проверяет текст', async () => {
    const chosen = { ...sample, origin: 'chat' as const, history: 'private-history', audio: 'private-voice' };
    await remember(chosen, now);
    const backup = await exportBackup();
    expect(JSON.stringify(backup)).not.toContain('private-');
    expect(validTarget('커피 ___ 주세요.', sample.ru)).toBe(false);
    expect(validTarget('한국', {})).toBe(false);
    expect(linesOf([{}, null, { ...chosen, level: -1 }])).toEqual([]);
    await resetAll();
    await importBackup(backup);
    expect((await saved())[0].origin).toBe('chat');
    await forgetLine(targetId(sample.ko));
    expect(await saved()).toEqual([]);
  });
  it('чередует урок и диалог, передаёт в новую тему только готовые фразы урока этой темы', async () => {
    for (const ko of [sample.ko, '차 주세요.', '라떼 주세요.', '물 주세요.']) await remember({ ...sample, ko }, now);
    await remember({ ...sample, origin: 'chat', ko: '감사합니다.' }, now);
    await remember({ ...sample, unit: 't2', ko: '안녕하세요.' }, now);
    const batch = selectSet(await saved(), tomorrow);
    expect(batch.map((x) => x.origin)).toEqual(['lesson', 'lesson', 'chat']);
    expect(await focusPhrases('t4')).toEqual([sample.ko, '차 주세요.', '라떼 주세요.']);
  });
  it('успех увеличивает интервал, повторное нажатие ничего не меняет, после заминки возвращается завтра', async () => {
    await remember(sample, now);
    let day = tomorrow;
    for (const wait of [3, 7, 14, 30, 30]) {
      await rateLine(targetId(sample.ko), true, day);
      await rateLine(targetId(sample.ko), false, day);
      day = afterDays(day, wait);
      expect((await saved())[0].due).toBe(day);
    }
    expect(await focusPhrases('t4')).toEqual([]);
    await rateLine(targetId(sample.ko), false, day);
    expect((await saved())[0].due).toBe(afterDays(day, 1));
  });
});

describe('Открытки и разговор', () => {
  const index = new Set(clips);
  function media(ko: string) {
    const id = hashText(ko);
    expect(index.has(id), ko).toBe(true);
    expect(existsSync('public/audio/' + id + '.mp3')).toBe(true);
  }
  it('44 сцены и 4 варианта используют настоящие готовые записи и рисунки', () => {
    expect(SCENES).toHaveLength(44);
    expect(CHECKS).toHaveLength(4);
    expect(new Set(ROUNDS.map((x) => x.scene.id)).size).toBe(48);
    for (const { scene, image } of ROUNDS) {
      expect(images).toContain('scene-' + image);
      expect(scene.lines.some((l) => l.who === 'me')).toBe(true);
      expect(scene.lines.some((l) => l.who !== 'me')).toBe(true);
      for (const l of scene.lines) media(l.ko);
    }
  });
  it('во всех шести историях есть четыре разных финала, каждая ветка озвучена', () => {
    const endings = new Set<string>();
    for (const story of STORIES) {
      expect(SCENES.some((x) => x.scene.id === story.scene)).toBe(true);
      for (const first of [undefined, 0, 1]) {
        const turn = turnOf(story, first);
        for (const [ko, ru] of [turn.ask, ...turn.replies]) {
          media(ko);
          expect(ru.length).toBeGreaterThan(0);
        }
      }
      for (const [title] of story.endings) endings.add(title);
    }
    expect(endings.size).toBe(24);
  });
  it('собирает открытки без дубликатов и сохраняет собственную оценку отдельно от уроков', async () => {
    const s = STORIES[0];
    await Promise.all([saveCard(s, 0), saveCard(s, 0), saveCard(s, 3)]);
    await recordSkill(s.scene, 'assisted');
    await recordSkill(s.scene, 'alone');
    const backup = await exportBackup();
    expect(backup.steps).toEqual([]);
    expect(backup.cards).toEqual([]);
    await resetAll();
    await importBackup(backup);
    expect(albumOf(await kvGet(ALBUM, []))).toEqual([cardId(s, 0), cardId(s, 3)]);
    expect(skillFor(await kvGet(SKILLS, {}), s.scene)).toEqual('alone');
  });
  it('медленный темп даёт больше времени для ответа', () => {
    expect(waitForLine(sample.ko, 0.5)).toBeGreaterThan(waitForLine(sample.ko, 1));
    expect(waitForLine(sample.ko.repeat(100), 1)).toBe(15000);
  });
  it('остановка прерывает таймер даже перед самым первым образцом', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    const pos: Position[] = [];
    const stop = playRound(
      CHECKS[3],
      'memory',
      1,
      0,
      (p) => pos.push(p),
      () => {
        throw Error('end');
      },
      () => {
        throw Error('fail');
      }
    );
    stop();
    stop();
    await vi.runAllTimersAsync();
    expect(pos.map((p) => p.stage)).toEqual(['your-turn']);
  });
});

it('временный ключ живёт в памяти. Копия не меняет ключ назначения', async () => {
  await applyKey('test-local-only', true);
  const backup = await exportBackup();
  await applyKey('test-tab-only');
  expect(await kvGet(AI_KEY, null)).toBeNull();
  expect(await keyForRequest()).toBe('test-tab-only');
  expect(JSON.stringify([backup, await exportBackup()])).not.toContain('test-');
  await importBackup(backup);
  expect(await keyForRequest()).toBe('test-tab-only');
  forgetTemporaryKey();
  expect(await keyForRequest()).toBe('');
});
