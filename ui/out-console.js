// A tidy view of a test page's <pre id="out"> log, for small screens.
//
// test-errors.js loads this on every page that has #out; pages need no change.
// #out itself is left alone and keeps the whole log (the index page's "Run"
// and headless runs read its text); it is only hidden from view. In its place
// the page shows a panel with:
//   - a summary line: how many checks passed and failed, or the last line,
//   - the last MAX_LINES lines in a scroll box (earlier failures stay listed),
//     with "show all" to see every line,
//   - a close button that folds it into a small tab; tap the tab to open it.
// The panel takes #out's place, position and look, and hides when the page
// hides #out. Add ?rawout to a page's address to see the plain #out instead.

const MAX_LINES = 40;     // lines shown before "show all"
const MAX_HEIGHT = '45vh'; // tallest the scroll box gets
const COPY = ['position', 'left', 'top', 'right', 'bottom', 'zIndex', 'maxWidth', 'margin',
  'font', 'color', 'opacity'];

const CSS = `
.outcon-src { display: none !important; }
.outcon { box-sizing: border-box; padding: 0; pointer-events: auto; border-radius: 4px; }
.outcon[hidden] { display: none; }
.outcon-head { display: flex; align-items: center; gap: 6px; padding: 3px 4px 3px 6px; cursor: default; }
.outcon-sum { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.outcon-sum .ok { color: #6d6; } .outcon-sum .bad { color: #f66; font-weight: bold; }
.outcon-head button { font: inherit; color: inherit; background: #8884; border: 0; border-radius: 3px;
  padding: 2px 7px; cursor: pointer; }
.outcon-body { position: static; margin: 0; padding: 2px 6px 6px; background: none; overflow: auto; white-space: pre-wrap; word-break: break-word;
  font: inherit; color: inherit; overscroll-behavior: contain; }
.outcon-body .bad { color: #f66; }
.outcon-body .more { opacity: 0.6; font-style: italic; }
.outcon.closed .outcon-body, .outcon.closed .outcon-all { display: none; }
.outcon.closed { cursor: pointer; }
`;

const FAIL = /^FAIL\b/;
const OK = /^ok\b/;

function summary(lines) {
  const ok = lines.filter((l) => OK.test(l)).length;
  const bad = lines.filter((l) => FAIL.test(l)).length;
  const last = lines[lines.length - 1] ?? '';
  const parts = [];
  if (ok || bad) {
    parts.push(`<span class="ok">${ok} ok</span>`);
    parts.push(bad ? `<span class="bad">${bad} failed</span>` : '0 failed');
  }
  // the page's own closing line ("12 checks, all passed") or, with no
  // ok/FAIL lines, whatever it says last
  if (last && (!(ok || bad) || !OK.test(last) && !FAIL.test(last))) parts.push(esc(last));
  return parts.join(' · ') || 'log';
}

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function lineHtml(l) {
  return FAIL.test(l) ? `<span class="bad">${esc(l)}</span>` : esc(l);
}

// Waits until the page has written its log (not empty, not "running..."), so
// that pages which check their own layout or DOM are not disturbed mid-run.
export function mountOutConsole(out = document.getElementById('out')) {
  if (!out || out.dataset.outcon || new URLSearchParams(location.search).has('rawout')) return;
  out.dataset.outcon = 'waiting';
  const ready = () => {
    const t = out.textContent.trim();
    return t && !/^running/i.test(t);
  };
  if (ready()) { build(out); return; }
  const watch = new MutationObserver(() => {
    if (!ready()) return;
    watch.disconnect();
    build(out);
  });
  watch.observe(out, { childList: true, characterData: true, subtree: true });
}

function build(out) {
  out.dataset.outcon = 'on';

  if (!document.getElementById('outcon-css')) {
    const style = document.createElement('style');
    style.id = 'outcon-css';
    style.textContent = CSS;
    document.head.append(style);
  }

  const key = 'outcon-closed:' + location.pathname;
  let closed = false, showAll = false;
  try { closed = localStorage.getItem(key) === '1'; } catch {}

  const panel = document.createElement('div');
  panel.className = 'outcon';
  panel.innerHTML = `<div class="outcon-head"><span class="outcon-sum"></span>` +
    `<button class="outcon-all" type="button"></button>` +
    `<button class="outcon-x" type="button"></button></div><div class="outcon-body"></div>`;
  const sum = panel.querySelector('.outcon-sum');
  const allBtn = panel.querySelector('.outcon-all');
  const xBtn = panel.querySelector('.outcon-x');
  const body = panel.querySelector('.outcon-body');
  body.style.maxHeight = MAX_HEIGHT;
  out.before(panel);
  out.classList.add('outcon-src');

  // look and place like #out did (computed style still works while hidden)
  function copyLook() {
    const cs = getComputedStyle(out);
    for (const p of COPY) panel.style[p] = cs[p];
    const bg = cs.backgroundColor;
    const floating = cs.position === 'fixed' || cs.position === 'absolute';
    const alpha = +(/rgba\(.*,\s*([\d.]+)\)$/.exec(bg)?.[1] ?? 1);
    // a floating log gets a dark backing so the face and other text don't show through
    panel.style.background = floating && alpha < 0.8 ? '#000d' : bg;
    if (floating) {
      // a floating log must not run off the screen
      panel.style.maxWidth = cs.maxWidth !== 'none' ? cs.maxWidth : 'calc(100% - 16px)';
    }
    panel.hidden = out.hidden || out.style.display === 'none';
  }

  let lastText = null;
  function render() {
    copyLook();
    const text = out.textContent;
    panel.classList.toggle('closed', closed);
    xBtn.textContent = closed ? '▸' : '✕';
    xBtn.title = closed ? 'Open the log' : 'Close the log';
    if (text === lastText && !render.force) return;
    render.force = false;
    lastText = text;
    const lines = text.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l, i, a) => l || (i && a[i - 1]));
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    const filled = lines.filter(Boolean);
    sum.innerHTML = summary(filled);
    sum.title = filled[filled.length - 1] ?? '';
    const cut = !showAll && lines.length > MAX_LINES ? lines.length - MAX_LINES : 0;
    allBtn.hidden = lines.length <= MAX_LINES;
    allBtn.textContent = showAll ? 'last ' + MAX_LINES : 'all ' + lines.length;
    let html = '';
    if (cut) {
      const earlierFails = lines.slice(0, cut).filter((l) => FAIL.test(l));
      html += `<span class="more">… ${cut} earlier lines hidden` +
        (earlierFails.length ? `, failures among them:` : '') + `</span>\n`;
      for (const l of earlierFails) html += lineHtml(l) + '\n';
      if (earlierFails.length) html += `<span class="more">…</span>\n`;
    }
    const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 8;
    body.innerHTML = html + lines.slice(cut).map(lineHtml).join('\n');
    if (atEnd || cut) body.scrollTop = body.scrollHeight; // follow new lines
  }

  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
  };
  new MutationObserver(later).observe(out, {
    childList: true, characterData: true, subtree: true, attributes: true,
  });

  xBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closed = !closed;
    try { localStorage.setItem(key, closed ? '1' : '0'); } catch {}
    render();
  });
  panel.querySelector('.outcon-head').addEventListener('click', () => {
    if (!closed) return;
    closed = false;
    try { localStorage.setItem(key, '0'); } catch {}
    render();
  });
  allBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showAll = !showAll;
    render.force = true;
    render();
  });
  // keep drags and taps on the log from reaching the page under it
  for (const t of ['pointerdown', 'touchstart', 'wheel']) {
    panel.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  }

  render();
}
