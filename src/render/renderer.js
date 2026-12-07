// WebGL2 setup and the per-frame draw call for the dot cloud.
//
// Brightness follows the dot count: config.render.intensity is multiplied by
// countFactor(count, config.render), so many dots do not glow brighter than
// config.render.countRef of them.

import { ATTRIBUTES, UNIFORMS, POINT_VERT, POINT_FRAG } from './shaders.js';

const FACE_RADIUS = 1; // convention from camera.js: the face fits a unit sphere

const REQUIRED = [
  'background', 'color', 'flightColor', 'dotSize', 'minSize', 'maxSize',
  'flightSize', 'depthDim', 'twinkle', 'intensity', 'countRef', 'countPower',
];

// min(1, (countRef / count) ^ countPower): 1 up to countRef dots, less above.
export function countFactor(count, { countRef, countPower }) {
  return Math.min(1, (countRef / count) ** countPower);
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`[dotface] shader compile failed:\n${log}`);
  }
  return shader;
}

function link(gl, vertSource, fragSource) {
  const vert = compile(gl, gl.VERTEX_SHADER, vertSource);
  const frag = compile(gl, gl.FRAGMENT_SHADER, fragSource);
  const program = gl.createProgram();
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert); // freed together with the program
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`[dotface] program link failed:\n${log}`);
  }
  return program;
}

