import { useState, type ReactNode } from 'react';
import { speak, type Speaker } from '../audio';
import { useImage } from '../images';
import { Icon } from './Icon';

export function SpeakButton({ text, variant = 'soft', label = 'Слушать', rate, speaker }: { text: string; variant?: 'soft' | 'big'; label?: string; rate?: number; speaker?: Speaker }) {
  return (
    <button type="button" className={`icon-btn ${variant}`} aria-label={label} onClick={() => speak(text, rate, undefined, speaker)}>
      <Icon name="speaker" size={variant === 'big' ? 24 : 22} />
    </button>
  );
}

export function SlowButton({ text }: { text: string }) {
  return (
    <button type="button" className="pill-btn" aria-label="Слушать медленно" onClick={() => speak(text, 0.5)}>
      медленно
    </button>
  );
}

export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

export const wordsN = (n: number) => `${n} ${plural(n, 'слово', 'слова', 'слов')}`;
export const minutesN = (n: number) => `${n} ${plural(n, 'минута', 'минуты', 'минут')}`;

/** Размер крупного корейского слова по длине, чтобы длинные фразы не ломали строку */
export function sizeClass(ko: string): string {
  if (ko.length > 9) return 'xlong';
  if (ko.length > 5) return 'long';
  return '';
}

/** Готовая картинка img/<name>.webp, если она есть, иначе запасной рисунок (эмодзи) */
export function Art({ name, alt = '', children }: { name: string; alt?: string; children?: ReactNode }) {
  const src = useImage(name);
  const [broken, setBroken] = useState<string | null>(null);
  if (src && broken !== src) return <img className="art" src={src} alt={alt} loading="lazy" decoding="async" onError={() => setBroken(src)} />;
  return <>{children}</>;
}
