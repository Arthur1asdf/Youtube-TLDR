import type { Provider } from './shared';

export type Tokens = { input: number; output: number; cached: number };
export type Limit = { minutes: number | null; percent: number; resetsAt: number | null };
export type Counts = Tokens & { calls: number; missing: number; summaries: number };
type History = { since: number; total: Counts; days: Record<string, Counts> };
export type Usage = Partial<Record<Provider, History>>;
export type Period = 'today' | 'week' | 'all';
export const zero = (): Counts => ({
  input: 0,
  output: 0,
  cached: 0,
  calls: 0,
  missing: 0,
  summaries: 0,
});

// Local calendar days remain aligned across daylight saving changes.
function day(date: Date, offset = 0) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + offset) / 86400000;
}
function add(a: Counts, b: Counts) {
  for (const key of Object.keys(a) as (keyof Counts)[]) a[key] += b[key];
  return a;
}
export function record(
  usage: Usage,
  provider: Provider,
  event: Tokens | null | 'summary',
  now = new Date(),
) {
  const history: History = (usage[provider] ??= { since: now.getTime(), total: zero(), days: {} });
  const change = zero();
  if (event === 'summary') change.summaries++;
  else {
    change.calls++;
    if (event) Object.assign(change, event);
    else change.missing++;
  }
  add(history.total, change);
  add((history.days[day(now)] ??= zero()), change);
  for (const d of Object.keys(history.days)) if (+d < day(now, -6)) delete history.days[d];
}
export function totals(history: History | undefined, period: Period, now = new Date()) {
  if (!history) return zero();
  if (period === 'all') return { ...history.total };
  const counts = zero();
  for (let i = 0; i < (period === 'today' ? 1 : 7); i++) {
    const bucket = history.days[day(now, -i)];
    if (bucket) add(counts, bucket);
  }
  return counts;
}
