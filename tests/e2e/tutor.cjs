// Пропущенный ответ не расходует API. Объяснение заказывается вручную и не меняет прогресс.
const { chromium } = require('playwright');
const { readKv } = require('./lib.cjs');
const assert = require('node:assert/strict');
const url = process.env.URL || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: 'ru-RU' });
    const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
    page.setDefaultTimeout(12000);
    const sent = [],
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const key = 'profile-test-' + Date.now();
    await page.context().route('https://api.openai.com/**', async (route) => {
      const r = route.request();
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization,content-type',
        'access-control-allow-methods': 'POST,GET,OPTIONS',
      };
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (r.headers()['authorization'] !== 'Bearer ' + key) return route.fulfill({ status: 401, headers, json: {} });
      if (r.url().endsWith('/models'))
        return route.fulfill({ status: 200, headers, json: { data: [{ id: 'gpt-5.4-mini' }, { id: 'gpt-transcribe' }] } });
      sent.push(r.postDataJSON());
      return route.fulfill({
        status: 200,
        headers,
        json: {
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: 'Сравните произношение гласных. Пример для тренировки — 아이 (ребёнок).' }],
            },
          ],
        },
      });
    });
    await page.goto(url + '#openai');
    await page.getByLabel('Запомнить на этом устройстве').check();
    await page.fill('#practice-key', key);
    await click('Применить');
    await page.getByText('Ключ сохранён', { exact: true }).waitFor();
    await click('Назад');
    await page.locator('.hero .btn').click();
    for (let i = 0; i < 32; i++) {
      await page.locator('.learn[data-step]').waitFor();
      const s = await readKv(page, 'session');
      const item = s.items[s.idx];
      if (item.k === 'choice') {
        await page
          .locator('.option')
          .nth((item.answer + 1) % item.options.length)
          .click();
        await page.locator('.ask-tutor').waitFor();
        assert.equal(sent.length, 0);
        await click('Объяснить ошибку с ИИ');
        await page.getByText(/Сравните произношение гласных/).waitFor();
        assert.equal(sent.length, 1);
        assert.equal(sent[0].store, false);
        assert(!JSON.stringify(sent[0]).includes(key));
        const data = JSON.parse(sent[0].input);
        assert.equal(data.answer, item.options[item.answer]);
        assert.equal(data.chosen, item.options[(item.answer + 1) % item.options.length]);
        assert.equal((await readKv(page, 'session')).idx, s.idx);
        if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/tutor.png' });
        await click('Дальше');
        break;
      }
      await page.locator('.learn-foot .btn').click();
      await page.waitForFunction((n) => document.querySelector('.learn')?.dataset.idx !== String(n), s.idx);
    }
    assert.equal(sent.length, 1);
    await page.reload();
    await click('Настройки');
    await page.getByText('Ключ сохранён', { exact: true }).waitFor();
    const other = await browser.newPage();
    await other.goto(url + '#openai');
    await other.locator('#practice-key').waitFor();
    assert.equal(await readKv(other, 'private.openai'), null);
    await click('Удалить ключ');
    await page.locator('#practice-key').waitFor();
    assert.equal(await readKv(page, 'private.openai'), null);
    assert.deepEqual(errors, []);
    console.log(
      'Объяснение только по нажатию. Ключ сохранился при перезагрузке, недоступен в другом профиле, удаляется без перезапуска.'
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
