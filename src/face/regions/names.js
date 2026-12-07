// Region and feature ids. Data only.
//
// Regions are the 7 broad areas used by params.js, transitions and voice.
// Features are fine tags: plain skin, or one of the 16 curves a dot can sit on.
// The numeric ids are array indices, so they fit into a Uint8Array per dot.
//
// L and R are the viewer's left and right (R = positive u = +X).

export const REGIONS = ['skull', 'brow', 'eye', 'nose', 'cheek', 'mouth', 'jaw'];
export const REGION_COUNT = REGIONS.length;
export const REGION_ID = Object.freeze(Object.fromEntries(REGIONS.map((name, i) => [name, i])));

export const FEATURES = [
  'skin',
  'browL', 'browR',
  'upperLidL', 'upperLidR',
  'lowerLidL', 'lowerLidR',
  'irisL', 'irisR',
  'noseRidge',
  'nostrilL', 'nostrilR',
  'upperLipEdge',  // outer contour of the upper lip
  'upperLipSeam',  // where the upper lip meets the lower
  'lowerLipSeam',
  'lowerLipEdge',  // outer contour of the lower lip
  'jawline',
];
export const FEATURE_COUNT = FEATURES.length;
export const FEATURE_ID = Object.freeze(Object.fromEntries(FEATURES.map((name, i) => [name, i])));
export const SKIN = 0;

export const SIDE = Object.freeze({ L: -1, C: 0, R: 1 });

// For debug views only.
export const REGION_COLOR = Object.freeze({
  skull: '#4a6fa5',
  brow: '#ffd166',
  eye: '#06d6a0',
  nose: '#ef476f',
  cheek: '#8ecae6',
  mouth: '#ff7b54',
  jaw: '#b388eb',
});