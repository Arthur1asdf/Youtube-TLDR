import { noInfo, timecode, type State } from './shared';
import css from './card.css?inline';
export const mark =
  '<svg width="17" height="17" fill="none" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h9M3 15h6" stroke="currentColor" stroke-width="2.35" stroke-linecap="round"/><path d="M15.4 9.5c.8 3.4 1.4 4.2 4.4 5-3 .7-3.7 1.4-4.4 4.8-.7-3.4-1.4-4.1-4.4-4.8 3-.8 3.7-1.6 4.4-5Z" fill="currentColor"/></svg>';
const arrow =
  '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Parse the two static SVGs once per page, then clone them for each new card.
const logo = document.createElement('template');
logo.innerHTML = mark;
const chevron = document.createElement('template');
chevron.innerHTML = arrow;
export const logoNode = () => logo.content.cloneNode(true);

type CardOptions = {
  onSeek?: (time: number) => void;
  onRetry?: () => void;
  onRequest?: () => void;
  expanded?: boolean;
  onToggle?: (open: boolean) => void;
};
export function cardNode(
  id: string,
  state: State,
  { onSeek, onRetry, onRequest, expanded, onToggle }: CardOptions = {},
) {
  const el = document.createElement('div');
  el.dataset.tldr = id;
  el.style.cssText =
    'display:block;position:relative;z-index:2;clear:both;box-sizing:border-box;width:100%;flex:none;min-width:0;align-self:stretch';
  const root = el.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  root.append(style);
  const section = document.createElement('section');
  section.className = state.kind;
  section.setAttribute('aria-label', 'TLDR');
  for (const e of ['click', 'pointerdown', 'mousedown', 'keydown'])
    section.addEventListener(e, (ev) => ev.stopPropagation());
  root.append(section);
  if (state.kind === 'manual') {
    const request = document.createElement('button');
    request.type = 'button';
    request.append(logoNode(), 'Summarize');
    request.title = 'Generate a TLDR for this video';
    request.onclick = (event) => {
      event.preventDefault();
      onRequest?.();
    };
    section.append(request);
    return el;
  }
  const brand = document.createElement('b');
  brand.append(logoNode(), 'TLDR');
  section.append(brand);
  const label =
    state.kind === 'ready'
      ? state.result.sentence
      : state.kind === 'loading'
        ? 'Summarizing…'
        : state.kind === 'queued'
          ? 'Queued…'
          : state.kind === 'missing'
            ? noInfo
            : state.message;
  section.append(document.createTextNode(label));
  if (state.kind === 'error' && onRetry) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Retry';
    retry.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      onRetry();
    };
    section.append(retry);
  }
  if (state.kind === 'ready' && state.result.points.length) {
    const takeaways = document.createElement('div');
    takeaways.id = 'details';
    takeaways.hidden = !expanded;
    const { explanation, points, bottomLine } = state.result;
    const populate = () => {
      if (explanation) {
        const intro = document.createElement('div');
        intro.className = 'explanation';
        intro.textContent = explanation;
        takeaways.append(intro);
      }
      if (points.length > 1 || explanation) {
        const heading = document.createElement('h4');
        heading.textContent = points.length === 1 ? 'Key moment' : 'Key takeaways';
        takeaways.append(heading);
      }
      for (const p of points) {
        const a = document.createElement('a');
        a.href = onSeek
          ? '#sample-' + p.time
          : 'https://www.youtube.com/watch?v=' + id + '&t=' + p.time + 's';
        a.rel = 'noreferrer';
        a.textContent = timecode(p.time);
        a.addEventListener('click', (e) => {
          e.stopPropagation();
          if (onSeek) {
            e.preventDefault();
            onSeek(p.time);
          }
        });
        const row = document.createElement('p');
        const detail = document.createElement('span');
        if (p.name) {
          const name = document.createElement('strong');
          name.textContent = p.name;
          detail.append(name, ' — ');
        }
        detail.append(p.text);
        row.append(a, detail);
        takeaways.append(row);
      }
      if (bottomLine) {
        const conclusion = document.createElement('div');
        conclusion.className = 'bottom-line';
        const label = document.createElement('strong');
        label.textContent = 'Bottom line';
        conclusion.append(label, bottomLine);
        takeaways.append(conclusion);
      }
    };
    const btn = document.createElement('button');
    const toggleText = document.createTextNode('');
    btn.append(toggleText, chevron.content.cloneNode(true));
    btn.type = 'button';
    btn.setAttribute('aria-controls', 'details');
    const toggle = () => {
      btn.setAttribute('aria-expanded', String(!takeaways.hidden));
      toggleText.data = takeaways.hidden ? 'Show more' : 'Show less';
      // Most cards stay collapsed. Create the timestamp links only on first expansion.
      if (!takeaways.hidden && !takeaways.hasChildNodes()) populate();
    };
    toggle();
    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      takeaways.hidden = !takeaways.hidden;
      onToggle?.(!takeaways.hidden);
      toggle();
    };
    section.append(takeaways, btn);
  }
  return el;
}
