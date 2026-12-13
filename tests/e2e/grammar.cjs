// Проверка раздела «Справочник» в эмуляции iPhone
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS || '/tmp/e2e/shots/';
const problems = [];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 14'], deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  await page.goto(URL);
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Справочник' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOTS + 'g1-top.png' });
  const h1 = await page.locator('h1').first().innerText();
  if (h1 !== 'Грамматика') problems.push('нет заголовка Грамматика: ' + h1);
  const rules = await page.locator('.rule').count();
  console.log('правил на экране:', rules);
  // горизонтальная прокрутка страницы недопустима
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 1) problems.push('страница шире экрана на ' + overflow);
  // раскрыть первое правило
  await page.locator('.rule-head').first().click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: SHOTS + 'g2-open.png' });
  if (!(await page.locator('.rule.open .rule-body').count())) problems.push('правило не раскрылось');
  // фильтр «Все формы»
  await page.getByRole('button', { name: 'Все формы', exact: true }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: SHOTS + 'g3-forms.png', fullPage: true });
  // переход из таблицы к правилу
  await page.locator('.grow-btn', { hasText: 'прошлое' }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOTS + 'g4-jump.png' });
  const openTitle = await page.locator('.rule.open .rule-title').innerText().catch(() => '');
  console.log('после перехода раскрыто:', openTitle);
  if (!openTitle) problems.push('переход из таблицы не раскрыл правило');
  // глаголы
  await page.getByRole('button', { name: 'Глаголы', exact: true }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: SHOTS + 'g5-verbs.png', fullPage: true });
  const ov2 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (ov2 > 1) problems.push('таблица глаголов шире экрана на ' + ov2);
  // поиск
  await page.getByRole('button', { name: 'Всё', exact: true }).click();
  await page.getByLabel('Поиск по грамматике').fill('нельзя');
  await page.waitForTimeout(200);
  const found = await page.locator('.rule').count();
  console.log('найдено по «нельзя»:', found);
  await page.screenshot({ path: SHOTS + 'g6-search.png' });
  if (!found) problems.push('поиск ничего не нашёл');
  await page.getByLabel('Поиск по грамматике').fill('');
  await page.screenshot({ path: SHOTS + 'g7-all.png', fullPage: true });
  // фразы
  await page.getByRole('tab', { name: 'Фразы' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOTS + 'g8-phrases.png' });
  const h1b = await page.locator('h1').first().innerText();
  console.log('заголовок во «Фразах»:', h1b);
  await page.reload();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Справочник' }).click();
  await page.waitForTimeout(300);
  const h1c = await page.locator('h1').first().innerText();
  if (h1c !== h1b) problems.push('выбор «Фразы» не сохранился: ' + h1c);
  console.log(problems.length ? 'ПРОБЛЕМЫ:\n' + problems.join('\n') : 'Проблем нет');
  await browser.close();
})();
