// GLSL sources for the dot program (WebGL2, GLSL ES 3.00). Data only.
//
// Expected GL state: blending on with gl.blendFunc(gl.ONE, gl.ONE),
// depth test off. The output is premultiplied, so dots add up to a glow.
//
// Note: "#version" must be the very first characters of each string.

// Attribute locations, shared by shader and renderer.
export const ATTRIBUTES = {
  aPosition: 0, // vec3   world position
  aFade: 1,     // float  0..1 visibility (fading in on arrival, out on leaving)
  aHeat: 2,     // float  0 = settled on the face, 1 = in flight
  aSeed: 3,     // float  0..1 fixed random value per dot
  aColor: 4,    // vec3   per-dot colour (normalised bytes), used when uColorMix is 1
};

export const UNIFORMS = [
  'uViewProjection',
  'uPointScale',
  'uMinSize',
  'uMaxSize',
  'uDepth',
  'uDepthDim',
  'uColor',
  'uColorMix',
  'uFlightColor',
  'uFlightWhite',
  'uFlightSize',
  'uIntensity',
  'uTwinkle',
  'uTime',
];

export const POINT_VERT = `#version 300 es
precision highp float;

layout(location = ${ATTRIBUTES.aPosition}) in vec3 aPosition;
layout(location = ${ATTRIBUTES.aFade}) in float aFade;
layout(location = ${ATTRIBUTES.aHeat}) in float aHeat;
layout(location = ${ATTRIBUTES.aSeed}) in float aSeed;
layout(location = ${ATTRIBUTES.aColor}) in vec3 aColor;

uniform mat4 uViewProjection;
uniform float uPointScale;   // dot size in world units * camera.focal
uniform float uMinSize;      // pixels
uniform float uMaxSize;      // pixels
uniform vec2 uDepth;         // view distance of the nearest and farthest dot
uniform float uDepthDim;     // brightness left at the far end, 0..1
uniform vec3 uColor;
uniform float uColorMix;     // 0 = every dot uColor, 1 = every dot aColor
uniform vec3 uFlightColor;   // a dot in flight, with uColor
uniform float uFlightWhite;  // how far a dot in flight goes towards white, with aColor
uniform float uFlightSize;   // size factor for a dot in full flight
uniform float uIntensity;    // global brightness
uniform float uTwinkle;      // 0 = steady, 1 = strong flicker
uniform float uTime;         // seconds

out vec4 vColor;

void main() {
  // Invisible dots are moved outside the clip volume and cost nothing.
  if (aFade <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec4(0.0);
    return;
  }

  gl_Position = uViewProjection * vec4(aPosition, 1.0);
  float w = max(gl_Position.w, 0.0001); // distance along the view axis

  // Size: perspective, a little variety per dot, larger while in flight.
  float size = uPointScale / w * mix(0.7, 1.3, aSeed) * mix(1.0, uFlightSize, aHeat);
  float minSize = max(uMinSize, 0.0001);
  float shrink = min(size / minSize, 1.0); // too small to draw: dim it instead
  gl_PointSize = clamp(size, minSize, uMaxSize);

  // Brightness: far side of the head is dimmer, plus a slow flicker per dot.
  float depth = clamp((w - uDepth.x) / max(uDepth.y - uDepth.x, 0.0001), 0.0, 1.0);
  float twinkle = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (2.0 + 5.0 * aSeed) + aSeed * 40.0));
  float brightness = uIntensity * aFade * mix(1.0, uDepthDim, depth) * twinkle * shrink * shrink;

  // In flight: uColor goes towards uFlightColor; a per-dot colour goes towards
  // white by uFlightWhite, so it keeps its hue.
  vec3 own = mix(mix(uColor, uFlightColor, aHeat), mix(aColor, vec3(1.0), aHeat * uFlightWhite), uColorMix);
  vec3 rgb = own * brightness;
  vColor = vec4(rgb, min(brightness, 1.0));
}
`;

export const POINT_FRAG = `#version 300 es
precision mediump float;

in vec4 vColor;
out vec4 fragColor;

void main() {
  // Round dot: flat core, soft edge.
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  fragColor = vColor * max(0.0, 1.0 - r2 * r2);
}
`;