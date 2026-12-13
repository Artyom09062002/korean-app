// OLD_URL и URL должны указывать на две локальные сборки с разными портами.
// В обеих используются временные тестовые профили. Данные реального ученика не затрагиваются.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const url = process.env.URL || 'http://127.0.0.1:4173/';
const oldUrl = process.env.OLD_URL || url;
(async () => {
  const browser = await chromium.launch();
  try {
    const make = async (address) => {
      const p = await browser.newPage({ viewport: { width: 375, height: 812 }, locale: 'ru-RU', hasTouch: true, isMobile: true });
      p.setDefaultTimeout(8000);
      await p.goto(address);
      await p.locator('.hero').waitFor();
      return p;
    };
    const click = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' }).click();
    const copy = async (page) => {
      const download = page.waitForEvent('download');
      await click(page, 'Сохранить копию');
      return readFile(await (await download).path());
    };
    const old = await make(oldUrl);
    await click(old, 'Я уже знаю хангыль, пропустить');
    await click(old, 'Пропустить, слова в карточки');
    await old.locator('.hero .line', { hasText: 'Шаг 1 из 14' }).waitFor();
    await old.locator('.hero .btn').click();
    await old.locator('.learn-foot .btn').click();
    await old.locator('.learn[data-idx="1"]').waitFor();
    await click(old, /Закрыть урок/);
    await click(old, 'Настройки');
    const data = await copy(old);
    const original = JSON.parse(data);
    assert.equal(original.cards.length, 25);
    assert.equal(original.steps.length, 29);
    const page = await make(url);
    await click(page, 'Настройки');
    await page.route('https://api.openai.com/**', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' },
        json: { data: [{ id: 'gpt-5.4-mini' }, { id: 'gpt-transcribe' }] },
      })
    );
    await page.getByLabel('Запомнить на этом устройстве').check();
    await page.fill('#practice-key', 'test-only-on-destination');
    await click(page, 'Применить');
    await page.getByText('Ключ сохранён', { exact: true }).waitFor();
    const restore = async () => {
      await page
        .locator('input[type=file]')
        .setInputFiles({ name: 'korean-backup-test.json', mimeType: 'application/json', buffer: data });
      await page.locator('.banner .btn').first().click();
      await page.getByText(/Прогресс восстановлен из копии/).waitFor();
      const next = JSON.parse(await copy(page));
      for (const table of ['cards', 'steps', 'log', 'reports']) assert.deepEqual(next[table], original[table]);
      assert.deepEqual(
        next.kv.find((x) => x.k === 'session'),
        original.kv.find((x) => x.k === 'session')
      );
      assert(!JSON.stringify(next).includes('test-only-on-destination'));
    };
    await restore();
    await page.getByText('Ключ сохранён', { exact: true }).waitFor();
    await click(page, 'Сбросить прогресс');
    await click(page, 'Удалить прогресс');
    await page.getByText(/Прогресс сброшен/).waitFor();
    assert.equal(JSON.parse(await copy(page)).cards.length, 0);
    await restore();
    assert.equal(await page.getByText('Ключ сохранён', { exact: true }).count(), 0);
    await click(page, 'Назад');
    await page.locator('.hero .btn').click();
    await page.locator('.learn[data-step="t1s1"][data-idx="1"]').waitFor();
    console.log('Копия перенесена. Сброс и повторное восстановление прошли. Сохранены 25 карточек, 29 шагов и незавершённое задание.');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
