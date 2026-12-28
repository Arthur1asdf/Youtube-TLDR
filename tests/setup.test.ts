import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test(
  'per-user helper registers both IDs, repairs, speaks native messaging and preserves user files on removal',
  { skip: process.platform === 'win32' },
  (t) => {
    const home = mkdtempSync(join(tmpdir(), 'tldr test ')),
      base = join(home, '.youtube-tldr');
    t.after(() => rmSync(home, { force: true, recursive: true }));
    const run = (...args: string[]) =>
      execFileSync(process.execPath, args, { env: { ...process.env, HOME: home }, encoding: 'utf8' });
    const installer = 'scripts/setup.mjs';
    run(installer, '--dry-run');
    assert.equal(existsSync(base), false);
    run(installer);
    run(installer);
    const mac = process.platform === 'darwin',
      host = 'app.youtube_tldr.helper.json';
    const chrome = join(
      home,
      mac
        ? 'Library/Application Support/Google/Chrome/NativeMessagingHosts'
        : '.config/google-chrome/NativeMessagingHosts',
      host,
    );
    const ff = join(
      home,
      mac
        ? 'Library/Application Support/Mozilla/NativeMessagingHosts'
        : '.mozilla/native-messaging-hosts',
      host,
    );
    assert.deepEqual(JSON.parse(readFileSync(chrome, 'utf8')).allowed_origins, [
      'chrome-extension://bkkfbmhphodkbbnggncfaaniifaebpkd/',
    ]);
    assert.deepEqual(JSON.parse(readFileSync(ff, 'utf8')).allowed_extensions, [
      'youtube-tldr@local.extension',
    ]);
    assert.equal(JSON.parse(run('scripts/doctor.mjs', '--installed')).version, 1);
    const file = join(base, 'captions', 'aaaaaaaaaaa.vtt');
    writeFileSync(file, 'WEBVTT');
    run(installer, '--uninstall', '--browser=chrome');
    assert.equal(existsSync(chrome), false);
    assert.equal(existsSync(ff), true);
    run(installer, '--uninstall');
    assert.equal(existsSync(join(base, 'host')), false);
    assert.equal(existsSync(ff), false);
    assert.equal(readFileSync(file, 'utf8'), 'WEBVTT');
  },
);
