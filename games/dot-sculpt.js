// Dot sculpt: mould the face. Two modes (the first button in the top bar):
//
//  🙂 Mood   handles sit on the face's parts (brows, eyes, nose, cheeks,
//            cheekbones, mouth corners, lips, chin, hairline). The finger
//            takes the nearest handle (a line shows which), and a drag moves
//            that part: brows up and down, eyes wide or shut, a grin or a
//            frown... Away from every handle a drag turns the head.
//            ⭐ keeps the face as your own mood (⭐ Mine in the Mood ring).
//  🗿 Shape  about 180 points over the whole face (face/faces.js
//            SHAPE_POINTS: the anchors, cheek points and a net between them).
//            Drag a point and the face itself changes, both sides alike.
//            A short press selects a point: then a drag anywhere moves it,
//            so the finger doesn't hide it. A long press selects that side
//            only (a crooked smile, one brow higher...). A tap off the
//            points lets go of it.
//            ⭐ keeps it as your own face (⭐ Mine in the You ring).
//            The group button (bottom left, ◎ 1 / S / M / L) moves the
//            neighbours too: the points around the selected one follow it,
//            less the further away (a soft brush), so a whole cheek or jaw
//            moves at once.
//
// ↶ (bottom left) takes back the last change, one step a tap (each mode has
// its own steps). 🎲 a random face, ↺ back to plain, 📸 saves a picture
// (Pictures/Pointella).
//
//   const game = createDotSculpt({ host, face, events, act, app });
//   game.stop();
//
// act (overlay.html): pose(values | null), tint(regions | null, rgb, mix), mood(name),
//   kick(u, v, strength), keepMood(values), locate([[u, v]...]) -> [{x, y}] + unit
//   (CSS px per head unit), shape({ shift, bands } | null, moved uvs?), keepFace(face),
//   face() -> { name, shift, bands, person }
// app:    window.Android in the overlay app (savePicture), else nothing
// events: { exit() }

import { createKit } from './kit.js';
import { PARAMS } from '../src/face/params.js';
import { REGIONS, REGION_COLOR } from '../src/face/regions.js';
import { ANCHORS } from '../src/face/person/anchors.js';
import { SHAPE_POINTS } from '../src/face/faces.js';
import { LAYOUT } from '../src/face/regions/layout.js';

const BONES = 'cheekbones' in PARAMS && 'cheekboneHeight' in PARAMS;
const anchor = Object.fromEntries(ANCHORS.map((a) => [a.name, a]));
const uvOf = (...names) => [
  names.reduce((s, n) => s + anchor[n].u, 0) / names.length,
  names.reduce((s, n) => s + anchor[n].v, 0) / names.length,
];

// ---------- Mood mode ----------
// What a drag does to each part: dx, dy in head heights (right, down);
// side is -1 on the viewer's left half of the face, 1 on the right.
const MOULD = {
  top: (dx, dy) => ({ browRaise: -dy * 2, headRoll: -dx * 1.2 }),
  brows: (dx, dy, side) => (dy < 0
    ? { browRaise: -dy * 3, browInnerUp: -dx * side * 3 }
    : { browFurrow: dy * 3, browRaise: -dy * 2, browInnerUp: -dx * side * 3 }),
  eyes: (dx, dy) => (dy < 0 ? { eyeWide: -dy * 4, eyeClose: dy * 4, gazeX: dx * 4 } : { eyeClose: dy * 4, eyeWide: -dy * 3, gazeX: dx * 4 }),
  nose: (dx, dy) => ({ noseWrinkle: -dy * 4, upperLipRaise: -dy * 3 }),
  // Cheeks show little from the front on their own: up lifts them with a
  // bit of a smile and squint, sideways makes them full or hollow.
  cheeks: (dx, dy, side) => ({ cheekRaise: -dy * 7, eyeSquint: -dy * 3, smile: -dy * 2.5, cheekbones: dx * side * 6 }),
  bones: (dx, dy, side) => ({ cheekbones: dx * side * 7, cheekboneHeight: -dy * 7 }),
  corners: (dx, dy, side) => ({ smile: -dy * 4, mouthWide: dx * side * 4, mouthRound: -dx * side * 4 }),
  mouth: (dx, dy) => (dy > 0 ? { jawOpen: dy * 4 } : { jawOpen: dy * 4, lipPress: -dy * 4 }),
  jaw: (dx, dy) => ({ jawOpen: dy * 4, headYaw: dx * 0.8 }),
  head: (dx, dy) => ({ headYaw: dx * 1.6, headPitch: dy * 1.2 }),
};
// Where each part's handle sits (anchor names; several = their middle).
export const MOOD_HANDLES = [
  ['top', 'hairline'],
  ['brows', 'browPeakL'], ['brows', 'browPeakR'],
  ['eyes', 'irisL'], ['eyes', 'irisR'],
  ['nose', 'noseTip'],
  ['cheeks', 'cheekHollowL'], ['cheeks', 'cheekHollowR'],
  ...(BONES ? [['bones', 'cheekBoneL'], ['bones', 'cheekBoneR']] : []),
  ['corners', 'mouthCornerL'], ['corners', 'mouthCornerR'],
  ['mouth', 'upperLipDip', 'lowerLipEdge'],
  ['jaw', 'chinBottom'],
].map(([part, ...names]) => ({ part, uv: uvOf(...names), side: Math.sign(anchor[names[0]].u) || 0 }));

