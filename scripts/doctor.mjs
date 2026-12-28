import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
export function request(message, installed = false) {
  const base = join(homedir(), '.youtube-tldr');
  const native = join(base, process.platform === 'win32' ? 'host.cmd' : 'host');
  return new Promise((resolve, reject) => {
    const child =
      installed && existsSync(native) && process.platform !== 'win32'
        ? spawn(native, [], { env: { ...process.env, TLDR_DOCTOR: '1' } })
        : spawn(process.execPath, [installed ? join(base, 'start.cjs') : 'build/host.cjs'], {
            env: { ...process.env, TLDR_DOCTOR: '1' },
          });
    const b = Buffer.from(JSON.stringify(message)),
      n = Buffer.alloc(4);
    n.writeUInt32LE(b.length);
    let data = Buffer.alloc(0);
    child.stdout.on('data', (d) => (data = Buffer.concat([data, d])));
    child.on('error', reject);
    child.once('close', () => {
      if (data.length < 4 || data.readUInt32LE() !== data.length - 4)
        return reject(Error('Helper returned an invalid native message'));
      try {
        resolve(JSON.parse(data.subarray(4).toString()));
      } catch (e) {
        reject(e);
      }
    });
    child.stdin.end(Buffer.concat([n, b]));
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [provider = 'info', model = ''] = process.argv.slice(2).filter((x) => x !== '--installed');
  const output = await request(
    { action: provider === 'info' ? 'info' : 'test', provider, language: 'en', model },
    process.argv.includes('--installed'),
  );
  console.log(JSON.stringify(output, null, 2));
  if (output.error || output.result === null) process.exitCode = 1;
}
