import { build } from 'esbuild';
import { PNG } from 'pngjs';
import { writeFileSync, mkdirSync } from 'node:fs';
await build({
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  entryPoints: ['native/host.ts'],
  outfile: 'build/host.cjs',
});
mkdirSync('public/icon', { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const png = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const X = (x + 0.5) / size,
        Y = (y + 0.5) / size,
        i = (y * size + x) * 4;
      const corner = Math.hypot(
        Math.max(0, Math.abs(X - 0.5) - 0.25),
        Math.max(0, Math.abs(Y - 0.5) - 0.25),
      );
      const line = [0.82, 0.67, 0.51].some(
        (end, j) => X > 0.19 && X < end && Math.abs(Y - 0.3 - j * 0.2) < 0.055,
      );
      const star =
        Math.pow(Math.abs((X - 0.77) / 0.17), 0.65) + Math.pow(Math.abs((Y - 0.68) / 0.19), 0.65) < 1;
      const color =
        line || star ? [255, 255, 255] : [Math.round(110 - 36 * Y), Math.round(95 - 39 * Y), 235];
      png.data.set([...color, Math.max(0, Math.min(255, 255 * ((0.25 - corner) * size + 0.5)))], i);
    }
  writeFileSync('public/icon/' + size + '.png', PNG.sync.write(png));
}
