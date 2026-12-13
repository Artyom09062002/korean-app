import { useState } from 'react';
import { GrammarBook } from './Grammar';
import { Phrasebook } from './Phrasebook';

type Seg = 'grammar' | 'phrases';
const KEY = 'reference-seg';

function readSeg(): Seg {
  try {
    return localStorage.getItem(KEY) === 'phrases' ? 'phrases' : 'grammar';
  } catch {
    return 'grammar';
  }
}

/** Справочник: правила грамматики и готовые фразы под одной вкладкой */
export function Reference() {
  const [seg, setSeg] = useState<Seg>(readSeg);
  const pick = (s: Seg) => {
    setSeg(s);
    try {
      localStorage.setItem(KEY, s);
    } catch {
      /* в приватном режиме выбор просто не запомнится */
    }
  };
  const top = (
    <div className="seg2" role="tablist" aria-label="Раздел справочника">
      <button type="button" role="tab" aria-selected={seg === 'grammar'} className={seg === 'grammar' ? 'on' : ''} onClick={() => pick('grammar')}>
        Грамматика
      </button>
      <button type="button" role="tab" aria-selected={seg === 'phrases'} className={seg === 'phrases' ? 'on' : ''} onClick={() => pick('phrases')}>
        Фразы
      </button>
    </div>
  );
  return seg === 'grammar' ? <GrammarBook top={top} /> : <Phrasebook top={top} />;
}
