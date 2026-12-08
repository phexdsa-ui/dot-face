// Capture guide: helps take a good picture for the person face (person.js).
// Instead of a blind countdown it shows the camera picture with the detected
// face mesh drawn on it as dots, an oval to fit the face into, and one hint
// at a time ("come closer", "more light", "look straight at the camera" ...).
// Once everything has been right for `hold` seconds without moving, it sends
// person:capture, which takes the next usable frame.
//
//   const guide = createCaptureGuide({ core });
//   const result = await guide.open();   // 'set', 'cancelled' or 'timeout'
//   guide.close();                       // cancels an open guide
//   guide.active                         // true while open
//
// Options: parent (element to cover, default body; the guide fills the
// window), hold (seconds, default config.person.guideHold), timeout
// (seconds, default config.person.guideTimeout).
//
// Needs facetrack.js (camera) and person.js in the core. It starts the
// camera if it is not running and leaves it running; the caller stops it.
// The picture is only drawn on screen, never kept.

import { fitAnchors } from '../src/face/person/fit.js';

const OVAL = { w: 0.42, h: 0.62, x: 0.5, y: 0.48 }; // target, as shares of the picture's width and height
const STYLE = `
.dotface-guide { position: fixed; inset: 0; z-index: 50; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 8px; background: rgba(2, 5, 12, 0.9);
  font: 15px/1.3 system-ui, sans-serif; color: #cde; touch-action: none; }
.dotface-guide canvas { max-width: 96%; max-height: 78%; border-radius: 14px; }
.dotface-guide .hint { min-height: 1.3em; padding: 0 10px; text-align: center; font-weight: 600; }
.dotface-guide .hint.good { color: #7f7; }
.dotface-guide .x { position: absolute; top: 6px; right: 6px; width: 40px; height: 40px; border-radius: 50%;
  border: 1px solid #6af8; background: rgba(8, 14, 28, 0.8); color: #cde; font-size: 18px; }
`;

const avg = (s, name) => ((s?.[`${name}Left`] ?? 0) + (s?.[`${name}Right`] ?? 0)) / 2;

