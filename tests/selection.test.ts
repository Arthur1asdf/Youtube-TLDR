import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { skipReason, cardMetadata } from '../src/selection';
import { findVideos } from '../src/feed';

test('entertainment is opt-in, while commentary stays automatic', () => {
  for (const title of [
    'Project Sol - Launch Trailer',
    'Game | Official Teaser Trailer #2',
    'Upcoming Release – Trailer 2',
    'A Quiet Song (Official Music Video)',
    'One Song [Official Audio]',
    'Afternoon (Lyrics)',
    'Artist - Song (Official Video)',
    'SALT WATER 波 2001 (atmospheric jungle dnb mix)',
    'The Great Escape (5/8) Movie CLIP - Train Station',
    'Office – Deleted Scene',
    'The Car Chase Scene | Movie Title',
  ]) {
    assert.ok(skipReason(title), title);
  }
  assert.equal(skipReason('Track 6', 'Band - Topic'), 'Music');
  assert.equal(skipReason('Band – Track', 'BandVEVO'), 'Music');
  assert.equal(skipReason('The Great Escape', 'Movieclips'), 'Movie clip');
  for (const title of [
    'Official Trailer Breakdown',
    'Trailer Reaction | New launch',
    'Why This Fight Scene Works',
    'How to edit a music video',
    'Best new music videos ranked',
    'Movie Clip Explained',
    'Travel trailer review',
    'I built a cargo trailer',
    'Audio engineering for beginners',
    '8 fragrances worth your money',
    'The uncomfortable question you should ask on every first date',
    'What is a scene graph?',
    'Music Theory 101',
    'Long interview clip',
    '',
  ]) {
    assert.equal(skipReason(title), undefined, title);
  }
});
test('read the current Home title and channel without treating unrelated text as a title', () => {
  const dom = new JSDOM(
    '<section><a href="/watch?v=aaaaaaaaaaa"></a><h3><a title="Launch Trailer">Launch…</a></h3><a href="/@name">Studio</a><p>music video</p></section>',
  );
  const card = dom.window.document.querySelector('section')!;
  assert.deepEqual(cardMetadata(card), { title: 'Launch Trailer', channel: 'Studio' });
  card.innerHTML =
    '<a id="video-title" href="/watch?v=bbbbbbbbbbb">Movie Clip Analysis</a><div id="channel-name">Film Review</div>';
  assert.deepEqual(cardMetadata(card), { title: 'Movie Clip Analysis', channel: 'Film Review' });
  card.innerHTML =
    '<a href="/watch?v=ccccccccccc" aria-label="Film | Official Trailer">2:03</a><a href="/@name"></a><a href="/@name">Studio</a>';
  assert.deepEqual(cardMetadata(card), { title: 'Film | Official Trailer', channel: 'Studio' });
  dom.window.close();
});

test('refreshing the card cache replaces removed videos without retaining stale cards', () => {
  const dom = new JSDOM(
    '<section><ytd-rich-item-renderer><a href="/watch?v=aaaaaaaaaaa">A</a></ytd-rich-item-renderer><ytd-rich-item-renderer><a href="/watch?v=bbbbbbbbbbb">B</a></ytd-rich-item-renderer></section>',
  );
  const root = dom.window.document.querySelector('section')!;
  const cache = new Map<HTMLElement, { id: string; short: boolean }>();
  findVideos(root, false, cache);
  assert.deepEqual(
    [...cache.values()].map((card) => card.id),
    ['aaaaaaaaaaa', 'bbbbbbbbbbb'],
  );
  root.firstElementChild!.remove();
  const added = dom.window.document.createElement('ytd-rich-item-renderer');
  added.innerHTML = '<a href="/watch?v=ccccccccccc">C</a>';
  root.append(added);
  findVideos(root, false, cache);
  assert.deepEqual(
    [...cache.values()].map((card) => card.id),
    ['bbbbbbbbbbb', 'ccccccccccc'],
  );
  dom.window.close();
});
