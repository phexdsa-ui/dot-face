// The live menu: hot switches along the top, group tabs at the bottom that
// open a sheet of tiles, see-through bars above the tabs and a status line.
// It knows nothing about what its items do: a page describes them and feeds
// their state back.
//
//   const menu = createLiveMenu({
//     parent,  // default document.body (parts fixed to the window); else laid out inside parent
//     items: { camera: { icon: 'camera', label: 'Camera', kind: 'toggle', run() {} }, ... },
//     hot: ['camera', ...],                  // the top row, in order
//     groups: [{ id: 'you', icon: 'you', label: 'You', items: ['camera', ...] }, ...],
//     bars: [{ id, icon, label, min, max, step, input(v), change(v) }, ...],  // bottom up
//   });
//   menu.set('camera', { on, busy, hidden, disabled, dim, icon, label, color });  // any subset
//     dim: dimmed, for an item that waits for something (still works)
//     warn: yellow, for an item whose next tap does something to think about
//   menu.choices('view', [{ value, icon, label, color }, ...], current);
//   menu.bar('dots', { value, text, hidden });
//   menu.status('text', { hold });  // fades after 4 seconds unless held; '' clears
//   menu.open('you'); menu.opened; menu.open(null); menu.dispose();
//
// Kinds: 'action' (tap calls run()), 'toggle' (run(); lit while on),
// 'choice' (one tile per choice; run(value); in the hot row a tap runs
// run(next, { hot: true }) with the next value, or the first entry when the
// current value is not in the list), 'file' (a picker with the item's accept; run(file) only when
// a file was chosen).
//
// The hot row carries dotface-keep, so it stays in fullscreen
// (fullscreen-button.js); there it rests dimmed and is fully shown while
// pressed and for 2 seconds after a tap. The status line stays in fullscreen
// too while it has something to say, just below the hot row; the sheets,
// bars and tabs hide there. Esc closes an open, shown sheet, gives the focus
// back to its tab and goes no further; otherwise the menu leaves the key
// alone. Opening a sheet with its tab moves the focus to its first tile.
// A tap on the open tab, on another tab or outside the menu closes the
// sheet; a tap on a hot switch or a bar leaves it open. The clean state
// (dotface-clean on <html>) closes the open sheet.
//
// The status line is a live region: it stays in the page and is emptied,
// so screen readers announce each text; empty, it takes no room. A bar's
// text is also its aria-valuetext.

import { MENU_ICONS, MENU_SOLID } from './live-icons.js';

