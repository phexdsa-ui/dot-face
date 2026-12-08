// Herd Guard: cows graze in the middle of a meadow and lumberjacks walk in
// from the edges to throw axes at them. The dot face is the guard: pull back
// anywhere (like a slingshot, as in Pool) and let go to fling it. It bowls
// lumberjacks over and knocks flying axes away; a knocked-away axe that hits
// a lumberjack bowls him over too (a trick shot). A cow hit by an axe runs
// off the meadow, and with the last cow gone the game is over.
//
// Waves: each brings more lumberjacks, faster, with shorter wind-ups; from
// wave 3 some wear hard hats and take two hits. A cleared wave pays 25 per
// cow per wave number, and after every second wave a lost cow comes home.
// Scoring: 100 for a lumberjack, 200 for the second in the same fling, 300
// for the third...; 150 for a trick shot; 25 for an axe knocked away.
//
//   const game = createHerdGuard({ host, face, events, act });
//   game.stop();
//
// face:   the element holding the dot face (the game moves and sizes it)
// act:    { mood(name, intensity, seconds), bump(side, strength) } from overlay.html
// events: { exit() }
//
// The cows and lumberjacks are drawn here in dots (stippled sprites); their
// look is Pointella identity art (NOTICE.md), the code is MIT.

import { createKit, DISPLAY, TEXT } from './kit.js';

export const HERD = 5;
// What wave n brings: lumberjacks in all, at most this many at once, seconds
// between them, the share in hard hats, and a speed factor.
export function waveOf(n) {
  return {
    total: 2 + 2 * n,
    at: Math.min(7, 1 + n),
    gap: Math.max(0.8, 2.6 - 0.2 * n),
    big: n >= 3 ? Math.min(0.4, 0.15 + 0.05 * (n - 3)) : 0,
    speed: 1 + 0.06 * (n - 1),
  };
}
export const comboPoints = (n) => 100 * n; // the n-th lumberjack of one fling

// ---------- the art: drawn in solid shapes, then turned into dots ----------
const ell = (g, x, y, rx, ry, fill, rot = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill(); };
const rect = (g, x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };

// A cow seen from the side, facing right. frame: 0, 1 walking; 'graze' head down.
function drawCow(g, w, h, frame) {
  const step = frame === 1 ? 0.035 : frame === 0 ? -0.035 : 0;
  const legs = [[0.3, step], [0.4, -step], [0.6, -step], [0.7, step]];
  for (const [lx, s] of legs) {
    rect(g, (lx + s) * w, 0.55 * h, 0.075 * w, 0.36 * h, '#e9e4da');
    rect(g, (lx + s) * w, 0.86 * h, 0.075 * w, 0.08 * h, '#2a2220');
  }
  // Tail with its tuft.
  g.strokeStyle = '#e9e4da'; g.lineWidth = 0.035 * w; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0.18 * w, 0.4 * h); g.quadraticCurveTo(0.08 * w, 0.5 * h, 0.11 * w, 0.68 * h); g.stroke();
  ell(g, 0.11 * w, 0.7 * h, 0.03 * w, 0.05 * h, '#2a2220');
  ell(g, 0.5 * w, 0.5 * h, 0.34 * w, 0.24 * h, '#f6f3ec');
  ell(g, 0.42 * w, 0.42 * h, 0.11 * w, 0.09 * h, '#22201f', 0.3);
  ell(g, 0.62 * w, 0.57 * h, 0.08 * w, 0.075 * h, '#22201f', -0.4);
  ell(g, 0.27 * w, 0.56 * h, 0.06 * w, 0.065 * h, '#22201f');
  ell(g, 0.56 * w, 0.73 * h, 0.06 * w, 0.045 * h, '#f2a0b4');
  const down = frame === 'graze';
  const hx = down ? 0.86 * w : 0.84 * w, hy = down ? 0.64 * h : 0.34 * h;
  // Horns and ears, then the head, its patch, the pink snout, an eye.
  ell(g, hx - 0.06 * w, hy - 0.14 * h, 0.022 * w, 0.06 * h, '#efe2b8', -0.5);
  ell(g, hx + 0.03 * w, hy - 0.15 * h, 0.022 * w, 0.06 * h, '#efe2b8', 0.4);
  ell(g, hx - 0.11 * w, hy - 0.06 * h, 0.05 * w, 0.03 * h, '#d8cfc2', -0.4);
  ell(g, hx, hy, 0.11 * w, 0.15 * h, '#f6f3ec');
  ell(g, hx - 0.03 * w, hy - 0.07 * h, 0.06 * w, 0.06 * h, '#22201f');
  ell(g, hx + 0.045 * w, hy + 0.09 * h, 0.08 * w, 0.065 * h, '#f2a0b4');
  ell(g, hx + 0.03 * w, hy + 0.09 * h, 0.012 * w, 0.015 * h, '#9a4a5e');
  ell(g, hx + 0.075 * w, hy + 0.09 * h, 0.012 * w, 0.015 * h, '#9a4a5e');
  ell(g, hx + 0.05 * w, hy - 0.03 * h, 0.02 * w, 0.025 * h, '#111');
}

// An axe drawn along +y from (0, 0): the handle, the blade at the far end.
function drawAxe(g, len, angle, x, y) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.strokeStyle = '#8a5a2b'; g.lineWidth = len * 0.11; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, len); g.stroke();
  g.fillStyle = '#b9c3cc';
  g.beginPath(); g.moveTo(-len * 0.04, len * 0.72); g.lineTo(len * 0.38, len * 0.62); g.lineTo(len * 0.42, len * 1.02);
  g.lineTo(-len * 0.04, len * 0.95); g.closePath(); g.fill();
  g.fillStyle = '#eef3f7'; g.fillRect(len * 0.34, len * 0.64, len * 0.07, len * 0.36);
  g.restore();
}

