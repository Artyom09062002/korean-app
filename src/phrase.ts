// Микрофон присылает 20 мс за раз. До начала речи держим только короткий
// запас, чтобы сохранить тихое начало слова и не выгружать всё ожидание.
export const frameMs = 20;
export const pauseMs = 1500;
const frames = (ms: number) => Math.round(ms / frameMs);
export type Detection = 'waiting' | 'hearing' | 'finished' | 'quiet' | 'limit';

export class Phrase {
  constructor(private waitMs = pauseMs) {}
  private samples: Float32Array[] = [];
  private elapsed = 0;
  private attacks = 0;
  private lastVoice = 0;
  private floor = 0.0015;
  private calibration = 0;

  push(chunk: Float32Array): Detection {
    this.elapsed++;
    let power = 0;
    for (const x of chunk) power += x * x;
    const rms = Math.sqrt(power / chunk.length);
    this.samples.push(chunk);
    const started = this.lastVoice > 0;
    // Пропускаем нули при запуске дорожки. Оцениваем фон по тихой части
    // первых 120 мс, сохраняя и эти отсчёты для начала коротких реплик.
    if (!started && rms > 0.00001 && this.calibration < frames(120)) {
      this.floor = this.calibration ? Math.min(this.floor, rms) : Math.min(0.009, rms);
      this.calibration++;
    }
    const threshold = Math.max(0.0028, this.floor * (started ? 2 : 2.6));
    if (!started) {
      // Негромкий постоянный шум повышает порог. Одиночный щелчок его не проходит.
      if (this.samples.length > frames(360)) this.samples.shift();
      this.attacks = rms >= threshold ? this.attacks + 1 : Math.max(0, this.attacks - 2);
      if (rms < threshold) this.floor += (rms - this.floor) * (rms < this.floor ? 0.25 : 0.08);
      if (this.attacks >= frames(80)) this.lastVoice = this.elapsed;
      else if (this.elapsed >= frames(15000)) return 'quiet';
      else return 'waiting';
    } else if (rms >= threshold) {
      this.lastVoice = this.elapsed;
    }
    if (this.elapsed - this.lastVoice >= frames(this.waitMs)) return 'finished';
    // Шум или слишком длинное предложение не отправляем по таймеру.
    if (this.samples.length >= frames(20000)) return 'limit';
    return 'hearing';
  }

  audio(sampleRate: number): Blob {
    const tail = Math.max(0, this.elapsed - this.lastVoice - frames(240));
    return asWav(this.samples.slice(0, this.samples.length - tail), sampleRate);
  }
}

// Один канал PCM16 с частотой AudioContext. Запись остаётся в памяти до запроса.
function asWav(frames: Float32Array[], sampleRate: number): Blob {
  const bytes = frames.reduce((sum, frame) => sum + frame.length * 2, 0);
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const label = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  label(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  label(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, 'data');
  view.setUint32(40, bytes, true);
  let offset = 44;
  for (const frame of frames) {
    for (const x of frame) {
      view.setInt16(offset, Math.round(Math.max(-1, Math.min(1, x)) * 32767), true);
      offset += 2;
    }
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}
