import { locate, type Timing } from './segment';

export function CueBar({cue,span,time}:{cue:Timing;span:Timing;time:number}) {
  const {left,width,cursor,active} = locate(cue,span,time);
  return <div className="sl-cue" data-active={active}>
    <span className="sl-timeline" aria-hidden="true">
      <i style={{left:left+'%',width:width+'%'}}/>
      <b style={{left:cursor+'%'}}/>
    </span>
    <span>{active ? 'Сейчас!' : 'Фраза'}</span>
  </div>;
}
