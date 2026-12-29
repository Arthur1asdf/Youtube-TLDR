import { browser } from 'wxt/browser';
import {
  defaults,
  HOST,
  validID,
  validLang,
  keyFor,
  cacheVersion,
  errors,
  type Settings,
  type Provider,
  type Card,
  type State,
  type Result,
} from '../src/shared';
import { isHome } from '../src/feed';
import { record, type Tokens, type Usage, type Limit } from '../src/usage';
type Port = ReturnType<typeof browser.runtime.connect>;
type Client = { lang: string; cards: Card[]; sent: Map<string, State> };
type RecordItem = { at: number; state: State };
type Job = { key: string; id: string; language: string; rank: number };
const ttl = 7 * 86400000;
function callHost(
  msg: object,
  signal: AbortSignal,
  track?: (tokens: Tokens | null) => void,
  onPrepared?: (start: () => void) => void,
): Promise<{ error?: string; result?: Result | null; models?: string[]; limits?: Limit[] }> {
  return new Promise((resolve) => {
    let port: ReturnType<typeof browser.runtime.connectNative>;
    const fail = () => finish({ error: 'host' });
    let done = false;
    function finish(out: any) {
      if (done) return;
      done = true;
      signal.removeEventListener('abort', fail);
      port?.disconnect();
      resolve(out);
    }
    try {
      port = browser.runtime.connectNative(HOST);
      signal.addEventListener('abort', fail, { once: true });
      port.onDisconnect.addListener(() => {
        const error = browser.runtime.lastError?.message || '';
        finish({ error: /exited|broken pipe|communicating/i.test(error) ? 'offline' : 'host' });
      });
      let measured = false;
      port.onMessage.addListener((packet) => {
        if (done) return;
        if (onPrepared && packet?.prepared === true) {
          onPrepared(() => {
            if (done) return;
            try {
              port.postMessage({ action: 'start' });
            } catch {
              fail();
            }
          });
          return;
        }
        if (track && packet && Object.hasOwn(packet, 'tokens')) {
          measured = true;
          track(packet.tokens);
          return;
        }
        // Builds with an older helper can still generate summaries, without token counts.
        if (track && !measured && packet?.result) track(null);
        finish(packet);
      });
      port.postMessage(track ? { ...msg, progress: true } : msg);
    } catch {
      fail();
    }
  });
}

