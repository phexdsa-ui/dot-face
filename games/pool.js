// Pool for the floating face (overlay.html): the table is the whole screen,
// see-through, and the dot face is the cue ball. Pull back from the face (or
// drag anywhere on the table, like a slingshot) and let go to shoot. Pocket every ball to win. The face feels every bump.
// A face against the rail is shot by dragging anywhere there is room (the
// drag is the pull), so there is no power bar (Phex dropped it).
//
// 👤/👥 switches between one player and two players on one phone (simple
// 8-ball): the first ball potted gives that player solids (1-7) or stripes
// (9-15); potting one of yours keeps your turn, anything else (a miss, the
// other's ball, the face in a pocket) passes it. The 8 wins once your group
// is cleared and loses before that.
//
//   const game = createPool({ host, face, events });
//   game.stop();
//   game.state()   what is on the table, for the test page (tests/test-pool.html)
//
// Landscape: the table's long side runs across the screen, so the rack, the
// side pockets and the face's spot turn with it. Turning the phone keeps
// every ball where it was on the glass: positions are kept as fractions of
// the phone's own (natural) frame and laid back out for the new orientation,
// a turn of the layout and not a stretch. While the window settles (a turn
// can come as a few resizes) the balls stand still.
//
// Two players: the rail glows in the colour of the player whose turn it is,
// a small tag under the face says who (P1 blue, P2 orange) and which group,
// and a large name fades in and out in the middle when the turn passes.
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

// The player colours: the rail glow, the tag under the face, the turn flash.
export const PLAYER_COLORS = ['#4aa3ff', '#ff9a55'];

// The screen's rotation (0, 90, 180, 270), or null when the browser does not say.
const screenAngle = () => {
  const a = globalThis.screen?.orientation?.angle ?? globalThis.orientation;
  return typeof a === 'number' ? ((a % 360) + 360) % 360 : null;
};

// A point on the screen (w × h, turned by angle) as fractions u, v of the
// phone's natural frame, and back. A turn of 90 then back gives the same point.
export function toNatural(x, y, w, h, angle) {
  const fx = x / w, fy = y / h;
  switch (angle) {
    case 90: return [1 - fy, fx];
    case 180: return [1 - fx, 1 - fy];
    case 270: return [fy, 1 - fx];
    default: return [fx, fy];
  }
}
export function fromNatural(u, v, w, h, angle) {
  switch (angle) {
    case 90: return [v * w, (1 - u) * h];
    case 180: return [(1 - u) * w, (1 - v) * h];
    case 270: return [(1 - v) * w, u * h];
    default: return [u * w, v * h];
  }
}

