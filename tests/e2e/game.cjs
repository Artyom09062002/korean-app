// Сквозная проверка игровых механик в эмуляции iPhone
const { chromium } = require('playwright');
const { readKv, playStep } = require('./lib.cjs');
const URL = process.env.URL || 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS || '/tmp/e2e/shots/';
const problems = [];
const text = async (loc) => (await loc.innerText()).replace(/\s*\n+\s*/g, ' | ');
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
  if(await page.locator('.level-card').count()) problems.push('очки включены без выбора пользователя');
  await page.getByRole('button',{name:'Настройки'}).click();
  await page.getByRole('switch',{name:'Показывать очки, звёзды и серии'}).click();
  await page.getByRole('button',{name:'Назад'}).click();
  console.log('Старт:', await text(page.locator('.level-card')));
  await page.getByRole('button', { name: 'Я уже знаю хангыль, пропустить' }).click();
  await page.getByRole('button', { name: 'Пропустить, слова в карточки' }).click();
  await page.waitForFunction(() => document.querySelector('.hero .line')?.textContent?.includes('Шаг 1 из'));
  let game = await readKv(page, 'game');
  if (!game || game.xp !== 0) problems.push('после пропуска хангыля очки должны быть 0: ' + JSON.stringify(game));

  // шаг 1 без ошибок
  await page.locator('.hero .btn').click();
  await page.waitForSelector('.learn[data-step]');
  let r = await playStep(page);
  await page.waitForSelector('.xp-pill');
  await page.waitForTimeout(700);
  await page.screenshot({ path: SHOTS + 'gm1-done-perfect.png' });
  console.log('Шаг 1:', JSON.stringify(r), '|', await text(page.locator('.done')));
  if ((await page.locator('.stars svg.on').count()) !== 3) problems.push('за шаг без ошибок должно быть три звезды');
  if (!(await page.locator('.confetti').count())) problems.push('нет конфетти за три звезды');
  if ((await page.locator('.unlocked').count()) < 2) problems.push('должны открыться «Первый шаг» и «Без единой ошибки»');
  await noOverflow('финал шага');

  // шаг 2 с ошибками
  await page.getByRole('button', { name: 'Ещё один шаг' }).click();
  await page.waitForSelector('.learn[data-step]');
  r = await playStep(page, { wrongEvery: 3 });
  await page.waitForSelector('.xp-pill');
  await page.waitForTimeout(500);
  await page.screenshot({ path: SHOTS + 'gm2-done-mistakes.png' });
  console.log('Шаг 2:', JSON.stringify(r), '|', await text(page.locator('.done')));
  if ((await page.locator('.stars svg.on').count()) === 3) problems.push('за шаг с ошибками не должно быть трёх звёзд');

  // шаг 3 без ошибок: серия должна стать видимой
  await page.getByRole('button', { name: 'Ещё один шаг' }).click();
  await page.waitForSelector('.learn[data-step]');
  let shot = false;
  r = await playStep(page, { onItem: async () => { if (!shot && await page.locator('.combo').count()) { shot = true; await page.screenshot({ path: SHOTS + 'gm3-combo.png' }); } } });
  console.log('Шаг 3:', JSON.stringify(r));
  if (r.maxCombo < 3) problems.push('значок серии не появился: ' + r.maxCombo);
  await page.waitForSelector('.xp-pill');
  await page.getByRole('button', { name: 'На сегодня хватит' }).click();
  await page.waitForSelector('.level-card');
  game = await readKv(page, 'game');
  console.log('Игра после трёх шагов:', JSON.stringify({ xp: game.xp, combo: game.combo, best: game.bestCombo, unlocked: Object.keys(game.unlocked) }));
  console.log('Сегодня:', await text(page.locator('.level-card')));
  await page.screenshot({ path: SHOTS + 'gm4-today.png' });
  await noOverflow('сегодня');

  // достижения
  await page.locator('.level-card').click();
  await page.waitForSelector('.ach-list');
  await page.screenshot({ path: SHOTS + 'gm5-awards.png' });
  console.log('Достижения:', await text(page.locator('.screen .row').first()), '|', await text(page.locator('.stats').first()));
  await noOverflow('достижения');
  await page.getByRole('button', { name: 'Назад' }).click();

  // игры
  await page.getByRole('button', { name: /Игры на слова/ }).click();
  await page.waitForSelector('.game-card');
  await page.screenshot({ path: SHOTS + 'gm6-games.png' });
  console.log('Игры:', await text(page.locator('.learn-body .sub').first()));
  // спринт: 10 верных, потом ошибки до конца времени
  await page.getByRole('button', { name: 'Играть: спринт' }).click();
  await page.waitForSelector('[data-game="sprint"]');
  await page.screenshot({ path: SHOTS + 'gm7-sprint.png' });
  for (let i = 0; i < 10; i += 1) {
    const a = Number(await page.locator('[data-game="sprint"]').getAttribute('data-answer'));
    const before = await page.locator('.quiz-word .ko').innerText();
    await page.locator('.option').nth(a).click();
    await page.waitForFunction((b) => document.querySelector('.quiz-word .ko')?.textContent !== b, before);
  }
  for (let i = 0; i < 40 && (await page.locator('[data-game="sprint"]').count()); i += 1) {
    const a = Number(await page.locator('[data-game="sprint"]').getAttribute('data-answer'));
    await page.locator('.option').nth((a + 1) % 4).click().catch(() => {});
    await page.waitForTimeout(850);
  }
  await page.waitForSelector('.score-big');
  await page.waitForTimeout(500);
  await page.screenshot({ path: SHOTS + 'gm8-sprint-result.png' });
  console.log('Спринт:', await text(page.locator('.done')));
  await noOverflow('итог спринта');
  await page.getByRole('button', { name: 'К играм' }).click();
  // пары
  await page.getByRole('button', { name: 'Играть: пары на скорость' }).click();
  await page.waitForSelector('[data-game="pairs"]');
  await page.screenshot({ path: SHOTS + 'gm9-pairs.png' });
  const kos = await page.locator('.pair.ko').evaluateAll((els) => els.map((e) => e.getAttribute('data-pair')));
  // одна ошибка: первое слово с чужим переводом
  await page.locator(`.pair.ko[data-pair="${kos[0]}"]`).click();
  await page.locator(`.pair:not(.ko)[data-pair="${kos[1]}"]`).click();
  for (const ko of kos) {
    await page.locator(`.pair.ko[data-pair="${ko}"]`).click();
    await page.locator(`.pair:not(.ko)[data-pair="${ko}"]`).click();
  }
  await page.waitForSelector('.score-big');
  await page.waitForTimeout(400);
  await page.screenshot({ path: SHOTS + 'gm10-pairs-result.png' });
  console.log('Пары:', await text(page.locator('.done')));
  await page.getByRole('button', { name: 'К играм' }).click();
  // на слух
  await page.getByRole('button', { name: 'Играть: на слух' }).click();
  await page.waitForSelector('[data-game="listen"]');
  for (let i = 0; i < 10; i += 1) {
    const a = Number(await page.locator('[data-game="listen"]').getAttribute('data-answer'));
    await page.locator('.option').nth(i === 4 ? (a + 1) % 4 : a).click();
    if (i === 4) await page.screenshot({ path: SHOTS + 'gm11-listen.png' });
    await page.locator('.learn-foot .btn').click();
  }
  await page.waitForSelector('.score-big');
  await page.waitForTimeout(400);
  await page.screenshot({ path: SHOTS + 'gm12-listen-result.png' });
  console.log('На слух:', await text(page.locator('.done')));
  await page.getByRole('button', { name: 'К играм' }).click();
  console.log('Меню после игр:', (await page.locator('.game-card .rec').allInnerTexts()).join(' | '));
  await page.getByRole('button', { name: 'Закрыть игры' }).click();

  // повторение карточек
  await page.getByRole('button', { name: /^Повторить/ }).click();
  await page.waitForSelector('.flash');
  for (let i = 0; i < 60 && (await page.locator('.flash').count()); i += 1) {
    await page.getByRole('button', { name: 'Показать ответ' }).click();
    const good = page.getByRole('button', { name: /^Помню/ });
    if (await good.count()) await good.click(); else await page.getByRole('button', { name: 'Дальше' }).click();
    await page.waitForTimeout(40);
  }
  await page.waitForSelector('.done-mark');
  await page.waitForTimeout(500);
  await page.screenshot({ path: SHOTS + 'gm13-review-done.png' });
  console.log('Повторение:', await text(page.locator('.done')));
  await page.getByRole('button', { name: 'Готово' }).click();

  // настройки: цель дня
  await page.getByRole('button', { name: /Сегодня/ }).click();
  await page.getByRole('button', { name: 'Настройки' }).click();
  const card = page.locator('.card', { hasText: 'Цель на день' });
  await card.getByRole('button', { name: '30', exact: true }).click();
  await page.screenshot({ path: SHOTS + 'gm14-settings.png' });
  await page.getByRole('button', { name: 'Назад' }).click();
  await page.waitForSelector('.xpbar.goal');
  console.log('Сегодня с целью:', await text(page.locator('.level-card')));
  await page.screenshot({ path: SHOTS + 'gm15-today-goal.png' });

  // карта: звёзды и повтор шага
  await page.getByRole('button', { name: /Темы/ }).click();
  await page.locator('.building').nth(1).click();
  await page.waitForSelector('.step-row.tap');
  await page.screenshot({ path: SHOTS + 'gm16-map-stars.png' });
  console.log('Лист темы:', await text(page.locator('.sheet .sub').last()));
  await page.locator('.step-row.tap').nth(1).click();
  await page.waitForSelector('.learn[data-step]');
  r = await playStep(page);
  await page.waitForSelector('.xp-pill');
  console.log('Повтор шага 2:', await text(page.locator('.done')));
  const rows = await page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('korean-app');
    req.onsuccess = () => { const g = req.result.transaction('steps').objectStore('steps').getAll(); g.onsuccess = () => resolve(g.result.filter((x) => !x.skipped).map((x) => `${x.id}:${x.correct}/${x.total}`)); };
  }));
  console.log('Шаги в базе:', rows.join(' '));
  game = await readKv(page, 'game');
  console.log('Игра в конце:', JSON.stringify(game));
  console.log(problems.length ? 'ПРОБЛЕМЫ:\n' + problems.join('\n') : 'Проблем нет');
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message.split('\n').slice(0, 8).join('\n')); console.log(problems.join('\n')); process.exit(1); });
