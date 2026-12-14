// Запускается на production-сборке. Реплики и рисунки настоящие. Внешних запросов и микрофона быть не должно.
const { chromium } = require('playwright');
const { readKv, playStep } = require('./lib.cjs');
const assert = require('node:assert/strict');
const url = process.env.URL || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
      locale: 'ru-RU',
      timezoneId: 'Asia/Seoul',
    });
    const p = await ctx.newPage(),
      issues = [];
    const click = (name) =>
      p
        .getByRole('button', { name, exact: typeof name === 'string' })
        .first()
        .click();
    const shot = async (name) => {
      await p.waitForTimeout(260);
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' });
    };
    p.on('pageerror', (err) => issues.push(err.message));
    ctx.on('request', (req) => {
      if (req.url().startsWith('https://api.openai.com/')) issues.push('API');
    });
    p.setDefaultTimeout(10000);
    await p.clock.setFixedTime(new Date('2026-12-30T12:00:00+09:00'));
    await p.addInitScript(() => {
      window.mics = 0;
      window.spoken = 0;
      window.mp3 = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.mics++;
        throw Error('unexpected mic');
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer.duration > 0.1) window.spoken++;
        if (window.speed) this.playbackRate.value = 10;
        return start.apply(this, args);
      };
      const Audio = window.Audio;
      window.Audio = class extends Audio {
        constructor(...args) {
          super(...args);
          this.addEventListener('playing', () => window.mp3++);
        }
      };
      const delay = window.setTimeout;
      window.setTimeout = (fn, ms, ...args) =>
        delay(fn, window.speed && ((ms >= 3200 && ms <= 15000) || ms === 350 || ms === 650) ? 25 : ms, ...args);
    });
    await p.goto(url + '#openai');
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await click(/Скачать озвучку/);
    await p.getByText('Все записи доступны офлайн').waitFor({ timeout: 120000 });
    await click('Сегодня');
    await ctx.setOffline(true);
    await p.reload();
    await click(/^На пикник/);
    const { hashText } = await import('../../scripts/hash.mjs');
    for (let i = 0; i < 5; i++) {
      if (i === 2) await p.setViewportSize({ width: 320, height: 568 });
      const word = await p.locator('.picnic-question .ko').textContent();
      await p.waitForFunction(() => Array.from(document.querySelectorAll('.picnic-grid img')).filter((im) => im.naturalWidth).length === 4);
      const right = p.locator('.picnic-grid button').filter({ has: p.locator('img[src*="' + hashText(word) + '"]') });
      const name = await right.getAttribute('aria-label');
      if (!i) {
        await p.waitForFunction(() => window.mp3 > 0);
        await shot('picnic');
        await p
          .locator('.picnic-grid button:not([aria-label="' + name + '"])')
          .first()
          .click();
        await p.getByText(/Попробуйте ещё/).waitFor();
        assert.equal(await p.locator('.picnic-question b').textContent(), name);
      }
      if (i === 2) await shot('picnic-320');
      await right.click();
      await p.waitForFunction((n) => document.querySelectorAll('.picnic-bag img').length === n, i + 1);
      await p.waitForFunction(() => !document.querySelector('.picnic-grid .found'));
    }
    await p.locator('.picnic-recap').waitFor();
    assert.equal(await p.locator('.picnic-recap img').count(), 5);
    await click('Собрать ещё раз');
    assert.equal(await p.locator('.picnic-bag img').count(), 0);
    await click('Закрыть пикник');
    await p.setViewportSize({ width: 375, height: 812 });
    await p.evaluate(() => (window.mp3 = 0));
    console.log('Пикник с пустыми карточками. Ошибка даёт подсказку. Собраны 5 разных вещей и начата новая игра.');
    await p.locator('.story-tile').click();
    await p.waitForFunction(() => window.mp3 > 0);
    await click('Скрыть перевод');
    assert.equal(await p.locator('.story-option span+span').count(), 0);
    await click('Показать перевод');
    await p.waitForTimeout(330);
    await shot('first-story');
    const endings = new Set();
    for (let story = 0; story < 6; story++) {
      await p.setViewportSize(story % 2 ? { width: 320, height: 568 } : { width: 375, height: 812 });
      for (let i = 0; i < 4; i++) {
        await p.locator('.story-scene img').evaluate((el) => el.decode());
        const transcript = [];
        assert.equal(await p.locator('.past-line').count(), 0);
        for (const answer of [Math.floor(i / 2), i % 2]) {
          const opt = p.locator('.story-option>.grow').nth(answer);
          transcript.push(await p.locator('.story-ask .ko').textContent(), await opt.locator('.ko').textContent());
          const box = await opt.boundingBox();
          assert(box.height >= 44 && box.y + box.height <= (await p.evaluate(() => innerHeight)));
          assert(
            await p.evaluate(() =>
              [...document.querySelectorAll('.stories,.learn-body,.learn-foot')].every((el) => el.scrollWidth <= el.clientWidth + 1)
            )
          );
          await opt.click();
          const region = p.getByRole('region', { name: transcript.length === 2 ? 'Предыдущие реплики' : 'Весь диалог' });
          await region.waitFor();
          assert.deepEqual(await region.locator('.past-line .ko').allTextContents(), transcript);
          if (!story && !i && transcript.length === 2) {
            await click('Скрыть перевод');
            assert.equal(await region.locator('.sub').count(), 0);
            await click('Показать перевод');
            assert.equal(await region.locator('.sub').count(), 2);
            await shot('story-history');
          }
        }
        endings.add(await p.locator('.postcard h1').innerText());
        if (!i && !story) {
          await p.waitForTimeout(500);
          await shot('first-card');
        }
        if (i < 3) await click('Другой финал');
      }
      if (story < 5) await click('Ещё история');
    }
    assert.equal(endings.size, 24);
    await click('Альбом');
    await p.waitForFunction(() => document.querySelectorAll('.album-read').length === 24);
    await click('Кот с усами');
    await p.locator('.postcard').waitFor();
    await click('Закрыть историю');
    assert.equal((await readKv(p, 'stories.postcards.v1')).length, 24);
    assert.equal(await readKv(p, 'practice.phrases.v1'), null);
    assert.equal(await p.evaluate(() => window.mics), 0);
    console.log('Шесть историй без сети. Проверены все 24 финала, альбом, озвучка и перевод.');
    await click(/^Все ситуации/);
    assert.equal(await p.locator('.role-option').count(), 44);
    const topic = require('../../content/topics/01-greetings.json');
    const feed = p.getByRole('region', { name: 'История репетиции' });
    await p.locator('.role-option').first().click();
    await click('Начать репетицию');
    for (let i = 0; i < 3; i++) await click('Следующая реплика');
    const firstLines = topic.dialogues[0].lines.slice(0, 3).map((l) => l.ko);
    assert.deepEqual(await feed.locator('.past-line .ko').allTextContents(), firstLines);
    await shot('dialogue-history');
    const played = await p.evaluate(() => window.mp3);
    await feed.locator('.past-line button').last().click();
    await p.waitForFunction((n) => window.mp3 > n, played);
    await p.getByRole('button', { name: 'Продолжить' }).waitFor();
    await feed.evaluate((el) => (el.scrollTop = 0));
    await p.locator('.jump-line').waitFor();
    await shot('dialogue-return');
    assert.equal(await feed.evaluate((el) => el.scrollTop), 0);
    await click('К последней реплике');
    await p.locator('.jump-line').waitFor({ state: 'hidden' });
    assert(await feed.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 2));
    await click('Продолжить');
    await click('Пауза');
    assert.deepEqual(await feed.locator('.past-line .ko').allTextContents(), firstLines);
    await click('Все ситуации');
    await click(/^Заказать напиток/);
    const beforeCheck = await p.evaluate(() => window.spoken);
    await click('Начать проверку');
    await p.locator('.role-cue').waitFor();
    assert.equal((await p.evaluate(() => window.spoken)) - beforeCheck, 1);
    assert.deepEqual(await feed.locator('.past-line .ko').allTextContents(), ['어서 오세요. 주문하시겠어요?']);
    assert.equal(await feed.locator('.role-bubble .ko').count(), 0);
    assert.equal(await feed.locator('.past-line details[open]').count(), 0);
    await feed.locator('.past-line summary').click();
    assert.equal(await feed.locator('.past-line details[open]').count(), 1);
    await click('Подсказка');
    await p.getByText('따뜻한 라떼 한 잔 주세요.').waitFor();
    await click('Пауза');
    await p.evaluate(() => {
      window.speed = true;
    });
    await click('Продолжить');
    await click('С подсказкой');
    await p.getByText('Оценка сохранена на устройстве.').waitFor();
    assert.equal((await readKv(p, 'practice.skills.v1'))['check-t4d1'].rating, 'assisted');
    assert.equal(await p.locator('.recap-lines .past-line').count(), 6);
    assert.equal(await p.locator('.recap-lines .past-line.mine').count(), 3);
    assert.equal(await p.locator('.recap-lines .save-tomorrow').count(), 3);
    await click('Повторить завтра');
    await p.getByText('В повторе на завтра').waitFor();
    await click('Ещё раз');
    await click('Самостоятельно');
    await p.getByText('Оценка сохранена на устройстве.').waitFor();
    assert.equal((await readKv(p, 'practice.skills.v1'))['check-t4d1'].rating, 'alone');
    await click('Другие сцены');
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator('.role-option').first().click();
    await click('На слух');
    const before = await p.evaluate(() => window.spoken);
    await click('Начать репетицию');
    await p.getByText('Как получилось?').waitFor({ timeout: 15000 });
    const lines = topic.dialogues.reduce((sum, d) => sum + d.lines.length, 0);
    assert.equal((await p.evaluate(() => window.spoken)) - before, lines);
    assert.deepEqual(
      await p.locator('.recap-lines .past-line .ko').allTextContents(),
      topic.dialogues.flatMap((d) => d.lines.map((l) => l.ko))
    );
    assert.equal(await p.locator('.recap-lines .scene-break').count(), 2);
    await click('Закрыть репетицию');
    assert.equal(await p.evaluate(() => window.mics), 0);
    console.log('Без ключа и микрофона. Два диалога в наушниках подряд, ' + lines + ' реальных MP3, пауза и две самооценки.');
    await p.evaluate(() => {
      window.speed = false;
    });
    await click('Я уже знаю хангыль, пропустить');
    await click('Пропустить, слова в карточки');
    await p.locator('.hero .line', { hasText: 'Шаг 1 из 14' }).waitFor();
    await p.locator('.hero .btn').click();
    assert((await playStep(p)).finished);
    assert.equal(await p.locator('.xp-pill,.combo,.stars').count(), 0);
    await click('Ещё один шаг');
    assert((await playStep(p, { wrongEvery: 3 })).finished);
    await click('На сегодня хватит');
    const list = await readKv(p, 'practice.phrases.v1');
    assert(list.length >= 3 && list.some((row) => row.origin === 'scene') && list.some((row) => row.origin === 'lesson'));
    await p.clock.setFixedTime(new Date('2026-12-31T10:01:00+09:00'));
    await p.reload();
    await p.getByRole('button', { name: /Повторить 3 фразы/ }).click();
    assert((await readKv(p, 'stories.postcards.v1')).length === 24);
    await shot('recall');
    for (let i = 0; i < 3; i++) {
      await click('Показать образец');
      await click(i === 0 ? 'Ещё завтра' : 'Получилось');
    }
    await p.getByText('Повтор завершён').waitFor();
    const results = await readKv(p, 'practice.phrases.v1');
    assert.equal(results.filter((l) => l.level === 1).length, 2);
    await click('На сегодня хватит');
    await click('Карточки');
    await p.locator('.saved-lines summary').click();
    await click(/^Убрать из повтора/);
    await click('Удалить');
    await p.waitForFunction((n) => document.querySelectorAll('.saved-row').length === n, results.length - 1);
    assert.equal(await p.evaluate(() => window.mics), 0);
    assert.deepEqual(issues, []);
    console.log('Вчерашние фразы из урока и репетиции вернулись после перезапуска. Повтор, перенос и удаление прошли.');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