// opts.angle: for the test page, a stand-in for the screen's rotation.
export function createPool({ host, face, events = {}, angle: angleOf = screenAngle }) {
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
  // The score line, top left, on a dark pill so it reads over any app.
  const pill = {
    position: 'fixed', zIndex: '4', pointerEvents: 'none', whiteSpace: 'nowrap',
    padding: '3px 10px', borderRadius: '12px', font: '13px system-ui', color: '#dde8f4',
    background: 'rgba(8, 14, 28, 0.82)', border: '1px solid rgba(110, 170, 255, 0.35)',
  };
  const status = document.createElement('div');
  status.className = 'pool-status';
  Object.assign(status.style, pill);
  // Two players: a small tag under the face, in the colour of whose turn it is.
  const tag = document.createElement('div');
  tag.className = 'pool-turn';
  Object.assign(tag.style, pill, { font: 'bold 13px system-ui', color: '#08101c', border: '0', display: 'none', transform: 'translateX(-50%)' });
  host.append(canvas, bar, status, tag);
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
  let flash = { text: '', sub: '', at: -Infinity, color: '#fff' }; // the turn passing, large in the middle
  let angle = 0;         // the screen's rotation the balls are laid out for
  let settle = null;     // a turn in progress: { list: balls as natural fractions, until }
  const landscape = () => W > H;
  // The rotation for this window: the screen's, unless it does not match the
  // window's shape (some browsers do not say, or not in time): then a quarter
  // turn from the portrait one.
  function readAngle() {
    const a = angleOf();
    if (a !== null && (a % 180 !== 0) === landscape()) return a;
    return landscape() ? 90 : 0;
  }
  // A point on the table: `along` the long side (0 far end, 1 near end, where
  // the face starts), `across` it (0 left in portrait), plus pixels along/across.
  function table(along, across, dAlong = 0, dAcross = 0) {
    return landscape()
      ? [along * W + dAlong, (1 - across) * H - dAcross]
      : [across * W + dAcross, along * H + dAlong];
  }

  // Six pockets: the corners and the middle of the long sides.
  const pockets = () => {
    const m = RAIL;
    const sides = landscape() ? [[W / 2, m], [W / 2, H - m]] : [[m, H / 2], [W - m, H / 2]];
    return [[m, m], [W - m, m], ...sides, [m, H - m], [W - m, H - m]];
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
    angle = readAngle(); settle = null; aim = null;
    if (players === 2) showTurn('');
    else flash.at = -Infinity;
    // A triangle of 15 a third down the long side, the 8 (black) in the middle,
    // its tip towards the face.
    const order = [0, 9, 1, 10, 7, 2, 11, 3, 12, 4, 13, 5, 14, 6, 8];
    let k = 0;
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i <= row; i++) {
        const n = order[k++];
        const [x, y] = table(0.33, 0.5, -row * R * 1.75, (i - row / 2) * R * 2.02);
        balls.push({
          x, y, vx: 0, vy: 0, r: R,
          color: COLORS[n], stripe: STRIPES[n], n: n + 1, sunk: false, fade: 1,
        });
      }
    }
    const [cx, cy] = table(0.72, 0.5);
    cue = { x: cx, y: cy, vx: 0, vy: 0, r: RC, cue: true, sunk: false, fade: 1 };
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
    if (scratch) { note = 'Face in the pocket'; turn = other; showTurn(note); return; }
    if (mine > 0) { note = `${name(me)} again`; return; }
    note = `${name(me)} potted none of theirs`;
    turn = other;
    showTurn(note);
  }
  // The turn passes: the next player's name, large, fading out in the middle.
  function showTurn(sub) {
    flash = { text: `Player ${turn + 1}`, sub, at: performance.now(), color: PLAYER_COLORS[turn] };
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
    const power = Math.min(1, raw / maxPull());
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
    const two = players === 2 && !won;
    g.strokeStyle = two ? PLAYER_COLORS[turn] : 'rgba(120, 220, 160, 0.5)';
    g.lineWidth = two ? 3 : 2;
    if (two) { g.shadowColor = PLAYER_COLORS[turn]; g.shadowBlur = 12; } // the rail glows in whose turn it is
    g.strokeRect(RAIL, RAIL, W - 2 * RAIL, H - 2 * RAIL);
    g.shadowBlur = 0;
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
      const pull = Math.min(d, maxPull()); // as hard as the shot will be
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
    // The turn passing: large and see-through, gone after a second and a half.
    const since = performance.now() - flash.at;
    if (since < 1600) {
      const a = Math.min(1, since / 200, (1600 - since) / 500);
      g.globalAlpha = 0.85 * a;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = flash.color;
      g.shadowColor = 'rgba(0, 0, 0, 0.8)'; g.shadowBlur = 8;
      g.font = `bold ${Math.round(Math.min(W, H) * 0.09)}px system-ui`;
      g.fillText(flash.text, W / 2, H * 0.45);
      if (flash.sub) { g.font = 'bold 15px system-ui'; g.fillStyle = '#eef3fa'; g.fillText(flash.sub, W / 2, H * 0.45 + Math.min(W, H) * 0.07); }
      g.shadowBlur = 0; g.globalAlpha = 1;
    }
    hud();
  }

  // The score line and the turn tag (HTML, so they stay sharp and readable).
  const groupMark = { solids: '●', stripes: '◐' };
  function hud() {
    const left = balls.filter((b) => !b.cue && !b.sunk).length;
    let text;
    if (players === 1) text = won ? `All in, ${shots} shots! ↺ for another` : `${left} left · ${shots} shots`;
    else if (won) text = `Player ${winner + 1} wins! ↺ for another`;
    else text = [0, 1].map((p) => `P${p + 1}${groups[p] ? ` ${groupMark[groups[p]]} ${7 - leftOf(groups[p])}/7` : ''}`).join(' · ');
    if (status.textContent !== text) status.textContent = text;
    status.style.left = `${RAIL + POCKET + 6}px`; status.style.top = `${RAIL + 6}px`; // right of the corner pocket
    // Under the face (above it near the bottom), hidden while the balls roll.
    const show = players === 2 && !won && !cue.sunk && !moving() && !shot;
    tag.style.display = show ? 'block' : 'none';
    if (!show) return;
    const label = `P${turn + 1}${groups[turn] ? ` ${groupMark[groups[turn]]} ${groups[turn]}` : ''}`;
    if (tag.textContent !== label) tag.textContent = label;
    tag.style.background = PLAYER_COLORS[turn];
    const below = cue.y + RC * 1.7 + 26 < H - RAIL;
    tag.style.left = `${cue.x}px`;
    tag.style.top = `${below ? cue.y + RC * 1.7 : cue.y - RC * 1.7 - 22}px`;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (innerWidth !== W || innerHeight !== H) resized(now);
    if (settle && now > settle.until) settle = null;
    if (!settle) step(dt);
    for (const b of balls) if (b.sunk && b.fade > 0) b.fade = Math.max(0, b.fade - dt * 2.5);
    if (cue.sunk && performance.now() > scratchAt) { // back on the table
      const [x, y] = table(0.72, 0.5);
      Object.assign(cue, { sunk: false, fade: 1, x, y, vx: 0, vy: 0 });
      for (const b of balls) {
        if (b.sunk || b.cue || Math.hypot(b.x - cue.x, b.y - cue.y) >= b.r + RC) continue;
        if (landscape()) b.x -= (b.r + RC) * 2; else b.y -= (b.r + RC) * 2; // towards the far end
      }
    }
    // Two players: once everything stands still (and the face is back), the turn is decided.
    if (shot && !moving() && !cue.sunk) { const done = shot; shot = null; judge(done); }
    events.rolled?.(Math.max(-1, Math.min(1, cue.vx / (R * 40))));
    placeFace();
    draw();
  }

  // The window changed size (e.g. the phone turned): every ball stays where it
  // was on the glass. The first resize keeps the balls as fractions of the
  // phone's natural frame; every resize until the window settles lays them out
  // again from those, so a turn that comes in steps ends the same.
  function resized(now) {
    if (!settle) {
      settle = { list: balls.map((b) => {
        const [u, v] = toNatural(b.x, b.y, W, H, angle);
        const [u2, v2] = toNatural(b.x + b.vx, b.y + b.vy, W, H, angle);
        return { b, u, v, du: u2 - u, dv: v2 - v };
      }) };
    }
    size();
    angle = readAngle();
    aim = null; // a pull in the old layout points somewhere else now
    for (const { b, u, v, du, dv } of settle.list) {
      [b.x, b.y] = fromNatural(u, v, W, H, angle);
      const [x2, y2] = fromNatural(u + du, v + dv, W, H, angle);
      b.vx = x2 - b.x; b.vy = y2 - b.y;
      b.r = b.cue ? RC : R;
    }
    settle.until = now + 400;
  }

  rack();
  raf = requestAnimationFrame(frame);

  return {
    state: () => ({
      W, H, angle, landscape: landscape(), settling: !!settle, players, turn, groups: [...groups], won, R, RC, RAIL,
      balls: balls.map(({ n, x, y, r, sunk, cue: c }) => ({ n: c ? 0 : n, x, y, r, sunk })),
      pockets: pockets(), status: status.textContent, tag: tag.style.display === 'none' ? '' : tag.textContent,
      tagColor: tag.style.background, flash: performance.now() - flash.at < 1600 ? flash.text : '',
    }),
    // For the test page: the turn passes as after a missed shot.
    pass() { turn = 1 - turn; showTurn('test'); },
    stop() {
      cancelAnimationFrame(raf);
      canvas.remove();
      bar.remove();
      status.remove();
      tag.remove();
      kit.stop();
      for (const k of ['position', 'width', 'height', 'left', 'top', 'transform', 'opacity']) face.style[k] = '';
    },
  };
}
