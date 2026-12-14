import { useEffect, useMemo, useRef, useState } from 'react';
import { kvGet, kvSet } from '../db';
import { Icon } from '../ui/Icon';
import { VideoStage } from './VideoStage';
import { bounds, sceneSeconds, type Mode } from './segment';
import { timestamp } from './course';
import { parseSubtitles, translationFor, type Subtitle } from './subtitles';
import { sayTranslation } from './Player';

function disableCaptions(video:HTMLVideoElement) {
  for (const track of Array.from(video.textTracks)) {
    if ((track.kind==='subtitles' || track.kind==='captions') && track.mode!=='disabled') track.mode='disabled';
  }
}

function SubtitleFile({title, onLoad}: {title:string; onLoad:(rows:Subtitle[])=>void}) {
  const [message,setMessage] = useState('');
  const token = useRef(0);
  async function load(file?: File) {
    if (!file) return;
    const id = ++token.current;
    onLoad([]);
    try {
      if (file.size>5000000) throw Error();
      const rows = parseSubtitles(await file.text());
      if (id!==token.current) return;
      if (!rows.length) throw Error();
      setMessage('Реплик · '+rows.length);
      onLoad(rows);
    } catch {
      if (id===token.current) setMessage('Не удалось прочитать файл. Нужны SRT или VTT в UTF-8.');
    }
  }
  return <label>{title}<input type="file" accept=".vtt,.srt,text/vtt,application/x-subrip,text/plain" onChange={e=>void load(e.target.files?.[0])}/>
    <span className="sub" role="status">{message}</span></label>;
}

