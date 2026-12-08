// Blend slots and the layout of one dot's record. Data only.
//
// A slot is one way the face can change shape. Most slots are driven by the
// parameter of the same name; smile is split into two because up and down
// are different movements. jawOpen and the head pose are rotations and have
// no slot.

export const SLOTS = [
  'browRaise', 'browInnerUp', 'browFurrow',
  'eyeClose', 'eyeWide', 'eyeSquint',
  'noseWrinkle', 'cheekRaise', 'cheekbones', 'cheekboneHeight',
  'smileUp', 'smileDown',
  'mouthWide', 'mouthRound', 'lipPress', 'upperLipRaise',
  'gazeX', 'gazeY',
];
export const SLOT_COUNT = SLOTS.length;
export const SLOT_ID = Object.freeze(Object.fromEntries(SLOTS.map((name, i) => [name, i])));

// Offsets inside a dot's record (a run of floats).
export const RECORD = Object.freeze({
  NEUTRAL: 0,                 // x, y, z of the neutral position
  NORMAL: 3,                  // x, y, z pointing out of the head
  JAW: 6,                     // 0..1, how much the dot follows the jaw
  MASK: 7,                    // bit k is set if slot k moves this dot
  DELTAS: 8,                  // x, y, z per slot: movement at full strength
  SIZE: 8 + SLOT_COUNT * 3,
});