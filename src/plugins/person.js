// Person plugin: gives the dot face a real person's colours and proportions
// from one camera picture. Needs the dots (provided as "dots") and facetrack.js
// for the camera.
//
//   core.use(person)
//   core.use(person, { grab: (video) => imageData })   // tests: no camera
//
// Commands:       person:capture      for up to config.person.retry seconds, try
//                                     each new camera frame; the first usable one
//                                     is set and becomes the resting face. When
//                                     the time is up, the state from before is
//                                     announced again with the reason
//                                     'no picture taken: <last refusal>'.
//                                     A camera stop ends it at once.
//                 person:set { landmarks, image, mirror, scores }
//                                     one try, from any source; no calibration
//                 person:reset        back to the built-in face
// Announcements:  person:status { state, reason }
//                   state: waiting, refused (with the reason), set, none
//                   (set and none carry a reason when a capture ran out of time,
//                   or was dropped because the camera stopped:
//                   'no picture taken: the camera stopped')
//                 person:changed { person }   after the dots have it; null after a reset
//                 person:picture { image, landmarks, mirror }
//                                     only with the debug option: the picture and
//                                     landmarks a successful capture or set used
//
// Options:  grab(video)  returns an ImageData of the current frame, or null
//                        when the video has no size (default: draws the video
//                        to a scratch canvas)
//           debug        true: announce person:picture (default false)
//           keep         true: the person outlives the page. A set person is
//                        saved in localStorage (no picture: the anchor shifts
//                        and the colour map, about 40 kB), comes back on the
//                        next visit (status set, person:changed) and a reset
//                        forgets it. Pages sharing an origin share it (the
//                        Android app's floater and singer). Default false.
//
// The picture stays on the device. The scratch canvas is cleared after each
// grab and the picture is dropped after the try; only the colour map built
// from it is kept. With debug, person:picture hands it to the page once.

import { createPerson, restorePerson } from '../face/person/person.js';

const KEY = 'dotface:person';

// The saved data with the colour map as bytes in base64 (0..1 -> 0..255).
function pack(saved) {
  const { size, gain, map } = saved.color;
  const bytes = new Uint8Array(map.length);
  for (let i = 0; i < map.length; i++) bytes[i] = Math.round(Math.min(1, Math.max(0, map[i])) * 255);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return JSON.stringify({ v: 1, uncut: saved.uncut, color: { size, gain, map: btoa(text) } });
}

function unpack(text) {
  const o = JSON.parse(text);
  if (o?.v !== 1) return null;
  const raw = atob(o.color.map);
  const map = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) map[i] = raw.charCodeAt(i) / 255;
  return { uncut: o.uncut, color: { size: o.color.size, gain: o.color.gain, map } };
}

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

// The current video frame as ImageData.
function grabFrame(video) {
  const w = video?.videoWidth, h = video?.videoHeight;
  if (!w || !h) return null;
  const g = (grabFrame.canvas ??= document.createElement('canvas')).getContext('2d', { willReadFrequently: true });
  grabFrame.canvas.width = w;
  grabFrame.canvas.height = h;
  g.drawImage(video, 0, 0, w, h);
  const image = g.getImageData(0, 0, w, h);
  grabFrame.canvas.width = 0; // frees the canvas, so it keeps no picture
  return image;
}

export default {
  name: 'person',

  init(ctx) {
    this.ctx = ctx;
    this.grab = ctx.options.grab ?? grabFrame;
    this.debug = ctx.options.debug === true;
    this.keep = ctx.options.keep === true;
    this.restoring = this.keep; // on the first update, so the page listens already
    this.state = 'none';
    this.camera = 'stopped';
    this.capture = null; // { left, reason, before } while waiting for a usable frame

    ctx.events.on('facetrack:status', ({ state }) => {
      this.camera = state;
      if (state !== 'running') this.drop('no picture taken: the camera stopped');
    });
    ctx.events.on('facetrack:frame', (e) => this.frame(e));
    ctx.events.on('person:capture', () => this.start());
    ctx.events.on('person:set', (e = {}) => this.try(e));
    ctx.events.on('person:reset', () => this.reset());
  },

  say(state, reason) {
    this.ctx.events.emit('person:status', reason ? { state, reason } : { state });
  },

  start() {
    if (this.camera !== 'running') return this.say('refused', 'start the camera first');
    this.capture = { left: this.ctx.config.person.retry, reason: null, before: this.state };
    this.say('waiting');
  },

  // One try. Returns true when the person was set.
  try({ landmarks, image, mirror = false, scores = null }) {
    const made = createPerson({ landmarks, image, mirror, scores }, this.ctx.config);
    if (!made.ok) return this.refuse(made.reason);
    this.ctx.dots.setPerson(made.person);
    this.state = 'set';
    this.capture = null;
    this.ctx.events.emit('person:changed', { person: made.person });
    this.save(made.person);
    if (this.debug) this.ctx.events.emit('person:picture', { image, landmarks, mirror });
    this.say('set');
    return true;
  },

  refuse(reason) {
    if (this.capture) {
      if (this.capture.reason === reason) return false;
      this.capture.reason = reason;
    }
    this.say('refused', reason);
    return false;
  },

  frame({ landmarks, mirror, video, scores }) {
    if (!this.capture || !landmarks) return;
    const image = this.grab(video);
    if (!image) return;
    if (this.try({ landmarks, image, mirror, scores })) this.ctx.events.emit('facetrack:calibrate');
  },

  reset() {
    this.capture = null;
    this.ctx.dots.setPerson(null);
    this.state = 'none';
    this.ctx.events.emit('person:changed', { person: null });
    if (this.keep) { try { storage()?.removeItem(KEY); } catch { /* nothing kept */ } }
    this.say('none');
  },

  save(made) {
    if (!this.keep || !made.saved) return;
    try { storage()?.setItem(KEY, pack(made.saved)); } catch (err) { console.warn('[dotface] person not kept:', err); }
  },

  // The person from the last visit, if one was kept and none is set yet.
  restore() {
    this.restoring = false;
    if (this.state !== 'none') return;
    let made = null;
    try {
      const text = storage()?.getItem(KEY);
      if (text) made = restorePerson(unpack(text), this.ctx.config);
    } catch (err) { console.warn('[dotface] kept person unreadable:', err); }
    if (!made) return;
    this.ctx.dots.setPerson(made);
    this.state = 'set';
    this.ctx.events.emit('person:changed', { person: made });
    this.say('set');
  },

  // Ends a waiting capture: back to the state from before, with the reason.
  drop(reason) {
    const c = this.capture;
    if (!c) return;
    this.capture = null;
    this.state = c.before;
    this.say(this.state, reason);
  },

  // The retry clock.
  update(dt) {
    if (this.restoring) this.restore();
    const c = this.capture;
    if (!c) return;
    c.left -= dt;
    if (c.left > 0) return;
    this.drop(`no picture taken: ${c.reason ?? 'no face found'}`);
  },
};