const MENU_STATUS_MS = 4000;
const MENU_WAKE_MS = 2000;
const MENU_STYLE_ID = 'live-menu-style';
const MENU_STYLE = `
.menu-hot, .menu-dock { position: fixed; z-index: 5; pointer-events: none; font: 11px system-ui, sans-serif; color: #cde; }
.menu-local { position: absolute; }
.menu-hot { top: 0; left: 0; right: 0; margin: 0 auto; max-width: 480px; box-sizing: border-box;
  display: flex; justify-content: space-between; gap: 6px;
  padding: max(8px, env(safe-area-inset-top)) 10px 8px; }
.menu-dock { top: 64px; bottom: 0; left: 0; right: 0; display: flex; flex-direction: column; justify-content: flex-end;
  align-items: center; gap: 6px; padding-bottom: env(safe-area-inset-bottom); }
.menu-dock > * { pointer-events: auto; width: calc(100% - 16px); max-width: 480px; box-sizing: border-box; }
.menu-hot button, .menu-dock button { pointer-events: auto; font: inherit; color: inherit; cursor: pointer;
  border: 1px solid #6af6; background: #0b1626cc; padding: 0; transition: background .15s, box-shadow .15s;
  touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
.menu-hot button > *, .menu-dock button > * { pointer-events: none; } /* repainted on every set: the button keeps the finger */
.menu-hot button { width: 44px; height: 44px; flex: none; border-radius: 50%; display: grid; place-items: center; }
.menu-hot svg { width: 22px; height: 22px; }
.menu-dock svg, .menu-hot svg { fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.menu-dock svg.menu-solid, .menu-hot svg.menu-solid { fill: currentColor; }
.menu-hot [aria-pressed=true], .menu-dock [aria-pressed=true], .menu-tabs [aria-expanded=true] {
  background: #6af; border-color: #9cf; color: #012; box-shadow: 0 0 12px #6af9; }
.menu-hot .menu-warn, .menu-dock .menu-warn { background: #fc3; border-color: #fe9; color: #210; box-shadow: 0 0 12px #fc39; }
.menu-hot button:disabled, .menu-dock button:disabled { opacity: .35; cursor: default; }
.menu-hot button:focus-visible, .menu-dock button:focus-visible, .menu-bar input:focus-visible { outline: 2px solid #9cf; outline-offset: 2px; }
.menu-hot .menu-dim, .menu-dock .menu-dim { opacity: .5; }
.menu-busy { animation: menu-pulse .8s ease-in-out infinite alternate; }
@keyframes menu-pulse { from { box-shadow: 0 0 0 0 #6af0; } to { box-shadow: 0 0 0 5px #6af9; border-color: #9cf; } }
.menu-swatch { width: 22px; height: 22px; border-radius: 50%; border: 1px solid #fff5; box-sizing: border-box; }
[aria-pressed=true] > .menu-swatch { border: 2px solid #012; box-shadow: 0 0 0 1px #cde; }
.menu-hot [hidden], .menu-dock [hidden] { display: none !important; }

.menu-sheet { flex: 0 1 auto; min-height: 0; overflow-y: auto; padding: 8px; border-radius: 14px;
  background: #0b1626e6; border: 1px solid #6af5; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
.menu-sheet h2 { margin: 0 0 6px 4px; font: inherit; font-size: 10px; text-transform: uppercase; letter-spacing: .1em; color: #9bd; }
.menu-sheet h3 { margin: 8px 0 4px 4px; font: inherit; font-size: 10px; color: #9bd; }
.menu-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(60px, 1fr)); gap: 6px; }
.menu-tiles button { min-height: 60px; border-radius: 10px; display: grid; grid-template-rows: 26px auto;
  justify-items: center; align-content: center; gap: 3px; padding: 6px 2px; }
.menu-dock svg { width: 24px; height: 24px; }
.menu-tiles svg { align-self: center; }
.menu-tiles .menu-swatch { align-self: center; }
.menu-label { font-size: 10px; line-height: 1.2; text-align: center; overflow-wrap: anywhere; }

.menu-status { flex: none; padding: 6px 10px; border-radius: 8px; background: #000c; text-align: center;
  white-space: normal; overflow-wrap: anywhere; font-size: 12px; }
.menu-status:empty { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); }
.menu-fade { animation: menu-fade ${MENU_STATUS_MS}ms linear forwards; }
@keyframes menu-fade { 0%, 85% { opacity: 1; } 100% { opacity: 0; } }

.menu-bar { flex: none; display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 10px; border-radius: 22px;
  background: #ffffff14; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
.menu-bar svg { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.75;
  stroke-linecap: round; stroke-linejoin: round; }
.menu-bar input { flex: 1; min-width: 0; height: 44px; margin: 0; background: none; -webkit-appearance: none; appearance: none; cursor: pointer; touch-action: none; }
.menu-bar input::-webkit-slider-runnable-track { height: 3px; border-radius: 2px; background: #cde5; }
.menu-bar input::-moz-range-track { height: 3px; border-radius: 2px; background: #cde5; }
.menu-bar input::-webkit-slider-thumb { -webkit-appearance: none; width: 28px; height: 28px; margin-top: -12.5px;
  border-radius: 50%; background: #6af; border: 0; box-shadow: 0 0 8px #6afa; }
.menu-bar input::-moz-range-thumb { width: 28px; height: 28px; border-radius: 50%; background: #6af; border: 0; box-shadow: 0 0 8px #6afa; }
.menu-bar span { flex: none; min-width: 3.5em; text-align: right; font-variant-numeric: tabular-nums; }

.menu-tabs { flex: none; display: flex; justify-content: space-around; padding: 4px 0 6px; border-radius: 14px 14px 0 0; background: #000c; }
.menu-tabs button { width: 64px; min-height: 48px; border-radius: 12px; border-color: transparent; background: none;
  display: grid; justify-items: center; align-content: center; gap: 2px; }

html.dotface-clean .menu-dock { justify-content: flex-start; }
html.dotface-clean .menu-dock > :not(.menu-status) { display: none !important; }
html.dotface-clean .menu-hot button { opacity: .35; }
html.dotface-clean .menu-hot.menu-awake button, html.dotface-clean .menu-hot button:focus-visible { opacity: 1; }
`;
let MENU_COUNT = 0; // live menus sharing the style

const el = (tag, cls, parent) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent?.append(e);
  return e;
};

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  if (MENU_SOLID.has(name)) svg.classList.add('menu-solid');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', MENU_ICONS[name] ?? '');
  svg.append(path);
  return svg;
}

