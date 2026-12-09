// Camera view plugin: shows the webcam picture that facetrack.js reads, in
// one of these ways:
//   off    no picture
//   small  a small mirror-like preview in a corner
//   mask   the picture fills the screen and the dot face is drawn on top of
//          the real face, following where it is and how big it is
//   face   like mask, but only the real face shows, cut out along its
//          outline; the rest is dark, or the backdrop (backdrop.js) if set
//   follow no picture at all, but the dot face is still moved and scaled onto
//          the real face (the page behind it is as in off)
//   dark   no camera picture: the backdrop (backdrop.js, a picture or video)
//          fills the page and the dot face sits on a dark surface the shape
//          of the face, so the dots stay readable over a busy background.
//          While the camera runs it follows the real face as in follow; with
//          the camera off the surface still shows, under the dot face where
//          it is (the only mode that does not wait for the camera)
// In mask and face the picture is dimmed to config.camview.dim, as the dots
// only add light. In mask, face and follow, while the camera runs, the camera
// is locked to the front view (camera.lock), as turning or zooming would break
// the fit. While the camera does not run, every mode looks and behaves as
// off (no picture, no preview, no fit, no lock); the chosen mode applies as
// soon as it runs (dark excepted, see above). When the camera stops the fit is dropped: the canvas goes
// back to its place and the camera is free again.
//
// Needs facetrack.js, a rig and a camera in the context, and the renderer's
// canvas, made with contextAttributes { alpha: true } so the picture can show
// through it in mask mode.
//
//   core.use(camview, { canvas: renderer.canvas, mode: 'small' })
//   core.use(camview, { canvas, mode: 'mask', small: { top: '68px' } })  // small: CSS over the preview's default place
//   core.use(camview, { canvas, mode: 'dark', fit: false })  // never moves the dot face onto the real one
//                                                            // (the overlay app: the face stays in its window)
//
// Colour of the dark surface: config.camview.surface (any CSS colour).
//
// Commands:       camview:mode { mode }    'off', 'small', 'mask', 'face', 'follow' or 'dark'
//                 camview:background { ... }  same as backdrop:set (older name)
// Announcements:  camview:changed { mode } after every change
//
// The fit in mask mode is a 2D one: the dot face is moved and scaled so its
// eyes sit on the real eyes. Head turns come from the rig itself.
// On person:changed it binds its eye points again, as the person's shape
// moves them.

import { SKIN, LAYOUT } from '../face/regions.js';
import { SHAPE_POINTS } from '../face/faces.js';
import { BACKDROP_ATTR } from './backdrop.js';

// Camera layers go just above the backdrop, if there is one, and below the dots.
function insertLayer(el) {
  const backdrop = document.querySelector(`[${BACKDROP_ATTR}]`);
  if (backdrop) {
    if (backdrop.nextSibling !== el) backdrop.after(el);
  } else if (document.body.firstChild !== el) {
    document.body.prepend(el);
  }
}

export const MODES = ['off', 'small', 'mask', 'face', 'follow', 'dark'];

// MediaPipe Face Mesh landmarks at the corners of each eye.
const EYE_CORNERS = [[33, 133], [362, 263]];

// The face outline (MediaPipe FACE_OVAL), in order around the face.
export const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

const STAGE_STYLE = {
  position: 'fixed', left: '0', top: '0', width: '100%', height: '100%',
  display: 'block', pointerEvents: 'none',
};

// The fitted modes line the dot face up with the real one.
const fitted = (mode) => mode === 'mask' || mode === 'face' || mode === 'follow' || mode === 'dark';

// The dot face's outline on the face map (viewer's right half, chin to crown),
// a little outside where the dots fade, for the dark surface. The left half
// is its mirror.
const SURFACE_RING = [
  [0, -1.04], [0.16, -1.02], [0.45, -0.92], [0.78, -0.72], [0.98, -0.45],
  [1.06, -0.15], [1.08, 0.2], [1.0, 0.5], [0.8, 0.8], [0.45, 0.98], [0, 1.02],
];

const SMALL_STYLE = {
  position: 'fixed', right: '8px', top: '8px', left: 'auto', bottom: 'auto',
  width: '140px', height: 'auto', objectFit: 'contain', border: '1px solid #6af',
  zIndex: '', display: 'block', pointerEvents: 'none',
};
const MASK_STYLE = {
  position: 'fixed', left: '0', top: '0', right: 'auto', bottom: 'auto',
  width: '100%', height: '100%', objectFit: 'cover', border: '0',
  zIndex: '', display: 'block', pointerEvents: 'none',
};

