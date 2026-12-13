import { useEffect, useState, type ReactNode } from 'react';
import { speak } from '../audio';
import { GRAMMAR_FORMS, GRAMMAR_INTRO, GRAMMAR_SECTIONS, GRAMMAR_VERBS, ruleMatches, sectionOfRule, unitLabel } from '../content';
import { useDone } from '../hooks';
import type { GrammarRule } from '../types';
import { SpeakButton, plural } from '../ui/common';
import { Means } from './items';
import { Icon } from '../ui/Icon';

const TOTAL = GRAMMAR_SECTIONS.reduce((n, s) => n + s.rules.length, 0);

function RuleRow({ rule, open, passed, onToggle }: { rule: GrammarRule; open: boolean; passed: boolean; onToggle: () => void }) {
  const { g, unit } = rule;
  return (
    <div className={`rule ${open ? 'open' : ''}`} id={`rule-${g.id}`}>
      <button type="button" className="rule-head" aria-expanded={open} onClick={onToggle}>
        <span className="col grow" style={{ gap: 2 }}>
          <span className="rule-title">{g.title}</span>
          <span className="rule-pattern ko">{g.pattern}</span>
        </span>
        <span className={`rule-topic ${passed ? 'done' : ''}`}>
          {passed && <Icon name="check" size={12} stroke={3} />}
          {unitLabel(unit)}
        </span>
        <span className="rule-chev">
          <Icon name="chevron" size={18} />
        </span>
      </button>
      {open && (
        <div className="rule-body">
          <Means g={g} />
          <div className="explain">
            {g.explain.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {g.examples.map(([ko, ru]) => (
            <div className="example" key={ko}>
              <div className="col grow" style={{ gap: 4 }}>
                <div className="ko">{ko}</div>
                <div className="ru">{ru}</div>
              </div>
              <SpeakButton text={ko} label="Слушать пример" />
            </div>
          ))}
          {g.mistakes?.map((m) => (
            <div className="note" key={m}>
              <b>Частая ошибка. </b>
              {m}
            </div>
          ))}
          <div className="sub">
            {passed ? 'Вы уже проходили это правило' : 'Правило с упражнениями ждёт'} в теме {unit.n} «{unit.short}».
          </div>
        </div>
      )}
    </div>
  );
}

export function GrammarBook({ top }: { top?: ReactNode }) {
  const done = useDone();
  /** all, id раздела, forms или verbs */
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [jump, setJump] = useState<string | null>(null);
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (!jump) return;
    document.getElementById(`rule-${jump}`)?.scrollIntoView({ block: 'start' });
    setJump(null);
  }, [jump]);

  const passed = (r: GrammarRule) => Boolean(done?.has(r.stepId));
  const passedN = GRAMMAR_SECTIONS.reduce((n, s) => n + s.rules.filter(passed).length, 0);
  const isTable = filter === 'forms' || filter === 'verbs';
  const sections = GRAMMAR_SECTIONS.filter((s) => q || filter === 'all' || filter === s.id)
    .map((s) => ({ ...s, rules: s.rules.filter((r) => ruleMatches(r, q)) }))
    .filter((s) => s.rules.length > 0);
  const showRules = Boolean(q) || !isTable;
  const showForms = !q && (filter === 'all' || filter === 'forms');
  const showVerbs = !q && (filter === 'all' || filter === 'verbs');

  const openRule = (id: string) => {
    const section = sectionOfRule(id);
    if (!section) return;
    setQuery('');
    setFilter(section.id);
    setOpenId(id);
    setJump(id);
  };

  return (
    <div className="screen">
      {top}
      <div className="col" style={{ gap: 4 }}>
        <div className="eyebrow">{done ? `В уроках пройдено ${passedN} из ${TOTAL} ${plural(TOTAL, 'правила', 'правил', 'правил')}` : 'Все правила в одном месте'}</div>
        <h1 className="h1">Грамматика</h1>
        <div className="sub">Правила собраны по смыслу, а не по порядку тем. Нажмите на правило, чтобы раскрыть объяснение, примеры и частую ошибку.</div>
      </div>
      <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Найти: 주세요, прошедшее, можно" aria-label="Поиск по грамматике" />
      <div className="filters">
        <button type="button" className={`filter ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>
          Всё
        </button>
        <button type="button" className={`filter ${filter === 'forms' ? 'on' : ''}`} onClick={() => setFilter('forms')}>
          Все формы
        </button>
        <button type="button" className={`filter ${filter === 'verbs' ? 'on' : ''}`} onClick={() => setFilter('verbs')}>
          Глаголы
        </button>
        {GRAMMAR_SECTIONS.map((s) => (
          <button type="button" key={s.id} className={`filter ${filter === s.id ? 'on' : ''}`} onClick={() => setFilter(s.id)}>
            {s.short}
          </button>
        ))}
      </div>

      {!q && filter === 'all' && (
        <div className="card">
          <h2 className="h2">{GRAMMAR_INTRO.title}</h2>
          <ol className="principles">
            {GRAMMAR_INTRO.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        </div>
      )}

      {showRules &&
        sections.map((s) => (
          <div className="col" key={s.id} style={{ gap: 8 }}>
            <div className="col" style={{ gap: 2 }}>
              <div className="section-title">
                {GRAMMAR_SECTIONS.findIndex((x) => x.id === s.id) + 1}. {s.title}
              </div>
              <div className="sub">{s.about}</div>
            </div>
            <div className="rule-list">
              {s.rules.map((r) => (
                <RuleRow key={r.g.id} rule={r} open={openId === r.g.id} passed={passed(r)} onToggle={() => setOpenId(openId === r.g.id ? null : r.g.id)} />
              ))}
            </div>
          </div>
        ))}
      {showRules && q && sections.length === 0 && <div className="note">Ничего не нашлось. Попробуйте другое слово: корейское окончание или русское «хочу», «нельзя», «если».</div>}

      {showForms && (
        <div className="col" style={{ gap: 8 }}>
          <div className="col" style={{ gap: 2 }}>
            <div className="section-title">{GRAMMAR_FORMS.title}</div>
            <div className="sub">{GRAMMAR_FORMS.about}</div>
          </div>
          <div className="gtable">
            <div className="ghead gr3">
              {GRAMMAR_FORMS.head.map((h, i) => (
                <span key={h} className={i > 0 ? 'ko' : ''}>
                  {h}
                </span>
              ))}
            </div>
            {GRAMMAR_FORMS.groups.map((grp) => (
              <div key={grp.title}>
                <div className="ggroup">{grp.title}</div>
                {grp.rows.map((row) => (
                  <button type="button" key={row.g} className="gr3 grow-btn" onClick={() => openRule(row.g)}>
                    <span className="gru">{row.ru}</span>
                    <span className="gko ko">{row.a}</span>
                    <span className="gko ko">{row.b}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {showVerbs && (
        <div className="col" style={{ gap: 8 }}>
          <div className="col" style={{ gap: 2 }}>
            <div className="section-title">{GRAMMAR_VERBS.title}</div>
            <div className="sub">{GRAMMAR_VERBS.about} Нажмите на слово, чтобы услышать.</div>
          </div>
          <div className="gtable">
            <div className="ghead gr4">
              {GRAMMAR_VERBS.head.map((h) => (
                <span key={h}>{h}</span>
              ))}
            </div>
            {GRAMMAR_VERBS.groups.map((grp) => (
              <div key={grp.title}>
                <div className="ggroup ko">{grp.title}</div>
                {'tip' in grp && grp.tip && <div className="gtip">{grp.tip}</div>}
                {grp.rows.map((row) => (
                  <div key={row.f[0]} className="gr4 grow-line">
                    {row.f.map((form, i) => (
                      <button type="button" key={form} className="gcell" onClick={() => speak(form)}>
                        <span className="gko ko">{form}</span>
                        {i === 0 && <span className="gru">{row.ru}</span>}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
