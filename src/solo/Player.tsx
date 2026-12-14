import { useEffect, useRef, useState } from 'react';
import { bounds, timestamp, type Cue } from './course';
import { Icon } from '../ui/Icon';

type Segment = ReturnType<typeof bounds> & { videoId: string };
interface Player {
  cueVideoById(segment: Segment): void;
  loadVideoById(segment: Segment): void;
  getCurrentTime(): number;
  pauseVideo(): void;
  destroy(): void;
}
type Youtube = {
  Player: new (node: HTMLElement, options: {
    videoId: string;
    playerVars: Record<string, string|number>;
    events: {
      onReady: (event: {target: Player}) => void;
      onStateChange: (event: {data:number}) => void;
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
  const stopAt = useRef(0);
  const played = useRef(false);
  const [fallback,setFallback] = useState(false);
  const [external,setExternal] = useState(false);
  const poll = useRef(0);

  function play(context = false, manual = true) {
    const yt = player.current;
    if (!yt) return;
    cancel.current();
    setSpeaking(false);
    clearInterval(poll.current);
    const segment = { videoId: source, ...bounds(current.current.cue, context) };
    stopAt.current = segment.endSeconds;
    played.current = false;
    setStatus('ready');
    if (manual || current.current.autoplay) yt.loadVideoById(segment);
    else yt.cueVideoById(segment);
  }
  useEffect(() => {
    const root = box.current!;
    const node = document.createElement('div');
    root.replaceChildren(node);
    let disposed = false;
    let instance: Player | undefined;

    setFallback(false);
    setStatus('loading');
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
    document.addEventListener('visibilitychange', pause);
    void youtube().then(api => {
      if (disposed) return;
      instance = new api.Player(node, {
        videoId:source,
        playerVars:{playsinline:1,rel:0,origin:location.origin, start:Math.floor(current.current.cue.start)},
        events:{
          onReady: ({target}) => {
            if (disposed) return;
            clearTimeout(timeout);
            player.current = target;
            play(false,false);
          },
          onAutoplayBlocked: () => { if (!disposed && player.current) setStatus('blocked'); },
          onError: fail,
          onStateChange: ({data}) => {
            if (disposed || !player.current) return;
            clearInterval(poll.current);
            if (data !== 1) {
              if (data === 0 || data === 2) setStatus('ready');
              return;
            }
            setStatus('playing');
            const tick = () => {
              const yt = player.current;
              if (!yt) return;
              const t = yt.getCurrentTime();
              if (!played.current && t >= current.current.cue.start - .12 && t < current.current.cue.end + .15) {
                played.current = true;
                current.current.onHeard();
              }
              if (t >= stopAt.current) { clearInterval(poll.current); yt.pauseVideo(); }
            };
            poll.current = window.setInterval(tick,60);
            tick();
          },
        },
      });
    }).catch(fail);
    return () => {
      disposed = true;
      clearTimeout(timeout);
      clearInterval(poll.current);
      document.removeEventListener('visibilitychange',pause);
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
    if (player.current) play(false,false);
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
  const direct = 'https://www.youtube.com/watch?v=' + source + '&t=' + Math.floor(cue.start) + 's';
  return <div className="sl-media">
    <div className="sl-frame" hidden={failed && fallback} ref={box}/>
    {failed && fallback && <iframe key={source+cue.start} className="sl-frame sl-alternate"
      title="YouTube · корейская озвучка" referrerPolicy="strict-origin-when-cross-origin"
      src={'https://www.youtube.com/embed/'+source+'?playsinline=1&start='+Math.floor(cue.start)+'&end='+Math.ceil(cue.end)+'&rel=0'}
      allow="encrypted-media; picture-in-picture" allowFullScreen/>}
    {status === 'loading' && <p className="sub" role="status">Открываем видео…</p>}
    {status === 'blocked' && <p className="sub">Для запуска со звуком нажмите «Слушать».</p>}
    {failed && <div className="sl-fail">
      <p>Точный повтор недоступен. Откройте момент на YouTube. Ролики AniplusTV доступны только в Южной Корее.</p>
      <button onClick={()=>setAttempt(a=>a+1)}>Попробовать снова</button>
    </div>}
    {!failed && <><div className="sl-controls">
      <button disabled={disabled} onClick={()=>play()}><Icon name="replay" size={19}/>{played.current ? 'Повторить' : 'Слушать'}</button>
      <button disabled={disabled} onClick={()=>play(true)}>С контекстом</button>
    </div>
    <button disabled={disabled || speaking} className="sl-ru" onClick={translate}>
      <Icon name="speaker" size={19}/>{speaking ? 'Звучит перевод…' : 'Сначала перевод, затем оригинал'}
    </button>
    </>}
    {ruError && <p className="sub">Русский голос недоступен. Перевод показан ниже.</p>}
    <div className="sl-direct">
      <a href={direct} onClick={()=>setExternal(true)} target="_blank" rel="noopener">YouTube · {timestamp(cue.start)}</a>
      {alternative && <button onClick={()=>setSource(source===video ? alternative : video)}>
        {source===video ? 'Версия D&C' : 'Версия AniplusTV'}
      </button>}
    </div>
    {(failed || external) && <button className="sl-reveal" onClick={()=>{onHeard();setExternal(false);}}>Уже послушал · К ответам</button>}
  </div>;
}
