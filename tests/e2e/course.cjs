// Все шаги, без пропуска алфавита. Быстрый проход по DOM в отдельном профиле.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.env.URL || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
      locale: 'ru-RU',
      timezoneId: 'Asia/Seoul',
    });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(url);
    await page.locator('.hero .btn').click();
    await page.waitForSelector('.learn[data-step]');
    await page.exposeFunction('progress', (s) => console.log(s));
    const result = await page.evaluate(async () => {
      const $ = (s) => document.querySelector(s),
        all = (s) => [...document.querySelectorAll(s)];
      const db = await new Promise((resolve, reject) => {
        const q = indexedDB.open('korean-app');
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      const get = (table, key) =>
        new Promise((resolve, reject) => {
          const store = db.transaction(table).objectStore(table);
          const q = key ? store.get(key) : store.count();
          q.onsuccess = () => resolve(q.result);
          q.onerror = () => reject(q.error);
        });
      const wait = async (predicate) => {
        const end = Date.now() + 12000;
        while (!predicate()) {
          if (Date.now() > end) throw Error((document.body.innerText || 'Пустой экран').slice(0, 360));
          await new Promise((r) => setTimeout(r, 5));
        }
      };
      const click = (el) => {
        if (!el || el.disabled) throw Error('Недоступная кнопка ' + document.body.innerText.slice(0, 120));
        el.click();
      };
      const foot = () => click($('.learn-foot .btn'));
      let steps = 0,
        items = 0,
        rules = 0,
        scenes = 0,
        max = 0;
      const overflow = [],
        uniqueScenes = new Set();
      while (steps < 500) {
        await wait(() => $('.learn[data-step]'));
        let id = $('.learn').dataset.step;
        while ($('.learn[data-step]')) {
          const current = $('.learn').dataset.idx;
          const session = (await get('kv', 'session')).v;
          if (session.stepId !== id || session.idx !== +current) throw Error('Рассинхронизация ' + id);
          const item = session.items[session.idx];
          items++;
          max = Math.max(max, session.base);
          if (item.k === 'grammar') {
            rules++;
            if (!$('.means .mean')) throw Error('Нет перевода ' + id);
          }
          if (item.k === 'dialogue') {
            scenes++;
            uniqueScenes.add(item.id);
          }
          for (const el of all('.learn-body,.learn-foot,.pair,.option,.bubble,.tile,.word-ko,.signboard')) {
            if (el.scrollWidth > el.clientWidth + 2)
              overflow.push([id, current, el.className, el.scrollWidth - el.clientWidth, el.innerText.slice(0, 30)]);
          }
          if (item.k === 'choice') {
            click(all('.option')[item.answer]);
            await Promise.resolve();
          } else if (item.k === 'build') {
            for (const t of item.answer) {
              click(all('.bank .tile:not(.used)').find((el) => el.textContent === t));
              await Promise.resolve();
            }
            foot();
            await Promise.resolve();
          } else if (item.k === 'pairs') {
            for (const [ko, ru] of item.pairs) {
              click(all('.pair.ko').find((el) => el.textContent === ko));
              await Promise.resolve();
              click(all('.pair:not(.ko)').find((el) => el.textContent === ru));
              await Promise.resolve();
            }
          }
          foot();
          await wait(() => $('.done-mark') || ($('.learn[data-step]') && $('.learn').dataset.idx !== current));
        }
        steps++;
        if (steps % 25 === 0) await window.progress({ steps, id, items, overflow: overflow.length });
        const next = all('.done .btn').find((el) => el.textContent === 'Ещё один шаг');
        if (!next) break;
        click(next);
        await Promise.resolve();
      }
      return {
        steps,
        items,
        rules,
        scenes,
        uniqueScenes: uniqueScenes.size,
        max,
        overflow: overflow.slice(0, 30),
        saved: await get('steps'),
        cards: await get('cards'),
      };
    });
    console.log(JSON.stringify(result));
    assert.equal(result.saved, result.steps);
    assert.equal(result.cards, 954);
    assert.equal(result.steps, 378);
    assert.equal(result.rules, 66);
    assert.equal(result.uniqueScenes, 44);
    assert.equal(result.scenes, 74);
    assert.ok(result.max <= 24);
    assert.deepEqual(result.overflow, []);
    assert.deepEqual([...new Set(errors)], []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
