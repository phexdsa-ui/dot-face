// Shows load and script errors on the page itself, for browsers without a
// console (phones). Include it as a plain script before the page's module:
//   <script src="test-errors.js"></script>
// Plain script on purpose: it must run even when a module fails to load.
//
// On pages with a <pre id="out"> log it also loads ui/out-console.js, which
// shows the log in a short scroll box with a summary and a close button.
//
// It also catches a page that hangs without an error: if the page has not
// finished loading after STALL_AFTER seconds, it fetches the page's modules
// and everything they import, one by one, and reports any file that fails
// or never answers. A page that was only slow loses the box once it loads.
// Errors also go to the app, if there is one: Android.pageError(text) (the
// floater) or PointellaErrors.pageError(text) (the floater's spot marker).

(function () {
  const HERE = document.currentScript?.src || location.href;
  // seconds before a page that is still loading counts as stuck (data-stall on the script tag: tests)
  const STALL_AFTER = Number(document.currentScript?.dataset.stall) || 8;
  const FILE_TIMEOUT = 6; // seconds to wait for one file while checking
  let box = null;
  let real = false; // an error, not only a slow load
  const seen = new Set();

  // stall: only the slow-load notes; they go again once the page has loaded
  // (a phone busy with a game can take more than STALL_AFTER s: Phex saw the
  // box stay over the floater with nothing wrong).
  function show(text, stall = false) {
    if (seen.has(text)) return;
    seen.add(text);
    if (!stall) {
      real = true;
      // The app (or the floater's marker) gets it too: a small window cuts the box off.
      try { (window.Android?.pageError ? window.Android : window.PointellaErrors)?.pageError?.(text); } catch { /* no app */ }
      // A page with its own way to say it (the floater's red speech bubble, src/app/oops.js).
      if (typeof window.pageErrorBubble === 'function') { window.pageErrorBubble(text); return; }
    }
    if (!box) {
      box = document.createElement('pre');
      box.dataset.testErrors = '';
      box.style.cssText =
        'position:fixed;left:0;right:0;top:0;z-index:99999;margin:0;padding:8px;' +
        'max-height:60vh;overflow:auto;white-space:pre-wrap;word-break:break-word;' +
        'font:12px monospace;color:#fff;background:#a00e;';
      box.textContent = 'ERROR (this page did not run as intended)';
      (document.body ?? document.documentElement).append(box);
    }
    box.textContent += '\n\n' + text;
  }

  const here = (url) => String(url ?? '').replace(location.origin + '/', '');

  // Files the browser could not fetch (404 and the like), where it says so.
  function failedFiles() {
    return performance.getEntriesByType('resource')
      .filter((e) => e.responseStatus >= 400)
      .map((e) => `  ${here(e.name)} (HTTP ${e.responseStatus})`);
  }

  window.addEventListener('error', (e) => {
    const el = e.target;
    if (el && el !== window && (el.tagName === 'SCRIPT' || el.tagName === 'LINK')) {
      // A module, or one of the files it imports, could not be fetched.
      const failed = failedFiles();
      show(`Could not load ${here(el.src || el.href) || 'the page script'} or a file it imports.` +
        (failed.length ? `\nFiles that failed:\n${failed.join('\n')}` :
          '\nCheck that every file under src/ is present and saved.'));
      return;
    }
    // A song or a video that did not load is the page's to report; any other element is reported here.
    if (el && el !== window && el.tagName) {
      if (!['AUDIO', 'VIDEO', 'SOURCE'].includes(el.tagName)) show(`Could not load ${here(el.src || el.href) || el.tagName.toLowerCase()}`);
      return;
    }
    // Syntax errors (a half-pasted file) and uncaught errors, with the file.
    const where = e.filename ? `\n  in ${here(e.filename)} line ${e.lineno}:${e.colno}` : '';
    show(`${e.message || e.error}${where}`);
  }, true);

  // ---------- a page that never finishes loading ----------

  const IMPORT = /(?:^|[\s;])(?:import|export)\s+(?:[^'";=()]*?\sfrom\s*)?['"]([^'"]+)['"]/g;
  const COMMENT = /\/\*[\s\S]*?\*\/|(^|[^:'"])\/\/.*$/gm;

  async function fetchText(url) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), FILE_TIMEOUT * 1000);
    try {
      const res = await fetch(url, { cache: 'no-store', signal: stop.signal });
      if (!res.ok) return { problem: `HTTP ${res.status}` };
      return { text: await res.text() };
    } catch (err) {
      return { problem: stop.signal.aborted ? `no answer after ${FILE_TIMEOUT} s` : `could not fetch (${err.message})` };
    } finally {
      clearTimeout(timer);
    }
  }

  // Walks the static imports of the page's modules, one file at a time.
  async function findStuckFiles() {
    const queue = [];
    for (const s of document.querySelectorAll('script[type=module]')) {
      if (s.src) queue.push(s.src);
      else queue.push({ url: location.href, text: s.textContent });
    }
    const seen = new Set();
    const problems = [];
    let checked = 0;
    while (queue.length) {
      const item = queue.shift();
      let url = typeof item === 'string' ? item : item.url;
      let text = typeof item === 'string' ? null : item.text;
      if (text === null) {
        if (seen.has(url) || new URL(url).origin !== location.origin) continue;
        seen.add(url);
        checked++;
        const got = await fetchText(url);
        if (got.problem) {
          problems.push(`  ${here(url)}: ${got.problem}`);
          continue;
        }
        text = got.text;
      }
      for (const m of text.replace(COMMENT, '$1').matchAll(IMPORT)) queue.push(new URL(m[1], url).href);
    }
    return { problems, checked };
  }

  function watchForStall() {
    setTimeout(async () => {
      if (document.readyState === 'complete' || box) return;
      show(`The page is still loading after ${STALL_AFTER} s. Checking its files...`, true);
      // Only slow after all: the notes go once it has loaded, unless a real error came.
      window.addEventListener('load', clearStall, { once: true });
      const { problems, checked } = await findStuckFiles();
      if (document.readyState === 'complete') {
        clearStall();
      } else if (problems.length) {
        show(`These files failed or never answered:\n${problems.join('\n')}`);
      } else {
        show(`All ${checked} files load fine one at a time. The server may be stalling when ` +
          'the browser asks for many files at once, or the browser is using an old cached copy: ' +
          'close the tab and open the page again.', true);
      }
    }, STALL_AFTER * 1000);
  }

  function clearStall() {
    if (real || !box) return;
    box.remove();
    box = null;
    seen.clear();
  }
  // Started at once: a stuck module also holds back DOMContentLoaded.
  watchForStall();

  // ---------- the #out log as a short scroll box ----------

  function tidyLog() {
    if (!document.getElementById('out')) return;
    import(new URL('ui/out-console.js', HERE).href)
      .then((m) => m.mountOutConsole())
      .catch(() => {}); // the plain log still works without it
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tidyLog);
  else tidyLog();

  window.addEventListener('unhandledrejection', (e) => {
    const err = e.reason;
    show(`Uncaught (in promise): ${err?.stack || err?.message || err}`);
  });
})();
