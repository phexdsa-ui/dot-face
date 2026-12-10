// Monitor: an on-screen readout of how fast the app runs, and a report to save.
//
//   const monitor = createMonitor({ core, app: window.Android, gl, info: () => ({ Dots: 20000 }) });
//   monitor.set(true)       // show the readout and start profiling (src/core/profiler.js)
//   monitor.mark('game')    // a note on the timeline
//   monitor.save(extra?)    // pointella-perf-<time>.txt: into Downloads in the app, a download in a browser
//
// The readout (small, top left, lets touches through):
//   58 fps  17 ms (95% 24)        frames per second, frame interval median and 95th percentile
//   face 4.1  other 0.3  free 12  ms per frame: core work, other loops (games), what is left
//   facetrack 2.2 dots 1.1 ...    the busiest plugins, ms per frame
//   heap 34 MB  20k dots          JS heap (Chrome / WebView), dot count
//   app cpu 41%  pss 182 MB  39°  the app's own numbers (Android only: app.perfStats())
//
// In a browser without the app the last line is left out. Native numbers are
// read every 2 s (they cost a few ms on the phone).

import { createProfiler } from '../src/core/profiler.js';

const STYLE = `
  position: fixed; left: 4px; top: 4px; z-index: 2147483000; pointer-events: none;
  font: 9px/1.25 ui-monospace, Menlo, Consolas, monospace; color: #cfe;
  background: rgba(0, 0, 0, 0.62); border-radius: 4px; padding: 3px 5px; white-space: pre;
  max-width: calc(100% - 8px); overflow: hidden; text-shadow: 0 1px 1px #000;
`;
const KEY = 'pointella:monitor';
const mb = (bytes) => bytes / 1048576;
const f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '?');