export default defineBackground(() => {
  const clients = new Map<Port, Client>();
  const cache = new Map<string, RecordItem>();
  let settings = { ...defaults },
    reason = '';
  const active = new Map<string, AbortController>();
  const prepared = new Map<string, () => void>();
  const generating = new Set<string>();
  const loading: State = { kind: 'loading' };
  const queued: State = { kind: 'queued' };
  let resume: ReturnType<typeof setTimeout> | undefined;
  let offlineFailures = 0;
  let usage: Usage = {};
  let pending = Promise.resolve();
  function track(provider: Provider, event: Tokens | null | 'summary') {
    record(usage, provider, event);
    // One writer for all tabs and concurrent calls. Storage snapshots are taken at write time.
    pending = pending.then(() => browser.storage.local.set({ usage })).catch(() => {});
  }
  const ready = browser.storage.local.get(['settings', 'summaries', 'usage']).then((data) => {
    usage = (data.usage as Usage) || {};
    settings = { ...defaults, ...(data.settings as Settings) };
    for (const [k, v] of Object.entries((data.summaries || {}) as Record<string, RecordItem>)) {
      if (k.startsWith(cacheVersion + '/') && v.state.kind === 'ready' && v.at > Date.now() - ttl)
        cache.set(k, v);
    }
  });
  // This explicit, per-user build flag is absent from both distributable builds.
  if (import.meta.env.CHROME && import.meta.env.WXT_TLDR_PERSONAL === 'codex') {
    browser.runtime.onInstalled.addListener(async ({ reason }) => {
      if (reason !== 'install') return;
      await ready;
      if ((await browser.storage.local.get('settings')).settings) return;
      settings = { ...defaults, provider: 'codex', enabled: true, consent: true };
      await browser.storage.local.set({ settings });
      refresh();
      await browser.tabs.create({ url: 'https://www.youtube.com/' });
    });
  }
  const emit = (port: Port, msg: unknown) => {
    try {
      port.postMessage(msg);
    } catch {
      clients.delete(port);
    }
  };
  function send(port: Port, key: string, id: string, state: State) {
    const c = clients.get(port);
    if (!c || c.sent.get(key) === state) return;
    c.sent.set(key, state);
    emit(port, { id, state });
  }
  function status(reset = false) {
    for (const [port, c] of clients) {
      if (reset) c.sent.clear();
      emit(port, { status: reason ? errors[reason] : '', settings });
    }
  }
  function jobs() {
    const all = new Map<string, Job>();
    if (!settings.enabled || !settings.consent) return all;
    for (const [port, c] of clients) {
      const language = settings.language === 'auto' ? c.lang : settings.language;
      const keys = new Set<string>();
      for (const { id, rank, short } of c.cards) {
        if (short && !settings.shorts) continue;
        const key = keyFor(id, language, settings);
        keys.add(key);
        const item = cache.get(key);
        if (!item && c.sent.get(key)?.kind === 'ready') continue;
        if (
          item &&
          Date.now() - item.at <
            (item.state.kind === 'ready' ? ttl : item.state.kind === 'missing' ? 15 * 60e3 : 2 * 60e3)
        ) {
          send(port, key, id, item.state);
          continue;
        }
        if (!reason) send(port, key, id, active.has(key) ? loading : queued);
        if (!all.has(key)) all.set(key, { id, key, language, rank });
        const job = all.get(key)!;
        job.rank = Math.min(rank, job.rank);
      }
      for (const key of c.sent.keys()) if (!keys.has(key)) c.sent.delete(key);
    }
    return all;
  }
  function cancelActive() {
    for (const controller of active.values()) controller.abort();
    active.clear();
    generating.clear();
    prepared.clear();
  }
  function pump() {
    if (!clients.size) {
      cancelActive();
      return;
    }
    // Finish inference already underway. Drop unused captions before spending tokens.
    const waiting = jobs();
    for (const key of prepared.keys()) {
      if (reason || !waiting.has(key)) {
        prepared.delete(key);
        active.get(key)?.abort();
      }
    }
    if (reason) return;
    const capacity = settings.provider === 'ollama' ? 1 : 2;
    const ordered = [...waiting.values()].sort((a, b) => a.rank - b.rank);
    // A click can displace a speculative fetch, never a paid model call.
    if (active.size >= capacity && ordered.some((job) => job.rank < 0 && !active.has(job.key))) {
      const spare = ordered.findLast((job) => job.rank >= 0 && prepared.has(job.key));
      if (spare) {
        prepared.delete(spare.key);
        active.get(spare.key)?.abort();
      }
    }
    for (const { key } of ordered) {
      if (generating.size >= capacity) break;
      const start = prepared.get(key);
      if (!start) continue;
      prepared.delete(key);
      generating.add(key);
      start();
    }
    for (const job of ordered) {
      if (active.has(job.key)) continue;
      // Only helpers with the two-stage protocol can unlock the extra caption fetch.
      // A legacy helper never sends "prepared" and stays within the original cap.
      const extra = generating.size === capacity && job.rank < 1e6 ? 1 : 0;
      if (active.size >= capacity + extra) break;
      const controller = new AbortController();
      active.set(job.key, controller);
      for (const [port, c] of clients) {
        if (c.sent.get(job.key) === queued) send(port, job.key, job.id, loading);
      }
      void run(job, controller);
    }
  }
  function pause(error: string, delay?: number) {
    if (reason) return;
    reason = error;
    status();
    if (delay)
      resume = setTimeout(() => {
        reason = '';
        status();
        pump();
      }, delay);
  }
  function remember(key: string, state: State) {
    cache.delete(key);
    cache.set(key, { state, at: Date.now() });
    while (cache.size > 350) cache.delete(cache.keys().next().value!);
    if (state.kind === 'ready') {
      const summaries = Object.fromEntries([...cache].filter(([, r]) => r.state.kind === 'ready'));
      void browser.storage.local.set({ summaries }).catch(() => {});
    }
  }
  async function run(job: Job, controller: AbortController) {
    const { provider } = settings;
    const deadline = AbortSignal.timeout(provider === 'ollama' ? 240000 : 180000);
    try {
      const response = await callHost(
        {
          action: 'summarize',
          prepare: true,
          id: job.id,
          language: job.language,
          provider,
          codexMode: settings.codexMode,
          model: settings.model,
        },
        AbortSignal.any([controller.signal, deadline]),
        (tokens) => track(provider, tokens),
        (start) => {
          if (controller.signal.aborted || generating.has(job.key)) return;
          prepared.set(job.key, start);
          pump();
        },
      );
      if (controller.signal.aborted) return;
      const error = deadline.aborted ? 'timeout' : response?.error;
      if (error === 'throttle') return pause(error, 5 * 60e3);
      if (
        error &&
        ['host', 'auth', 'limited', 'version', 'model', 'codexModel', 'config'].includes(error)
      )
        return pause(error);
      offlineFailures = error === 'offline' ? offlineFailures + 1 : 0;
      if (error || response?.result === undefined) {
        remember(job.key, { kind: 'error', message: errors[error || 'invalid'] || errors.invalid! });
        if (offlineFailures >= 3) pause('offline', 60e3);
        return;
      }
      if (response.result) track(provider, 'summary');
      remember(
        job.key,
        response.result ? { kind: 'ready', result: response.result } : { kind: 'missing' },
      );
    } finally {
      if (active.get(job.key) === controller) {
        prepared.delete(job.key);
        generating.delete(job.key);
        active.delete(job.key);
        pump();
      }
    }
  }
  function refresh() {
    cancelActive();
    clearTimeout(resume);
    reason = '';
    offlineFailures = 0;
    for (const [k, v] of cache) if (v.state.kind !== 'ready') cache.delete(k);
    status(true);
    pump();
  }
  browser.runtime.onConnect.addListener((port) => {
    if (
      port.name !== 'home' ||
      !port.sender?.url ||
      new URL(port.sender.url).origin !== 'https://www.youtube.com'
    )
      return;
    const client: Client = { lang: 'en', cards: [], sent: new Map() };
    clients.set(port, client);
    port.onDisconnect.addListener(() => {
      clients.delete(port);
      void pump();
    });
    void ready.then(() => {
      if (clients.has(port)) emit(port, { settings, status: errors[reason] || '' });
    });
    port.onMessage.addListener(async (m) => {
      await ready;
      if (!clients.has(port)) return;
      if (validID(m?.retry) && client.cards.some((c) => c.id === m.retry)) {
        const key = keyFor(
          m.retry,
          settings.language === 'auto' ? client.lang : settings.language,
          settings,
        );
        if (cache.get(key)?.state.kind === 'error') cache.delete(key);
        pump();
        return;
      }
      if (!Array.isArray(m?.cards) || !isHome(new URL(m.href))) return;
      client.lang = validLang(m.lang) ? m.lang : 'en';
      client.cards = m.cards.slice(0, 48).filter((c: Card) => validID(c.id) && Number.isFinite(c.rank));
      void pump();
    });
  });
  browser.runtime.onMessage.addListener(async (m, sender) => {
    if (
      sender.id !== browser.runtime.id ||
      !sender.url?.startsWith(browser.runtime.getURL('/popup.html'))
    )
      return;
    await ready;
    switch (m.action) {
      case 'get':
        return { settings, reason: errors[reason], count: cache.size };
      case 'usage':
        return usage;
      case 'limits':
        return callHost({ action: 'limits', provider: 'codex' }, AbortSignal.timeout(10000));
      case 'info':
        return callHost({ action: 'info' }, AbortSignal.timeout(8000));
      case 'clear':
        await browser.storage.local.remove('summaries');
        cache.clear();
        return { ok: true };
      case 'retry':
        refresh();
        return { ok: true };
      case 'test':
        if (!['codex', 'claude', 'ollama'].includes(m.provider)) return { error: 'config' };
        return callHost(
          {
            action: 'test',
            provider: m.provider,
            language: 'en',
            model: m.model,
            codexMode: m.codexMode,
          },
          AbortSignal.timeout(205000),
          (tokens) => track(m.provider, tokens),
        );
      case 'save': {
        const value: Settings = m.settings;
        if (
          !value ||
          !['smart', 'manual', 'all'].includes(value.selection) ||
          !['claude', 'ollama', 'codex'].includes(value.provider) ||
          !['adaptive', 'default'].includes(value.codexMode) ||
          (value.language !== 'auto' && !validLang(value.language)) ||
          typeof value.model !== 'string'
        )
          return { error: 'config' };
        // Wait for Home to re-evaluate its cards before starting work in the new mode.
        if (value.selection !== settings.selection)
          for (const client of clients.values()) client.cards = [];
        settings = { ...value };
        await browser.storage.local.set({ settings });
        refresh();
        return { ok: true };
      }
    }
  });
});
