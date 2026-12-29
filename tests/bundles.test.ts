import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { setTimeout as delay } from 'node:timers/promises';
import { defaults, noInfo } from '../src/shared';
class Channel {
  listeners: Function[] = [];
  addListener(f: Function) {
    this.listeners.push(f);
  }
  emit(...params: any[]) {
    return this.listeners.map((f) => f(...params));
  }
}
const port = () => ({
  name: 'home',
  onDisconnect: new Channel(),
  onMessage: new Channel(),
  postMessage(_m: any) {},
  disconnect() {
    this.onDisconnect.emit();
  },
});
for (const name of ['chrome-mv3', 'firefox-mv2']) {
  test(name + ' bundles handle the feed, cached results, SPA navigation, errors and pause', async (t) => {
    const build = (path: string) => readFileSync('.output/' + name + '/' + path, 'utf8');
    const manifest = JSON.parse(build('manifest.json'));
    assert.ok(manifest.permissions.includes('nativeMessaging'));
    const dom = new JSDOM(
      '<html lang="fr"><body><ytd-browse page-subtype="home"><ytd-rich-grid-renderer></ytd-rich-grid-renderer></ytd-browse></body></html>',
      { url: 'https://www.youtube.com/', pretendToBeVisual: true, runScripts: 'outside-only' },
    );
    const w = dom.window,
      document = w.document,
      grid = document.querySelector('ytd-rich-grid-renderer')!;
    t.after(() => {
      w.dispatchEvent(new w.PageTransitionEvent('pagehide'));
      dom.window.close();
    });
    function add(id: string, title = 'Video') {
      const el = document.createElement('ytd-rich-item-renderer');
      el.innerHTML =
        '<yt-lockup-view-model><div><a href="/watch?v=' + id + '">Video</a></div></yt-lockup-view-model>';
      el.querySelector('a')!.textContent = title;
      el.getBoundingClientRect = () =>
        ({ top: 60, left: 12, bottom: 300, right: 302, height: 240, width: 290 }) as DOMRect;
      grid.append(el);
      return el;
    }
    const first = add('aaaaaaaaaaa');
    add('aaaaaaaaaaa');
    add('bbbbbbbbbbb');
    const connection = new Channel(),
      listeners = new Channel();
    const requests: any[] = [];
    const held = new Map<string, () => void>();
    const failures = new Map<string, string>();
    let running = 0,
      peak = 0;
    const runtime = {
      id: 'test',
      onConnect: connection,
      onMessage: listeners,
      getURL: (s: string) => 'chrome-extension://test' + s,
      connect: () => {
        const a = port(),
          b = Object.assign(port(), { sender: { url: w.location.href } });
        a.postMessage = (m) => b.onMessage.emit(m);
        b.postMessage = (m) => a.onMessage.emit(structuredClone(m));
        a.disconnect = () => {
          b.onDisconnect.emit();
          a.onDisconnect.emit();
        };
        connection.emit(b);
        return a;
      },
      connectNative: () => {
        const native = port();
        native.postMessage = (m) => {
          requests.push(m);
          peak = Math.max(peak, ++running);
          native.onDisconnect.addListener(() => {
            running--;
          });
          const error = failures.get(m.id);
          failures.delete(m.id);
          if (
            m.progress &&
            m.id !== 'bbbbbbbbbbb' &&
            m.id !== 'ccccccccccc' &&
            (!error || error === 'invalid')
          ) {
            native.onMessage.emit({ tokens: { input: 100, output: 5, cached: 30 } });
            if (m.id === 'aaaaaaaaaaa')
              native.onMessage.emit({ tokens: { input: 10, output: 2, cached: 0 } });
          }
          const reply = error
            ? { error }
            : m.id === 'bbbbbbbbbbb'
              ? { result: null }
              : m.id === 'ccccccccccc'
                ? { error: 'limited' }
                : m.id === 'ddddddddddd'
                  ? {
                      result: {
                        sentence: 'Eight picks',
                        points: Array.from({ length: 8 }, (_, i) => ({
                          time: i * 30,
                          name: 'Pick ' + i,
                          text: 'Reason ' + i,
                        })),
                      },
                    }
                  : {
                      result: {
                        sentence: '<b>escaped</b>',
                        explanation: 'Longer <em>answer</em>.',
                        points: [
                          { name: 'First finding', text: 'More info', time: 62 },
                          { name: 'Another finding', text: 'More evidence', time: 76 },
                        ],
                        bottomLine: 'A <strong>distinct</strong> conclusion.',
                      },
                    };
          if (m.id === 'eeeeeeeeeee' || m.id === 'fffffffffff') {
            held.set(m.id, () => native.onMessage.emit(reply));
            return;
          }
          setTimeout(() => native.onMessage.emit(reply), 5);
        };
        return native;
      },
    };
    const persisted: any = {};
    const storage = {
      local: {
        get: async () => ({ settings: { ...defaults, enabled: true, consent: true }, ...persisted }),
        set: async (value: object) => {
          Object.assign(persisted, structuredClone(value));
        },
        remove: async (key: string) => {
          delete persisted[key];
        },
      },
    };
    const apis = name.startsWith('chrome')
      ? { chrome: { runtime, storage } }
      : { browser: { runtime, storage } };
    Object.assign(w, apis);
    runInNewContext(build('background.js'), {
      ...apis,
      AbortController,
      AbortSignal,
      URL,
      console,
      setTimeout,
      clearTimeout,
    });
    await w.eval(build('content-scripts/home.js'));
    async function until(fn: () => boolean) {
      for (let i = 0; i < 50; i++) {
        if (fn()) return;
        await delay(50);
      }
      assert.fail('UI did not update. Requests ' + requests.length);
    }
    const summary = () => first.querySelector('[data-tldr]')?.shadowRoot;
    await until(() => !!summary()?.querySelector('button'));
    assert.equal(requests.length, 2);
    assert.equal(requests[0].language, 'fr');
    assert.deepEqual(persisted.usage.codex.total, {
      calls: 2,
      summaries: 1,
      missing: 0,
      input: 110,
      output: 7,
      cached: 30,
    });
    assert.ok(summary()?.querySelector('section')?.textContent?.includes('<b>escaped</b>'));
    assert.equal(grid.querySelectorAll('[data-tldr]').length, 3);
    assert.equal(first.querySelector('[data-tldr]')?.parentElement?.tagName, 'YT-LOCKUP-VIEW-MODEL');
    // Viewport changes should only re-rank known cards until YouTube changes them.
    const home = grid.parentElement!;
    const query = home.querySelectorAll.bind(home);
    let discoveries = 0;
    home.querySelectorAll = ((selector: string) => {
      if (selector.includes('ytd-rich-item-renderer')) discoveries++;
      return query(selector);
    }) as typeof home.querySelectorAll;
    w.dispatchEvent(new w.Event('scroll'));
    await delay(260);
    assert.equal(discoveries, 0);
    first.setAttribute('aria-hidden', 'true');
    await until(() => !summary());
    first.removeAttribute('aria-hidden');
    await until(() => !!summary()?.querySelector('button'));
    assert.ok(discoveries >= 2);
    assert.equal(requests.length, 2);
    assert.ok(
      grid.lastElementChild
        ?.querySelector('[data-tldr]')
        ?.shadowRoot?.querySelector('section')
        ?.textContent?.includes(noInfo),
    );
    const details = summary()!.querySelector<HTMLElement>('#details')!;
    assert.ok(details.hidden);
    assert.equal(details.childElementCount, 0);
    summary()!.querySelector('button')!.click();
    assert.equal(details.hidden, false);
    assert.equal(details.firstElementChild?.textContent, 'Longer <em>answer</em>.');
    assert.equal(details.querySelector('em'), null);
    assert.equal(details.querySelector('h4')?.textContent, 'Key takeaways');
    assert.equal(details.querySelector('p strong')?.textContent, 'First finding');
    assert.equal(details.lastElementChild?.className, 'bottom-line');
    assert.ok(details.lastElementChild?.textContent?.includes('A <strong>distinct</strong> conclusion.'));
    assert.equal(requests.length, 2);
    assert.equal(
      summary()?.querySelector('a')?.href,
      'https://www.youtube.com/watch?v=aaaaaaaaaaa&t=62s',
    );
    assert.equal(summary()?.querySelector('button')?.textContent, 'Show less');
    summary()!.querySelector('button')!.click();
    assert.ok(details.hidden);
    const firstTime = details.querySelector('a');
    summary()!.querySelector('button')!.click();
    assert.equal(details.querySelector('a'), firstTime);
    assert.equal(details.querySelectorAll('a').length, 2);
    w.history.pushState({}, '', '/results?search_query=test');
    w.dispatchEvent(new w.Event('yt-navigate-finish'));
    await until(() => !document.querySelector('[data-tldr]'));
    assert.equal(requests.length, 2);
    w.history.pushState({}, '', '/');
    w.dispatchEvent(new w.Event('yt-navigate-finish'));
    await until(() => !!summary()?.querySelector('button'));
    assert.equal(requests.length, 2);
    const rootOf = (el: Element) => el.querySelector('[data-tldr]')?.shadowRoot;
    assert.equal(persisted.usage.codex.total.calls, 2);
    const skipped = [
      add('trailer0001', 'Project Sol - Launch Trailer'),
      add('song0000001', 'Track 1 (Official Music Video)'),
      add('scene000001', 'The Chase | Movie Clip'),
    ];
    const below = add('below000001');
    const box = below.getBoundingClientRect;
    below.getBoundingClientRect = () => ({ ...box(), top: 900, bottom: 1140 });
    await until(() => skipped.every((el) => !!rootOf(el)?.querySelector('.manual button')));
    assert.equal(requests.length, 2);
    assert.ok(!rootOf(below));
    const fleeting = add('fleeting001');
    w.dispatchEvent(new w.Event('scroll'));
    await delay(135);
    fleeting.remove();
    await delay(135);
    assert.equal(requests.length, 2);
    // Leave a row while its two summaries are still in progress.
    const slow = [add('eeeeeeeeeee'), add('fffffffffff')];
    await until(() => held.size === 2);
    const rect = slow[0]!.getBoundingClientRect;
    for (const el of slow) el.getBoundingClientRect = () => ({ ...rect(), top: -500, bottom: -260 });
    const list = add('ddddddddddd');
    w.dispatchEvent(new w.Event('scroll'));
    await until(() => !!rootOf(list)?.querySelector('.queued'));
    assert.equal(running, 2);
    for (const finish of held.values()) finish();
    await until(() => !!rootOf(list)?.querySelector('.ready'));
    rootOf(list)!.querySelector('button')!.click();
    assert.equal(rootOf(list)!.querySelectorAll('p strong').length, 8);
    assert.equal(rootOf(list)!.querySelector('.bottom-line'), null);
    assert.equal(rootOf(list)!.querySelectorAll('p a')[7]?.textContent, '3:30');
    const originalList = rootOf(list);
    list.getBoundingClientRect = () => ({ ...rect(), top: -900, bottom: -660 });
    for (const el of slow) el.getBoundingClientRect = rect;
    w.dispatchEvent(new w.Event('scroll'));
    await until(() => slow.every((el) => !!rootOf(el)?.querySelector('.ready')));
    assert.equal(requests.length, 5);
    assert.equal(persisted.usage.codex.total.calls, 5);
    assert.equal(persisted.usage.codex.total.summaries, 4);
    list.getBoundingClientRect = rect;
    w.dispatchEvent(new w.Event('scroll'));
    await delay(300);
    assert.equal(rootOf(list), originalList);
    assert.equal(rootOf(list)?.querySelector('button')?.textContent, 'Show less');
    // YouTube can also replace the entire rich item outside the viewport.
    list.querySelector('[data-tldr]')!.remove();
    await until(() => !!rootOf(list)?.querySelector('.ready'));
    assert.equal(rootOf(list)?.querySelector('button')?.textContent, 'Show less');
    // Three inaccessible transcripts and bad model output must not stop later rows.
    const bad = ['captions', 'captions', 'captions', 'invalid', 'timeout'].map((code, i) => {
      const id = 'fail000000' + i;
      failures.set(id, code);
      return add(id);
    });
    for (let batch = 0; batch < 4; batch++) {
      const group = Array.from({ length: 16 }, (_, i) =>
        add('row' + String(batch * 16 + i).padStart(8, '0')),
      );
      await until(() => group.every((el) => !!rootOf(el)?.querySelector('.ready')));
      group.forEach((el) => el.remove());
    }
    assert.equal(peak, 2);
    assert.ok(bad.every((el) => !!rootOf(el)?.querySelector('.error')));
    assert.equal(document.querySelector('[role=status]'), null);
    rootOf(bad[0]!)!.querySelector('button')!.click();
    await until(() => !!rootOf(bad[0]!)?.querySelector('.ready'));
    assert.equal(requests.filter((r) => r.id === 'fail0000000').length, 2);
    assert.equal(requests.filter((r) => r.id === 'eeeeeeeeeee').length, 1);
    first.querySelector('a')!.setAttribute('href', '/watch?v=ccccccccccc');
    await until(() => !!document.querySelector('[role=status]'));
    assert.ok(document.querySelector('[role=status]')?.textContent?.includes('usage limit'));
    assert.ok(!summary());
    assert.ok(rootOf(list)?.querySelector('.ready'));
    const sender = { id: 'test', url: 'chrome-extension://test/popup.html' };
    await Promise.all(
      listeners.emit({ action: 'save', settings: { ...defaults, enabled: false } }, sender),
    );
    await until(() => !document.querySelector('[data-tldr]'));
    const popup = (action: string, extra = {}) => listeners.emit({ action, ...extra }, sender)[0];
    const before = structuredClone(persisted.usage);
    assert.equal(before.codex.total.summaries, 69);
    // One extra call for a retry, one answer rejected by validation.
    assert.equal(before.codex.total.calls, 71);
    assert.equal(before.codex.total.input, 7010);
    assert.equal(JSON.stringify(before).includes('aaaaaaaaaaa'), false);
    await popup('clear');
    assert.equal(persisted.summaries, undefined);
    assert.deepEqual(structuredClone(await popup('usage')), before);
    await popup('test', { provider: 'claude', model: '' });
    assert.deepEqual(persisted.usage.claude.total, {
      calls: 1,
      summaries: 0,
      missing: 0,
      input: 100,
      output: 5,
      cached: 30,
    });
    assert.deepEqual(persisted.usage.codex, before.codex);
    const manualSettings = {
      ...defaults,
      enabled: true,
      consent: true,
      selection: 'manual',
      codexMode: 'adaptive',
    };
    assert.equal(
      (await popup('save', { settings: { ...manualSettings, codexMode: 'unknown' } })).error,
      'config',
    );
    await popup('save', { settings: manualSettings });
    await until(() => !!rootOf(list)?.querySelector('.manual button'));
    const initialRequests = requests.length;
    const manualVideo = add('choose00001', 'A useful lesson');
    await until(() => !!rootOf(manualVideo)?.querySelector('.manual button'));
    assert.equal(requests.length, initialRequests);
    rootOf(manualVideo)!.querySelector('button')!.click();
    await until(() => !!rootOf(manualVideo)?.querySelector('.ready'));
    assert.equal(requests.length, initialRequests + 1);
    assert.equal(requests.at(-1).id, 'choose00001');
    assert.equal(requests.at(-1).codexMode, 'adaptive');
    assert.equal(JSON.stringify(requests).includes('A useful lesson'), false);
    // Start a fresh Smart view and request just the skipped trailer.
    for (const el of Array.from(grid.children))
      if (!skipped.includes(el as HTMLElement) && el !== below) el.remove();
    await popup('save', { settings: { ...manualSettings, selection: 'smart' } });
    await delay(300);
    assert.equal(requests.length, initialRequests + 1);
    rootOf(skipped[0]!)!.querySelector('button')!.click();
    await until(() => !!rootOf(skipped[0]!)?.querySelector('.ready'));
    assert.equal(requests.at(-1).id, 'trailer0001');
    assert.equal(requests.length, initialRequests + 2);
    await popup('save', { settings: { ...manualSettings, selection: 'all' } });
    await until(
      () =>
        !!rootOf(below)?.querySelector('.ready') &&
        skipped.every((el) => !!rootOf(el)?.querySelector('.ready')),
    );
    assert.equal(requests.length, initialRequests + 5);
    assert.equal(requests.filter((r) => r.id === 'trailer0001').length, 1);
    assert.equal(
      await listeners.emit({ action: 'usage' }, { id: 'test', url: 'https://www.youtube.com/' })[0],
      undefined,
    );
  });
}

