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
// In mask and face the picture is dimmed to config.camview.dim, as the dots
// only add light. In mask, face and follow, while the camera runs, the camera
// is locked to the front view (camera.lock), as turning or zooming would break
// the fit. While the camera does not run, every mode looks and behaves as
// off (no picture, no preview, no fit, no lock); the chosen mode applies as
// soon as it runs. When the camera stops the fit is dropped: the canvas goes
// back to its place and the camera is free again.
//
// Needs facetrack.js, a rig and a camera in the context, and the renderer's
// canvas, made with contextAttributes { alpha: true } so the picture can show
// through it in mask mode.
//
//   core.use(camview, { canvas: renderer.canvas, mode: 'small' })
//   core.use(camview, { canvas, mode: 'mask', small: { top: '68px' } })  // small: CSS over the preview's default place
//
// Commands:       camview:mode { mode }    'off', 'small', 'mask', 'face' or 'follow'
//                 camview:background { ... }  same as backdrop:set (older name)
// Announcements:  camview:changed { mode } after every change
//
// The fit in mask mode is a 2D one: the dot face is moved and scaled so its
// eyes sit on the real eyes. Head turns come from the rig itself.
// On person:changed it binds its eye points again, as the person's shape
// moves them.

import { SKIN, LAYOUT } from '../face/regions.js';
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

export const MODES = ['off', 'small', 'mask', 'face', 'follow'];

// MediaPipe Face Mesh landmarks at the corners of each eye.
const EYE_CORNERS = [[33, 133], [362, 263]];

// The face outline (MediaPipe FACE_OVAL), in order around the face.
export const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

const STAGE_STYLE = {
  position: 'fixed', left: '0', top: '0', width: '100%', height: '100%',
  display: 'block', pointerEvents: 'none',
};

// All three fitted modes line the dot face up with the real one.
const fitted = (mode) => mode === 'mask' || mode === 'face' || mode === 'follow';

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
  },

  set(mode) {
    if (!MODES.includes(mode) || mode === this.mode) return;
    this.mode = mode;
    this.fit = null;
    this.apply();
    this.ctx.events.emit('camview:changed', { mode });
  },

  // The mode as shown: the chosen one while the camera runs, else off.
  shownMode() {
    return this.running ? this.mode : 'off';
  },

  // Styles the picture and the canvas for the current mode.
  apply() {
    const mode = this.shownMode();
    const mask = fitted(mode);
    const face = mode === 'face';
    const follow = mode === 'follow';
    if (face && !this.stage && typeof document !== 'undefined') {
      this.stage = document.createElement('canvas');
      Object.assign(this.stage.style, STAGE_STYLE);
    }
    if (this.stage) {
      this.stage.style.display = face ? 'block' : 'none';
      if (face) insertLayer(this.stage);
    }
    const config = this.ctx.config;
    const backdrop = !!config.render?.backdrop;
    const picture = mask && !follow; // a picture fills the page behind the canvas
    if (config.render) {
      config.render.cameraLayer = picture;
      config.render.backgroundAlpha = picture || backdrop ? 0 : 1;
    }
    this.ctx.camera?.lock?.(mask);
    const canvas = this.canvas;
    canvas.style.position = mask || backdrop ? 'relative' : '';
    if (!mask) canvas.style.transform = '';
    canvas.style.transformOrigin = '0 0';

    const video = this.video;
    if (!video?.style) return;
    if (mode === 'off' || face || follow) {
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
    if (!fitted(mode) || !landmarks || !video?.videoWidth) return;
    this.landmarks = landmarks;
    // The box the picture really fills. On phones 100vh and innerHeight can
    // differ from it (address bar), so measure instead of assuming.
    // (In face mode the picture is hidden and the stage covers the window; in
    // follow there is no picture and the window is taken as its box.)
    const shown = mode === 'mask' ? video : mode === 'face' ? this.stage : null;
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
