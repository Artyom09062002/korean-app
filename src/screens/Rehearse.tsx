import { Fragment, useEffect, useRef, useState } from 'react';
import { JumpToLine, PastLine, useDialogueScroll } from '../ui/DialogueHistory';
import type { Go } from '../App';
import { stopSpeaking } from '../audio';
import { kvSet } from '../db';
import { useKv, useSettings } from '../hooks';
import { sceneImage } from '../images';
import { CHECKS, ROUNDS, SCENES, SKILLS, recordSkill, skillFor, type Mode, type Rating, type Round, type Skills } from '../rehearsal';
import { playRound, type Position } from '../rolePlayer';
import { Art } from '../ui/common';
import { Icon } from '../ui/Icon';
import { SaveLine } from './Repeat';

const modes: [Mode, string, string][] = [
  ['guide', 'С опорой', 'Читайте свою фразу вслух во время паузы. Затем прозвучит образец.'],
  ['memory', 'По памяти', 'Ответьте по смыслу до того, как прозвучит образец. Перевод собеседника можно открыть.'],
  ['headphones', 'На слух', 'Слушайте без касаний. Повторяйте свою реплику после образца. Две сцены одной темы подряд.'],
];

export function SkillList({ go }: { go: Go }) {
  const skills = useKv<Skills>(SKILLS, {});
  const passed = CHECKS.filter((x) => skillFor(skills, x.scene.id) === 'alone').length;
  return (
    <section className="card skill-list">
      <div className="row">
        <h2 className="h2 grow">Что я уже могу</h2>
        <b>
          {passed} из {CHECKS.length}
        </b>
      </div>
      <div className="sub">Четыре ситуации без готового ответа. Результат отмечаете сами.</div>
      {CHECKS.map(({ scene }) => {
        const status = skillFor(skills, scene.id);
        return (
          <button
            type="button"
            className={'skill-row ' + (status ?? '')}
            key={scene.id}
            onClick={() => go({ name: 'rehearse', id: scene.id })}
          >
            <span className="skill-dot">
              <Icon name={status === 'alone' ? 'check' : status ? 'clock' : 'play'} size={18} />
            </span>
            <span className="grow">
              <b>{scene.title}</b>
              <span className="sub">{status === 'alone' ? 'Получилось самостоятельно' : status ? 'Ещё с подсказкой' : 'Попробовать'}</span>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        );
      })}
    </section>
  );
}

export function Rehearse({ go, id }: { go: Go; id?: string }) {
  const [selected, setSelected] = useState(id);
  const [filter, setFilter] = useState('');
  const skills = useKv<Skills>(SKILLS, {});
  const round = ROUNDS.find((x) => x.scene.id === selected);
  const choose = (target?: string) => {
    stopSpeaking();
    setFilter('');
    setSelected(target);
  };
  if (round) return <Run key={round.scene.id} round={round} go={go} choose={choose} />;
  const needle = filter.trim().toLowerCase();
  const available = SCENES.filter((x) => (x.unit.short + ' ' + x.scene.title + ' ' + x.scene.place).toLowerCase().includes(needle));
  return (
    <div className="screen role-list">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="На главную" onClick={() => go({ name: 'today' })}>
          <Icon name="back" />
        </button>
        <div>
          <div className="eyebrow">Без микрофона и ключа</div>
          <h1 className="h1">Говорить</h1>
        </div>
      </div>
      <input
        className="input"
        type="search"
        aria-label="Поиск ситуации"
        placeholder="Кафе, такси, аптека…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {!needle && (
        <SkillList
          go={(r) => {
            if (r.name === 'rehearse') choose(r.id);
          }}
        />
      )}
      <h2 className="h2">Диалоги по ролям · {available.length}</h2>
      {available.map(({ unit, scene, image }) => (
        <button key={scene.id} type="button" className="role-option" onClick={() => choose(scene.id)}>
          <Art name={sceneImage(image)} />
          <span className="grow">
            <span className="sub">{unit.short}</span>
            <b>{scene.title}</b>
          </span>
          <Icon name={skillFor(skills, scene.id) === 'alone' ? 'check' : 'chevron'} />
        </button>
      ))}
      {!available.length && <p className="sub">Попробуйте название темы или места.</p>}
    </div>
  );
}

