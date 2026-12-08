// Dot sculpt: mould the face. Grab a part of it and drag: brows up and down,
// eyes wide or shut, the nose wrinkled, the mouth corners into a grin or a
// frown, the jaw open, the head turned. 🎲 makes a random silly face, ↺ a
// plain one, ⭐ keeps it as your own mood (⭐ Mine in the Mood ring),
// 📸 saves a picture (Pictures/Pointella in the app).
//
//   const game = createDotSculpt({ host, face, events, act, app });
//   game.stop();
//
// face:   the element holding the dot face (the game centres it, big)
// act:    { pose(values | null), tint(regions | null, rgb, mix), mood(name), kick(u, v, strength),
//           keepMood(values) -> true if kept }
//         from overlay.html; pose holds face parameters (src/face/params.js) over the moods,
//         tint lights the dots of face regions (the part being moulded)
// app:    window.Android in the overlay app (savePicture), else nothing
// events: { exit() }

import { createKit } from './kit.js';
import { PARAMS } from '../src/face/params.js';
import { REGIONS, REGION_COLOR } from '../src/face/regions.js';

// Cheekbones (cheekbones, cheekboneHeight) where this build of the face has them.
const BONES = 'cheekbones' in PARAMS && 'cheekboneHeight' in PARAMS;

// Which part of the face is under the finger, from where it touched inside
// the face's box (u across, v down, 0..1). The head's dots fill about the
// middle 48% of the box across and 64% down (measured on the overlay).
export function partAt(u, v) {
  const cu = (u - 0.5) / 0.24, cv = (v - 0.52) / 0.32; // -1..1 over the head
  if (Math.hypot(cu, cv) > 1.12) return 'head';
  if (cv < -0.47) return 'top';
  if (cv < -0.2) return 'brows';
  if (cv < 0.14) return 'eyes';
  if (cv < 0.47) return Math.abs(cu) < 0.28 ? 'nose' : BONES && Math.abs(cu) > 0.62 ? 'bones' : 'cheeks';
  if (cv < 0.78) return Math.abs(cu) > 0.24 ? 'corners' : 'mouth';
  return 'jaw';
}

// What a drag does to each part: dx, dy are in face heights (right, down).
// side is -1 on the viewer's left half of the face, 1 on the right.
const MOULD = {
  top: (dx, dy) => ({ browRaise: -dy * 2, headRoll: -dx * 1.2 }),
  brows: (dx, dy, side) => (dy < 0
    ? { browRaise: -dy * 3, browInnerUp: -dx * side * 3 }
    : { browFurrow: dy * 3, browRaise: -dy * 2, browInnerUp: -dx * side * 3 }),
  eyes: (dx, dy) => (dy < 0 ? { eyeWide: -dy * 4, eyeClose: dy * 4, gazeX: dx * 4 } : { eyeClose: dy * 4, eyeWide: -dy * 3, gazeX: dx * 4 }),
  nose: (dx, dy) => ({ noseWrinkle: -dy * 4, upperLipRaise: -dy * 3 }),
  cheeks: (dx, dy) => ({ cheekRaise: -dy * 4, eyeSquint: -dy * 2 }),
  // The outer cheeks: out = prominent bones, in = soft; up and down moves them.
  bones: (dx, dy, side) => ({ cheekbones: dx * side * 4, cheekboneHeight: -dy * 4 }),
  corners: (dx, dy, side) => ({ smile: -dy * 4, mouthWide: dx * side * 4, mouthRound: -dx * side * 4 }),
  mouth: (dx, dy) => (dy > 0 ? { jawOpen: dy * 4 } : { jawOpen: dy * 4, lipPress: -dy * 4 }),
  jaw: (dx, dy) => ({ jawOpen: dy * 4, headYaw: dx * 0.8 }),
  head: (dx, dy) => ({ headYaw: dx * 1.6, headPitch: dy * 1.2 }),
};

