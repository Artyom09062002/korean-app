import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PastLine } from '../ui/DialogueHistory';
import type { Go } from '../App';
import { speak, speakAll, stopSpeaking } from '../audio';
import { useKv, useSettings } from '../hooks';
import { sceneImage } from '../images';
import { ALBUM, STORIES, albumOf, cardId, saveCard, turnOf, type Story } from '../stories';
import { Art, SpeakButton } from '../ui/common';
import { Icon } from '../ui/Icon';

export function StoryTile({ go }: { go: Go }) {
  const album = albumOf(useKv(ALBUM, []));
  const last = album.at(-1);
  const lastIndex = STORIES.findIndex((s) => last?.startsWith(s.scene + '-'));
  const story = STORIES.find((s) => !album.some((id) => id.startsWith(s.scene + '-'))) ?? STORIES[(lastIndex + 1) % STORIES.length];
  const { autoplay } = useSettings();
  return (
    <button
      type="button"
      className="story-tile"
      onClick={() => {
        go({ name: 'story', scene: story.scene });
        if (autoplay) speak(story.first.ask[0], undefined, undefined, 'partner');
      }}
    >
      <span className="story-text">
        <span>Сеул в двух репликах</span>
        <b>{story.title}</b>
        <span className="story-play">
          <Icon name="play" size={16} />
          Сыграть
        </span>
      </span>
      <Art name={sceneImage(story.scene)} />
    </button>
  );
}

