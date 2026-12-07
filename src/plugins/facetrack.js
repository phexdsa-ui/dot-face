// Face tracking plugin: drives the face from a webcam with MediaPipe Face
// Landmarker. Blendshapes become expression parameters, the facial
// transformation matrix becomes head pose. Owns the "facetrack" layer, which
// overrides the expression layer while a face is seen and fades out when the
// face is lost, so the face falls back to whatever expression is set.
//
// Commands (events it listens for):
//   facetrack:start                  open the camera and load the model
//   facetrack:stop                   release the camera
//   facetrack:calibrate              take the current face as rest
//   facetrack:mirror  { on }         mirror image (default on)
//   facetrack:mouth   { on }         off: leave the mouth (MOUTH_KEYS) to other layers,
//                                    e.g. lip sync; head, eyes, brows and smile stay
// Announcements (events it emits):
//   facetrack:status  { state, error, video }   state: loading, running, stopped, error;
//                     video is the camera source, e.g. for a preview
//   facetrack:face    { found }          fired when the face appears or is lost
//   facetrack:frame   { landmarks, pose, mirror, video, scores }   each detection with a face;
//                     landmarks are MediaPipe's, x and y from 0 to 1 across the picture;
//                     scores are the raw blendshape scores by MediaPipe name (jawOpen ...)
//
// Options (all optional; defaults come from config.facetrack):
//   autoStart            start at once instead of waiting for facetrack:start
//   mirror, fps, lostAfter, fade, smoothing, map
//   createLandmarker()   async () => object with detectForVideo(video, ms)
//   openVideo()          async () => a video-like source (readyState, currentTime)
//   closeVideo(video)    releases what openVideo() opened
// The last three exist so tests can run without a camera or network.
//
// MediaPipe is loaded from a CDN on first start; nothing is fetched before.

export const MEDIAPIPE = {
  version: '1.3.0',
  get bundle() { return `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${this.version}/vision_bundle.mjs`; },
  get wasm() { return `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${this.version}/wasm`; },
  model: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
};

// ---------- blendshapes -> parameters ----------

const avg = (b, name) => ((b[`${name}Left`] ?? 0) + (b[`${name}Right`] ?? 0)) / 2;

// signal(b): combines MediaPipe blendshape scores (ARKit names) into one value.
// lo: dead zone above rest; hi: signal that gives a full parameter.
// Signed signals (smile, gaze) are remapped symmetrically about rest.
//
// Face Landmarker quirks this accounts for (checked on a smiling portrait):
// a broad smile also reads as mouthUpperUp (~0.75) and browDown (~0.8), and
// cheekSquint stays near 0. So the smile is taken out of those, and the cheek
// raise is derived from the smile. Calibrating removes most per-person offset.
export const MAP = {
  jawOpen:       { group: 'mouth', lo: 0.04, hi: 0.6,  signal: (b) => b.jawOpen ?? 0 },
  smile:         { group: 'mouth', lo: 0.05, hi: 0.7,  signed: true,
                   signal: (b) => avg(b, 'mouthSmile') - 1.5 * avg(b, 'mouthFrown') },
  mouthWide:     { group: 'mouth', lo: 0.05, hi: 0.5,  signal: (b) => avg(b, 'mouthStretch') },
  mouthRound:    { group: 'mouth', lo: 0.1,  hi: 0.7,  signal: (b) => Math.max(b.mouthPucker ?? 0, b.mouthFunnel ?? 0) },
  lipPress:      { group: 'mouth', lo: 0.1,  hi: 0.6,
                   signal: (b) => Math.max(avg(b, 'mouthPress'), ((b.mouthRollLower ?? 0) + (b.mouthRollUpper ?? 0)) / 2) },
  upperLipRaise: { group: 'mouth', lo: 0.1,  hi: 0.6,  signal: (b) => avg(b, 'mouthUpperUp') - 0.7 * avg(b, 'mouthSmile') },
  noseWrinkle:   { group: 'mouth', lo: 0.05, hi: 0.5,  signal: (b) => avg(b, 'noseSneer') },
  cheekRaise:    { group: 'mouth', lo: 0.05, hi: 0.7,
                   signal: (b) => Math.max(avg(b, 'cheekSquint'), 0.8 * avg(b, 'mouthSmile')) },
  browRaise:     { group: 'brows', lo: 0.05, hi: 0.6,  signal: (b) => avg(b, 'browOuterUp') },
  browInnerUp:   { group: 'brows', lo: 0.05, hi: 0.7,  signal: (b) => b.browInnerUp ?? 0 },
  browFurrow:    { group: 'brows', lo: 0.25, hi: 0.85, signal: (b) => avg(b, 'browDown') - 0.4 * avg(b, 'mouthSmile') },
  eyeClose:      { group: 'eyes',  lo: 0.3,  hi: 0.75, signal: (b) => avg(b, 'eyeBlink') },
  eyeWide:       { group: 'eyes',  lo: 0.05, hi: 0.4,  signal: (b) => avg(b, 'eyeWide') },
  eyeSquint:     { group: 'eyes',  lo: 0.1,  hi: 0.8,  signal: (b) => avg(b, 'eyeSquint') },
  // Towards the subject's left (+X in the unmirrored camera image).
  gazeX:         { group: 'eyes',  lo: 0.05, hi: 0.5,  signed: true, mirrored: true,
                   signal: (b) => ((b.eyeLookOutLeft ?? 0) + (b.eyeLookInRight ?? 0)
                                 - (b.eyeLookInLeft ?? 0) - (b.eyeLookOutRight ?? 0)) / 2 },
  gazeY:         { group: 'eyes',  lo: 0.05, hi: 0.4,  signed: true,
                   signal: (b) => avg(b, 'eyeLookUp') - avg(b, 'eyeLookDown') },
};

