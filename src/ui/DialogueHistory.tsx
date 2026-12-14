import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { speak } from '../audio';
import { Icon } from './Icon';

// Пока человек читает начало диалога, новые реплики не должны отбирать прокрутку.
// Учитываем изменение доступной высоты при открытии клавиатуры и смене панели микрофона.
export function useDialogueScroll(view: RefObject<HTMLDivElement | null>, cursor: string | null) {
  const following = useRef(true);
  const [reading, setReading] = useState(false);
  const enabled = cursor !== null;

  function latest() {
    following.current = true;
    setReading(false);
    const el = view.current;
    if (el) el.scrollTop = el.scrollHeight;
  }

  function onScroll() {
    const el = view.current;
    if (!enabled || !el) return;
    following.current = el.scrollHeight - el.clientHeight - el.scrollTop < 24;
    setReading(!following.current);
  }

  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    if (!enabled) {
      following.current = true;
      setReading(false);
      el.scrollTop = 0;
    } else if (following.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [view, cursor, enabled]);

  useLayoutEffect(() => {
    const el = view.current;
    if (!enabled || !el) return;
    const follow = () => {
      if (following.current) el.scrollTop = el.scrollHeight;
    };
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(follow) : undefined;
    observer?.observe(el);
    el.addEventListener('load', follow, true);
    return () => {
      observer?.disconnect();
      el.removeEventListener('load', follow, true);
    };
  }, [view, enabled]);

  return { onScroll, reading: enabled && reading, latest };
}

export function JumpToLine({ onClick }: { onClick: () => void }) {
  return (
    <button className="jump-line" type="button" onClick={onClick}>
      К последней реплике <Icon name="chevron" size={17} />
    </button>
  );
}

type Props = {
  name: string;
  mine: boolean;
  ko: string;
  ru: string;
  translation?: 'open' | 'hidden' | 'optional';
  rate?: number;
  onReplay?: () => void;
  onHelp?: () => void;
};

export function PastLine({ name, mine, ko, ru, rate, onReplay, onHelp, translation = 'open' }: Props) {
  return (
    <div className={'past-line' + (mine ? ' mine' : '')}>
      <div className="row">
        <div className="grow">
          <div className="eyebrow">{name}</div>
          <div className="ko" lang="ko">
            {ko}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={'Слушать реплику · ' + name + ' · ' + ko}
          onClick={() => {
            onReplay?.();
            speak(ko, rate, undefined, mine ? 'me' : 'partner');
          }}
        >
          <Icon name="speaker" size={20} />
        </button>
      </div>
      {translation === 'open' && <p className="sub">{ru}</p>}
      {translation === 'optional' && (
        <details
          className="sub"
          onToggle={(e) => {
            if (e.currentTarget.open) onHelp?.();
          }}
        >
          <summary>Показать перевод</summary>
          {ru}
        </details>
      )}
    </div>
  );
}
