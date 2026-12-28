import type { Provider } from './shared';
import { totals, type Period, type Usage } from './usage';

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
</section>`;

const chart =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 13V9m5 4V3m5 10V6"/></svg>';
const number = new Intl.NumberFormat();
export function usagePanel(
  root: ShadowRoot,
  request: (msg: any) => Promise<any>,
  demo = false,
  subscribe?: (listener: () => void) => void,
) {
  const q = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const button = q<HTMLButtonElement>('view-usage'),
    usage = q('usage');
  const filter = q<HTMLSelectElement>('filter');
  const periods = usage.querySelectorAll<HTMLButtonElement>('[data-period]');
  let period: Period = 'today',
    data: Usage | undefined;
  let countRequest = 0;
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
  for (const b of periods)
    b.onclick = () => {
      period = b.dataset.period as Period;
      renderCounts();
    };
  filter.onchange = () => {
    renderCounts();
  };
  function show(open: boolean) {
    button.innerHTML = open ? '← Settings' : chart + 'Usage';
    button.setAttribute('aria-expanded', String(open));
    q('settings').hidden = open;
    usage.hidden = !open;
    if (open) {
      filter.value = q<HTMLSelectElement>('provider').value;
      void readCounts();
    } else {
      countRequest++;
    }
  }
  button.onclick = () => show(usage.hidden);
  subscribe?.(readCounts);
  show(false);
}
