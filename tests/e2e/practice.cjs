// Изолированный контекст, вымышленный ключ и локальные ответы. Сеть OpenAI не используется.
const { chromium } = require('playwright');
const { readFile } = require('node:fs/promises');
const assert = require('node:assert/strict');
const unit = require('../../content/topics/01-greetings.json');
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
    const page = await ctx.newPage();
    page.setDefaultTimeout(9000);
    const errors = [],
      sent = [];
    const key = 'test-on-device-' + Date.now();
    const { readKv } = require('./lib.cjs');
    let probes = 0;
    const photo = async (name) => {
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' });
    };
    const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
    const click = async (name) => button(name).first().click();
    const openTopic = async () => {
      await click('Темы');
      await page.locator('.building', { hasText: 'Знакомство' }).click();
    };
    const fits = async (selector) =>
      assert.deepEqual(
        await page
          .locator(selector)
          .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 2).map((e) => e.className)),
        []
      );
    page.on('pageerror', (err) => errors.push(err.message));
    await ctx.route('https://api.openai.com/**', async (route) => {
      const request = route.request();
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
      };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const path = new URL(request.url()).pathname;
      const body = request.postDataBuffer()?.toString() || '';
      if (path === '/v1/models') {
        probes++;
        assert.equal(request.method(), 'GET');
        assert.equal(body, '');
        if (request.headers().authorization !== 'Bearer ' + key)
          return route.fulfill({ status: 401, headers, json: { error: { message: 'Do not display this private diagnostic' } } });
        return route.fulfill({ status: 200, headers, json: { data: [{ id: 'gpt-5.4-mini' }, { id: 'gpt-transcribe' }] } });
      }
      sent.push({ path, valid: request.headers()['authorization'] === 'Bearer ' + key && !body.includes(key), body });
      const reply = {
        ko: '반갑습니다. 학생이에요?',
        ru: 'Приятно познакомиться. Вы студент?',
        correction: 'В конце фразы добавьте 요.',
        hint: 'Назовите профессию. Например, 회사원이에요.',
      };
      const json = path.endsWith('transcriptions')
        ? { text: '안녕하세오' }
        : { output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(reply) }] }] };
      await route.fulfill({ status: 200, headers, json });
    });
    await page.addInitScript(() => {
      window.stops = 0;
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => {
            if (window.deny) throw new DOMException('test', 'NotAllowedError');
            return { getTracks: () => [{ stop: () => window.stops++ }] };
          },
        },
      });
      window.MediaRecorder = class {
        static isTypeSupported(t) {
          return t === 'audio/mp4';
        }
        constructor(_, opt) {
          this.mimeType = opt.mimeType;
          this.state = 'inactive';
        }
        start() {
          this.state = 'recording';
        }
        stop() {
          this.state = 'inactive';
          setTimeout(() => {
            this.ondataavailable({ data: new Blob(['sample-only'], { type: this.mimeType }) });
            this.onstop();
          }, 0);
        }
      };
    });
    await page.goto(url);
    await page.locator('.hero').waitFor();
    await page.evaluate(
      async (ids) => {
        await navigator.serviceWorker.ready;
        const db = await new Promise((resolve) => {
          const r = indexedDB.open('korean-app');
          r.onsuccess = () => resolve(r.result);
        });
        const tx = db.transaction('steps', 'readwrite');
        for (const id of ids) tx.objectStore('steps').put({ id, unit: 't1', doneAt: Date.now(), correct: 5, total: 5 });
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onerror = reject;
        });
        db.close();
      },
      unit.steps.map((s) => s.id)
    );
    await page.reload();
    await openTopic();
    await click('Диалог с ИИ');
    await click('Открыть настройки');
    await photo('openai-start');
    assert.equal(await page.locator('#practice-key').getAttribute('type'), 'password');
    await page.getByLabel('Запомнить на этом устройстве').check();
    await page.fill('#practice-key', 'test-wrong');
    await click('Применить');
    await page.getByText(/не принял ключ/).waitFor();
    assert.equal(await readKv(page, 'private.openai'), null);
    assert(!(await page.locator('body').innerText()).includes('private diagnostic'));
    await page.fill('#practice-key', '  ' + key + ' ');
    await click('Применить');
    await page.getByText('Ключ сохранён', { exact: true }).waitFor();
    assert.equal(await readKv(page, 'private.openai'), key);
    await fits('.key-card,.key-demo,.key-actions');
    await photo('openai-ready');
    await click('Заменить ключ');
    await page.fill('#practice-key', 'test-wrong');
    await page.locator('#practice-key').press('Enter');
    await page.getByText(/Прежний ключ сохранён/).waitFor();
    assert.equal(await readKv(page, 'private.openai'), key);
    assert.equal(probes, 3);
    await click('Отмена');
    await click('Попробовать диалог');
    await page.locator('.scene-pick').first().waitFor();
    await click('Назад');
    await click('Сегодня');
    await click('Настройки');
    await page.getByText('Ключ сохранён', { exact: true }).waitFor();
    const download = page.waitForEvent('download');
    await click('Сохранить копию');
    const file = await readFile(await (await download).path(), 'utf8');
    assert.equal(JSON.parse(file).steps.length, unit.steps.length);
    assert(!file.includes(key) && !file.includes('private.openai'));
    console.log('Ключ исключён из копии. Проверяем запись и отмену.');
    await click('Справочник');
    await page.getByRole('tab', { name: 'Фразы' }).click();
    await click('Показать крупно');
    await click('Проверить произношение');
    await page.evaluate(() => (window.deny = true));
    await click('Записать голос');
    await page.getByText(/Разрешите доступ/).waitFor();
    await page.evaluate(() => (window.deny = false));
    await click('Записать голос');
    await click('Отменить');
    await page.waitForFunction(() => window.stops > 0);
    assert.equal(sent.length, 0);
    await click('Записать голос');
    await click(/Остановить и отправить/);
    await page.locator('.speech-match').waitFor();
    assert((await page.locator('.differences .expected').count()) > 0);
    await fits('.sheet,.speech-match,.voice-pad');
    await photo('practice-match');
    await click('Закрыть проверку');
    await click('Закрыть');
    await openTopic();
    await click('Диалог с ИИ');
    await page.locator('.scene-pick img').first().waitFor();
    assert.equal(await page.locator('.scene-pick').count(), unit.dialogues.length);
    await page.locator('.scene-pick').first().click();
    await page.waitForFunction(() => document.querySelector('.practice img')?.naturalWidth > 0);
    await page.locator('.practice img').evaluate((el) => el.decode());
    await button('Начать разговор').waitFor();
    assert((await button('Начать разговор').boundingBox()).y < 760);
    await photo('practice-initial');
    await click('Вручную');
    await click('Записать голос');
    await click(/Остановить и отправить/);
    await page.waitForFunction(() => document.querySelector('textarea')?.value === '안녕하세오');
    assert.equal(sent.length, 2);
    await page.locator('textarea').fill('안녕하세');
    await click('Отправить');
    await page.locator('.correction').waitFor();
    await page.getByText('Как ответить').click();
    await fits('.practice,.message,.practice .row');
    await photo('practice-chat');
    assert.deepEqual(
      sent.map((s) => s.path),
      ['/v1/audio/transcriptions', '/v1/audio/transcriptions', '/v1/responses']
    );
    assert(sent.every((s) => s.valid));
    assert(sent[0].body.includes('voice.mp4') && !sent[0].body.includes('안녕'));
    const body = JSON.parse(sent[2].body);
    assert.equal(body.store, false);
    assert.equal(body.input.at(-1).content, '안녕하세');
    assert(body.instructions.includes(unit.words[0].ko));
    console.log('Диктовка, исправление, подсказка, редактирование и отправка прошли.');
    await page.waitForFunction(async () => !!(await caches.match(new URL('img/scene-t1d1.webp', location.href).href)));
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.hero').waitFor();
    await openTopic();
    await click('Диалог с ИИ');
    await page.getByText(/Для беседы нужен интернет/).waitFor();
    assert(await page.locator('.scene-pick').first().isDisabled());
    await click('Назад');
    await page.locator('.building', { hasText: 'Знакомство' }).click();
    await page.locator('.sheet .step-row.tap').first().click();
    await page.waitForFunction(() => document.querySelector('.learn-body img')?.naturalWidth > 0);
    await page.locator('.learn-body img').evaluate((el) => el.decode());
    await photo('practice-offline');
    await page.locator('.learn-foot .btn').click();
    await page.waitForFunction(() => document.querySelector('.learn')?.dataset.idx === '1');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.hero .btn').click();
    await page.locator('.learn[data-idx="1"][data-step="t1s1"]').waitFor();
    assert.equal(sent.length, 3);
    assert.deepEqual(errors, []);
    console.log('После перезагрузки без сети открылись урок и картинка. Позиция шага сохранена.');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
