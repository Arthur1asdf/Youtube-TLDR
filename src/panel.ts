import { logoNode } from './card';
import { errors, providers, type Settings, type Provider } from './shared';
import css from './panel.css?inline';
import { usageMarkup, usagePanel } from './usage-panel';
const languages =
  'en es fr de zh-Hans zh-Hant ja ko pt it nl pl tr vi id hi th ar he ru uk sv fi da no ro el hu cs bn fil ta fa ur ms ca hr sr bg sk sl et lv lt is sw'.split(
    ' ',
  );
export async function panel(
  root: HTMLElement,
  value: Settings,
  request: (msg: any) => Promise<any>,
  options: {
    demo?: boolean;
    reason?: string;
    count?: number;
    close?: () => void;
    onUsage?: (listener: () => void) => void;
  } = {},
) {
  const prefs = { ...value };
  const r = root.shadowRoot || root.attachShadow({ mode: 'open' });
  r.innerHTML = `
 <style></style>
 <main>
  <header><span class="icon"></span><h1>YouTube TLDR</h1><button id="view-usage" aria-controls="usage"></button><button class="x" aria-label="Close settings">×</button></header>
  <section id="settings">
  <label class="line"><span><strong>Home summaries</strong><small id="caption">Summarize as you scroll</small></span><input type="checkbox" role="switch" id="enabled"></label>
  <label class="field">Which videos<select id="selection" aria-describedby="caption">
    <option value="smart">Smart · visible videos</option>
    <option value="manual">Only videos I click</option>
    <option value="all">All videos · include upcoming rows</option>
  </select></label>
  <label class="line"><span>Include Shorts</span><input type="checkbox" role="switch" id="shorts"></label>
  <label class="field">Summary language<select id="lang"></select></label>
  <label class="field">AI provider<select id="provider"><option value="codex">Codex</option><option value="claude">Claude Code</option><option value="ollama">Ollama</option></select></label>
  <label class="field" id="codex" hidden>Codex model<select id="codex-mode">
    <option value="default">Codex default</option>
    <option value="adaptive">Adaptive · GPT-6 Luna on short videos</option>
  </select></label>
  <label class="field" id="local" hidden>Local model<select id="model"></select></label>
  <p id="privacy"></p>
  <div id="message" role="status"></div>
  <button id="save" class="primary"></button>
  <footer><button id="test">Test connection</button><button id="clear">Clear cache</button></footer>
  </section>
  ${usageMarkup}
 </main>`;
  r.querySelector('style')!.textContent = css;
  r.querySelector('.icon')!.append(logoNode());
  if (!options.close) r.querySelector('.x')!.remove();
  const q = <T extends HTMLElement = HTMLElement>(id: string) => r.querySelector<T>('#' + id)!;
  const enabled = q<HTMLInputElement>('enabled'),
    selection = q<HTMLSelectElement>('selection'),
    shorts = q<HTMLInputElement>('shorts'),
    provider = q<HTMLSelectElement>('provider'),
    codexMode = q<HTMLSelectElement>('codex-mode'),
    lang = q<HTMLSelectElement>('lang'),
    model = q<HTMLSelectElement>('model'),
    save = q<HTMLButtonElement>('save'),
    test = q<HTMLButtonElement>('test'),
    clear = q<HTMLButtonElement>('clear');
  const msg = (s: string, error = false) => {
    q('message').textContent = s;
    q('message').className = error ? 'bad' : '';
  };
  r.querySelector('.x')?.addEventListener('click', () => options.close?.());
  lang.add(new Option('Match YouTube', 'auto'));
  const names = new Intl.DisplayNames(['en'], { type: 'language' });
  for (const [v, l] of languages
    .map((v) => [v, names.of(v) ?? v] as const)
    .sort((a, b) => a[1].localeCompare(b[1])))
    lang.add(new Option(l, v));
  enabled.checked = value.consent ? value.enabled : true;
  selection.value = value.selection ?? 'smart';
  shorts.checked = value.shorts;
  lang.value = value.language;
  provider.value = value.provider;
  codexMode.value = value.codexMode ?? 'default';
  usagePanel(r, request, options.demo, options.onUsage);
  const info = options.demo
    ? { models: ['Local model (sample)'], adaptive: true }
    : await request({ action: 'info' });
  for (const m of info.models || []) model.add(new Option(m, m));
  if (!model.options.length) model.add(new Option('No downloaded models found', ''));
  if (value.model && info.models?.includes(value.model)) model.value = value.model;
  function update() {
    prefs.enabled = enabled.checked;
    prefs.selection = selection.value as Settings['selection'];
    prefs.shorts = shorts.checked;
    prefs.language = lang.value;
    prefs.provider = provider.value as Provider;
    prefs.codexMode = codexMode.value as Settings['codexMode'];
    q('codex').hidden = prefs.provider !== 'codex' || !info.adaptive;
    prefs.model = model.value;
    const local = prefs.provider === 'ollama';
    q('local').hidden = !local;
    q('caption').textContent = !enabled.checked
      ? 'New requests paused'
      : {
          smart: 'Skips trailers, music videos and movie clips',
          manual: 'Click Summarize under a video to start',
          all: 'Visible videos first, then upcoming rows',
        }[prefs.selection];
    q('privacy').textContent = options.demo
      ? 'Sample feed only. Provider and language choices are saved here for preview. No AI calls are made.'
      : !prefs.enabled
        ? 'Saved summaries stay on this device.'
        : (local
            ? 'A downloaded model processes captions, titles and item labels locally.'
            : 'Captions, titles and item labels go to ' +
              (prefs.provider === 'codex' ? 'OpenAI' : 'Anthropic') +
              ' via ' +
              providers[prefs.provider] +
              ' and use your allowance.') + ' Use only where automated caption access is permitted.';
    save.textContent = !prefs.enabled
      ? 'Save and pause'
      : options.demo
        ? 'Save settings'
        : needsTest()
          ? 'Test and enable'
          : 'Save and resume';
  }
  function needsTest() {
    return (
      !value.consent ||
      prefs.provider !== value.provider ||
      (prefs.provider === 'codex' && prefs.codexMode !== value.codexMode) ||
      (prefs.provider === 'ollama' && prefs.model !== value.model)
    );
  }
  update();
  if (info.error || options.reason) msg(options.reason || errors.host!, true);
  if (options.demo) {
    test.hidden = true;
    clear.textContent = 'Reset preview';
  } else clear.textContent = 'Clear cache (' + (options.count || 0) + ')';
  q('settings').addEventListener('change', () => {
    msg('');
    update();
  });
  async function check() {
    if (prefs.provider === 'ollama' && !prefs.model) {
      msg(errors.model!, true);
      return false;
    }
    msg('Checking ' + providers[prefs.provider] + ' with a sample transcript…');
    const result = await request({
      action: 'test',
      provider: prefs.provider,
      model: prefs.model,
      codexMode: prefs.codexMode,
    });
    if (result?.result?.sentence) {
      msg('Connected · ' + result.result.sentence);
      return true;
    }
    msg(errors[result?.error] || errors.invalid!, true);
    return false;
  }
  async function action(fn: () => Promise<void>) {
    const fields = r.querySelectorAll<HTMLInputElement>('input,button,select');
    fields.forEach((e) => (e.disabled = true));
    try {
      await fn();
    } catch {
      msg(errors.host!, true);
    } finally {
      fields.forEach((e) => (e.disabled = false));
    }
  }
  test.onclick = () =>
    action(async () => {
      await check();
    });
  clear.onclick = () =>
    action(async () => {
      await request({ action: 'clear' });
      clear.textContent = 'Clear cache (0)';
      msg('Cache cleared.');
    });
  save.onclick = () =>
    action(async () => {
      update();
      if (!options.demo && prefs.enabled && needsTest() && !(await check())) return;
      prefs.consent = prefs.enabled || value.consent;
      const saved = await request({ action: 'save', settings: prefs });
      if (!saved?.ok) {
        msg('Could not save. Retry.', true);
        return;
      }
      Object.assign(value, prefs);
      update();
      msg(prefs.enabled ? 'Saved. Summaries are on.' : 'Paused.');
      options.close?.();
    });
}