export default {
  name: 'camview',

  init(ctx) {
    this.ctx = ctx;
    this.canvas = ctx.options.canvas;
    if (!this.canvas) throw new Error('[dotface] camview needs { canvas }');
    this.mode = MODES.includes(ctx.options.mode) ? ctx.options.mode : 'small';
    this.smoothing = ctx.options.smoothing ?? 0.06; // seconds
    this.fitOn = ctx.options.fit ?? true;
    this.smallStyle = { ...SMALL_STYLE, ...ctx.options.small }; // a page can move the preview, e.g. below its menu
    this.video = null;
    this.running = false; // facetrack's camera; the fit and the lock need it
    this.mirror = true;
    this.target = null; // { x, y, size } of the real eyes, in CSS pixels
    this.fit = null;    // { tx, ty, s }, smoothed canvas transform
    this.landmarks = null; // latest, for the face cut-out
    this.feather = ctx.options.feather ?? 0.06; // soft edge, as a share of the face width
    this.stage = null;     // 2D canvas behind the dots in face mode
    this.cut = null;       // scratch canvas for the cut-out
    const ring = [...SURFACE_RING, ...SURFACE_RING.slice(1, -1).reverse().map(([u, v]) => [-u, v])];
    this.ringCount = ring.length;
    this.ringRecords = new Float32Array(ctx.rig.recordSize * ring.length);
    this.ring = ring;
    this.ringPoints = new Float32Array(3 * ring.length);
    // The face's shape points (faces.js), for a face moulded or kept wider
    // than the ring: those that moved push the surface out (see bindShape).
    this.shapeUV = SHAPE_POINTS.map((p) => [p.u, p.v]);
    this.shapeOffset = undefined; // the rig's shape the ring was bound with
    this.moved = { n: 0 };

    // The rig's two eye centres, bound like dots, so the rig can pose them
    // (head turn and nod included) the same way it poses the drawn face.
    this.eyeRecords = new Float32Array(ctx.rig.recordSize * 2);
    this.bindEyes();
    this.eyes = new Float32Array(6); // posed eye centres, world units

    ctx.events.on('person:changed', () => this.bindEyes()); // the rig has the new shape by now
    ctx.events.on('camview:mode', (e = {}) => this.set(e.mode));
    ctx.events.on('camview:background', (e = {}) => ctx.events.emit('backdrop:set', e));
    ctx.events.on('backdrop:changed', () => this.apply());
    ctx.events.on('facetrack:status', ({ state, video }) => {
      const changed = (video && video !== this.video) || this.running !== (state === 'running');
      if (video) this.video = video;
      this.running = state === 'running';
      if (!this.running) { this.target = null; this.fit = null; this.landmarks = null; }
      if (changed) this.apply();
    });
    ctx.events.on('facetrack:mirror', (e = {}) => {
      this.mirror = e.on ?? !this.mirror;
      this.apply();
    });
    ctx.events.on('facetrack:frame', (e) => this.place(e));
    ctx.events.on('facetrack:face', ({ found }) => {
      if (!found) { this.target = null; this.landmarks = null; }
    });
    this.apply();
  },

  bindEyes() {
    const rig = this.ctx.rig;
    [1, -1].forEach((side, i) => {
      rig.bind(this.eyeRecords, i * rig.recordSize, SKIN, side * LAYOUT.eye.center[0], LAYOUT.eye.center[1]);
    });
    this.ring.forEach(([u, v], i) => rig.bind(this.ringRecords, i * rig.recordSize, SKIN, u, v));
  },

  // The rig's shape changed (a person, a built-in face, Dot sculpt's Shape
  // mode moulding it live): the ring is bound again, so it moves with the
  // dots, and the shape points that the shape moved off the built-in face
  // are kept, each with where it would be on the built-in face.
  bindShape() {
    const rig = this.ctx.rig, R = rig.recordSize;
    this.shapeOffset = rig.offset;
    this.bindEyes();
    const n = this.shapeUV.length;
    const shaped = new Float32Array(R * n), plain = new Float32Array(R * n);
    this.shapeUV.forEach(([u, v], i) => rig.bind(shaped, i * R, SKIN, u, v));
    const offset = rig.offset;
    if (offset) {
      rig.setOffset(null);
      this.shapeUV.forEach(([u, v], i) => rig.bind(plain, i * R, SKIN, u, v));
      rig.setOffset(offset);
    }
    const moved = [];
    if (offset) {
      for (let i = 0; i < n; i++) {
        for (let k = i * R; k < (i + 1) * R; k++) {
          if (Math.abs(shaped[k] - plain[k]) > 1e-4) { moved.push(i); break; }
        }
      }
    }
    const m = moved.length;
    const keep = (from) => {
      const out = new Float32Array(R * Math.max(1, m));
      moved.forEach((i, j) => out.set(from.subarray(i * R, (i + 1) * R), j * R));
      return out;
    };
    this.moved = { n: m, shaped: keep(shaped), plain: keep(plain), at: new Float32Array(3 * Math.max(1, m)), was: new Float32Array(3 * Math.max(1, m)) };
  },

  set(mode) {
    if (!MODES.includes(mode) || mode === this.mode) return;
    this.mode = mode;
    this.fit = null;
    this.apply();
    this.ctx.events.emit('camview:changed', { mode });
  },

  // The mode as shown: the chosen one while the camera runs, else off
  // (dark needs no camera and stays).
  shownMode() {
    return this.running || this.mode === 'dark' ? this.mode : 'off';
  },

  // Styles the picture and the canvas for the current mode.
  apply() {
    const mode = this.shownMode();
    const mask = fitted(mode) && this.running; // dark without the camera has no fit
    const face = mode === 'face';
    const dark = mode === 'dark';
    const follow = mode === 'follow' || dark;
    const staged = face || dark; // both draw on the 2D stage behind the dots
    if (staged && !this.stage && typeof document !== 'undefined') {
      this.stage = document.createElement('canvas');
      Object.assign(this.stage.style, STAGE_STYLE);
      this.stage.dataset.camview = 'stage';
    }
    if (this.stage) {
      this.stage.style.display = staged ? 'block' : 'none';
      if (staged) insertLayer(this.stage);
    }
    const config = this.ctx.config;
    const backdrop = !!config.render?.backdrop;
    const picture = mask && !follow; // a picture fills the page behind the canvas
    if (config.render) {
      config.render.cameraLayer = picture;
      config.render.backgroundAlpha = picture || backdrop || dark ? 0 : 1;
    }
    this.ctx.camera?.lock?.(mask);
    const canvas = this.canvas;
    canvas.style.position = mask || backdrop || dark ? 'relative' : '';
    if (!mask) canvas.style.transform = '';
    canvas.style.transformOrigin = '0 0';

    const video = this.video;
    if (!video?.style) return;
    if (mode === 'off' || face || follow || !this.running) {
      // In face mode the picture is drawn, cut out, onto the stage instead.
      video.style.display = 'none';
      return;
    }
    // In front of the body's background, behind the canvas (which comes later
    // in the page and is positioned too).
    if (video instanceof Node) insertLayer(video);
    Object.assign(video.style, mask ? MASK_STYLE : this.smallStyle);
    video.style.filter = mode === 'mask' ? `brightness(${config.camview.dim})` : '';
    video.style.transform = this.mirror ? 'scaleX(-1)' : '';
  },

  // Where the real eyes are on screen, from the latest landmarks.
  place({ landmarks, pose, mirror, video }) {
    const mode = this.shownMode();
    if (!this.fitOn || !fitted(mode) || !landmarks || !video?.videoWidth) return;
    this.landmarks = landmarks;
    // The box the picture really fills. On phones 100vh and innerHeight can
    // differ from it (address bar), so measure instead of assuming.
    // (In face mode the picture is hidden and the stage covers the window; in
    // follow there is no picture and the window is taken as its box.)
    const shown = mode === 'mask' ? video : mode === 'face' ? this.stage : null; // dark: as follow
    const box = shown?.getBoundingClientRect?.() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const { left, top, width: W, height: H } = box;
    const k = Math.max(W / video.videoWidth, H / video.videoHeight); // object-fit: cover
    const ox = (W - video.videoWidth * k) / 2;
    const oy = (H - video.videoHeight * k) / 2;
    const screen = (p) => {
      const x = ox + p.x * video.videoWidth * k;
      return [left + (mirror ? W - x : x), top + oy + p.y * video.videoHeight * k];
    };
    const eyes = EYE_CORNERS.map(([a, b]) => {
      const [ax, ay] = screen(landmarks[a]);
      const [bx, by] = screen(landmarks[b]);
      return [(ax + bx) / 2, (ay + by) / 2];
    });
    // No correction for a turned head is needed here: the dot face turns too,
    // and its eyes come closer together on screen in the same way.
    this.target = {
      x: (eyes[0][0] + eyes[1][0]) / 2,
      y: (eyes[0][1] + eyes[1][1]) / 2,
      size: Math.hypot(eyes[0][0] - eyes[1][0], eyes[0][1] - eyes[1][1]),
    };
  },

  // Moves and scales the canvas so the dot face's eyes land on the real ones.
  afterRender(dt) {
    const mode = this.shownMode();
    if (mode === 'face') this.drawStage();
    this.fitCanvas(dt, mode);
    if (mode === 'dark') this.drawSurface(); // after the fit, so it lands where the dots are this frame
  },

  fitCanvas(dt, mode) {
    if (!fitted(mode) || !this.target) return;
    const camera = this.ctx.camera;
    const canvas = this.canvas;
    const css = canvas.clientWidth / canvas.width; // device pixels -> CSS pixels
    // Where the dot face's eyes are this frame, with the head pose applied.
    // (Before, the resting eyes were used, which only matched a level head.)
    const e = this.eyes;
    this.ctx.rig.placeAll(e, this.eyeRecords, 2);
    const p = [0, 0, 0, 0];
    const q = [0, 0, 0, 0];
    if (!camera.project(p, e[0], e[1], e[2]) || !camera.project(q, e[3], e[4], e[5])) return;
    // The canvas's own place on the page, without the transform set below.
    const ox = canvas.offsetLeft || 0;
    const oy = canvas.offsetTop || 0;
    const mx = ((p[0] + q[0]) / 2) * css;
    const my = ((p[1] + q[1]) / 2) * css;
    const size = Math.hypot(p[0] - q[0], p[1] - q[1]) * css;
    if (size <= 0) return;

    const s = this.target.size / size;
    const goal = { tx: this.target.x - ox - s * mx, ty: this.target.y - oy - s * my, s };
    const k = this.smoothing > 0 && this.fit ? 1 - Math.exp(-dt / this.smoothing) : 1;
    this.fit ??= { ...goal };
    for (const key of ['tx', 'ty', 's']) this.fit[key] += (goal[key] - this.fit[key]) * k;
    const f = this.fit;
    canvas.style.transform = `translate(${f.tx.toFixed(1)}px, ${f.ty.toFixed(1)}px) scale(${f.s.toFixed(4)})`;
  },

  // Dark mode: a dark, soft-edged surface in the shape of the dot face, on the
  // stage, under the dots. Its outline is posed by the rig like the dots, so
  // it turns, nods and follows the canvas's fit with them.
  drawSurface() {
    const stage = this.stage;
    if (!stage) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const W = Math.max(1, Math.round(stage.clientWidth * dpr));
    const H = Math.max(1, Math.round(stage.clientHeight * dpr));
    if (stage.width !== W || stage.height !== H) { stage.width = W; stage.height = H; }
    const g = stage.getContext('2d');
    g.clearRect(0, 0, W, H);
    const canvas = this.canvas;
    if (!canvas.width || !canvas.height) return;
    if (this.ctx.rig.offset !== this.shapeOffset) this.bindShape();
    const n = this.ringCount;
    const e = this.ringPoints;
    this.ctx.rig.placeAll(e, this.ringRecords, n);
    // Device pixels of the dots' canvas -> stage pixels, through the canvas's
    // box on screen (which already has the fit's translate and scale in it).
    const box = canvas.getBoundingClientRect();
    const sbox = stage.getBoundingClientRect();
    const kx = (box.width / canvas.width) * (W / (sbox.width || 1));
    const ky = (box.height / canvas.height) * (H / (sbox.height || 1));
    const x0 = (box.left - sbox.left) * (W / (sbox.width || 1));
    const y0 = (box.top - sbox.top) * (H / (sbox.height || 1));
    const p = [0, 0, 0, 0];
    const pts = [];
    for (let i = 0; i < n; i++) {
      if (!this.ctx.camera.project(p, e[3 * i], e[3 * i + 1], e[3 * i + 2])) continue;
      pts.push([x0 + p[0] * kx, y0 + p[1] * ky]);
    }
    // Shape points moved off the built-in face (a cheek pulled out...): each
    // one, a little out from the face's middle, so the surface reaches past
    // the dots around it, as the ring does. The margin grows in with the move.
    const mv = this.moved;
    if (mv.n && pts.length > 2) {
      let cx = 0, cy = 0, lo = Infinity, hi = -Infinity;
      for (const [x, y] of pts) { cx += x; cy += y; lo = Math.min(lo, x); hi = Math.max(hi, x); }
      cx /= pts.length; cy /= pts.length;
      const width = hi - lo, margin = width * 0.05, ramp = width * 0.03;
      this.ctx.rig.placeAll(mv.at, mv.shaped, mv.n);
      this.ctx.rig.placeAll(mv.was, mv.plain, mv.n);
      const q = [0, 0, 0, 0];
      for (let i = 0; i < mv.n; i++) {
        if (!this.ctx.camera.project(p, mv.at[3 * i], mv.at[3 * i + 1], mv.at[3 * i + 2])) continue;
        if (!this.ctx.camera.project(q, mv.was[3 * i], mv.was[3 * i + 1], mv.was[3 * i + 2])) continue;
        const x = x0 + p[0] * kx, y = y0 + p[1] * ky;
        const moved = Math.hypot((p[0] - q[0]) * kx, (p[1] - q[1]) * ky);
        const out = Math.hypot(x - cx, y - cy) || 1;
        const k = (margin * Math.min(1, moved / ramp)) / out;
        pts.push([x + (x - cx) * k, y + (y - cy) * k]);
      }
    }
    const hull = convexHull(pts);
    if (hull.length < 3) return;
    let minX = Infinity, maxX = -Infinity;
    for (const [x] of hull) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
    this.hull = hull; // stage pixels, for tests
    const soft = Math.max(1, (maxX - minX) * this.feather);
    g.save();
    g.filter = `blur(${soft.toFixed(1)}px)`;
    g.fillStyle = this.ctx.config.camview?.surface ?? 'rgba(0, 0, 0, 0.88)';
    g.beginPath();
    hull.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
    g.restore();
  },

  // Face mode: the real face cut out along its outline with a soft edge, over
  // dark, or over nothing so the backdrop shows.
  drawStage() {
    const stage = this.stage;
    if (!stage) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const W = Math.max(1, Math.round(stage.clientWidth * dpr));
    const H = Math.max(1, Math.round(stage.clientHeight * dpr));
    if (stage.width !== W || stage.height !== H) { stage.width = W; stage.height = H; }
    const g = stage.getContext('2d');
    g.clearRect(0, 0, W, H);
    if (!this.ctx.config.render?.backdrop) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
    }

    const video = this.video;
    const marks = this.landmarks;
    if (!marks || !video?.videoWidth) return;
    const cut = this.cut ??= document.createElement('canvas');
    if (cut.width !== W || cut.height !== H) { cut.width = W; cut.height = H; }
    const c = cut.getContext('2d');
    c.save();
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, H);
    const { k, ox, oy } = cover(c, video, W, H, this.mirror);
    // The outline, in the same place as the picture of it.
    const point = (p) => {
      const x = ox + p.x * video.videoWidth * k;
      return [this.mirror ? W - x : x, oy + p.y * video.videoHeight * k];
    };
    const outline = FACE_OVAL.map((i) => point(marks[i]));
    let minX = Infinity, maxX = -Infinity;
    for (const [x] of outline) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
    const soft = Math.max(1, (maxX - minX) * this.feather);
    c.globalCompositeOperation = 'destination-in';
    c.filter = `blur(${soft.toFixed(1)}px)`;
    c.beginPath();
    outline.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fill();
    c.restore();
    g.filter = `brightness(${this.ctx.config.camview.dim})`;
    g.drawImage(cut, 0, 0);
    g.filter = 'none';
  },

  dispose() {
    this.stage?.remove();
    this.mode = 'off';
    this.ctx.camera?.lock?.(false);
    const render = this.ctx.config.render;
    if (render) {
      render.cameraLayer = false;
      render.backgroundAlpha = render.backdrop ? 0 : 1;
    }
    this.canvas.style.transform = '';
    if (!render?.backdrop) this.canvas.style.position = '';
    if (this.video) this.video.style.display = 'none';
  },
};

// The convex hull of 2D points (monotone chain), in order around.
function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// Draws a picture to fill w x h like CSS object-fit: cover, optionally
// mirrored. Returns the scale and offsets it used.
function cover(g, source, w, h, mirror) {
  const sw = source.videoWidth || source.naturalWidth || source.width;
  const sh = source.videoHeight || source.naturalHeight || source.height;
  const k = Math.max(w / sw, h / sh);
  const ox = (w - sw * k) / 2;
  const oy = (h - sh * k) / 2;
  g.save();
  if (mirror) { g.translate(w, 0); g.scale(-1, 1); }
  g.drawImage(source, ox, oy, sw * k, sh * k);
  g.restore();
  return { k, ox, oy };
}