for (const provider of ['codex', 'ollama'] as const) {
  test(
    provider + ' prepares one extra visible transcript, prioritizes clicks and drops stale work',
    async () => {
      const capacity = provider === 'codex' ? 2 : 1;
      const connection = new Channel();
      const jobs = new Map<string, ReturnType<typeof port>>();
      const running = new Set<string>();
      const starts: string[] = [];
      const runtime = {
        id: 'test',
        onConnect: connection,
        onMessage: new Channel(),
        connectNative() {
          const host = port();
          let id: string;
          host.postMessage = (m: any) => {
            if (m.action === 'start') {
              assert.ok(!running.has(id));
              running.add(id);
              starts.push(id);
              return;
            }
            assert.ok(m.prepare);
            id = m.id;
            jobs.set(id, host);
            host.onDisconnect.addListener(() => {
              running.delete(id);
              jobs.delete(id);
            });
          };
          return host;
        },
      };
      const storage = {
        local: {
          get: async () => ({ settings: { ...defaults, provider, enabled: true, consent: true } }),
          set: async () => {},
        },
      };
      runInNewContext(readFileSync('.output/chrome-mv3/background.js', 'utf8'), {
        chrome: { runtime, storage },
        AbortController,
        AbortSignal,
        URL,
        console,
        setTimeout,
        clearTimeout,
      });
      const page = Object.assign(port(), { sender: { url: 'https://www.youtube.com/' } });
      connection.emit(page);
      const a = 'aaaaaaaaaaa',
        b = 'bbbbbbbbbbb',
        c = 'ccccccccccc',
        d = 'ddddddddddd',
        chosen = 'fffffffffff';
      const cards = capacity === 2 ? [a, b, c, d] : [a, c, d];
      const send = async (ids: string[]) => {
        await Promise.all(
          page.onMessage.emit({
            href: page.sender.url,
            lang: 'en',
            cards: ids.map((id, rank) => ({ id, rank: id === chosen ? -1 : rank, short: false })),
          }),
        );
        await delay(0);
      };
      const ready = (id: string) => jobs.get(id)!.onMessage.emit({ prepared: true });
      const finish = async (id: string) => {
        jobs.get(id)!.onMessage.emit({ result: { sentence: 'Done.', points: [] } });
        await delay(0);
      };
      await send(cards);
      assert.equal(jobs.size, capacity);
      ready(a);
      if (capacity === 2) ready(b);
      assert.equal(running.size, capacity);
      assert.ok(jobs.has(c));
      assert.ok(!jobs.has(d));
      ready(c);
      assert.ok(!running.has(c));
      await send([...cards, chosen]);
      assert.ok(jobs.has(chosen));
      assert.ok(!jobs.has(c));
      ready(chosen);
      assert.equal(running.size, capacity);
      await finish(a);
      assert.equal(starts.at(-1), chosen);
      assert.ok(jobs.has(c));
      ready(c);
      await send([chosen, d]);
      assert.ok(!jobs.has(c));
      assert.ok(jobs.has(d));
      ready(d);
      assert.equal(running.size, capacity);
      await finish(chosen);
      assert.ok(running.has(d));
      assert.equal(running.size, capacity);
      assert.ok(!starts.includes(c));
      page.disconnect();
      assert.equal(jobs.size, 0);
    },
  );
}
