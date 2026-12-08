// Pool for the floating face (overlay.html): the table is the whole screen,
// see-through, and the dot face is the cue ball. Pull back from the face (or
// drag anywhere on the table, like a slingshot) and let go to shoot. Pocket every ball to win. The face feels every bump.
// The power scaler at the bottom (×1 to ×4) multiplies the pull, so a short
// pull is a hard shot too: for a cue ball close to the border, where there is
// no room to pull back far.
//
// 👤/👥 switches between one player and two players on one phone (simple
// 8-ball): the first ball potted gives that player solids (1-7) or stripes
// (9-15); potting one of yours keeps your turn, anything else (a miss, the
// other's ball, the face in a pocket) passes it. The 8 wins once your group
// is cleared and loses before that.
//
//   const game = createPool({ host, face, events });
//   game.stop();
//
// host:   element the game fills (it adds its own canvas and buttons)
// face:   the element holding the dot face; the game moves it with the cue
//         ball and sizes it (CSS left, top, width, height), so leave its
//         layout to the game while it runs
// events: { hit(side, strength), wall(edge, strength), pocket(cue), rolled(vx),
//           won(), exit() }, all optional. side/edge: 'left' | 'right' | 'top' | 'bottom',
//         strength 0..1; rolled(vx): the cue ball's sideways speed, -1..1.

import { createKit } from './kit.js';

const COLORS = ['#f5c400', '#1f5fd6', '#d62a2a', '#6b2bb5', '#f07a12', '#1a8a3a', '#8a1c1c', '#111',
  '#f5c400', '#1f5fd6', '#d62a2a', '#6b2bb5', '#f07a12', '#1a8a3a', '#8a1c1c'];
const STRIPES = [false, false, false, false, false, false, false, false, true, true, true, true, true, true, true];

