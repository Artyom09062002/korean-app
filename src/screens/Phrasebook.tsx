import { useState, type ReactNode } from 'react';
import { Pronounce } from './Practice';
import { speak } from '../audio';
import { TOPIC_UNITS } from '../content';
import { SlowButton, SpeakButton } from '../ui/common';
import { Icon } from '../ui/Icon';

export function Phrasebook({ top }: { top?: ReactNode }) {
  const [filter, setFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [big, setBig] = useState<[string, string] | null>(null);
  const q = query.trim().toLowerCase();
  const units = TOPIC_UNITS.filter((u) => filter === 'all' || u.id === filter);

  return (
    <>
      <div className="screen">
        {top}
        <div className="col" style={{ gap: 4 }}>
          <div className="eyebrow">Работает без интернета</div>
          <h1 className="h1">Шпаргалка</h1>
          <div className="sub">Готовые фразы на каждый день. Нажмите на фразу, чтобы услышать, или покажите её собеседнику крупно.</div>
        </div>
        <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Найти фразу" aria-label="Поиск по шпаргалке" />
        <div className="filters">
          <button type="button" className={`filter ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>
            Все темы
          </button>
          {TOPIC_UNITS.map((u) => (
            <button type="button" key={u.id} className={`filter ${filter === u.id ? 'on' : ''}`} onClick={() => setFilter(u.id)}>
              {u.short}
            </button>
          ))}
        </div>
        {!units.some(u=>u.phrasebook.some(([ko,ru])=>!q || ko.includes(q) || ru.toLowerCase().includes(q))) &&
          <p className="note" role="status">Фраз не найдено. Попробуйте другое слово или выберите «Все темы».</p>}
        {units.map((u) => {
          const rows = u.phrasebook.filter(([ko, ru]) => !q || ko.includes(q) || ru.toLowerCase().includes(q));
          if (!rows.length) return null;
          return (
            <div className="col" key={u.id} style={{ gap: 8, ['--topic' as string]: u.color }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="chip topic ko" style={{ fontSize: 14 }}>
                  {u.sign}
                </span>
                <span className="section-title" style={{ paddingTop: 0 }}>
                  {u.short}
                </span>
              </div>
              <div className="list">
                {rows.map(([ko, ru]) => (
                  <div className="list-row" key={ko}>
                    <button type="button" className="col grow" style={{ border: 'none', background: 'none', textAlign: 'left', padding: 0 }} onClick={() => speak(ko)}>
                      <span className="ko">{ko}</span>
                      <span className="ru">{ru}</span>
                    </button>
                    <button type="button" className="icon-btn soft" aria-label="Показать крупно" onClick={() => setBig([ko, ru])}>
                      <Icon name="expand" size={20} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {big && (
        <div className="show-big" role="dialog" aria-modal="true">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="sub">Покажите экран собеседнику</div>
            <button type="button" className="icon-btn" style={{ background: 'var(--ground)' }} aria-label="Закрыть" onClick={() => setBig(null)}>
              <Icon name="close" size={20} stroke={2.5} />
            </button>
          </div>
          <div className="ko">{big[0]}</div>
          <div className="sub" style={{ textAlign: 'center', fontSize: 16 }}>{big[1]}</div>
          <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
            <SpeakButton text={big[0]} variant="big" />
            <SlowButton text={big[0]} /><Pronounce text={big[0]}/>
          </div>
        </div>
      )}
    </>
  );
}
