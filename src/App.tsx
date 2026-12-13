import { useEffect, useState } from 'react';
import { setUserRate } from './audio';
import { useSettings } from './hooks';
import { Cards, Review } from './screens/Cards';
import { Learn } from './screens/Learn';
import { MapScreen } from './screens/MapScreen';
import { Phrasebook } from './screens/Phrasebook';
import { SettingsScreen } from './screens/Settings';
import { Today } from './screens/Today';
import { Topik } from './screens/Topik';
import { Icon } from './ui/Icon';

export type Route =
  | { name: 'today' | 'map' | 'cards' | 'phrases' | 'topik' | 'settings' | 'review' }
  | { name: 'learn'; stepId: string };

export type Go = (route: Route) => void;

const TABS: { name: 'today' | 'map' | 'cards' | 'phrases' | 'topik'; label: string }[] = [
  { name: 'today', label: 'Сегодня' },
  { name: 'map', label: 'Темы' },
  { name: 'cards', label: 'Карточки' },
  { name: 'phrases', label: 'Шпаргалка' },
  { name: 'topik', label: 'TOPIK' },
];

export function App() {
  const [route, setRoute] = useState<Route>({ name: 'today' });
  const settings = useSettings();
  useEffect(() => setUserRate(settings.rate), [settings.rate]);
  const go: Go = (r) => setRoute(r);

  if (route.name === 'learn') {
    return (
      <div className="app">
        <Learn stepId={route.stepId} onExit={() => go({ name: 'today' })} onNext={(stepId) => go({ name: 'learn', stepId })} />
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
  const tab = route.name === 'settings' ? 'today' : route.name;
  return (
    <div className="app">
      {route.name === 'today' && <Today go={go} />}
      {route.name === 'map' && <MapScreen go={go} />}
      {route.name === 'cards' && <Cards go={go} />}
      {route.name === 'phrases' && <Phrasebook />}
      {route.name === 'topik' && <Topik />}
      {route.name === 'settings' && <SettingsScreen go={go} />}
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