export function createCaptureGuide({ core, parent = document.body, hold, timeout } = {}) {
  const config = core.ctx.config;
  const events = core.events;
  let el = null, canvas = null, hintEl = null;
  let finish = null;      // resolves open()
  let frame = null;       // latest facetrack:frame
  let lastFace = 0;       // time of the last frame with a face
  let progress = 0;       // 0..1 while everything is right
  let capturing = false;  // person:capture sent, waiting for its answer
  let light = null;       // mean brightness of the face, 0..255, measured now and then
  let lightAt = 0;
  let refusal = '';       // the person plugin's last reason, shown for a moment
  let refusalUntil = 0;
  let opened = 0;
  let raf = 0;
  let camera = 'stopped'; // facetrack's state
  const trail = [];       // recent nose positions, for "hold still"
  const small = document.createElement('canvas'); // for the brightness
  small.width = 48; small.height = 36;

  const holdTime = () => hold ?? config.person?.guideHold ?? 1;
  const timeLimit = () => timeout ?? config.person?.guideTimeout ?? 45;

  events.on('facetrack:frame', (e) => {
    if (!el) return;
    frame = e;
    if (e.landmarks) {
      lastFace = performance.now();
      const n = e.landmarks[1];
      trail.push({ t: lastFace, x: n.x, y: n.y });
      while (trail.length && lastFace - trail[0].t > 500) trail.shift();
    }
  });
  events.on('facetrack:status', ({ state, error }) => {
    camera = state;
    if (!el) return;
    if (state === 'error') done('cancelled', `the camera did not start: ${error?.message ?? error}`);
    if (state === 'stopped') done('cancelled');
  });
  events.on('person:status', ({ state, reason }) => {
    if (!el || !capturing) return;
    if (state === 'set' && !reason) return done('set');
    if (state === 'refused') { refusal = reason; refusalUntil = performance.now() + 1500; }
    // Ran out of time ('no picture taken: ...'): guide again.
    if (state === 'none' || state === 'set') { capturing = false; progress = 0; refusal = reason ?? ''; refusalUntil = performance.now() + 2000; }
  });

  function open() {
    close();
    if (!document.getElementById('dotface-guide-style')) {
      const style = document.createElement('style');
      style.id = 'dotface-guide-style';
      style.textContent = STYLE;
      document.head.append(style);
    }
    el = document.createElement('div');
    el.className = 'dotface-guide';
    el.dataset.dotfaceLayer = ''; // fullscreen-button.js keeps it visible
    canvas = document.createElement('canvas');
    hintEl = document.createElement('div');
    hintEl.className = 'hint';
    hintEl.textContent = 'starting the camera';
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '✕';
    x.addEventListener('pointerup', (e) => { e.stopPropagation(); done('cancelled'); });
    el.append(canvas, hintEl, x);
    el.addEventListener('pointerup', (e) => e.stopPropagation()); // the page's own taps stay out
    parent.append(el);
    frame = null; progress = 0; capturing = false; light = null; trail.length = 0;
    opened = performance.now();
    if (camera !== 'running' && camera !== 'loading') events.emit('facetrack:start');
    let last = performance.now();
    const tick = (now) => {
      if (!el) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      step(dt, now);
    };
    raf = requestAnimationFrame(tick);
    return new Promise((resolve) => { finish = resolve; });
  }

  function done(result, note) {
    if (!el) return;
    cancelAnimationFrame(raf);
    el.remove();
    el = null;
    const f = finish;
    finish = null;
    if (note) console.warn('[dotface] capture guide:', note);
    f?.(result);
  }

  function close() { done('cancelled'); }

  // What is wrong now, or '' when all is right.
  function judge(now) {
    const p = config.person ?? {};
    const f = frame;
    const video = f?.video;
    if (!video?.videoWidth) return 'starting the camera';
    if (!f.landmarks || now - lastFace > 300) return 'show your face to the camera';
    const lm = f.landmarks;
    const vw = video.videoWidth, vh = video.videoHeight;
    // Size: cheek to cheek against the picture width.
    const width = Math.hypot((lm[454].x - lm[234].x) * vw, (lm[454].y - lm[234].y) * vh) / vw;
    if (width < 0.3) return 'come closer';
    if (width > 0.62) return 'move back a little';
    // Place: the face's middle near the oval's.
    const cx = (lm[234].x + lm[454].x) / 2, cy = (lm[10].y + lm[152].y) / 2;
    if (Math.abs(cx - OVAL.x) > 0.12 || Math.abs(cy - OVAL.y) > 0.14) return 'move your face into the oval';
    // Light, measured on the face about three times a second.
    if (now - lightAt > 300) { lightAt = now; light = brightness(video, lm); }
    if (light !== null && light < 60) return 'more light on your face';
    if (light !== null && light > 225) return 'too bright: turn away from the light';
    // Straight at the camera, as person.js judges it, with some margin.
    const fit = fitAnchors(lm, { width: vw, height: vh, mirror: f.mirror });
    if (!fit) return 'show your face to the camera';
    const { yaw, pitch, roll } = fit.turn;
    if (Math.max(Math.abs(yaw), Math.abs(pitch), Math.abs(roll)) > (p.maxTurn ?? 0.2) * 0.75) return 'look straight at the camera';
    const s = f.scores;
    if (s) {
      if ((s.jawOpen ?? 0) > (p.maxJawOpen ?? 0.25) * 0.7) return 'close your mouth';
      if (avg(s, 'mouthSmile') > (p.maxSmile ?? 0.4) * 0.7) return 'relax your face';
      if (avg(s, 'eyeBlink') > (p.maxBlink ?? 0.5) * 0.7) return 'open your eyes';
    }
    // Still: the nose moved little in the last half second.
    if (trail.length > 2) {
      let most = 0;
      for (const q of trail) most = Math.max(most, Math.hypot(q.x - trail[0].x, q.y - trail[0].y));
      if (most > 0.012) return 'hold still';
    }
    return '';
  }

  // Mean brightness (0..255) of the face's middle, from a small copy of the frame.
  function brightness(video, lm) {
    const g = small.getContext('2d', { willReadFrequently: true });
    g.drawImage(video, 0, 0, small.width, small.height);
    const x0 = Math.max(0, Math.floor(lm[234].x * small.width)), x1 = Math.min(small.width, Math.ceil(lm[454].x * small.width));
    const y0 = Math.max(0, Math.floor(lm[10].y * small.height)), y1 = Math.min(small.height, Math.ceil(lm[152].y * small.height));
    if (x1 - x0 < 2 || y1 - y0 < 2) return null;
    const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    g.clearRect(0, 0, small.width, small.height); // keeps no picture
    return sum / (d.length / 4);
  }

  function step(dt, now) {
    if ((now - opened) / 1000 > timeLimit()) return done('timeout');
    const problem = judge(now);
    if (!capturing) {
      progress = problem ? Math.max(0, progress - dt * 2) : progress + dt / holdTime();
      if (progress >= 1) {
        capturing = true;
        events.emit('person:capture');
      }
    }
    const showRefusal = now < refusalUntil;
    hintEl.textContent = capturing ? 'got it…' : showRefusal ? refusal : problem || 'perfect, hold still';
    hintEl.classList.toggle('good', !problem && !showRefusal);
    draw(problem);
  }

  function draw(problem) {
    const f = frame;
    const video = f?.video;
    const vw = video?.videoWidth || 640, vh = video?.videoHeight || 480;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const box = el.getBoundingClientRect();
    const k = Math.min((box.width * 0.96) / vw, (box.height * 0.78) / vh);
    const W = Math.round(vw * k * dpr), H = Math.round(vh * k * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, W, H);
    const mirror = f?.mirror ?? true;
    const X = (x) => (mirror ? 1 - x : x) * W;
    if (video?.videoWidth) {
      g.save();
      g.filter = 'brightness(0.55)';
      if (mirror) { g.translate(W, 0); g.scale(-1, 1); }
      g.drawImage(video, 0, 0, W, H);
      g.restore();
    }
    const good = !problem;
    // The oval to fit the face into, and the progress around it.
    const ox = (mirror ? 1 - OVAL.x : OVAL.x) * W, oy = OVAL.y * H;
    const rx = (OVAL.w * W) / 2, ry = (OVAL.h * H) / 2;
    g.lineWidth = 2 * dpr;
    g.strokeStyle = good ? '#7f7' : '#fc6';
    g.setLineDash([6 * dpr, 6 * dpr]);
    g.beginPath(); g.ellipse(ox, oy, rx, ry, 0, 0, Math.PI * 2); g.stroke();
    g.setLineDash([]);
    if (progress > 0) {
      g.lineWidth = 5 * dpr;
      g.strokeStyle = '#7f7';
      g.beginPath(); g.ellipse(ox, oy, rx + 6 * dpr, ry + 6 * dpr, 0, -Math.PI / 2, -Math.PI / 2 + Math.min(1, progress) * Math.PI * 2); g.stroke();
    }
    // The detected mesh, as dots.
    if (f?.landmarks && performance.now() - lastFace < 300) {
      g.fillStyle = good ? 'rgba(120, 255, 140, 0.8)' : 'rgba(100, 170, 255, 0.85)';
      const r = 1.2 * dpr;
      for (const p of f.landmarks) g.fillRect(X(p.x) - r / 2, p.y * H - r / 2, r, r);
    }
  }

  return {
    open,
    close,
    get active() { return !!el; },
  };
}