// A lumberjack facing right. frame: 0, 1 walking (axe at his side); 'aim'
// (axe up over his head); 'empty' (just thrown). hat: beanie, hard, none.
function drawJack(g, w, h, frame, hat) {
  const step = frame === 1 ? 0.05 : frame === 0 ? -0.05 : 0;
  rect(g, (0.33 + step) * w, 0.62 * h, 0.14 * w, 0.3 * h, '#2f4f8f');
  rect(g, (0.53 - step) * w, 0.62 * h, 0.14 * w, 0.3 * h, '#2a4683');
  rect(g, (0.3 + step) * w, 0.9 * h, 0.2 * w, 0.08 * h, '#3a2414');
  rect(g, (0.52 - step) * w, 0.9 * h, 0.2 * w, 0.08 * h, '#3a2414');
  // The plaid shirt.
  g.fillStyle = '#c62f2f';
  g.beginPath(); g.roundRect(0.24 * w, 0.33 * h, 0.52 * w, 0.33 * h, 0.08 * w); g.fill();
  for (const yy of [0.4, 0.5, 0.6]) rect(g, 0.24 * w, yy * h, 0.52 * w, 0.03 * h, '#5e1212');
  for (const xx of [0.36, 0.5, 0.64]) rect(g, xx * w, 0.33 * h, 0.035 * w, 0.33 * h, '#7a1818');
  rect(g, 0.24 * w, 0.6 * h, 0.52 * w, 0.04 * h, '#3a2414'); // belt
  // Arms and the axe.
  g.strokeStyle = '#b02a2a'; g.lineWidth = 0.12 * w; g.lineCap = 'round';
  if (frame === 'aim') {
    drawAxe(g, 0.62 * h, Math.PI * 0.82, 0.5 * w, 0.08 * h);
    g.beginPath(); g.moveTo(0.62 * w, 0.38 * h); g.lineTo(0.56 * w, 0.12 * h); g.stroke();
    ell(g, 0.55 * w, 0.1 * h, 0.06 * w, 0.045 * h, '#e9b48c');
  } else {
    if (frame !== 'empty') drawAxe(g, 0.55 * h, Math.PI * 1.12, 0.78 * w, 0.62 * h);
    g.beginPath(); g.moveTo(0.68 * w, 0.38 * h); g.lineTo(0.78 * w, 0.6 * h); g.stroke();
    ell(g, 0.79 * w, 0.62 * h, 0.06 * w, 0.045 * h, '#e9b48c');
  }
  g.beginPath(); g.moveTo(0.3 * w, 0.38 * h); g.lineTo(0.24 * w, 0.6 * h); g.stroke();
  // Head: face, big beard, an eye, the hat.
  ell(g, 0.52 * w, 0.21 * h, 0.17 * w, 0.13 * h, '#e9b48c');
  g.fillStyle = '#6b3b1e';
  g.beginPath(); g.moveTo(0.36 * w, 0.2 * h); g.quadraticCurveTo(0.5 * w, 0.46 * h, 0.7 * w, 0.22 * h);
  g.quadraticCurveTo(0.62 * w, 0.3 * h, 0.5 * w, 0.27 * h); g.closePath(); g.fill();
  ell(g, 0.6 * w, 0.17 * h, 0.022 * w, 0.02 * h, '#111');
  rect(g, 0.53 * w, 0.13 * h, 0.1 * w, 0.015 * h, '#4a2a14'); // a cross brow
  if (hat === 'beanie') {
    ell(g, 0.52 * w, 0.1 * h, 0.17 * w, 0.09 * h, '#d33a2c');
    rect(g, 0.34 * w, 0.1 * h, 0.36 * w, 0.04 * h, '#f1ece2');
    ell(g, 0.52 * w, 0.01 * h, 0.04 * w, 0.03 * h, '#f1ece2');
  } else if (hat === 'hard') {
    ell(g, 0.52 * w, 0.11 * h, 0.19 * w, 0.1 * h, '#f2c230');
    rect(g, 0.3 * w, 0.11 * h, 0.44 * w, 0.035 * h, '#d9a516');
  } else ell(g, 0.5 * w, 0.11 * h, 0.16 * w, 0.06 * h, '#6b3b1e');
}

// The dot face of the start screen: a ring of dots, eyes, a grin.
function drawDotFace(g, x, y, r, t, spin = 0) {
  g.save(); g.translate(x, y); g.rotate(spin);
  g.shadowColor = 'rgba(140, 210, 255, 0.9)'; g.shadowBlur = r * 0.5;
  g.fillStyle = '#d8f0ff';
  const dot = (px, py, s) => { g.beginPath(); g.arc(px, py, s, 0, Math.PI * 2); g.fill(); };
  for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; dot(Math.cos(a) * r, Math.sin(a) * r * 1.12, r * 0.06); }
  for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; dot(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.8, r * 0.04); }
  const blink = Math.sin(t * 2.2) > 0.97 ? 0.3 : 1;
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2; dot(s * r * 0.36 + Math.cos(a) * r * 0.12, -r * 0.2 + Math.sin(a) * r * 0.12 * blink, r * 0.05);
  }
  for (let k = 0; k <= 8; k++) { const a = Math.PI * (0.15 + 0.7 * k / 8); dot(Math.cos(a) * r * 0.45, r * 0.15 + Math.sin(a) * r * 0.35, r * 0.055); }
  g.restore();
}

// Draws once in solid shapes, then repaints it as coloured dots on a jittered
// grid: the Pointella look. The solid shape stays faintly under the dots so a
// small sprite still reads.
function stipple(wCss, hCss, dpr, draw, cell) {
  const w = Math.max(2, Math.ceil(wCss * dpr)), h = Math.max(2, Math.ceil(hCss * dpr));
  const mask = document.createElement('canvas');
  mask.width = w; mask.height = h;
  const m = mask.getContext('2d', { willReadFrequently: true });
  m.scale(dpr, dpr);
  draw(m, wCss, hCss);
  const px = m.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const o = out.getContext('2d');
  o.globalAlpha = 0.35;
  o.drawImage(mask, 0, 0);
  o.globalAlpha = 1;
  const s = Math.max(1.6, cell * dpr);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = s / 2; y < h; y += s) {
    for (let x = s / 2; x < w; x += s) {
      const jx = Math.min(w - 1, Math.max(0, Math.round(x + (rnd() - 0.5) * s * 0.5)));
      const jy = Math.min(h - 1, Math.max(0, Math.round(y + (rnd() - 0.5) * s * 0.5)));
      const i = (jy * w + jx) * 4;
      if (px[i + 3] < 110) continue;
      o.fillStyle = `rgb(${px[i]}, ${px[i + 1]}, ${px[i + 2]})`;
      o.beginPath(); o.arc(jx, jy, s * 0.56, 0, Math.PI * 2); o.fill();
    }
  }
  return { img: out, w: wCss, h: hCss };
}

function makeSprites(cowH, jackH, dpr) {
  const cache = new Map();
  const get = (key, w, h, draw, cell) => {
    if (!cache.has(key)) cache.set(key, stipple(w, h, dpr, draw, cell));
    return cache.get(key);
  };
  return {
    cow: (frame) => get(`cow:${frame}`, cowH * 1.5, cowH, (g, w, h) => drawCow(g, w, h, frame), cowH / 26),
    jack: (frame, hat) => get(`jack:${frame}:${hat}`, jackH * 0.9, jackH, (g, w, h) => drawJack(g, w, h, frame, hat), jackH / 30),
  };
}

