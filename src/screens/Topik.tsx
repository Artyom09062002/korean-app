import { TOPIC_UNITS } from '../content';
import { useDone } from '../hooks';

export function Topik() {
  const done = useDone();
  const grammar = TOPIC_UNITS.flatMap((u) => u.steps.filter((s) => s.grammar).map((s) => ({ step: s, g: u.grammar.find((x) => x.id === s.grammar)! })));
  const passed = grammar.filter(({ step }) => done?.has(step.id)).length;
  return (
    <div className="screen">
      <div className="col" style={{ gap: 4 }}>
        <div className="eyebrow">Экзамен по корейскому</div>
        <h1 className="h1">TOPIK</h1>
        <div className="sub">Тренажёр в формате экзамена появится на следующем этапе, когда будут готовы все темы первого района. Сейчас каждая тема уже готовит к нему: вывески, цены на слух, выбор ответа на реплику.</div>
      </div>
      <div className="card">
        <h2 className="h2">TOPIK I: уровни 1 и 2</h2>
        <div className="kv"><span>Аудирование</span><span>30 вопросов, 40 минут</span></div>
        <div className="kv"><span>Чтение</span><span>40 вопросов, 60 минут</span></div>
        <div className="kv"><span>Максимум</span><span>200 баллов</span></div>
        <div className="kv"><span>Уровень 1</span><span>от 80 баллов</span></div>
        <div className="kv"><span>Уровень 2</span><span>от 140 баллов</span></div>
      </div>
      <div className="card">
        <h2 className="h2">TOPIK II: уровни 3–6</h2>
        <div className="kv"><span>Аудирование</span><span>50 вопросов, 60 минут</span></div>
        <div className="kv"><span>Письмо</span><span>4 задания, 50 минут</span></div>
        <div className="kv"><span>Чтение</span><span>50 вопросов, 70 минут</span></div>
        <div className="kv"><span>Уровень 3 / 4</span><span>от 120 / 150 баллов из 300</span></div>
      </div>
      <div className="card">
        <h2 className="h2">Грамматика уровня 1</h2>
        <p className="sub">
          Пройдено {passed} из {grammar.length} конструкций в готовых темах.
        </p>
        <div className="step-list">
          {grammar.map(({ step, g }) => (
            <div key={g.id} className={`step-row ${done?.has(step.id) ? 'done' : ''}`}>
              <span className="dot" />
              <span>{g.title}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
