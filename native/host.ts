import { SAMPLE, validID, validLang, errors } from '../src/shared';
import { readVideo, parseTrack, type Context } from './captions';
import { withProvider, localModels, readLimits } from './provider';
import type { Tokens } from '../src/usage';
import { summarize } from './summarize';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const controller = new AbortController();
async function handle(m: any) {
  if (m?.action === 'info') return { models: await localModels(), version: 1 };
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
  const result = await withProvider(
    m.provider,
    m.model,
    signal,
    (ask) => summarize(cues, m.language, ask, context, m.provider === 'ollama' ? 16000 : 64000),
    (tokens) => {
      // Emit completed calls immediately so later retries or cancellation can't lose them.
      if (m.progress === true) writeFrame({ tokens });
      else usage.push(tokens);
    },
  );
  return { result, source };
}
// One bounded request per native port. EOF cancels a job when a tab navigates away.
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
  if (busy) return;
  data = Buffer.concat([data, chunk]);
  if (data.length < 4) return;
  const len = data.readUInt32LE();
  if (len > 4096) return reply({ error: 'config' });
  if (data.length < 4 + len) return;
  busy = true;
  let m;
  try {
    m = JSON.parse(data.subarray(4, 4 + len).toString());
  } catch {
    return reply({ error: 'config' });
  }
  handle(m)
    .then(reply)
    .catch((e) => reply({ error: Object.hasOwn(errors, e.message) ? e.message : 'offline' }));
});
process.stdin.on('end', () => {
  if (!busy) process.exit(0);
  if (!process.env.TLDR_DOCTOR) controller.abort();
});
process.on('SIGTERM', () => controller.abort());
