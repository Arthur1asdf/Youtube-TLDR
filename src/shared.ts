export type Provider = 'codex' | 'claude' | 'ollama';
export type SelectionMode = 'smart' | 'all' | 'manual';
export interface Settings {
  enabled: boolean;
  selection: SelectionMode;
  provider: Provider;
  codexMode: 'default' | 'adaptive';
  language: string;
  shorts: boolean;
  model: string;
  consent: boolean;
}
export const defaults: Settings = {
  enabled: false,
  selection: 'smart',
  provider: 'codex',
  codexMode: 'default',
  language: 'auto',
  shorts: false,
  model: '',
  consent: false,
};
export const providers = { codex: 'Codex', claude: 'Claude Code', ollama: 'Ollama' };
export const HOST = 'app.youtube_tldr.helper';
export const noInfo = 'Not enough information in the transcript to generate a summary.';
export type Cue = { start: number; text: string };
export type Result = {
  sentence: string;
  explanation?: string;
  points: { time: number; name?: string; text: string }[];
  bottomLine?: string;
};
export type State =
  | { kind: 'ready'; result: Result }
  | { kind: 'manual' }
  | { kind: 'missing' }
  | { kind: 'loading' }
  | { kind: 'queued' }
  | { kind: 'error'; message: string };
export type Card = { id: string; rank: number; short: boolean };
export const validID = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{11}$/.test(id);
export const validLang = (lang: string) =>
  typeof lang === 'string' && /^[a-z]{2,3}(-[a-z0-9]{2,8}){0,3}$/i.test(lang) && lang.length <= 32;
export const timecode = (s: number) =>
  [...(s >= 3600 ? [Math.floor(s / 3600)] : []), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((p, i) => (i ? String(p).padStart(2, '0') : String(p)))
    .join(':');
export const cacheVersion = 'summary:5';
export const keyFor = (id: string, lang: string, p: Settings) => {
  // Preserve existing default-mode hits. A different policy may select a different model.
  const model =
    p.provider === 'ollama'
      ? p.model
      : p.provider === 'codex' && p.codexMode === 'adaptive'
        ? 'adaptive'
        : '';
  return [cacheVersion, p.provider, model, lang, id].join('/');
};
export const SAMPLE: Cue[] = [
  {
    start: 0,
    text: 'I commuted to the office by bike for a month instead of driving. The main question was whether I could save time.',
  },
  {
    start: 45,
    text: 'The drive was 24 minutes and biking took 19. I saved five minutes each way by using the canal trail.',
  },
  {
    start: 86,
    text: 'The parking garage cost me $80 per month. A secure rack was free, so I saved that full amount.',
  },
  {
    start: 170,
    text: 'I am keeping the bike commute because the canal route is faster and I can skip the parking fees. In heavy rain I will take the bus.',
  },
];
export const errors: Record<string, string> = {
  host: 'Helper unavailable. Run npm run setup in the project folder, then retry.',
  auth: 'Sign in through your provider’s own app with a subscription account, then retry.',
  limited: 'Provider usage limit reached. Retry when your allowance resets.',
  offline: 'Your provider is unavailable. Check the app and connection, then retry.',
  version: 'This CLI needs an update for isolated summarization. Update it and retry.',
  model: 'Start Ollama and choose a downloaded local model in settings.',
  codexModel: 'GPT-6 Luna is unavailable. Choose Codex default in settings and retry.',
  invalid: 'The AI returned an unusable summary. Retry or choose another model.',
  timeout: 'Summarization timed out. Retry or try a smaller local model.',
  throttle: 'YouTube has limited caption requests. Allow time before resuming.',
  captions: 'Caption access is temporarily unavailable. Retry later.',
  config: 'Select a provider and allow summaries in the popup first.',
};
