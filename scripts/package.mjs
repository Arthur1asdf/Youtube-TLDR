import { statSync, mkdirSync, cpSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { createHash } from 'node:crypto';
const dist = 'dist';
mkdirSync(dist, { recursive: true });
function collect(paths) {
  const entries = {};
  for (const p of paths) {
    const files = statSync(p).isFile()
      ? [p]
      : readdirSync(p, { recursive: true, withFileTypes: true })
          .filter((f) => f.isFile())
          .map((f) => join(f.parentPath, f.name));
    for (const file of files) entries[file.replaceAll('\\', '/')] = readFileSync(file);
  }
  return entries;
}
function pack(name, entries) {
  writeFileSync(join(dist, name + '.zip'), zipSync(entries, { level: 8 }));
}
for (const [dir, name] of [
  ['chrome-mv3', 'Chrome'],
  ['firefox-mv2', 'Firefox'],
]) {
  const out = join(dist, name);
  rmSync(out, { recursive: true, force: true });
  cpSync(join('.output', dir), out, { recursive: true });
  const files = collect([out]);
  pack(
    'TLDR-' + name,
    Object.fromEntries(Object.entries(files).map(([p, content]) => [p.slice(out.length + 1), content])),
  );
}
const release = collect([
  'LICENSE',
  'README.md',
  'SETUP.md',
  'PRIVACY.md',
  'notices',
  'scripts/setup.mjs',
  'scripts/doctor.mjs',
  'build/host.cjs',
  'dist/Chrome',
  'dist/Firefox',
]);
const checks = Object.fromEntries(
  Object.entries(release).map(([k, v]) => [k, createHash('sha256').update(v).digest('hex')]),
);
release['SHA256SUMS.json'] = Buffer.from(JSON.stringify(checks, null, 2));
release['Preview.html'] = readFileSync('dist/Preview.html');
pack('YouTube-TLDR', release);
pack(
  'Source',
  collect([
    '.gitignore',
    '.prettierrc',
    'LICENSE',
    'README.md',
    'SETUP.md',
    'PRIVACY.md',
    'PLAN.md',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'wxt.config.ts',
    'notices',
    'native',
    'entrypoints',
    'src',
    'tests',
    'public',
    'preview',
    'scripts',
  ]),
);
