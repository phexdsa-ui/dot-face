// Frame profiler: where each frame's time goes.
//
//   const prof = createProfiler();
//   core.profile(prof);          // core.js times every phase and plugin
//   prof.other(ms)               // time spent in other animation loops (games, menu halo)
//   prof.live()                  // the last stretch, for an on-screen readout (resets it)
//   prof.sample(extra)           // one point on the timeline (every couple of seconds)
//   prof.mark('menu open')       // a note on the timeline
//   prof.report(extra)           // the whole session as text
//   core.profile(null)           // off again
//
// Nothing here touches the DOM, so it also runs in tests with core.tick().
// Frame interval = time between two frames starting; work = time inside the
// core's frame. When frames come slowly but the work is small, the time is
// spent outside the page's JavaScript: drawing on the GPU, or the phone itself.

const RING = 600; // frames kept for percentiles (10 s at 60 fps)
const TIMELINE = 300; // samples kept (10 min at one per 2 s)

export const PHASES = ['update', 'params', 'layers', 'forces', 'simulate', 'render', 'afterRender'];

// Interval buckets for the report, in ms (the last one is "and more").
export const BUCKETS = [17, 25, 34, 50, 100];

export function percentile(values, q) {
  if (!values.length) return 0;
  const sorted = Float64Array.from(values).sort();
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i];
}

const round = (v, d = 1) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

