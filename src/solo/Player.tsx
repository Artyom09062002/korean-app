import { useEffect, useRef, useState } from 'react';
import { VideoStage } from './VideoStage';
import { bounds, sceneSeconds, type Mode } from './segment';
import { timestamp, type Cue } from './course';
import { Icon } from '../ui/Icon';

interface Player {
  seekTo(seconds:number, allowSeekAhead:boolean): void;
  playVideo(): void;
  getPlayerState(): number;
  getCurrentTime(): number;
  pauseVideo(): void;
  getOptions?(): string[];
  unloadModule?(module:string): void;
  setOption?(module:string, option:string, value:object): void;
  destroy(): void;
}
type Youtube = {
  Player: new (node: HTMLElement, options: {
    videoId: string;
    playerVars: Record<string, string|number>;
    events: {
      onReady: (event: {target: Player}) => void;
      onStateChange: (event: {data:number}) => void;
      onApiChange: () => void;
      onAutoplayBlocked: () => void;
      onError: () => void;
    };
  }) => Player;
};

let apiPromise: Promise<Youtube> | undefined;
function youtube(): Promise<Youtube> {
  const w = window as Window & { YT?: Youtube; onYouTubeIframeAPIReady?: () => void };
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (!apiPromise) {
    apiPromise = new Promise<Youtube>((resolve,reject) => {
      const script = document.createElement('script');
      const timer = window.setTimeout(failed, 12000);
      function failed() {
        clearTimeout(timer);
        script.remove();
        apiPromise = undefined;
        reject(new Error('YouTube'));
      }
      w.onYouTubeIframeAPIReady = () => {
        clearTimeout(timer);
        if (w.YT?.Player) resolve(w.YT); else failed();
      };
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = failed;
      document.head.appendChild(script);
    });
  }
  return apiPromise;
}

