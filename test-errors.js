// Shows load and script errors on the page itself, for browsers without a
// console (phones). Include it as a plain script before the page's module:
//   <script src="test-errors.js"></script>
// Plain script on purpose: it must run even when a module fails to load.

(function () {
  let box = null;
  const seen = new Set();

  function show(text) {
    if (seen.has(text)) return;
    seen.add(text);
    if (!box) {
      box = document.createElement('pre');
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
    // Syntax errors (a half-pasted file) and uncaught errors, with the file.
    const where = e.filename ? `\n  in ${here(e.filename)} line ${e.lineno}:${e.colno}` : '';
    show(`${e.message || e.error}${where}`);
  }, true);

  window.addEventListener('unhandledrejection', (e) => {
    const err = e.reason;
    show(`Uncaught (in promise): ${err?.stack || err?.message || err}`);
  });
})();
