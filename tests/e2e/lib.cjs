// Общие помощники сквозных проверок
async function readKv(page, key) {
  return page.evaluate((k) => new Promise((resolve, reject) => {
    const req = indexedDB.open('korean-app');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('kv', 'readonly');
      const g = tx.objectStore('kv').get(k);
      g.onsuccess = () => { resolve(g.result ? g.result.v : null); req.result.close(); };
      g.onerror = () => reject(g.error);
    };
  }), key);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Пройти текущий шаг до экрана завершения. wrongEvery: каждое N-е упражнение отвечаем неверно */
async function playStep(page, { wrongEvery = 0, onItem } = {}) {
  let exercises = 0;
  let maxCombo = 0;
  for (let guard = 0; guard < 90; guard += 1) {
    if (await page.locator('.done-mark').count()) return { exercises, maxCombo, finished: true };
    const session = await readKv(page, 'session');
    const item = session && session.items[session.idx];
    if (!item) { await page.waitForTimeout(80); continue; }
    await page.waitForSelector(`.learn[data-step="${session.stepId}"][data-idx="${session.idx}"]`, { timeout: 5000 });
    const combo = await page.locator('.combo').count() ? Number((await page.locator('.combo').innerText()).trim()) : 0;
    maxCombo = Math.max(maxCombo, combo);
    if (onItem) await onItem(item, session);
    if (item.k === 'choice') {
      exercises += 1;
      const wrong = wrongEvery && exercises % wrongEvery === 0;
      await page.locator('.option').nth(wrong ? (item.answer + 1) % item.options.length : item.answer).click();
      await page.locator('.learn-foot .btn').click();
    } else if (item.k === 'build') {
      exercises += 1;
      for (const token of item.answer) await page.locator('.bank .tile:not(.used)', { hasText: new RegExp('^' + esc(token) + '$') }).first().click();
      await page.locator('.learn-foot .btn').click();
      await page.locator('.learn-foot .btn').click();
    } else if (item.k === 'pairs') {
      exercises += 1;
      for (const [ko, ru] of item.pairs) {
        await page.locator('.pair.ko', { hasText: new RegExp('^' + esc(ko) + '$') }).click();
        await page.locator('.pair:not(.ko)', { hasText: new RegExp('^' + esc(ru) + '$') }).first().click();
      }
      await page.locator('.learn-foot .btn').click();
    } else {
      await page.locator('.learn-foot .btn').click();
    }
    for (let w = 0; w < 200; w += 1) {
      if (await page.locator('.done-mark').count()) break;
      const cur = await readKv(page, 'session');
      if (cur && (cur.stepId !== session.stepId || cur.idx !== session.idx)) break;
      await page.waitForTimeout(25);
    }
  }
  return { exercises, maxCombo, finished: false };
}
module.exports = { readKv, playStep, esc };