export const PART_REGIONS = {
  top: ['skull'], brows: ['brow'], eyes: ['eye'], nose: ['nose'], cheeks: ['cheek'], bones: ['cheek'],
  corners: ['mouth', 'cheek'], mouth: ['mouth'], jaw: ['jaw', 'mouth'], head: REGIONS,
};
const PART_NAME = {
  top: 'forehead', brows: 'brow', eyes: 'eye', nose: 'nose', cheeks: 'cheek', bones: 'cheekbone',
  corners: 'mouth corner', mouth: 'lips', jaw: 'chin', head: 'head',
};
const PART_COLOR = { ...Object.fromEntries(Object.entries(PART_REGIONS).map(([p, r]) => [p, REGION_COLOR[r[0]]])), head: '#ffffff', bones: '#ffb347' };
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const clamp = (name, v) => Math.min(PARAMS[name].max, Math.max(PARAMS[name].min, v));

// ---------- Shape mode ----------
// Every anchor but the iris (the eyes keep their place in the rig). A shift
// is kept per point without its L or R, for the viewer's right side; the
// other side is its mirror (face/faces.js).
const base = (name) => name.replace(/[LR]$/, '');
export const SHAPE_HANDLES = SHAPE_POINTS.filter((a) => !a.name.startsWith('iris'))
  .map((a) => ({ name: a.name, point: base(a.name), uv: [a.u, a.v], side: Math.sign(a.u) }));
const REACH = 0.15; // head units a point may move each way
// Cheek points: a drag outwards also fills the cheek towards the viewer
// (seen from the front the skin mostly moves in depth), with more room.
const PUFFY = /^(cheek|underEye|nasolabial)/;
const PUFF = 1.2, CHEEK_REACH = 0.3;
const NEXT_MODE = { mood: 'shape', shape: 'mood' };
const MODE_ICON = { mood: '🙂', shape: '🗿' };
const LONG_PRESS = 450; // ms held still on a point: that side only
const UNDO_STEPS = 40;
// Group sizes: how far (face-map units, u times the aspect) the neighbours
// of the selected point follow it. The first is the point alone.
export const GROUP_SIZES = [0, 0.2, 0.35, 0.55];
const GROUP_LABEL = ['1', 'S', 'M', 'L'];
const GROUP_SAY = ['Group: the point alone', 'Group: the point and its near neighbours',
  'Group: a wider patch around the point', 'Group: a large part of the face'];