export function createPool({ host, face, events = {} }) {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { position: 'fixed', left: '0', top: '0', width: '100%', height: '100%', touchAction: 'none' });
  const bar = document.createElement('div');
  Object.assign(bar.style, { position: 'fixed', right: '10px', top: '10px', display: 'flex', gap: '8px', zIndex: '5' });
  const button = (text, act) => {
    const b = document.createElement('button');
    b.textContent = text;
    Object.assign(b.style, {
      width: '42px', height: '42px', borderRadius: '50%', border: '1px solid #6af8',
      background: 'rgba(8, 14, 28, 0.8)', color: '#cde', font: '18px system-ui',
    });
    b.addEventListener('pointerup', (e) => { e.stopPropagation(); act(); });
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    return b;
  };
  let players = 1;   // 1, or 2 taking turns on one phone
  const who = button('👤', () => { players = players === 1 ? 2 : 1; who.textContent = players === 1 ? '👤' : '👥'; rack(); });
  who.setAttribute('aria-label', 'One or two players');
  bar.append(who, button('↺', () => rack()), button('✕', () => events.exit?.()));
  // The end: a score card and the lasting leaderboard, as in the other games (kit.js).
  const kit = createKit({ host, face, name: 'pool' });
  let scratches = 0;
  // One player: every ball is 100, each shot under 40 is worth 30 more, each
  // time the face went into a pocket costs 100.
  const scoreOf = () => Math.max(0, 1500 + Math.max(0, 40 - shots) * 30 - scratches * 100);
  function finish() {
    if (kit.screenOpen) return;
    setTimeout(() => {
      if (!won) return;
      if (players === 1) {
        const score = scoreOf();
        const result = kit.record(score, `${shots} shots${scratches ? ` · ${scratches}× in a pocket` : ''}`);
        kit.screen({ icon: '🎱', score, scoreLabel: 'Score', result,
          sub: `All 15 in with ${shots} shots${scratches ? `, the face in a pocket ${scratches}×` : ''}`,
          onPlay: () => rack(), onExit: () => events.exit?.() });
      } else {
        kit.screen({ icon: '🎱', title: `Player ${winner + 1} wins!`, sub: `${note} · ${shots} shots in all`,
          play: 'Play again', onPlay: () => rack(), onExit: () => events.exit?.() });
      }
    }, 1400); // the last ball drops first
  }
  // The power scaler: the pull times scale, up to full power.
  let scale = 1;
  const scaler = document.createElement('label');
  Object.assign(scaler.style, {
    position: 'fixed', left: '50%', bottom: '14px', transform: 'translateX(-50%)', zIndex: '5',
    display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 14px', borderRadius: '22px',
    background: 'rgba(8, 14, 28, 0.8)', border: '1px solid #6af8', color: '#cde', font: '14px system-ui',
    touchAction: 'none', whiteSpace: 'nowrap',
  });
  const scaleText = document.createElement('span');
  const slider = document.createElement('input');
  Object.assign(slider, { type: 'range', min: '1', max: '4', step: '0.25', value: '1' });
  slider.style.width = 'min(42vw, 220px)';
  slider.setAttribute('aria-label', 'Power scaler');
  const showScale = () => { scale = Number(slider.value); scaleText.textContent = `Power ×${scale % 1 ? scale.toFixed(2).replace(/0$/, '') : scale}`; };
  slider.addEventListener('input', showScale);
  for (const type of ['pointerdown', 'pointerup']) scaler.addEventListener(type, (e) => e.stopPropagation());
  showScale();
  scaler.append(scaleText, slider);
  host.append(canvas, bar, scaler);
  const g = canvas.getContext('2d');

  let W = 0, H = 0, R = 10, RC = 15, POCKET = 20, RAIL = 12;
  let balls = [];     // { x, y, vx, vy, r, color, stripe, n, cue, sunk, fade }
  let cue = null;
  let aim = null;     // { sx, sy, x, y }: where the finger went down and where it is now
  let shots = 0;
  let won = false;
  let turn = 0;          // two players: whose turn, 0 or 1
  let groups = [null, null]; // 'solids' | 'stripes' per player, once the first ball drops
  let winner = -1;       // two players: who won
  let shot = null;       // the shot in play: { potted: [ball numbers], scratch }
  let note = '';         // a short line about the last shot (two players)
  let lastHit = 0;
  let raf = 0;
  let last = performance.now();
  let scratchAt = 0;

  const pockets = () => {
    const m = RAIL;
    return [[m, m], [W - m, m], [m, H / 2], [W - m, H / 2], [m, H - m], [W - m, H - m]];
  };

  function size() {
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    R = Math.max(9, Math.min(W, H) * 0.042);
    RC = R * 1.8; // the face is bigger than the balls
    POCKET = R * 1.9;
    RAIL = Math.max(8, R * 0.7);
  }

  function rack() {
    size();
    balls = [];
    won = false;
    shots = 0;
    scratches = 0;
    kit.closeScreen();
    turn = 0; groups = [null, null]; winner = -1; shot = null; note = '';
    // A triangle of 15 in the top third, the 8 (black) in the middle.
    const order = [0, 9, 1, 10, 7, 2, 11, 3, 12, 4, 13, 5, 14, 6, 8];
    const top = H * 0.33;
    let k = 0;
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i <= row; i++) {
        const n = order[k++];
        balls.push({
          x: W / 2 + (i - row / 2) * R * 2.02, y: top - row * R * 1.75, vx: 0, vy: 0, r: R,
          color: COLORS[n], stripe: STRIPES[n], n: n + 1, sunk: false, fade: 1,
        });
      }
    }
    cue = { x: W / 2, y: H * 0.72, vx: 0, vy: 0, r: RC, cue: true, sunk: false, fade: 1 };
    balls.push(cue);
    placeFace();
  }

  function placeFace() {
    const w = RC * 2.6, h = w * 1.25;
    const k = cue.sunk ? Math.max(0.2, cue.fade) : 1;
    Object.assign(face.style, {
      position: 'fixed', width: `${w}px`, height: `${h}px`,
      left: `${cue.x - w / 2}px`, top: `${cue.y - h / 2}px`,
      transform: `scale(${k.toFixed(3)})`, opacity: String(cue.sunk ? cue.fade : 1),
    });
  }

  const moving = () => balls.some((b) => !b.sunk && Math.hypot(b.vx, b.vy) > 0);

  // ---------- physics ----------
  function step(dt) {
    const sub = 4;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (const b of balls) {
        if (b.sunk) continue;
        b.x += b.vx * h; b.y += b.vy * h;
        // Rolling friction: some of the speed, and a little more.
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > 0) {
          const ns = Math.max(0, sp * Math.exp(-0.55 * h) - R * 3 * h);
          b.vx *= ns / sp; b.vy *= ns / sp;
          if (ns < R * 0.15) { b.vx = 0; b.vy = 0; }
        }
        // Pockets first, so a ball near one drops instead of bouncing.
        for (const [px, py] of pockets()) {
          if (Math.hypot(b.x - px, b.y - py) < POCKET * 0.85) { sink(b, px, py); break; }
        }
        if (b.sunk) continue;
        // Rails.
        const lo = RAIL + b.r;
        if (b.x < lo) { b.x = lo; bounce(b, 'x', 'left'); }
        if (b.x > W - lo) { b.x = W - lo; bounce(b, 'x', 'right'); }
        if (b.y < lo) { b.y = lo; bounce(b, 'y', 'top'); }
        if (b.y > H - lo) { b.y = H - lo; bounce(b, 'y', 'bottom'); }
      }
      // Ball on ball: elastic, masses as area.
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        if (a.sunk) continue;
        for (let j = i + 1; j < balls.length; j++) {
          const b = balls[j];
          if (b.sunk) continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const d = Math.hypot(dx, dy), min = a.r + b.r;
          if (d >= min || d === 0) continue;
          const nx = dx / d, ny = dy / d;
          const ma = a.r * a.r, mb = b.r * b.r;
          const push = (min - d) / (ma + mb);
          a.x -= nx * push * mb; a.y -= ny * push * mb;
          b.x += nx * push * ma; b.y += ny * push * ma;
          const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (rel <= 0) continue;
          const imp = (2 * rel) / (ma + mb) * 0.96;
          a.vx -= imp * mb * nx; a.vy -= imp * mb * ny;
          b.vx += imp * ma * nx; b.vy += imp * ma * ny;
          if (a.cue || b.cue) {
            // The face is hit on the side facing the ball.
            const [ox, oy] = a.cue ? [nx, ny] : [-nx, -ny];
            const side = Math.abs(ox) > Math.abs(oy) ? (ox > 0 ? 'right' : 'left') : (oy > 0 ? 'bottom' : 'top');
            feel(() => events.hit?.(side, Math.min(1, rel / (R * 60))));
          }
        }
      }
    }
  }

  function bounce(b, axis, edge) {
    const v = axis === 'x' ? 'vx' : 'vy';
    const speed = Math.abs(b[v]);
    b[v] = -b[v] * 0.78;
    if (b.cue && speed > R * 6) feel(() => events.wall?.(edge, Math.min(1, speed / (R * 60))));
  }

  // At most a few reactions a second, so the face is not flooded.
  function feel(fn) {
    const now = performance.now();
    if (now - lastHit < 140) return;
    lastHit = now;
    fn();
  }

  function sink(b, px, py) {
    b.sunk = true;
    b.vx = (px - b.x) * 4; b.vy = (py - b.y) * 4; // slides into the hole
    b.fade = 1;
    if (b.cue) {
      events.pocket?.(true);
      scratchAt = performance.now() + 1200;
      if (shot) shot.scratch = true;
      scratches++;
    } else {
      events.pocket?.(false);
      if (shot) shot.potted.push(b.n);
      if (players === 1 && balls.every((o) => o.cue || o.sunk)) { won = true; events.won?.(); finish(); }
    }
  }

  // ---------- two players: whose turn after a shot ----------
  const groupOf = (n) => (n < 8 ? 'solids' : n > 8 ? 'stripes' : null);
  const leftOf = (group) => balls.filter((b) => !b.cue && !b.sunk && groupOf(b.n) === group).length;
  function judge({ potted, scratch }) {
    const me = turn, other = 1 - turn;
    const name = (p) => `Player ${p + 1}`;
    if (potted.includes(8)) {
      const cleared = groups[me] && leftOf(groups[me]) === 0;
      winner = cleared && !scratch ? me : other;
      won = true;
      note = winner === me ? `${name(me)} sinks the 8!` : `${name(me)} sank the 8 too early`;
      events.won?.();
      finish();
      return;
    }
    const own = potted.filter((n) => groupOf(n));
    if (!groups[me] && own.length && !scratch) { // the first ball potted picks the groups
      groups[me] = groupOf(own[0]);
      groups[other] = groups[me] === 'solids' ? 'stripes' : 'solids';
    }
    const mine = groups[me] ? own.filter((n) => groupOf(n) === groups[me]).length : own.length;
    if (scratch) { note = `Face in the pocket: ${name(other)}'s turn`; turn = other; return; }
    if (mine > 0) { note = `${name(me)} again`; return; }
    note = `${name(me)} potted none of theirs`;
    turn = other;
  }

  // ---------- touch: pull back from the face, let go to shoot ----------
  const maxPull = () => Math.min(W, H) * 0.35;
  // A shot is called off by sliding back into the ring where the drag began
  // (it shows ✕ and lights up) and lifting there, or by a second finger.
  const cancelR = () => Math.max(30, RC * 0.9);
  const inCancel = () => aim && Math.hypot(aim.x - aim.sx, aim.y - aim.sy) < cancelR();
  let cancelled = -Infinity; // when a shot was last called off, for a short "cancelled" flash
  canvas.addEventListener('pointerdown', (e) => {
    if (aim && e.pointerId !== aim.id) { aim = null; cancelled = performance.now(); return; } // a second finger
    if (cue.sunk || moving() || shot || (players === 2 && won)) return;
    // Anywhere on the table: the drag itself is the pull (like a slingshot), so a
    // face against the rail is shot by pulling back anywhere there is room.
    // A drag that starts on the face is the same as before: pull back from it.
    const onFace = Math.hypot(e.clientX - cue.x, e.clientY - cue.y) <= RC * 3;
    aim = { sx: onFace ? cue.x : e.clientX, sy: onFace ? cue.y : e.clientY, x: e.clientX, y: e.clientY, id: e.pointerId };
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* a pointer the browser no longer has */ }
  });
  canvas.addEventListener('pointermove', (e) => { if (aim && e.pointerId === aim.id) { aim.x = e.clientX; aim.y = e.clientY; } });
  const release = (e, shoot) => {
    if (!aim || e.pointerId !== aim.id) return;
    const dx = aim.sx - aim.x, dy = aim.sy - aim.y;
    const raw = Math.hypot(dx, dy);
    const off = inCancel();
    aim = null;
    if (!shoot || off) { if (off) cancelled = performance.now(); return; }
    const power = Math.min(1, (raw * scale) / maxPull()); // the scaler: a short pull can be a hard shot
    const pull = power * maxPull();
    const speed = power * R * 85;
    const d = Math.hypot(dx, dy);
    cue.vx = (dx / d) * speed; cue.vy = (dy / d) * speed;
    shots++;
    if (players === 2) shot = { potted: [], scratch: false };
  };
  canvas.addEventListener('pointerup', (e) => { e.stopPropagation(); release(e, true); });
  canvas.addEventListener('pointercancel', (e) => release(e, false));

  // ---------- drawing ----------
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    // A see-through felt, a rail and the pockets.
    g.fillStyle = 'rgba(0, 70, 40, 0.28)';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(120, 220, 160, 0.5)';
    g.lineWidth = 2;
    g.strokeRect(RAIL, RAIL, W - 2 * RAIL, H - 2 * RAIL);
    for (const [px, py] of pockets()) {
      g.fillStyle = 'rgba(0, 0, 0, 0.85)';
      g.beginPath(); g.arc(px, py, POCKET, 0, Math.PI * 2); g.fill();
    }
    // The aim: a line where the cue ball goes, longer with more pull.
    if (aim) {
      // The cancel ring where the drag began: lit while the finger is back in it.
      const lit = inCancel();
      g.lineWidth = 2;
      g.strokeStyle = lit ? 'rgba(255, 110, 110, 0.95)' : 'rgba(255, 255, 255, 0.35)';
      g.fillStyle = lit ? 'rgba(255, 80, 80, 0.25)' : 'rgba(0, 0, 0, 0)';
      g.beginPath(); g.arc(aim.sx, aim.sy, cancelR(), 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = lit ? '#fff' : 'rgba(255, 255, 255, 0.55)';
      g.font = `bold ${lit ? 15 : 12}px system-ui`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(lit ? '✕ cancel' : '✕', aim.sx, aim.sy + cancelR() + 12);
    }
    if (aim && !inCancel()) {
      const dx = aim.sx - aim.x, dy = aim.sy - aim.y;
      if (aim.sx !== cue.x || aim.sy !== cue.y) { // pulled away from the face: show the drag too
        g.strokeStyle = 'rgba(255, 200, 120, 0.45)';
        g.lineWidth = 2;
        g.beginPath(); g.arc(aim.sx, aim.sy, 6, 0, Math.PI * 2); g.moveTo(aim.sx, aim.sy); g.lineTo(aim.x, aim.y); g.stroke();
      }
      const d = Math.hypot(dx, dy) || 1;
      const pull = Math.min(d * scale, maxPull()); // as hard as the shot will be
      const len = RC + pull * 2.2;
      g.setLineDash([6, 6]);
      g.strokeStyle = `rgba(255, 255, 255, ${0.4 + 0.5 * pull / maxPull()})`;
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(cue.x, cue.y); g.lineTo(cue.x + (dx / d) * len, cue.y + (dy / d) * len); g.stroke();
      g.setLineDash([]);
      g.strokeStyle = 'rgba(255, 200, 120, 0.8)';
      g.lineWidth = 4;
      const back = Math.min(d, pull); // the cue stick stays under the finger
      g.beginPath(); g.moveTo(cue.x - (dx / d) * RC, cue.y - (dy / d) * RC);
      g.lineTo(cue.x - (dx / d) * (RC + back), cue.y - (dy / d) * (RC + back)); g.stroke();
      g.fillStyle = 'rgba(255, 220, 160, 0.95)';
      g.font = 'bold 13px system-ui';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(`${Math.round((pull / maxPull()) * 100)}%`, cue.x + (dx / d) * (RC + 18), cue.y + (dy / d) * (RC + 18) - RC - 6);
    }
    for (const b of balls) {
      if (b.cue) continue;
      if (b.sunk && b.fade <= 0) continue;
      const r = b.r * (b.sunk ? b.fade : 1);
      g.globalAlpha = b.sunk ? b.fade : 1;
      g.fillStyle = b.stripe ? '#f4f1e8' : b.color;
      g.beginPath(); g.arc(b.x, b.y, r, 0, Math.PI * 2); g.fill();
      if (b.stripe) {
        g.save(); g.beginPath(); g.arc(b.x, b.y, r, 0, Math.PI * 2); g.clip();
        g.fillStyle = b.color; g.fillRect(b.x - r, b.y - r * 0.5, r * 2, r); g.restore();
      }
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(b.x, b.y, r * 0.42, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#111';
      g.font = `bold ${Math.round(r * 0.55)}px system-ui`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(b.n), b.x, b.y + 0.5);
      g.fillStyle = 'rgba(255, 255, 255, 0.35)';
      g.beginPath(); g.arc(b.x - r * 0.35, b.y - r * 0.4, r * 0.22, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }
    // The cue ball's edge, under the face.
    if (!cue.sunk) {
      g.strokeStyle = 'rgba(200, 225, 255, 0.35)';
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(cue.x, cue.y, RC, 0, Math.PI * 2); g.stroke();
    }
    if (performance.now() - cancelled < 900) {
      g.fillStyle = 'rgba(255, 150, 150, 0.9)';
      g.font = 'bold 16px system-ui';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('Shot cancelled', W / 2, H * 0.55);
    }
    g.fillStyle = 'rgba(205, 221, 238, 0.85)';
    g.font = '14px system-ui';
    g.textAlign = 'left'; g.textBaseline = 'top';
    const left = balls.filter((b) => !b.cue && !b.sunk).length;
    if (players === 1) {
      g.fillText(won ? `All in, ${shots} shots! ↺ for another` : `${left} left · ${shots} shots · drag back to shoot`, RAIL + 8, RAIL + 8);
    } else {
      const tag = (p) => `P${p + 1}${groups[p] ? ` ${groups[p]} ${7 - leftOf(groups[p])}/7` : ''}`;
      g.fillText(won ? `Player ${winner + 1} wins! ↺ for another` : `${tag(0)} · ${tag(1)}`, RAIL + 8, RAIL + 8);
      if (!won) {
        g.font = 'bold 16px system-ui';
        g.fillStyle = turn === 0 ? 'rgba(130, 200, 255, 0.95)' : 'rgba(255, 170, 120, 0.95)';
        g.fillText(`Player ${turn + 1}'s turn`, RAIL + 8, RAIL + 28);
      }
      if (note) { g.font = '13px system-ui'; g.fillStyle = 'rgba(205, 221, 238, 0.75)'; g.fillText(note, RAIL + 8, RAIL + 50); }
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (innerWidth !== W || innerHeight !== H) { const ox = W, oy = H; size(); rescale(ox, oy); }
    step(dt);
    for (const b of balls) if (b.sunk && b.fade > 0) b.fade = Math.max(0, b.fade - dt * 2.5);
    if (cue.sunk && performance.now() > scratchAt) { // back on the table
      Object.assign(cue, { sunk: false, fade: 1, x: W / 2, y: H * 0.72, vx: 0, vy: 0 });
      for (const b of balls) if (!b.sunk && !b.cue && Math.hypot(b.x - cue.x, b.y - cue.y) < b.r + RC) b.y -= (b.r + RC) * 2;
    }
    // Two players: once everything stands still (and the face is back), the turn is decided.
    if (shot && !moving() && !cue.sunk) { const done = shot; shot = null; judge(done); }
    events.rolled?.(Math.max(-1, Math.min(1, cue.vx / (R * 40))));
    placeFace();
    draw();
  }

  // The window changed size (e.g. the phone turned): keep everything in place.
  function rescale(ox, oy) {
    if (!ox || !oy) return;
    for (const b of balls) {
      b.x *= W / ox; b.y *= H / oy;
      b.r = b.cue ? RC : R;
    }
  }

  rack();
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      cancelAnimationFrame(raf);
      canvas.remove();
      bar.remove();
      scaler.remove();
      kit.stop();
      for (const k of ['position', 'width', 'height', 'left', 'top', 'transform', 'opacity']) face.style[k] = '';
    },
  };
}
