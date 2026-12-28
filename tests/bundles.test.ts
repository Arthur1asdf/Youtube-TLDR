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
    function add(id: string) {
      const el = document.createElement('ytd-rich-item-renderer');
      el.innerHTML =
        '<yt-lockup-view-model><div><a href="/watch?v=' + id + '">Video</a></div></yt-lockup-view-model>';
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
    assert.ok(
      grid.lastElementChild
        ?.querySelector('[data-tldr]')
        ?.shadowRoot?.querySelector('section')
        ?.textContent?.includes(noInfo),
    );
    const details = summary()!.querySelector<HTMLElement>('#details')!;
    assert.ok(details.hidden);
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
    w.history.pushState({}, '', '/results?search_query=test');
    w.dispatchEvent(new w.Event('yt-navigate-finish'));
    await until(() => !document.querySelector('[data-tldr]'));
    assert.equal(requests.length, 2);
    w.history.pushState({}, '', '/');
    w.dispatchEvent(new w.Event('yt-navigate-finish'));
    await until(() => !!summary()?.querySelector('button'));
    assert.equal(requests.length, 2);
  });
}
