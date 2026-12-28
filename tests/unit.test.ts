import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { findVideos, isHome, ranked } from '../src/feed';
import { defaults, keyFor, validID, validLang } from '../src/shared';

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
test('cache is scoped to provider, language and local model', () => {
  const k = (language: string, s = defaults) => keyFor('aaaaaaaaaaa', language, s);
  assert.notEqual(k('en'), k('ja'));
  assert.notEqual(k('en'), k('en', { ...defaults, provider: 'claude' }));
  assert.notEqual(
    k('en', { ...defaults, provider: 'ollama', model: 'a' }),
    k('en', { ...defaults, provider: 'ollama', model: 'b' }),
  );
});
