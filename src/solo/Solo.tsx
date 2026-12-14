import { useRef, useState } from 'react';
import { useKv, useSettings } from '../hooks';
import { Icon } from '../ui/Icon';
import { Portal } from './Portal';
import { scenes, timestamp } from './course';
import { choices, clips, progressKey, readProgress, reviewFor, save, raid, type Clip } from './progress';
import { ClipPlayer } from './Player';
import { Episode } from './Episode';
import './solo.css';

type Round = {items: Clip[]; index: number; name: string; finished?: boolean};
function options(c: Clip) {
  return choices([c.line.ru,...c.line.alternatives]);
}

export function Solo() {
  const stored = useKv(progressKey, {});
  const p = readProgress(stored);
  const {autoplay} = useSettings();
  const [episode,setEpisode]=useState(false);
  const [round,setRound]=useState<Round>();
  const [picked,setPicked]=useState('');
  const [answers,setAnswers]=useState<string[]>([]);
  const [heard,setHeard]=useState(false);
  const [help,setHelp]=useState(false);
  const [showRu,setShowRu]=useState(false);
  const [saving,setSaving]=useState(false);
  const [failed,setFailed]=useState(false);
  const screen=useRef<HTMLElement>(null);
  const retry=reviewFor(p);
  const score=Object.values(p).filter(v=>v==='heard').length;
  const target=clips.find(c=>!p[c.id]) ?? retry[0] ?? clips[0];
  function begin(items:Clip[],index:number,name:string) {
    setAnswers(options(items[index]));
    setPicked(''); setHeard(false); setHelp(false); setShowRu(false); setFailed(false);
    setRound({items,index,name});
    screen.current?.scrollTo(0,0);
  }
  function start(c:Clip) {
    begin(clips.filter(t=>t.scene===c.scene),c.index,c.scene.episode);
  }
  function answer(value:string) {
    if (!round || picked || saving) return;
    const {id,line}=round.items[round.index];
    setPicked(value);
    setSaving(true);
    void save(id, value!==line.ru ? 'miss' : (help || !heard ? 'hint' : 'heard'))
      .catch(()=>setFailed(true)).finally(()=>setSaving(false));
  }
  const exit=()=>setRound(undefined);
  if (episode) return <Episode exit={()=>setEpisode(false)}/>;
  if (stored===undefined) return <main className="screen"/>;
  if (!round) return <main className="screen solo" key="menu">
    <header className="solo-title"><h1 className="h1">Solo Leveling</h1><span lang="ko">나 혼자만 레벨업</span></header>
    <section className="solo-hero">
      <Portal/>
      <div className="solo-over">Корейский дубляж · Видео</div>
      <h2>{target.scene.title}</h2>
      <p>{target.scene.episode}<br/>Фраза {target.index+1} из {target.scene.lines.length}</p>
      <button className="btn white small" onClick={()=>start(target)}><Icon name="play"/>
        {score===clips.length?'С начала':Object.keys(p).length?'Продолжить':'Начать с видео'}</button>
    </section>
    <div className="solo-stat">
      <div><b>На слух без подсказок</b><b>{score} / {clips.length}</b></div>
      <div className="bar light"><i style={{width:score/clips.length*100+'%'}}/></div>
      {!!retry.length && <button className="sl-reveal" onClick={()=>begin(retry,0,'Повтор')}>Повторить трудные фразы · {retry.length}</button>}
    </div>
    <section className="sl-scenes">
      <h2 className="h2">Сцены по фразам</h2>
      {scenes.map(scene=>{
        const list=clips.filter(c=>c.scene===scene);
        const done=list.filter(c=>p[c.id]).length;
        return <button key={scene.id} className="sl-scene" onClick={()=>start(list.find(c=>!p[c.id]) ?? list[0])}>
          <span className={'solo-grade'+(done===list.length?' cleared':'')}>{scene.grade}</span>
          <span className="grow"><small>{scene.episode}</small><b>{scene.title}</b></span>
          <small>{done} / {list.length}</small><Icon name="play" size={18}/>
        </button>;
      })}
      <button className="sl-scene" onClick={()=>begin(raid(),0,'Ранг S')}>
        <span className="solo-grade">S</span><span className="grow"><small>Одно видео · 6 фраз</small><b>Случайный рейд</b></span><Icon name="play" size={18}/>
      </button>
    </section>
    <button className="sl-scene" onClick={()=>setEpisode(true)}><Icon name="solo" size={28}/><span className="grow">
      <b>Своя серия</b><small>Видео и субтитры с устройства</small></span><Icon name="chevron" size={18}/></button>
    <p className="sub">Видео AniplusTV доступны в Южной Корее через YouTube. Нужен интернет. Для просмотра без сети откройте свою серию.</p>
  </main>;

  const {items,index,name}=round;
  const {scene,line,id}=items[index];
  const missed=items.filter(c=>p[c.id]!=='heard');
  const next=clips.find(c=>!p[c.id]);
  if (round.finished) return <main className="screen solo" key="done">
    <div className="solo-hero">
      <Portal/><div className="solo-over">{name}</div>
      <h2>{items.length-missed.length} из {items.length} на слух</h2>
      <p>Выберите фразу, чтобы снова услышать её в сцене.</p>
      <button className="btn small white" onClick={exit}>К подборкам</button>
    </div>
    {missed.length>0 && <button className="btn small" onClick={()=>begin(missed,0,'Повтор')}>Повторить трудные · {missed.length}</button>}
    {next && <button className="btn ghost small" onClick={()=>start(next)}>Дальше · {next.scene.title}</button>}
    <div className="solo-script">{items.map((c,i)=><button key={c.id} onClick={()=>begin(items,i,name)}>
      <span><b lang="ko">{c.line.ko}</b>{c.line.ru}</span><Icon name="play"/></button>)}</div>
  </main>;

  return <main className="screen solo sl-lesson" key="lesson" ref={screen}>
    <header className="row">
      <button className="icon-btn" aria-label="К подборкам" onClick={exit}><Icon name="back"/></button>
      <div className="grow"><p className="sub">{name}</p><h1 className="h2">{scene.title}</h1></div>
      <b>{index+1} / {items.length}</b>
    </header>
    <ClipPlayer key={scene.video} video={scene.video} alternative={scene.alternative} cue={line} autoplay={autoplay}
      onHeard={()=>setHeard(true)} onHelp={()=>{setHelp(true); setShowRu(true);}}/>
    <div className="sl-nav">
      <button aria-label="Предыдущая фраза" disabled={!index || saving} onClick={()=>begin(items,index-1,name)}><Icon name="back"/></button>
      <select aria-label="Выбрать фразу" value={index} disabled={saving} onChange={e=>begin(items,Number(e.target.value),name)}>
        {items.map((c,i)=><option key={c.id} value={i}>Фраза {i+1} · {timestamp(c.line.start)}</option>)}
      </select>
      <button aria-label="Следующая фраза" disabled={index===items.length-1 || saving} onClick={()=>begin(items,index+1,name)}><Icon name="chevron"/></button>
    </div>
    {!help && !picked && <button className="sl-reveal" onClick={()=>setHelp(true)}>Показать корейский текст</button>}
    {(help || picked) && <section className="card sl-text" key={id}>
      <b lang="ko">{line.ko}</b>
      {picked || showRu ? <><p>{line.ru}</p><p className="note">{line.tip}</p></>
        : <button className="sl-reveal" onClick={()=>setShowRu(true)}>Перевод и разбор</button>}
    </section>}
    {failed && <p className="banner" role="alert">Не удалось сохранить ответ на устройстве.</p>}
    {!picked && !showRu && <div className="solo-options">
      <h2 className="h2">{heard || help ? "Что прозвучало?" : "Сначала послушайте фразу"}</h2>
      {answers.map(value=><button key={value} disabled={!heard && !help} onClick={()=>answer(value)}>{value}</button>)}
    </div>}
    {picked && <p className={'sl-result'+(picked===line.ru?' ok':'')} role="status">
      {picked!==line.ru ? 'Ваш ответ «'+picked+'» · Вернёмся к фразе в повторении.' : help?'Верно с подсказкой · Фраза попадёт в повторение.':'Верно на слух!'}</p>}
    {(picked || showRu) && <button className="btn small" disabled={saving} onClick={async ()=>{
      if (!picked) {
        setSaving(true);
        try {await save(id,'hint');} catch {setFailed(true);return;} finally {setSaving(false);}
      }
      if(index+1<items.length)begin(items,index+1,name);
      else setRound({...round,finished:true});
    }}>{index+1===items.length?'К результату':'Следующая реплика'}</button>}
    <details><summary>Источник и таймкоды</summary>
      <p className="sub">Корейский дубляж · AniplusTV. Синяя полоса отмечает нужную реплику. Для короткого повтора нажмите «Только фраза».</p>
      <a className="sl-cite" href={'https://yourvoice.my/scene/sololeveling-ko-'+scene.id} target="_blank" rel="noopener noreferrer">Разметка · 너의 목소리는?</a>
    </details>
  </main>;
}
