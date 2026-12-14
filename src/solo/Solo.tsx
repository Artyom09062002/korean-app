import { useEffect, useRef, useState } from 'react';
import { kvSet } from '../db';
import { useKv, useSettings } from '../hooks';
import { sfx } from '../sfx';
import { Icon } from '../ui/Icon';
import { Portal } from './Portal';
import { ranks, scenes, type Scene, type Track } from './course';
import {
  choices, clips, clipUrl, countDone, empty, languageKey, nextScene, progressKey,
  readProgress, reviewFor, save, type Progress, type Result,
} from './progress';
import './solo.css';

type Clip = typeof clips[number];
type Rank = typeof ranks[number];
type Round = {
  scene?: Scene;
  items: Clip[];
  index: number;
  options: string[];
  picked?: string;
  hint: boolean;
  finished?: boolean;
  intro?: boolean;
};
const languages = { ko: 'Корейский', ja: 'Японский' };

function usePlayer(track: Track) {
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState('');
  const [heardId, setHeardId] = useState('');
  const [error, setError] = useState(false);
  function stop() {
    const audio = player.current;
    if (audio) {
      audio.onplaying = audio.onended = audio.onerror = null;
      audio.pause();
    }
    player.current = null;
    setPlaying('');
  }
  useEffect(() => {
    const pause = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', pause);
    return () => {
      document.removeEventListener('visibilitychange', pause);
      stop();
    };
  }, []);

  function play(list: Clip[], rate = 1) {
    stop();
    setError(false);
    const audio = new Audio();
    player.current = audio;
    function fail() {
      if (player.current !== audio) return;
      stop();
      setError(true);
    }
    function run(i: number) {
      if (player.current !== audio) return;
      if (i === list.length) { stop(); return; }
      const id = list[i].id;
      setPlaying(id);
      audio.onplaying = () => { if (player.current === audio) setHeardId(id); };
      audio.onerror = fail;
      audio.onended = () => run(i + 1);
      audio.src = clipUrl(track, id);
      audio.playbackRate = rate;
      audio.play().catch(fail);
    }
    run(0);
  }
  function reset() { stop(); setHeardId(''); setError(false); }
  return { play, stop, playing, error, heardId, reset };
}

function Watch({ rank, track, progress, toggle }: {
  rank: Rank; track: Track; progress: Progress; toggle: () => void;
}) {
  const done = progress.watched.includes(rank.grade);
  return <div className="solo-watch">
    <h3 className="h2">Проверка на серии · {rank.grade}</h3>
    <p>{rank.watch}</p>
    <a target="_blank" rel="noopener noreferrer" href={track === 'ko'
      ? 'https://www.crunchyroll.com/watch/GJWU204KD/im-used-to-it'
      : 'https://www.crunchyroll.com/series/GDKHZEJ0K/solo-leveling'}>Открыть на Crunchyroll</a>
    <p className="sub">Выберите аудио {track === 'ko' ? '한국어' : '日本語'}. Доступ зависит от региона и подписки.</p>
    <button className="solo-toggle" aria-pressed={done} onClick={toggle}>
      <span>{done && <Icon name="check" size={17}/>}</span>Получилось без перевода
    </button>
  </div>;
}

export function Solo() {
  const chosen = useKv<Track>(languageKey, 'ko');
  if (chosen === undefined) return <main className="screen"/>;
  const track = chosen === 'ja' ? 'ja' : 'ko';
  return <Course key={track} track={track}/>;
}

