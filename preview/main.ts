import {
  createElement,
  Menu,
  Search,
  Settings2,
  X,
  Bookmark,
  History,
  House,
  CircleHelp,
  EllipsisVertical,
  Check,
  BadgeCheck,
  ArrowLeft,
  ListVideo,
  Clock3,
  EyeOff,
} from 'lucide';
import real from './real.json';
import { cardNode, mark } from '../src/card';
import { defaults, timecode, type Settings } from '../src/shared';
import { panel } from '../src/panel';
import { skipReason } from '../src/selection';
import { record, type Usage } from '../src/usage';
import { stateOf, videos, type Film } from './library';
declare const pictures: Record<string, string>;
const icon = (i: typeof Menu, n = 22) =>
  createElement(i, { width: n, height: n, 'stroke-width': 1.8 }).outerHTML;
const q = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const svg =
  '<svg viewBox="0 0 36 25" width="32" height="24" aria-hidden="true"><rect x="0" y="0" rx="7" width="36" height="25" fill="#ff0033"/><path fill="#fff" d="m14.4 6.5 10 6-10 6z"/></svg>';
const initial = { ...defaults, enabled: true, consent: true };
const requested = new Set<string>();
let settings: Settings = { ...initial },
  page = 'Home',
  topic = 'All',
  query = '',
  saved: string[] = [],
  seen: string[] = [],
  hidden: string[] = [];
try {
  const stored = JSON.parse(localStorage.getItem('tl-demo-v1') || '{}');
  settings = { ...settings, ...stored.settings };
  saved = stored.saved || [];
  seen = stored.seen || [];
  hidden = stored.hidden || [];
} catch {}
function store() {
  try {
    localStorage.setItem('tl-demo-v1', JSON.stringify({ settings, saved, seen, hidden }));
  } catch {}
}
const tabs = [
  ['Home', House],
  ['Saved', Bookmark],
  ['History', History],
  ['Settings', Settings2],
  ['About', CircleHelp],
] as const;
const topics = ['All', 'Technology', 'Travel', 'Science', 'Design', 'Music', 'Cooking', 'Sports'];
document.body.innerHTML = `
<header class="bar">
 <div class="left"><button id="menu" class="circle" aria-label="Toggle navigation">${icon(Menu, 23)}</button>
 <button id="logo" aria-label="YouTube preview home">${svg}<b>YouTube</b></button><span class="demo">Preview</span></div>
 <form role="search"><input type="search" placeholder="Search" aria-label="Filter sample videos"><button aria-label="Search preview">${icon(Search, 21)}</button></form>
 <div class="right"><button id="settings" aria-label="TLDR settings">${mark} TLDR ${icon(Settings2, 17)}</button>
 <button class="user" aria-label="About this preview">A</button></div>
</header>
<nav>${tabs.map(([t, i]) => '<button data-tab="' + t + '">' + icon(i, 22) + t + '</button>').join('')}</nav>
<main><div class="filters"></div><div id="trail"></div><div class="grid"></div></main>
<dialog id="dialog"></dialog><div id="popover" hidden></div><div id="snack" role="status" hidden></div>`;
const dlg = q<HTMLDialogElement>('#dialog'),
  popover = q('#popover'),
  snack = q('#snack');
let snackTimer = 0;
function toast(message: string) {
  snack.textContent = message;
  snack.hidden = false;
  clearTimeout(snackTimer);
  snackTimer = window.setTimeout(() => (snack.hidden = true), 2600);
}
function openSettings() {
  const sample: Usage = {};
  for (const offset of [12, 3, 0]) {
    const day = new Date();
    day.setDate(day.getDate() - offset);
    for (const provider of ['codex', 'claude', 'ollama'] as const) {
      const input = { codex: 8942, claude: 5140, ollama: 2046 }[provider];
      for (let i = 0; i < 6; i++) {
        record(
          sample,
          provider,
          { input: input + 10 * i, output: 215 + i, cached: provider === 'ollama' ? 0 : 1024 },
          day,
        );
        if (i < 5) record(sample, provider, 'summary', day);
      }
    }
  }
  dlg.className = 'drawer';
  dlg.innerHTML = '<div class="panel"></div>';
  dlg.showModal();
  void panel(
    q('.panel'),
    { ...settings },
    async (m) => {
      if (m.action === 'usage') return sample;
      if (m.action === 'limits')
        return {
          limits: [
            { minutes: 300, percent: 26, resetsAt: Date.now() / 1000 + 7200 },
            { minutes: 10080, percent: 49, resetsAt: Date.now() / 1000 + 320000 },
          ],
        };
      if (m.action === 'save') {
        settings = m.settings;
        toast(settings.enabled ? 'Preview settings saved' : 'Summaries paused');
      }
      if (m.action === 'clear') {
        requested.clear();
        settings = { ...initial };
        saved = [];
        hidden = [];
        seen = [];
        home();
        dlg.close();
        toast('Preview reset');
      }
      store();
      draw();
      return { ok: true };
    },
    { demo: true, close: () => dlg.close() },
  );
}
function modal(html: string) {
  dlg.className = 'modal';
  dlg.innerHTML = '<button class="close circle" aria-label="Close">' + icon(X, 19) + '</button>' + html;
  q('.close').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}
