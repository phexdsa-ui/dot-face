// Face parameter schema. Data only, no logic.
//
// Pass PARAMS to createCore({ schema: PARAMS }); the layer system reads
// default, min and max, and ignores the rest. The UI reads group and label.
//
// regions: the face regions a parameter visibly moves. Names must match
// regions.js. An empty list means the whole head moves rigidly, which a
// transition should not treat as a change of expression.
//
// Axes (see camera.js): +Y up, face looks along +Z, +X is the viewer's right.

export const GROUPS = [
  { id: 'brows', label: 'Brows' },
  { id: 'eyes', label: 'Eyes' },
  { id: 'midface', label: 'Nose and cheeks' },
  { id: 'mouth', label: 'Mouth' },
  { id: 'gaze', label: 'Gaze' },
  { id: 'head', label: 'Head' },
];

export const PARAMS = {
  // ---- brows ----
  // 1 = both brows lifted along their whole length (surprise)
  browRaise:     { default: 0, min: 0, max: 1, group: 'brows', label: 'Raise', regions: ['brow', 'skull'] },
  // 1 = inner ends pulled up, outer ends stay (sadness, fear)
  browInnerUp:   { default: 0, min: 0, max: 1, group: 'brows', label: 'Inner up', regions: ['brow', 'skull'] },
  // 1 = brows lowered and drawn together (anger, concentration)
  browFurrow:    { default: 0, min: 0, max: 1, group: 'brows', label: 'Furrow', regions: ['brow'] },

  // ---- eyes ----
  // 1 = lids fully shut (blink, sleep)
  eyeClose:      { default: 0, min: 0, max: 1, group: 'eyes', label: 'Close', regions: ['eye'] },
  // 1 = upper lids pulled back, more of the eye visible (surprise, fear)
  eyeWide:       { default: 0, min: 0, max: 1, group: 'eyes', label: 'Widen', regions: ['eye'] },
  // 1 = lower lids pushed up, eye narrowed (joy, anger, disgust)
  eyeSquint:     { default: 0, min: 0, max: 1, group: 'eyes', label: 'Squint', regions: ['eye', 'cheek'] },

  // ---- nose and cheeks ----
  // 1 = nostrils flared and lifted, bridge creased (disgust)
  noseWrinkle:   { default: 0, min: 0, max: 1, group: 'midface', label: 'Nose wrinkle', regions: ['nose'] },
  // 1 = cheeks pushed up and forward (joy)
  cheekRaise:    { default: 0, min: 0, max: 1, group: 'midface', label: 'Cheek raise', regions: ['cheek', 'eye'] },
  // 1 = high, prominent cheekbones with a hollow under them, -1 = flat, soft cheeks
  cheekbones:    { default: 0, min: -1, max: 1, group: 'midface', label: 'Cheekbones', regions: ['cheek'] },
  // 1 = cheekbones higher up towards the eyes, -1 = lower
  cheekboneHeight: { default: 0, min: -1, max: 1, group: 'midface', label: 'Cheekbone height', regions: ['cheek'] },

  // ---- mouth ----
  // 1 = jaw dropped fully, lips apart
  jawOpen:       { default: 0, min: 0, max: 1, group: 'mouth', label: 'Jaw open', regions: ['mouth', 'jaw'] },
  // 1 = corners up and back (smile), -1 = corners down (frown)
  smile:         { default: 0, min: -1, max: 1, group: 'mouth', label: 'Smile / frown', regions: ['mouth', 'cheek'] },
  // 1 = corners stretched sideways, lips thin (the "ee" sound, fear)
  mouthWide:     { default: 0, min: 0, max: 1, group: 'mouth', label: 'Wide', regions: ['mouth', 'cheek'] },
  // 1 = lips pushed forward into a small circle (the "oo" sound)
  mouthRound:    { default: 0, min: 0, max: 1, group: 'mouth', label: 'Round', regions: ['mouth'] },
  // 1 = lips pressed together and rolled in (anger, the "m" sound)
  lipPress:      { default: 0, min: 0, max: 1, group: 'mouth', label: 'Lip press', regions: ['mouth'] },
  // 1 = upper lip lifted towards the nose (disgust, sneer)
  upperLipRaise: { default: 0, min: 0, max: 1, group: 'mouth', label: 'Upper lip raise', regions: ['mouth', 'nose'] },

  // ---- gaze ----
  // 1 = looking towards +X (viewer's right), -1 = towards -X
  gazeX:         { default: 0, min: -1, max: 1, group: 'gaze', label: 'Left / right', regions: ['eye'] },
  // 1 = looking up, -1 = looking down
  gazeY:         { default: 0, min: -1, max: 1, group: 'gaze', label: 'Up / down', regions: ['eye'] },

  // ---- head pose, in radians, right-handed rotation about the named axis ----
  // about +Y: positive turns the face towards the viewer's right
  headYaw:       { default: 0, min: -0.6, max: 0.6, group: 'head', label: 'Turn', regions: [] },
  // about +X: positive tips the chin down (a nod)
  headPitch:     { default: 0, min: -0.4, max: 0.4, group: 'head', label: 'Nod', regions: [] },
  // about +Z: positive tilts the top of the head towards the viewer's left
  headRoll:      { default: 0, min: -0.3, max: 0.3, group: 'head', label: 'Tilt', regions: [] },
};

export const PARAM_NAMES = Object.keys(PARAMS);