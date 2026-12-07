// Anatomy of the neutral face, as numbers on the face map. Data only.
//
// Face map: u is horizontal (0 = midline, 1 = ear line), v is vertical
// (-1 = bottom of the chin, 1 = crown). Points are [u, v] pairs.
// Only the viewer's right half (u >= 0) is described; the left is its mirror.
// Sizes that are not points are written as named numbers, never as pairs.

export const LAYOUT = {
  // On the front of the face, one unit of u is about this many units of v.
  // Needed wherever something should look round, such as the iris.
  aspect: 1.15,

  eye: {
    center: [0.235, 0.035],
    inner: [0.12, 0.025],   // corner by the nose
    outer: [0.35, 0.045],   // corner by the temple, slightly higher
    upper: 0.055,           // how far the open upper lid rises above the centre
    lower: 0.035,           // how far the lower lid dips below it
    iris: { ru: 0.045, rv: 0.052 },
  },

  brow: {
    inner: [0.09, 0.19],
    peak: [0.29, 0.25],
    outer: [0.43, 0.2],
    thickness: 0.03,
  },

  nose: {
    top: [0, 0.07],         // between the eyes
    tip: [0, -0.33],
    base: [0, -0.39],       // where the nose meets the upper lip
    wing: [0.125, -0.36],   // widest point of the nostril wing
    nostril: [0.065, -0.385],
    nostrilSize: { ru: 0.035, rv: 0.02 },
    bridgeHalfWidth: 0.04,
  },

  mouth: {
    center: [0, -0.58],       // middle of the seam between the lips
    corner: [0.23, -0.585],
    upperDip: [0, -0.525],    // dip in the middle of the upper lip
    upperPeak: [0.06, -0.51], // highest point of the upper lip
    lowerEdge: [0, -0.67],    // bottom of the lower lip
  },

  chin: {
    point: [0, -0.88],        // most forward point of the chin
    bottom: [0, -1],
    halfWidth: 0.14,
  },

  jaw: {
    mid: [0.45, -0.86],
    corner: [0.85, -0.62],    // angle of the jaw, below the ear
    ear: [1.0, -0.2],         // where the jawline ends
  },

  cheek: {
    bone: [0.52, -0.12],
    hollow: [0.5, -0.5],
  },

  skull: {
    temple: [0.75, 0.25],
    hairline: 0.65,           // v of the hairline at the midline
  },

  // Limits of the frontal scan: dot density is full inside the first value
  // and has faded to nothing at the second.
  scan: { uFull: 0.7, uEnd: 1.15, vFull: 0.6, vEnd: 0.97 },
};