// The points that move with SHAPE_HANDLES[index], each with how much (1 at
// the point, fading to 0 at the group's edge): Map key -> weight, where key
// is the shift's name (the pair's base name, or one side's own name).
// one: that side only (a midline point has no side, so it moves the pairs).
export function groupOf(index, one, size) {
  const h = SHAPE_HANDLES[index];
  const oneSide = one && h.side !== 0;
  const keyOf = (x) => (oneSide && x.side ? x.name : x.point);
  const group = new Map([[keyOf(h), 1]]);
  if (!size) return group;
  const A = LAYOUT.aspect;
  const u0 = oneSide ? h.uv[0] : Math.abs(h.uv[0]);
  for (const x of SHAPE_HANDLES) {
    if (oneSide ? x.side !== h.side && x.side !== 0 : x.side < 0) continue;
    const d = Math.hypot((x.uv[0] - u0) * A, x.uv[1] - h.uv[1]);
    if (d >= size) continue;
    const w = 0.5 * (1 + Math.cos((Math.PI * d) / size));
    const key = keyOf(x);
    if (w > (group.get(key) ?? 0)) group.set(key, w);
  }
  return group;
}
// How much handle x moves with a group made for one side or both.
const weightIn = (group, x, oneSide) => group.get(oneSide && x.side ? x.name : x.point) ?? 0;
// A net point is named after the area it sits in (u, v on the face map).
const AREA = [
  [(u, v) => v > 0.3, 'forehead', 'skull'], [(u, v) => v > 0.12, 'brow', 'brow'],
  [(u, v) => Math.abs(u) > 0.62, 'side', 'cheek'], [(u, v) => v > -0.05, 'eye', 'eye'],
  [(u, v) => Math.abs(u) < 0.18 && v > -0.48, 'nose', 'nose'],
  [(u, v) => v < -0.78, 'chin', 'jaw'], [(u, v) => v < -0.48 && Math.abs(u) < 0.36, 'mouth', 'mouth'],
  [() => true, 'cheek', 'cheek'],
];
const areaOf = ([u, v]) => AREA.find(([test]) => test(u, v));
const pretty = (h) => (/^g\d/.test(h.point) ? `${areaOf(h.uv)[1]} point` : h.point.replace(/([A-Z])/g, ' $1').toLowerCase());
const regionOfPoint = (p) => (/^brow/.test(p) ? 'brow' : /^eye|^iris/.test(p) ? 'eye' : /^nose|^nostril/.test(p) ? 'nose'
  : /Lip|^mouth/.test(p) ? 'mouth' : /^chin|^jaw/.test(p) ? 'jaw' : /^cheek/.test(p) ? 'cheek' : 'skull');

