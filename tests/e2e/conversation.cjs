// Обмен репликами без нажатий. Реальный Web Audio с записями курса вместо человека.
// OpenAI и системный синтез для новых ответов подменены, внешних запросов нет.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readKv } = require('./lib.cjs');
const first = require('../../content/topics/01-greetings.json').dialogues[0];
const index = require('../../handoff/assets-manifest.json').audio;
const clip = (i) => index.find((x) => x.text === first.lines[i].ko).file;
const url = process.env.URL || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: 'ru-RU' });
    page.setDefaultTimeout(12000);
    const errors = [],
      sent = [],
      history = [];
    const key = 'local-voice-' + Date.now();
    const button = (name) => page.getByRole('button', { name, exact: true }).first();
    const click = (name) => button(name).click();
    const state = (name) => page.locator('.talk-status.' + name).waitFor();
    const photo = async (name) => {
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/talk-' + name + '.png' });
    };
    let held,
      failed = false;
    page.on('pageerror', (err) => errors.push(err.message));
    await page.context().route('https://api.openai.com/**', async (route) => {
      const req = route.request();
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization,content-type',
        'access-control-allow-methods': 'POST,GET,OPTIONS',
      };
      const reply = (json, status = 200) => route.fulfill({ status, headers, json });
      if (req.method() === 'OPTIONS') return reply({}, 200);
      if (req.headers().authorization !== 'Bearer ' + key) return reply({}, 401);
      if (req.url().endsWith('/models')) return reply({ data: [{ id: 'gpt-5.4-mini' }, { id: 'gpt-transcribe' }] });
      const path = new URL(req.url()).pathname;
      sent.push(path);
      if (path.endsWith('/transcriptions')) {
        const buf = req.postDataBuffer();
        assert(buf.includes('voice.wav') && buf.includes('audio/wav') && buf.includes('WAVEfmt '));
        assert(buf.includes('RIFF') && buf.length > 5000);
        assert.equal(await page.evaluate(() => window.track.enabled), false);
        if (held) await held;
        return reply({ text: history.length ? '회사원이에요.' : '네, 안녕하세요.' });
      }
      assert.equal(path, '/v1/responses');
      history.push(req.postDataJSON().input);
      if (failed) return reply({}, 429);
      const text = JSON.stringify({
        ko: history.length === 1 ? '반가워요. 지금 학생이세요?' : '그럼 회사가 집 근처예요?',
        ru: history.length === 1 ? 'Приятно познакомиться. Вы сейчас учитесь?' : 'Тогда ваша работа рядом с домом?',
        hint: history.length === 1 ? 'Расскажите о себе.' : 'Скажите, далеко ли работа.',
        fixKo: history.length === 2 ? '저는 회사원이에요.' : '',
        fixRu: history.length === 2 ? 'Я работаю в компании.' : '',
        correction: history.length === 2 ? 'Короткий ответ можно дополнить. Например, 저는 회사원이에요.' : '',
      });
      return reply({ output: [{ type: 'message', content: [{ type: 'output_text', text }] }] });
    });
    await page.addInitScript(() => {
      window.requests = 0;
      window.voices = [];
      window.mics = [];
      window.plays = 0;
      document.addEventListener('playing', () => window.plays++, true);
      const nativePlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (this.src.includes('audio/')) window.plays++;
        return nativePlay.call(this);
      };
      window.say = async (file) => {
        const sound = await window.feed.decodeAudioData(await (await fetch(file)).arrayBuffer());
        const sample = window.feed.createBufferSource();
        sample.buffer = sound;
        sample.connect(window.dest);
        sample.start();
      };
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => {
            window.requests++;
            if (window.rejectMic) throw new DOMException('test', 'NotAllowedError');
            window.feed ??= new AudioContext();
            await window.feed.resume();
            window.dest = window.feed.createMediaStreamDestination();
            window.track = window.dest.stream.getAudioTracks()[0];
            window.mics.push(window.track);
            if (window.holdMic) await new Promise((resolve) => (window.releaseMic = resolve));
            return window.dest.stream;
          },
        },
      });
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          getVoices: () => [],
          addEventListener() {},
          cancel() {},
          speak(u) {
            window.voices.push({ text: u.text, language: u.lang, mic: window.track?.enabled });
            setTimeout(() => u.onend?.(), 340);
          },
        },
      });
    });
    await page.goto(url + '#openai');
    await page.fill('#practice-key', key);
    await click('Применить');
    await page.getByText('На этот сеанс', { exact: true }).waitFor();
    assert.equal(await readKv(page, 'private.openai'), null);
    await click('Назад');
    await page.locator('.quick-talk').click();
    await button('Начать разговор').waitFor();
    await click('Перевод');
    await page.getByText('Показать перевод').first().waitFor();
    assert.equal(await page.locator('.talk-example').count(), 0);
    await click('Перевод');
    await page.locator('.translation').first().waitFor();
    await page.locator('.talk-place img').evaluate((el) => el.decode());
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [375, 812],
    ]) {
      await page.setViewportSize({ width, height });
      const bounds = await button('Начать разговор').boundingBox();
      assert(bounds.y + bounds.height <= height);
      assert(
        await page
          .locator('.talk-dock,.talk-controls,.talk-history,.talk-head')
          .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth + 1))
      );
      await photo('start-' + width);
    }
    assert.equal(await page.evaluate(() => window.requests), 0);
    await click('Начать разговор');
    await state('waiting');
    for (let i = 0; i < 2; i++) {
      await page.evaluate((file) => window.say(file), clip(i ? 3 : 1));
      await state('hearing');
      await photo('turn-' + i);
      await state('speaking');
      await state('waiting');
      assert.equal(await page.locator('.message.user').count(), i + 1);
    }
    await photo('waiting');
    assert.deepEqual(sent, ['/v1/audio/transcriptions', '/v1/responses', '/v1/audio/transcriptions', '/v1/responses']);
    assert.deepEqual(
      history[1].map((x) => x.content),
      [first.lines[0].ko, '네, 안녕하세요.', '반가워요. 지금 학생이세요?', '회사원이에요.']
    );
    assert.equal(await page.evaluate(() => window.requests), 1);
    assert(await page.evaluate(() => window.plays > 0));
    const voices = await page.evaluate(() => window.voices);
    assert.equal(voices.length, 2);
    assert(voices.every((v) => !v.mic && v.language === 'ko-KR'));
    console.log('Один запуск, один поток микрофона, две отправки и два ответа вслух. Контекст диалога сохранён.');
    const stopped = () => page.waitForFunction(() => window.mics.every((t) => t.readyState === 'ended'));
    await click('Остановить разговор');
    await stopped();
    await page.getByText('Что повторить').waitFor();
    await page.locator('.talk-fix').waitFor();
    assert.equal(await readKv(page, 'practice.phrases.v1'), null);
    await click('Повторить завтра');
    await button('В повторе на завтра').waitFor();
    const lines = await readKv(page, 'practice.phrases.v1');
    assert.equal(lines.length, 1);
    assert.equal(lines[0].ko, '저는 회사원이에요.');
    assert.equal(lines[0].origin, 'chat');
    assert(!JSON.stringify(lines).includes(key) && !JSON.stringify(lines).includes('안녕하세요'));
    await photo('recap');
    assert.equal(await readKv(page, 'lastScene'), first.id);
    await click('Продолжить');
    await state('waiting');
    await page.evaluate((file) => window.say(file), clip(1));
    await state('hearing');
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await stopped();
    await button('Продолжить').waitFor();
    await page.waitForTimeout(1650);
    assert.equal(sent.length, 4);
    await page.evaluate(() => (window.holdMic = true));
    await click('Продолжить');
    await page.waitForFunction(() => !!window.releaseMic);
    await click('Остановить разговор');
    await page.evaluate(() => {
      window.releaseMic();
      window.holdMic = false;
      window.rejectMic = true;
    });
    await stopped();
    await click('Продолжить');
    await page.getByText(/Разрешите доступ/).waitFor();
    assert.equal(sent.length, 4);
    await page.evaluate(() => (window.rejectMic = false));
    let release;
    held = new Promise((r) => (release = r));
    await click('Продолжить');
    await state('waiting');
    await page.evaluate((file) => window.say(file), clip(1));
    await state('recognizing');
    for (let i = 0; i < 40 && sent.length < 5; i++) await page.waitForTimeout(30);
    assert.equal(sent.length, 5);
    await click('Остановить разговор');
    release();
    await stopped();
    await page.waitForTimeout(400);
    assert.equal(sent.length, 5);
    assert.equal(history.length, 2);
    console.log('Выход во время записи, отмена во время разрешения и запроса, отказ в доступе прошли.');
    failed = true;
    await click('Продолжить');
    await state('waiting');
    await page.evaluate((file) => window.say(file), clip(1));
    await page.getByText(/Достигнут лимит/).waitFor();
    await stopped();
    assert.equal(await page.locator('textarea').inputValue(), '회사원이에요.');
    assert.equal(sent.length, 7);
    await click('К разговору');
    await click('Продолжить');
    await state('waiting');
    await page.context().setOffline(true);
    await stopped();
    assert(await button('Продолжить').isDisabled());
    await page.context().setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    await click('Продолжить');
    await state('waiting');
    await page.getByText(/15 секунд/).waitFor({ timeout: 24000 });
    await stopped();
    assert.equal(sent.length, 7);
    await page.reload();
    await page.locator('.hero').waitFor();
    assert.equal(await page.locator('.quick-talk').count(), 0);
    await click('Настройки');
    await page.locator('#practice-key').waitFor();
    assert.equal(await readKv(page, 'private.openai'), null);
    failed = false;
    await page.getByRole('switch', { name: 'Больше времени на ответ' }).click();
    await page.fill('#practice-key', key);
    await click('Применить');
    await page.getByText('На этот сеанс', { exact: true }).waitFor();
    await click('Назад');
    for (const [n, title] of [first.title, 'Где здесь аптека?'].entries()) {
      if (n === 0) await page.locator('.quick-talk').click();
      else {
        await page.locator('.practice-stats').click();
        await page.locator('.role-option', { hasText: title }).click();
        await click('Свободный диалог с ИИ');
        await page.getByText(/Вы начинаете разговор/).waitFor();
      }
      await page.locator('.talk-caption', { hasText: '2,5' }).first().waitFor();
      const start = sent.length;
      await click('Начать разговор');
      await state('waiting');
      for (let i = 0; i < 5; i++) {
        await page.evaluate((file) => window.say(file), clip(i % 2 ? 3 : 1));
        await state('hearing');
        await state('speaking');
        await state('waiting');
        assert.equal(await page.locator('.message.user').count(), i + 1);
        const feed = page.getByRole('region', { name: 'История разговора' });
        if (i === 2) {
          await feed.evaluate((el) => (el.scrollTop = 0));
          await button('К последней реплике').waitFor();
        }
        if (i === 3) {
          assert.equal(await feed.evaluate((el) => el.scrollTop), 0);
          await photo('history-' + n);
          await click('К последней реплике');
        }
        if (i >= 3) {
          await button('К последней реплике').waitFor({ state: 'hidden' });
          assert(await feed.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 2));
        }
      }
      assert.equal(sent.length, start + 10);
      await click('Остановить разговор');
      await stopped();
      if (!n) {
        await click('Назад');
        await click('Назад');
      }
    }
    assert.equal(await page.evaluate(() => window.requests), 2);
    console.log('По пять обменов с паузой 2,5 с. В одной сцене начинает собеседник, в другой ученик.');
    assert.deepEqual(errors, []);
    console.log('Сбой ответа сохраняет черновик. Обрыв сети и 15 секунд тишины останавливают микрофон без отправки.');
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
