import { SAMPLE, validID, validLang, errors } from '../src/shared';
import { readVideo, parseTrack, type Context } from './captions';
import { withProvider, localModels, readLimits, codexModel } from './provider';
import type { Tokens } from '../src/usage';
import { captionBudget, summarize } from './summarize';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const controller = new AbortController();
// Keep the prepared captions in this process. Only a start signal can unlock inference.
let start: (() => void) | undefined;
function waitForSlot(signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const stop = () => reject(Error('offline'));
    signal.addEventListener('abort', stop, { once: true });
    start = () => {
      start = undefined;
      signal.removeEventListener('abort', stop);
      resolve();
    };
    writeFrame({ prepared: true });
  });
}
async function handle(m: any) {
  if (m?.action === 'info') return { models: await localModels(), version: 1, adaptive: true };
  if (m?.action === 'limits' && m.provider === 'codex')
    return { limits: await readLimits(controller.signal) };
  if (
    !['codex', 'claude', 'ollama'].includes(m?.provider) ||
    typeof m.model !== 'string' ||
    m.model.length > 160 ||
    !validLang(m.language)
  )
    throw Error('config');
  const { signal } = controller;
  let context: Context = {};
  let cues = SAMPLE,
    source = 'sample';
  if (m.action === 'summarize' && validID(m.id)) {
    const dir = join(homedir(), '.youtube-tldr', 'captions');
    const file = ['.vtt', '.srt']
      .map((ext) => join(dir, m.id + ext))
      .find((p) => statSync(p, { throwIfNoEntry: false })?.isFile());
    if (file) {
      if (statSync(file).size > 5e6) throw Error('captions');
      cues = parseTrack(readFileSync(file, 'utf8'));
      source = 'file';
    } else {
      ({ cues, context } = await readVideo(m.id, m.language, signal));
      source = 'youtube';
    }
  } else if (m.action !== 'test') throw Error('config');
  if (!cues.length) return { result: null, source };
  if (m.action === 'summarize' && m.prepare === true) await waitForSlot(signal);
  const result = await withProvider(
    m.provider,
    m.provider === 'codex' ? codexModel(cues, m.codexMode, context) : m.model,
    signal,
    (ask) => summarize(cues, m.language, ask, context, captionBudget(m.provider)),
    (tokens) => {
      // Emit completed calls immediately so later retries or cancellation can't lose them.
      if (m.progress === true) writeFrame({ tokens });
      else usage.push(tokens);
    },
  );
  return { result, source };
}
// One bounded job per native port, optionally followed by a start signal.
const usage: (Tokens | null)[] = [];
function writeFrame(data: any, done?: () => void) {
  const b = Buffer.from(JSON.stringify(data)),
    n = Buffer.alloc(4);
  n.writeUInt32LE(b.length);
  process.stdout.write(Buffer.concat([n, b]), done);
}
function reply(data: any) {
  writeFrame(usage.length ? { ...data, usage } : data, () => process.exit(0));
}
process.stdout.on('error', () => controller.abort());
let data = Buffer.alloc(0),
  busy = false;
process.stdin.on('data', (chunk: Buffer) => {
  if (busy && !start) return;
  data = Buffer.concat([data, chunk]);
  if (data.length < 4) return;
  const len = data.readUInt32LE();
  if (len > 4096) return reply({ error: 'config' });
  if (data.length < 4 + len) return;
  let m;
  try {
    m = JSON.parse(data.subarray(4, 4 + len).toString());
  } catch {
    return reply({ error: 'config' });
  }
  data = Buffer.alloc(0);
  if (busy) {
    if (m?.action !== 'start') return reply({ error: 'config' });
    start?.();
    return;
  }
  busy = true;
  handle(m)
    .then(reply)
    .catch((e) => reply({ error: Object.hasOwn(errors, e.message) ? e.message : 'offline' }));
});
process.stdin.on('end', () => {
  if (!busy) process.exit(0);
  if (!process.env.TLDR_DOCTOR) controller.abort();
});
process.on('SIGTERM', () => controller.abort());