function Course({track}: {track: Track}) {
  const stored = useKv(progressKey(track), empty);
  const p = readProgress(stored);
  const { autoplay, rate } = useSettings();
  const { play, stop, playing, error, heardId, reset } = usePlayer(track);
  const [round, setRound] = useState<Round>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [transcript, setTranscript] = useState(false);
  const [watchGrade, setWatchGrade] = useState('');
  const retry = reviewFor(p);
  const target = nextScene(p);
  const heard = Object.values(p.results).filter(v => v === 'heard').length;

  function persist(op: Promise<void>) {
    setSaving(true);
    setSaveFailed(false);
    void op.catch(() => setSaveFailed(true)).finally(() => setSaving(false));
  }
  function step(items: Clip[], index: number, scene?: Scene) {
    reset();
    setTranscript(false);
    setRound({ items, index, scene, options: choices(items[index].line.answers), hint: false });
    if (autoplay) play([items[index]], rate);
  }
  function start(scene?: Scene, restart = false) {
    const items = scene ? clips.filter(c => c.scene === scene) : choices(retry).slice(0, 3);
    if (!items.length) return;
    const index = scene && !restart ? items.findIndex(c => !p.results[c.id]) : 0;
    if (scene && ranks.at(-1)?.scenes.includes(scene) && index <= 0) {
      reset();
      setRound({items, index: 0, scene, intro: true, options: [], hint: false});
      if (autoplay) play(items);
    } else step(items, Math.max(0, index), scene);
  }
  function choose(option: string) {
    if (!round || round.picked || saving) return;
    stop();
    const {id, line} = round.items[round.index];
    const correct = option === line.answers[0];
    const result: Result = !correct ? 'miss' : round.hint ? 'hint' : 'heard';
    persist(save(track, {id, result}));
    setRound({...round, picked: option});
    sfx(correct ? 'ok' : 'bad');
  }
  function advance() {
    if (!round) return;
    stop();
    if (round.index + 1 < round.items.length) step(round.items, round.index + 1, round.scene);
    else {
      setRound({...round, finished: true});
      sfx('win');
    }
  }
  function exit() {
    stop();
    setRound(undefined);
  }
  const watch = (rank: Rank) => <Watch rank={rank} track={track} progress={p}
    toggle={() => persist(save(track, {grade: rank.grade}))}/>;
  const saveNotice = saveFailed && <p role="alert" className="banner">Не удалось сохранить прогресс. Проверьте свободное место на устройстве.</p>;
  const audioNotice = error && <p role="alert" className="banner">Запись не загрузилась. Подключитесь к сети и повторите или откройте текст.</p>;

  if (stored === undefined) return <main className="screen"/>;
  if (!round) return <main className="screen solo" key="home">
    <header className="solo-title">
      <h1 className="h1">Solo Leveling</h1>
      <span lang={track}>{track === 'ko' ? '나 혼자만 레벨업' : '俺だけレベルアップな件'}</span>
    </header>
    <div className="solo-langs" role="group" aria-label="Язык озвучки">
      {(['ko','ja'] as const).map(t => <button key={t} aria-pressed={track === t}
        onClick={() => persist(kvSet(languageKey, t))}>{languages[t]}</button>)}
    </div>
    <div className="solo-hero">
      <Portal/>
      <div className="solo-over">{target ? 'Ранг ' + ranks.find(r => r.scenes.includes(target))?.grade + '  ·  3 реплики' : 'Все сцены пройдены'}</div>
      <h2>{target?.title ?? (retry.length ? 'Повтор фраз' : 'Финальный рейд')}</h2>
      <p>{target ? 'Слушайте и выбирайте перевод. Текст можно открыть.' : retry.length ? 'Снова послушайте трудные реплики.' : 'Пора смотреть серию без перевода.'}</p>
      <button className="btn white small" onClick={() => {
        if (target || retry.length) start(target);
        else { setWatchGrade('S'); document.getElementById('rank-S')?.scrollIntoView(); }
      }}><Icon name={target || retry.length ? 'headphones' : 'play'}/>
        {target ? (countDone(p, target) ? 'Продолжить сцену' : 'Начать сцену') : retry.length ? 'Повторить' : 'К заданию на серии'}</button>
    </div>
    {saveNotice}
    <div className="solo-stat">
      <div><b>На слух без текста</b><b>{heard} / {clips.length}</b></div>
      <div className="bar light"><i style={{width: heard / clips.length * 100 + '%'}}/></div>
      <div className="sub"><span>Просмотр с проверкой · {p.watched.length} / {ranks.length}</span>
        {retry.length > 0 && <button onClick={() => start()}>Повторить · {retry.length}</button>}</div>
    </div>
    <h2 className="h2">Путь до серии без перевода</h2>
    <div className="solo-path">
      {ranks.map(rank => {
        const completed = rank.scenes.every(s => countDone(p,s) === s.lines.length);
        const open = watchGrade === rank.grade;
        return <section className="solo-rank" key={rank.grade} id={'rank-' + rank.grade}>
          <div className="row">
            <strong className={'solo-grade' + (completed ? ' cleared' : '')}>{rank.grade}</strong>
            <h3>{rank.goal}</h3>
          </div>
          {rank.scenes.map(scene => {
            const n = countDone(p,scene);
            return <button className="solo-row" key={scene.id} onClick={() => start(scene)}>
              <Icon name={n === scene.lines.length ? 'check' : 'play'} size={18}/>
              <span>{scene.title}</span><small>{n} / {scene.lines.length}</small>
            </button>;
          })}
          <button className="solo-row watch" aria-expanded={open} onClick={() => setWatchGrade(open ? '' : rank.grade)}>
            <Icon name={p.watched.includes(rank.grade) ? 'check' : 'solo'} size={18}/>
            <span>Задание на серии</span><Icon name="chevron" size={18}/>
          </button>
          {open && watch(rank)}
        </section>;
      })}
    </div>
    <p className="sub">Японская дорожка — оригинал аниме, корейская — дубляж. Здесь вас ждут авторские диалоги с синтезированной речью. Прогресс для каждого языка свой.</p>
  </main>;

  const {items, index, options, picked, hint, scene, finished} = round;
  const current = items[index];
  const {line} = current;
  const answer = line.answers[0];
  const rank = ranks.find(r => scene && r.scenes.includes(scene));
  const cleared = rank?.scenes.every(s => countDone(p,s) === s.lines.length);
  const next = scene && scenes[scenes.indexOf(scene) + 1];
  const missed = items.filter(c => retry.includes(c));
  const title = scene?.title ?? 'Повтор фраз';
  function history(list: Clip[]) {
    return <div className="solo-script">
      {list.map(c => <button key={c.id} onClick={() => play([c], rate)} className={playing === c.id ? 'active' : ''}>
        <span><b lang={track}>{c.line[track]}</b>{track === 'ja' && <small lang="ja">{c.line.kana}</small>}{c.line.answers[0]}</span>
        <Icon name="speaker"/>
      </button>)}
    </div>;
  }
  if (round.intro) return <main className="screen solo" key="intro">
    <header className="row">
      <button className="icon-btn" aria-label="К списку сцен" onClick={exit}><Icon name="back"/></button>
      <h1 className="h2">{title} · Ранг S</h1>
    </header>
    <div className="solo-hero">
      <Portal/>
      <div className="solo-over">{languages[track]} · Без текста</div>
      <h2>Сцена целиком</h2>
      <p>Сначала уловите общий смысл. Потом разберём три реплики.</p>
      <button className="btn white small" onClick={() => playing ? stop() : play(items)}>
        <Icon name={playing ? 'stop' : 'play'}/>{playing ? 'Остановить' : 'Слушать сцену'}
      </button>
    </div>
    {audioNotice}
    <p className="note">{scene?.id === 'shadow' ? 'Почему собеседники не согласны друг с другом? Что изменилось, когда свет погас?' : 'Чего боится первый охотник? На каком условии второй согласится уйти?'}</p>
    <button className="btn" onClick={() => step(items,0,scene)}>Разобрать по фразам</button>
  </main>;
  return <main className="screen solo" key={finished ? 'end' : current.id}>
    <header className="row">
      <button className="icon-btn" aria-label="К списку сцен" onClick={exit}><Icon name="back"/></button>
      <div className="grow"><p className="sub">{languages[track]}{rank && ' · Ранг ' + rank.grade}</p><h1 className="h2">{title}</h1></div>
      {!finished && <b>{index + 1} / {items.length}</b>}
    </header>
    {saveNotice}
    {finished ? <>
      <div className="solo-hero">
        <Portal/>
        <div className="solo-over">{scene ? 'Сцена пройдена' : 'Повтор завершён'}</div>
        <h2>{items.length - missed.length} из {items.length} на слух</h2>
        <p>{missed.length ? 'Трудные фразы остались в повторении.' : 'Все реплики понятны без текста.'}</p>
        <button className="btn white small" onClick={() => playing ? stop() : play(items)}>
          <Icon name={playing ? 'stop' : 'play'}/>{playing ? 'Остановить' : scene ? 'Слушать всю сцену' : 'Слушать подряд'}
        </button>
      </div>
      {audioNotice}
      <button className="solo-link" aria-expanded={transcript} onClick={() => setTranscript(!transcript)}>{transcript ? 'Скрыть текст' : 'Показать текст и перевод'}</button>
      {transcript && history(items)}
      {cleared && rank && watch(rank)}
      {missed.length > 0 && <button className="btn ghost small" onClick={() => step(choices(missed),0)}>Повторить трудные фразы</button>}
      {next ? <button className="btn small" onClick={() => start(next)}>Дальше · {next.title}</button>
        : <button className="btn small" onClick={exit}>К списку сцен</button>}
      {scene && <button className="solo-link" onClick={() => start(scene,true)}>Пройти заново</button>}
    </> : <>
      <div className="solo-player">
        <div className="solo-wave" aria-hidden="true" data-active={playing === current.id}>
          {[6,10,19,14,7,18,30,22,13,24,37,30,20,9,16,27,19,13,7,14,9,5].map((h,i) =>
            <i key={i} style={{height:h, animationDelay: -i * 0.13 + 's'}}/>)}
        </div>
        <div className="row">
          <button onClick={() => play([current],rate)}><Icon name="speaker" size={20}/>Слушать</button>
          <button onClick={() => play([current],Math.min(rate, .75))}>Медленно</button>
        </div>
        {!hint && !picked ? <button className="solo-show" onClick={() => setRound({...round,hint:true})}>Показать текст</button>
          : <div className="solo-phrase"><b lang={track}>{line[track]}</b>{track === 'ja' && <small lang="ja">{line.kana}</small>}</div>}
      </div>
      {audioNotice}
      <div className="solo-options">
        <h2 className="h2">{heardId !== current.id && !hint && !picked ? 'Сначала послушайте реплику' : 'Что прозвучало?'}</h2>
        {options.map(o => <button key={o} onClick={() => choose(o)} disabled={!!picked || saving || (!hint && heardId !== current.id)}
          className={!picked ? '' : o === answer ? 'right' : o === picked ? 'wrong' : ''}>
          {o}{picked && (o === answer || o === picked) && <Icon name={o === answer ? 'check' : 'close'}/>}
        </button>)}
      </div>
      {picked && <>
        <div className="note" role="status"><b>{picked !== answer ? 'В повторение' : hint ? 'Верно с подсказкой' : 'Верно на слух'}</b> · {line.tip[track]}</div>
        <button className="btn small" disabled={saving} onClick={advance}>{index + 1 === items.length ? 'К результату' : 'Дальше'}</button>
      </>}
      {index > 0 && scene && <details><summary>Предыдущие реплики · {index}</summary>{history(items.slice(0,index))}</details>}
    </>}
  </main>;
}