export function Episode({exit}:{exit:()=>void}) {
  const [file,setFile] = useState<File>();
  const [lines,setLines] = useState<Subtitle[]>([]);
  const [translations,setTranslations] = useState<Subtitle[]>([]);
  const [index,setIndex] = useState(0);
  const [open,setOpen] = useState(false);
  const [offset,setOffset] = useState(0);
  const [mode,setMode] = useState<Mode>('scene');
  const [time,setTime] = useState(-1);
  const [playing,setPlaying] = useState(false);
  const [loop,setLoop] = useState(false);
  const [message,setMessage] = useState('');
  const [duration,setDuration] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const stopAt = useRef<number | null>(null);
  const cancel = useRef<()=>void>(()=>{});
  const cue = lines[index];
  const timing = cue && {start:cue.start+offset, end:cue.end+offset};
  const ru = useMemo(()=>cue ? translationFor(cue,translations) : '',[cue,translations]);
  const lineOptions = useMemo(()=>lines.map((l,i)=>
    <option key={i} value={i}>Реплика {i+1} из {lines.length} · {timestamp(l.start)}</option>
  ),[lines]);
  // Save just the position, never the file, its name, or the subtitle text.
  const key = file && lines.length ? 'solo.episode.' + file.size + '.' + lines.length + '.' + lines[0].start : '';
  function stop() {
    stopAt.current = null;
    cancel.current();
    video.current?.pause();
  }
  useEffect(()=>{
    const v = video.current;
    if (!file || !v) return;
    const url = URL.createObjectURL(file);
    const hide = ()=>disableCaptions(v);
    v.textTracks.addEventListener('addtrack',hide);
    v.src = url;
    return () => {
      cancel.current();
      v.pause();
      v.textTracks.removeEventListener('addtrack',hide);
      v.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  },[file]);
  useEffect(()=>{
    let live = true;
    stop();
    setIndex(0); setOpen(false); setOffset(0); setMode('scene'); setTime(-1);
    if (key) void kvGet(key, {index:0,offset:0}).then(saved=>{
      if (!live) return;
      if (Number.isInteger(saved?.index) && saved.index>=0 && saved.index<lines.length) setIndex(saved.index);
      if (Number.isFinite(saved?.offset)) setOffset(saved.offset);
    }).catch(()=>setMessage('Не удалось восстановить позицию.'));
    return ()=>{live=false;};
  },[key,lines]);
  function remember(pos:number,shift:number) {
    if (key) void kvSet(key,{index:pos,offset:shift}).catch(()=>setMessage('Не удалось запомнить позицию.'));
  }
  function run(i:number, shift=offset, nextMode:Mode='scene') {
    const v=video.current;
    if (!v || !lines[i]) return;
    stop();
    setMessage('');
    const target = {start:lines[i].start+shift, end:lines[i].end+shift};
    if (target.start >= duration || target.end<=0) {
      setMessage('Реплика вне видео. Проверьте субтитры и сдвиг.');
      return;
    }
    const span = bounds(target,nextMode,duration);
    setMode(nextMode);
    setTime(-1);
    v.currentTime = span.start;
    stopAt.current = span.end;
    startVideo(v);
  }
  function startVideo(v:HTMLVideoElement) {
    disableCaptions(v);
    void v.play().catch(e=>{ if(e.name!=='AbortError') setMessage('Нажмите кнопку воспроизведения под видео.'); });
  }
  function toggle() {
    const v=video.current;
    if (!v) return;
    if (!v.paused) v.pause();
    else if (stopAt.current!==null && !v.ended) startVideo(v);
    else run(index,offset,mode);
  }
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      const v=video.current;
      if (v && !v.seeking && stopAt.current!==null) {
        setTime(v.currentTime);
        if (v.currentTime < stopAt.current && !v.ended) return;
        stopAt.current=null;
        v.pause();
        if (loop && !document.hidden) run(index,offset,mode);
      }
    },50);
    const pause=()=>{if(document.hidden)stop();};
    document.addEventListener('visibilitychange',pause);
    return ()=>{clearInterval(timer); document.removeEventListener('visibilitychange',pause);};
  },[index,offset,mode,loop,lines,duration]);
  function move(i:number) {
    if (!lines[i]) return;
    setIndex(i); setOpen(false); remember(i,offset); run(i);
  }
  function shiftBy(amount:number) {
    const value=Math.round((offset+amount)*10)/10;
    setOffset(value); remember(index,value); run(index,value,mode);
  }
  return <main className="screen solo">
    <header className="row"><button className="icon-btn" aria-label="К подборкам" onClick={exit}><Icon name="back"/></button>
      <h1 className="h2">Своя серия</h1></header>
    <details className="sl-files card" open={!file || !cue}>
      <summary>Видео и субтитры</summary>
      <p className="sub">Выберите видео с корейской озвучкой и субтитры из той же версии. Файлы остаются на устройстве. После выхода выберите их снова, чтобы продолжить.</p>
      <label>Видео с корейской дорожкой<input type="file" accept="video/*,.mp4,.m4v,.webm" onChange={e=>{
        const f=e.target.files?.[0];
        if(f){stop();setDuration(0);setMessage('');setFile(f);}
      }}/></label>
      <SubtitleFile title="Корейские субтитры · SRT или VTT" onLoad={setLines}/>
      <SubtitleFile title="Русские субтитры · по желанию" onLoad={setTranslations}/>
    </details>
    {file && <VideoStage controls={cue && duration>0 ? {
      cue:timing,span:bounds(timing,mode,duration),time,playing,toggle,loop,
      toggleLoop:()=>{setLoop(!loop); if (!loop && !playing) run(index,offset,mode);},
    } : undefined}>
      <video className="sl-local" playsInline controls={!cue} preload="metadata" ref={video}
      onPlay={e=>{disableCaptions(e.currentTarget); setPlaying(true);}} onPause={()=>setPlaying(false)}
      onLoadedMetadata={e=>{disableCaptions(e.currentTarget); setDuration(e.currentTarget.duration);}}
      onError={()=>setMessage('Формат не поддерживается. Попробуйте MP4 с видео H.264 и звуком AAC.')}/>
    </VideoStage>}
    {message && <p className="banner" role="status">{message}</p>}
    {file && cue && duration>0 && <>
      <select className="sl-select" aria-label="Номер реплики" value={index} onChange={e=>move(Number(e.target.value))}>
        {lineOptions}
      </select>
      <div className="sl-controls">
        <button onClick={()=>run(index)}><Icon name="replay" size={18}/>Сцена · {Math.min(sceneSeconds,Math.floor(duration))} с</button>
        <button onClick={()=>run(index,offset,'phrase')}>Только фраза</button>
      </div>
      {ru && <button className="sl-ru" onClick={()=>{
        stop();
        cancel.current=sayTranslation(ru,()=>run(index),()=>{setOpen(true);setMessage('Русский голос недоступен. Перевод показан ниже.');});
      }}>Сначала перевод, затем оригинал</button>}
      <button className="sl-reveal" onClick={()=>setOpen(!open)} aria-expanded={open}>{open?'Скрыть текст':'Показать текст'}</button>
      {open && <div className="card"><b lang="ko">{cue.text}</b>{ru && <p>{ru}</p>}</div>}
      <div className="sl-controls"><button disabled={!index} onClick={()=>move(index-1)}>Назад</button>
        <button className="next" onClick={()=>index===lines.length-1?exit():move(index+1)}>{index===lines.length-1?'Завершить':'Дальше'}</button></div>
      <div className="sl-shift"><button onClick={()=>shiftBy(-.2)}>−0,2 с</button><span>Сдвиг · {offset.toFixed(1)} с</span><button onClick={()=>shiftBy(.2)}>+0,2 с</button></div>
    </>}
  </main>;
}
