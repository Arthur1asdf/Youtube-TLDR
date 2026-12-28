import type { Cue } from '../src/shared';

function decode(t: string) {
  return t.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (_, s: string) => {
    if (s.startsWith('#')) {
      const n = s[1] === 'x' ? parseInt(s.slice(2), 16) : Number(s.slice(1));
      return n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return (
      ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' } as Record<string, string>)[s] || ''
    );
  });
}
export function clean(cues: Cue[]): Cue[] {
  const out: Cue[] = [];
  for (const c of cues) {
    const text = decode(c.text.replace(/<[^>]*>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (
      !text ||
      !Number.isFinite(c.start) ||
      c.start < 0 ||
      c.start > 1e6 ||
      /^([♪♫\s]|\[\w{0,28}\])+$/.test(text) ||
      text === out.at(-1)?.text
    )
      continue;
    out.push({ start: Math.floor(c.start), text });
  }
  return out.sort((a, b) => a.start - b.start);
}
export function parseTrack(data: string): Cue[] {
  if (!data.trim()) throw Error('captions');
  if (data.trimStart().startsWith('{')) {
    const json = JSON.parse(data);
    if (!Array.isArray(json.events)) throw Error('captions');
    return clean(
      json.events.map((e: any) => ({
        start: e.tStartMs / 1000,
        text: e.segs?.map((s: any) => s.utf8).join('') || '',
      })),
    );
  }
  if (/<transcript\b|<timedtext\b/.test(data)) {
    return clean(
      Array.from(
        data.matchAll(/<(text|p)\s+[^>]*?\b(start|t)="([.\d]+)"[^>]*>([\s\S]*?)<\/\1>/g),
        (m) => ({ start: Number(m[3]) / (m[2] === 't' ? 1000 : 1), text: m[4]! }),
      ),
    );
  }
  if (!data.includes('-->')) throw Error('captions');
  const cues: Cue[] = [];
  for (const b of data.replace(/\r/g, '').split(/\n\s*\n/)) {
    const [, ...lines] = b.split(/(?:^|\n)((?:\d+:)?\d{2}:\d{2}[.,]\d+)\s*-->[^\n]*\n/);
    if (lines.length >= 2)
      cues.push({
        start: lines[0]!
          .replace(',', '.')
          .split(':')
          .reduce((s, n) => 60 * s + Number(n), 0),
        text: lines[1]!,
      });
  }
  return clean(cues);
}
