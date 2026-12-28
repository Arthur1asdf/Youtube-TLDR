import { build } from 'esbuild';
await build({
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  entryPoints: ['native/host.ts'],
  outfile: 'build/host.cjs',
});
