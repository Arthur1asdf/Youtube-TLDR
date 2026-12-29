import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test(
  'helper holds captions locally until the browser releases a model slot',
  { timeout: 10000 },
  async (t) => {
    const home = mkdtempSync(join(tmpdir(), 'tldr-prepare-'));
    const cli = join(home, 'mock.js'),
      dir = join(home, '.youtube-tldr', 'captions');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'aaaaaaaaaaa.vtt'),
      'WEBVTT\n\n00:00:05.000 --> 00:00:10.000\nThe canal path saved me eleven minutes on the bike.',
    );
    writeFileSync(
      cli,
      `
    const fs = require('node:fs');
    fs.writeFileSync(require('node:path').join(__dirname,'started'),'yes');
    if(process.argv[2]==='login') console.log('Logged in using ChatGPT');
    else {
      require('node:assert/strict').equal(process.argv[process.argv.indexOf('--model') + 1], 'gpt-6-luna');
      const answer={sentence:'The canal saved eleven minutes.',points:[{index:0,text:'Bike commute.'}]};
      fs.writeFileSync(process.argv[process.argv.indexOf('-o')+1], JSON.stringify(answer));
      console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:80,output_tokens:25}}));
    }
  `,
    );
    const child = spawn(process.execPath, ['build/host.cjs'], {
      env: { ...process.env, HOME: home, USERPROFILE: home, TLDR_CODEX: cli },
    });
    t.after(() => {
      child.kill();
      rmSync(home, { recursive: true, force: true });
    });
    const send = (m: object) => {
      const data = Buffer.from(JSON.stringify(m)),
        size = Buffer.alloc(4);
      size.writeUInt32LE(data.length);
      child.stdin.write(Buffer.concat([size, data]));
    };
    send({
      action: 'summarize',
      id: 'aaaaaaaaaaa',
      language: 'en',
      model: 'unrelated-local-model',
      provider: 'codex',
      codexMode: 'adaptive',
      progress: true,
      prepare: true,
    });
    let buffer = Buffer.alloc(0);
    const frames = [];
    for await (const chunk of child.stdout) {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32LE()) {
        const end = 4 + buffer.readUInt32LE();
        frames.push(JSON.parse(buffer.subarray(4, end).toString()));
        buffer = buffer.subarray(end);
        if (frames.length === 1) {
          assert.deepEqual(frames[0], { prepared: true });
          assert.ok(!existsSync(join(home, 'started')));
          send({ action: 'start' });
        }
      }
    }
    assert.equal(frames.length, 3);
    assert.deepEqual(frames[1], { tokens: { input: 80, output: 25, cached: 0 } });
    assert.equal(frames[2].result.points[0].time, 5);
  },
);