function Run({ round, go, choose }: { round: Round; go: Go; choose: (id?: string) => void }) {
  const { unit, scene, task } = round;
  const [mode, setMode] = useState<Mode>(task ? 'memory' : 'guide');
  const [position, setPosition] = useState<Position>();
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const [helped, setHelped] = useState(false);
  const [rating, setRating] = useState<Rating>();
  const [error, setError] = useState('');
  const player = useRef<(() => void) | undefined>(undefined);
  const body = useRef<HTMLDivElement>(null);
  const settings = useSettings();
  const [rate, setRate] = useState(settings.rate);
  const other = mode === 'headphones' && !task ? SCENES.find((x) => x.unit.id === unit.id && x.scene.id !== scene.id) : undefined;
  const lines = other ? [...scene.lines, ...other.scene.lines] : scene.lines;
  const idx = position?.idx ?? 0;
  const line = lines[idx];
  const current = other && idx >= scene.lines.length ? other : round;
  const mine = line?.who === 'me';
  const before = position?.stage === 'your-turn';
  const hidden = mode === 'memory' && !revealed.has(idx);
  const history = useDialogueScroll(body, position ? [idx, position.stage, hidden, running, error].join(':') : null);

  function reveal(i: number) {
    setRevealed((prev) => new Set(prev).add(i));
    setHelped(true);
  }

  function previous(end: number, recap = false) {
    return lines.slice(0, end).map((l, i) => {
      const which = other && i >= scene.lines.length ? other : round;
      const own = l.who === 'me';
      const collapsed = !recap && !own && mode === 'memory' && !revealed.has(i);
      return (
        <Fragment key={i}>
          {other && (i === 0 || i === scene.lines.length) && <div className="scene-break">{which.scene.title}</div>}
          <PastLine
            name={own ? 'Ваша роль' : (which.scene.cast[l.who] ?? 'Собеседник')}
            mine={own}
            ko={l.ko}
            ru={l.ru}
            rate={rate}
            onReplay={recap ? undefined : stop}
            translation={collapsed ? 'optional' : 'open'}
            onHelp={() => setHelped(true)}
          />
          {recap && own && <SaveLine unit={which.unit.id} origin="scene" ko={l.ko} ru={l.ru} />}
        </Fragment>
      );
    });
  }
  const label = before
    ? 'Ваша очередь'
    : position?.stage === 'repeat'
      ? 'Повторите вслух'
      : mine
        ? 'Образец'
        : (current.scene.cast[line.who] ?? 'Собеседник');
  const test = CHECKS.find((x) => x.unit.id === unit.id);
  const saved = useKv<Skills>(SKILLS, {});
  const caption = mode === 'headphones' && task ? 'Повторяйте свою реплику после образца.' : modes.find((m) => m[0] === mode)![2];
  function stop() {
    player.current?.();
    player.current = undefined;
    stopSpeaking();
    setRunning(false);
  }
  function start(at: number) {
    stop();
    setError('');
    if (!position || done) {
      setRevealed(new Set());
      setHelped(mode !== 'memory');
      setRating(undefined);
    }
    setDone(false);
    setRunning(true);
    void kvSet('lastRehearsal', scene.id).catch(() => {});
    player.current = playRound(
      { ...round, scene: { ...scene, lines } },
      mode,
      rate,
      at,
      setPosition,
      () => {
        setRunning(false);
        setDone(true);
        setPosition(undefined);
        body.current?.scrollTo(0, 0);
      },
      () => {
        setRunning(false);
        setError('Звук недоступен. Проверьте корейский голос устройства или скачайте озвучку в настройках.');
      }
    );
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden && mode !== 'headphones') stop();
    };
    const exit = () => stop();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', exit);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', exit);
      player.current?.();
      stopSpeaking();
    };
  }, [mode]);
  useEffect(() => {
    if (!running || !navigator.wakeLock) return;
    let active = true,
      lock: WakeLockSentinel | undefined;
    void navigator.wakeLock
      .request('screen')
      .then((s) => {
        if (!active) void s.release();
        else lock = s;
      })
      .catch(() => {});
    return () => {
      active = false;
      void lock?.release().catch(() => {});
    };
  }, [running]);
  async function grade(r: Rating) {
    try {
      await recordSkill(scene.id, r);
      setRating(r);
    } catch {
      setError('Не удалось сохранить результат. Попробуйте ещё раз.');
    }
  }
  function switchMode(m: Mode) {
    stop();
    setMode(m);
    setRevealed(new Set());
    setDone(false);
    setPosition(undefined);
    setRating(undefined);
    setError('');
  }
  return (
    <div className="learn role-run">
      <div className="learn-head">
        <button type="button" className="icon-btn" aria-label="Все ситуации" onClick={() => choose()}>
          <Icon name="back" />
        </button>
        <div className="grow">
          <div className="eyebrow">{task ? 'Проверка' : current.unit.short}</div>
          <h1 className="h2">{current.scene.title}</h1>
        </div>
        <button type="button" className="icon-btn" aria-label="Закрыть репетицию" onClick={() => go({ name: 'today' })}>
          <Icon name="close" />
        </button>
      </div>
      {position && (
        <div className="row role-progress">
          <div className="bar light grow">
            <i style={{ width: ((idx + 1) / lines.length) * 100 + '%' }} />
          </div>
          <b className="sub">
            {idx + 1} / {lines.length}
          </b>
        </div>
      )}
      <div
        className="learn-body"
        ref={body}
        onScroll={history.onScroll}
        role={position ? 'region' : undefined}
        aria-label={position ? 'История репетиции' : undefined}
      >
        {!position && !done ? (
          <>
            <Art name={sceneImage(round.image)} alt={scene.place} />
            <div className="row">
              <h2 className="h2 grow">{task ? 'Ваша задача' : 'Репетиция по ролям'}</h2>
              <span className="sub">{lines.length} репл.</span>
            </div>
            {task && <p className="role-task">{task}</p>}
            {!task && (
              <div className="seg role-modes">
                {modes.map(([key, name]) => (
                  <button
                    type="button"
                    key={key}
                    className={key === mode ? 'on' : ''}
                    aria-pressed={key === mode}
                    onClick={() => switchMode(key)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            <p className="sub">{caption}</p>
            <div className="row role-tempo">
              <div className="grow">Темп</div>
              {[0.5, 0.75, 1].map((n) => (
                <button
                  type="button"
                  key={n}
                  className={'filter ' + (rate === n ? 'on' : '')}
                  aria-pressed={rate === n}
                  onClick={() => setRate(n)}
                >
                  {String(n).replace('.', ',')}×
                </button>
              ))}
            </div>
            {task && skillFor(saved, scene.id) && (
              <div className="sub">
                В прошлый раз {skillFor(saved, scene.id) === 'alone' ? 'получилось самостоятельно' : 'понадобилась подсказка'}.
              </div>
            )}
            {!navigator.onLine && <p className="sub">Без сети доступны скачанные записи и голос устройства.</p>}
          </>
        ) : done ? (
          <>
            <div className="role-result">
              <div className="skill-dot">
                <Icon name="check" size={28} />
              </div>
              <h2 className="h1">{rating ? (rating === 'alone' ? 'Получилось!' : 'Ещё потренируемся') : 'Как получилось?'}</h2>
              <p className="sub">
                {rating
                  ? 'Оценка сохранена на устройстве.'
                  : helped
                    ? 'Вы занимались с опорой. Попробуйте ещё раз по памяти.'
                    : 'Оцените, смогли ли вы ответить самостоятельно. Другие формулировки тоже подходят.'}
              </p>
            </div>
            {!rating && (
              <div className="row">
                <button type="button" className="btn small ghost grow" onClick={() => grade('assisted')}>
                  С подсказкой
                </button>
                {!helped && (
                  <button type="button" className="btn small grow" onClick={() => grade('alone')}>
                    Самостоятельно
                  </button>
                )}
                {helped && (
                  <button type="button" className="btn small grow" onClick={() => switchMode('memory')}>
                    По памяти
                  </button>
                )}
              </div>
            )}
            {test && !task && (
              <button type="button" className="link-card" onClick={() => choose(test.scene.id)}>
                <div className="grow">
                  <b>Изменим ситуацию</b>
                  <span>{test.task}</span>
                </div>
                <Icon name="chevron" />
              </button>
            )}
            <h2 className="h2">Диалог целиком</h2>
            <div className="line-list recap-lines">{previous(lines.length, true)}</div>
          </>
        ) : (
          <>
            <div className="role-stage">
              <Art name={sceneImage(round.image)} alt={round.scene.place} />
              {idx > 0 && <div className="line-list">{previous(idx)}</div>}
              {other && idx === scene.lines.length && <div className="scene-break">{other.scene.title}</div>}
              <div className={'role-bubble ' + (mine ? 'mine' : '')} aria-live="polite">
                <div className="eyebrow">{running ? label : label + ' · Пауза'}</div>
                {!(before && hidden) && (
                  <div className="ko" lang="ko">
                    {line.ko}
                  </div>
                )}
                {(mine || !hidden) && <p className={before && hidden ? 'role-cue' : 'sub'}>{line.ru}</p>}
                {hidden && (!mine || before) && (
                  <button type="button" className="btn quiet" onClick={() => reveal(idx)}>
                    {mine ? 'Подсказка' : 'Показать перевод'}
                  </button>
                )}
              </div>
            </div>
            {position?.duration && running ? (
              <div key={idx + '-' + position.stage} className="role-timer">
                <i style={{ animationDuration: position.duration + 'ms' }} />
              </div>
            ) : null}
          </>
        )}
        {error && (
          <p className="note" role="alert">
            {error}
          </p>
        )}
      </div>
      {history.reading && <JumpToLine onClick={history.latest} />}
      <div className="learn-foot">
        {position ? (
          <div className="row role-deck">
            <button
              type="button"
              aria-label="Повторить реплику"
              className="icon-btn"
              onClick={() => {
                history.latest();
                start(idx);
              }}
            >
              <Icon name="replay" />
            </button>
            <button
              type="button"
              className="btn grow"
              onClick={
                running
                  ? stop
                  : () => {
                      history.latest();
                      start(idx);
                    }
              }
            >
              <Icon name={running ? 'pause' : 'play'} />
              {running ? 'Пауза' : 'Продолжить'}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={idx === lines.length - 1 ? 'Завершить сцену' : 'Следующая реплика'}
              onClick={() => {
                setHelped(true);
                history.latest();
                start(idx + 1);
              }}
            >
              <Icon name="next" />
            </button>
          </div>
        ) : done ? (
          <div className="row">
            <button type="button" className="btn ghost small grow" onClick={() => start(0)}>
              Ещё раз
            </button>
            <button type="button" className="btn small grow" onClick={() => choose()}>
              Другие сцены
            </button>
          </div>
        ) : (
          <>
            <div className="role-free">
              <Icon name="speaker" size={18} /> Без микрофона и API
            </div>
            <button type="button" className="btn" onClick={() => start(0)}>
              <Icon name="play" />
              {task ? 'Начать проверку' : 'Начать репетицию'}
            </button>
            {!task && (
              <button type="button" className="talk-switch" onClick={() => go({ name: 'practice', unitId: unit.id, sceneId: scene.id })}>
                <Icon name="mic" size={18} />
                Свободный диалог с ИИ
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
