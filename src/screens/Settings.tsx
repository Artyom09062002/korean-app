import {forgetTemporaryKey} from '../key';
import { OfflineAudio } from './OfflineAudio';
import { useEffect, useRef, useState } from 'react';
import { KeySettings } from './Practice';
import type { Go } from '../App';
import { speak, voiceInfo } from '../audio';
import { HANGUL_UNIT, TOPIC_UNITS, UNITS } from '../content';
import { dayKey, db, exportBackup, importBackup, isBackup, kvSet, resetAll, type Backup } from '../db';
import { ensureGame } from '../game';
import { useCards, useDone, useHangulSkipped, useSettings } from '../hooks';
import { restoreHangul } from '../srs';
import { SkipHangulSheet } from '../ui/SkipHangul';
import { Icon } from '../ui/Icon';

const GOALS: { v: number; label: string }[] = [
  { v: 0, label: 'Нет' },
  { v: 30, label: '30' },
  { v: 60, label: '60' },
  { v: 100, label: '100' },
];

const RATES: { v: number; label: string }[] = [
  { v: 1, label: 'Обычная' },
  { v: 0.75, label: 'Медленнее' },
  { v: 0.5, label: 'Медленно' },
];

export function SettingsScreen({ go, practiceUnit }: { go: Go; practiceUnit?: string }) {
  const settings = useSettings();
  const done = useDone();
  const cards = useCards();
  const fileRef = useRef<HTMLInputElement>(null);
  const [voice, setVoice] = useState(voiceInfo());
  const [pending, setPending] = useState<Backup | null>(null);
  const [message, setMessage] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [skip, setSkip] = useState(false);
  const skipped = useHangulSkipped();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [reports, setReports] = useState(0);

  useEffect(() => {
    const id = window.setTimeout(() => setVoice(voiceInfo()), 600);
    void navigator.storage?.persisted?.().then(setPersisted);
    void db.reports.count().then(setReports);
    return () => window.clearTimeout(id);
  }, []);

  const update = (patch: Partial<typeof settings>) => kvSet('settings', { ...settings, ...patch });

  const save = async () => {
    const data = await exportBackup().catch(() => null);
    if (!data) {
      setMessage('Не удалось прочитать данные на устройстве. Повторите попытку.');
      return;
    }
    const name = `korean-backup-${dayKey(Date.now())}.json`;
    const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Резервная копия: корейский' });
        setMessage('Копия передана. Сохраните её в «Файлы» или отправьте себе.');
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setMessage(`Файл ${name} сохранён в загрузки.`);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data: unknown = JSON.parse(await file.text());
      if (!isBackup(data)) throw new Error('format');
      setPending(data);
      setMessage('');
    } catch {
      setPending(null);
      setMessage('Это не похоже на резервную копию приложения. Выберите файл korean-backup-….json.');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const restore = async () => {
    if (!pending) return;
    try {
      await importBackup(pending);
      await ensureGame();
      setMessage('Прогресс восстановлен из копии. Ключ устройства не менялся.');
    } catch {
      setMessage('Не удалось восстановить данные. Проверьте файл и свободное место.');
    }
    setPending(null);
  };

  const reset = async () => {
    await resetAll();
    forgetTemporaryKey();
    await ensureGame();
    setConfirmReset(false);
    setMessage('Прогресс сброшен. Можно начать сначала.');
  };

  const totalSteps = UNITS.reduce((n, u) => n + u.steps.length, 0);
  const hangulLeft = done ? HANGUL_UNIT.steps.filter((s) => !done.has(s.id)).length : 0;

  return (
    <>
    <div className="screen">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Назад" onClick={() => go(practiceUnit ? {name:'practice', unitId:practiceUnit} : { name: 'today' })}>
          <Icon name="back" size={22} stroke={2.5} />
        </button>
        <h1 className="h1">Настройки</h1>
      </div>

      <KeySettings onChat={() => go({name:'practice', unitId:practiceUnit ?? TOPIC_UNITS[0].id})} />

      <div className="card">
        <h2 className="h2">В своём темпе</h2>
        <div className="switch-row">
          <span className="grow" style={{ fontSize: 15, fontWeight: 700 }}>Показывать очки, звёзды и серии</span>
          <button type="button" className={'switch '+(settings.scores?'on':'')} role="switch" aria-checked={settings.scores} aria-label="Показывать очки, звёзды и серии" onClick={()=>update({scores:!settings.scores})}><i/></button>
        </div>
        {!settings.scores && <p className="sub">Прогресс сохраняется. Все награды можно посмотреть отдельно.</p>}
        {settings.scores && <>
        <div className="sub">Цель на день в очках. Один шаг даёт 15–25 очков. Без цели приложение просто считает очки и ничего не требует.</div>
        <div className="seg four">
          {GOALS.map((g) => (
            <button type="button" key={g.v} className={settings.goal === g.v ? 'on' : ''} aria-pressed={settings.goal === g.v} onClick={() => update({ goal: g.v })}>
              {g.label}
            </button>
          ))}
        </div>
        </>}
        <div className="switch-row">
          <span className="grow" style={{ fontSize: 15, fontWeight: 700 }}>Больше времени на ответ в диалоге с ИИ</span>
          <button type="button" className={'switch '+(settings.longPause?'on':'')} role="switch" aria-checked={settings.longPause} aria-label="Больше времени на ответ" onClick={()=>update({longPause:!settings.longPause})}><i/></button>
        </div>
        <p className="sub">После последнего слова микрофон ждёт {settings.longPause?'2,5':'1,5'} секунды. Можно спокойно подобрать следующее слово.</p>
        <div className="switch-row">
          <span className="grow" style={{ fontSize: 15, fontWeight: 700 }}>Звуки ответов и побед</span>
          <button type="button" className={`switch ${settings.sounds ? 'on' : ''}`} role="switch" aria-checked={settings.sounds} aria-label="Звуки ответов и побед" onClick={() => update({ sounds: !settings.sounds })}>
            <i />
          </button>
        </div>
        <button type="button" className="btn ghost small" onClick={() => go({ name: 'awards' })}>
          Открыть достижения
        </button>
      </div>

      <div className="card">
        <h2 className="h2">Звук</h2>
        <div className="sub">Голоса курса созданы ИИ заранее. Слушайте без ключа и оплаты за воспроизведение.</div>
        <div className="seg">
          {RATES.map((r) => (
            <button type="button" key={r.v} className={settings.rate === r.v ? 'on' : ''} aria-pressed={settings.rate === r.v} onClick={() => update({ rate: r.v })}>
              {r.label}
            </button>
          ))}
        </div>
        <div className="switch-row">
          <span className="grow" style={{ fontSize: 15, fontWeight: 700 }}>Произносить новое слово сразу</span>
          <button type="button" className={`switch ${settings.autoplay ? 'on' : ''}`} role="switch" aria-checked={settings.autoplay} aria-label="Произносить новое слово сразу" onClick={() => update({ autoplay: !settings.autoplay })}>
            <i />
          </button>
        </div>
        <button type="button" className="btn ghost small" onClick={() => speak('안녕하세요. 만나서 반갑습니다.', settings.rate)}>
          <Icon name="speaker" size={20} />
          Проверить звук
        </button>
        <OfflineAudio />
        <div className="sub">
          {!voice.supported
            ? 'Для фраз без записи нужен браузер с поддержкой синтеза речи.'
            : voice.name
              ? `Для фраз без записи используется голос устройства ${voice.name}.`
              : 'Для новых фраз вне курса можно добавить голос на iPhone. Настройки → Универсальный доступ → Устный контент → Голоса → Корейский. Если звука нет, проверьте беззвучный режим.'}
        </div>
      </div>

      <div className="card">
        <h2 className="h2">Резервная копия</h2>
        <div className="sub">Прогресс хранится только на этом телефоне. Раз в пару недель сохраняйте копию: она пригодится при смене телефона или переустановке.</div>
        <button type="button" className="btn small" onClick={save}>
          Сохранить копию
        </button>
        <button type="button" className="btn ghost small" onClick={() => fileRef.current?.click()}>
          Восстановить из файла
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => pick(e.target.files?.[0])} />
        {pending && (
          <div className="banner" style={{ flexDirection: 'column' }}>
            <span>
              В копии от {new Date(pending.exportedAt).toLocaleDateString('ru-RU')}: шагов {pending.steps.length}, карточек {pending.cards.length}. Текущий прогресс на телефоне будет заменён.
            </span>
            <div className="row" style={{ alignSelf: 'stretch' }}>
              <button type="button" className="btn small" style={{ flex: 1 }} onClick={restore}>
                Заменить
              </button>
              <button type="button" className="btn ghost small" style={{ flex: 1 }} onClick={() => setPending(null)}>
                Отмена
              </button>
            </div>
          </div>
        )}
        {message && <div className="note" role="status">{message}</div>}
      </div>

      <div className="card">
        <h2 className="h2">Как поставить на iPhone</h2>
        <ol className="steps-ol">
          <li>Откройте адрес приложения в Safari.</li>
          <li>Нажмите «Поделиться» (квадрат со стрелкой).</li>
          <li>Выберите «На экран Домой» и подтвердите.</li>
          <li>Запускайте с иконки: уроки, карточки и шпаргалка работают без интернета.</li>
        </ol>
      </div>

      <div className="card">
        <h2 className="h2">О приложении</h2>
        <div className="kv"><span>Пройдено шагов</span><span>{done?.size ?? 0} из {totalSteps}</span></div>
        <div className="kv"><span>Слов в карточках</span><span>{cards?.length ?? 0}</span></div>
        <div className="kv"><span>Готовый контент</span><span>хангыль и темы 1–{TOPIC_UNITS.length}</span></div>
        <div className="kv"><span>Защита данных от очистки</span><span>{persisted === null ? 'неизвестно' : persisted ? 'включена' : 'не включена'}</span></div>
        <div className="kv"><span>Заметок об ошибках в уроках</span><span>{reports}</span></div>
        <div className="kv"><span>Версия</span><span>1.2.1 · Корейский для жизни</span></div>
      </div>

      <div className="card">
        <h2 className="h2">Блок хангыля</h2>
        {skipped === undefined ? null : skipped > 0 ? (
          <>
            <div className="sub">Вы пропустили уроки алфавита. Их можно вернуть в очередь: карточки и пройденные темы останутся на месте.</div>
            <button type="button" className="btn ghost small" onClick={() => void restoreHangul()}>
              Вернуть уроки хангыля
            </button>
          </>
        ) : hangulLeft > 0 ? (
          <>
            <div className="sub">Уже читаете по-корейски? Блок алфавита можно пропустить и сразу перейти к темам.</div>
            <button type="button" className="btn ghost small" onClick={() => setSkip(true)}>
              Я уже знаю хангыль
            </button>
          </>
        ) : (
          <div className="sub">Все уроки алфавита пройдены. Открыть любой из них снова можно на вкладке «Темы».</div>
        )}
      </div>

      <div className="card">
        <h2 className="h2">Начать заново</h2>
        {confirmReset ? (
          <>
            <div className="sub">Будут удалены шаги, карточки, история повторений и ключ OpenAI. Прогресс можно вернуть из копии. Ключ придётся ввести заново.</div>
            <div className="row">
              <button type="button" className="btn danger" style={{ flex: 1 }} onClick={reset}>
                Удалить прогресс
              </button>
              <button type="button" className="btn ghost small" style={{ flex: 1 }} onClick={() => setConfirmReset(false)}>
                Отмена
              </button>
            </div>
          </>
        ) : (
          <button type="button" className="btn danger" onClick={() => setConfirmReset(true)}>
            Сбросить прогресс
          </button>
        )}
      </div>
    </div>
    {skip && <SkipHangulSheet onClose={() => setSkip(false)} />}
    </>
  );
}
