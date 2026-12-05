import '@fontsource-variable/archivo/wdth.css';
import './styles/base.css';
import './styles/board.css';

import { safeInitials } from './engine/initials';
import { localDay } from './engine/prng';
import { bestEver, subscribe, todayTop, type Entry } from './store';

const list = document.getElementById('lb-list') as HTMLOListElement;
const empty = document.getElementById('lb-empty') as HTMLElement;
const dateEl = document.getElementById('lb-date') as HTMLElement;
const bestInitials = document.getElementById('lb-best-initials') as HTMLElement;
const bestScore = document.getElementById('lb-best-score') as HTMLElement;
const bestMeta = document.getElementById('lb-best-meta') as HTMLElement;
const bestBox = document.querySelector('.lb-best') as HTMLElement;

const fmt = (n: number) => n.toLocaleString('en-US');
const known = new Set<string>();
let firstRender = true;
let lastKey = '';

function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
  return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

function row(e: Entry, rank: number): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'lb-row';
  if (rank === 1) li.classList.add('is-first');
  if (!firstRender && !known.has(e.id)) li.classList.add('is-new');

  const r = document.createElement('span');
  r.className = 'lb-rank wide num';
  r.textContent = String(rank);

  const ini = document.createElement('span');
  ini.className = 'lb-initials';
  for (const ch of safeInitials(e.initials)) {
    const tile = document.createElement('span');
    tile.className = 'lb-letter wide';
    tile.textContent = ch;
    ini.append(tile);
  }

  const score = document.createElement('span');
  score.className = 'lb-score wide num';
  score.textContent = fmt(e.score);

  const meta = document.createElement('span');
  meta.className = 'lb-meta';
  meta.textContent = `${e.archetype}, ${Math.round(e.accuracy * 100)}% best calls`;

  li.append(r, ini, score, meta);
  return li;
}

function render(): void {
  const day = localDay();
  const top = todayTop(day, 10);
  const ever = bestEver();
  const key = `${day}|${top.map((e) => e.id).join(',')}|${ever?.id ?? ''}`;
  if (key === lastKey) return;
  lastKey = key;

  dateEl.textContent = dayLabel(day);
  list.replaceChildren(...top.map((e, i) => row(e, i + 1)));
  empty.hidden = top.length > 0;
  list.hidden = top.length === 0;
  for (const e of top) known.add(e.id);

  if (ever) {
    bestBox.hidden = false;
    bestInitials.textContent = safeInitials(ever.initials);
    bestScore.textContent = fmt(ever.score);
    bestMeta.textContent = `${ever.archetype}, ${dayLabel(ever.day)}`;
  } else {
    bestBox.hidden = true;
  }
  firstRender = false;
}

render();
subscribe(render);
// Roll over to the new day's board at midnight without a reload.
window.setInterval(render, 30_000);