export function Stories({ go, scene }: { go: Go; scene: string }) {
  const [story, setStory] = useState(STORIES.find((s) => s.scene === scene) ?? STORIES[0]);
  const [first, setFirst] = useState<number>();
  const [ending, setEnding] = useState<number>();
  const [albumOpen, setAlbumOpen] = useState(false);
  const [translate, setTranslate] = useState(true);
  const [error, setError] = useState(false);
  const cards = albumOf(useKv(ALBUM, []));
  const { autoplay } = useSettings();
  const body = useRef<HTMLDivElement>(null);
  const turn = turnOf(story, first);
  const last = ending === undefined ? undefined : story.endings[ending];
  const index = STORIES.indexOf(story);
  const next = STORIES[(index + 1) % STORIES.length];
  const readingSecond = first !== undefined && ending === undefined && !albumOpen;
  useLayoutEffect(() => {
    const el = body.current;
    if (el) el.scrollTop = readingSecond ? el.scrollHeight : 0;
  }, [first, ending, story, albumOpen, readingSecond, translate]);

  function exchange(turn: typeof story.first, choice: number, recap = false) {
    const [ko, ru] = turn.replies[choice];
    const translation = translate || recap ? 'open' : 'hidden';
    return (
      <>
        <PastLine name={story.who} mine={false} ko={turn.ask[0]} ru={turn.ask[1]} translation={translation} />
        <PastLine name="Вы" mine ko={ko} ru={ru} translation={translation} />
      </>
    );
  }
  useEffect(() => {
    const stop = () => {
      if (document.hidden) stopSpeaking();
    };
    document.addEventListener('visibilitychange', stop);
    return () => {
      document.removeEventListener('visibilitychange', stop);
      stopSpeaking();
    };
  }, []);
  function begin(s: Story) {
    stopSpeaking();
    setStory(s);
    setFirst(undefined);
    setEnding(undefined);
    setError(false);
    setAlbumOpen(false);
    if (autoplay) speak(s.first.ask[0], undefined, undefined, 'partner');
  }
  function choose(i: number) {
    const ko = turn.replies[i][0];
    stopSpeaking();
    if (first === undefined) {
      setFirst(i);
      if (autoplay)
        speakAll([
          { ko, who: 'me' },
          { ko: turnOf(story, i).ask[0], who: 'partner' },
        ]);
    } else {
      if (autoplay) speak(ko, undefined, undefined, 'me');
      const choice = first * 2 + i;
      setEnding(choice);
      void saveCard(story, choice).catch(() => setError(true));
    }
  }
  function openCard(s: Story, i: number) {
    stopSpeaking();
    setStory(s);
    setEnding(i);
    setFirst(Math.floor(i / 2));
    setAlbumOpen(false);
    setError(false);
  }
  return (
    <div className="learn stories">
      <header className="learn-head">
        <button type="button" className="icon-btn" aria-label="Закрыть историю" onClick={() => go({ name: 'today' })}>
          <Icon name="close" />
        </button>
        <b className="grow">{albumOpen ? 'Мои открытки' : story.title}</b>
        <button
          type="button"
          className="album-go"
          onClick={() => {
            stopSpeaking();
            setAlbumOpen((x) => !x);
          }}
        >
          <Icon name={albumOpen ? 'back' : 'cards'} size={18} />
          {albumOpen ? 'Назад' : 'Альбом'}
        </button>
      </header>
      <div className="learn-body" ref={body}>
        {albumOpen ? (
          <>
            <p className="sub">Выберите историю. У каждой четыре финала. Понравившиеся открытки можно перечитать и послушать.</p>
            {STORIES.map((s) => (
              <section className="card album-row" key={s.scene}>
                <button type="button" className="row album-play" onClick={() => begin(s)}>
                  <Art name={sceneImage(s.scene)} />
                  <b className="grow">{s.title}</b>
                  <Icon name="play" />
                </button>
                {s.endings.map(
                  ([title], i) =>
                    cards.includes(cardId(s, i)) && (
                      <button type="button" key={title} className="row album-read" onClick={() => openCard(s, i)}>
                        <Icon name="cards" size={17} />
                        <span className="grow">{title}</span>
                        <Icon name="chevron" size={18} />
                      </button>
                    )
                )}
              </section>
            ))}
          </>
        ) : last && first !== undefined && ending !== undefined ? (
          <>
            <article className="postcard" aria-live="polite">
              <div className="postcard-picture">
                <Art name={sceneImage(story.scene)} />
                <span className="stamp" lang="ko">
                  서울
                  <br />
                  SEOUL
                </span>
              </div>
              <h1>{last[0]}</h1>
              <p>{last[1]}</p>
            </article>
            {error && <p role="alert">Открытка не сохранилась. Проверьте свободное место на устройстве.</p>}
            <div className="line-list story-recap" role="region" aria-label="Весь диалог">
              {exchange(story.first, first, true)}
              {exchange(turn, ending % 2, true)}
            </div>
            <button type="button" className="link-card" onClick={() => go({ name: 'rehearse', id: story.scene })}>
              <Icon name="headphones" />
              <b className="grow">Сыграть по ролям вслух</b>
              <Icon name="chevron" />
            </button>
          </>
        ) : (
          <>
            {first === undefined ? (
              <div className="story-scene">
                <Art name={sceneImage(story.scene)} />
              </div>
            ) : (
              <div className="line-list" role="region" aria-label="Предыдущие реплики">
                {exchange(story.first, first)}
              </div>
            )}
            <div className="story-moment" key={story.scene + (first ?? 'start')} aria-live="polite">
              <p>{first === undefined ? story.lead : story.follow[first]}</p>
              <div className="story-ask">
                <div className="row">
                  <b className="eyebrow grow">{story.who}</b>
                  <SpeakButton text={turn.ask[0]} speaker="partner" />
                </div>
                <div className="ko" lang="ko">
                  {turn.ask[0]}
                </div>
                {translate && <div className="sub">{turn.ask[1]}</div>}
              </div>
            </div>
          </>
        )}
      </div>
      {!albumOpen && (
        <div className="learn-foot">
          {last ? (
            <div className="row">
              <button type="button" className="btn small ghost grow" onClick={() => begin(story)}>
                Другой финал
              </button>
              <button type="button" className="btn small grow" onClick={() => begin(next)}>
                Ещё история
              </button>
            </div>
          ) : (
            <>
              <div className="row">
                <b className="grow">Что ответите?</b>
                <button type="button" className="story-toggle" aria-pressed={translate} onClick={() => setTranslate((v) => !v)}>
                  {translate ? 'Скрыть перевод' : 'Показать перевод'}
                </button>
              </div>
              {turn.replies.map(([ko, ru], i) => (
                <div key={ko} className="story-option">
                  <button type="button" className="grow" onClick={() => choose(i)}>
                    <span className="ko" lang="ko">
                      {ko}
                    </span>
                    {translate && <span>{ru}</span>}
                  </button>
                  <SpeakButton text={ko} speaker="me" />
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
