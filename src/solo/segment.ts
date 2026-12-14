export type Timing = {start:number; end:number};
export type Mode = 'scene' | 'phrase';
export const sceneSeconds = 6;

// Leave a little more room before the line than after it. Shift the entire
// window at the edges so even the very first or last line gets context.
export function bounds(cue: Timing, mode: Mode = 'scene', duration = Infinity): Timing {
  if (mode === 'phrase') {
    return {start:Math.max(0, cue.start - .15), end:Math.min(duration, cue.end + .12)};
  }
  const length = Math.min(duration, Math.max(sceneSeconds, cue.end - cue.start + 2));
  const before = (length - (cue.end - cue.start)) * .65;
  const start = Math.max(0, Math.min(duration - length, cue.start - before));
  return {start, end:Math.min(duration, start + length)};
}

export function locate(cue: Timing, span: Timing, time: number) {
  if (span.end<=span.start) return {left:0,width:0,cursor:0,active:false};
  const position = (t:number) => Math.max(0, Math.min(100, 100 * (t-span.start) / (span.end-span.start)));
  const left = position(cue.start);
  return {left, width:position(cue.end)-left, cursor:position(time), active:time>=cue.start && time<cue.end};
}
