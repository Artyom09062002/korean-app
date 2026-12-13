// Реальные MP3, чистый профиль. Не нужен ключ, обращения к API считаются ошибкой.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.env.URL || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: 'ru-RU' });
    const p = await ctx.newPage();
    p.setDefaultTimeout(18000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    ctx.on('request', (r) => {
      if (r.url().startsWith('https://api.openai.com/')) errors.push('OpenAI called');
    });
    await p.addInitScript(() => {
      window.played = [];
      const Audio = window.Audio;
      window.Audio = class extends Audio {
        constructor(...args) {
          super(...args);
          this.addEventListener('playing', () => window.played.push([this.src, this.playbackRate, this.duration]));
        }
      };
    });
    const click = (name) =>
      p
        .getByRole('button', { name, exact: typeof name === 'string' })
        .first()
        .click();
    await p.goto(url + '#openai');
    await p.locator('#practice-key').waitFor();
    await p.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await click('Проверить звук');
    await p.waitForFunction(() => window.played.length === 1);
    assert.match(await p.evaluate(() => window.played[0][0]), /audio\/[a-f0-9]{14}\.mp3$/);
    const index = await p.evaluate(() => fetch('audio/index.json').then((r) => r.json()));
    assert(index.length > 100);
    await click(/Скачать озвучку/);
    await p.waitForFunction(() => document.querySelector('.offline-audio progress')?.value >= 12);
    await click('Остановить загрузку');
    await p.getByText(/Загрузка остановлена/).waitFor();
    const stored = () => p.evaluate(async () => (await (await caches.open('korean-course-v1')).keys()).length);
    const count = await stored();
    assert(count > 0 && count < index.length);
    console.log('Пауза после', count, 'записей');
    await click(/Скачать озвучку/);
    await p.getByText('Все записи доступны офлайн').waitFor({ timeout: 130000 });
    assert.equal(await stored(), index.length);
    await ctx.setOffline(true);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.getByText('Все записи доступны офлайн').waitFor();
    await click('Проверить звук');
    await p.waitForFunction(() => window.played.length === 1);
    assert.equal(await p.evaluate(() => window.played[0][1]), 1);
    await click('Медленнее');
    await p.locator('.seg button.on', { hasText: 'Медленнее' }).waitFor();
    await click('Проверить звук');
    await p.waitForFunction(() => window.played.length > 1);
    const [src, rate, duration] = await p.evaluate(() => window.played[1]);
    assert.match(src, /audio\/[a-f0-9]{14}\.mp3$/);
    assert.equal(rate, 0.75);
    assert(duration > 0.25);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/offline-audio.png' });
    const sample = [index[0], index[Math.floor(index.length / 2)], index.at(-1), index.find((x) => x.endsWith('-partner'))].filter(
      Boolean
    );
    const checks = await p.evaluate(
      async (names) =>
        Promise.all(
          names.map(async (id) => {
            const [full, part] = await Promise.all([
              fetch('audio/' + id + '.mp3'),
              fetch('audio/' + id + '.mp3', { headers: { Range: 'bytes=0-15' } }),
            ]);
            const data = await full.arrayBuffer();
            const c = new AudioContext();
            try {
              const decoded = await c.decodeAudioData(data);
              return [full.status, part.status, (await part.arrayBuffer()).byteLength, decoded.duration > 0.2];
            } finally {
              await c.close();
            }
          })
        ),
      sample
    );
    for (const x of checks) assert.deepEqual(x, [200, 206, 16, true]);
    await click('Сегодня');
    await p.locator('.hero .btn').click();
    await p.locator('.learn-foot .btn').click();
    await p.waitForFunction(() => window.played.length >= 3);
    assert.deepEqual(errors, []);
    console.log(
      'Онлайн и офлайн воспроизводятся MP3. В кэше',
      index.length,
      'записей, скорость 0,75 и Range работают, запросов к OpenAI нет.'
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