// [{ categoryName, score }, ...] -> { name: score }
export function scores(categories = []) {
  const out = {};
  for (const c of categories) out[c.categoryName] = c.score;
  return out;
}

// Raw signal minus rest, through the dead zone, scaled so hi gives 1.
export function remap(value, rest, { lo = 0, hi = 1, signed = false }) {
  const d = value - rest;
  const m = Math.max(0, Math.abs(d) - lo) / Math.max(1e-6, hi - lo);
  const v = Math.min(1, m);
  return signed ? Math.sign(d) * v : d > 0 ? v : 0;
}

// ---------- matrix -> head pose ----------

// MediaPipe's facial transformation matrix: 4 x 4, column-major, canonical
// face to camera space. Camera space: +X image right, +Y up, the face looks
// along +Z towards the camera, like the rig (params.js) seen unmirrored.
// Returns { yaw, pitch, roll } in the rig's conventions (params.js).
export function poseFromMatrix(data) {
  const m = (row, col) => data[col * 4 + row];
  // Decomposed as R = Ry(yaw) Rx(pitch) Rz(roll). Columns are normalised
  // first, since the matrix may carry a scale.
  const sx = Math.hypot(m(0, 0), m(1, 0), m(2, 0)) || 1;
  const sy = Math.hypot(m(0, 1), m(1, 1), m(2, 1)) || 1;
  const sz = Math.hypot(m(0, 2), m(1, 2), m(2, 2)) || 1;
  const r12 = m(1, 2) / sz;
  return {
    yaw: Math.atan2(m(0, 2) / sz, m(2, 2) / sz),        // facing +X is positive
    pitch: Math.asin(Math.max(-1, Math.min(1, -r12))),  // facing down is positive
    roll: Math.atan2(m(1, 0) / sx, m(1, 1) / sy),       // top towards -X is positive
  };
}

// Parameters that facetrack:mouth { on: false } hands over to other layers.
export const MOUTH_KEYS = ['jawOpen', 'mouthWide', 'mouthRound', 'lipPress'];

// ---------- defaults ----------

export const FACETRACK_DEFAULTS = {
  mirror: true,     // move like a mirror image of the person
  fps: 30,          // detections per second at most
  lostAfter: 0.25,  // seconds without a face before it counts as lost
  fade: 0.4,        // seconds for the layer to fade in or out
  // Seconds for a parameter to cover about two thirds of a change.
  smoothing: { eyes: 0.03, mouth: 0.05, brows: 0.08, head: 0.1 },
  headGain: { yaw: 1, pitch: 1, roll: 1 },
};

// ---------- default sources ----------

