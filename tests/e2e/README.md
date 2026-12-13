# Сквозные сценарии

Сценарии для Playwright, которые проходят приложение в окне размером с iPhone. В автотесты (`npm test`) они не входят и запускаются вручную.

```bash
npm run build
npx vite preview --port 4173 --host 127.0.0.1 &
npm install --no-save playwright && npx playwright install chromium
mkdir -p /tmp/e2e/shots
node tests/e2e/district.cjs   # все шаги тем 17–22
node tests/e2e/game.cjs       # очки, уровни, достижения, мини-игры
node tests/e2e/grammar.cjs    # справочник
node tests/e2e/means.cjs      # блок «Прямой перевод» у правил
node tests/e2e/skip.cjs       # пропуск хангыля
```

Переменные окружения: `URL` (адрес приложения), `SHOTS` (папка для снимков экрана), `TOPICS` для `district.cjs` (короткие названия тем через запятую).
Каждый сценарий в конце печатает «Проблем нет» или список проблем.
