import { useState } from 'react';
import { hangulOnlyWords, SEED_PER_DAY, skipHangul } from '../srs';
import { Sheet, wordsN } from './common';

/** Лист с подтверждением: пропустить блок хангыля, если человек уже читает по-корейски */
export function SkipHangulSheet({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const count = hangulOnlyWords().length;

  const run = async (withWords: boolean) => {
    setBusy(true);
    await skipHangul(withWords);
    onClose();
  };

  return (
    <Sheet onClose={onClose}>
      <h2 style={{ fontSize: 22, lineHeight: 1.2, fontWeight: 800 }}>Пропустить хангыль?</h2>
      <p style={{ fontSize: 15, lineHeight: 1.45 }}>Уроки алфавита будут отмечены пройденными, и приложение сразу перейдёт к теме «Знакомство».</p>
      <p className="sub">
        В уроках чтения было {wordsN(count)}: мама, банк, море, почему и другие. Их можно добавить в карточки, тогда они будут приходить на повторение по {SEED_PER_DAY} в день. Вернуть уроки можно в Настройках.
      </p>
      <button type="button" className="btn" disabled={busy} onClick={() => run(true)}>
        Пропустить, слова в карточки
      </button>
      <button type="button" className="btn ghost" disabled={busy} onClick={() => run(false)}>
        Пропустить без слов
      </button>
      <button type="button" className="btn quiet" style={{ alignSelf: 'center' }} onClick={onClose}>
        Отмена
      </button>
    </Sheet>
  );
}