async function defaultLandmarker() {
  const { FilesetResolver, FaceLandmarker } = await import(MEDIAPIPE.bundle);
  const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE.wasm);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MEDIAPIPE.model, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
  try {
    return await FaceLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (err) {
    console.warn('[dotface] facetrack: GPU delegate failed, using CPU', err);
    return FaceLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

async function defaultOpenVideo() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('this browser has no camera access');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  const video = document.createElement('video');
  video.playsInline = true;
  video.muted = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('muted', '');
  video.srcObject = stream;
  // Phones can leave play() hanging, for example while another video plays
  // on the page. Don't wait on it forever: a picture arriving is enough.
  const playing = video.play().catch(() => {});
  await Promise.race([playing, wait(3000)]);
  if (video.readyState < 2) {
    await Promise.race([new Promise((resolve) => video.addEventListener('loadeddata', resolve, { once: true })), wait(5000)]);
  }
  if (video.readyState < 2) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('the camera gave no picture');
  }
  return video;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Rejects if the promise takes longer than ms, so a stuck start can be retried.
function within(promise, ms, what) {
  return Promise.race([promise, wait(ms).then(() => { throw new Error(`${what} did not answer in ${ms / 1000} s`); })]);
}

function defaultCloseVideo(video) {
  video?.srcObject?.getTracks?.().forEach((track) => track.stop());
  if (video) video.srcObject = null;
}

// ---------- plugin ----------

const ease = (t) => t * t * (3 - 2 * t);

export default {
  name: 'facetrack',
  layer: { priority: 15, mode: 'override', weight: 0 },

  init(ctx) {
    this.ctx = ctx;
    const o = ctx.options;
    const c = ctx.config.facetrack ?? {};
    const pick = (key) => o[key] ?? c[key] ?? FACETRACK_DEFAULTS[key];
    this.mirror = pick('mirror');
    this.fps = pick('fps');
    this.lostAfter = pick('lostAfter');
    this.fadeTime = pick('fade');
    this.smoothing = { ...FACETRACK_DEFAULTS.smoothing, ...c.smoothing, ...o.smoothing };
    this.headGain = { ...FACETRACK_DEFAULTS.headGain, ...c.headGain, ...o.headGain };
    this.map = { ...MAP };
    for (const [key, more] of Object.entries({ ...c.map, ...o.map })) {
      this.map[key] = { ...this.map[key], ...more };
    }
    this.createLandmarker = o.createLandmarker ?? defaultLandmarker;
    this.openVideo = o.openVideo ?? defaultOpenVideo;
    this.closeVideo = o.closeVideo ?? defaultCloseVideo;

    this.keys = [...Object.keys(this.map), 'headYaw', 'headPitch', 'headRoll'];
    this.target = {};
    this.now = {};
    for (const key of this.keys) this.target[key] = this.now[key] = 0;

    this.rest = { blend: null, pose: { yaw: 0, pitch: 0, roll: 0 } }; // set by calibrate()
    this.raw = null;       // last { blend, pose } as detected, before rest
    this.state = 'stopped';
    this.video = null;
    this.landmarker = null;
    this.session = 0;      // bumped by stop(), so a late start() gives up
    this.found = false;
    this.sinceFace = Infinity;
    this.sinceDetect = Infinity;
    this.lastVideoTime = -1;
    this.lastStamp = 0;
    this.fade = 0;         // 0..1, eased into the layer weight

    ctx.events.on('facetrack:start', () => this.start());
    ctx.events.on('facetrack:stop', () => this.stop());
    ctx.events.on('facetrack:calibrate', () => this.calibrate());
    ctx.events.on('facetrack:mirror', (e = {}) => { this.mirror = e.on ?? !this.mirror; });
    ctx.events.on('facetrack:mouth', (e = {}) => { this.mouth = e.on ?? !this.mouth; });
    this.mouth = true;

    if (o.autoStart ?? c.autoStart) this.start();
  },

  status(state, error) {
    this.state = state;
    this.ctx.events.emit('facetrack:status', { state, error, video: this.video });
  },

  async start() {
    if (this.state === 'loading' || this.state === 'running') return;
    const session = ++this.session;
    this.status('loading');
    const opening = this.video ? null : this.openVideo();
    try {
      const [landmarker, video] = await Promise.all([
        this.landmarker ?? within(this.createLandmarker(), 60000, 'the face model'),
        this.video ?? within(opening, 20000, 'the camera'),
      ]);
      this.landmarker = landmarker;
      this.video = video;
      if (session !== this.session) return; // stopped while loading
      this.lastVideoTime = -1;
      this.status('running');
    } catch (err) {
      // A camera that opens after giving up is closed again.
      opening?.then((v) => { if (v !== this.video) this.closeVideo(v); }, () => {});
      if (session !== this.session) return;
      console.error('[dotface] facetrack could not start', err);
      this.release();
      this.status('error', err);
    }
  },

  stop() {
    this.session++;
    this.release();
    this.lost();
    if (this.state !== 'stopped') this.status('stopped');
  },

  release() {
    if (this.video) this.closeVideo(this.video);
    this.video = null;
  },

  // The face as it is now becomes rest: zero on every parameter.
  calibrate() {
    if (!this.raw) return false;
    this.rest = { blend: { ...this.raw.blend }, pose: { ...this.raw.pose } };
    this.apply();
    return true;
  },

  lost() {
    this.sinceFace = Infinity;
    if (this.found) {
      this.found = false;
      this.ctx.events.emit('facetrack:face', { found: false });
    }
  },

  detect() {
    const video = this.video;
    if (!video || video.readyState < 2 || video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;
    // Timestamps must rise strictly.
    const stamp = Math.max(performance.now(), this.lastStamp + 1);
    this.lastStamp = stamp;
    const result = this.landmarker.detectForVideo(video, stamp);

    const categories = result?.faceBlendshapes?.[0]?.categories;
    const matrix = result?.facialTransformationMatrixes?.[0]?.data;
    if (!categories && !matrix) return;

    this.raw = {
      blend: categories ? scores(categories) : this.raw?.blend ?? {},
      pose: matrix ? poseFromMatrix(matrix) : this.raw?.pose ?? { yaw: 0, pitch: 0, roll: 0 },
    };
    this.apply();
    // Where the face is in the picture, for overlays (camview.js).
    this.ctx.events.emit('facetrack:frame', {
      landmarks: result.faceLandmarks?.[0] ?? null, pose: this.raw.pose, mirror: this.mirror, video, scores: this.raw.blend,
    });
    this.sinceFace = 0;
    if (!this.found) {
      this.found = true;
      this.ctx.events.emit('facetrack:face', { found: true });
    }
  },

  // raw + rest -> target parameters.
  apply() {
    const { blend, pose } = this.raw;
    const flip = this.mirror ? -1 : 1;
    for (const [key, m] of Object.entries(this.map)) {
      const value = m.signal(blend);
      const rest = this.rest.blend ? m.signal(this.rest.blend) : 0;
      const v = remap(value, rest, m);
      this.target[key] = m.mirrored ? v * flip : v;
    }
    const r = this.rest.pose;
    const g = this.headGain;
    this.target.headYaw = (pose.yaw - r.yaw) * g.yaw * flip;
    this.target.headPitch = (pose.pitch - r.pitch) * g.pitch;
    this.target.headRoll = (pose.roll - r.roll) * g.roll * flip;
  },

  update(dt) {
    // A paused camera picture (a phone may pause it) is started again.
    if (this.state === 'running' && this.video?.paused && this.video.play) this.video.play().catch(() => {});
    if (this.state === 'running') {
      this.sinceDetect += dt;
      if (this.sinceDetect >= 1 / this.fps) {
        this.sinceDetect = 0;
        this.detect();
      }
      this.sinceFace += dt;
      if (this.found && this.sinceFace > this.lostAfter) this.lost();
    }

    // Fade the layer in while a face is seen, out otherwise.
    const goal = this.found ? 1 : 0;
    const step = this.fadeTime > 0 ? dt / this.fadeTime : 1;
    this.fade = goal > this.fade ? Math.min(goal, this.fade + step) : Math.max(goal, this.fade - step);
    this.ctx.layer.weight = ease(this.fade);

    // Smooth towards the target, faster for eyes and mouth.
    for (const key of this.keys) {
      const group = key.startsWith('head') ? 'head' : this.map[key].group;
      const tau = this.smoothing[group] ?? 0;
      const k = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
      this.now[key] += (this.target[key] - this.now[key]) * k;
    }
  },

  params(out) {
    for (const key of this.keys) out[key] = this.now[key];
    // Not writing a parameter lets the layers below (and adding ones above) decide it.
    if (!this.mouth) for (const key of MOUTH_KEYS) delete out[key];
  },

  dispose() {
    this.stop();
    this.landmarker?.close?.();
    this.landmarker = null;
  },
};
