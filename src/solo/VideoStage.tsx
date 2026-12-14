import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../ui/Icon';
import { CueBar } from './CueBar';
import type { Timing } from './segment';

type Transport = {
  cue:Timing; span:Timing; time:number;
  playing:boolean; toggle:()=>void; disabled?:boolean;
  loop:boolean; toggleLoop:()=>void;
};

// Resize in place so entering or leaving the large view never reloads an iframe.
export function VideoStage({children, controls}:{children:ReactNode; controls?:Transport}) {
  const stage = useRef<HTMLDivElement>(null);
  const [expanded,setExpanded] = useState(false);
  useEffect(()=>{
    if (!expanded) return;
    const outside: HTMLElement[] = [];
    for (let el:HTMLElement|null=stage.current; el && el.parentElement && el.id!=='root'; el=el.parentElement) {
      for (const sibling of Array.from(el.parentElement.children)) {
        if (sibling!==el && sibling instanceof HTMLElement && !sibling.inert) {
          sibling.inert=true;
          outside.push(sibling);
        }
      }
    }
    const escape=(e:KeyboardEvent)=>{if (e.key==='Escape') setExpanded(false);};
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('keydown',escape);
      outside.forEach(el=>{el.inert=false;});
    };
  },[expanded]);
  const resize = expanded ? 'Свернуть видео' : 'Развернуть видео';
  return <div ref={stage} className="sl-stage" data-expanded={expanded}
    role={expanded?'dialog':undefined} aria-modal={expanded||undefined} aria-label={expanded?'Видео':undefined}>
    <div className="sl-picture">{children}</div>
    <div className="sl-transport">
      {controls && <>
        <button className="icon-btn" disabled={controls.disabled} aria-label={controls.playing?'Пауза':'Воспроизвести'}
          onClick={controls.toggle}><Icon name={controls.playing?'pause':'play'}/></button>
        <CueBar cue={controls.cue} span={controls.span} time={controls.time}/>
        <button className="sl-loop" disabled={controls.disabled} aria-pressed={controls.loop}
          onClick={controls.toggleLoop}>По кругу</button>
      </>}
      <button className="icon-btn" aria-label={resize} title={resize} onClick={()=>setExpanded(!expanded)}>
        <Icon name={expanded?'close':'expand'} size={20}/>
      </button>
    </div>
    {expanded && <p className="sl-rotate">Поверните телефон, чтобы увеличить видео</p>}
  </div>;
}
