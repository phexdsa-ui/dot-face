// Face catch: dots rain down and the face catches them. Tilt the phone (or
// drag a finger anywhere) to slide the face left and right. Every bright dot
// it eats makes it a little bigger; a red spiky one hurts and costs a heart.
// Three hearts; it rains faster as you go. The best score is kept.
//
//   const game = createFaceCatch({ host, face, events, act });
//   game.stop();
//
// face:   the element holding the dot face (the game moves and sizes it)
// act:    { mood(name, intensity, seconds), kick(u, v, strength) } from overlay.html
// events: { exit() }

import { createKit } from './kit.js';

export function createFaceCatch({ host, face, events = {}, act = {}, rng = Math.random }) {
  const kit = createKit({ host, face, name: 'face-catch' });
  const canvas = kit.canvas();
  const g = canvas.getContext('2d');
  const text = kit.label();
  kit.bar(['↺', () => newRun()], ['✕', () => events.exit?.()]);

  let W = 0, H = 0, base = 60;
  let x = 0, vx = 0, size = 1;   // face centre x, its speed, its growth (1 = start)
  let target = null;            // finger x while dragging
  let tilt = 0;                 // -1..1 from the phone's tilt
  let drops = [];               // { x, y, vy, r, bad, hue }
  let score = 0, hearts = 3, best = kit.best(0);
  let t = 0, nextDrop = 0, over = false, overAt = 0;
  let raf = 0, last = performance.now();
  let surprised = false;        // the face opened wide for a coming dot
  let pops = [];                // little bursts where a dot was eaten { x, y, t, bad }

  function fit() {
    W = innerWidth; H = innerHeight;
    canvas.fit();
    base = Math.min(W, H / 1.25) * 0.36;
    x = Math.min(Math.max(x || W / 2, 0), W);
  }

  const faceW = () => base * size;
  const faceY = () => H - faceW() * 0.75 - 24;

  function newRun() {
    fit();
    x = W / 2; vx = 0; size = 1;
    drops = []; pops = [];
    score = 0; hearts = 3; t = 0; nextDrop = 0.6; over = false;
    act.mood?.('joy', 0.5, 3);
  }

  // ---------- steering ----------
  canvas.addEventListener('pointerdown', (e) => {
    if (over && performance.now() - overAt > 800) { newRun(); return; }
    target = e.clientX;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => { if (target !== null) target = e.clientX; });
  const lift = (e) => { e.stopPropagation(); target = null; };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  const onTilt = (e) => {
    if (e.gamma == null) return;
    // Portrait: gamma is left/right tilt. Landscape turns it into beta.
    const angle = screen.orientation?.angle ?? globalThis.orientation ?? 0;
    const a = angle === 90 ? e.beta : angle === 270 || angle === -90 ? -e.beta : angle === 180 ? -e.gamma : e.gamma;
    tilt = Math.max(-1, Math.min(1, a / 25));
  };
  addEventListener('deviceorientation', onTilt);

  // ---------- the rain ----------
  function drop() {
    const level = 1 + t / 25;
    const bad = rng() < Math.min(0.35, 0.07 + t / 250);
    const r = bad ? 11 : 6 + rng() * 6;
    drops.push({
      x: 20 + rng() * (W - 40), y: -20, r, bad,
      vy: (H * 0.28) * level * (0.8 + rng() * 0.4),
      vx: (rng() - 0.5) * 30, hue: 180 + rng() * 120, spin: rng() * 6,
    });
    nextDrop = t + Math.max(0.22, 0.9 / level) * (0.6 + rng() * 0.8);
  }

  function step(dt) {
    t += dt;
    // Steering: a finger pulls the face to it; else the tilt pushes it.
    if (target !== null) vx = (target - x) * 12;
    else vx += (tilt * W * 2.2 - vx) * Math.min(1, dt * 6);
    x = Math.min(W - faceW() * 0.4, Math.max(faceW() * 0.4, x + vx * dt));
    if (over) return;
    if (t > nextDrop) drop();
    const fy = faceY(), fw = faceW();
    // The mouth area: the lower middle of the face.
    const mx = x, my = fy + fw * 0.15, reach = fw * 0.38;
    for (const d of drops) {
      d.y += d.vy * dt; d.x += d.vx * dt; d.spin += dt * 4;
      if (d.gone) continue;
      if (Math.hypot(d.x - mx, d.y - my) < reach + d.r) {
        d.gone = true;
        pops.push({ x: d.x, y: d.y, t: 0, bad: d.bad, hue: d.hue });
        if (d.bad) hurt(d); else eat(d);
      } else if (d.y > H + 30) d.gone = true;
    }
    drops = drops.filter((d) => !d.gone);
    // Wide open as a dot comes near.
    const near = drops.some((d) => !d.bad && d.y < my && my - d.y < fw * 1.2 && Math.abs(d.x - mx) < fw * 0.7);
    if (near && !surprised) { surprised = true; act.mood?.('surprise', 0.7, 1); }
    if (!near) surprised = false;
  }

  function eat() {
    score++;
    size = Math.min(2.2, size + 0.03);
    kit.tone(500 + Math.min(score, 40) * 15, 0.1);
    act.mood?.('joy', 0.9, 1.2);
  }
  function hurt(d) {
    hearts--;
    size = Math.max(1, size - 0.15);
    kit.tone(150, 0.3, 'square', 0.07);
    const u = 0.5 + Math.max(-0.3, Math.min(0.3, (d.x - x) / faceW()));
    act.kick?.(u, 0.35, 1);
    act.mood?.(hearts > 0 ? 'anger' : 'sadness', 1, hearts > 0 ? 1.5 : 1e9);
    if (hearts <= 0) {
      over = true;
      overAt = performance.now();
      best = kit.best(score);
    }
  }

  // ---------- drawing ----------
  function draw() {
    const dpr = canvas.dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(0, 10, 30, 0.25)';
    g.fillRect(0, 0, W, H);
    for (const d of drops) {
      if (d.bad) {
        g.save(); g.translate(d.x, d.y); g.rotate(d.spin);
        g.fillStyle = '#ff3b3b';
        g.beginPath();
        for (let k = 0; k < 16; k++) {
          const rr = k % 2 ? d.r * 0.55 : d.r * 1.25, a = (k / 16) * Math.PI * 2;
          g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.closePath(); g.fill(); g.restore();
      } else {
        const grad = g.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r * 2);
        grad.addColorStop(0, `hsla(${d.hue}, 100%, 85%, 1)`);
        grad.addColorStop(0.4, `hsla(${d.hue}, 100%, 65%, 0.9)`);
        grad.addColorStop(1, `hsla(${d.hue}, 100%, 50%, 0)`);
        g.fillStyle = grad;
        g.beginPath(); g.arc(d.x, d.y, d.r * 2, 0, Math.PI * 2); g.fill();
      }
    }
    for (const p of pops) {
      const k = p.t / 0.35;
      g.strokeStyle = p.bad ? `rgba(255, 60, 60, ${1 - k})` : `hsla(${p.hue}, 100%, 75%, ${1 - k})`;
      g.lineWidth = 2;
      g.beginPath(); g.arc(p.x, p.y, 6 + k * 30, 0, Math.PI * 2); g.stroke();
    }
    text.textContent = over
      ? `Caught ${score} · best ${best} · tap to play again`
      : `${'❤️'.repeat(hearts)}${'🖤'.repeat(3 - hearts)}  ${score} caught · tilt or drag`;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (innerWidth !== W || innerHeight !== H) fit();
    step(dt);
    for (const p of pops) p.t += dt;
    pops = pops.filter((p) => p.t < 0.35);
    kit.placeFace(x, faceY(), faceW());
    draw();
  }

  newRun();
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      cancelAnimationFrame(raf);
      removeEventListener('deviceorientation', onTilt);
      kit.stop();
    },
    get state() { return { score, hearts, size, over, drops: drops.length, x }; },
  };
}