function realExample() {
  modal(
    '<div class="detail example"><div class="word">' +
      mark +
      ' Actual Ollama output</div><h2>YouTube Developers Live<br>Embedded Web Player Customization</h2><div id="live"></div><p>Recorded on this Mac with ' +
      real.model +
      '. This older tutorial describes the player at the time of recording. Its timestamps open the original video.</p></div>',
  );
  const el = cardNode(real.id, { kind: 'ready', result: real.result });
  q('#live').append(el);
  el.shadowRoot!.querySelectorAll('a').forEach((a) => {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  });
  el.shadowRoot!.querySelector('button')?.click();
}
function about() {
  modal(
    '<div class="detail"><div class="word">' +
      mark +
      ' YouTube TLDR</div><h2>Try the Home feed</h2><p>This standalone preview uses fictional videos and prepared summaries. The Real example button shows saved output from a public video. Only its timestamp links leave this page.</p><p>Choose <b>Show more</b> for takeaways. Select a time to see the matching excerpt. On YouTube, the link opens the video at that moment.</p><p>Use the TLDR controls to pause cards or include Shorts. Provider and language selections only affect live inference in the extension.</p><button id="configure">Explore settings</button></div>',
  );
  q('#configure').onclick = () => {
    dlg.close();
    openSettings();
  };
}
function show(v: Film, sec = 0) {
  seen = [v.image, ...seen.filter((i) => i !== v.image)];
  store();
  modal(
    '<div class="still"><img src="' +
      pictures[v.image] +
      '" alt=""><span>' +
      timecode(sec) +
      ' / ' +
      v.duration +
      ' · Sample excerpt</span></div><div class="detail"><small>' +
      v.creator +
      '</small><h2>' +
      v.title +
      '</h2><p>' +
      (v.chapters.find((c) => c[0] === sec)?.[1] ||
        v.summary ||
        'An instrumental session without spoken captions.') +
      '</p><div class="pills">' +
      v.chapters
        .map(
          ([s]) =>
            '<button data-sec="' +
            s +
            '" class="' +
            (sec === s ? 'active' : '') +
            '">' +
            timecode(s) +
            '</button>',
        )
        .join('') +
      '</div></div>',
  );
  dlg
    .querySelectorAll<HTMLButtonElement>('[data-sec]')
    .forEach((b) => (b.onclick = () => show(v, Number(b.dataset.sec))));
}
function more(btn: HTMLElement, v: Film) {
  const off = saved.includes(v.image);
  popover.innerHTML =
    '<button id="savecard">' +
    icon(off ? Check : Bookmark, 18) +
    (off ? 'Remove from Saved' : 'Save for later') +
    '</button><button id="hidecard">' +
    icon(EyeOff, 18) +
    'Hide this video</button>';
  const r = btn.getBoundingClientRect();
  popover.hidden = false;
  popover.style.right = Math.max(12, innerWidth - r.right) + 'px';
  popover.style.top = Math.min(innerHeight - 116, r.bottom + 3) + 'px';
  q('#savecard').onclick = () => {
    saved = off ? saved.filter((id) => id !== v.image) : [v.image, ...saved];
    store();
    toast(off ? 'Removed from Saved' : 'Saved for later');
    if (page === 'Saved') draw();
  };
  q('#hidecard').onclick = () => {
    hidden.push(v.image);
    store();
    draw();
    toast('Video hidden. Reset the preview in settings to restore it.');
  };
}
const lettering: Record<string, string> = {
  desk3: '<span class="focus">LESS<span>.</span><br> BUT BETTER<span>.</span></span>',
  mount: '<span class="italy">T H E<br><strong>Dolomites</strong></span>',
  headphones: '<span class="cost">$60<span> vs </span>$350</span>',
  space: '<span class="beyond">BEYOND<br>EARTH</span>',
  japan: '<span class="kyoto">京都</span>',
  bread: '<span class="beyond">THE<br>CRUST</span>',
};
function draw() {
  const grid = q('.grid');
  grid.replaceChildren();
  q('#settings').classList.toggle('paused', !settings.enabled);
  document
    .querySelectorAll<HTMLElement>('[data-tab]')
    .forEach((b) => b.classList.toggle('active', b.dataset.tab === page));
  q('.filters').innerHTML = topics
    .map((t) => '<button class="' + (topic === t ? 'active' : '') + '">' + t + '</button>')
    .join('');
  q('.filters')
    .querySelectorAll('button')
    .forEach(
      (btn) =>
        (btn.onclick = () => {
          topic = btn.textContent || 'All';
          draw();
          window.scrollTo(0, 0);
        }),
    );
  const example = document.createElement('button');
  example.innerHTML = mark + 'Real example';
  example.className = 'real';
  example.onclick = realExample;
  q('.filters').append(example);
  const trail = q('#trail');
  trail.replaceChildren();
  if (page !== 'Home' || query) {
    const back = document.createElement('button');
    back.innerHTML = icon(ArrowLeft, 19);
    back.onclick = home;
    back.setAttribute('aria-label', 'Back to Home');
    trail.append(back, query ? 'Matching samples' : page);
  }
  let list = videos.filter(
    (v) =>
      !hidden.includes(v.image) &&
      (topic === 'All' || topic === v.topic) &&
      [v.title, v.creator, v.topic].join(' ').toLowerCase().includes(query.toLowerCase()),
  );
  if (page !== 'Home') {
    const order = page === 'Saved' ? saved : seen;
    list = list
      .filter((v) => order.includes(v.image))
      .sort((a, b) => order.indexOf(a.image) - order.indexOf(b.image));
  }
  if (!list.length) {
    grid.innerHTML =
      '<div class="empty">' +
      icon(page === 'History' ? Clock3 : ListVideo, 36) +
      '<h2>' +
      (query || topic !== 'All'
        ? 'No matching samples'
        : page === 'Saved'
          ? 'No saved videos yet'
          : page === 'History'
            ? 'No history yet'
            : 'No videos to show') +
      '</h2><p>' +
      (page === 'Saved'
        ? 'Use a video’s ⋮ menu to save it for later.'
        : page === 'History'
          ? 'Open a video or timestamp to add it here.'
          : 'Try another topic or reset the preview in settings.') +
      '</p><button>Back to Home</button></div>';
    q('.empty button').onclick = home;
  }
  for (const v of list) {
    const el = document.createElement('article');
    const avatar = pictures[v.avatar]
      ? '<img class="avatar" alt="" src="' + pictures[v.avatar] + '">'
      : '<div class="avatar ' + v.avatar + '">' + v.creator[0] + '</div>';
    el.innerHTML = `<button class="thumb ${v.image}" aria-label="Open sample, ${v.title}"><img src="${pictures[v.image]}" alt="">${lettering[v.image] || ''}<span class="duration">${v.duration}</span></button>
  <div class="info">${avatar}<div><button class="title">${v.title}</button><div class="author">${v.creator} ${icon(BadgeCheck, 14)}</div><span>${v.meta}</span></div>
   <button class="more" aria-label="Options for ${v.title}">${icon(EllipsisVertical, 21)}</button></div>`;
    el.querySelectorAll<HTMLButtonElement>('.thumb,.title').forEach((b) => (b.onclick = () => show(v)));
    const btn = el.querySelector<HTMLButtonElement>('.more')!;
    btn.onclick = (e) => {
      e.stopPropagation();
      more(btn, v);
    };
    if (settings.enabled && (!v.short || settings.shorts)) {
      const manual =
        settings.selection === 'manual' ||
        (settings.selection === 'smart' && skipReason(v.title, v.creator));
      const sample = () => cardNode('sampleVideo', stateOf(v), { onSeek: (s) => show(v, s) });
      if (manual && !requested.has(v.image)) {
        const button = cardNode(
          'sampleVideo',
          { kind: 'manual' },
          {
            onRequest: () => {
              requested.add(v.image);
              button.replaceWith(sample());
            },
          },
        );
        el.append(button);
      } else el.append(sample());
    }
    grid.append(el);
  }
}
function home() {
  page = 'Home';
  query = '';
  topic = 'All';
  q<HTMLInputElement>('input').value = '';
  window.scrollTo(0, 0);
  draw();
}
q('#logo').onclick = home;
q('#settings').onclick = openSettings;
q('.user').onclick = about;
q('#menu').onclick = () => document.body.classList.toggle('wide');
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(
  (b) =>
    (b.onclick = () => {
      const t = b.dataset.tab!;
      if (t === 'Settings') return openSettings();
      if (t === 'About') return about();
      home();
      page = t;
      draw();
    }),
);
q('form').onsubmit = (e) => {
  e.preventDefault();
  query = q<HTMLInputElement>('input').value.trim();
  topic = 'All';
  draw();
};
q<HTMLInputElement>('input').oninput = (e) => {
  if (!(e.target as HTMLInputElement).value && query) {
    query = '';
    draw();
  }
};
dlg.onclick = (e) => {
  if (e.target === dlg) dlg.close();
};
document.addEventListener('click', () => (popover.hidden = true));
window.addEventListener('scroll', () => (popover.hidden = true));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') popover.hidden = true;
});
draw();

if (location.hash === '#real') realExample();