// The handle nearest to (x, y) among placed ones, within reach px; else null.
export function nearest(handles, spots, x, y, reach) {
  let best = null, bestD = reach;
  handles.forEach((h, i) => {
    const s = spots[i];
    if (!s) return;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

export function createDotSculpt({ host, face, events = {}, act = {}, app = null, rng = Math.random }) {
  const kit = createKit({ host, face, name: 'dot-sculpt' });
  const text = kit.label({ top: 'auto', bottom: '22px' });
  const say = (s) => { text.textContent = s; };
  const HINTS = {
    mood: 'Drag a part of the face · elsewhere turns the head',
    shape: 'Drag a point · tap selects it · hold for one side only',
  };
  let mode = 'mood';
  const hud = kit.hud({
    icon: '🗿', title: 'Sculpt', stats: [],
    buttons: [['🙂', () => setMode(NEXT_MODE[mode])], ['🎲', () => silly()], ['↺', () => reset()],
      ['⭐', () => keep()], ['📸', () => save()], ['✕', () => events.exit?.()]],
  });
  const modeButton = hud.buttons[0];

  // Bottom left: ↶ one step back, and in Shape the group size.
  const tools = document.createElement('div');
  Object.assign(tools.style, { position: 'fixed', left: '12px', bottom: '64px', display: 'flex', flexDirection: 'column', gap: '10px', zIndex: '7' });
  const toolButton = (text, act) => {
    const b = document.createElement('button');
    b.className = 'dfg-btn';
    b.textContent = text;
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('pointerup', (e) => { e.stopPropagation(); act(); });
    tools.append(b);
    return b;
  };
  const groupButton = toolButton('◎ 1', () => setGroup((group + 1) % GROUP_SIZES.length));
  Object.assign(groupButton.style, { width: 'auto', minWidth: '52px', borderRadius: '20px', padding: '0 10px', font: "16px 'Fredoka', system-ui, sans-serif" });
  groupButton.title = 'Group: move the neighbours too';
  const undoButton = toolButton('↶', () => undo());
  undoButton.title = 'Undo';
  kit.add(tools);

  // The handles, drawn on a canvas under the touch cover.
  const paint = kit.canvas();
  paint.style.pointerEvents = 'none';
  paint.style.zIndex = '2';
  const g = paint.getContext('2d');
  // Touches land on this see-through cover (the face itself takes none in a game).
  const pad = document.createElement('div');
  Object.assign(pad.style, { position: 'fixed', inset: '0', touchAction: 'none', zIndex: '3' });
  kit.add(pad);

  let pose = {};                         // Mood: parameter -> value
  const start = act.face?.() ?? {};      // the face before the game
  const startShift = () => JSON.parse(JSON.stringify(start.shift ?? {}));
  let shape = { shift: startShift(), bands: start.bands ?? [] };
  let shaped = false;                    // Shape changed something
  let grab = null;   // { handle index or -1 (head), x, y, from, finger: {x, y}, one }
  let sel = null;    // Shape: the selected point { index, one } (moved by drags anywhere)
  let pressTimer = 0;
  let spots = [];
  let group = 0;     // Shape: index in GROUP_SIZES
  const steps = { mood: [], shape: [] }; // undo: what each mode was before its changes
  // The handles show only around a touch: all of them as the finger lands
  // (and a moment at the start), then only the one it locked on.
  let showUntil = performance.now() + 1500, seen = 0;

  const handles = () => (mode === 'mood' ? MOOD_HANDLES : SHAPE_HANDLES);
  const shaping = () => mode !== 'mood';
  const show = () => act.pose?.({ ...pose });

  function layout() {
    const W = innerWidth, H = innerHeight;
    // Big: the head fills only the middle of the face's box, and the
    // handles need room between them.
    const fw = Math.min(W * 1.75, ((H - 110) / 1.25) * 1.3);
    kit.placeFace(W / 2, (H + 52 - 50) / 2, fw);
    paint.fit();
  }
  addEventListener('resize', layout);

  // ---------- undo ----------
  const copy = (v) => JSON.parse(JSON.stringify(v));
  function remember(was) {
    const list = steps[mode];
    list.push(copy(was));
    if (list.length > UNDO_STEPS) list.shift();
    showUndo();
  }
  function showUndo() { undoButton.style.opacity = steps[mode].length ? '1' : '0.4'; }
  function undo() {
    const was = steps[mode].pop();
    showUndo();
    if (!was) { say('Nothing to undo'); return; }
    grab = null;
    kit.tone(440, 0.06, 'triangle');
    if (mode === 'mood') {
      pose = was;
      if (Object.keys(pose).length) show(); else act.pose?.(null);
    } else {
      shape.shift = was;
      shaped = JSON.stringify(was) !== JSON.stringify(start.shift ?? {});
      act.shape?.(shape);
    }
    say(`Undone · ${steps[mode].length} more step${steps[mode].length === 1 ? '' : 's'} back`);
  }

  function setGroup(i) {
    group = i;
    groupButton.textContent = `◎ ${GROUP_LABEL[group]}`;
    groupButton.style.boxShadow = group ? 'inset 0 0 0 2px #8fe3ff' : '';
    showUntil = performance.now() + 900; // the points, to see the group
    say(GROUP_SAY[group]);
    kit.tone(500 + group * 120, 0.05, 'triangle');
  }

  function setMode(next) {
    mode = next;
    modeButton.textContent = MODE_ICON[mode];
    groupButton.style.display = mode === 'shape' ? '' : 'none';
    showUndo();
    grab = null;
    sel = null;
    act.tint?.(null);
    showUntil = performance.now() + 1500;
    say(shaping() && start.person ? 'Shape moulds the built-in face, not your own captured one' : HINTS[mode]);
    kit.tone(mode === 'mood' ? 520 : 390, 0.08, 'triangle');
  }

  // ---------- drawing ----------
  let raf = 0;
  function draw() {
    raf = requestAnimationFrame(draw);
    const list = handles();
    spots = act.locate ? act.locate(list.map((h) => h.uv)) : [];
    const d = paint.dpr;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    const now = performance.now();
    seen += ((now < showUntil ? 1 : 0) - seen) * (now < showUntil ? 0.35 : 0.12);
    // Held (a finger on it) or selected (Shape): it and its twin stay shown.
    const held = grab ? grab.index : sel ? sel.index : null;
    const one = grab ? grab.one : sel?.one;
    const partner = held !== null && held >= 0 && mode === 'shape' && !one ? list[held].point : null;
    const heldPart = held !== null && held >= 0 && mode === 'mood' ? list[held].part : null;
    // Shape: the selected point's group, each point as big as it moves.
    const members = held !== null && held >= 0 && mode === 'shape' && group ? (grab?.group ?? groupOf(held, one, GROUP_SIZES[group])) : null;
    const oneSide = !!one && held !== null && held >= 0 && list[held].side !== 0;
    list.forEach((h, i) => {
      const s = spots[i];
      if (!s) return;
      const on = i === held, twin = !on && ((partner && h.point === partner) || (heldPart && h.part === heldPart));
      const w = members && !on && !twin ? weightIn(members, h, oneSide) : 0;
      const color = mode === 'mood' ? PART_COLOR[h.part] : (on || w) && one ? '#ffc27a' : '#8fe3ff';
      const r = on ? 11 : twin ? 8 : w ? 3.5 + 4 * w : mode === 'mood' ? 7 : 4.5;
      g.globalAlpha = 0.95 * (on || twin ? 1 : w ? 0.35 + 0.65 * w : seen);
      if (g.globalAlpha < 0.02) return;
      g.beginPath();
      g.arc(s.x, s.y, r, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();
      g.lineWidth = on ? 3 : 1.5;
      g.strokeStyle = on ? '#fff' : 'rgba(0,0,0,0.6)';
      g.stroke();
    });
    g.globalAlpha = 1;
    if (held !== null) {
      // The pick, shown: a line from the finger to what it holds, and its name.
      const index = held;
      const s = index >= 0 ? spots[index] : null;
      const f = grab?.finger;
      if (s && f) {
        g.setLineDash([4, 4]);
        g.strokeStyle = 'rgba(255,255,255,0.7)';
        g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(s.x, s.y); g.stroke();
        g.setLineDash([]);
      }
      const h = list[index];
      const name = index < 0 ? 'head' : mode === 'mood' ? PART_NAME[h.part] : pretty(h) + (one ? ' · this side' : '');
      const at = s ?? f;
      if (!at) return;
      g.font = "15px 'Fredoka', system-ui, sans-serif";
      g.textAlign = 'center';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(0,0,0,0.75)';
      g.strokeText(name, at.x, at.y - 18);
      g.fillStyle = '#fff';
      g.fillText(name, at.x, at.y - 18);
    }
  }

  // ---------- touch ----------
  // Which way +u on the face map runs on screen (1 right, -1 left), at height v.
  function screenDirOfU(v) {
    const [a, b] = act.locate?.([[0, v], [0.3, v]]) ?? [];
    return a && b && b.x < a.x ? -1 : 1;
  }
  const reachPx = () => Math.max(34, Math.min(80, (spots.unit || 300) * (mode === 'mood' ? 0.2 : 0.09)));
  // Takes hold of handle index (Mood: -1 = the head) from (x, y) on.
  function startGrab(index, one, x, y) {
    const list = handles();
    const box = face.getBoundingClientRect();
    grab = {
      // h: the head's height (it fills about 64% of the box)
      index, one, x, y, h: box.height * 0.64, finger: { x, y },
      from: mode === 'mood' ? { ...pose } : JSON.parse(JSON.stringify(shape.shift)),
      unit: spots.unit || box.height / 2,
      uDir: screenDirOfU(index >= 0 ? list[index].uv[1] : 0),
      group: mode === 'shape' ? groupOf(index, one, GROUP_SIZES[group]) : null,
      kept: false, // its step is in the undo list
    };
    if (mode === 'mood') {
      const part = index < 0 ? 'head' : list[index].part;
      act.tint?.(PART_REGIONS[part], rgbOf(PART_COLOR[part]), part === 'head' ? 0.35 : 0.8);
    } else {
      const h = list[index];
      const region = /^g\d/.test(h.point) ? areaOf(h.uv)[2] : regionOfPoint(h.point);
      act.tint?.([region], one ? [255, 194, 122] : [143, 227, 255], 0.45);
    }
  }
  let press = null; // Shape: a finger down, not yet a drag { i, x, y, moved, long }
  pad.addEventListener('pointerdown', (e) => {
    const list = handles();
    const i = nearest(list, spots, e.clientX, e.clientY, reachPx());
    pad.setPointerCapture?.(e.pointerId);
    showUntil = performance.now() + 450; // all handles, then just the locked one
    say('');
    if (mode === 'mood') {
      startGrab(i ?? -1, false, e.clientX, e.clientY);
      kit.tone(700, 0.04, 'sine', 0.05);
      return;
    }
    // Shape: what the touch is (tap, hold or drag) is known only later.
    press = { i, x: e.clientX, y: e.clientY, moved: false, long: false };
    clearTimeout(pressTimer);
    if (i !== null) {
      kit.tone(700, 0.04, 'sine', 0.05);
      pressTimer = setTimeout(() => { // held still: this side only
        if (!press || press.moved) return;
        press.long = true;
        sel = { index: i, one: true };
        startGrab(i, true, press.x, press.y);
        kit.tone(520, 0.06, 'triangle'); setTimeout(() => kit.tone(780, 0.08, 'triangle'), 70);
        navigator.vibrate?.(25);
      }, LONG_PRESS);
    }
  });
  let pending = false;
  pad.addEventListener('pointermove', (e) => {
    if (press && !grab) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 8) return;
      press.moved = true;
      clearTimeout(pressTimer);
      // A drag moves the selected point, wherever it starts; with none
      // selected, the point under the finger (both sides).
      const target = sel ?? (press.i !== null ? { index: press.i, one: false } : null);
      if (!target) { say('Tap a point first'); return; }
      sel = target;
      startGrab(target.index, target.one, e.clientX, e.clientY);
    }
    if (!grab) return;
    grab.finger = { x: e.clientX, y: e.clientY };
    // The first real move of a drag keeps the face before it: one undo step.
    if (!grab.kept && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) >= 6) { grab.kept = true; remember(grab.from); }
    if (mode === 'mood') {
      const h = grab.index >= 0 ? MOOD_HANDLES[grab.index] : null;
      const dx = (e.clientX - grab.x) / grab.h, dy = (e.clientY - grab.y) / grab.h;
      // side: -1 on the left of the screen, 1 on the right.
      const change = MOULD[h ? h.part : 'head'](dx, dy, h && h.side ? h.side * grab.uDir : 1);
      pose = { ...grab.from };
      for (const [name, d] of Object.entries(change)) {
        if (!d || !PARAMS[name]) continue;
        pose[name] = clamp(name, (grab.from[name] ?? PARAMS[name].default) + d);
      }
      show();
      return;
    }
    // Shape: the point follows the finger, in head units (+x away from the
    // midline, +y up). Both sides: the pair's shift, and a midline point only
    // moves up and down. One side: that side's own shift (its L or R name),
    // and a midline point may move sideways too.
    // With a group, the neighbours too, each by its weight; they move the
    // same way on screen as the selected point.
    const h = SHAPE_HANDLES[grab.index];
    const one = grab.one && h.side !== 0;
    const dx = (e.clientX - grab.x) / grab.unit, dy = -(e.clientY - grab.y) / grab.unit;
    const movedKeys = [];
    // The selected point first: how far it really goes (it stops at its
    // reach) is what its neighbours follow, by their weight.
    let move = null;
    for (const [key, w] of [...grab.group].sort((a, b) => b[1] - a[1])) {
      const x = SHAPE_HANDLES.find((m) => (one && m.side ? m.name : m.point) === key);
      const was = grab.from[key] ?? [0, 0, 0];
      const puffy = PUFFY.test(x.point);
      const r = puffy ? CHEEK_REACH : REACH;
      const lim = (v) => Math.max(-r, Math.min(r, v));
      // Screen right is +u or -u on the map, as the camera sees the face. A
      // pair's x is away from the midline; a midline point moves sideways
      // only when it is the one held for one side.
      if (!move) {
        const sideways = h.side ? dx * h.side * grab.uDir : grab.one ? dx * grab.uDir : 0;
        move = [lim(was[0] + sideways) - was[0], lim(was[1] + dy) - was[1]];
      }
      const sideways = x.side ? (h.side ? move[0] : 0) : x.point === h.point ? move[0] : 0;
      const nx = lim(was[0] + w * sideways);
      shape.shift[key] = [nx, lim(was[1] + w * move[1]), puffy ? lim(was[2] + (nx - was[0]) * PUFF) : was[2]];
      movedKeys.push(key);
    }
    shaped = true;
    if (!pending) { // at most once a frame: every dot is bound again
      pending = true;
      const moved = SHAPE_HANDLES.filter((x) => movedKeys.includes(one && x.side ? x.name : x.point)).map((x) => x.uv);
      requestAnimationFrame(() => { pending = false; act.shape?.(shape, moved); });
    }
  });
  const lift = (e) => {
    e.stopPropagation();
    clearTimeout(pressTimer);
    if (press && !press.moved && !press.long) {
      // A short tap: select the point (both sides), or off the points let go.
      sel = press.i !== null ? { index: press.i, one: false } : null;
      if (sel) kit.tone(880, 0.05, 'sine', 0.06);
      say(sel ? 'Selected · drag anywhere to move it · hold a point for one side' : HINTS[mode]);
    }
    press = null;
    if (!grab) return;
    // A tap without a drag (Mood) pokes the face instead.
    if (mode === 'mood' && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 6) {
      const box = face.getBoundingClientRect();
      act.kick?.((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height, 0.35);
    }
    grab = null;
    act.tint?.(null);
    if (mode === 'mood') say(HINTS[mode]);
  };
  pad.addEventListener('pointerup', lift);
  pad.addEventListener('pointercancel', lift);

  function reset() {
    remember(mode === 'mood' ? pose : shape.shift);
    if (mode === 'mood') {
      pose = {};
      act.pose?.(null);
      act.mood?.('neutral', 1, 1e9);
      return;
    }
    shape = { shift: startShift(), bands: start.bands ?? [] };
    shaped = false;
    sel = null;
    act.shape?.(null);
  }

  function keep() {
    const chime = () => { kit.tone(660, 0.08, 'triangle'); setTimeout(() => kit.tone(990, 0.12, 'triangle'), 90); };
    if (shaping()) {
      if (!shaped || !act.keepFace?.(shape)) { say('Move a point first, then ⭐ keeps the shape'); return; }
      shaped = false;
      chime();
      say('Kept! Your face is ⭐ Mine in the You ring');
      return;
    }
    const own = Object.keys(pose).some((k) => !/^(head|gaze)/.test(k) && pose[k] !== PARAMS[k].default);
    if (!own || !act.keepMood?.(pose)) { say('Mould the face first, then ⭐ keeps it'); return; }
    chime();
    say('Kept! Pick it as ⭐ Mine in the Mood ring');
  }

  function silly() {
    const r = (a, b) => a + rng() * (b - a);
    remember(mode === 'mood' ? pose : shape.shift);
    if (shaping()) {
      shape = { shift: startShift(), bands: start.bands ?? [] };
      for (const h of SHAPE_HANDLES) {
        if (anchor[h.name] && h.side && rng() < 0.15) shape.shift[h.name] = [r(-0.02, 0.02), r(-0.02, 0.02), 0]; // a little crooked
        if (!anchor[h.name] || h.side < 0 || rng() < 0.4) continue; // the named points; the right side carries the pair
        const was = shape.shift[h.point] ?? [0, 0, 0];
        shape.shift[h.point] = [h.side ? r(-0.04, 0.04) + was[0] : 0, r(-0.04, 0.04) + was[1], was[2]];
      }
      shaped = true;
      act.shape?.(shape);
      kit.tone(200 + rng() * 300, 0.12, 'triangle');
      return;
    }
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
  steps.mood.length = 0; steps.shape.length = 0; // the start is no step
  setGroup(0);
  setMode('mood');
  draw();

  return {
    still: true, // overlay.html: no idle look-around while moulding
    stop() {
      cancelAnimationFrame(raf);
      removeEventListener('resize', layout);
      act.pose?.(null);
      if (shaped) act.shape?.(null); // a shape not kept goes back
      kit.stop();
    },
    // Where a handle of the mode now is on screen ({ x, y, index }), by its
    // name (Shape: e.g. jawCornerR) or part (Mood: e.g. brows); for tests.
    handleAt(name) {
      const index = handles().findIndex((h) => h.name === name || h.part === name);
      return index >= 0 && spots[index] ? { ...spots[index], index } : null;
    },
    get state() { return { mode, pose: { ...pose }, shape, lastPicture, group, steps: { mood: steps.mood.length, shape: steps.shape.length }, selected: sel }; },
  };
}
