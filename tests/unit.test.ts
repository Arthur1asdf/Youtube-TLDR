import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { findVideos, isHome, ranked } from '../src/feed';
import { defaults, SAMPLE, keyFor, timecode, validID, validLang } from '../src/shared';
import { parseTrack, captions, videoContext } from '../native/captions';
import { captionBudget, summarize } from '../native/summarize';
import { codexModel } from '../native/provider';
import { spawnSync } from 'node:child_process';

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
test('compact caption rows keep 1,000 cues in one cloud call with exact text and indices', async () => {
  const cues = Array.from({ length: 1000 }, (_, i) => ({
    start: i * 2,
    text: 'Take ' + i + ' — "bring the bike inside when it rains."',
  }));
  assert.ok(JSON.stringify(cues.map(({ text }, index) => ({ index, text }))).length > 64000);
  let calls = 0;
  const result = await summarize(cues, 'en', async (prompt) => {
    calls++;
    const data = prompt.split('DATA:\n')[1]!;
    assert.ok(data.length <= 64000);
    assert.deepEqual(
      JSON.parse(data),
      cues.map(({ text }, index) => [index, text]),
    );
    return JSON.stringify({
      sentence: 'Keep the bike dry.',
      points: [{ index: 999, text: 'Move inside.' }],
    });
  });
  assert.equal(calls, 1);
  assert.equal(result?.points[0]?.time, 1998);
});
test('long transcripts preserve the ending and source indices', async () => {
  let calls = 0;
  const many = Array.from({ length: 500 }, (_, i) => ({ start: i * 5, text: 'word '.repeat(24) }));
  const r = await summarize(many, 'en', async (s) => {
    const rows = JSON.parse(s.split('DATA:\n')[1]!);
    calls++;
    return JSON.stringify({ sentence: 'Done.', points: [{ index: rows.at(-1)[0], text: 'Ending.' }] });
  });
  assert.ok(calls > 2);
  assert.equal(r?.points[0]?.time, 2495);
});
test('Codex keeps long interviews together and bounds multibyte caption requests', async () => {
  async function run(text: string, budget: number) {
    const cues = Array.from({ length: 900 }, (_, i) => ({ start: i * 3, text }));
    let calls = 0;
    const result = await summarize(
      cues,
      'en',
      async (prompt) => {
        const data = prompt.split('DATA:\n')[1]!;
        assert.ok(Buffer.byteLength(data) <= budget);
        const rows = JSON.parse(data);
        calls++;
        return JSON.stringify({
          sentence: 'Done.',
          points: [{ index: rows.at(-1)[0], text: 'Ending.' }],
        });
      },
      {},
      budget,
    );
    assert.equal(result?.points[0]?.time, 2697);
    return calls;
  }
  const text = 'The canal took less time even with the extra turn by the station. The road was busy.';
  assert.equal(await run(text, captionBudget('claude')), 3);
  assert.equal(await run(text, captionBudget('codex')), 1);
  assert.equal(await run('字幕'.repeat(30), captionBudget('codex')), 3);
  assert.equal(captionBudget('ollama'), 16000);
});
test('adaptive Codex only selects Luna for short, low-volume captions', () => {
  assert.equal(codexModel(SAMPLE, 'adaptive'), 'gpt-6-luna');
  assert.equal(codexModel(SAMPLE, 'adaptive', { title: 'These 8 are worth it' }), '');
  const labels = ['Intro', 'Tip 1', 'Tip 2', 'Tip 3', 'Final thoughts'];
  assert.equal(codexModel(SAMPLE, 'adaptive', { labels }), 'gpt-6-luna');
  assert.equal(codexModel(SAMPLE, 'adaptive', { labels: [...labels, 'Bonus'] }), '');
  for (const mode of [undefined, 'default', '--model', 'other']) {
    assert.equal(codexModel(SAMPLE, mode), '');
  }
  assert.equal(codexModel([], 'adaptive'), '');
  assert.equal(codexModel([...SAMPLE, { start: 301, text: 'Outro' }], 'adaptive'), '');
  assert.equal(codexModel([{ start: 300, text: 'x'.repeat(8000) }], 'adaptive'), 'gpt-6-luna');
  assert.equal(codexModel([...SAMPLE, { start: 290, text: 'x'.repeat(8000) }], 'adaptive'), '');
});
test('cache is scoped to provider, language, Codex mode and local model', () => {
  const k = (language: string, s = defaults) => keyFor('aaaaaaaaaaa', language, s);
  assert.notEqual(k('en'), k('ja'));
  assert.notEqual(k('en'), k('en', { ...defaults, provider: 'claude' }));
  assert.notEqual(k('en'), k('en', { ...defaults, codexMode: 'adaptive' }));
  assert.equal(
    k('en', { ...defaults, provider: 'claude' }),
    k('en', { ...defaults, provider: 'claude', codexMode: 'adaptive' }),
  );
  assert.notEqual(
    k('en', { ...defaults, provider: 'ollama', model: 'a' }),
    k('en', { ...defaults, provider: 'ollama', model: 'b' }),
  );
});
test('an eight-pick title uses all eight named reasons and their original offsets', async () => {
  const picks = Array.from({ length: 8 }, (_, i) => ({
    name: 'Model ' + (i + 1),
    index: i,
    text: 'Reason ' + (i + 1),
  }));
  const context = videoContext(
    'I own 100+ gadgets. These 8 are worth it',
    [
      'Visit this unrelated site',
      ...picks.map((p, i) => i + 1 + '. ' + p.name + ' - https://example.com/ad'),
    ].join('\n'),
  );
  assert.deepEqual(
    context.labels,
    picks.map((p) => p.name),
  );
  let calls = 0;
  const result = await summarize(
    picks.map((p) => ({ start: p.index * 10 + 5, text: p.name + ' ' + p.text })),
    'en',
    async (prompt) => {
      assert.match(prompt, /suggests 8 items/);
      assert.doesNotMatch(prompt, /example\.com|unrelated/);
      calls++;
      return JSON.stringify({ sentence: '', points: calls === 1 ? picks.slice(0, 5) : picks });
    },
    context,
  );
  assert.equal(calls, 2);
  assert.equal(result?.sentence, picks.map((p) => p.name).join(' · '));
  assert.deepEqual(
    result?.points,
    picks.map(({ index, name, text }) => ({ time: index * 10 + 5, name, text })),
  );
});
test('several supported picks can share a cue and a partial list stays partial', async () => {
  const result = await summarize(
    SAMPLE,
    'en',
    async () =>
      JSON.stringify({
        sentence: 'A generic lead-in.',
        points: [
          { index: 1, name: 'Canal', text: 'Five minutes faster.' },
          { index: 1, name: 'Bike', text: '19 minutes each way.' },
        ],
      }),
    { title: 'My 3 commute picks' },
  );
  assert.equal(result?.sentence, 'Canal · Bike');
  assert.deepEqual(
    result?.points.map((p) => p.time),
    [45, 45],
  );
});
test('a wordy teaser gets one direct rewrite, preserving source links', async () => {
  let calls = 0;
  const result = await summarize(SAMPLE, 'en', async () =>
    JSON.stringify({
      sentence:
        ++calls === 1
          ? 'The speaker claims cycling is faster because the canal route avoids traffic.'
          : 'Cycling saved five minutes each way.',
      points: [{ index: 1, name: '', text: 'The canal trail cut the trip to 19 minutes.' }],
    }),
  );
  assert.equal(calls, 2);
  assert.equal(result?.sentence, 'Cycling saved five minutes each way.');
  assert.equal(result?.points[0]?.time, 45);
});
test('a talk can have named takeaways, a short answer, an explanation and a distinct conclusion', async () => {
  const answer = {
    form: 'insight',
    sentence: 'Cycling beat driving by five minutes.',
    explanation: 'The canal trail was quicker.\nThe free rack also eliminated parking fees.',
    points: [
      { index: 2, name: 'Parking', text: 'The garage cost $80 a month.' },
      { index: 1, name: 'Time', text: '19 minutes by bike, 24 by car.' },
    ],
    bottomLine: 'Bottom line: Keep cycling and take the bus in heavy rain.',
  };
  const result = await summarize(SAMPLE, 'en', async () => JSON.stringify(answer));
  assert.equal(result?.sentence, answer.sentence);
  assert.equal(result?.explanation, answer.explanation.replace('\n', ' '));
  assert.equal(result?.bottomLine, 'Keep cycling and take the bus in heavy rain.');
  assert.deepEqual(
    result?.points.map((p) => [p.name, p.time]),
    [
      ['Time', 45],
      ['Parking', 86],
    ],
  );
});
test('clips and lists skip conclusions, and repeated paragraphs are omitted', async () => {
  const sentence = 'Cycling is faster.';
  const generate = (form: string, explanation: string, bottomLine: string) =>
    summarize(SAMPLE, 'en', async () =>
      JSON.stringify({
        form,
        sentence,
        explanation,
        bottomLine,
        points: [{ index: 1, name: 'Canal trail', text: 'Five minutes saved.' }],
      }),
    );
  const clip = await generate('recap', 'The quicker route runs along the canal.', 'Always cycle.');
  assert.ok(clip?.explanation);
  assert.equal(clip?.bottomLine, undefined);
  const list = await generate('list', 'The route avoids the garage.', 'Take the bus.');
  assert.equal(list?.sentence, 'Canal trail');
  assert.equal(list?.bottomLine, undefined);
  const duplicate = await generate('insight', 'Cycling is faster!', 'Five minutes saved');
  assert.equal(duplicate?.explanation, undefined);
  assert.equal(duplicate?.bottomLine, undefined);
});
test('invalid or unsupported expanded text cannot masquerade as a summary', async () => {
  for (const fields of [
    { explanation: 12 },
    { bottomLine: 'x'.repeat(351) },
    { explanation: 'No evidence', sentence: '', points: [] },
  ]) {
    await assert.rejects(
      summarize(SAMPLE, 'en', async () =>
        JSON.stringify({
          form: 'insight',
          sentence: 'Cycling is faster.',
          points: [{ index: 1, text: '19 minutes.' }],
          ...fields,
        }),
      ),
      /invalid/,
    );
  }
});
test('helper rejects arbitrary operations and malformed native framing', () => {
  for (const input of [Buffer.from([1, 32, 0, 0]), Buffer.from([2, 0, 0, 0, 123, 125])]) {
    const r = spawnSync(process.execPath, ['build/host.cjs'], { input });
    assert.equal(r.status, 0);
    assert.equal(r.stdout.readUInt32LE(), r.stdout.length - 4);
    assert.deepEqual(JSON.parse(r.stdout.subarray(4).toString()), { error: 'config' });
  }
});
