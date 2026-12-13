import { useState } from 'react';
import type { Go } from '../App';
import { HANGUL_UNIT, hasContent, PRIORITIES, ROADMAP, TOPIC_UNITS, unitLabel } from '../content';
import { kvSet } from '../db';
import { nextStepFor, unitProgress } from '../engine';
import { starsOf } from '../game';
import { useDone, useKv, useSettings, useStepRows } from '../hooks';
import type { RoadmapTopic, Unit } from '../types';
import { plural, Sheet } from '../ui/common';
import { Stars } from '../ui/Game';
import { Icon } from '../ui/Icon';
import { SkipHangulSheet } from '../ui/SkipHangul';

type Block = { key: string; sign: string; name: string; color: string; unit?: Unit; road?: RoadmapTopic };

export function MapScreen({ go }: { go: Go }) {
  const done = useDone();
  const {scores}=useSettings();
  const focus = useKv<string | null>('focus', null);
  const rows = useStepRows();
  const [open, setOpen] = useState<Block | null>(null);
  const [skip, setSkip] = useState(false);
  if (!done || focus === undefined) return <div className="screen" />;

  const current = nextStepFor(done, focus)?.unit;
  const part1 = ROADMAP.filter((r) => r.part === 1);
  const part2 = ROADMAP.filter((r) => r.part === 2);
  const blocks: Block[] = [
    { key: 'h', sign: HANGUL_UNIT.sign, name: 'Школа хангыля', color: HANGUL_UNIT.color, unit: HANGUL_UNIT },
    ...part1.map((r) => ({ key: `t${r.n}`, sign: r.sign, name: r.short, color: r.color, unit: hasContent(r.n), road: r })),
  ];
  const passed = part1.filter((r) => {
    const u = hasContent(r.n);
    return u && unitProgress(u, done).complete;
  }).length;

  const statusOf = (b: Block): { cls: string; text: string } => {
    if (!b.unit) return { cls: 'locked', text: 'Скоро' };
    const p = unitProgress(b.unit, done);
    if (p.complete) return { cls: 'done', text: 'Пройдено' };
    if (b.unit.id === current) return { cls: 'now', text: `Сейчас: шаг ${p.done + 1} из ${p.total}` };
    if (p.done > 0) return { cls: '', text: `Начато: ${p.done} из ${p.total}` };
    return { cls: '', text: `${p.total} ${plural(p.total, 'шаг', 'шага', 'шагов')}` };
  };

  const start = async (unit: Unit) => {
    const step = unit.steps.find((s) => !done.has(s.id)) ?? unit.steps[0];
    await kvSet('focus', unit.id);
    setOpen(null);
    go({ name: 'learn', stepId: step.id });
  };

  const replay = (stepId: string) => {
    setOpen(null);
    go({ name: 'learn', stepId });
  };

  const sheetUnit = open?.unit;
  const sheetProg = sheetUnit ? unitProgress(sheetUnit, done) : null;
  const nextInSheet = sheetUnit?.steps.find((s) => !done.has(s.id));
  const sheetStars = sheetUnit ? sheetUnit.steps.reduce((n, s) => {
    const row = rows?.get(s.id);
    return n + (row && !row.skipped ? starsOf(row.correct, row.total) : 0);
  }, 0) : 0;

  return (
    <>
      <div className="screen">
        <div className="col" style={{ gap: 4 }}>
          <div className="eyebrow">Часть 1 · быт и TOPIK I</div>
          <h1 className="h1">Мой район</h1>
          <div className="sub">
            Пройдено {passed} {plural(passed, 'тема', 'темы', 'тем')} из 22. Нажмите на здание, чтобы открыть тему.
          </div>
        </div>
        <div className="street">
          <div className="blocks">
            {blocks.map((b) => {
              const st = statusOf(b);
              return (
                <button type="button" key={b.key} className={`building ${st.cls}`} style={{ ['--topic' as string]: b.color }} onClick={() => setOpen(b)}>
                  <span className="house">
                    <span className="sign ko">{b.sign}</span>
                    <span className="body">
                      <i />
                      <i className="door" />
                      <i />
                    </span>
                  </span>
                  <span className="name">{b.name}</span>
                  <span className="status">{st.text}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="card">
          <h2 className="h2">Второй район: работа, документы, TOPIK II</h2>
          <p className="sub">Ещё {part2.length} тем: от собеседования и договоров до эссе для экзамена. Эти темы ещё в разработке.</p>
          <div className="word-chips">
            {part2.slice(0, 8).map((r) => (
              <span key={r.n} className="word-chip ko" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 36, fontSize: 14 }}>
                {r.sign}
              </span>
            ))}
          </div>
        </div>
      </div>

      {open && (
        <Sheet onClose={() => setOpen(null)}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="chip topic ko" style={{ ['--topic' as string]: open.color }}>
              {open.sign}
            </div>
            <button type="button" className="icon-btn" style={{ background: 'var(--ground)' }} aria-label="Закрыть" onClick={() => setOpen(null)}>
              <Icon name="close" size={20} stroke={2.5} />
            </button>
          </div>
          <h2 style={{ fontSize: 22, lineHeight: 1.2, fontWeight: 800 }}>{sheetUnit ? sheetUnit.title : open.road?.title}</h2>
          {sheetUnit && sheetProg ? (
            <>
              <div className="eyebrow">
                {unitLabel(sheetUnit)} · {sheetUnit.words.length} {plural(sheetUnit.words.length, 'слово', 'слова', 'слов')} · {sheetProg.total} {plural(sheetProg.total, 'шаг', 'шага', 'шагов')}
              </div>
              <p style={{ fontSize: 14, lineHeight: 1.45 }}>{sheetUnit.summary}</p>
              <p className="sub">Грамматика: {sheetUnit.grammarLine}.</p>
              {scores && sheetStars > 0 && (
                <p className="sub">
                  Звёзд: {sheetStars} из {sheetProg.total * 3}. Нажмите на пройденный шаг, чтобы пройти его ещё раз и добрать звёзды.
                </p>
              )}
              {sheetUnit.dialogues.length > 0 && <button type="button" className="btn ghost small" onClick={()=>go({name:'rehearse',id:sheetUnit.dialogues[0].id})}>
                 <Icon name="headphones"/>Репетиция без ключа
              </button>}
              {sheetProg.complete && sheetUnit.dialogues.length > 0 && (
                <button className="btn small" type="button" onClick={()=>go({name:'practice', unitId:sheetUnit.id})}>
                  <Icon name="mic"/> Диалог с ИИ
                </button>
              )}
              <div className="step-list">
                {sheetUnit.steps.map((s) => {
                  const isDone = done.has(s.id);
                  const isNext = s.id === nextInSheet?.id;
                  const row = rows?.get(s.id);
                  const label = (
                    <>
                      <span className="dot">{isDone && <Icon name="check" size={14} stroke={3} />}</span>
                      <span>{s.title}</span>
                      {scores && row && !row.skipped && <Stars n={starsOf(row.correct, row.total)} size={14} />}
                    </>
                  );
                  return isDone ? (
                    <button type="button" key={s.id} className="step-row tap done" onClick={() => replay(s.id)}>
                      {label}
                    </button>
                  ) : (
                    <div key={s.id} className={`step-row ${isNext ? 'next' : ''}`}>
                      {label}
                    </div>
                  );
                })}
              </div>
              <button type="button" className="btn" style={{ marginTop: 4 }} onClick={() => start(sheetUnit)}>
                {sheetProg.complete ? 'Пройти ещё раз' : sheetProg.done > 0 ? 'Продолжить тему' : sheetUnit.id === current ? 'Начать' : 'Открыть вне очереди'}
              </button>
              {sheetUnit.id === 'h' && !sheetProg.complete && (
                <button type="button" className="btn quiet" style={{ alignSelf: 'center' }} onClick={() => { setOpen(null); setSkip(true); }}>
                  Я уже знаю хангыль, пропустить
                </button>
              )}
            </>
          ) : (
            open.road && (
              <>
                <div className="eyebrow">
                  Тема {open.road.n} · {PRIORITIES[String(open.road.priority)]}
                </div>
                <p style={{ fontSize: 14, lineHeight: 1.45 }}>{open.road.summary}</p>
                <p className="sub">Грамматика: {open.road.grammarLine}.</p>
                <div className="note">Тема появится в одном из следующих обновлений. Сейчас готовы хангыль и темы 1–{TOPIC_UNITS.length}.</div>
              </>
            )
          )}
        </Sheet>
      )}
      {skip && <SkipHangulSheet onClose={() => setSkip(false)} />}
    </>
  );
}
