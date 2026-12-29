import { validID, type Card, type SelectionMode } from './shared';
import { cardMetadata, skipReason } from './selection';
export const isHome = (l: Pick<Location, 'hostname' | 'pathname'>) =>
  l.hostname === 'www.youtube.com' && l.pathname === '/';
export type VideoCards = Map<HTMLElement, { id: string; short: boolean }>;
export function findVideos(root: ParentNode, shorts: boolean, cards: VideoCards = new Map()) {
  cards.clear();
  const selector =
    'ytd-rich-item-renderer, ytd-rich-grid-media, ytd-grid-video-renderer, ytm-shorts-lockup-view-model-v2, yt-lockup-view-model, .yt-lockup-view-model, ytd-reel-item-renderer';
  for (const el of root.querySelectorAll<HTMLElement>(selector)) {
    if (
      el.parentElement?.closest(selector) ||
      el.closest('[hidden], [aria-hidden="true"],ytd-ad-slot-renderer,ytd-display-ad-renderer') ||
      el.querySelector(
        'ytd-ad-slot-renderer,ytd-promoted-sparkles-web-renderer,ytd-in-feed-ad-layout-renderer, ytd-promoted-video-renderer',
      )
    )
      continue;
    const link = el.querySelector<HTMLAnchorElement>(
      'a[href^="/watch?"],a[href^="/shorts/"],a[href^="https://www.youtube.com/watch?"]',
    );
    if (!link) continue;
    const u = new URL(link.getAttribute('href')!, 'https://www.youtube.com');
    const short = u.pathname.startsWith('/shorts/');
    if ((short && !shorts) || u.searchParams.has('list') || u.origin !== 'https://www.youtube.com')
      continue;
    const id = short ? u.pathname.split('/')[2] : u.searchParams.get('v');
    if (validID(id)) cards.set(el, { id, short });
  }
  return cards;
}
export function ranked(
  cards: Map<HTMLElement, { id: string; short: boolean }>,
  height: number,
  width: number,
  mode: SelectionMode = 'all',
) {
  const unique = new Map<string, Card & { manual: boolean }>();
  for (const [el, card] of cards) {
    const r = el.getBoundingClientRect();
    if (
      r.width < 32 ||
      r.height < 24 ||
      r.right <= 0 ||
      r.left >= width ||
      r.bottom <= 0 ||
      (mode === 'all' ? r.top > height + 2 * Math.min(600, Math.max(r.height, 240)) : r.top >= height)
    )
      continue;
    const rank =
      (r.top >= height ? 1e6 : 0) +
      (Math.max(r.top, 0) * 10000) / Math.max(1, height) +
      Math.max(0, r.left) / width;
    if (unique.has(card.id) && unique.get(card.id)!.rank <= rank) continue;
    let manual = mode === 'manual';
    if (mode === 'smart') {
      const { title, channel } = cardMetadata(el);
      // YouTube sometimes attaches the thumbnail before the heading.
      manual = !title || /^\d+(?::\d{2}){1,2}$/.test(title) || !!skipReason(title, channel);
    }
    unique.set(card.id, { ...card, rank, manual });
  }
  // Send priority changes, not a new batch for every pixel of scrolling.
  return [...unique.values()]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 48)
    .map((c, i) => ({ ...c, rank: (c.rank >= 1e6 ? 1e6 : 0) + i }));
}
