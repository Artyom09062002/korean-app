import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkKey, explainMistake, compareSpeech, converse, messageOf, studied, syllables, transcribe, type Turn } from '../src/ai';
import { HANGUL_UNIT, TOPIC_UNITS, UNITS, WORDS } from '../src/content';
import { AI_KEY, db, exportBackup, importBackup, kvGet, kvSet, resetAll, type StepRow } from '../src/db';
import { buildItems, distinctMeaning, estimateMinutes } from '../src/engine';

const unit = TOPIC_UNITS[0];
const done = (id: string, unit = 't1', skipped = false): StepRow => ({ id, unit, skipped, correct: 2, total: 2, doneAt: 1 });
const signal = () => new AbortController().signal;
const fake = 'test-only-' + Date.now();
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await resetAll();
});

describe('личные данные', () => {
  it('копия переносит прогресс, ключ остаётся только на исходном устройстве', async () => {
    await db.steps.put(done('t1s2'));
    await kvSet(AI_KEY, fake);
    await kvSet('settings', { autoplay: false });
    const backup = await exportBackup();
    expect(JSON.stringify(backup)).not.toContain(fake);
    expect(backup.kv.map((r) => r.k)).toEqual(['settings']);
    await resetAll();
    expect(await kvGet(AI_KEY, null)).toBeNull();
    await importBackup(backup);
    expect(await db.steps.count()).toBe(1);
    expect(await kvGet(AI_KEY, null)).toBeNull();
    await kvSet(AI_KEY, fake);
    backup.kv.push({ k: AI_KEY, v: 'foreign-test-value' });
    await importBackup(backup);
    expect(await kvGet(AI_KEY, null)).toBe(fake);
  });
  it('не очищает данные, если копия с ошибкой', async () => {
    await db.steps.put(done('t1s2'));
    const backup = await exportBackup();
    backup.steps.length = 0;
    backup.kv.push({ k: 'session', v: { items: [], idx: 4 } });
    await expect(importBackup(backup)).rejects.toThrow();
    expect(await db.steps.count()).toBe(1);
  });
});

describe('подключение OpenAI и разбор ошибок', () => {
  it('при применении проверяет только список моделей без генерации и передачи прогресса', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ data: [{ id: 'gpt-transcribe' }, { id: 'gpt-5.4-mini' }] }));
    vi.stubGlobal('fetch', fetch);
    await expect(checkKey(' ' + fake + ' ', signal())).resolves.toBe('');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, opts] = fetch.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/models');
    expect(opts).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    expect(opts.body).toBeUndefined();
    expect(opts.headers.Authorization).toBe('Bearer ' + fake);
  });
  it('проверяет сеть и формат до отправки, не принимает сбой или пустой ответ за успех', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(checkKey('test word', signal())).rejects.toThrow('целиком');
    const stop = new AbortController();
    stop.abort();
    await expect(checkKey(fake, stop.signal)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    fetch
      .mockResolvedValueOnce(new Response(fake, { status: 401 }))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'gpt-5.4-mini' }] }));
    await expect(checkKey(fake, signal())).rejects.toThrow('не принял');
    await expect(checkKey(fake, signal())).rejects.toThrow('проверить');
    await expect(checkKey(fake, signal())).rejects.toThrow('нет доступных');
    await expect(checkKey(fake, signal())).resolves.toMatch('gpt-transcribe');
  });
  it('объясняет конкретный ответ, без истории, ключа в тексте и сохранения диалога', async () => {
    const text = 'Здесь нужен глагол движения. Например, 학교에 가요 — я иду в школу.';
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }))
      .mockResolvedValueOnce(Response.json({ output: [] }));
    vi.stubGlobal('fetch', fetch);
    const q = { task: 'Выберите слово', context: '학교에 ...', chosen: '먹어요', answer: '가요' };
    await expect(explainMistake(fake, q, signal())).resolves.toBe(text);
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.store).toBe(false);
    expect(JSON.parse(body.input)).toEqual(q);
    expect(JSON.stringify(body)).not.toContain(fake);
    await expect(explainMistake(fake, q, signal())).rejects.toThrow('объяснение');
  });
});

