export type Subtitle = {start:number; end:number; text:string};
function seconds(value: string) {
  return value.replace(',','.').split(':').reduce((n,v) => 60*n+Number(v),0);
}
export function parseSubtitles(text: string): Subtitle[] {
  const rows: Subtitle[] = [];
  for (const block of text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split(/\n[ \t]*\n/)) {
    const lines = block.trim().split('\n');
    const pos = lines.findIndex(l => l.includes('-->'));
    if (pos < 0 || pos > 1 || /^NOTE(?: |$)/.test(lines[0])) continue;
    const m = lines[pos].match(/^\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{1,3})(?:\s|$)/);
    if (!m) continue;
    const start = seconds(m[1]), end = seconds(m[2]);
    const value = lines.slice(pos+1).join(' ').replace(/<[^>]*>|\{\\[^}]*\}/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
    if (value && Number.isFinite(end) && end>start && end<86400) rows.push({start,end,text:value});
  }
  return rows.sort((a,b)=>a.start-b.start);
}
export function translationFor(cue: Subtitle, translated: Subtitle[]) {
  let best = 0, text = '';
  for (const item of translated) {
    if (item.start >= cue.end) break;
    const overlap = Math.min(item.end,cue.end) - Math.max(item.start,cue.start);
    if (overlap>best) { best = overlap; text = item.text; }
  }
  return text;
}
