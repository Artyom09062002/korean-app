import { Solo } from './solo/Solo';
import { Picnic } from './screens/Picnic';
import { Stories } from './screens/Stories';
import { Rehearse } from './screens/Rehearse';
import { useEffect, useState } from 'react';
import { UNIT_BY_ID } from './content';
import { Practice } from './screens/Practice';
import { setUserRate, stopSpeaking } from './audio';
import { ensureGame } from './game';
import { useSettings } from './hooks';
import { Awards } from './screens/Awards';
import { Cards, Review } from './screens/Cards';
import { Games } from './screens/Games';
import { Learn } from './screens/Learn';
import { MapScreen } from './screens/MapScreen';
import { Reference } from './screens/Reference';
import { SettingsScreen } from './screens/Settings';
import { Recall } from './screens/Repeat';
import { Today } from './screens/Today';
import { Topik } from './screens/Topik';
import { setSfxEnabled } from './sfx';
import { Icon } from './ui/Icon';

export type Route =
  | { name: 'today' | 'map' | 'cards' | 'phrases' | 'solo' | 'topik' | 'review' | 'awards' | 'games' | 'picnic' | 'recall' }
  | { name: 'settings'; practiceUnit?: string }
  | { name:'story'; scene:string }
  | { name: 'rehearse'; id?:string }
  | { name: 'practice'; unitId: string; sceneId?: string }
  | { name: 'learn'; stepId: string };

export type Go = (route: Route) => void;

const TABS: { name: 'today' | 'map' | 'cards' | 'phrases' | 'solo' | 'topik'; label: string }[] = [
  { name: 'today', label: 'Сегодня' },
  { name: 'map', label: 'Темы' },
  { name: 'cards', label: 'Карточки' },
  { name: 'phrases', label: 'Справочник' },
  { name: 'solo', label: 'Аниме' },
  { name: 'topik', label: 'TOPIK' },
];

export function App() {
  const [route, setRoute] = useState<Route>(() => ({name: location.hash === '#openai' ? 'settings' : location.hash === '#solo' ? 'solo' : 'today'}));
  const settings = useSettings();
  useEffect(() => setUserRate(settings.rate), [settings.rate]);
  useEffect(() => setSfxEnabled(settings.sounds), [settings.sounds]);
  useEffect(() => {
    void ensureGame();
  }, []);
  const go: Go = (r) => {
    stopSpeaking();
    if (r.name === 'solo' || location.hash === '#openai' || location.hash === '#solo') {
      history.replaceState(null, '', location.pathname + location.search + (r.name === 'solo' ? '#solo' : ''));
    }
    setRoute(r);
  };
  useEffect(() => {
    const openSection = () => {
      if (location.hash === '#solo') { stopSpeaking(); setRoute({ name: 'solo' }); }
      if (location.hash === '#openai') { stopSpeaking(); setRoute({ name: 'settings' }); }
    };
    window.addEventListener('hashchange', openSection);
    return () => window.removeEventListener('hashchange', openSection);
  }, []);

  if (route.name === 'picnic') return <div className="app"><Picnic onExit={()=>go({name:'today'})}/></div>;
  if (route.name === 'story') return <div className="app"><Stories go={go} scene={route.scene}/></div>;
  if (route.name === 'rehearse') return <div className="app"><Rehearse go={go} id={route.id}/></div>;
  if (route.name === 'recall') return <div className="app"><Recall go={go}/></div>;
  if (route.name === 'practice') {
    const unit = UNIT_BY_ID.get(route.unitId);
    return <div className="app">{unit && <Practice unit={unit} go={go} initialScene={route.sceneId}/>}</div>;
  }

  if (route.name === 'learn') {
    return (
      <div className="app">
        <Learn key={route.stepId} onRehearse={id=>go({name:'rehearse',id})} onPractice={unitId => go({name:'practice',unitId})} stepId={route.stepId} onExit={() => go({ name: 'today' })} onNext={(stepId) => go({ name: 'learn', stepId })} />
      </div>
    );
  }
  if (route.name === 'review') {
    return (
      <div className="app">
        <Review onExit={() => go({ name: 'cards' })} />
      </div>
    );
  }
  if (route.name === 'games') {
    return (
      <div className="app">
        <Games onExit={() => go({ name: 'today' })} />
      </div>
    );
  }
  const tab = route.name === 'settings' || route.name === 'awards' ? 'today' : route.name;
  return (
    <div className="app">
      {route.name === 'today' && <Today go={go} />}
      {route.name === 'map' && <MapScreen go={go} />}
      {route.name === 'cards' && <Cards go={go} />}
      {route.name === 'phrases' && <Reference />}
      {route.name === 'solo' && <Solo />}
      {route.name === 'topik' && <Topik />}
      {route.name === 'settings' && <SettingsScreen go={go} practiceUnit={route.practiceUnit} />}
      {route.name === 'awards' && <Awards go={go} />}
      <nav className="tabs" aria-label="Разделы">
        {TABS.map((t) => (
          <button type="button" key={t.name} className={`tab ${tab === t.name ? 'on' : ''}`} aria-current={tab === t.name ? 'page' : undefined} onClick={() => go({ name: t.name })}>
            <Icon name={t.name} size={24} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