// What WebGL draws with: the GPU's name, where the browser tells it.
export function glInfo(gl) {
  if (!gl) return {};
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      GPU: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      'GPU vendor': dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      'Max point size': String(gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)?.[1] ?? '?'),
      Drawing: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight} px`,
    };
  } catch {
    return {};
  }
}

export function readNative(app) {
  if (!app?.perfStats) return null;
  try {
    return JSON.parse(app.perfStats());
  } catch {
    return null;
  }
}

export function createMonitor({ core, app = null, gl = null, info = () => ({}), parent = document.body,
                                persist = true, saveButton = false, onChange = () => {} } = {}) {
  let on = false;
  let profiler = null;
  let el = null;
  let text = null; // the readout inside el
  let timer = 0;
  let nativeTimer = 0;
  let native = null;      // the app's last numbers
  let lastCpu = null;     // { cpuMs, wallMs } for CPU %
  let cpu = NaN;          // % of one core
  let last = null;        // the last live() numbers
  let rafPatched = null;  // the original requestAnimationFrame while patched

  // Other animation loops (games, the menu halo): their callbacks are timed
  // too. The core's own loop took its requestAnimationFrame at load, so it is
  // not counted twice.
  function patchRaf() {
    if (rafPatched) return;
    rafPatched = globalThis.requestAnimationFrame;
    const orig = rafPatched;
    globalThis.requestAnimationFrame = (fn) => orig.call(globalThis, (t) => {
      const t0 = performance.now();
      try { fn(t); } finally { profiler?.other(performance.now() - t0); }
    });
  }
  function unpatchRaf() {
    if (!rafPatched) return;
    globalThis.requestAnimationFrame = rafPatched;
    rafPatched = null;
  }

  function pollNative() {
    const n = readNative(app);
    if (!n) return;
    if (lastCpu && n.wallMs > lastCpu.wallMs) {
      cpu = ((n.cpuMs - lastCpu.cpuMs) / (n.wallMs - lastCpu.wallMs)) * 100;
    }
    lastCpu = { cpuMs: n.cpuMs, wallMs: n.wallMs };
    native = n;
  }

  function heap() {
    const m = performance.memory;
    return m ? { used: mb(m.usedJSHeapSize), total: mb(m.totalJSHeapSize), limit: mb(m.jsHeapSizeLimit) } : null;
  }

  function dotCount() {
    const d = core?.ctx?.dots;
    return d?.count ?? d?.alive ?? info()?.Dots;
  }

  function draw() {
    if (!el || !last) return;
    const l = last;
    const free = Math.max(0, l.interval - l.work - l.other);
    const lines = [
      `${f(l.fps, 0)} fps  ${f(l.interval)} ms (95% ${f(l.interval95)})`,
      `face ${f(l.work)}  other ${f(l.other)}  free ${f(free)}`,
    ];
    const top = l.top.slice(0, 3).map((p) => `${p.name} ${f(p.ms, p.ms < 1 ? 2 : 1)}`).join(' ');
    if (top) lines.push(top);
    const h = heap();
    const dots = dotCount();
    lines.push([h ? `heap ${f(h.used, 0)} MB` : '', Number.isFinite(dots) ? `${Math.round(dots / 1000)}k dots` : ''].filter(Boolean).join('  '));
    if (native) {
      lines.push([`cpu ${f(cpu, 0)}%`, `pss ${f(native.pssKb / 1024, 0)} MB`,
        Number.isFinite(native.batteryC) ? `${f(native.batteryC, 0)}°` : '',
        native.thermal > 0 ? `hot ${native.thermal}` : ''].filter(Boolean).join('  '));
    }
    text.textContent = lines.filter(Boolean).join('\n');
  }

  function tick() {
    if (!profiler) return;
    last = profiler.live();
    draw();
  }

  // Every 2 s: a point on the timeline, with the app's numbers.
  function sampleTick() {
    if (!profiler) return;
    pollNative();
    const h = heap();
    const l = last ?? profiler.live();
    profiler.sample({
      fps: l.fps, interval: l.interval, interval95: l.interval95, work: l.work, other: l.other,
      top: l.top[0] ? `${l.top[0].name}:${f(l.top[0].ms, 2)}` : '',
      heap: h?.used, dots: dotCount(), flying: core?.ctx?.dots?.stats?.inFlight,
      ...(native ? { cpu, pss: native.pssKb / 1024, gfx: native.graphicsKb / 1024, nativeHeap: native.nativeHeapKb / 1024,
                     threads: native.threads, batteryC: native.batteryC, thermal: native.thermal } : {}),
    });
  }

  function set(want) {
    want = !!want;
    if (want === on) return api;
    on = want;
    if (persist) { try { on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch { /* no storage */ } }
    if (on) {
      profiler = createProfiler();
      core?.profile(profiler);
      patchRaf();
      el = document.createElement('div');
      el.className = 'perf-hud';
      el.style.cssText = STYLE;
      text = document.createElement('span');
      text.textContent = 'monitor…';
      el.appendChild(text);
      // saveButton: a 💾 on the readout saves the report (pages without a menu for it).
      if (saveButton) {
        el.style.pointerEvents = 'auto';
        const b = document.createElement('button');
        b.textContent = '💾';
        b.title = 'Save the performance report';
        b.style.cssText = 'display:block; margin-top:2px; font-size:14px; background:none; border:1px solid #6af8; border-radius:4px; color:inherit; padding:0 6px;';
        b.addEventListener('click', (e) => { e.stopPropagation(); save(); });
        el.appendChild(b);
      }
      parent.appendChild(el);
      lastCpu = null;
      cpu = NaN;
      pollNative();
      timer = setInterval(tick, 500);
      nativeTimer = setInterval(sampleTick, 2000);
    } else {
      clearInterval(timer);
      clearInterval(nativeTimer);
      core?.profile(null);
      unpatchRaf();
      profiler?.dispose();
      el?.remove();
      el = null;
      text = null;
      // The profiler is kept until the next start, so a report can still be saved.
    }
    onChange(on);
    return api;
  }

  // Everything known about where it runs, for the top of the report.
  function context() {
    const h = heap();
    const n = native ?? readNative(app);
    return {
      Page: location.pathname.split('/').pop() + location.search,
      Browser: navigator.userAgent,
      Screen: `${screen.width}x${screen.height} @${devicePixelRatio}x, window ${innerWidth}x${innerHeight}`,
      Cores: navigator.hardwareConcurrency,
      'Device memory': navigator.deviceMemory ? `${navigator.deviceMemory} GB` : undefined,
      'JS heap': h ? `${f(h.used, 0)} of ${f(h.total, 0)} MB (limit ${f(h.limit, 0)} MB)` : undefined,
      ...glInfo(gl),
      ...(n ? {
        Phone: `${n.maker} ${n.model}, Android ${n.release} (SDK ${n.sdk})`,
        'App version': n.version,
        WebView: n.webview,
        'Refresh rate': n.refreshHz ? `${f(n.refreshHz, 0)} Hz` : undefined,
        'App memory': `PSS ${f(n.pssKb / 1024, 0)} MB (Java ${f(n.javaHeapKb / 1024, 0)}, native ${f(n.nativeHeapKb / 1024, 0)}, graphics ${f(n.graphicsKb / 1024, 0)}, code ${f(n.codeKb / 1024, 0)})`,
        'App CPU': Number.isFinite(cpu) ? `${f(cpu, 0)}% of one core (${n.cores} cores)` : undefined,
        Threads: n.threads,
        'Phone memory': `${f(n.availMb, 0)} of ${f(n.totalMb, 0)} MB free${n.lowMemory ? ' (LOW)' : ''}`,
        Battery: Number.isFinite(n.batteryC) ? `${f(n.batteryC)} °C, ${n.batteryPct}%${n.charging ? ', charging' : ''}` : undefined,
        Thermal: n.thermal >= 0 ? `${n.thermal} (0 none, 1 light, 2 moderate, 3 severe, 4+ critical)` : undefined,
        'Power saver': n.powerSave ? 'on' : 'off',
      } : {}),
      ...info(),
    };
  }

  function report() {
    if (!profiler) return 'The monitor has not run yet: switch it on, use the app a while, then save.';
    return profiler.report(context());
  }

  // Saves the report: through the app into Downloads, else as a download.
  // Says where, or '' when the browser took it. extra: more text at the end
  // (the floater adds the crash watchdog's log); prefix: the file's name.
  function save(extra = '', prefix = 'pointella-perf') {
    const text = profiler ? report() + (extra ? `\n\n${extra}` : '') : extra || report();
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const name = `${prefix}-${stamp}.txt`;
    if (app?.saveText) return app.saveText(name, text) || '';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return '';
  }

  const api = {
    get on() { return on; },
    get profiler() { return profiler; },
    get native() { return native; },
    set,
    toggle: () => set(!on),
    mark: (text) => profiler?.mark(text),
    report,
    save,
    context,
    dispose: () => set(false),
  };

  // On again if it was on when the app last ran, or with ?perf in the address.
  let wanted = false;
  try { wanted = new URLSearchParams(location.search).has('perf') || (persist && localStorage.getItem(KEY) === '1'); } catch { /* no storage */ }
  if (wanted) set(true);
  return api;
}
