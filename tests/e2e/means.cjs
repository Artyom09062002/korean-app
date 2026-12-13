// Проверка блока «Прямой перевод» в уроке и в справочнике, эмуляция iPhone
const { chromium } = require('playwright');
const { playStep } = require('./lib.cjs');
const URL = process.env.URL || 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS || '/tmp/e2e/shots/';
const problems = [];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ru-RU', timezoneId: 'Asia/Seoul', isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  const noOverflow = async (where) => {
    const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (o > 1) problems.push(`${where}: страница шире экрана на ${o}`);
  };
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('.hero');

  // справочник
  await page.getByRole('button', { name: 'Справочник' }).click();
  await page.waitForSelector('.rule');
  const titles = await page.locator('.rule-title').allInnerTexts();
  console.log('первые правила:', titles.slice(0, 4).join(' | '));
  if (!titles.some((t) => t.startsWith('«Являюсь»'))) problems.push('нет заголовка «Являюсь»');
  if (!titles.some((t) => t.startsWith('«Не являюсь»'))) problems.push('нет заголовка «Не являюсь»');
  if (titles.some((t) => t.includes('студент'))) problems.push('остался заголовок-пример со студентом');
  await page.locator('.rule', { hasText: '«Являюсь»' }).first().locator('.rule-head').click();
  await page.waitForSelector('.rule.open .means');
  console.log('справочник, перевод:', (await page.locator('.rule.open .means').innerText()).replace(/\n+/g, ' | '));
  await page.locator('.rule.open').scrollIntoViewIfNeeded();
  await page.screenshot({ path: SHOTS + 'mn1-ref.png' });
  await noOverflow('справочник');
  // каждое правило при раскрытии показывает перевод
  const n = await page.locator('.rule').count();
  let withMeans = 0;
  for (let i = 0; i < n; i += 1) {
    const rule = page.locator('.rule').nth(i);
    if (!(await rule.locator('.rule-body').count())) await rule.locator('.rule-head').click();
    if (await rule.locator('.means .mean').count()) withMeans += 1;
    else problems.push('нет перевода у правила: ' + (await rule.locator('.rule-title').innerText()));
  }
  console.log('правил с переводом:', withMeans, 'из', n);
  await noOverflow('справочник, всё раскрыто');
  // поиск по переводу
  const search = page.locator('input[type="search"], input').first();
  await search.fill('не являюсь');
  await page.waitForTimeout(300);
  console.log('поиск «не являюсь»:', (await page.locator('.rule-title').allInnerTexts()).join(' | '));
  await page.screenshot({ path: SHOTS + 'mn2-search.png' });
  await search.fill('');

  // урок: тема 1, доходим до шага с правилом
  await page.getByRole('button', { name: 'Сегодня' }).click();
  await page.getByRole('button', { name: 'Я уже знаю хангыль, пропустить' }).click();
  await page.getByRole('button', { name: 'Пропустить, слова в карточки' }).click();
  await page.waitForFunction(() => document.querySelector('.hero .line')?.textContent?.includes('Шаг 1 из'));
  await page.locator('.hero .btn').click();
  let shot = 0;
  for (let step = 1; step <= 11 && shot < 2; step += 1) {
    await page.waitForSelector('.learn[data-step]');
    await playStep(page, {
      onItem: async (item) => {
        if (item.k !== 'grammar') return;
        await page.waitForSelector('.learn .means');
        shot += 1;
        console.log(`урок, шаг ${step}:`, (await page.locator('.gram-title').innerText()), '|', (await page.locator('.learn .means').innerText()).replace(/\n+/g, ' | '));
        await page.screenshot({ path: SHOTS + `mn3-lesson-${shot}.png` });
        await noOverflow('урок, правило');
      },
    });
    await page.waitForSelector('.done-mark');
    await page.getByRole('button', { name: 'Ещё один шаг' }).click();
  }
  if (!shot) problems.push('не дошли до правила в уроке');
  await browser.close();
  console.log(problems.length ? 'ПРОБЛЕМЫ:\n' + problems.join('\n') : 'Проблем нет');
})().catch((e) => { console.error('СБОЙ', e); process.exit(1); });
