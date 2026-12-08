// Sing-off: your voice flies the face. Sing higher and it rises, lower and it
// sinks; quiet, it slowly drops. Walls of dots slide in from the right, each
// with a gap: hold the note that fits the gap to fly through. Three hearts,
// faster as you go, the best is kept. ⇅ switches between a low, middle and
// high voice range.
//
//   const game = createSingOff({ host, face, events, act });
//   game.stop();
//
// act:    from overlay.html: mic() is false while the app asks for the
//         microphone; pose(values | null) opens the mouth with the voice;
//         mood(name, intensity, seconds), bump(side, strength)
// events: { exit() }
// openMic: async () => MediaStream (tests pass a fake; default getUserMedia)

import { createKit, DISPLAY } from './kit.js';

const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const noteName = (hz) => {
  const n = Math.round(12 * Math.log2(hz / 440)) + 69;
  return `${NOTES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
};
export const RANGES = [
  { name: 'Low', lo: 82, hi: 330 },
  { name: 'Mid', lo: 110, hi: 440 },
  { name: 'High', lo: 165, hi: 660 },
];

// The pitch of a voice in a buffer of samples, in Hz, or 0 when there is no
// clear one (silence, noise). Autocorrelation with a parabola at the peak.
export function detectPitch(buf, rate, minHz = 70, maxHz = 1000) {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.01) return 0;
  const minLag = Math.floor(rate / maxHz), maxLag = Math.min(buf.length >> 1, Math.ceil(rate / minHz));
  const n = buf.length - maxLag;
  const corr = new Float32Array(maxLag + 2);
  let e0 = 0;
  for (let i = 0; i < n; i++) e0 += buf[i] * buf[i];
  for (let lag = minLag; lag <= maxLag + 1; lag++) {
    let c = 0, e1 = 0;
    for (let i = 0; i < n; i++) { c += buf[i] * buf[i + lag]; e1 += buf[i + lag] * buf[i + lag]; }
    corr[lag] = c / Math.sqrt(e0 * e1 || 1);
  }
  // The first strong peak, not just the highest (which is often an octave down).
  let best = -1, bestLag = 0;
  for (let lag = minLag + 1; lag <= maxLag; lag++) if (corr[lag] > best) { best = corr[lag]; bestLag = lag; }
  if (best < 0.6) return 0;
  for (let lag = minLag + 1; lag <= maxLag; lag++) {
    if (corr[lag] > best * 0.9 && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) { bestLag = lag; break; }
  }
  const a = corr[bestLag - 1], b = corr[bestLag], c = corr[bestLag + 1];
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  return rate / (bestLag + (Math.abs(shift) < 1 ? shift : 0));
}

export function createSingOff({ host, face, events = {}, act = {}, openMic, rng = Math.random }) {
  const kit = createKit({ host, face, name: 'sing-off' });
  const canvas = kit.canvas();
  const g = canvas.getContext('2d');
  const text = kit.label({ top: 'auto', bottom: '18px' });
  let rangeIx = 1;
  try { rangeIx = Math.min(2, Math.max(0, Number(localStorage.getItem('dotface:singoff:range') ?? 1))); } catch { /* no storage */ }
  const hud = kit.hud({
    icon: '🎶', title: 'Sing-off',
    stats: [['walls', 'Walls'], ['hearts', 'Lives'], ['voice', 'Voice'], ['note', 'Note']],
    buttons: [['⇅', () => nextRange()], ['↺', () => newRun()], ['✕', () => events.exit?.()]],
  });
  const INTRO = 'Sing to fly the face: higher goes up, lower goes down, quiet sinks. Hold the note of each gap to fly through the walls. ⇅ picks a low, mid or high voice.';
  let shownHearts = -1;

  let W = 0, H = 0, fw = 60;
  let y = 0, vy = 0;            // the face's height (centre, CSS px)
  let walls = [];               // { x, gapY, gapH, passed, hit }
  let score = 0, hearts = 3, best = kit.best(0), t = 0, nextWall = 0, over = true, hurtUntil = 0;
  let hz = 0, level = 0, lastHz = 0, pending = 0;
  let audio = null, stream = null, analyser = null, buf = null, half = null;
  let raf = 0, last = performance.now();

  const range = () => RANGES[rangeIx];
  // Pitch -> height: the range's bottom note at the bottom, top note at the top, by semitones.
  const yOf = (f) => {
    const k = Math.log2(f / range().lo) / Math.log2(range().hi / range().lo);
    return H - 40 - Math.max(0, Math.min(1, k)) * (H - 120);
  };
  const hzAt = (yy) => range().lo * (range().hi / range().lo) ** ((H - 40 - yy) / (H - 120));

  function fit() {
    W = innerWidth; H = innerHeight;
    canvas.fit();
    fw = Math.min(W, H) * 0.2;
  }

  function nextRange() {
    rangeIx = (rangeIx + 1) % RANGES.length;
    try { localStorage.setItem('dotface:singoff:range', String(rangeIx)); } catch { /* no storage */ }
    showRange();
  }
  const showRange = () => hud.set('voice', range().name);

  async function startMic() {
    if (stream) return true;
    if (act.mic?.() === false) { text.textContent = 'Allow the microphone, then tap ↺'; return false; }
    try {
      stream = await (openMic ?? (() => navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
      })))();
      audio = new AudioContext();
      audio.resume?.();
      analyser = audio.createAnalyser();
      analyser.fftSize = 2048;
      buf = new Float32Array(analyser.fftSize);
      half = new Float32Array(analyser.fftSize / 2);
      audio.createMediaStreamSource(stream).connect(analyser);
      return true;
    } catch (err) {
      text.textContent = `The microphone did not open: ${err.message ?? err}`;
      return false;
    }
  }

  async function newRun() {
    kit.closeScreen();
    fit();
    walls = []; score = 0; hearts = 3; t = 0; nextWall = 2.5; hurtUntil = 0;
    y = H * 0.6; vy = 0;
    over = true;
    act.mood?.('joy', 0.6, 1e9);
    text.textContent = 'Opening the microphone…';
    if (!(await startMic())) return;
    over = false;
    text.textContent = '';
  }

  function listen() {
    if (!analyser) { hz = 0; level = 0; return; }
    analyser.getFloatTimeDomainData(buf);
    let rms = 0;
    for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
    level = Math.sqrt(rms / buf.length);
    // Half the rate is plenty for a voice and four times less work.
    for (let i = 0; i < half.length; i++) half[i] = (buf[2 * i] + buf[2 * i + 1]) / 2;
    const f = detectPitch(half, audio.sampleRate / 2, range().lo * 0.7, range().hi * 1.5);
    // Octave jumps are the classic mistake: a big jump counts once it holds a frame.
    if (f && lastHz && Math.abs(Math.log2(f / lastHz)) > 0.8 && !(pending && Math.abs(Math.log2(f / pending)) < 0.1)) {
      pending = f;
      return;
    }
    pending = 0;
    hz = f;
    if (f) lastHz = f;
  }

  function step(dt) {
    listen();
    // The face: towards the sung note, else it slowly sinks.
    if (hz) {
      const goal = yOf(hz);
      vy = (goal - y) * 8;
    } else {
      vy = Math.min(vy + H * 0.9 * dt, H * 0.35);
    }
    y = Math.max(fw * 0.6, Math.min(H - fw * 0.5, y + vy * dt));
    // The mouth sings with the voice.
    act.pose?.({ jawOpen: Math.min(1, level * 9), mouthRound: hz ? 0.4 : 0 });
    if (over) return;
    t += dt;
    const speed = W * (0.22 + Math.min(0.25, t / 240));
    if (t > nextWall) {
      // The next gap is a few notes from the last, so it can be sung.
      const prev = walls.at(-1)?.gapY ?? H * 0.6;
      const gapH = Math.max(fw * 1.6, H * 0.26 - t * 0.6);
      const step = (rng() - 0.5) * H * 0.5;
      const gapY = Math.max(60 + gapH / 2, Math.min(H - 40 - gapH / 2, prev + step));
      walls.push({ x: W + 30, gapY, gapH, passed: false, hit: false });
      nextWall = t + Math.max(1.6, 3 - t / 60);
    }
    const fx = W * 0.28, r = fw * 0.36;
    for (const w of walls) {
      w.x -= speed * dt;
      const inX = Math.abs(w.x - fx) < r + 14;
      if (inX && !w.hit && Math.abs(y - w.gapY) > w.gapH / 2 - r * 0.7) {
        w.hit = true;
        if (performance.now() > hurtUntil) hurt(y < w.gapY ? 'top' : 'bottom');
      }
      if (!w.passed && w.x < fx - r - 14) {
        w.passed = true;
        if (!w.hit) { score++; kit.tone(880, 0.1); act.mood?.('joy', 1, 1e9); }
      }
    }
    walls = walls.filter((w) => w.x > -40);
  }

  function hurt(side) {
    hearts--;
    hurtUntil = performance.now() + 900;
    act.bump?.(side, 1);
    kit.tone(140, 0.3, 'square', 0.07);
    act.mood?.(hearts > 0 ? 'fear' : 'sadness', 1, 1e9);
    if (hearts <= 0) {
      over = true;
      const result = kit.record(score, `${range().name} voice`);
      best = result.best;
      setTimeout(() => {
        if (!over || hearts > 0) return;
        kit.screen({ icon: '🎶', title: 'Sing-off', score, scoreLabel: 'Walls', result, sub: `${range().name} voice`,
          onPlay: newRun, onExit: () => events.exit?.() });
        if (result.isBest) kit.tone(1046, 0.4);
      }, 1100);
    }
  }

  function draw() {
    const dpr = canvas.dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(10, 0, 30, 0.3)';
    g.fillRect(0, 0, W, H);
    // Note lines: a faint line per C and G, so the height reads as notes.
    g.font = '10px system-ui'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (let n = 24; n < 96; n++) {
      if (n % 12 !== 0 && n % 12 !== 7) continue;
      const f = 440 * 2 ** ((n - 69) / 12);
      if (f < range().lo || f > range().hi) continue;
      const ly = yOf(f);
      g.strokeStyle = n % 12 === 0 ? 'rgba(160, 190, 255, 0.22)' : 'rgba(160, 190, 255, 0.1)';
      g.beginPath(); g.moveTo(0, ly); g.lineTo(W, ly); g.stroke();
      g.fillStyle = 'rgba(160, 190, 255, 0.45)';
      g.fillText(noteName(f), 4, ly - 7);
    }
    // Walls of dots, each with its gap and the note that flies through it.
    for (const w of walls) {
      const top = w.gapY - w.gapH / 2, bottom = w.gapY + w.gapH / 2;
      g.fillStyle = w.hit ? 'rgba(255, 90, 90, 0.85)' : 'rgba(150, 210, 255, 0.85)';
      for (let yy = 8; yy < H; yy += 14) {
        if (yy > top && yy < bottom) continue;
        for (const dx of [-7, 7]) { g.beginPath(); g.arc(w.x + dx, yy + (dx > 0 ? 7 : 0), 3.2, 0, Math.PI * 2); g.fill(); }
      }
      g.fillStyle = 'rgba(255, 255, 255, 0.8)';
      g.textAlign = 'center';
      g.fillText(noteName(hzAt(w.gapY)), w.x, w.gapY);
      g.textAlign = 'left';
    }
    // The note you sing, by the face.
    if (hz) {
      g.fillStyle = '#fff'; g.font = `16px ${DISPLAY}`;
      g.fillText(noteName(hz), W * 0.28 + fw * 0.55, y);
    }
    hud.set('walls', score);
    hud.set('note', hz ? noteName(hz) : '–');
    if (hearts !== shownHearts) {
      shownHearts = hearts;
      const h = Math.max(0, hearts);
      hud.html('hearts', `<span style="color:#ff4f6d">${'♥'.repeat(h)}</span><span style="color:#ffffff40">${'♥'.repeat(3 - h)}</span>`);
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (innerWidth !== W || innerHeight !== H) fit();
    step(dt);
    kit.placeFace(W * 0.28, y, fw, { opacity: performance.now() < hurtUntil ? String(0.5 + 0.5 * Math.sin(now / 40)) : '1' });
    draw();
  }

  showRange();
  fit();
  y = H * 0.6;
  kit.screen({ icon: '🎶', title: 'Sing-off', sub: INTRO, onPlay: newRun, onExit: () => events.exit?.() });
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      cancelAnimationFrame(raf);
      for (const tr of stream?.getTracks?.() ?? []) tr.stop();
      audio?.close?.().catch(() => {});
      act.pose?.(null);
      kit.stop();
    },
    get state() { return { score, hearts, over, hz, y, walls: walls.length }; },
  };
}
