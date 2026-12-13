// Проход по всем шагам новых тем (17-22) в эмуляции iPhone: ошибки страницы, ширина экрана, блок перевода в правилах
const { chromium } = require('playwright');
const { readKv, playStep } = require('./lib.cjs');
const URL = process.env.URL || 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS || '/tmp/e2e/shots/';
const TOPICS = (process.env.TOPICS || 'Иммиграция,Погода,Выходные,Семья,KakaoTalk,Праздники').split(',');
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
  await page.getByRole('button', { name: 'Я уже знаю хангыль, пропустить' }).click();
  await page.getByRole('button', { name: 'Пропустить, слова в карточки' }).click();
  await page.waitForFunction(() => document.querySelector('.hero .line')?.textContent?.includes('Шаг 1 из'));
  for (const topic of TOPICS) {
    const t0 = Date.now();
    await page.getByRole('button', { name: /Темы/ }).click();
    await page.waitForSelector('.building');
    await page.locator('.building', { hasText: topic }).first().click();
    await page.waitForSelector('.sheet .btn');
    await page.locator('.sheet').getByRole('button', {name: /^(Начать|Открыть вне очереди|Продолжить тему|Пройти ещё раз)$/}).click();
    let steps = 0, exercises = 0, rules = 0, shot = false;
    for (let s = 0; s < 16; s += 1) {
      await page.waitForSelector('.learn[data-step]', { timeout: 15000 });
      const r = await playStep(page, {
        onItem: async (item) => {
          await noOverflow(`${topic}, шаг ${s + 1}, ${item.k}`);
          if (item.k === 'grammar') {
            rules += 1;
            if (!(await page.locator('.learn .means .mean').count())) problems.push(`${topic}: в правиле нет блока перевода`);
            if (!shot) { shot = true; await page.screenshot({ path: SHOTS + `d-${topic}-rule.png` }); }
          }
          if (item.k === 'sign' && topic === 'KakaoTalk' && s === 13) await page.screenshot({ path: SHOTS + 'd-kakao-sign.png' });
        },
      });
      if (!r.finished) { problems.push(`${topic}: шаг ${s + 1} не дошёл до конца`); break; }
      steps += 1; exercises += r.exercises;
      await page.waitForSelector('.done-mark');
      if (s === 15) { await page.waitForTimeout(400); await page.screenshot({ path: SHOTS + `d-${topic}-done.png` }); }
      const more = page.getByRole('button', { name: 'Ещё один шаг' });
      if (s < 15 && await more.count()) await more.click();
      else await page.locator('.done .btn').last().click();
    }
    const rows = await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('korean-app'); q.onsuccess = () => { const c = q.result.transaction('steps').objectStore('steps').count(); c.onsuccess = () => res(c.result); }; }));
    console.log(`${topic}: шагов ${steps}, упражнений ${exercises}, правил ${rules}, записей о шагах ${rows}, ${Math.round((Date.now() - t0) / 1000)} с`);
    await page.waitForSelector('.tab', { timeout: 15000 }).catch(() => problems.push(`${topic}: после темы нет нижних вкладок`));
  }
  const game = await readKv(page, 'game');
  console.log('очки:', game && game.xp, 'достижений:', game && game.unlocked && Object.keys(game.unlocked).length);
  await browser.close();
  console.log(problems.length ? 'ПРОБЛЕМЫ:\n' + [...new Set(problems)].join('\n') : 'Проблем нет');
})().catch((e) => { console.error('СБОЙ', e.message, '\n', [...new Set(problems)].join('\n')); process.exit(1); });