describe('корейская речь', () => {
  it('сравнивает слоги, игнорирует пробелы, знаки препинания и разную нормализацию', () => {
    expect(compareSpeech('안녕하세요!', '안녕 하세요?'.normalize('NFD')).every((x) => x.same)).toBe(true);
    expect(syllables('119입니다. 2호선 10번 201호 L 사이즈')).toEqual(syllables('일일구입니다 이호선 십 번 이백일 호 엘 사이즈'));
  });
  it('различает замену, пропуск и лишний слог', () => {
    const diff = (a: string, b: string) =>
      compareSpeech(a, b)
        .filter((x) => !x.same)
        .map((x) => [x.expected, x.heard]);
    expect(diff('안녕하세요', '안녕하세오')).toEqual([['요', '오']]);
    expect(diff('감사합니다', '감합니다')).toEqual([['사', '']]);
    expect(diff('고마워', '고마워요')).toEqual([['', '요']]);
  });
  it.each(['mp4', 'webm', 'ogg', 'wav'])('посылает только запись и язык, формат %s', async (ext) => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ text: '  안녕하세요. ' }));
    vi.stubGlobal('fetch', fetch);
    await expect(transcribe(new Blob(['test'], { type: 'audio/' + ext }), fake, signal())).resolves.toBe('안녕하세요.');
    const [url, opts] = fetch.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect(opts.body.get('file').name).toBe('voice.' + ext);
    expect(opts.body.get('languages[]')).toBe('ko');
    expect(opts.body.has('prompt')).toBe(false);
    expect(opts.headers.Authorization).toBe('Bearer ' + fake);
    expect(opts.redirect).toBe('error');
  });
  it('при отсутствии сети, ключа или записи запроса нет', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    await expect(transcribe(new Blob([]), fake, signal())).rejects.toThrow('Запишите');
    await expect(transcribe(new Blob(['test']), '', signal())).rejects.toThrow('ключ');
    vi.stubGlobal('navigator', { onLine: false });
    await expect(transcribe(new Blob(['test']), fake, signal())).rejects.toThrow('интернета');
    expect(f).not.toHaveBeenCalled();
  });
  it.each([
    [401, 'не принял ключ'],
    [429, 'лимит'],
    [403, 'нет доступа'],
  ] as const)('показывает ошибку %d без текста ответа и секретов', async (status, msg) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(fake, { status })));
    const message = await transcribe(new Blob(['test']), fake, signal()).catch(messageOf);
    expect(message).toContain(msg);
    expect(message).not.toContain(fake);
    expect(messageOf(new Error(fake))).not.toContain(fake);
  });
});

describe('контекст диалога', () => {
  it('учитывает реальные пройденные шаги, в том числе вне порядка, и пропуск алфавита', () => {
    const h = HANGUL_UNIT.steps.find((s) => s.words?.length)!;
    const later = TOPIC_UNITS[8].steps.find((s) => s.words?.length)!;
    const r = studied([done('t1s2'), done('t1s4'), done(h.id, 'h', true), done(later.id, later.unit)], unit);
    expect(r.focus).toEqual(unit.steps[1].words);
    expect(r.words).toEqual(later.words);
    expect(r.rules).toHaveLength(1);
    expect(r.focus).not.toContain(unit.steps[2].words![0]);
  });
  it('передаёт последние 12 реплик, исключает ключ из текста, разбирает подсказку', async () => {
    const tutor = { ko: '안녕하세요?', ru: 'Здравствуйте!', hint: 'Ответьте на приветствие.', correction: '' };
    const f = vi
      .fn()
      .mockResolvedValue(
        Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(tutor) }] }] })
      );
    vi.stubGlobal('fetch', f);
    const lines: Turn[] = Array.from({ length: 15 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: String(i) }));
    expect(await converse(fake, unit, unit.dialogues[0], [done('t1s2')], lines, signal())).toEqual(tutor);
    const [url, opts] = f.mock.calls[0];
    const body = JSON.parse(opts.body);
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(opts.body).not.toContain(fake);
    expect(body.store).toBe(false);
    expect(body.input).toHaveLength(12);
    expect(body.input[0].content).toBe('3');
    expect(body.instructions).toContain(unit.dialogues[0].place);
    expect(body.text.format.strict).toBe(true);
  });
  it('не принимает отказ или неполную структуру за ответ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ output: [{ type: 'message', content: [{ type: 'refusal' }] }] }))
    );
    await expect(converse(fake, unit, unit.dialogues[0], [], [], signal())).rejects.toThrow('разобрать');
  });
});

describe('нагрузка и выбор ответов', () => {
  it('шаг с повторением укладывается в расчётные 2–4 минуты', () => {
    for (const u of UNITS)
      for (const step of u.steps) {
        const items = buildItems(step, ['고기', '사과', '두통', '의자'], () => 0.2);
        const minutes = estimateMinutes(items.length);
        expect(minutes, step.id).toBeGreaterThanOrEqual(2);
        expect(minutes, step.id).toBeLessThanOrEqual(4);
        expect(items.filter((i) => i.k === 'word').length, step.id).toBeLessThanOrEqual(6);
      }
  });
  it('вопросы об изучаемых словах не требуют вариантов из будущих шагов', () => {
    for (const u of TOPIC_UNITS) {
      const seen = new Set<string>();
      for (const step of u.steps)
        for (const item of buildItems(step, [], () => 0.75)) {
          if (item.k === 'word') seen.add(item.ko);
          if (item.k === 'choice' && item.word) {
            const allowed = new Set([...seen].map((k) => (item.koOptions ? k : WORDS.get(k)?.ru)));
            expect(
              item.options.every((o) => allowed.has(o)),
              step.id + ' ' + item.word + ' ' + item.options
            ).toBe(true);
          }
        }
    }
  });
  it('исключает близкие значения и однозвучные гласные из вариантов на слух', () => {
    expect(distinctMeaning('제', '내')).toBe(false);
    expect(distinctMeaning('둘', '이')).toBe(false);
    for (const rnd of [0.07, 0.3, 0.67, 0.98])
      for (const step of HANGUL_UNIT.steps) {
        const items = buildItems(step, [], () => rnd);
        for (const i of items)
          if (i.k === 'choice' && i.stem.s === 'listen' && step.kind === 'letters') {
            expect(i.options.length).toBeGreaterThan(1);
            for (const group of ['ㅐㅔ', 'ㅒㅖ', 'ㅚㅙㅞ'])
              if (group.includes(i.options[i.answer])) expect(i.options.filter((o) => group.includes(o))).toHaveLength(1);
          }
      }
  });
});
