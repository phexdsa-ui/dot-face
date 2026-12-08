// All tunables in one place. Not frozen: the UI edits these live.

export const DEFAULTS = {
  seed: null, // null = different every load; set a number or string to replay

  loop: { maxDt: 0.05, timeScale: 1 },

  dots: {
    count: 50000,
    life: [1.0, 2.5],        // seconds a dot holds before it leaves
    arrive: 0.25,            // seconds to fade in
    leave: 0.3,              // seconds to drift off and fade out
    mouthLifeScale: 0.5,     // mouth dots live shorter, to keep up with speech
    spawnOffset: 0.08,       // how far off the surface a dot starts
    curveShare: 0.45,        // share of dots on feature curves; the rest is skin
    maxSpawnsPerFrame: 300,  // protects the frame rate, since binding is slow
    intro: 'assemble',       // 'assemble' or 'instant'
    introTime: 1.2,          // seconds over which the face assembles at start
    heatDistance: 0.06,      // distance from home at which a dot looks fully "in flight"
    renew: 1,                // share of respawns that pick a new place on the face
  },

  physics: {
    stiffness: 60,      // spring strength towards home
    damping: 9,         // below critical on purpose: dots overshoot a little
    noise: 0.06,        // strength of the shimmer
    follow: 0.35,       // share of home movement passed straight to a dot
    followMouth: 0.85,  // the same for mouth and jaw dots, to keep up with speech
    drag: 1.5,          // slowing of dots in free flight
    boostDecay: 0.5,    // seconds for a boosted spring to relax
    maxStep: 0.02,      // longest single integration step, in seconds
  },

  transition: {
    release: [0.4, 0.7],  // share of dots released at once
    speed: [1.5, 4],      // stiffness boost per dot
    delay: [0, 0.15],     // seconds, per dot
    haste: [0.6, 1.6],    // rolled once per transition
    impulse: 0.35,
    paramSnap: 0.1,       // seconds for the parameters to reach the target
    mouthExempt: 0.6,     // share of mouth dots kept anchored during speech
  },

  // Lip sync (plugins/lipsync.js); scatter is not used yet.
  voice: {
    attack: 0.02, release: 0.12, gain: 1, scatter: 0.05,
    focus: 1,   // favour the centre of the mix, where vocals usually sit (0 = off)
    range: 30,  // dB below the running peak that counts as silence
    fall: 4,    // dB per second the running peak sinks in quiet parts
    floor: -75, // dB of the voice band below which it is silence
    adapt: 3,   // seconds to learn a song's tonal balance (old records are much brighter)
  },

  camera: { distance: 3.6, fitRadius: 1, yawLimit: 1.2, pitchLimit: 0.6, smoothing: 0.12 },

  render: {
    background: [0, 0, 0],
    color: [0.25, 0.55, 1.0],      // the dot colour where a source has no colour per dot (equals schemes.blue)
    flightColor: [0.8, 0.9, 1.0],  // a dot in flight, where a source has no colour per dot
    // Colour schemes for the dots, in the order they are offered (dots/field.js).
    // color: every dot's colour; null takes the person's colours (only while a
    // person is set). flight: how far a dot in flight goes towards white, 0..1.
    schemes: {
      blue: { color: [0.25, 0.55, 1.0], flight: 0.73 },
      person: { color: null, flight: 0.25 },
      amber: { color: [1.0, 0.62, 0.2], flight: 0.73 },
      green: { color: [0.3, 1.0, 0.55], flight: 0.73 },
      rose: { color: [1.0, 0.4, 0.6], flight: 0.73 },
      white: { color: [0.85, 0.9, 1.0], flight: 0.73 },
    },
    dotSize: 0.006,       // world units
    minSize: 1,           // pixels
    maxSize: 48,          // pixels
    maxPixelRatio: 2,     // caps the cost on high-density screens
    flightSize: 1.4,
    depthDim: 0.25,
    twinkle: 0.25,
    intensity: 1,
    countRef: 50000,      // up to this many dots the brightness is intensity ...
    countPower: 0.6,      // ... above, times (countRef / count) ^ countPower (renderer.js)
    fov: 35,
  },

  // Built-in faces (face/faces.js, plugins/faces.js).
  faces: {
    default: 'neutral', // the face the dots take when nothing else was chosen: a name in face/faces.js
  },

  // Person face (face/person/): the dots take a person's colours and shape from one picture.
  person: {
    shape: 1,          // how much of the person's proportions the dots take, 0 to 1
    depth: 0.5,        // how much of the person's depth relief the dots take, 0 to 1
    limit: 0.12,       // largest shift of a dot from the neutral face, in head units
    reach: 0.35,       // radius of one measuring point's influence, in map units (u times LAYOUT.aspect);
                       // a place blends the points within it, and is 0 beyond it from all points
    mapSize: 96,       // side of the colour map, in cells
    maxGain: 4,        // the most the skin colours are brightened, to reach the built-in brightness
    skinQuantile: 0.7, // the skin's reference brightness: brighter than this share of the face skin
    maxTurn: 0.2,      // largest head turn accepted for the picture, in radians
    maxJawOpen: 0.25,  // largest jaw opening accepted for the picture
    maxSmile: 0.4,     // largest smile accepted for the picture
    maxBlink: 0.5,     // largest eye closing accepted for the picture
    countdown: 3,      // seconds from the button to the picture (without the guide)
    guide: true,       // the capture guide (capture-guide.js) instead of the countdown, on pages that have it
    guideHold: 1,      // seconds everything must be right in the guide before the picture is taken
    guideTimeout: 45,  // seconds the guide stays open without a picture
    resetConfirm: 3,   // seconds a first tap on Me (with a person set) waits for the second that resets
    retry: 5,          // seconds a capture keeps trying the camera frames, in all
  },

  // Camera view (plugins/camview.js).
  camview: {
    dim: 0.45,  // brightness of the camera picture in mask and face view, so the dots stay readable
    surface: 'rgba(0, 0, 0, 0.88)', // the dark surface under the dot face in dark view
  },

  // Throw the head (plugins/touch.js and plugins/impact.js). Distances in world
  // units (the face fits radius 1), finger speeds in screen short sides per second.
  impact: {
    touch: {
      slop: 0.04,       // a finger that moves this far (screen short sides) is a drag
      tapTime: 0.35,    // lifted within this many seconds without moving: a tap, the hit
      holdTime: 0.45,   // kept still this long: a press, which dents the face
      tapStrength: 0.7, // how hard a tap hits the face
      faceReach: 1.3,   // a drag that starts this close to the head's middle (head radii) can kick it
      kickLength: 0.15, // a drag from the face this long (short sides) ...
      kickSpeed: 0.8,   // ... and this fast at the end (short sides a second) kicks it on release
      fullSpeed: 3,     // a drag this fast kicks at full strength
      minStrength: 0.5, // the weakest kick by drag
      throwSpeed: 0.3,  // while the face shows an emotion, drags hold and throw it: this fast to throw
      window: 0.08,     // seconds the release speed is measured over
      dragGrace: 0.8,   // a touch this soon after a drag only turns the view, never taps or presses
    },
    body: {
      stiffness: 20,    // spring back to the middle; 20 is about 0.7 bounces a second
      damping: 0.3,     // share of critical damping: low means more overshoot
      tapPush: 3,       // speed a full-strength tap pushes the face back into the screen
      tapSpin: 3,       // a tap off the middle turns the face this much more than a drag would
      reach: 1.1,       // a tap counts within this many head radii of the head's middle
      push: 12,         // speed of a full-strength drag throw, before drag
      drag: 1,          // share of push a kick by drag gives
      grab: 300,        // how tightly a grabbed head follows the finger
      depth: 0.6,       // how much of a throw goes into the background, against sideways
      spin: 0.5,        // how much a throw off the centre of the face spins it
      spinStiffness: 30, // spring that turns the head back upright
      spinDamping: 0.3,
      squash: 0.25,     // stretch along the motion at full speed (volume is kept)
      maxOffset: 3,     // farthest the head may go from the middle
      wallMargin: 0.5,  // the head bounces when its middle gets this close to a screen edge
      wallBounce: 0.6,  // share of speed kept by a bounce off an edge
      carry: 1,         // share of the head's movement every dot takes at once (1: the face moves as one piece)
    },
    dent: {
      radius: 0.15,     // reach of a hit around the finger, in screen short sides
      push: 2.5,        // speed given to the dots at the finger, at full strength
      depth: 0.7,       // how much of that goes into the face, against along the drag
      wait: [0.04, 0.12], // seconds the hit dots fly free (more at the centre)
      stiff: [2, 5],    // spring boost that snaps them back (more at the centre)
    },
    sparks: {
      share: 0.3,       // share of the dots near the centre of a hit that fly off
      core: 0.5,        // only dots this close to the finger (share of radius) may fly
      speed: 1.2,       // their speed at full strength
      max: 400,         // most sparks one hit makes
    },
    poke: {
      radius: 0.12,     // reach of a pressing finger, in screen short sides
      force: 9,         // how hard it presses (the dent is about force / 60 deep)
      refresh: 0.2,     // seconds between gathering the dots near the finger again
    },
    wobble: {
      stiffness: 120,   // springs of the face parts that jolt when hit (jaw, lids, brows ...)
      damping: 0.25,
      gain: 1,          // how hard they jolt; 0 turns the wobble off
    },
    react: {
      light: 0.3,       // hits weaker than this: half a surprise
      hard: 0.8,        // a hit this strong goes straight to pain
      angerHits: 3,     // the first hit surprises, the second hurts, this many ...
      angerWindow: 2,   // ... within this many seconds make the face angry
      angerHold: 2,     // seconds without a hit before anger lets go
      minShow: 2,       // every emotion shows at least this many seconds after the last hit
      boost: 1.25,      // emotions are this much stronger than the presets
      hold: 0.8,        // seconds after settling before the earlier face comes back
      sad: 1.2,         // seconds of sadness after pain
      snap: 0.08,       // seconds to blend into a reaction
      back: 0.6,        // seconds to blend back to the earlier face
    },
    camera: {
      follow: 0.3,      // share of the head's movement the camera follows
      stiffness: 15,    // the camera's own, slower spring
      damping: 0.6,
      shake: 0.04,      // radians of shake at full trauma
      shakeDecay: 1.5,  // trauma lost per second
      roll: 0.3,        // share of the head's roll the camera rolls along
    },
  },

  expression: { blend: 0.25 }, // seconds for a plain change of expression

  // Webcam tracking (plugins/facetrack.js). map: { param: { lo, hi } } to retune.
  facetrack: {
    autoStart: false,
    mirror: true,     // move like a mirror image of the person
    fps: 30,          // detections per second at most
    lostAfter: 0.25,  // seconds without a face before it counts as lost
    fade: 0.4,        // seconds for tracking to take over or hand back
    smoothing: { eyes: 0.03, mouth: 0.05, brows: 0.08, head: 0.1 },
    headGain: { yaw: 1, pitch: 1, roll: 1 },
  },
};

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function merge(target, source) {
  for (const key of Object.keys(source ?? {})) {
    const v = source[key];
    if (isPlain(v)) target[key] = merge(isPlain(target[key]) ? target[key] : {}, v);
    else if (Array.isArray(v)) target[key] = v.slice();
    else if (v !== undefined) target[key] = v;
  }
  return target;
}

// createConfig({ dots: { count: 6000 } }) -> defaults with overrides applied
export function createConfig(...overrides) {
  return overrides.reduce((acc, o) => merge(acc, o), merge({}, DEFAULTS));
}