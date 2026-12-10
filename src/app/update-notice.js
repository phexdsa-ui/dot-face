// ⬇️ A newer Pointella: the floater says so in a speech bubble (app only).
//
// The app checks the repo's "app" release now and then (Updater.check in
// android/.../Updater.java, from OverlayService) and tells the page through
// dotface.update({ latest, mine }) (versionCodes; builds are versionCode - 10000).
// When latest is newer the face looks up and a comic bubble at the top of
// the face says "A new Pointella is out (build N). Tap here to update":
//   tap on the bubble   Android.update() (Settings › Update: download, install)
//   × in its corner      not for this build again (a newer one asks again)
//   left alone           it goes after a while; the next check shows it again
// It waits while the menu, a game or game mode is on (then taps are not the
// page's): retry() then shows it once that is over, if it was held back.
//
//   const notice = createUpdateNotice({ el, app, busy: () => bool, react: () => {} });
//   notice.receive({ latest, mine });  notice.retry();  notice.shown;  notice.pending

export const BUILD_OFFSET = 10000; // versionCode = build + 10000 (fresh repo, 2026-12-08)
export const SKIP_KEY = 'pointella:update:skip'; // the build the person said × to
const SHOW_MS = 15000;
export const NARROW_PX = 200; // a face window narrower than this gets the short words

export const buildOf = (code) => Math.max(0, Number(code) - BUILD_OFFSET);

export function createUpdateNotice({ el, app = globalThis.Android, busy = () => false, react = () => {}, ms = SHOW_MS } = {}) {
  let latest = 0;
  let mine = 0;
  let timer = 0;
  let shown = false;
  let missed = false; // held back while busy: retry() shows it

  const skipped = () => { try { return Number(localStorage.getItem(SKIP_KEY)) || 0; } catch { return 0; } };
  const pending = () => latest > mine && mine > 0 && latest !== skipped();

  el.innerHTML = '<span class="ub-text"></span><button type="button" class="ub-x" aria-label="Not now">×</button>';
  el.setAttribute('role', 'status');
  const text = el.querySelector('.ub-text');
  const x = el.querySelector('.ub-x');

  function hide() {
    clearTimeout(timer);
    shown = false;
    el.classList.remove('show');
  }

  function show() {
    if (!pending()) return false;
    if (busy()) { missed = true; return false; }
    missed = false;
    // A small face (narrow window) gets the short words, so the bubble stays
    // inside the window instead of a column of single words cut off below.
    const narrow = (el.parentElement?.clientWidth || innerWidth) < NARROW_PX;
    el.classList.toggle('narrow', narrow);
    text.innerHTML = narrow
      ? `<b>New build ${buildOf(latest)}</b> · tap`
      : `<b>A new Pointella is out</b> (build ${buildOf(latest)}). Tap here to update`;
    el.classList.add('show');
    if (!shown) react();
    shown = true;
    clearTimeout(timer);
    if (ms > 0) timer = setTimeout(hide, ms);
    return true;
  }

  // Taps: the bubble's own, never the face's kick or the menu's close.
  const stop = (e) => e.stopPropagation();
  el.addEventListener('pointerdown', stop);
  el.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    if (!shown) return;
    if (e.target.closest('.ub-x')) {
      try { localStorage.setItem(SKIP_KEY, String(latest)); } catch { /* no storage */ }
      hide();
      return;
    }
    hide();
    app?.update?.();
  });
  x.addEventListener('click', stop);

  return {
    receive(message) {
      latest = Number(message?.latest) || 0;
      mine = Number(message?.mine) || 0;
      if (pending()) show(); else hide();
    },
    retry() { return missed ? show() : false; },
    hide,
    get shown() { return shown; },
    get pending() { return pending(); },
    get text() { return text.textContent; },
  };
}
