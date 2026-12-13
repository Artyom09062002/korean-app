# Сквозные сценарии

Сценарии для Playwright, которые проходят приложение в окне размером с iPhone. В автотесты (`npm test`) они не входят и запускаются вручную.

```bash
npm run build
npx vite preview --port 4173 --host 127.0.0.1 &
npm install --no-save playwright && npx playwright install chromium
mkdir -p /tmp/e2e/shots
node tests/e2e/course.cjs     # хангыль и все темы, позиции в базе, ширина экрана
node tests/e2e/conversation.cjs  # две реплики через Web Audio, остановка и сбои без платных запросов
node tests/e2e/practice.cjs   # имитация микрофона и API, проверка офлайн-запуска
node tests/e2e/audio.cjs      # реальная загрузка MP3, пауза и воспроизведение без сети
node tests/e2e/tutor.cjs      # разбор ошибки, разделение ключей по профилям и удаление
node tests/e2e/upgrade.cjs    # перенос копии, полный сброс и возврат к заданию
node tests/e2e/district.cjs   # все шаги тем 17–22
node tests/e2e/game.cjs       # очки, уровни, достижения, мини-игры
node tests/e2e/grammar.cjs    # справочник
node tests/e2e/means.cjs      # блок «Прямой перевод» у правил
node tests/e2e/skip.cjs       # пропуск хангыля
```

Переменные окружения: `URL` (адрес приложения), `SHOTS` (папка для снимков экрана), `TOPICS` для `district.cjs` (короткие названия тем через запятую).
Запускайте сценарии на локальной production-сборке. Для course.cjs и practice.cjs успех означает код завершения 0. Сценарии practice.cjs, tutor.cjs и upgrade.cjs подменяют ответы API в чистых профилях и не требуют ключа.

Для проверки переноса с прежней версии задайте OLD_URL с локальным адресом старой сборки. Без него обе сессии используют текущую версию приложения.

Для conversation.cjs нужен localhost или HTTPS с AudioWorklet. Роль микрофона выполняет поток из записей курса. Внешние запросы OpenAI и системная речь подменяются. Сценарий проверяет наличие фразы в WAV, порядок ответов, остановку и освобождение микрофона, включая ожидание разрешения.
