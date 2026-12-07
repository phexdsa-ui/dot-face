// The average human face: MediaPipe's canonical face model at each anchor's
// landmark. Data only.
//
// Source: canonical_face_model.obj of MediaPipe Face Mesh (468 vertices),
// Copyright Google LLC, Apache License 2.0 (see THIRD_PARTY_NOTICES.md).
// The n-th vertex of the model is landmark n. The iris centres 468 and 473
// are not in the model: each is the mean of its eye's two corners and upper
// and lower lid mid points (33, 133, 159, 145 and 362, 263, 386, 374).
//
// CANONICAL: { landmark: [x, y, z] } in the model's units (centimetres),
// x towards the viewer's right in a raw camera picture, y up, z towards the
// camera. person.js fits it once to learn how the built-in face differs from
// a human one.

export const CANONICAL = Object.fromEntries([
  [133,  -1.856432,   2.585245,   3.757904], // eyeInnerL
  [362,   1.856432,   2.585245,   3.757904], // eyeInnerR
  [ 33,  -4.445859,   2.663991,   3.173422], // eyeOuterL
  [263,   4.445859,   2.663991,   3.173422], // eyeOuterR
  [468,  -3.164166,   2.626909,   3.646001], // irisL
  [473,   3.164166,   2.626909,   3.646001], // irisR
  [107,  -1.395634,   5.011963,   5.316032], // browInnerL
  [336,   1.395634,   5.011963,   5.316032], // browInnerR
  [105,  -3.986562,   5.109487,   4.466315], // browPeakL
  [334,   3.986562,   5.109487,   4.466315], // browPeakR
  [ 70,  -5.720968,   4.254584,   2.830852], // browOuterL
  [300,   5.720968,   4.254584,   2.830852], // browOuterR
  [168,   0.000000,   3.271027,   5.236015], // noseTop
  [  1,   0.000000,  -1.126865,   7.475604], // noseTip
  [  2,   0.000000,  -2.089024,   6.058267], // noseBase
  [129,  -1.785794,  -0.978284,   4.850470], // noseWingL
  [358,   1.785794,  -0.978284,   4.850470], // noseWingR
  [ 98,  -1.405627,  -1.714196,   5.241087], // nostrilL
  [327,   1.405627,  -1.714196,   5.241087], // nostrilR
  [ 61,  -2.456206,  -4.342621,   4.283884], // mouthCornerL
  [291,   2.456206,  -4.342621,   4.283884], // mouthCornerR
  [  0,   0.000000,  -3.406404,   5.979507], // upperLipDip
  [ 37,  -0.711452,  -3.329355,   5.877044], // upperLipPeakL
  [267,   0.711452,  -3.329355,   5.877044], // upperLipPeakR
  [ 17,   0.000000,  -5.365123,   5.535441], // lowerLipEdge
  [152,   0.000000,  -9.403378,   4.264492], // chinBottom
  [150,  -4.068926,  -7.993109,   1.925119], // jawMidL
  [379,   4.068926,  -7.993109,   1.925119], // jawMidR
  [ 58,  -6.719682,  -4.788645,  -1.745401], // jawCornerL
  [288,   6.719682,  -4.788645,  -1.745401], // jawCornerR
  [234,  -7.664182,   0.673132,  -2.435867], // jawEarL
  [454,   7.664182,   0.673132,  -2.435867], // jawEarR
  [116,  -6.465170,   0.937119,   1.689873], // cheekBoneL
  [345,   6.465170,   0.937119,   1.689873], // cheekBoneR
  [205,  -3.832928,  -1.537326,   4.137731], // cheekHollowL
  [425,   3.832928,  -1.537326,   4.137731], // cheekHollowR
  [ 21,  -7.087960,   5.434801,   0.099620], // templeL
  [251,   7.087960,   5.434801,   0.099620], // templeR
  [ 10,   0.000000,   8.261778,   4.481535], // hairline
].map(([landmark, x, y, z]) => [landmark, [x, y, z]]));