// The face regions (src/face/regions) each part moves, lit while it is held.
export const PART_REGIONS = {
  top: ['skull'], brows: ['brow'], eyes: ['eye'], nose: ['nose'], cheeks: ['cheek'], bones: ['cheek'],
  corners: ['mouth', 'cheek'], mouth: ['mouth'], jaw: ['jaw', 'mouth'], head: REGIONS,
};
const PART_COLOR = { ...Object.fromEntries(Object.entries(PART_REGIONS).map(([p, r]) => [p, REGION_COLOR[r[0]]])), head: '#ffffff', bones: '#ffb347' };
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const clamp = (name, v) => Math.min(PARAMS[name].max, Math.max(PARAMS[name].min, v));

export function createDotSculpt({ host, face, events = {}, act = {}, app = null, rng = Math.random }) {
  const kit = createKit({ host, face, name: 'dot-sculpt' });
  const text = kit.label({ top: 'auto', bottom: '22px' });
  const say = (s) => { text.textContent = s; };
  const HINT = 'Drag a part of the face to mould it';
  say(HINT);
  const hud = kit.hud({
    icon: '🗿', title: 'Sculpt', stats: [] /* the ring under the finger names the part */,
    buttons: [['🎲', () => silly()], ['↺', () => reset()], ['⭐', () => keep()], ['📸', () => save()], ['✕', () => events.exit?.()]],
  });

  // Touches land on this see-through cover (the face itself takes none in a game).
  const pad = document.createElement('div');
  Object.assign(pad.style, { position: 'fixed', inset: '0', touchAction: 'none', zIndex: '2' });
  kit.add(pad);
  const mark = document.createElement('div'); // a ring under the finger, with the part's name
  Object.assign(mark.style, {
    position: 'fixed', width: '56px', height: '56px', margin: '-28px 0 0 -28px', borderRadius: '50%',
    border: '2px solid rgba(140, 200, 255, 0.8)', pointerEvents: 'none', display: 'none', zIndex: '3',
    color: '#cde', font: '11px system-ui', textAlign: 'center', lineHeight: '96px', textShadow: '0 1px 2px #000',
  });
  kit.add(mark);

  let pose = {};      // the moulded face: parameter -> value
  let grab = null;    // { part, side, x, y, from }

  function layout() {
    const W = innerWidth, H = innerHeight;
    const fw = Math.min(W * 0.92, (H - 120) / 1.25);
    kit.placeFace(W / 2, H / 2 + 20, fw);
  }
  addEventListener('resize', layout);

  const show = () => act.pose?.({ ...pose });

  pad.addEventListener('pointerdown', (e) => {
    const box = face.getBoundingClientRect();
    const u = (e.clientX - box.left) / box.width, v = (e.clientY - box.top) / box.height;
    const part = partAt(u, v);
    grab = { part, side: u < 0.5 ? -1 : 1, x: e.clientX, y: e.clientY, from: { ...pose }, h: box.height };
    pad.setPointerCapture?.(e.pointerId);
    Object.assign(mark.style, { display: 'block', left: `${e.clientX}px`, top: `${e.clientY}px` });
    mark.textContent = part;
    mark.style.borderColor = PART_COLOR[part];
    mark.style.color = PART_COLOR[part];
    act.tint?.(PART_REGIONS[part], rgbOf(PART_COLOR[part]), part === 'head' ? 0.35 : 0.8);
    say('');
  });
  pad.addEventListener('pointermove', (e) => {
    if (!grab) return;
    const dx = (e.clientX - grab.x) / grab.h, dy = (e.clientY - grab.y) / grab.h;
    const change = MOULD[grab.part](dx, dy, grab.side);
    pose = { ...grab.from };
    for (const [name, d] of Object.entries(change)) {
      if (!d || !PARAMS[name]) continue;
      pose[name] = clamp(name, (grab.from[name] ?? PARAMS[name].default) + d);
    }
    Object.assign(mark.style, { left: `${e.clientX}px`, top: `${e.clientY}px` });
    show();
  });
  const lift = (e) => {
    e.stopPropagation();
    if (!grab) return;
    // A tap without a drag pokes the face instead.
    if (Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 6) {
      const box = face.getBoundingClientRect();
      act.kick?.((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height, 0.35);
    }
    grab = null;
    mark.style.display = 'none';
    act.tint?.(null);
    say(HINT);
  };
  pad.addEventListener('pointerup', lift);
  pad.addEventListener('pointercancel', lift);

  function reset() {
    pose = {};
    act.pose?.(null);
    act.mood?.('neutral', 1, 1e9);
  }

  function keep() {
    const own = Object.keys(pose).some((k) => !/^(head|gaze)/.test(k) && pose[k] !== PARAMS[k].default);
    if (!own || !act.keepMood?.(pose)) { say('Mould the face first, then ⭐ keeps it'); return; }
    kit.tone(660, 0.08, 'triangle'); setTimeout(() => kit.tone(990, 0.12, 'triangle'), 90);
    say('Kept! Pick it as ⭐ Mine in the Mood ring');
  }

  function silly() {
    const r = (a, b) => a + rng() * (b - a);
    pose = {
      browRaise: r(0, 1), browInnerUp: r(0, 1), browFurrow: rng() < 0.4 ? r(0, 1) : 0,
      eyeWide: r(0, 1), eyeClose: rng() < 0.25 ? r(0.3, 1) : 0, eyeSquint: r(0, 0.6),
      noseWrinkle: r(0, 1), cheekRaise: r(0, 1),
      jawOpen: r(0, 0.9), smile: r(-1, 1), mouthWide: r(0, 1), mouthRound: r(0, 0.8),
      upperLipRaise: r(0, 0.8), gazeX: r(-1, 1), gazeY: r(-0.6, 0.6),
      ...(BONES ? { cheekbones: r(-1, 1), cheekboneHeight: r(-0.8, 0.8) } : {}),
      headYaw: r(-0.4, 0.4), headPitch: r(-0.25, 0.25), headRoll: r(-0.25, 0.25),
    };
    show();
    kit.tone(300 + rng() * 500, 0.12, 'triangle');
  }

  // ---------- the picture ----------
  // The face's canvas only holds a picture while a frame is being drawn, so
  // it is copied in an animation frame queued after the renderer's.
  function grabPicture() {
    return new Promise((resolve) => {
      setTimeout(() => requestAnimationFrame(() => {
        const src = face.querySelector('canvas');
        const out = document.createElement('canvas');
        out.width = src.width; out.height = src.height;
        const g = out.getContext('2d');
        g.fillStyle = '#05070d';
        g.fillRect(0, 0, out.width, out.height);
        g.drawImage(src, 0, 0);
        g.fillStyle = 'rgba(205, 221, 238, 0.6)';
        g.font = `${Math.round(out.width * 0.035)}px system-ui`;
        g.textAlign = 'right';
        g.fillText('dot face', out.width * 0.97, out.height * 0.97);
        resolve(out.toDataURL('image/png'));
      }), 0);
    });
  }
  async function save() {
    const url = await grabPicture();
    const name = `dotface-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    kit.tone(1200, 0.08, 'square', 0.05);
    flash();
    if (app?.savePicture) {
      const where = app.savePicture(name, url.slice(url.indexOf(',') + 1));
      say(where ? `Saved: ${where}` : 'The picture was not saved');
    } else {
      const a = document.createElement('a');
      a.href = url; a.download = name;
      a.click();
      say('Picture saved');
    }
    lastPicture = url;
  }
  let lastPicture = '';
  function flash() {
    const f = document.createElement('div');
    Object.assign(f.style, { position: 'fixed', inset: '0', background: '#fff', opacity: '0.7', pointerEvents: 'none', transition: 'opacity 0.4s', zIndex: '6' });
    host.append(f);
    requestAnimationFrame(() => requestAnimationFrame(() => { f.style.opacity = '0'; }));
    setTimeout(() => f.remove(), 500);
  }

  layout();
  reset();

  return {
    stop() {
      removeEventListener('resize', layout);
      act.pose?.(null);
      kit.stop();
    },
    get state() { return { pose: { ...pose }, lastPicture }; },
  };
}
