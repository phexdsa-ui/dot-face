// 💓 The floater's heartbeat for the app's crash watchdog (Phex, 2026-12-10).
//
// Every EVERY_MS the page tells the app it is alive: Android.alive(frames),
// frames = how many animation frames ran since the last beat (0 is fine:
// hidden or the screen off). The app (Watchdog.java in OverlayService)
// makes the page again when the beats stop for a while: a page stuck in a
// loop, or one that never finished loading, comes back by itself.
// A timer, not the frame loop: frames stop when the face is hidden, the
// timer only when the page itself is stuck.
//
//   const beat = startHeartbeat({ app: window.Android });
//   beat.count;  beat.stop();

export const EVERY_MS = 2000;

export function startHeartbeat({ app = globalThis.Android, every = EVERY_MS, raf = globalThis.requestAnimationFrame } = {}) {
  let frames = 0;
  let count = 0;
  let running = true;
  let rafId = 0;
  const tick = () => { frames++; if (running) rafId = raf?.(tick) ?? 0; };
  if (raf) rafId = raf(tick);

  function beat() {
    count++;
    const n = frames;
    frames = 0;
    try { app?.alive?.(n); } catch { /* the app went: nothing to tell */ }
  }
  beat(); // at once: the page has loaded
  const timer = setInterval(beat, every);

  return {
    get count() { return count; },
    stop() {
      running = false;
      clearInterval(timer);
      if (rafId) globalThis.cancelAnimationFrame?.(rafId);
    },
  };
}

// Settings › Report: the app's crash log (CrashLog.java, Android.crashLog),
// newest first, as a section for the report; '' when nothing went wrong.
export function crashSection(app = globalThis.Android) {
  let log = '';
  try { log = String(app?.crashLog?.() ?? '').trim(); } catch { /* no app */ }
  return log ? `---- Crashes and page troubles (newest first) ----\n\n${log}\n` : '';
}
