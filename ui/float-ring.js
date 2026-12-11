// The singer's ring over apps (tests/test-sing.html ?overlay, SingerOverlay.java):
// a long press on the small singer face brings it to the middle of the screen
// with this ring around it. Same look as the floater's menu (overlay.html):
// a dark see-through halo with drifting dots behind the face, and the brand's
// discs on one even ring, the first at the top, then clockwise. Only the
// discs and the song card take touches: everything else goes to the face
// below (tap, poke, flick). An item with `hold` (seconds) runs only once held
// that long, filling red as you hold (Close); let go early, it does `tap` if
// it has one (Close: the ring folds away).
//
//   const ring = createFloatRing({ items: [{ id, icon, label, run, hold, tap, on }], card });
//   ring.open() / ring.close()     show it (the page also sets html.float-menu)
//   ring.setItems(items)           another layer of discs (Mood's moods, Back)
//   ring.set(id, { on, icon, label })
//   ring.button(id)                the disc, for tests
//   ring.song({ title, sub, progress, playing })   the song card under the ring
//   card: { back, play, next, seek(fraction) }      what its buttons do
//
// The app's window is the width of 0.9 of the screen's short side, and
// taller (the card's room): the ring and the halo fill its top square, the
// card sits below. Sizes are CSS (vw), so they are right while the app's
// window still grows after the page laid out.
import { addBrandStyle } from './brand.js';

const CSS = `
  .pt-float-ring { position: fixed; inset: 0; display: none; z-index: 50; pointer-events: none; -webkit-tap-highlight-color: transparent; }
  .pt-float-ring.open { display: block; }
  /* Behind the face's canvas (z-index -1 under the page's normal flow), over the apps below. */
  canvas.pt-float-halo { position: fixed; left: 0; top: 0; width: 100vw; height: 100vw; z-index: -1; pointer-events: none; display: none; }
  canvas.pt-float-halo.open { display: block; animation: pt-halo-in 0.35s cubic-bezier(.2, 1.15, .5, 1); }
  @keyframes pt-halo-in { from { transform: scale(0.35); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  .pt-float-ring button.disc {
    --r: calc(50vw - 36px);
    position: absolute; left: calc(50vw + var(--x) * var(--r)); top: calc(50vw + var(--y) * var(--r)); pointer-events: auto;
    width: 58px; height: 58px; margin: -29px 0 0 -29px; padding: 0; box-sizing: border-box;
    border-radius: 50%; border: 1px solid rgba(88, 120, 184, 0.7); background: rgba(27, 38, 71, 0.9);
    box-shadow: 0 0 10px rgba(64, 140, 255, 0.18); color: var(--ink);
    font: 500 10.5px/1.15 var(--font-text); display: flex; flex-direction: column; align-items: center;
    justify-content: center; touch-action: none; animation: pt-ring-pop 0.3s cubic-bezier(.2, 1.2, .5, 1) backwards; }
  .pt-float-ring button.disc b { display: block; font-size: 22px; line-height: 26px; font-weight: normal; }
  .pt-float-ring button.disc.on { border-color: var(--dot); background: var(--dot); color: var(--on-dot); box-shadow: var(--glow-dot); }
  .pt-float-ring button.disc:active { background: var(--dot); border-color: var(--dot); color: var(--on-dot); }
  /* The song card: under the ring's square, a night panel with big corners. */
  .pt-float-card { position: absolute; left: 50%; top: calc(100vw + 2px); transform: translateX(-50%);
    width: min(280px, calc(100vw - 24px)); box-sizing: border-box; padding: 8px 14px 10px; pointer-events: auto;
    border-radius: var(--radius-lg); background: rgba(10, 14, 31, 0.92); border: 1px solid var(--rim);
    box-shadow: var(--lift); color: var(--ink); font-family: var(--font-text); }
  .pt-float-card .t { font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pt-float-card .a { font-size: 11px; color: var(--ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pt-float-card .prog { display: flex; justify-content: space-between; margin: 8px 0 7px; padding: 4px 0; cursor: pointer; touch-action: none; }
  .pt-float-card .prog i { width: 5px; height: 5px; border-radius: 50%; background: var(--rim-strong); }
  .pt-float-card .prog i.p { background: var(--dot); box-shadow: 0 0 6px rgba(64, 140, 255, 0.7); }
  .pt-float-card .ctl { display: flex; justify-content: center; align-items: center; gap: 18px; }
  .pt-float-card .ctl button { width: 40px; height: 40px; padding: 0; border-radius: 50%; font-size: 16px; color: var(--ink);
    background: var(--night-600); border: 1.5px solid var(--rim-strong); display: grid; place-items: center; }
  .pt-float-card .ctl button.main { width: 50px; height: 50px; font-size: 20px; background: var(--dot); border-color: var(--dot);
    color: var(--on-dot); box-shadow: var(--glow-dot); }
  .pt-float-card .ctl button:active { transform: scale(0.92); }
  @keyframes pt-ring-pop { from { transform: scale(0.2); opacity: 0; } to { transform: scale(1); opacity: 1; } }`;