export function createRenderer(canvas, { config, camera, fitRadius, contextAttributes } = {}) {
  if (!camera) throw new Error('[dotface] renderer needs a camera');
  const missing = REQUIRED.filter((key) => config?.render?.[key] === undefined);
  if (missing.length) {
    throw new Error(`[dotface] config.render is missing: ${missing.join(', ')}`);
  }

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false, // points are softened in the fragment shader
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    ...contextAttributes,
  });
  if (!gl) throw new Error('[dotface] WebGL2 is not available in this browser');

  // If set, the camera distance is refitted whenever the canvas changes size.
  const fit = fitRadius ?? config.camera?.fitRadius ?? 0;

  let program = null;
  let vao = null;
  let buffers = null;
  let uniforms = null;
  let maxPointSize = 1;

  let source = null; // { count, position, fade, heat, seed, color? (Uint8Array n*3), colorDirty?, flightWhite? }
  let capacity = 0;
  let lost = false;
  let sized = false;
  let disposed = false;
  let colorUploads = 0;
  let colorStale = true; // the colour buffer needs an upload (new buffer or new source)

  function attach(buffer, location, size, type = gl.FLOAT, normalized = false) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, type, normalized, 0, 0);
  }

  // Creates all GL objects. Runs at start and again after a context restore.
  function build() {
    program = link(gl, POINT_VERT, POINT_FRAG);
    uniforms = {};
    for (const name of UNIFORMS) uniforms[name] = gl.getUniformLocation(program, name);
    maxPointSize = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];

    buffers = {
      position: gl.createBuffer(),
      fade: gl.createBuffer(),
      heat: gl.createBuffer(),
      seed: gl.createBuffer(),
      color: gl.createBuffer(),
    };
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    attach(buffers.position, ATTRIBUTES.aPosition, 3);
    attach(buffers.fade, ATTRIBUTES.aFade, 1);
    attach(buffers.heat, ATTRIBUTES.aHeat, 1);
    attach(buffers.seed, ATTRIBUTES.aSeed, 1);
    attach(buffers.color, ATTRIBUTES.aColor, 3, gl.UNSIGNED_BYTE, true);
    gl.disableVertexAttribArray(ATTRIBUTES.aColor); // enabled per frame when the source has colours
    gl.bindVertexArray(null);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE); // additive: overlapping dots glow

    sized = false;
    colorStale = true; // new buffers are empty
    if (source) allocate();
  }

  // Reserves GPU memory matching the source arrays.
  function allocate() {
    for (const key of ['fade', 'heat', 'seed']) {
      if (!(source[key]?.length >= capacity)) {
        throw new Error(`[dotface] dot source "${key}" is shorter than position / 3`);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
    gl.bufferData(gl.ARRAY_BUFFER, source.position.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.fade);
    gl.bufferData(gl.ARRAY_BUFFER, source.fade.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.heat);
    gl.bufferData(gl.ARRAY_BUFFER, source.heat.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.seed);
    gl.bufferData(gl.ARRAY_BUFFER, source.seed, gl.STATIC_DRAW);
    if (source.color) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.color);
      gl.bufferData(gl.ARRAY_BUFFER, source.color.byteLength, gl.DYNAMIC_DRAW);
    }
    colorStale = true;
  }

  // src: { count, position: Float32Array(n * 3), fade, heat, seed: Float32Array(n),
  //        color?: Uint8Array(n * 3), colorDirty?, flightWhite? }
  // The arrays are read every frame; call again only if they are replaced.
  // color is uploaded when colorDirty is set; the renderer then clears colorDirty.
  // flightWhite (0..1, read every frame): how far a dot with its own colour
  // goes towards white in flight. Without color, dots use config.render.color
  // and flightColor.
  function setSource(src) {
    if (!src?.position) throw new Error('[dotface] dot source needs a position array');
    source = src;
    capacity = Math.floor(src.position.length / 3);
    if (!lost) allocate();
  }

  // Seeds are uploaded once. Call this if they are ever re-rolled.
  function refreshSeeds() {
    if (!source || lost) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.seed);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, source.seed);
  }

  // Matches the drawing buffer to the canvas's CSS size.
  function syncSize() {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, config.render.maxPixelRatio ?? 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (sized && w === canvas.width && h === canvas.height) return false;

    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
    camera.resize(w, h);
    if (fit > 0) {
      camera.fit(fit);
      if (!sized) camera.snap(); // no zoom animation on the first frame
    }
    sized = true;
    return true;
  }

  function setUniforms(time) {
    const r = config.render;
    const d = camera.current.distance;
    gl.uniformMatrix4fv(uniforms.uViewProjection, false, camera.viewProjection);
    gl.uniform1f(uniforms.uPointScale, r.dotSize * camera.focal);
    gl.uniform1f(uniforms.uMinSize, r.minSize);
    gl.uniform1f(uniforms.uMaxSize, Math.min(r.maxSize, maxPointSize));
    gl.uniform2f(uniforms.uDepth, d - FACE_RADIUS, d + FACE_RADIUS);
    gl.uniform1f(uniforms.uDepthDim, r.depthDim);
    gl.uniform3fv(uniforms.uColor, r.color);
    gl.uniform1f(uniforms.uColorMix, source.color ? 1 : 0);
    gl.uniform3fv(uniforms.uFlightColor, r.flightColor);
    gl.uniform1f(uniforms.uFlightWhite, source.flightWhite ?? 0);
    gl.uniform1f(uniforms.uFlightSize, r.flightSize);
    gl.uniform1f(uniforms.uIntensity, r.intensity * countFactor(source.count, r));
    gl.uniform1f(uniforms.uTwinkle, r.twinkle);
    gl.uniform1f(uniforms.uTime, time % 3600); // keeps float precision in the shader
  }

  function upload(n) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, source.position, 0, n * 3);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.fade);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, source.fade, 0, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.heat);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, source.heat, 0, n);
    if (source.color && (source.colorDirty || colorStale)) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.color);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, source.color, 0, n * 3);
      source.colorDirty = false;
      colorStale = false;
      colorUploads++;
    }
  }

  // One frame: resize if needed, move the camera, draw.
  function render(dt = 0, time = 0) {
    if (lost || disposed) return;
    syncSize();
    camera.update(dt);

    // backgroundAlpha < 1 lets the page show through, e.g. a camera picture.
    // It needs the canvas made with contextAttributes { alpha: true }.
    const bg = config.render.background;
    const a = config.render.backgroundAlpha ?? 1;
    gl.clearColor(bg[0] * a, bg[1] * a, bg[2] * a, a);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (!source) return;
    const n = Math.min(source.count, capacity);
    if (n <= 0) return;

    gl.useProgram(program);
    setUniforms(time);
    upload(n);
    gl.bindVertexArray(vao);
    if (source.color) gl.enableVertexAttribArray(ATTRIBUTES.aColor);
    else gl.disableVertexAttribArray(ATTRIBUTES.aColor);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.bindVertexArray(null);
  }

  // Mobile browsers may drop the GL context when the tab is in the background.
  function onLost(e) {
    e.preventDefault(); // tells the browser we want it back
    lost = true;
  }
  function onRestored() {
    lost = false;
    build();
  }
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  function dispose() {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    if (lost) return;
    for (const buffer of Object.values(buffers)) gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    gl.deleteProgram(program);
  }

  // Register with core.use(renderer.system) to draw in the render phase.
  const system = {
    name: 'renderer',
    init(ctx) {
      this.ctx = ctx;
    },
    render(dt) {
      // Picks up the dot field once it has been provided to the core.
      if (!source && this.ctx.dots) setSource(this.ctx.dots);
      render(dt, this.ctx.time.now);
    },
    dispose() {
      dispose();
    },
  };

  build();

  return {
    gl, canvas, camera, system,
    setSource, refreshSeeds, render, dispose,
    get lost() { return lost; },
    get colorUploads() { return colorUploads; }, // times the colour buffer was uploaded
  };
}