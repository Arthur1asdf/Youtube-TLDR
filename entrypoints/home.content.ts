import { browser } from 'wxt/browser';
import { findVideos, isHome, ranked, type VideoCards } from '../src/feed';
import { cardNode } from '../src/card';
import { defaults, type Settings, type State } from '../src/shared';
export default defineContentScript({
  matches: ['https://www.youtube.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    let settings: Settings = defaults,
      port: ReturnType<typeof browser.runtime.connect> | undefined;
    const rows = new Map<HTMLElement, { id: string; node: HTMLElement; state: State }>();
    const states = new Map<string, State>();
    const expanded = new Set<string>();
    const requested = new Set<string>();
    const cards: VideoCards = new Map();
    let cardsRoot: ParentNode | null = null;
    let cardsDirty = true;
    const manual: State = { kind: 'manual' };
    const queued: State = { kind: 'queued' };
    const pending = (state: State) => state.kind === 'loading' || state.kind === 'queued';
    let pageLang = '';
    let last = '',
      status = '',
      timer = 0,
      scrollTimer = 0,
      warning: HTMLDivElement | undefined;
    function clear() {
      rows.forEach(({ node }) => node.remove());
      rows.clear();
      states.clear();
      expanded.clear();
      requested.clear();
      cards.clear();
      cardsRoot = null;
      cardsDirty = true;
      last = '';
      warning?.remove();
      warning = undefined;
    }
    function disconnect() {
      const prev = port;
      port = undefined;
      prev?.disconnect();
      last = '';
    }
    function stop() {
      clearTimeout(scrollTimer);
      scrollTimer = 0;
      disconnect();
      clear();
    }
    function schedule() {
      if (!timer && ctx.isValid)
        timer = window.setTimeout(() => {
          timer = 0;
          scan();
        }, 110);
    }
    function connect() {
      const p = (port = browser.runtime.connect({ name: 'home' }));
      p.onDisconnect.addListener(() => {
        if (port === p) {
          port = undefined;
          last = '';
          if (ctx.isValid) setTimeout(schedule, 1200);
        }
      });
      p.onMessage.addListener((m) => {
        if (port !== p) return;
        if (m.settings) {
          if (JSON.stringify(settings) !== JSON.stringify(m.settings)) clear();
          if (status !== m.status) {
            warning?.remove();
            warning = undefined;
          }
          settings = m.settings;
          status = m.status || '';
        } else if (m.state) {
          // A cached summary arrives as a fresh object when a card re-enters the viewport.
          // Keep the original node, scroll position and focus when the data is unchanged.
          const prev = states.get(m.id);
          if (prev?.kind === m.state.kind && JSON.stringify(prev) === JSON.stringify(m.state)) return;
          states.set(m.id, m.state);
        }
        schedule();
      });
    }
    function scan() {
      if (!ctx.isValid || !isHome(location)) {
        stop();
        return;
      }
      if (document.hidden) {
        disconnect();
        return;
      }
      if (!port) connect();
      if (!settings.enabled || !settings.consent) return;
      const lang = document.documentElement.lang || navigator.language;
      if (pageLang !== lang && settings.language === 'auto') clear();
      pageLang = lang;
      const root =
        document.querySelector('ytd-browse[page-subtype="home"]:not([hidden])') ??
        document.querySelector('ytd-rich-grid-renderer:not([hidden])');
      if (root !== cardsRoot) {
        cardsRoot = root;
        cardsDirty = true;
      }
      if (root && cardsDirty) {
        findVideos(root, settings.shorts, cards);
        cardsDirty = false;
      } else if (!root) {
        cards.clear();
      }
      const list = ranked(cards, innerHeight, innerWidth, settings.selection);
      const visible = new Set(list.map((c) => c.id));
      const skipped = new Set<string>();
      const work = [];
      for (const { id, short, rank, manual } of list) {
        if (requested.has(id)) work.push({ id, short, rank: -1 });
        else if (manual) skipped.add(id);
        else if (!scrollTimer || states.get(id)?.kind === 'loading') work.push({ id, short, rank });
      }
      // The worker only receives selected IDs. Titles and channels stay on the page.
      const message = JSON.stringify({ cards: work, lang, href: location.href });
      if (message !== last) {
        port?.postMessage(JSON.parse(message));
        last = message;
      }
      if (status && !warning) {
        warning = document.createElement('div');
        warning.setAttribute('role', 'status');
        warning.style.cssText =
          'position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:2030;color:white;background:#22202e;font:14px/1.45 Roboto,Arial,sans-serif;padding:14px 18px;border-radius:14px;box-shadow:0 4px 22px #0003;max-width:420px;cursor:pointer';
        warning.textContent = 'TLDR · ' + status + ' Open the extension to retry.  ×';
        warning.onclick = () => warning?.remove();
        document.body.append(warning);
      }
      for (const [el, row] of rows)
        if (
          !row.node.isConnected ||
          cards.get(el)?.id !== row.id ||
          (!visible.has(row.id) && pending(row.state))
        ) {
          row.node.remove();
          rows.delete(el);
        }
      for (const [el, { id, short }] of cards) {
        if (!visible.has(id) && !rows.has(el)) continue;
        const old = rows.get(el);
        // Keep rendered heights stable above the viewport as the viewer scrolls.
        const state =
          !visible.has(id) && old ? old.state : skipped.has(id) ? manual : states.get(id) || queued;
        if (status && pending(state)) {
          old?.node.remove();
          rows.delete(el);
          continue;
        }
        const dark = document.documentElement.hasAttribute('dark');
        if (old?.state === state && old.node.hasAttribute('data-night') === dark) continue;
        const node = cardNode(id, state, {
          onRequest: () => {
            requested.add(id);
            scan();
          },
          onRetry: () => port?.postMessage({ retry: id }),
          expanded: expanded.has(id),
          onToggle: (open) => {
            if (open) expanded.add(id);
            else expanded.delete(id);
          },
        });
        if (dark) {
          node.setAttribute('data-night', '');
          node.style.setProperty('--yt-spec-text-primary', '#efedf6');
          node.style.setProperty('--yt-spec-text-secondary', '#c7c4d5');
          node.style.setProperty('--tldr-background', '#25232f');
          node.style.setProperty('--tldr-accent', '#b9a7ff');
        }
        if (short) node.style.maxWidth = '240px';
        if (old) old.node.replaceWith(node);
        else {
          // Rich items lay out their children horizontally in the current Home UI.
          // Attach inside the vertical video container, below its existing metadata.
          const body = el.querySelector(
            ':scope > yt-lockup-view-model, :scope > #content > yt-lockup-view-model, :scope > ytd-rich-grid-media, :scope > #content > ytd-rich-grid-media',
          );
          (body ?? el).append(node);
        }
        rows.set(el, { id, node, state });
      }
      const retained = new Set([...rows.values()].map((row) => row.id));
      for (const id of states.keys()) if (!retained.has(id)) states.delete(id);
    }
    const observer = new MutationObserver((mutations) => {
      // Changes to the TLDR rows affect visibility, but not which videos exist.
      // Rediscover cards only for external DOM updates or a new Home root.
      cardsDirty ||= mutations.some((mutation) => {
        if (mutation.type !== 'childList') return true;
        return [...mutation.addedNodes, ...mutation.removedNodes].some(
          (node) => !(node instanceof Element && node.hasAttribute('data-tldr')),
        );
      });
      if (typeof document !== 'undefined' && (port || isHome(location))) schedule();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'hidden', 'aria-hidden', 'dark', 'lang', 'title', 'aria-label'],
    });
    ctx.addEventListener(window, 'scroll', () => {
      if (settings.selection === 'smart' && isHome(location) && settings.enabled) {
        clearTimeout(scrollTimer);
        scrollTimer = window.setTimeout(() => {
          scrollTimer = 0;
          scan();
        }, 180);
      }
      schedule();
    });
    for (const event of ['resize', 'pageshow', 'yt-navigate-finish', 'yt-page-data-updated'])
      ctx.addEventListener(window, event, schedule);
    ctx.addEventListener(document, 'visibilitychange', schedule);
    ctx.addEventListener(window, 'yt-navigate-start', stop);
    ctx.addEventListener(window, 'pagehide', (event) => {
      if (!event.persisted) observer.disconnect();
      clearTimeout(timer);
      timer = 0;
      stop();
    });
    ctx.onInvalidated(() => {
      clearTimeout(timer);
      observer.disconnect();
      stop();
    });
    scan();
  },
});