// Only the Russian translation uses speech synthesis. The Korean audio always comes from video.
export function sayTranslation(text:string, then:()=>void, fail:()=>void) {
  if (!('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) { fail(); return () => {}; }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ru-RU';
  const v = window.speechSynthesis.getVoices().find(v => /^ru[-_]/i.test(v.lang));
  if (v) utterance.voice = v;
  let active = true;
  function finish(fn:()=>void) {
    if (!active) return;
    active = false;
    clearTimeout(timeout);
    fn();
  }
  const timeout = window.setTimeout(() => finish(fail), 10000);
  utterance.onend = () => finish(then);
  utterance.onerror = () => finish(fail);
  try { window.speechSynthesis.speak(utterance); } catch { finish(fail); }
  return () => {
    clearTimeout(timeout);
    if (active) { active = false; window.speechSynthesis.cancel(); }
  };
}

type Props = {
  video: string; cue: Cue; autoplay: boolean; onHeard: () => void;
  onHelp: () => void; alternative?: string;
};
export function ClipPlayer({video, cue, autoplay, onHeard, onHelp, alternative}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<Player | null>(null);
  const [source, setSource] = useState(video);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading'|'ready'|'playing'|'failed'|'blocked'>('loading');
  const [ruError,setRuError] = useState(false);
  const [speaking,setSpeaking] = useState(false);
  const cancel = useRef<() => void>(()=>{});
  const current = useRef({cue, autoplay, onHeard});
  current.current = {cue, autoplay, onHeard};
  const [mode,setMode] = useState<Mode>('scene');
  const [loop,setLoop] = useState(false);
  const looping = useRef(false);
  looping.current = loop;
  const [time,setTime] = useState(-1);
  const [fallback,setFallback] = useState(false);
  const [external,setExternal] = useState(false);
  const range = useRef(bounds(cue));
  const played = useRef(false);
  const poll = useRef(0);
  const pending = useRef(false);
  const seekUntil = useRef(0);
  const initialStart = useRef(Math.floor(bounds(cue).start));
  const watch = useRef<()=>void>(()=>{});
  const disableCaptions = useRef<()=>void>(()=>{});

  // Keep the active YouTube stream. Only changing the source creates a player.
  function play(nextMode: Mode = 'scene', manual = true) {
    const yt = player.current;
    if (!yt) return;
    cancel.current();
    setSpeaking(false);
    clearInterval(poll.current);
    setTime(-1);
    setMode(nextMode);
    range.current = bounds(current.current.cue,nextMode);
    played.current = false;
    setStatus('ready');
    if (!manual && !current.current.autoplay) {
      pending.current = true;
      yt.pauseVideo();
      return;
    }
    pending.current = false;
    seekUntil.current = performance.now() + 1600;
    disableCaptions.current();
    yt.seekTo(range.current.start, true);
    if (yt.getPlayerState() === 1) watch.current();
    else yt.playVideo();
  }
  function toggle() {
    const yt = player.current;
    if (!yt) return;
    if (status==='playing') yt.pauseVideo();
    else if (time>=range.current.start && time<range.current.end && !pending.current) yt.playVideo();
    else play(mode);
  }
  useEffect(() => {
    const root = box.current!;
    const node = document.createElement('div');
    root.replaceChildren(node);
    let disposed = false;
    let instance: Player | undefined;
    const initialCue = current.current.cue;
    initialStart.current = Math.floor(bounds(initialCue).start);
    setFallback(false);
    setStatus('loading');
    setMode('scene');
    setTime(-1);
    setSpeaking(false);
    played.current = false;
    pending.current = false;
    seekUntil.current = 0;
    range.current = bounds(initialCue);
    const timeout = window.setTimeout(fail, 25000);
    function fail() {
      if (disposed) return;
      clearTimeout(timeout);
      clearInterval(poll.current);
      setFallback(!instance);
      player.current = null;
      setStatus('failed');
    }
    function pause() {
      if (document.hidden) {
        cancel.current();
        setSpeaking(false);
        player.current?.pauseVideo();
      }
    }
    // YouTube may attach captions after onReady or after a seek. Some embeds
    // expose no switch at all. Never let this affect audio or playback.
    let changing = false;
    disableCaptions.current = () => {
      const yt = player.current;
      if (disposed || !yt || changing) return;
      changing = true;
      try {
        if (yt.getOptions?.()?.includes('captions')) {
          if (yt.unloadModule) yt.unloadModule('captions');
          else yt.setOption?.('captions','track',{});
        }
      } catch { /* optional YouTube extension */ }
      finally { changing=false; }
    };
    function tick() {
      const yt = player.current;
      if (!yt || disposed) return;
      const t = yt.getCurrentTime();
      const target = current.current.cue;
      // A seek can briefly report the previous frame, particularly on iOS.
      if (performance.now()<seekUntil.current && (t>=range.current.end || t>range.current.start+1)) return;
      seekUntil.current=0;
      setTime(t);
      if (!played.current && t >= target.start && t < target.end + .08) {
        played.current = true;
        current.current.onHeard();
      }
      if (t >= range.current.end) {
        if (looping.current && !document.hidden) {
          seekUntil.current=performance.now()+1600;
          yt.seekTo(range.current.start,true);
          return;
        }
        clearInterval(poll.current);
        pending.current=true;
        yt.pauseVideo();
      }
    }
    watch.current = () => {
      clearInterval(poll.current);
      setStatus('playing');
      poll.current = window.setInterval(tick,60);
    };
    document.addEventListener('visibilitychange', pause);
    void youtube().then(api => {
      if (disposed) return;
      instance = new api.Player(node, {
        videoId:source,
        playerVars:{playsinline:1,controls:0,cc_load_policy:0,rel:0,origin:location.origin,start:initialStart.current},
        events:{
          onReady: ({target}) => {
            if (disposed) return;
            clearTimeout(timeout);
            player.current = target;
            disableCaptions.current();
            setStatus('ready');
            if (initialCue!==current.current.cue) play('scene',false);
            else if (current.current.autoplay && !document.hidden) target.playVideo();
          },
          onApiChange: disableCaptions.current,
          onAutoplayBlocked: () => { if (!disposed && player.current) setStatus('blocked'); },
          onError: fail,
          onStateChange: ({data}) => {
            const yt = player.current;
            if (disposed || !yt) return;
            clearInterval(poll.current);
            if (data !== 1) {
              if (data === 0 || data === 2) setStatus('ready');
              return;
            }
            disableCaptions.current();
            if (pending.current) {
              pending.current=false;
              seekUntil.current=performance.now()+1600;
              yt.seekTo(range.current.start,true);
            }
            watch.current();
          },
        },
      });
    }).catch(fail);
    return () => {
      disposed = true;
      clearTimeout(timeout);
      clearInterval(poll.current);
      document.removeEventListener('visibilitychange', pause);
      player.current = null;
      cancel.current();
      instance?.destroy();
      root.replaceChildren();
    };
  },[source,attempt]);
  useEffect(() => {
    setRuError(false);
    setExternal(false);
    setSpeaking(false);
    if (player.current) play('scene',false);
    return () => cancel.current();
  },[cue]);
  function translate() {
    cancel.current();
    player.current?.pauseVideo();
    onHelp();
    setSpeaking(true);
    setRuError(false);
    cancel.current = sayTranslation(cue.ru, () => play(), () => {setSpeaking(false); setRuError(true);});
  }
  const failed = status === 'failed';
  const disabled = failed || status === 'loading';
  const direct = 'https://www.youtube.com/watch?v=' + source + '&t=' + Math.floor(bounds(cue).start) + 's';
  return <div className="sl-media">
    <VideoStage controls={failed ? undefined : {
      cue, span:bounds(cue,mode), time, playing:status==='playing', toggle,
      disabled:disabled || speaking, loop, toggleLoop:()=>{
        setLoop(!loop);
        if (!loop && status!=='playing') play(mode);
      },
    }}>
      <div className="sl-frame" hidden={failed && fallback} ref={box}/>
      {failed && fallback && <iframe key={source} className="sl-frame sl-alternate"
        title="YouTube · корейская озвучка" referrerPolicy="strict-origin-when-cross-origin"
        src={'https://www.youtube.com/embed/'+source+'?playsinline=1&cc_load_policy=0&start='+initialStart.current+'&rel=0'}
        allow="encrypted-media; picture-in-picture" allowFullScreen/>}
    </VideoStage>
    {status === 'loading' && <p className="sub" role="status">Открываем видео…</p>}
    {status === 'blocked' && <p className="sub">Для запуска со звуком нажмите «Сцена».</p>}
    {failed && <div className="sl-fail">
      <p>Автопауза недоступна. Перемотайте к {timestamp(bounds(cue).start)} или откройте момент на YouTube. Ролики AniplusTV доступны только в Южной Корее.</p>
      <button onClick={()=>setAttempt(a=>a+1)}>Попробовать снова</button>
    </div>}
    {!failed && <>
    <div className="sl-controls">
      <button disabled={disabled} onClick={()=>play()}><Icon name="replay" size={19}/>Сцена · {sceneSeconds} с</button>
      <button disabled={disabled} onClick={()=>play('phrase')}>Только фраза</button>
    </div>
    <button disabled={disabled || speaking} className="sl-ru" onClick={translate}>
      <Icon name="speaker" size={19}/>{speaking ? 'Звучит перевод…' : 'Сначала перевод, затем оригинал'}
    </button>
    </>}
    {ruError && <p className="sub">Русский голос недоступен. Перевод показан ниже.</p>}
    <div className="sl-direct">
      <a href={direct} onClick={()=>setExternal(true)} target="_blank" rel="noopener">YouTube · {timestamp(bounds(cue).start)}</a>
      {alternative && <button onClick={()=>setSource(source===video ? alternative : video)}>
        {source===video ? 'Версия D&C' : 'Версия AniplusTV'}
      </button>}
    </div>
    {(failed || external) && <button className="sl-reveal" onClick={()=>{onHeard();setExternal(false);}}>Уже послушал · К ответам</button>}
  </div>;
}
