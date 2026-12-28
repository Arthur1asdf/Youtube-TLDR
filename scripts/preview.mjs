import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
const text = (f) => readFileSync(f, 'utf8');
const url = (f, mime) => 'data:' + mime + ';base64,' + readFileSync(f).toString('base64');
const assets = Object.fromEntries(
  readdirSync('preview/assets')
    .filter((s) => s.endsWith('.jpg'))
    .map((s) => [s.slice(0, -4), url('preview/assets/' + s, 'image/jpeg')]),
);
const bundle = await build({
  entryPoints: ['preview/main.ts'],
  bundle: true,
  minify: true,
  write: false,
  target: 'es2022',
  format: 'iife',
  plugins: [
    {
      name: 'styles',
      setup(b) {
        b.onResolve({ filter: /\.css\?inline$/ }, (arg) => ({
          path: resolve(arg.resolveDir, arg.path.replace('?inline', '')),
          namespace: 'inline',
        }));
        b.onLoad({ filter: /.*/, namespace: 'inline' }, (arg) => ({
          contents: text(arg.path),
          loader: 'text',
        }));
      },
    },
  ],
});
const fonts = ['roboto', 'roboto-condensed']
  .map(
    (f, i) =>
      '@font-face{font-family:"' +
      (i ? 'Condensed' : 'Roboto Variable') +
      '";font-style:normal;font-weight:100 900;font-display:swap;src:url("' +
      url(
        'node_modules/@fontsource-variable/' + f + '/files/' + f + '-latin-wght-normal.woff2',
        'font/woff2',
      ) +
      '") format("woff2")}',
  )
  .join('');
mkdirSync('dist', { recursive: true });
writeFileSync(
  'dist/Preview.html',
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>YouTube TLDR · Interactive preview</title><link rel="icon" href="' +
    url('public/icon/32.png', 'image/png') +
    '"><style>' +
    fonts +
    text('preview/style.css') +
    '</style><body><script>const pictures=' +
    JSON.stringify(assets) +
    ';' +
    bundle.outputFiles[0].text.replaceAll('</script', '<\\/script') +
    '</script></body></html>',
);
