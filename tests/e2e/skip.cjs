const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ru-RU', timezoneId: 'Asia/Seoul', isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(process.env.URL || 'http://127.0.0.1:4173/');
  await page.waitForSelector('.hero');
  console.log('До:', (await page.locator('h1').first().innerText()), '|', (await page.locator('.hero .line').innerText()));
  await page.getByRole('button', { name: 'Я уже знаю хангыль, пропустить' }).click();
  await page.waitForSelector('.sheet');
  console.log('Лист:', (await page.locator('.sheet').innerText()).replace(/\n+/g, ' | '));
  await page.screenshot({ path: (process.env.SHOTS || '/tmp/e2e/shots/') + 'skip-sheet.png' });
  await page.getByRole('button', { name: 'Пропустить, слова в карточки' }).click();
  await page.waitForSelector('.sheet', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.hero .line')?.textContent?.includes('Шаг 1 из 14'));
  console.log('После:', (await page.locator('h1').first().innerText()), '|', (await page.locator('.hero .meta').innerText()), '|', (await page.locator('.hero .line').innerText()));
  if (await page.locator('.stats').count()) errors.push('В спокойном режиме на главной есть счётчики');
  await page.screenshot({ path: (process.env.SHOTS || '/tmp/e2e/shots/') + 'skip-today.png' });
  // повторение: новая карточка
  await page.getByRole('button', { name: /Повторить/ }).click();
  await page.waitForSelector('.flash');
  console.log('Карточка:', (await page.locator('.learn-body .label').innerText()), '|', (await page.locator('.flash').innerText()).replace(/\n+/g, ' '));
  await page.screenshot({ path: (process.env.SHOTS || '/tmp/e2e/shots/') + 'skip-card.png' });
  await page.getByRole('button', { name: 'Закончить повторение' }).click();
  await page.waitForSelector('.tabbar, nav');
  await page.getByRole('button', { name: /Сегодня/ }).click();
  // настройки
  await page.getByRole('button', { name: 'Настройки' }).click();
  await page.waitForSelector('text=Блок хангыля');
  const card = page.locator('.card', { hasText: 'Блок хангыля' });
  console.log('Настройки:', (await card.innerText()).replace(/\n+/g, ' | '));
  await card.getByRole('button', { name: 'Вернуть уроки хангыля' }).click();
  await page.waitForSelector('text=Я уже знаю хангыль');
  console.log('После возврата:', (await card.innerText()).replace(/\n+/g, ' | '));
  // новые темы на карте
  await page.getByRole('button', { name: 'Назад' }).click();
  await page.getByRole('button', { name: /Темы/ }).click();
  await page.waitForSelector('text=Мой район');
  await page.screenshot({ path: (process.env.SHOTS || '/tmp/e2e/shots/') + 'map-6.png', fullPage: false });
  console.log('Ошибки:', errors.length ? errors.join('\n') : 'нет');
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