const PROGRESS_DOTS = 34;

export function createFloatRing({ items, card = null, doc = document, dotColour = '#ffc98a' }) {
  addBrandStyle(doc).catch(() => {}); // fonts and tokens; the ring works without them
  if (!doc.getElementById('pt-float-ring-style')) {
    const style = doc.createElement('style');
    style.id = 'pt-float-ring-style';
    style.textContent = CSS;
    doc.head.append(style);
  }
  const win = doc.defaultView;
  const el = doc.createElement('div');
  el.className = 'pt-float-ring';
  let buttons = new Map();

  function disc(item, i, count) {
    const a = -Math.PI / 2 + (i / count) * Math.PI * 2; // the first at the top, clockwise
    const b = doc.createElement('button');
    b.className = 'disc';
    b.dataset.id = item.id;
    b.style.setProperty('--x', Math.cos(a).toFixed(4));
    b.style.setProperty('--y', Math.sin(a).toFixed(4));
    b.style.animationDelay = `${i * 25}ms`;
    b.innerHTML = '<b></b><span></span>';
    b.querySelector('b').textContent = item.icon;
    b.querySelector('span').textContent = item.label;
    if (item.on) b.classList.add('on');
    if (!item.hold) b.addEventListener('click', (e) => { e.stopPropagation(); item.run(); });
    else { // held, so it is not hit by accident: it fills red as you hold
      let t0 = 0, raf = 0;
      const show = (k) => { b.style.background = k > 0 ? `conic-gradient(rgba(255, 107, 107, 0.95) ${k * 360}deg, rgba(27, 38, 71, 0.9) 0)` : ''; };
      const stop = () => { win.cancelAnimationFrame(raf); raf = 0; show(0); };
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        t0 = win.performance.now();
        const step = () => {
          const k = (win.performance.now() - t0) / 1000 / item.hold;
          if (k >= 1) { stop(); item.run(); return; }
          show(k);
          raf = win.requestAnimationFrame(step);
        };
        raf = win.requestAnimationFrame(step);
      });
      // Let go early: item.tap, when it has one (Close: the ring closes); slid off or cancelled: nothing.
      b.addEventListener('pointerup', (e) => {
        if (!raf) return;
        stop();
        const r = b.getBoundingClientRect(), m = 6;
        if (item.tap && e.clientX >= r.left - m && e.clientX <= r.right + m && e.clientY >= r.top - m && e.clientY <= r.bottom + m) item.tap();
      });
      for (const ev of ['pointercancel', 'pointerleave']) b.addEventListener(ev, stop);
      b.addEventListener('click', (e) => e.stopPropagation());
    }
    return b;
  }
  function setItems(list) {
    for (const b of buttons.values()) b.remove();
    buttons = new Map(list.map((item, i) => [item.id, disc(item, i, list.length)]));
    el.prepend(...buttons.values());
  }
  setItems(items);

  // The song card: title, where it is (dots; a tap on them jumps there), back, play, next.
  let cardEl = null;
  if (card) {
    cardEl = doc.createElement('div');
    cardEl.className = 'pt-float-card';
    cardEl.innerHTML = `<div class="t"></div><div class="a"></div><div class="prog">${'<i></i>'.repeat(PROGRESS_DOTS)}</div>
      <div class="ctl"><button data-id="back">⏮</button><button data-id="play" class="main">▶</button><button data-id="next">⏭</button></div>`;
    for (const id of ['back', 'play', 'next']) {
      cardEl.querySelector(`[data-id="${id}"]`).addEventListener('click', (e) => { e.stopPropagation(); card[id]?.(); });
    }
    const prog = cardEl.querySelector('.prog');
    prog.addEventListener('click', (e) => {
      e.stopPropagation();
      const r = prog.getBoundingClientRect();
      if (r.width > 0) card.seek?.(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
    });
    el.append(cardEl);
  }

  // The halo: a dark see-through disc filling the window, fading out at its
  // edge, with dots drifting round it and twinkling (as the floater's).
  const halo = doc.createElement('canvas');
  halo.className = 'pt-float-halo';
  const g = halo.getContext('2d');
  const rnd = Math.random;
  const dots = Array.from({ length: 150 }, () => ({
    a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), w: (rnd() - 0.5) * 0.25,
    drift: rnd() * Math.PI * 2, size: 0.6 + rnd() * 1.4, tw: rnd() * Math.PI * 2, tws: 0.6 + rnd() * 2,
  }));
  let raf = 0, last = 0, shown = false;
  function frame(now) {
    raf = 0;
    if (!shown || !g) return;
    raf = win.requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const px = win.devicePixelRatio || 1;
    const W = Math.round(win.innerWidth * px);
    if (halo.width !== W || halo.height !== W) { halo.width = W; halo.height = W; }
    const R = W / 2, cx = W / 2, cy = W / 2, t = now / 1000; // the window's top square
    g.clearRect(0, 0, W, W);
    const fill = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    fill.addColorStop(0, 'rgba(4, 8, 20, 0.55)');
    fill.addColorStop(0.7, 'rgba(4, 8, 20, 0.72)');
    fill.addColorStop(0.88, 'rgba(4, 8, 20, 0.45)');
    fill.addColorStop(1, 'rgba(4, 8, 20, 0)');
    g.fillStyle = fill;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    g.fillStyle = dotColour;
    for (const d of dots) {
      d.a += d.w * dt;
      const r = R * 0.9 * Math.min(1, d.r + 0.04 * Math.sin(t * 0.5 + d.drift));
      const k = 0.5 + 0.5 * Math.sin(t * d.tws + d.tw);
      g.globalAlpha = 0.12 + 0.55 * k * k;
      g.beginPath(); g.arc(cx + r * Math.cos(d.a), cy + r * Math.sin(d.a), d.size * px * (0.7 + 0.4 * k), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }

  doc.body.prepend(halo); // first, so the face's canvas paints over it
  doc.body.append(el);
  return {
    el, halo,
    open() {
      shown = true;
      el.classList.add('open');
      halo.classList.add('open');
      last = 0;
      if (!raf) raf = win.requestAnimationFrame(frame);
    },
    close() {
      shown = false;
      el.classList.remove('open');
      halo.classList.remove('open');
    },
    get isOpen() { return shown; },
    set(id, { on, icon, label } = {}) {
      const b = buttons.get(id);
      if (!b) return;
      if (on !== undefined) b.classList.toggle('on', !!on);
      if (icon !== undefined) b.querySelector('b').textContent = icon;
      if (label !== undefined) b.querySelector('span').textContent = label;
    },
    button: (id) => buttons.get(id),
    setItems,
    card: cardEl,
    song({ title = '', sub = '', progress = 0, playing = false } = {}) {
      if (!cardEl) return;
      cardEl.querySelector('.t').textContent = title || 'No song yet';
      cardEl.querySelector('.a').textContent = sub;
      const lit = Math.round(Math.min(1, Math.max(0, progress)) * PROGRESS_DOTS);
      cardEl.querySelectorAll('.prog i').forEach((d, i) => d.classList.toggle('p', i < lit));
      const play = cardEl.querySelector('[data-id="play"]');
      play.textContent = playing ? '⏸' : '▶';
      play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    },
  };
}
