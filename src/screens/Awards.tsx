import type { Go } from '../App';
import { ACHIEVEMENTS, computeStats } from '../game';
import { useCards, useGame, useKv, useNow, useSettings, useStepRows } from '../hooks';
import { plural } from '../ui/common';
import { Badge, LevelCard } from '../ui/Game';
import { Icon } from '../ui/Icon';

const DATE_FMT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const GROUPS = [...new Set(ACHIEVEMENTS.map((a) => a.group))];

/** Экран «Достижения»: уровень, итоги, значки по группам */
export function Awards({ go }: { go: Go }) {
  const now = useNow();
  const game = useGame();
  const settings = useSettings();
  const rows = useStepRows();
  const cards = useCards();
  const days = useKv<Record<string, number>>('days', {});
  if (!rows || !cards || !days) return <div className="screen" />;

  const real = [...rows.values()].filter((r) => !r.skipped);
  const stats = computeStats(game, [...rows.values()], cards, days, now);
  const got = ACHIEVEMENTS.filter((a) => game.unlocked[a.id]).length;

  return (
    <div className="screen">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Назад" onClick={() => go({ name: 'today' })}>
          <Icon name="back" size={22} />
        </button>
        <div className="col grow" style={{ gap: 2 }}>
          <div className="eyebrow">
            Открыто {got} из {ACHIEVEMENTS.length}
          </div>
          <h1 className="h1">Достижения</h1>
        </div>
      </div>

      <LevelCard game={game} goal={settings.goal} now={now} />

      <div className="stats">
        <div className="stat">
          <b>{game.xp}</b>
          <span>{plural(game.xp, 'очко', 'очка', 'очков')} всего</span>
        </div>
        <div className="stat">
          <b>{stats.stars}</b>
          <span>
            {plural(stats.stars, 'звезда', 'звезды', 'звёзд')} из {real.length * 3}
          </span>
        </div>
        <div className="stat">
          <b>{game.bestCombo}</b>
          <span>лучшая серия верных ответов</span>
        </div>
      </div>
      <div className="stats">
        <div className="stat">
          <b>{stats.bestDay}</b>
          <span>рекорд очков за день</span>
        </div>
        <div className="stat">
          <b>{stats.days}</b>
          <span>{plural(stats.days, 'день', 'дня', 'дней')} занятий</span>
        </div>
        <div className="stat">
          <b>{stats.perfect}</b>
          <span>{plural(stats.perfect, 'шаг', 'шага', 'шагов')} без ошибок</span>
        </div>
      </div>

      <div className="card">
        <h2 className="h2">Как считаются очки</h2>
        <div className="sub">
          Шаг даёт 10 очков, каждый ответ с первой попытки ещё одно, шаг без ошибок ещё 5. Каждые пять верных ответов подряд дают 2 очка, пройденная тема 20. Карточка при повторении даёт
          очко, пустая очередь ещё 5. Очки не сгорают: заниматься можно в любом темпе.
        </div>
      </div>

      {GROUPS.map((group) => (
        <div className="col" key={group} style={{ gap: 8 }}>
          <div className="section-title">{group}</div>
          <div className="ach-list">
            {ACHIEVEMENTS.filter((a) => a.group === group).map((a) => {
              const at = game.unlocked[a.id];
              const [value, goal] = a.progress(stats);
              return (
                <div className="ach" key={a.id}>
                  <Badge a={a} on={Boolean(at)} />
                  <span className="col grow" style={{ gap: 2 }}>
                    <b>{a.title}</b>
                    <span className="txt">{a.text}</span>
                    {at ? (
                      <span className="got">Получено {DATE_FMT.format(at)}</span>
                    ) : (
                      goal > 1 && (
                        <>
                          <span className="xpbar">
                            <i style={{ width: `${Math.round((value / goal) * 100)}%` }} />
                          </span>
                          <span className="txt">
                            {value} из {goal}
                          </span>
                        </>
                      )
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
