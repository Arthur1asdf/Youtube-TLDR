import type { Limit, Tokens } from '../src/usage';

const count = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
function tokens(input: unknown, output: unknown, cached: unknown = 0): Tokens | null {
  return count(input) && count(output) && count(cached) && cached <= input
    ? { input, output, cached }
    : null;
}
export function codexUsage(stdout: string): (Tokens | null)[] {
  const reports = [];
  for (const line of stdout.split('\n')) {
    try {
      const event = JSON.parse(line);
      if (event?.type !== 'turn.completed') continue;
      const u = event.usage;
      // Both cached input and reasoning output are already included in the totals.
      reports.push(tokens(u?.input_tokens, u?.output_tokens, u?.cached_input_tokens));
    } catch {
      // Ignore non-JSON CLI notices.
    }
  }
  return reports;
}
export function claudeUsage(u: any) {
  const read = u?.cache_read_input_tokens ?? 0,
    write = u?.cache_creation_input_tokens ?? 0;
  if (!count(read) || !count(write) || !count(u?.input_tokens)) return null;
  return tokens(u.input_tokens + write + read, u.output_tokens, read);
}
export function ollamaUsage(result: any) {
  return tokens(result?.prompt_eval_count, result?.eval_count);
}
export function codexLimits(result: any): Limit[] {
  const bucket = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits;
  if (bucket?.limitId && bucket.limitId !== 'codex') return [];
  const windows: Limit[] = [];
  for (const w of [bucket?.primary, bucket?.secondary]) {
    const percent = w?.usedPercent;
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) continue;
    windows.push({
      percent,
      minutes: count(w.windowDurationMins) && w.windowDurationMins ? w.windowDurationMins : null,
      resetsAt: count(w.resetsAt) && w.resetsAt > 0 && w.resetsAt < 8640000000000 ? w.resetsAt : null,
    });
  }
  return windows;
}