function drawSprite(g, sp, x, y, dir = 1, spin = 0, scale = 1) {
  g.save();
  g.translate(x, y);
  if (spin) g.rotate(spin);
  g.scale(dir < 0 ? -scale : scale, scale);
  g.drawImage(sp.img, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
  g.restore();
}

// The start screen's own look.
let styled = false;
function addStyle() {
  if (styled) return;
  styled = true;
  const css = document.createElement('style');
  css.textContent = `
    .dfg-screen.hg-start { background: radial-gradient(circle at 50% 18%, #2f6b2c 0, #173a1d 45%, #0a160c 100%); gap: 10px; }
    .hg-scene { width: min(360px, 92vw); height: 160px; border-radius: 18px; flex: none;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.12); }
    .hg-title { font: clamp(40px, 13vw, 66px) ${DISPLAY}; line-height: 0.95; text-align: center; margin: 4px 0 0;
      color: #fff6d8; text-shadow: 0 3px 0 #8a3b12, 0 6px 0 #4a1e08, 0 10px 24px rgba(0, 0, 0, 0.6);
      animation: hg-bob 2.4s ease-in-out infinite; }
    .hg-title span { display: inline-block; animation: hg-hop 2.4s ease-in-out infinite; }
    @keyframes hg-bob { 0%, 100% { transform: rotate(-2deg); } 50% { transform: rotate(2deg) scale(1.03); } }
    @keyframes hg-hop { 0%, 100% { transform: none; } 50% { transform: translateY(-4px); } }
    .hg-tag { font: 600 16px ${TEXT}; color: #ffe9b0; text-align: center; max-width: 340px; }
    .hg-chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; max-width: 380px; }
    .hg-chip { font: 600 13px ${TEXT}; color: #f3fbe9; padding: 7px 12px; border-radius: 16px;
      background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2); white-space: nowrap; }
    .dfg-screen.hg-start .dfg-play { background: linear-gradient(90deg, #ffd166, #ff9f43 50%, #ff6b4a);
      box-shadow: 0 6px 22px rgba(255, 140, 60, 0.5); animation: hg-pulse 1.2s ease-in-out infinite; }
    @keyframes hg-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); } }
  `;
  document.head.append(css);
}

export function createHerdGuard({ host, face, events = {}, act = {}, rng = Math.random }) {
  addStyle();
  const kit = createKit({ host, face, name: 'herd-guard' });
  const canvas = kit.canvas();
  const g = canvas.getContext('2d');
  const hint = kit.label();
  const hud = kit.hud({
    icon: '🐄', title: 'Herd Guard',
    stats: [['score', 'Score'], ['wave', 'Wave'], ['herd', 'Herd']],
    buttons: [['↺', () => newRun()], ['✕', () => events.exit?.()]],
  });

  let W = 0, H = 0, U = 1, TOP = 52;
  let FR = 30, CR = 22, JR = 20, AR = 12; // hit radii: face, cow, lumberjack, axe
  let sprites = null, bg = null;
  const fc = { x: 0, y: 0, vx: 0, vy: 0 };
  let cows = [], jacks = [], axes = [], pops = [];
  let aim = null, cancelled = -Infinity;
  let score = 0, wave = 0, spec = waveOf(1), spawned = 0, spawnAt = 0, phase = 'rest', restUntil = 0;
  let knocked = 0, blocked = 0, combo = 0, bestCombo = 0, flings = 0;
  let banner = null; // { text, sub, until }
  let t = 0, over = true, raf = 0, last = performance.now(), moodAt = 0;

  function fit() {
    const ow = W, oh = H;
    W = innerWidth; H = innerHeight; U = Math.min(W, H);
    TOP = hud.height;
    canvas.fit();
    FR = U * 0.075; CR = U * 0.06; JR = U * 0.055; AR = U * 0.03;
    sprites = makeSprites(U * 0.12, U * 0.15, canvas.dpr);
    bg = meadow();
    if (ow && oh && (ow !== W || oh !== H)) { // the phone turned: keep everything in place
      const kx = W / ow, ky = H / oh;
      for (const o of [fc, ...cows, ...jacks, ...axes]) { o.x *= kx; o.y *= ky; }
    }
  }

  // The meadow, drawn once per size: see-through green and grass in dots.
  function meadow() {
    const c = document.createElement('canvas');
    const dpr = canvas.dpr;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    const m = c.getContext('2d');
    m.scale(dpr, dpr);
    const grd = m.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, 'rgba(30, 90, 40, 0.62)');
    grd.addColorStop(1, 'rgba(20, 70, 30, 0.72)');
    m.fillStyle = grd; m.fillRect(0, 0, W, H);
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < (W * H) / 260; i++) {
      m.fillStyle = `hsla(${95 + rnd() * 40}, 60%, ${30 + rnd() * 30}%, ${0.35 + rnd() * 0.4})`;
      m.beginPath(); m.arc(rnd() * W, rnd() * H, 0.8 + rnd() * 1.8, 0, Math.PI * 2); m.fill();
    }
    for (let i = 0; i < (W * H) / 9000; i++) { // flowers
      const x = rnd() * W, y = rnd() * H, hue = [50, 0, 300, 200][Math.floor(rnd() * 4)];
      m.fillStyle = `hsla(${hue}, 90%, 80%, 0.8)`;
      for (let k = 0; k < 5; k++) { const a = k * 1.257; m.beginPath(); m.arc(x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6, 1.6, 0, Math.PI * 2); m.fill(); }
      m.fillStyle = '#ffd84a'; m.beginPath(); m.arc(x, y, 1.4, 0, Math.PI * 2); m.fill();
    }
    // The pasture: a lighter patch in the middle where the herd grazes.
    const p = pasture();
    const glow = m.createRadialGradient(W / 2, (p.y0 + p.y1) / 2, 0, W / 2, (p.y0 + p.y1) / 2, Math.max(p.x1 - p.x0, p.y1 - p.y0) * 0.75);
    glow.addColorStop(0, 'rgba(150, 220, 110, 0.25)');
    glow.addColorStop(1, 'rgba(150, 220, 110, 0)');
    m.fillStyle = glow; m.fillRect(0, 0, W, H);
    return c;
  }

  const pasture = () => {
    const fh = H - TOP;
    return { x0: W * 0.24, x1: W * 0.76, y0: TOP + fh * 0.3, y1: TOP + fh * 0.68 };
  };
  const spot = () => { const p = pasture(); return { x: p.x0 + rng() * (p.x1 - p.x0), y: p.y0 + rng() * (p.y1 - p.y0) }; };
  const liveCows = () => cows.filter((c) => !c.lost);
  const activeJacks = () => jacks.filter((j) => j.state !== 'down');

  function newCow(x, y) {
    return { x, y, vx: 0, vy: 0, dir: rng() < 0.5 ? -1 : 1, lost: false, gone: false, mode: 'graze', t: rng() * 2, to: null, walk: rng() };
  }

  function newRun() {
    kit.closeScreen();
    fit();
    cows = []; jacks = []; axes = []; pops = [];
    for (let i = 0; i < HERD; i++) {
      let s = spot();
      for (let k = 0; k < 20 && cows.some((c) => Math.hypot(c.x - s.x, c.y - s.y) < CR * 2.6); k++) s = spot();
      cows.push(newCow(s.x, s.y));
    }
    Object.assign(fc, { x: W / 2, y: TOP + (H - TOP) * 0.86, vx: 0, vy: 0 });
    score = 0; knocked = 0; blocked = 0; combo = 0; bestCombo = 0; flings = 0; t = 0; over = false; aim = null;
    hint.style.top = `${TOP + 14}px`;
    hint.textContent = 'Pull back anywhere, let go to fling the face';
    startWave(1);
    act.mood?.('joy', 0.6, 2);
  }

  function startWave(n) {
    wave = n;
    spec = waveOf(n);
    spawned = 0;
    spawnAt = t + 2;
    phase = 'fight';
    banner = { text: `Wave ${n}`, sub: n === 1 ? 'Here come the lumberjacks!' : n === 3 ? 'Hard hats take two hits' : '', until: t + 2 };
    kit.tone(392, 0.15, 'triangle', 0.08);
    setTimeout(() => kit.tone(523, 0.2, 'triangle', 0.08), 140);
  }

  function spawnJack() {
    const side = rng() < 0.15 ? 'top' : ['left', 'right', 'bottom'][Math.floor(rng() * 3)];
    const fy = TOP + JR + rng() * (H - TOP - 2 * JR), fx = JR + rng() * (W - 2 * JR);
    const [x, y] = side === 'left' ? [-JR * 1.5, fy] : side === 'right' ? [W + JR * 1.5, fy] : side === 'top' ? [fx, TOP - JR] : [fx, H + JR * 1.5];
    const big = rng() < spec.big;
    jacks.push({ x, y, vx: 0, vy: 0, big, hp: big ? 2 : 1, hat: big ? 'hard' : 'beanie', state: 'walk', t: 0,
      dir: x < W / 2 ? 1 : -1, walk: rng(), target: null, retarget: 0, spin: 0, turn: 0, fade: 1, warned: false });
    spawned++;
  }

  // ---------- touch: pull back anywhere, let go to fling the face ----------
  const maxPull = () => U * 0.35;
  const maxSpeed = () => U * 3.6;
  const cancelR = () => Math.max(30, FR * 0.9);
  const inCancel = () => aim && Math.hypot(aim.x - aim.sx, aim.y - aim.sy) < cancelR();
  canvas.addEventListener('pointerdown', (e) => {
    if (aim && e.pointerId !== aim.id) { aim = null; cancelled = performance.now(); return; } // a second finger calls it off
    if (over) return;
    aim = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!aim || e.pointerId !== aim.id) return;
    aim.x = e.clientX; aim.y = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    if (!aim || e.pointerId !== aim.id) return;
    aim.x = e.clientX; aim.y = e.clientY;
    const off = inCancel();
    const dx = aim.sx - aim.x, dy = aim.sy - aim.y, d = Math.hypot(dx, dy);
    aim = null;
    if (off) { cancelled = performance.now(); return; }
    fling(dx / d, dy / d, Math.min(1, d / maxPull()));
  });
  // A swipe in from a system bar (or anything else taking the finger) ends the
  // aim without a shot; the game goes on.
  const drop = () => { aim = null; };
  canvas.addEventListener('pointercancel', drop);
  addEventListener('blur', drop);

  function fling(nx, ny, power) {
    if (over) return;
    const sp = maxSpeed() * Math.max(0.15, power);
    fc.vx = nx * sp; fc.vy = ny * sp;
    combo = 0;
    flings++;
    hint.textContent = '';
    kit.tone(240 + power * 300, 0.15, 'triangle', 0.08);
    mood('anger', 0.5, 0.8);
  }

  function mood(name, k, s, force = false) {
    if (!force && t - moodAt < 0.6) return;
    moodAt = t;
    act.mood?.(name, k, s);
  }
  const sideOf = (nx, ny) => (Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'right' : 'left') : (ny > 0 ? 'bottom' : 'top'));

  // ---------- the world ----------
  function stepFace(dt) {
    fc.x += fc.vx * dt; fc.y += fc.vy * dt;
    const sp = Math.hypot(fc.vx, fc.vy);
    if (sp > 0) {
      const ns = Math.max(0, sp * Math.exp(-1.4 * dt) - U * 0.25 * dt);
      fc.vx *= ns / sp; fc.vy *= ns / sp;
    }
    const wall = (axis, edge, lo, hi) => {
      const v = axis === 'x' ? 'vx' : 'vy';
      if (fc[axis] < lo) { fc[axis] = lo; if (fc[v] < 0) hitWall(v, edge); }
      if (fc[axis] > hi) { fc[axis] = hi; if (fc[v] > 0) hitWall(v, edge === 'left' ? 'right' : 'bottom'); }
    };
    wall('x', 'left', FR, W - FR);
    wall('y', 'top', TOP + FR, H - FR);
  }
  function hitWall(v, edge) {
    const speed = Math.abs(fc[v]);
    fc[v] = -fc[v] * 0.7;
    if (speed > U * 0.6) act.bump?.(edge, Math.min(1, speed / maxSpeed()));
  }

  function stepCows(dt) {
    for (const c of cows) {
      if (c.gone) continue;
      if (c.lost) { // running off the meadow, mooing
        c.x += c.vx * dt; c.y += c.vy * dt; c.walk += dt * 6;
        if (c.x < -U * 0.3 || c.x > W + U * 0.3 || c.y > H + U * 0.3 || c.y < TOP - U * 0.3) c.gone = true;
        continue;
      }
      if (c.home) { // a lost cow coming back from the edge
        const dx = c.home.x - c.x, dy = c.home.y - c.y, d = Math.hypot(dx, dy);
        if (d < 4) c.home = null;
        else { const s = U * 0.25; c.x += (dx / d) * s * dt; c.y += (dy / d) * s * dt; c.dir = Math.sign(dx) || c.dir; c.walk += dt * 5; }
        continue;
      }
      c.t -= dt;
      if (c.t <= 0) {
        if (c.mode === 'graze') { c.mode = 'walk'; c.to = spot(); c.t = 2 + rng() * 3; } else { c.mode = 'graze'; c.t = 2 + rng() * 3; }
      }
      if (c.mode === 'walk' && c.to) {
        const dx = c.to.x - c.x, dy = c.to.y - c.y, d = Math.hypot(dx, dy);
        if (d < 3) { c.mode = 'graze'; c.t = 2 + rng() * 3; } else {
          const s = U * 0.05;
          c.x += (dx / d) * s * dt; c.y += (dy / d) * s * dt;
          c.dir = Math.sign(dx) || c.dir; c.walk += dt * 3;
        }
      }
      // A nudge by the face, and some room between cows.
      c.x += c.vx * dt; c.y += c.vy * dt;
      c.vx *= Math.exp(-6 * dt); c.vy *= Math.exp(-6 * dt);
      for (const o of cows) {
        if (o === c || o.lost || o.gone) continue;
        const dx = c.x - o.x, dy = c.y - o.y, d = Math.hypot(dx, dy) || 1;
        if (d < CR * 2) { c.x += (dx / d) * (CR * 2 - d) * 0.5; c.y += (dy / d) * (CR * 2 - d) * 0.5; }
      }
      c.x = Math.min(W - CR, Math.max(CR, c.x));
      c.y = Math.min(H - CR, Math.max(TOP + CR, c.y));
    }
    cows = cows.filter((c) => !c.gone);
  }

  function nearestCow(x, y) {
    let best = null, bd = Infinity;
    for (const c of cows) {
      if (c.lost || c.home) continue;
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function stepJacks(dt) {
    const range = U * 0.36;
    for (const j of jacks) {
      if (j.state === 'down' || j.state === 'stun') { // sliding away from the hit
        j.x += j.vx * dt; j.y += j.vy * dt;
        j.vx *= Math.exp(-2.2 * dt); j.vy *= Math.exp(-2.2 * dt);
        j.spin += j.turn * dt; j.turn *= Math.exp(-1.5 * dt);
        j.t -= dt;
        if (j.state === 'down' && j.t < 0) j.fade -= dt * 1.6;
        if (j.state === 'stun' && j.t <= 0) { j.state = 'walk'; j.spin = 0; }
        continue;
      }
      j.retarget -= dt;
      if (!j.target || j.target.lost || j.target.home || j.retarget <= 0) { j.target = nearestCow(j.x, j.y); j.retarget = 1; }
      const c = j.target;
      if (!c) continue;
      const dx = c.x - j.x, dy = c.y - j.y, d = Math.hypot(dx, dy) || 1;
      j.dir = Math.sign(dx) || j.dir;
      const speed = U * 0.09 * spec.speed * (j.big ? 0.75 : 1);
      const walkTo = () => { j.x += (dx / d) * speed * dt; j.y += (dy / d) * speed * dt; j.walk += dt * 4; };
      if (j.state === 'walk') {
        if (d > range) walkTo();
        else {
          j.state = 'aim';
          j.t = Math.max(0.6, 1.15 - 0.05 * wave);
          kit.tone(880, 0.06, 'square', 0.03);
          if (!j.warned) { j.warned = true; mood('surprise', 0.6, 0.8); }
        }
      } else if (j.state === 'aim') {
        j.t -= dt;
        if (j.t <= 0) { throwAxe(j, c); j.state = 'reload'; j.t = Math.max(1.3, 3 - 0.15 * wave); }
      } else if (j.state === 'reload') {
        j.t -= dt;
        if (d > range * 1.15) walkTo();
        if (j.t <= 0) j.state = 'walk';
      }
    }
    jacks = jacks.filter((j) => j.fade > 0 && j.x > -W && j.x < W * 2 && j.y > -H && j.y < H * 2);
  }

  function throwAxe(j, c) {
    const hx = j.x + j.dir * JR * 0.4, hy = j.y - JR * 1.1;
    const dx = c.x - hx, dy = c.y - hy, d = Math.hypot(dx, dy) || 1;
    const sp = U * 0.42 * (1 + 0.04 * (wave - 1));
    axes.push({ x: hx, y: hy, vx: (dx / d) * sp, vy: (dy / d) * sp, spin: 0, turn: j.dir * 13, state: 'fly', dist: 0, max: d * 1.2 + CR, life: 0 });
    kit.tone(520, 0.12, 'sawtooth', 0.03);
  }

  function stepAxes(dt) {
    for (const a of axes) {
      a.x += a.vx * dt; a.y += a.vy * dt;
      if (a.state === 'stuck') { a.life -= dt; continue; }
      a.spin += a.turn * dt;
      if (a.state === 'fly') {
        a.dist += Math.hypot(a.vx, a.vy) * dt;
        // The face is in the way: knocked off, and now it hits lumberjacks instead.
        const fx = a.x - fc.x, fy = a.y - fc.y, fd = Math.hypot(fx, fy) || 1;
        if (fd < FR + AR) {
          const sp = Math.max(Math.hypot(a.vx, a.vy) * 1.6, Math.hypot(fc.vx, fc.vy) * 1.1, U * 1.2);
          a.vx = (fx / fd) * sp + fc.vx * 0.3; a.vy = (fy / fd) * sp + fc.vy * 0.3;
          a.state = 'friendly'; a.life = 1.6; a.turn *= -1.5;
          blocked++; score += 25;
          pops.push({ x: a.x, y: a.y - 10, t: 0, label: '+25', hue: 190 });
          kit.tone(1400, 0.07, 'square', 0.04);
          act.bump?.(sideOf(fx, fy), 0.4);
          continue;
        }
        const hit = cows.find((c) => !c.lost && !c.home && Math.hypot(c.x - a.x, c.y - a.y) < CR + AR * 0.4);
        if (hit) { loseCow(hit, a); a.state = 'stuck'; a.vx = 0; a.vy = 0; a.life = 1.5; continue; }
        if (a.dist >= a.max) { a.state = 'stuck'; a.vx = 0; a.vy = 0; a.life = 2.5; }
      } else { // friendly: bowls over lumberjacks on its way out
        a.life -= dt;
        a.vx *= Math.exp(-0.8 * dt); a.vy *= Math.exp(-0.8 * dt);
        for (const j of jacks) {
          if (j.state === 'down' || Math.hypot(j.x - a.x, j.y - a.y) > JR + AR) continue;
          knock(j, a.vx, a.vy, true);
          a.life = Math.min(a.life, 0.25);
        }
      }
    }
    axes = axes.filter((a) => a.life > 0 || a.state === 'fly');
  }

  function collideFace() {
    const sp = Math.hypot(fc.vx, fc.vy);
    for (const j of jacks) {
      if (j.state === 'down') continue;
      const dx = j.x - fc.x, dy = j.y - fc.y, d = Math.hypot(dx, dy) || 1;
      if (d >= FR + JR) continue;
      const nx = dx / d, ny = dy / d;
      if (j.state !== 'stun' && sp > U * 0.45) {
        if (j.big && j.hp > 1) { // the hard hat flies off: one more hit
          j.hp--; j.hat = 'none'; j.state = 'stun'; j.t = 1.2;
          j.vx = nx * sp * 0.5; j.vy = ny * sp * 0.5; j.turn = (rng() < 0.5 ? -1 : 1) * 3;
          score += 50;
          pops.push({ x: j.x, y: j.y - JR * 1.5, t: 0, label: 'Hat off! +50', hue: 45 });
          pops.push({ x: j.x, y: j.y - JR, t: 0, hat: true, vx: nx * U * 0.6, vy: -U * 0.9 });
          kit.tone(700, 0.08, 'square', 0.05);
          act.bump?.(sideOf(nx, ny), 0.6);
        } else knock(j, fc.vx + nx * sp * 0.3, fc.vy + ny * sp * 0.3, false);
        fc.vx *= 0.82; fc.vy *= 0.82;
      } else { // slow: the face just stands in his way
        const push = FR + JR - d;
        j.x += nx * push; j.y += ny * push;
      }
    }
    for (const c of cows) {
      if (c.lost) continue;
      const dx = c.x - fc.x, dy = c.y - fc.y, d = Math.hypot(dx, dy) || 1;
      if (d >= FR + CR) continue;
      const push = FR + CR - d;
      c.x += (dx / d) * push; c.y += (dy / d) * push;
      c.vx += (dx / d) * sp * 0.15; c.vy += (dy / d) * sp * 0.15;
      if (sp > U * 0.5 && rng() < 0.3) kit.tone(160, 0.25, 'sine', 0.05); // a moo, of sorts
    }
  }

  function knock(j, vx, vy, trick) {
    j.state = 'down'; j.t = 0.5; j.fade = 1;
    j.vx = vx * 0.9; j.vy = vy * 0.9 - U * 0.3;
    j.turn = (vx >= 0 ? 1 : -1) * (9 + rng() * 5);
    knocked++;
    let pts;
    if (trick) pts = 150;
    else { combo++; bestCombo = Math.max(bestCombo, combo); pts = comboPoints(combo); }
    score += pts;
    pops.push({ x: j.x, y: j.y - JR * 1.4, t: 0, label: trick ? `Trick shot! +${pts}` : combo > 1 ? `×${combo}! +${pts}` : `+${pts}`, hue: trick ? 280 : combo > 1 ? 30 : 50, big: trick || combo > 1 });
    pops.push({ x: j.x, y: j.y, t: 0, burst: true });
    kit.tone(trick ? 990 : 330 + combo * 110, 0.14, 'triangle', 0.09);
    mood('joy', 1, 1.5, true);
    const n = Math.hypot(vx, vy) || 1;
    act.bump?.(sideOf(vx / n, vy / n), 0.7);
  }

  function loseCow(c, a) {
    c.lost = true;
    const away = c.x < W / 2 ? -1 : 1;
    c.vx = away * U * 1.1; c.vy = (rng() - 0.5) * U * 0.3; c.dir = away;
    pops.push({ x: c.x, y: c.y - CR * 1.6, t: 0, label: 'Moo!', hue: 0, big: true });
    kit.tone(140, 0.45, 'sawtooth', 0.05);
    setTimeout(() => kit.tone(110, 0.35, 'sawtooth', 0.04), 180);
    mood('sadness', 1, 2, true);
    if (!liveCows().length) gameOver();
  }

  function stepWaves() {
    if (over) return;
    if (phase === 'fight') {
      if (spawned < spec.total && t >= spawnAt && activeJacks().length < spec.at) {
        spawnJack();
        spawnAt = t + spec.gap * (0.7 + rng() * 0.6);
      }
      if (spawned >= spec.total && !activeJacks().length && !axes.some((a) => a.state === 'fly')) {
        const live = liveCows().length;
        const bonus = 25 * live * wave;
        score += bonus;
        phase = 'rest';
        restUntil = t + 2.8;
        let sub = `+${bonus} for ${live} cow${live === 1 ? '' : 's'}`;
        if (wave % 2 === 0 && cows.filter((c) => !c.lost).length < HERD) { // one comes home
          const side = rng() < 0.5 ? -1 : 1, s = spot();
          const c = newCow(side < 0 ? -CR * 2 : W + CR * 2, s.y);
          c.home = s;
          cows.push(c);
          sub += ' · a cow came home!';
        }
        banner = { text: 'Wave cleared!', sub, until: t + 2.6 };
        kit.tone(660, 0.15); setTimeout(() => kit.tone(880, 0.25), 150);
        mood('joy', 1, 2.5, true);
      }
    } else if (t >= restUntil) startWave(wave + 1);
  }

  function gameOver() {
    if (over) return;
    over = true;
    aim = null;
    const result = kit.record(score, `wave ${wave} · ${knocked} bowled`);
    setTimeout(() => {
      if (!over) return;
      kit.screen({ icon: '🐄', score, result,
        sub: `The herd ran off in wave ${wave}. ${knocked} lumberjack${knocked === 1 ? '' : 's'} bowled, ${blocked} axe${blocked === 1 ? '' : 's'} knocked away${bestCombo > 1 ? `, best combo ×${bestCombo}` : ''}.`,
        onPlay: newRun, onExit: () => events.exit?.() });
      if (result.isBest) kit.tone(1046, 0.4);
    }, 1300);
  }

  function step(dt) {
    t += dt;
    stepFace(dt);
    stepCows(dt);
    if (over && !cows.length && !jacks.length) return;
    stepJacks(dt);
    stepAxes(dt);
    if (!over) collideFace();
    stepWaves();
  }

  // ---------- drawing ----------
  function draw() {
    const dpr = canvas.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (bg) g.drawImage(bg, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const a of axes) if (a.state === 'stuck') { g.globalAlpha = Math.min(1, a.life); drawAxe(g, AR * 2.2, a.spin, a.x, a.y); g.globalAlpha = 1; }
    // Shadows, then cows and lumberjacks from back to front.
    const all = [...cows.map((c) => ['cow', c]), ...jacks.map((j) => ['jack', j])].sort((p, q) => p[1].y - q[1].y);
    for (const [kind, o] of all) {
      if (kind === 'jack' && o.state === 'down') continue;
      g.fillStyle = 'rgba(0, 0, 0, 0.22)';
      const r = kind === 'cow' ? CR * 1.2 : JR * 0.8;
      g.beginPath(); g.ellipse(o.x, o.y + (kind === 'cow' ? CR * 0.85 : JR * 1.3), r, r * 0.3, 0, 0, Math.PI * 2); g.fill();
    }
    // A soft light behind the face, so it stands out on the grass.
    const halo = g.createRadialGradient(fc.x, fc.y, FR * 0.3, fc.x, fc.y, FR * 1.5);
    halo.addColorStop(0, 'rgba(225, 245, 255, 0.4)');
    halo.addColorStop(1, 'rgba(225, 245, 255, 0)');
    g.fillStyle = halo;
    g.beginPath(); g.arc(fc.x, fc.y, FR * 1.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0, 0, 0, 0.25)';
    g.beginPath(); g.ellipse(fc.x, fc.y + FR * 1.05, FR * 0.9, FR * 0.25, 0, 0, Math.PI * 2); g.fill();
    for (const [kind, o] of all) {
      if (kind === 'cow') {
        const moving = o.lost || o.home || o.mode === 'walk';
        const frame = moving ? (Math.floor(o.walk * 2) % 2) : 'graze';
        drawSprite(g, sprites.cow(frame), o.x, o.y, o.dir);
        if (o.lost) { g.fillStyle = 'rgba(255, 255, 255, 0.8)'; g.font = `${Math.round(U * 0.04)}px ${DISPLAY}`; g.textAlign = 'center'; g.fillText('!', o.x + o.dir * CR, o.y - CR * 1.1); }
        continue;
      }
      const j = o;
      const frame = j.state === 'aim' ? 'aim' : j.state === 'reload' ? 'empty' : j.state === 'walk' ? Math.floor(j.walk * 2) % 2 : 0;
      g.globalAlpha = Math.max(0, j.fade);
      drawSprite(g, sprites.jack(frame, j.hat), j.x, j.y, j.dir, j.state === 'down' || j.state === 'stun' ? j.spin : 0, j.big ? 1.2 : 1);
      g.globalAlpha = 1;
      if (j.state === 'aim' && j.target) { // the wind-up: a warning and where the axe will go
        const k = 1 - j.t / Math.max(0.6, 1.15 - 0.05 * wave);
        g.strokeStyle = `rgba(255, 80, 60, ${0.25 + 0.5 * k})`;
        g.lineWidth = 2; g.setLineDash([5, 6]);
        g.beginPath(); g.moveTo(j.x, j.y - JR); g.lineTo(j.target.x, j.target.y); g.stroke();
        g.setLineDash([]);
        g.fillStyle = '#ffdf3a'; g.strokeStyle = '#7a1a00'; g.lineWidth = 3;
        g.font = `${Math.round(U * 0.06)}px ${DISPLAY}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const y = j.y - JR * (j.big ? 2.6 : 2.2) - Math.sin(t * 18) * 3;
        g.strokeText('!', j.x, y); g.fillText('!', j.x, y);
      }
    }
    for (const j of jacks) {
      if (j.state !== 'down') continue;
      g.globalAlpha = Math.max(0, Math.min(1, j.fade));
      drawSprite(g, sprites.jack('empty', j.hat), j.x, j.y, j.dir, j.spin, j.big ? 1.2 : 1);
      g.globalAlpha = 1;
    }
    for (const a of axes) {
      if (a.state === 'stuck') continue;
      if (a.state === 'friendly') {
        g.fillStyle = 'rgba(140, 220, 255, 0.35)';
        g.beginPath(); g.arc(a.x, a.y, AR * 1.8, 0, Math.PI * 2); g.fill();
      }
      drawAxe(g, AR * 2.2, a.spin, a.x - Math.sin(-a.spin) * AR, a.y - Math.cos(a.spin) * AR);
    }
    // The face's edge, under the face.
    g.strokeStyle = 'rgba(200, 235, 255, 0.4)'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(fc.x, fc.y, FR, 0, Math.PI * 2); g.stroke();
    drawAim();
    drawPops();
    if (banner && t < banner.until) {
      const k = Math.min(1, (banner.until - t) * 2, (t - (banner.until - 2.6)) * 4);
      g.globalAlpha = Math.max(0, Math.min(1, k));
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `${Math.round(Math.min(W * 0.1, 46))}px ${DISPLAY}`;
      g.lineWidth = 6; g.strokeStyle = 'rgba(40, 18, 4, 0.85)'; g.fillStyle = '#fff1c4';
      const y = TOP + (H - TOP) * 0.16;
      g.strokeText(banner.text, W / 2, y); g.fillText(banner.text, W / 2, y);
      if (banner.sub) {
        g.font = `600 ${Math.round(Math.min(W * 0.045, 18))}px ${TEXT}`;
        g.lineWidth = 4; g.strokeText(banner.sub, W / 2, y + 36); g.fillStyle = '#e8ffd8'; g.fillText(banner.sub, W / 2, y + 36);
      }
      g.globalAlpha = 1;
    }
    if (performance.now() - cancelled < 900) {
      g.fillStyle = 'rgba(255, 170, 170, 0.95)'; g.font = `600 16px ${TEXT}`; g.textAlign = 'center';
      g.fillText('Fling cancelled', W / 2, H * 0.55);
    }
    hud.set('score', score);
    hud.set('wave', wave || 1);
    hud.html('herd', `${'🐄'.repeat(liveCows().length)}<span style="opacity:.25">${'🐄'.repeat(Math.max(0, HERD - liveCows().length))}</span>`);
  }

  function drawAim() {
    if (!aim) return;
    const lit = inCancel();
    g.lineWidth = 2;
    g.strokeStyle = lit ? 'rgba(255, 110, 110, 0.95)' : 'rgba(255, 255, 255, 0.35)';
    g.fillStyle = lit ? 'rgba(255, 80, 80, 0.25)' : 'rgba(0, 0, 0, 0)';
    g.beginPath(); g.arc(aim.sx, aim.sy, cancelR(), 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = lit ? '#fff' : 'rgba(255, 255, 255, 0.6)';
    g.font = `600 ${lit ? 15 : 12}px ${TEXT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(lit ? '✕ cancel' : '✕', aim.sx, aim.sy + cancelR() + 12);
    if (lit) return;
    const dx = aim.sx - aim.x, dy = aim.sy - aim.y, d = Math.hypot(dx, dy) || 1;
    const pull = Math.min(d, maxPull());
    g.strokeStyle = 'rgba(255, 210, 130, 0.5)';
    g.beginPath(); g.moveTo(aim.sx, aim.sy); g.lineTo(aim.x, aim.y); g.stroke();
    const len = FR + pull * 2.4;
    g.setLineDash([6, 6]);
    g.strokeStyle = `rgba(255, 255, 255, ${0.45 + 0.5 * pull / maxPull()})`;
    g.beginPath(); g.moveTo(fc.x, fc.y); g.lineTo(fc.x + (dx / d) * len, fc.y + (dy / d) * len); g.stroke();
    g.setLineDash([]);
    g.fillStyle = 'rgba(255, 225, 160, 0.95)'; g.font = `14px ${DISPLAY}`;
    g.fillText(`${Math.round((pull / maxPull()) * 100)}%`, fc.x + (dx / d) * (FR + 22), fc.y + (dy / d) * (FR + 22));
  }

  function drawPops() {
    for (const p of pops) {
      if (p.burst) { // dots flying out
        const k = p.t / 0.5;
        g.fillStyle = `rgba(255, 230, 150, ${1 - k})`;
        for (let i = 0; i < 10; i++) { const a = i * 0.628; g.beginPath(); g.arc(p.x + Math.cos(a) * k * JR * 2, p.y + Math.sin(a) * k * JR * 2, 3 * (1 - k) + 1, 0, Math.PI * 2); g.fill(); }
        continue;
      }
      if (p.hat) {
        const k = p.t;
        g.save(); g.translate(p.x + p.vx * k, p.y + p.vy * k + U * 1.6 * k * k); g.rotate(k * 10);
        g.globalAlpha = Math.max(0, 1 - k);
        g.fillStyle = '#f2c230'; g.beginPath(); g.ellipse(0, 0, JR * 0.6, JR * 0.32, 0, Math.PI, 0); g.fill();
        g.restore(); g.globalAlpha = 1;
        continue;
      }
      const k = p.t / 1;
      g.globalAlpha = Math.max(0, 1 - k);
      g.font = `${p.big ? 24 : 18}px ${DISPLAY}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 4; g.strokeStyle = 'rgba(0, 0, 0, 0.6)';
      g.strokeText(p.label, p.x, p.y - k * 40);
      g.fillStyle = `hsl(${p.hue}, 100%, 72%)`;
      g.fillText(p.label, p.x, p.y - k * 40);
      g.globalAlpha = 1;
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (innerWidth !== W || innerHeight !== H) fit();
    if (!kit.screenOpen) step(dt);
    for (const p of pops) p.t += dt;
    pops = pops.filter((p) => p.t < (p.burst ? 0.5 : 1));
    const sp = Math.hypot(fc.vx, fc.vy);
    kit.placeFace(fc.x, fc.y, FR * 2.6, { transform: `rotate(${(fc.vx / maxSpeed() * 0.5).toFixed(3)}rad) scale(${(1 + Math.min(0.12, sp / maxSpeed() * 0.15)).toFixed(3)})` });
    draw();
  }

  // ---------- the start screen: a little scene of the game, playing ----------
  function startScreen() {
    const el = kit.screen({ icon: '🐄', title: 'Herd Guard', play: 'Guard the herd', onPlay: newRun, onExit: () => events.exit?.() });
    el.classList.add('hg-start');
    const h1 = el.querySelector('h1');
    h1.className = 'hg-title';
    h1.innerHTML = '<span>Herd</span> <span style="animation-delay:.3s">Guard</span>';
    const scene = document.createElement('canvas');
    scene.className = 'hg-scene';
    el.querySelector('.dfg-icon').replaceWith(scene);
    const sub = el.querySelector('.dfg-sub');
    const tag = document.createElement('div');
    tag.className = 'hg-tag';
    tag.textContent = 'Lumberjacks want your cows. Your face is all that stands in their way!';
    const chips = document.createElement('div');
    chips.className = 'hg-chips';
    chips.innerHTML = ['👆 Pull back, let go to fling', '🪓 Bowl over lumberjacks', '🛡 Knock axes away', '🐄 Keep the herd']
      .map((s) => `<span class="hg-chip">${s}</span>`).join('');
    sub.replaceWith(tag, chips);
    playScene(scene, el);
  }

  function playScene(c, el) {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const box = () => c.getBoundingClientRect();
    let sw = 0, sh = 0, art = null, grass = null;
    const sg = c.getContext('2d');
    const t0 = performance.now();
    const tick = (now) => {
      if (!el.isConnected) return;
      requestAnimationFrame(tick);
      const b = box();
      if (b.width !== sw || b.height !== sh) {
        sw = b.width; sh = b.height;
        c.width = Math.round(sw * dpr); c.height = Math.round(sh * dpr);
        art = makeSprites(sh * 0.3, sh * 0.42, dpr);
        grass = Array.from({ length: 90 }, (_, i) => [((i * 37) % 97) / 97 * sw, sh * 0.45 + ((i * 53) % 89) / 89 * sh * 0.55, 1 + (i % 3)]);
      }
      if (!sw) return;
      const T = ((now - t0) / 1000) % 5;
      sg.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sky = sg.createLinearGradient(0, 0, 0, sh);
      sky.addColorStop(0, '#7fc8ff'); sky.addColorStop(0.42, '#d9f1ff'); sky.addColorStop(0.43, '#5fae4a'); sky.addColorStop(1, '#2f7a33');
      sg.fillStyle = sky; sg.fillRect(0, 0, sw, sh);
      // Hills and trees far off, in dots.
      sg.fillStyle = '#4c9a44';
      for (let x = 0; x < sw; x += 5) { const y = sh * 0.43 - Math.sin(x / sw * 6) * 8 - 6; sg.beginPath(); sg.arc(x, y, 3, 0, Math.PI * 2); sg.fill(); }
      for (const tx of [0.08, 0.2, 0.86, 0.95]) {
        sg.fillStyle = '#6b4423'; sg.fillRect(tx * sw - 2, sh * 0.3, 4, sh * 0.12);
        sg.fillStyle = '#2f6e2c';
        for (let k = 0; k < 14; k++) { const a = k * 0.45; sg.beginPath(); sg.arc(tx * sw + Math.cos(a) * 8 * (k % 3) / 2, sh * 0.26 + Math.sin(a) * 9 * (k % 3) / 2, 4, 0, Math.PI * 2); sg.fill(); }
      }
      for (const [x, y, r] of grass) { sg.fillStyle = r === 3 ? '#8fd16a' : '#3e8f3a'; sg.beginPath(); sg.arc(x, y, r, 0, Math.PI * 2); sg.fill(); }
      // Cows grazing; one looks up when the axe is raised.
      const scared = T > 1.6 && T < 2.5;
      drawSprite(sg, art.cow(scared ? 0 : 'graze'), sw * 0.42, sh * 0.62, 1);
      drawSprite(sg, art.cow('graze'), sw * 0.24, sh * 0.78, -1);
      drawSprite(sg, art.cow(Math.floor(T * 3) % 2), sw * 0.55, sh * 0.84, 1);
      // The lumberjack walks in, raises his axe, and the face bowls him over.
      const jy = sh * 0.6;
      if (T < 1.5) drawSprite(sg, art.jack(Math.floor(T * 6) % 2, 'beanie'), sw * (1.08 - 0.27 * (T / 1.5)), jy, -1);
      else if (T < 2.35) {
        drawSprite(sg, art.jack('aim', 'beanie'), sw * 0.81, jy, -1);
        sg.fillStyle = '#ffdf3a'; sg.font = `${Math.round(sh * 0.16)}px ${DISPLAY}`; sg.textAlign = 'center'; sg.textBaseline = 'middle';
        sg.fillText('!', sw * 0.81, jy - sh * 0.32 - Math.sin(T * 20) * 2);
      } else {
        const k = T - 2.35;
        sg.globalAlpha = Math.max(0, 1 - k / 1.6);
        drawSprite(sg, art.jack('empty', 'beanie'), sw * 0.81 + k * sw * 0.35, jy - k * sh * 0.9 + k * k * sh * 0.5, -1, k * 9);
        sg.globalAlpha = 1;
        if (k < 1) {
          sg.globalAlpha = 1 - k;
          sg.font = `${Math.round(sh * 0.13)}px ${DISPLAY}`; sg.textAlign = 'center';
          sg.lineWidth = 4; sg.strokeStyle = 'rgba(60, 20, 0, 0.8)'; sg.fillStyle = '#ffd166';
          sg.strokeText('+100', sw * 0.74, sh * 0.3 - k * 20); sg.fillText('+100', sw * 0.74, sh * 0.3 - k * 20);
          sg.globalAlpha = 1;
        }
      }
      // The face: waits on the left, flies at him, rolls back.
      const fr = sh * 0.16;
      let fx = sw * 0.1, spin = 0;
      if (T > 1.9 && T < 2.35) { const k = (T - 1.9) / 0.45; fx = sw * (0.1 + 0.62 * k * k); spin = k * 4; }
      else if (T >= 2.35) { const k = Math.min(1, (T - 2.35) / 2.2); fx = sw * (0.72 - 0.62 * (1 - (1 - k) ** 2)); spin = 4 - k * 4; }
      if (T > 1.9 && T < 2.35) { // speed lines
        sg.strokeStyle = 'rgba(255, 255, 255, 0.7)'; sg.lineWidth = 2;
        for (const o of [-0.5, 0, 0.5]) { sg.beginPath(); sg.moveTo(fx - fr * 1.3, sh * 0.62 + o * fr); sg.lineTo(fx - fr * 2.6, sh * 0.62 + o * fr); sg.stroke(); }
      }
      if (T > 2.3 && T < 2.6) { // the bump
        sg.fillStyle = 'rgba(255, 240, 170, 0.9)';
        for (let i = 0; i < 10; i++) { const a = i * 0.628, r = (T - 2.3) * sh * 1.2; sg.beginPath(); sg.arc(sw * 0.79 + Math.cos(a) * r, sh * 0.6 + Math.sin(a) * r, 2.5, 0, Math.PI * 2); sg.fill(); }
      }
      drawDotFace(sg, fx, sh * 0.62, fr, now / 1000, spin);
    };
    requestAnimationFrame(tick);
  }

  fit();
  Object.assign(fc, { x: W / 2, y: TOP + (H - TOP) * 0.86 });
  startScreen();
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      cancelAnimationFrame(raf);
      removeEventListener('blur', drop);
      kit.stop();
    },
    get state() {
      return { score, wave, phase, over, cows: liveCows().length, jacks: activeJacks().length, axes: axes.length, knocked, blocked, combo, face: { ...fc } };
    },
    // For tests.
    fling, newRun, spawnJack,
    get world() { return { jacks, cows, axes, face: fc }; },
  };
}
