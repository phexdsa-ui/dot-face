// Expression presets. Data only.
//
// params: parameter values at full intensity (names and ranges: params.js).
// mood:   [pleasantness, excitement], each from -1 to 1, for the mood pad.
//
// The rules in rig/pose.js still apply on top: for example, fear lists a
// high browInnerUp because browRaise takes part of it away.

export const PRESETS = {
  neutral: {
    label: 'Neutral',
    mood: [0, 0],
    params: {},
  },

  joy: {
    label: 'Joy',
    mood: [0.85, 0.45],
    params: {
      smile: 0.9,
      cheekRaise: 0.8,
      eyeSquint: 0.35,
      jawOpen: 0.1,
      browRaise: 0.1,
    },
  },

  sadness: {
    label: 'Sadness',
    mood: [-0.7, -0.55],
    params: {
      browInnerUp: 0.9,
      browFurrow: 0.3,
      smile: -0.7,
      eyeClose: 0.22,
      gazeY: -0.35,
      headPitch: 0.1,
    },
  },

  anger: {
    label: 'Anger',
    mood: [-0.5, 0.6],
    params: {
      browFurrow: 1,
      eyeSquint: 0.55,
      eyeWide: 0.35,
      lipPress: 0.8,
      noseWrinkle: 0.3,
      smile: -0.25,
      headPitch: 0.08,
    },
  },

  surprise: {
    label: 'Surprise',
    mood: [0.1, 0.9],
    params: {
      browRaise: 1,
      eyeWide: 1,
      jawOpen: 0.55,
      mouthRound: 0.3,
      headPitch: -0.05,
    },
  },

  fear: {
    label: 'Fear',
    mood: [-0.9, 0.75],
    params: {
      browRaise: 0.65,
      browInnerUp: 0.8,
      browFurrow: 0.5,
      eyeWide: 0.9,
      mouthWide: 0.8,
      jawOpen: 0.3,
      smile: -0.2,
    },
  },

  disgust: {
    label: 'Disgust',
    mood: [-0.75, 0.2],
    params: {
      noseWrinkle: 1,
      upperLipRaise: 0.85,
      browFurrow: 0.5,
      eyeSquint: 0.5,
      cheekRaise: 0.35,
      smile: -0.35,
      jawOpen: 0.08,
    },
  },
};

export const PRESET_NAMES = Object.keys(PRESETS);