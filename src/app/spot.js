// Game mode's spot (Phex): the face has a fixed place and size there. A drag
// or a flick moves it only for a moment, it glides back by itself; a hold
// picks it up and the place it is let go becomes the new spot. The app
// (OverlayService) moves the window and tells the page, which answers with
// the face, not with extra UI:
//   look(dx, dy)  dragged away: the head and eyes turn back towards the spot
//                 (dx, dy: the way to it on screen, any length; 0, 0 = done)
//   lift(on)      held: surprised, the dots loosen and shimmer
//   lock()        let go after a hold: a squeeze, a puff of dots, a nod
// randomPalette(random) gives the colours of the second Pointella that marks
// the spot (ghost.html).

/** A few bright colours, evenly apart from a random start: [[r, g, b], ...], 0..1. */
export function randomPalette(random = Math.random, n = 4) {
  const start = random() * 360;
  const out = [];
  for (let k = 0; k < n; k++) {
    const h = (start + (k * 360) / n + (random() - 0.5) * 30 + 360) % 360;
    out.push(hsl(h, 0.85, 0.62));
  }
  return out;
}

function hsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}

/** The way to the spot as head and eye turns: dx, dy on screen (y down). */
export function lookTowards(dx, dy) {
  const d = Math.hypot(dx, dy);
  if (!(d > 0)) return { yaw: 0, pitch: 0, gazeX: 0, gazeY: 0 };
  const x = dx / d, y = dy / d;
  return { yaw: 0.45 * x, pitch: 0.25 * y, gazeX: x, gazeY: -y };
}

/**
 * The face's side of it. core: the page's core; dots: the field; canvas:
 * the face's canvas; setFace(name, intensity, hold): the page's mood setter.
 */
export function createSpot({ core, dots, canvas, setFace }) {
  const layer = core.layers.add('spot', { priority: 22, mode: 'add', weight: 0 });
  let goal = 0; // the layer's weight it eases to
  let aim = lookTowards(0, 0);
  let nod = 0; // seconds of the nod left
  let lifted = false;
  let shimmer = 0;
  const NOD = 0.55;

  core.use({
    name: 'spot',
    update(dt) {
      const want = nod > 0 ? 1 : goal;
      layer.weight += (want - layer.weight) * (1 - Math.exp(-dt / 0.12));
      nod = Math.max(0, nod - dt);
      const bob = nod > 0 ? 0.2 * Math.sin(((NOD - nod) / NOD) * Math.PI * 2) : 0;
      layer.set('headYaw', aim.yaw);
      layer.set('headPitch', aim.pitch + bob);
      layer.set('gazeX', aim.gazeX);
      layer.set('gazeY', aim.gazeY);
      // Held: every so often a few dots come loose and spring back.
      if (lifted && (shimmer -= dt) <= 0) {
        shimmer = 0.22;
        dots.burst?.({ share: 0.08, impulse: 0.12, delay: [0, 0.1], boost: [2, 3] });
      }
    },
  });

  return {
    look(dx, dy) {
      const away = Math.hypot(dx, dy) > 0;
      if (away && !goal && !lifted) setFace('fear', 0.35, 3); // a bit unsure, away from its spot
      aim = lookTowards(dx, dy);
      goal = away ? 1 : 0;
    },
    lift(on) {
      lifted = !!on;
      if (lifted) {
        aim = lookTowards(0, 0);
        goal = 0;
        setFace('surprise', 0.9, 3);
        canvas.classList.add('lifted');
      } else {
        canvas.classList.remove('lifted');
      }
    },
    lock() {
      lifted = false;
      canvas.classList.remove('lifted');
      aim = lookTowards(0, 0);
      goal = 0;
      nod = NOD;
      canvas.animate?.([
        { transform: 'scale(1)' }, { transform: 'scale(0.86)', offset: 0.35 },
        { transform: 'scale(1.05)', offset: 0.7 }, { transform: 'scale(1)' },
      ], { duration: 320, easing: 'ease-out' });
      dots.burst?.({ share: 0.3, impulse: 0.55, delay: [0.12, 0.2], boost: [2, 4] }); // the puff, after the squeeze
      setFace('joy', 0.7, 2.5);
    },
    state: () => ({ weight: layer.weight, goal, lifted, nod, aim }),
  };
}
