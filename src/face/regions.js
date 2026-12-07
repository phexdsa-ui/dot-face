// Public entry point of the regions module. Re-exports only.

export {
  REGIONS, REGION_ID, REGION_COUNT, REGION_COLOR,
  FEATURES, FEATURE_ID, FEATURE_COUNT, SKIN, SIDE,
} from './regions/names.js';
export { LAYOUT } from './regions/layout.js';
export { CURVES, CURVE_BY_ID, curveAt, buildCurves } from './regions/curves.js';
export { regionWeights, regionAt, buildMasks } from './regions/masks.js';
export { density, DENSITY_BOUNDS, LEVEL, buildDensity } from './regions/density.js';
export { createSampler, neutralUV } from './regions/sampler.js';
export * as shapes from './regions/shapes.js';