import type { Provider } from './shared';
import { totals, type Limit, type Period, type Usage } from './usage';

export const usageMarkup = `
<section hidden id="usage" aria-label="Usage">
  <div class="usage-row">
    <h2>Usage</h2>
    <select id="filter" aria-label="View usage for">
      <option value="codex">Codex</option><option value="claude">Claude Code</option><option value="ollama">Ollama</option>
    </select>
  </div>
  <div class="period" role="group" aria-label="Token history">
    <button data-period="today">Today</button><button data-period="week">Last 7 days</button><button data-period="all">All time</button>
  </div>
  <div id="metrics" aria-live="polite">
    <div id="scope">TLDR tokens · this browser</div>
    <strong id="total">—</strong>
    <div id="activity"></div>
    <div class="breakdown">
      <div>Input<strong id="in"></strong></div>
      <div>Output<strong id="out"></strong></div>
    </div>
    <small id="cached"></small>
  </div>
  <small id="detail"></small>
  <div id="account">
    <div class="usage-row">
      <h3>Codex account limits</h3>
      <button id="refresh">Refresh</button>
    </div>
    <small>Includes usage outside YouTube TLDR</small>
    <div id="windows" role="status"></div>
  </div>
  <small id="provider-note"></small>
</section>`;

const chart =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 13V9m5 4V3m5 10V6"/></svg>';
const number = new Intl.NumberFormat();
function windowName(minutes: number | null) {
  if (!minutes) return 'Usage limit';
  if (minutes === 10080) return 'Weekly limit';
  if (minutes % 1440 === 0) return minutes / 1440 + '-day limit';
  if (minutes % 60 === 0) return minutes / 60 + '-hour limit';
  return minutes + '-minute limit';
}
function limitRow(limit: Limit) {
  const row = document.createElement('div');
  row.className = 'limit';
  const name = windowName(limit.minutes);
  const label = document.createElement('div');
  label.className = 'usage-row';
  const value = document.createElement('strong');
  value.textContent = limit.percent + '% used';
  label.append(name, value);
  const bar = document.createElement('progress');
  bar.max = 100;
  bar.value = limit.percent;
  bar.setAttribute('aria-label', name + ' used');
  row.append(label, bar);
  if (limit.resetsAt !== null) {
    const reset = document.createElement('small');
    reset.textContent =
      'Resets ' +
      new Date(limit.resetsAt * 1000).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    row.append(reset);
  }
  return row;
}

export function usagePanel(
  root: ShadowRoot,
  request: (msg: any) => Promise<any>,
  demo = false,
  subscribe?: (listener: () => void) => void,
) {
  const q = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const button = q<HTMLButtonElement>('view-usage'),
    usage = q('usage');
  const filter = q<HTMLSelectElement>('filter'),
    refresh = q<HTMLButtonElement>('refresh');
  const periods = usage.querySelectorAll<HTMLButtonElement>('[data-period]');
  let period: Period = 'today',
    data: Usage | undefined;
  let limitRequest = 0,
    countRequest = 0;
  function renderCounts() {
    const history = data?.[filter.value as Provider];
    const n = totals(history, period);
    const missing = !data || (n.calls > 0 && n.missing === n.calls);
    const format = (value: number) => (missing ? '—' : number.format(value));
    for (const b of periods) b.setAttribute('aria-pressed', String(b.dataset.period === period));
    q('scope').textContent = demo ? 'Sample tokens · offline preview' : 'TLDR tokens · this browser';
    q('total').textContent = format(n.input + n.output);
    q('in').textContent = format(n.input);
    q('out').textContent = format(n.output);
    q('cached').textContent =
      n.cached > 0 ? number.format(n.cached) + ' cached tokens included in input' : '';
    q('activity').textContent = !data
      ? ''
      : number.format(n.summaries) +
        (n.summaries === 1 ? ' summary' : ' summaries') +
        ' · ' +
        number.format(n.calls) +
        (n.calls === 1 ? ' model call' : ' model calls');
    const since =
      history && period === 'all'
        ? 'Since ' +
          new Date(history.since).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }) +
          '. '
        : '';
    q('detail').textContent = !data
      ? 'Couldn’t load local totals. Reopen Usage to retry.'
      : n.missing
        ? since +
          'Token counts unavailable for ' +
          number.format(n.missing) +
          (n.missing === 1 ? ' call.' : ' calls.')
        : !history
          ? 'Counts start with the first model call after updating. Saved summaries use no extra tokens.'
          : !n.calls
            ? 'No model calls in this period. Saved summaries use no extra tokens.'
            : since + 'Includes retries and connection tests.';
  }
  async function readCounts() {
    if (usage.hidden) return;
    const id = ++countRequest;
    const result = await request({ action: 'usage' }).catch(() => undefined);
    if (id !== countRequest) return;
    data = result;
    renderCounts();
  }
  async function readLimits() {
    const id = ++limitRequest;
    const isCodex = filter.value === 'codex';
    q('account').hidden = !isCodex;
    q('provider-note').textContent =
      filter.value === 'claude'
        ? 'For account limits, run /usage in Claude Code.'
        : filter.value === 'ollama'
          ? 'Ollama runs locally. There’s no subscription limit.'
          : '';
    if (!isCodex) return;
    refresh.disabled = true;
    const container = q('windows');
    container.textContent = 'Checking limits…';
    const response = await request({ action: 'limits' }).catch(() => null);
    if (id !== limitRequest) return;
    refresh.disabled = false;
    const limits: Limit[] = response?.limits ?? [];
    if (limits.length) container.replaceChildren(...limits.map(limitRow));
    else container.textContent = 'Limits unavailable. Check your Codex sign-in and refresh.';
  }
  for (const b of periods)
    b.onclick = () => {
      period = b.dataset.period as Period;
      renderCounts();
    };
  refresh.onclick = readLimits;
  filter.onchange = () => {
    renderCounts();
    void readLimits();
  };
  function show(open: boolean) {
    if (open) button.textContent = '← Settings';
    else button.innerHTML = chart + 'Usage';
    button.setAttribute('aria-expanded', String(open));
    q('settings').hidden = open;
    usage.hidden = !open;
    if (open) {
      filter.value = q<HTMLSelectElement>('provider').value;
      void readCounts();
      void readLimits();
    } else {
      countRequest++;
      limitRequest++;
    }
  }
  button.onclick = () => show(usage.hidden);
  subscribe?.(readCounts);
  show(false);
}
