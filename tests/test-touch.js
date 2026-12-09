// Shared helpers for the test pages that play the floater and its games with
// simulated touches (test-floater.html, test-games.html). Not a test page.
//
//   const t = createChecks(out)       check(label, ok), section(name), done()
//   await wait(ms), await until(fn, ms)
//   tap(el, { win, hold })            pointerdown, then pointerup, in the middle of el
//   drag(el, from, to, { win })       pointerdown at from, a few moves, pointerup at to
//   safeCapture(win)                  setPointerCapture with a made-up pointer must not throw
//   await openOverlay({ query, app }) the floater page in a frame; app: a fake Android bridge
//   frameErrors(frame)                errors the framed page showed or caught
//   keepStorage()                     puts localStorage back as it was: call the result at the end
//   seeded(n)                         a repeatable Math.random

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Waits until fn() is true (checked every 50 ms), at most ms; returns the last fn().
export async function until(fn, ms = 3000) {
  const end = performance.now() + ms;
  let v = false;
  while (performance.now() < end) {
    try { v = fn(); } catch { v = false; }
    if (v) return v;
    await wait(50);
  }
  try { return fn(); } catch { return false; }
}

// The log of a test page: "running…" while it runs (the index waits for
// that to change), then every check and a summary line it can judge.
export function createChecks(out) {
  const lines = [];
  let failed = 0;
  let count = 0;
  const show = () => { out.textContent = `running… ${count} checks so far\n\n${lines.join('\n')}`; };
  return {
    check(label, ok, detail = '') {
      count++;
      if (!ok) failed++;
      lines.push(`${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail ? ` (${detail})` : ''}`);
      show();
      return !!ok;
    },
    section(name) { lines.push('', `---- ${name} ----`); show(); },
    note(text) { lines.push(`     ${text}`); show(); },
    done() {
      lines.push('', failed ? `${count} checks, ${failed} FAILED` : `${count} checks, all passed`);
      out.textContent = lines.join('\n');
      out.classList.add('done');
      return failed;
    },
  };
}

// A touch's events, as a finger makes them, in the middle of el (or at x, y).
function fire(win, el, type, x, y) {
  const P = win.PointerEvent ?? PointerEvent;
  el.dispatchEvent(new P(type, {
    bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y,
    pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
  }));
}
const middle = (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

export async function tap(el, { win = el.ownerDocument.defaultView, hold = 0, at = null } = {}) {
  const { x, y } = at ?? middle(el);
  fire(win, el, 'pointerdown', x, y);
  await wait(hold || 30);
  fire(win, el, 'pointerup', x, y);
  fire(win, el, 'click', x, y);
}

export async function drag(el, from, to, { win = el.ownerDocument.defaultView, steps = 6, ms = 120 } = {}) {
  fire(win, el, 'pointerdown', from.x, from.y);
  for (let i = 1; i <= steps; i++) {
    await wait(ms / steps);
    fire(win, el, 'pointermove', from.x + (to.x - from.x) * (i / steps), from.y + (to.y - from.y) * (i / steps));
  }
  fire(win, el, 'pointerup', to.x, to.y);
}

// Made-up touches have no real pointer: capturing one throws. The games
// capture on pointerdown; here that is let go quietly.
export function safeCapture(win = window) {
  const proto = win.Element.prototype;
  for (const name of ['setPointerCapture', 'releasePointerCapture']) {
    const real = proto[name];
    if (!real || real.safe) continue;
    const safe = function (id) { try { return real.call(this, id); } catch { return undefined; } };
    safe.safe = true;
    proto[name] = safe;
  }
}

export function keepStorage() {
  const kept = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); kept[k] = localStorage.getItem(k); } } catch { /* none */ }
  return () => {
    try {
      localStorage.clear();
      for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, v);
    } catch { /* private mode */ }
  };
}

export function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The floater page (overlay.html) in a frame of a phone's size.
//   query: its address settings ('?idle=0&dots=4000'); only without app
//   app:   an object standing in for the Android app's window.Android. The
//          page reads it as it starts, so it is put in before the page's own
//          scripts (the page is loaded as srcdoc, with its folder as base).
export async function openOverlay({ query = '', app = null, width = 360, height = 640, parent = document.body } = {}) {
  const frame = document.createElement('iframe');
  Object.assign(frame.style, { width: `${width}px`, height: `${height}px`, border: '1px solid #345', display: 'block', margin: '8px 0' });
  frame.allow = 'autoplay';
  const root = new URL('../', import.meta.url).href;
  if (app) {
    const html = await (await fetch(`${root}overlay.html`, { cache: 'no-store' })).text();
    window.fakeApp = app;
    const head = `<base href="${root}"><script>window.Android = parent.fakeApp; window.caught = [];
      addEventListener('error', (e) => caught.push(String(e.message || e.error)));
      addEventListener('unhandledrejection', (e) => caught.push(String(e.reason?.message ?? e.reason)));</script>`;
    frame.srcdoc = html.replace(/^(<!doctype html>)?/i, (m) => `${m}${head}`);
  } else {
    frame.src = `${root}overlay.html${query}`;
  }
  parent.append(frame);
  await until(() => frame.contentWindow?.dotface && frame.contentDocument.readyState === 'complete', 15000);
  await wait(400);
  return frame;
}

// What went wrong in a framed page: test-errors.js's red box, and what the
// fake-app page caught.
export function frameErrors(frame) {
  let doc;
  try { doc = frame.contentDocument; } catch { return ['the frame cannot be read'] }
  if (!doc) return [];
  const box = [...doc.querySelectorAll('pre')].find((p) => p.textContent.startsWith('ERROR'));
  return [...(frame.contentWindow.caught ?? []), ...(box ? [box.textContent.split('\n').filter(Boolean).slice(1, 3).join(' ')] : [])];
}
