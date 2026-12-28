import test from 'node:test';
import assert from 'node:assert/strict';
import { record, totals, type Usage } from '../src/usage';
import { claudeUsage, codexLimits, codexUsage, ollamaUsage } from '../native/usage';

test('only completed Codex turn events count, including cached input and reasoning exactly once', () => {
  const usage = {
    input_tokens: 8170,
    cached_input_tokens: 2048,
    output_tokens: 210,
    reasoning_output_tokens: 50,
  };
  const line = JSON.stringify({ type: 'turn.completed', usage });
  const transcript = [
    'notice',
    JSON.stringify({ type: 'item.completed', item: { text: line }, usage }),
    line,
    line,
    '{"type":"turn.completed"}',
  ].join('\n');
  const turn = { input: 8170, output: 210, cached: 2048 };
  assert.deepEqual(codexUsage(transcript), [turn, turn, null]);
});
test('Claude cache creation and reads add to input; Ollama uses evaluation counters', () => {
  assert.deepEqual(
    claudeUsage({
      input_tokens: 21,
      cache_creation_input_tokens: 1000,
      cache_read_input_tokens: 500,
      output_tokens: 123,
    }),
    { input: 1521, output: 123, cached: 500 },
  );
  assert.deepEqual(claudeUsage({ input_tokens: 10, output_tokens: 30 }), {
    input: 10,
    output: 30,
    cached: 0,
  });
  assert.deepEqual(ollamaUsage({ prompt_eval_count: 500, eval_count: 95 }), {
    input: 500,
    output: 95,
    cached: 0,
  });
  assert.equal(ollamaUsage({ prompt_eval_count: 400 }), null);
  assert.equal(claudeUsage({ input_tokens: -1, output_tokens: 12 }), null);
  assert.equal(claudeUsage({ input_tokens: 10, output_tokens: '20' }), null);
});
test('Codex uses only reported account windows and omits account data', () => {
  const primary = { usedPercent: 0, windowDurationMins: 300, resetsAt: 1799022754 };
  const secondary = { usedPercent: 32, windowDurationMins: 10080, resetsAt: null };
  assert.deepEqual(
    codexLimits({
      accountId: 'drop',
      rateLimits: { limitId: 'other' },
      rateLimitsByLimitId: { codex: { primary, secondary } },
    }),
    [
      { minutes: 300, percent: 0, resetsAt: 1799022754 },
      { minutes: 10080, percent: 32, resetsAt: null },
    ],
  );
  assert.deepEqual(codexLimits({ rateLimits: { primary: secondary } }), [
    { minutes: 10080, percent: 32, resetsAt: null },
  ]);
  assert.deepEqual(
    codexLimits({ rateLimits: { primary: { usedPercent: -1 }, secondary: { usedPercent: 140 } } }),
    [],
  );
  assert.deepEqual(codexLimits({ rateLimits: { limitId: 'other', primary } }), []);
  assert.deepEqual(codexLimits(undefined), []);
});
test('usage rolls over at local midnight, retains a week and preserves lifetime by provider', () => {
  const book: Usage = {};
  for (let day = 1; day <= 12; day++) {
    const date = new Date(2026, 2, day, 23, 59);
    record(book, 'codex', { input: 101, output: 12, cached: 100 }, date);
    record(book, 'codex', 'summary', date);
  }
  const next = new Date(2026, 2, 13, 0, 1);
  assert.equal(totals(book.codex, 'week', next).calls, 6);
  assert.equal(totals(book.codex, 'today', next).calls, 0);
  record(book, 'codex', null, next);
  record(book, 'ollama', { input: 2, output: 2, cached: 0 }, next);
  assert.equal(totals(book.codex, 'today', next).missing, 1);
  assert.equal(totals(book.ollama, 'all', next).input, 2);
  assert.equal(totals(book.codex, 'all', next).input, 1212);
  assert.equal(totals(book.codex, 'all', next).summaries, 12);
  assert.equal(Object.keys(book.codex!.days).length, 7);
  assert.equal(totals(book.codex, 'week', new Date(2026, 4, 1)).input, 0);
});

test('native helper sends counts for every attempt before the final answer, even after bad model JSON', async (t) => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { execFileSync } = await import('node:child_process');
  const home = mkdtempSync(join(tmpdir(), 'usage-test-'));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  const cli = join(home, 'cli.js');
  writeFileSync(
    cli,
    `
    const fs = require('node:fs');
    const args=process.argv.slice(2);
    if(args[0]==='login') console.error('Logged in using ChatGPT');
    else if(args[0]==='auth') console.log('Claude Pro');
    else {
      const retry = fs.readFileSync(0,'utf8').includes('Correct the output format');
      const result = retry ? JSON.stringify({sentence:'The bike saved time.',points:[{index:1,text:'Five minutes faster.'}]}) : 'bad answer';
      const usage = {input_tokens: 23,output_tokens:9};
      if(args.includes('--json')) {
        fs.writeFileSync(args[args.indexOf('-o')+1],result);
        console.log(JSON.stringify({type:'turn.completed',usage}));
      } else if(args[args.indexOf('--output-format')+1]==='json'){
        console.log(JSON.stringify({type:'result', result,usage}));
      } else process.exit(1);
    }`,
  );
  for (const provider of ['codex', 'claude']) {
    const body = Buffer.from(
      JSON.stringify({ action: 'test', language: 'en', model: '', provider, progress: true }),
    );
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length);
    let bytes = execFileSync(process.execPath, ['build/host.cjs'], {
      input: Buffer.concat([header, body]),
      env: { ...process.env, TLDR_DOCTOR: '1', TLDR_CODEX: cli, TLDR_CLAUDE: cli, HOME: home },
      timeout: 8000,
    });
    const frames = [];
    while (bytes.length) {
      const end = 4 + bytes.readUInt32LE();
      frames.push(JSON.parse(bytes.subarray(4, end).toString()));
      bytes = bytes.subarray(end);
    }
    const progress = { tokens: { input: 23, output: 9, cached: 0 } };
    assert.equal(frames.length, 3);
    assert.deepEqual(frames.slice(0, 2), [progress, progress]);
    assert.equal(frames[2].result.sentence, 'The bike saved time.');
    assert.equal(frames[2].usage, undefined);
  }
});