export function createProfiler({ now = () => performance.now() } = {}) {
  const startedAt = now();
  const startedDate = new Date();
  const intervals = new Float32Array(RING);
  const works = new Float32Array(RING);
  let head = 0; // next slot
  let filled = 0;
  let lastBegin = null;
  let frameStart = 0;
  let frames = 0;

  // Since the last live() (the window) and since the start (the session).
  const win = { frames: 0, work: 0, other: 0, phases: Object.fromEntries(PHASES.map((p) => [p, 0])), t0: startedAt };
  const total = { frames: 0, work: 0, other: 0, phases: Object.fromEntries(PHASES.map((p) => [p, 0])),
                  workMax: 0, intervalMax: 0, buckets: new Array(BUCKETS.length + 1).fill(0) };
  const plugins = new Map(); // name -> { win, sum, max, spikes, phases: { phase: { sum, max } } }
  const timeline = [];
  const marks = [];
  const longTasks = { count: 0, total: 0, max: 0, supported: false };

  // Long tasks (over 50 ms on the main thread), where the browser reports them.
  let observer = null;
  try {
    if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
      observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          longTasks.count++;
          longTasks.total += e.duration;
          longTasks.max = Math.max(longTasks.max, e.duration);
        }
      });
      observer.observe({ type: 'longtask' });
      longTasks.supported = true;
    }
  } catch { /* not available */ }

  function pluginRec(name) {
    let rec = plugins.get(name);
    if (!rec) {
      rec = { win: 0, sum: 0, max: 0, spikes: 0, phases: {} };
      plugins.set(name, rec);
    }
    return rec;
  }

  const api = {
    // ----- called by core.js each frame -----
    begin(t) {
      frameStart = t;
      if (lastBegin !== null) {
        const gap = t - lastBegin;
        intervals[head] = gap;
        total.intervalMax = Math.max(total.intervalMax, gap);
        let b = BUCKETS.findIndex((limit) => gap < limit);
        if (b < 0) b = BUCKETS.length;
        total.buckets[b]++;
      } else {
        intervals[head] = NaN; // first frame: no interval yet
      }
      lastBegin = t;
    },
    phase(name, ms) {
      win.phases[name] = (win.phases[name] ?? 0) + ms;
      total.phases[name] = (total.phases[name] ?? 0) + ms;
    },
    plugin(name, phase, ms) {
      const rec = pluginRec(name);
      rec.win += ms;
      rec.sum += ms;
      if (ms > rec.max) rec.max = ms;
      if (ms > 8) rec.spikes++; // half a 60 Hz frame
      const ph = rec.phases[phase] ?? (rec.phases[phase] = { sum: 0, max: 0 });
      ph.sum += ms;
      if (ms > ph.max) ph.max = ms;
    },
    end(t) {
      const work = t - frameStart;
      works[head] = work;
      head = (head + 1) % RING;
      filled = Math.min(RING, filled + 1);
      frames++;
      win.frames++;
      win.work += work;
      total.frames++;
      total.work += work;
      total.workMax = Math.max(total.workMax, work);
    },

    // Time spent in other animation-frame callbacks (games, menu halo).
    other(ms) {
      win.other += ms;
      total.other += ms;
    },

    get frames() { return frames; },

    // The last n frames' intervals and work times, oldest first.
    recent(n = filled) {
      n = Math.min(n, filled);
      const iv = [];
      const wk = [];
      for (let k = n; k > 0; k--) {
        const i = (head - k + RING) % RING;
        if (Number.isFinite(intervals[i])) iv.push(intervals[i]);
        wk.push(works[i]);
      }
      return { intervals: iv, works: wk };
    },

    // Since the last call: fps, frame time, work, the busiest plugins. Resets the window.
    live() {
      const t = now();
      const secs = Math.max(1e-3, (t - win.t0) / 1000);
      const n = Math.max(1, win.frames);
      const { intervals: iv, works: wk } = api.recent(Math.min(filled, Math.max(win.frames, 30)));
      const top = [...plugins.entries()]
        .map(([name, rec]) => ({ name, ms: rec.win / n }))
        .filter((p) => p.ms > 0)
        .sort((a, b) => b.ms - a.ms);
      const phases = Object.fromEntries(Object.entries(win.phases).map(([k, v]) => [k, v / n]));
      const out = {
        fps: win.frames / secs,
        interval: percentile(iv, 0.5),
        interval95: percentile(iv, 0.95),
        intervalMax: iv.length ? Math.max(...iv) : 0,
        work: win.work / n,
        work95: percentile(wk, 0.95),
        other: win.other / n,
        phases,
        top,
      };
      win.frames = 0;
      win.work = 0;
      win.other = 0;
      for (const k of Object.keys(win.phases)) win.phases[k] = 0;
      for (const rec of plugins.values()) rec.win = 0;
      win.t0 = t;
      return out;
    },

    // One point on the timeline: pass what live() said plus anything else
    // worth seeing over time (heap, dots, the app's CPU and memory).
    sample(values) {
      timeline.push({ t: (now() - startedAt) / 1000, ...values });
      if (timeline.length > TIMELINE) timeline.shift();
    },

    mark(text) {
      marks.push({ t: (now() - startedAt) / 1000, text: String(text) });
      if (marks.length > 200) marks.shift();
    },

    get timeline() { return timeline; },
    get marks() { return marks; },
    get longTasks() { return longTasks; },

    // Session numbers as an object (the report is built from it).
    summary() {
      const secs = (now() - startedAt) / 1000;
      const n = Math.max(1, total.frames);
      const { intervals: iv, works: wk } = api.recent();
      return {
        seconds: secs,
        frames: total.frames,
        fps: total.frames / Math.max(1e-3, secs),
        interval50: percentile(iv, 0.5),
        interval95: percentile(iv, 0.95),
        interval99: percentile(iv, 0.99),
        intervalMax: total.intervalMax,
        work: total.work / n,
        work95: percentile(wk, 0.95),
        workMax: total.workMax,
        other: total.other / n,
        buckets: total.buckets.slice(),
        phases: Object.fromEntries(Object.entries(total.phases).map(([k, v]) => [k, v / n])),
        plugins: [...plugins.entries()].map(([name, rec]) => ({
          name, avg: rec.sum / n, max: rec.max, spikes: rec.spikes,
          phases: Object.fromEntries(Object.entries(rec.phases).map(([k, v]) => [k, { avg: v.sum / n, max: v.max }])),
        })).sort((a, b) => b.avg - a.avg),
        longTasks: { ...longTasks },
      };
    },

    // What to look at first, from the numbers.
    hints(s = api.summary(), last = timeline[timeline.length - 1]) {
      const out = [];
      if (s.frames < 30) return ['Too few frames yet: let it run a little longer.'];
      const busy = s.work + s.other;
      if (s.interval50 > 20) {
        if (busy < s.interval50 * 0.4) {
          out.push(`Frames take ${round(s.interval50)} ms but the page's own work is only ${round(busy)} ms: `
            + 'the time goes to drawing (GPU: fewer dots, smaller dots or a smaller window help) or to the phone itself.');
        } else {
          out.push(`Frames take ${round(s.interval50)} ms and the page's work is ${round(busy)} ms of that: `
            + 'the JavaScript is the limit, see the plugins below.');
        }
      }
      const top = s.plugins[0];
      if (top && s.work > 2 && top.avg > s.work * 0.4) {
        out.push(`"${top.name}" takes ${Math.round((top.avg / s.work) * 100)}% of the frame work (${round(top.avg, 2)} ms a frame).`);
      }
      if (s.other > Math.max(2, s.work)) {
        out.push(`Other loops (games, menu halo) take ${round(s.other)} ms a frame, more than the face itself.`);
      }
      const spiky = s.plugins.filter((p) => p.spikes > s.frames * 0.02);
      for (const p of spiky) out.push(`"${p.name}" often takes over 8 ms in one go (${p.spikes} times, worst ${round(p.max)} ms).`);
      if (s.longTasks.count) {
        out.push(`${s.longTasks.count} long tasks (over 50 ms each, worst ${round(s.longTasks.max)} ms) froze the page now and then.`);
      }
      const heaps = timeline.filter((p) => Number.isFinite(p.heap)).map((p) => p.heap);
      if (heaps.length >= 10) {
        const firstQ = heaps.slice(0, Math.ceil(heaps.length / 4));
        const lastQ = heaps.slice(-Math.ceil(heaps.length / 4));
        const grow = Math.min(...lastQ) - Math.min(...firstQ);
        if (grow > 20) out.push(`The JS heap kept growing (+${Math.round(grow)} MB at its lows): something may be kept that should be let go.`);
      }
      if (last?.thermal >= 2) out.push(`The phone is warm (thermal status ${last.thermal}): it may be slowing itself down.`);
      if (last?.cpu > 90) out.push(`The app uses ${Math.round(last.cpu)}% of a CPU core.`);
      if (!out.length) out.push('Nothing stands out.');
      return out;
    },

    // The whole session as plain text. info: { title: value } lines for the top
    // (device, settings); native: the app's last numbers, if any.
    report(info = {}) {
      const s = api.summary();
      const lines = [];
      const kv = (k, v) => lines.push(`${k.padEnd(18)} ${v}`);
      lines.push('Pointella performance report');
      lines.push('============================');
      kv('Started', startedDate.toISOString());
      kv('Written', new Date().toISOString());
      for (const [k, v] of Object.entries(info)) if (v !== undefined && v !== null && v !== '') kv(k, v);
      lines.push('');
      lines.push('What to look at');
      lines.push('---------------');
      for (const h of api.hints(s)) lines.push(`- ${h}`);
      lines.push('');
      lines.push('Frames');
      lines.push('------');
      kv('Monitored', `${round(s.seconds)} s, ${s.frames} frames, ${round(s.fps)} fps`);
      kv('Frame interval', `median ${round(s.interval50)} ms, 95% ${round(s.interval95)} ms, 99% ${round(s.interval99)} ms, worst ${round(s.intervalMax)} ms`);
      kv('Face work', `avg ${round(s.work, 2)} ms, 95% ${round(s.work95, 2)} ms, worst ${round(s.workMax)} ms`);
      kv('Other loops', `avg ${round(s.other, 2)} ms a frame (games, menu halo)`);
      const nIv = s.buckets.reduce((a, b) => a + b, 0) || 1;
      const names = BUCKETS.map((b, i) => `${i ? BUCKETS[i - 1] : 0}-${b} ms`).concat(`${BUCKETS[BUCKETS.length - 1]}+ ms`);
      kv('Intervals', names.map((name, i) => `${name}: ${Math.round((s.buckets[i] / nIv) * 100)}%`).join(', '));
      kv('Long tasks', s.longTasks.supported
        ? `${s.longTasks.count} (total ${round(s.longTasks.total)} ms, worst ${round(s.longTasks.max)} ms)`
        : 'not reported by this browser');
      lines.push('');
      lines.push('Phases (avg ms per frame)');
      lines.push('-------------------------');
      for (const p of PHASES) kv(p, round(s.phases[p] ?? 0, 3));
      lines.push('');
      lines.push('Plugins (ms per frame: avg, worst, times over 8 ms; then by phase)');
      lines.push('------------------------------------------------------------------');
      for (const p of s.plugins) {
        const ph = Object.entries(p.phases).map(([k, v]) => `${k} ${round(v.avg, 3)}/${round(v.max, 1)}`).join(', ');
        lines.push(`${p.name.padEnd(18)} ${String(round(p.avg, 3)).padStart(7)} ${String(round(p.max, 1)).padStart(7)} ${String(p.spikes).padStart(5)}   ${ph}`);
      }
      if (timeline.length) {
        lines.push('');
        lines.push('Timeline');
        lines.push('--------');
        const cols = [...new Set(timeline.flatMap((p) => Object.keys(p)))];
        lines.push(cols.join('\t'));
        for (const p of timeline) lines.push(cols.map((c) => (typeof p[c] === 'number' ? round(p[c], 2) : p[c] ?? '')).join('\t'));
      }
      if (marks.length) {
        lines.push('');
        lines.push('Marks');
        lines.push('-----');
        for (const m of marks) lines.push(`${round(m.t)} s\t${m.text}`);
      }
      lines.push('');
      return lines.join('\n');
    },

    dispose() {
      observer?.disconnect();
    },
  };
  return api;
}