// Fills a button: a colour swatch or an icon, and the label under it for tiles.
function paint(button, { icon: name, color, label }, withLabel) {
  button.title = label;
  button.setAttribute('aria-label', label);
  const look = color ? el('span', 'menu-swatch') : icon(name);
  if (color) look.style.background = color;
  button.replaceChildren(look);
  if (withLabel) el('span', 'menu-label', button).textContent = label;
}

export function createLiveMenu({ parent = document.body, items, hot = [], groups = [], bars = [] }) {
  if (!MENU_COUNT++) {
    const style = el('style', '', document.head);
    style.id = MENU_STYLE_ID;
    style.textContent = MENU_STYLE;
  }
  const local = parent !== document.body;
  const oldPosition = parent.style.position;
  if (local && getComputedStyle(parent).position === 'static') parent.style.position = 'relative';

  const hotRow = el('div', 'menu-hot dotface-keep', parent);
  const dock = el('div', 'menu-dock dotface-keep', parent); // kept for the status line; the clean state hides the rest
  if (local) { hotRow.classList.add('menu-local'); dock.classList.add('menu-local'); }

  const state = {};   // id -> { on, busy, hidden, disabled, icon, label, color }
  const places = {};  // id -> [{ button, withLabel }]: every button that shows the item
  const lists = {};   // choice id -> { list, current, grids: [element], sections: [element] }
  const files = {};   // file id -> its hidden input
  for (const [id, item] of Object.entries(items)) {
    state[id] = { icon: item.icon, label: item.label };
    places[id] = [];
    if (item.kind === 'choice') lists[id] = { list: [], current: undefined, grids: [], sections: [] };
    if (item.kind === 'file') {
      const input = el('input', '', dock);
      input.type = 'file';
      input.hidden = true;
      if (item.accept) input.accept = item.accept;
      input.onchange = () => { const file = input.files?.[0]; input.value = ''; if (file) item.run(file); };
      files[id] = input;
    }
  }

  function tap(id) {
    const item = items[id];
    if (item.kind === 'file') return files[id].click();
    if (item.kind !== 'choice') return item.run();
    const { list, current } = lists[id];
    if (!list.length) return;
    const at = list.findIndex((c) => c.value === current);
    item.run(list[(at + 1) % list.length].value, { hot: true });
  }

  function place(id, holder, withLabel) {
    const button = el('button', '', holder);
    button.type = 'button';
    button.onclick = () => tap(id);
    places[id].push({ button, withLabel });
    return button;
  }

  // The hot switches.
  let wakeTimer = 0;
  const sleepSoon = () => {
    clearTimeout(wakeTimer);
    wakeTimer = setTimeout(() => hotRow.classList.remove('menu-awake'), MENU_WAKE_MS);
  };
  hotRow.onpointerdown = () => { clearTimeout(wakeTimer); hotRow.classList.add('menu-awake'); };
  hotRow.onpointerup = hotRow.onpointercancel = sleepSoon;
  hotRow.addEventListener('click', () => { hotRow.classList.add('menu-awake'); sleepSoon(); });
  for (const id of hot) place(id, hotRow, false);

  // Sheets and tabs, bars between them.
  const sheets = {};
  for (const group of groups) {
    const sheet = el('div', 'menu-sheet', dock);
    sheet.hidden = true;
    sheet.setAttribute('role', 'group');
    sheet.setAttribute('aria-label', group.label);
    el('h2', '', sheet).textContent = group.label;
    let tiles = null; // consecutive plain items share one grid
    for (const id of group.items) {
      if (items[id].kind === 'choice') {
        const section = el('div', '', sheet);
        el('h3', '', section).textContent = items[id].label;
        lists[id].sections.push(section);
        lists[id].grids.push(el('div', 'menu-tiles menu-choices', section));
        tiles = null;
      } else {
        tiles ??= el('div', 'menu-tiles', sheet);
        place(id, tiles, true);
      }
    }
    sheets[group.id] = sheet;
  }
  const statusLine = el('div', 'menu-status', dock);
  statusLine.setAttribute('role', 'status');
  const barRows = {};
  for (const b of [...bars].reverse()) { // given bottom up, laid out top down
    const row = el('div', 'menu-bar', dock);
    row.title = b.label;
    row.append(icon(b.icon));
    const range = el('input', '', row);
    Object.assign(range, { type: 'range', min: b.min, max: b.max, step: b.step ?? 'any' });
    range.setAttribute('aria-label', b.label);
    range.oninput = () => b.input?.(Number(range.value));
    range.onchange = () => b.change?.(Number(range.value));
    barRows[b.id] = { row, range, text: el('span', '', row) };
  }
  const tabRow = el('div', 'menu-tabs', dock);
  const tabs = {};
  for (const group of groups) {
    const tab = el('button', '', tabRow);
    tab.type = 'button';
    paint(tab, group, true);
    tab.setAttribute('aria-expanded', 'false');
    tab.onclick = () => {
      open(opened === group.id ? null : group.id);
      if (opened) [...sheets[opened].querySelectorAll('button')].find((b) => !b.disabled && !b.closest('[hidden]'))?.focus();
    };
    tabs[group.id] = tab;
  }

  function show(id) {
    const s = state[id];
    for (const { button, withLabel } of places[id]) {
      if (items[id].kind === 'choice') {
        const now = lists[id].list.find((c) => c.value === lists[id].current);
        paint(button, { icon: now?.icon ?? s.icon, color: now?.color, label: s.label }, withLabel);
        if (now) button.setAttribute('aria-label', button.title = `${s.label}: ${now.label}`);
      } else {
        paint(button, { icon: s.icon, label: s.label }, withLabel);
        if (s.color) button.firstChild.style.color = s.color; // outside a choice, colour tints the icon
      }
      if (items[id].kind === 'toggle') button.setAttribute('aria-pressed', String(!!s.on));
      button.hidden = !!s.hidden;
      button.disabled = !!s.disabled;
      button.classList.toggle('menu-busy', !!s.busy);
      button.classList.toggle('menu-dim', !!s.dim);
      button.classList.toggle('menu-warn', !!s.warn);
    }
    for (const section of lists[id]?.sections ?? []) section.hidden = !!s.hidden;
    for (const grid of lists[id]?.grids ?? []) {
      for (const b of grid.children) {
        b.disabled = !!s.disabled;
        b.classList.toggle('menu-busy', !!s.busy);
        b.classList.toggle('menu-dim', !!s.dim);
      }
    }
  }

  function set(id, patch) {
    Object.assign(state[id], patch);
    show(id);
  }

  function choices(id, list, current) {
    const old = lists[id].list;
    Object.assign(lists[id], { list, current });
    for (const grid of lists[id].grids) {
      const focused = old[[...grid.children].indexOf(document.activeElement)]; // kept for keyboard users
      grid.replaceChildren();
      for (const choice of list) {
        const b = el('button', '', grid);
        b.type = 'button';
        paint(b, choice, true);
        b.setAttribute('aria-pressed', String(choice.value === current));
        b.onclick = () => items[id].run(choice.value);
        if (focused && focused.value === choice.value) b.focus();
      }
    }
    show(id);
  }

  function bar(id, { value, text, hidden } = {}) {
    const b = barRows[id];
    if (value !== undefined) b.range.value = value;
    if (text !== undefined) { b.text.textContent = text; b.range.setAttribute('aria-valuetext', text); }
    if (hidden !== undefined) b.row.hidden = hidden;
  }

  let statusTimer = 0;
  function status(text, { hold = false } = {}) {
    clearTimeout(statusTimer);
    statusLine.textContent = text;
    statusLine.classList.remove('menu-fade');
    if (!text || hold) return;
    void statusLine.offsetWidth; // restart the fade
    statusLine.classList.add('menu-fade');
    statusTimer = setTimeout(() => { statusLine.textContent = ''; }, MENU_STATUS_MS);
  }

  let opened = null;
  function open(groupId) {
    opened = sheets[groupId] ? groupId : null;
    for (const [gid, sheet] of Object.entries(sheets)) {
      sheet.hidden = gid !== opened;
      tabs[gid].setAttribute('aria-expanded', String(gid === opened));
    }
  }

  const onKey = (e) => {
    if (e.key !== 'Escape' || opened === null || !(sheets[opened].checkVisibility?.() ?? true)) return; // Safari before 17.4 lacks it
    const tab = tabs[opened];
    open(null);
    tab.focus();
    e.preventDefault();
    e.stopImmediatePropagation(); // the sheet took the key: fullscreen stays
  };
  const onDown = (e) => { // the tabs close or switch on their own click
    if (opened !== null && !hotRow.contains(e.target) && !dock.contains(e.target)) open(null);
  };
  addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onDown, true);
  const clean = new MutationObserver(() => {
    if (document.documentElement.classList.contains('dotface-clean')) open(null);
  });
  clean.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  for (const id of Object.keys(items)) show(id);

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    clean.disconnect();
    removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onDown, true);
    clearTimeout(statusTimer);
    clearTimeout(wakeTimer);
    hotRow.remove();
    dock.remove();
    parent.style.position = oldPosition;
    if (!--MENU_COUNT) document.getElementById(MENU_STYLE_ID)?.remove();
  }

  return { set, choices, bar, status, open, get opened() { return opened; }, dispose };
}
