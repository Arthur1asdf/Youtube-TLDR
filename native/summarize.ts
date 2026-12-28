import type { Cue, Result } from '../src/shared';
import type { Context } from './captions';
type Row = { index: number; name?: string; text: string };
const forms = ['insight', 'recap', 'list'] as const;
type Answer = Omit<Result, 'points'> & { form: (typeof forms)[number]; points: Row[] };
type Ask = (prompt: string) => Promise<string>;
export const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['form', 'sentence', 'explanation', 'points', 'bottomLine'],
  properties: {
    form: { type: 'string', enum: forms },
    sentence: { type: 'string' },
    explanation: { type: 'string' },
    points: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          index: { type: 'integer' },
          name: { type: 'string' },
          text: { type: 'string' },
        },
        required: ['index', 'name', 'text'],
      },
    },
    bottomLine: { type: 'string' },
  },
};

function paragraph(value: unknown, limit: number) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > limit) throw Error('invalid');
  return value.replace(/\s+/g, ' ').trim();
}

function check(raw: string, rows: Row[]): Answer {
  try {
    const a = JSON.parse(
      raw
        .trim()
        .replace(/^\x60{3}(json)?\s*/, '')
        .replace(/\x60{3}$/, ''),
    );
    const allowed = new Set(rows.map((r) => r.index));
    if (
      typeof a.sentence !== 'string' ||
      a.sentence.length > 550 ||
      !Array.isArray(a.points) ||
      a.points.length > 250
    )
      throw Error();
    const sentence = a.sentence.trim();
    const explanation = paragraph(a.explanation, 900);
    const bottomLine = paragraph(a.bottomLine, 350).replace(/^bottom line\s*[:–—-]\s*/i, '');
    const seen = new Set<string>();
    const points: Row[] = a.points.map((p: Row) => {
      const name = p.name?.trim() || '';
      if (
        !allowed.has(p.index) ||
        typeof p.text !== 'string' ||
        !p.text.trim() ||
        p.text.length > 450 ||
        name.length > 120
      )
        throw Error();
      // A single cue may introduce several distinct picks.
      const key = name ? 'name:' + name.toLowerCase() : 'cue:' + p.index;
      if (seen.has(key)) throw Error();
      seen.add(key);
      return { index: p.index, ...(name ? { name } : {}), text: p.text.trim() };
    });
    const form = a.form ?? (points[0]?.name ? 'list' : 'recap');
    if (!forms.includes(form)) throw Error();
    if (form === 'list' && points.some((p) => !p.name)) throw Error();
    if (points.length && !sentence && form !== 'list') throw Error();
    if (!points.length && (sentence || explanation || bottomLine)) throw Error();
    return { form, sentence, explanation, points, bottomLine };
  } catch {
    throw Error('invalid');
  }
}
