import {
  existsSync,
  statSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  chmodSync,
  renameSync,
  rmSync,
  accessSync,
  constants,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, delimiter, isAbsolute } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const project = fileURLToPath(new URL('../', import.meta.url));
const hostName = 'app.youtube_tldr.helper',
  home = homedir(),
  base = join(home, '.youtube-tldr');
const flag = (k) => process.argv.includes('--' + k),
  dry = flag('dry-run'),
  remove = flag('uninstall');
const win = process.platform === 'win32',
  mac = process.platform === 'darwin';
const shell = join(base, win ? 'host.cmd' : 'host'),
  node = win ? 'node.exe' : 'node';
const target = process.argv.find((a) => a.startsWith('--browser='))?.split('=')[1] || 'both';
if (!['chrome', 'firefox', 'both'].includes(target)) throw Error('Use --browser=chrome, firefox or both');
if (!['darwin', 'linux', 'win32'].includes(process.platform))
  throw Error('Supported platforms are macOS, Windows and Linux.');
if (Number(process.versions.node.split('.')[0]) < 22) throw Error('Use Node 22.14 or newer.');
const targets = ['chrome', 'firefox'].filter((b) => b === target || target === 'both');
const dirs = (process.env.PATH || '').split(delimiter).filter((p) => isAbsolute(p));
dirs.push(
  join(home, '.local', 'bin'),
  ...(mac
    ? [
        '/opt/homebrew/bin',
        '/usr/local/bin',
        '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS',
      ]
    : []),
);
function find(name) {
  for (const d of dirs) {
    const p = join(d, name + (win ? '.exe' : ''));
    try {
      accessSync(p, constants.X_OK);
      if (statSync(p).isFile()) return p;
    } catch {}
    if (win && name === 'codex') {
      const entry = join(d, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
      if (existsSync(entry)) return entry;
    }
  }
}
const tools = Object.fromEntries(['codex', 'claude', 'ollama'].map((k) => [k, find(k)]));
const browserDirs = mac
  ? {
      chrome: 'Library/Application Support/Google/Chrome/NativeMessagingHosts',
      firefox: 'Library/Application Support/Mozilla/NativeMessagingHosts',
    }
  : { chrome: '.config/google-chrome/NativeMessagingHosts', firefox: '.mozilla/native-messaging-hosts' };
function location(b) {
  return win ? join(base, b + '.json') : join(home, browserDirs[b], hostName + '.json');
}
const regKey = (b) =>
  'HKCU\\Software\\' +
  (b === 'chrome' ? 'Google\\Chrome' : 'Mozilla') +
  '\\NativeMessagingHosts\\' +
  hostName;
const runReg = (...args) =>
  execFileSync('reg.exe', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
function write(dest, contents, mode = 0o600) {
  mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
  const tmp = dest + '.tmp-' + process.pid;
  writeFileSync(tmp, contents, { mode, flag: 'wx' });
  renameSync(tmp, dest);
}
function paths(b) {
  const built = join(project, 'dist', b === 'chrome' ? 'Chrome' : 'Firefox');
  return existsSync(join(built, 'manifest.json'))
    ? built
    : join(project, '.output', b === 'chrome' ? 'chrome-mv3' : 'firefox-mv2');
}
const owners = join(base, 'installation.json');
if (!remove) {
  const src = join(project, 'build', 'host.cjs');
  if (!existsSync(src)) throw Error('Run npm ci and npm run build before setup.');
  const checks = join(project, 'SHA256SUMS.json');
  if (existsSync(checks)) {
    for (const [p, digest] of Object.entries(JSON.parse(readFileSync(checks, 'utf8')))) {
      if (
        createHash('sha256')
          .update(readFileSync(join(project, p)))
          .digest('hex') !== digest
      )
        throw Error('Release file changed: ' + p);
    }
  }
  console.log(
    'Detected providers:',
    Object.keys(tools)
      .filter((k) => tools[k])
      .join(', ') || 'none on PATH',
  );
  console.log('Platform:', process.platform, process.arch);
  if (
    !existsSync(owners) &&
    ['host', 'host.cmd', node, 'host.cjs', 'start.cjs'].some((f) => existsSync(join(base, f)))
  )
    throw Error('There is already an unmanaged helper installation in ' + base);
}
for (const b of targets) {
  const p = location(b);
  if (existsSync(p) && JSON.parse(readFileSync(p, 'utf8')).path !== shell)
    throw Error('Another installation owns ' + p);
  if (win) {
    let key;
    try {
      key = runReg('query', regKey(b), '/ve');
    } catch {}
    if (key && !key.includes(p)) throw Error('Another installation owns ' + regKey(b));
  }
  if (!remove && !existsSync(join(paths(b), 'manifest.json'))) throw Error('Missing build for ' + b);
}
console.log(
  (dry ? 'Dry run · ' : '') +
    (remove ? 'Remove' : 'Register') +
    ' local helper for ' +
    targets.join(', ') +
    ' under ' +
    base,
);
if (!dry && !remove) {
  mkdirSync(join(base, 'captions'), { recursive: true, mode: 0o700 });
  write(owners, JSON.stringify({ name: hostName, version: 1 }));
  write(join(base, 'host.cjs'), readFileSync(join(project, 'build', 'host.cjs')));
  const bin = join(base, node);
  const temp = bin + '.tmp-' + process.pid;
  copyFileSync(process.execPath, temp, constants.COPYFILE_EXCL);
  chmodSync(temp, 0o700);
  renameSync(temp, bin);
  const boot =
    'const p=' +
    JSON.stringify(tools) +
    ';\n' +
    'if(p.codex)process.env.TLDR_CODEX=p.codex; if(p.claude)process.env.TLDR_CLAUDE=p.claude;\n' +
    'process.env.PATH=[__dirname,' +
    JSON.stringify(dirname(process.execPath)) +
    ",process.env.PATH].join(require('node:path').delimiter);\nrequire('./host.cjs');\n";
  write(join(base, 'start.cjs'), boot);
  write(
    shell,
    win
      ? '@echo off\r\n"%~dp0node.exe" "%~dp0start.cjs"\r\n'
      : '#!/bin/sh\nexec ' + quote(bin) + ' ' + quote(join(base, 'start.cjs')) + '\n',
    0o700,
  );
}
for (const b of targets) {
  const file = location(b);
  if (remove) {
    if (!dry && existsSync(owners) && existsSync(file)) {
      if (win) runReg('delete', regKey(b), '/f');
      rmSync(file);
    }
    continue;
  }
  const m = JSON.parse(readFileSync(join(paths(b), 'manifest.json'), 'utf8'));
  const access =
    b === 'chrome'
      ? {
          allowed_origins: [
            'chrome-extension://' +
              createHash('sha256')
                .update(Buffer.from(m.key, 'base64'))
                .digest('hex')
                .slice(0, 32)
                .replace(/./g, (x) => String.fromCharCode(97 + parseInt(x, 16))) +
              '/',
          ],
        }
      : { allowed_extensions: [m.browser_specific_settings.gecko.id] };
  const manifest = {
    name: hostName,
    description: 'YouTube TLDR caption and summary helper',
    path: shell,
    type: 'stdio',
    ...access,
  };
  if (!dry) {
    write(file, JSON.stringify(manifest, null, 2));
    if (win) runReg('add', regKey(b), '/ve', '/t', 'REG_SZ', '/d', file, '/f');
  }
  console.log(
    b === 'chrome' ? 'Chrome · Load unpacked folder' : 'Firefox · Load temporary add-on',
    b === 'chrome' ? paths(b) : join(paths(b), 'manifest.json'),
  );
}
if (remove && !dry && existsSync(owners) && !['chrome', 'firefox'].some((k) => existsSync(location(k)))) {
  for (const file of [shell, join(base, node), join(base, 'host.cjs'), join(base, 'start.cjs'), owners])
    rmSync(file, { force: true });
  console.log(
    'Helper removed. Local caption files were preserved. Remove the extension in your browser.',
  );
}
