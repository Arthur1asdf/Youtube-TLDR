import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { findVideos, isHome, ranked } from '../src/feed';
import { defaults, SAMPLE, keyFor, timecode, validID, validLang } from '../src/shared';
import { parseTrack, captions } from '../native/captions';
import { summarize } from '../native/summarize';

test('scope is only desktop Home and valid video identifiers', () => {
  assert.ok(isHome(new URL('https://www.youtube.com/?theme=dark')));
  for (const path of ['/feed/subscriptions', '/watch?v=aaaaaaaaaaa', '/results', '/shorts/aaaaaaaaaaa'])
    assert.ok(!isHome(new URL('https://www.youtube.com' + path)));
  assert.ok(!isHome(new URL('https://example.com/')));
  assert.ok(validID('M7lc1UVf-VE'));
  assert.ok(!validID('../path.jpg'));
  assert.ok(validLang('zh-Hant'));
  assert.ok(!validLang('fr\nrun'));
});
test('grid detects recycled, nested and duplicate cards, skipping ads and Shorts unless enabled', () => {
  const dom = new JSDOM('<main></main>');
  const main = dom.window.document.querySelector('main')!;
  function add(url: string, top: number, ad = false) {
    const el = dom.window.document.createElement('ytd-rich-item-renderer');
    el.innerHTML =
      '<yt-lockup-view-model><a href="' +
      url +
      '"></a></yt-lockup-view-model>' +
      (ad ? '<ytd-ad-slot-renderer/>' : '');
    el.getBoundingClientRect = () =>
      ({ top, height: 300, bottom: top + 300, width: 300, left: 10, right: 310 }) as DOMRect;
    main.append(el);
    return el;
  }
  add('/watch?v=bbbbbbbbbbb', 830);
  const first = add('/watch?v=aaaaaaaaaaa', 90);
  add('/watch?v=aaaaaaaaaaa', 450);
  add('/shorts/ccccccccccc', 100);
  add('/watch?v=ddddddddddd', 100, true);
  add('/watch?v=eeeeeeeeeee&list=123', 50);
  add('/watch?v=fffffffffff', 3000);
  assert.equal(findVideos(main, false).size, 4);
  assert.deepEqual(
    ranked(findVideos(main, false), 700, 1100).map((c) => c.id),
    ['aaaaaaaaaaa', 'bbbbbbbbbbb'],
  );
  assert.equal(ranked(findVideos(main, true), 700, 1100).length, 3);
  first.querySelector('a')!.href = '/watch?v=zzzzzzzzzzz';
  assert.equal(findVideos(main, false).get(first)?.id, 'zzzzzzzzzzz');
  dom.window.close();
});
test('VTT, SRT, public caption files and sound labels', () => {
  const s =
    'WEBVTT\n\n00:00:02.432 --> 00:00:04.500\n[Music]\n\n00:01:01.000 --> 00:01:03.000\nA &amp; B\ncontinued';
  assert.deepEqual(parseTrack(s), [{ text: 'A & B continued', start: 61 }]);
  assert.deepEqual(parseTrack('1\r\n01:12:55,000 --> 01:13:00,000\r\nText'), [
    { text: 'Text', start: 4375 },
  ]);
  assert.equal(timecode(4375), '1:12:55');
  assert.deepEqual(parseTrack('<transcript><text start="9.88">Hi!</text></transcript>'), [
    { text: 'Hi!', start: 9 },
  ]);
  assert.deepEqual(parseTrack('{"events":[{"tStartMs":2100,"segs":[{"utf8":"Hello"}]}]}'), [
    { text: 'Hello', start: 2 },
  ]);
  assert.throws(() => parseTrack(''));
});
test('public transcript chooses creator over automatic captions and rejects redirects', async (t) => {
  let seen = '';
  t.mock.method(globalThis, 'fetch', async (u: URL, opts: RequestInit) => {
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.credentials, 'omit');
    if (u.pathname === '/watch') return new Response('{"INNERTUBE_API_KEY":"example"}');
    if (u.pathname.endsWith('/player'))
      return Response.json({
        videoDetails: { videoId: 'aaaaaaaaaaa' },
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                languageCode: 'en',
                kind: 'asr',
                baseUrl: 'https://www.youtube.com/api/timedtext?v=aaaaaaaaaaa&kind=asr',
              },
              {
                languageCode: 'de',
                baseUrl: 'https://www.youtube.com/api/timedtext?v=aaaaaaaaaaa&kind=creator',
              },
            ],
          },
        },
      });
    seen = u.toString();
    return new Response('<transcript><text start="20.54" dur="1.5">Test</text></transcript>');
  });
  const result = await captions('aaaaaaaaaaa', 'en', new AbortController().signal);
  assert.match(seen, /kind=creator/);
  assert.equal(result[0]?.start, 20);
});
test('insufficient information does not trigger a request', async () => {
  assert.equal(
    await summarize([], 'en', async () => {
      throw Error();
    }),
    null,
  );
  assert.equal(await summarize(SAMPLE, 'en', async () => '{"sentence":"","points":[]}'), null);
});
test('only caption indices are accepted as timestamp evidence', async () => {
  const result = await summarize(SAMPLE, 'es', async (s) => {
    assert.ok(s.includes('language es'));
    return JSON.stringify({
      sentence: 'Una prueba.',
      points: [
        { index: 3, text: 'Final.' },
        { index: 1, text: 'El camino.' },
      ],
    });
  });
  assert.deepEqual(
    result?.points.map((p) => p.time),
    [45, 170],
  );
  for (const index of [4, -1, 0.2, '1']) {
    await assert.rejects(
      () =>
        summarize(SAMPLE, 'en', async () =>
          JSON.stringify({ sentence: 'Test.', points: [{ index, text: 'oops' }] }),
        ),
      /invalid/,
    );
  }
});
test('long transcripts preserve the ending and source indices', async () => {
  let calls = 0;
  const many = Array.from({ length: 500 }, (_, i) => ({ start: i * 5, text: 'word '.repeat(24) }));
  const r = await summarize(many, 'en', async (s) => {
    const rows = JSON.parse(s.split('DATA:\n')[1]!);
    calls++;
    return JSON.stringify({ sentence: 'Done.', points: [{ index: rows.at(-1).index, text: 'Ending.' }] });
  });
  assert.ok(calls > 2);
  assert.equal(r?.points[0]?.time, 2495);
});
test('cache is scoped to provider, language and local model', () => {
  const k = (language: string, s = defaults) => keyFor('aaaaaaaaaaa', language, s);
  assert.notEqual(k('en'), k('ja'));
  assert.notEqual(k('en'), k('en', { ...defaults, provider: 'claude' }));
  assert.notEqual(
    k('en', { ...defaults, provider: 'ollama', model: 'a' }),
    k('en', { ...defaults, provider: 'ollama', model: 'b' }),
  );
});
