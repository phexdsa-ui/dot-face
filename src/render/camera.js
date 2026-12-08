// Projection and orbit maths. No dependencies, no WebGL.
// camera.lock(true) holds the front view at the last fitted distance: orbit and
// zoom (and so drag, wheel and pinch) do nothing until lock(false).
// camera.offset { yaw, pitch, roll, distance, target } is added on top of the
// eased view every frame (follow and shake, plugins/impact.js); roll tips the
// picture about the line of sight. All zero: the view is exactly as before.
// camera.holdOrbit(true) makes one-finger drags stop turning the camera.
// Matrices are column-major Float32Array(16), ready for gl.uniformMatrix4fv.

const DEG = Math.PI / 180;
const UP = [0, 1, 0];
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// ---------- pure matrix helpers (exported for tests) ----------

export function perspective(out, fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function lookAt(out, eye, target, up) {
  // z: from target to eye (camera looks down -z)
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  // x = up × z
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  // y = z × x
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

// out = a * b. out must not be the same array as a or b.
export function multiply(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
    }
  }
  return out;
}

// ---------- orbit camera ----------

export function createCamera(options = {}) {
  const { yaw = 0, pitch = 0, distance = 3.6, target = [0, 0, 0], ...rest } = options;

  const settings = {
    fov: 35,             // vertical, degrees
    near: 0.1,
    far: 100,
    yawLimit: Infinity,  // radians either side of front
    pitchLimit: 1.4,
    minDistance: 0.5,
    maxDistance: 50,
    smoothing: 0.12,     // seconds; 0 = no easing
    ...rest,
  };

  // Write to goal; current eases towards it in update().
  const goal = { yaw, pitch, distance, target: [...target] };
  const current = { yaw, pitch, distance, target: [...target] };

  // Added after easing, so a plugin can shake or follow without fighting it.
  const offset = { yaw: 0, pitch: 0, roll: 0, distance: 0, target: [0, 0, 0] };
  const up = [0, 1, 0];

  const view = new Float32Array(16);
  const projection = new Float32Array(16);
  const viewProjection = new Float32Array(16);
  const position = new Float32Array(3);

  let width = 1;
  let height = 1;
  let focal = 1; // pixels covered by 1 world unit at distance 1

  function resize(w, h) {
    width = Math.max(1, w);
    height = Math.max(1, h);
  }

  let locked = false;
  let orbitHeld = false; // set by holdOrbit(): drags do not turn the camera
  let fitDistance = distance; // what fit() last set

  function orbit(dYaw, dPitch) {
    if (locked) return;
    goal.yaw += dYaw;
    goal.pitch += dPitch;
  }

  function zoom(factor) {
    if (locked) return;
    goal.distance *= factor;
  }

  // Sets the distance so a sphere of the given radius fits the viewport,
  // in portrait as well as landscape.
  function fit(radius = 1, margin = 1.1) {
    const halfV = (settings.fov * DEG) / 2;
    const halfH = Math.atan(Math.tan(halfV) * (width / height));
    goal.distance = (radius * margin) / Math.sin(Math.min(halfV, halfH));
    fitDistance = goal.distance;
  }

  // Locked: front view at the fitted distance, and no turning or zooming.
  // Unlocking leaves the view where it is.
  function lock(on) {
    locked = !!on;
    if (locked) { goal.yaw = 0; goal.pitch = 0; goal.distance = fitDistance; }
  }

  function limit() {
    const pitchMax = Math.min(settings.pitchLimit, 1.55); // stay off the pole
    goal.yaw = clamp(goal.yaw, -settings.yawLimit, settings.yawLimit);
    goal.pitch = clamp(goal.pitch, -pitchMax, pitchMax);
    goal.distance = clamp(goal.distance, settings.minDistance, settings.maxDistance);
  }

  const aim = [0, 0, 0];

  function rebuild() {
    const yaw = current.yaw + offset.yaw;
    const pitch = current.pitch + offset.pitch;
    const distance = current.distance + offset.distance;
    for (let i = 0; i < 3; i++) aim[i] = current.target[i] + offset.target[i];
    const cp = Math.cos(pitch);
    position[0] = aim[0] + distance * Math.sin(yaw) * cp;
    position[1] = aim[1] + distance * Math.sin(pitch);
    position[2] = aim[2] + distance * Math.cos(yaw) * cp;

    // Roll: tip the up direction about the line of sight.
    let upVec = UP;
    if (offset.roll !== 0) {
      const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch);
      const cr = Math.cos(offset.roll), sr = Math.sin(offset.roll);
      up[0] = -sy * sp * cr + cy * sr;
      up[1] = cp * cr;
      up[2] = -cy * sp * cr - sy * sr;
      upVec = up;
    }

    const fovY = settings.fov * DEG;
    lookAt(view, position, aim, upVec);
    perspective(projection, fovY, width / height, settings.near, settings.far);
    multiply(viewProjection, projection, view);
    focal = height / (2 * Math.tan(fovY / 2));
  }

  // Call once per frame, before rendering.
  function update(dt = 0) {
    limit();
    const k = settings.smoothing > 0 ? 1 - Math.exp(-dt / settings.smoothing) : 1;
    current.yaw += (goal.yaw - current.yaw) * k;
    current.pitch += (goal.pitch - current.pitch) * k;
    current.distance += (goal.distance - current.distance) * k;
    for (let i = 0; i < 3; i++) {
      current.target[i] += (goal.target[i] - current.target[i]) * k;
    }
    rebuild();
  }

  // Jump straight to the goal, without easing.
  function snap() {
    limit();
    current.yaw = goal.yaw;
    current.pitch = goal.pitch;
    current.distance = goal.distance;
    for (let i = 0; i < 3; i++) current.target[i] = goal.target[i];
    rebuild();
  }

  // World point -> out = [pixel x, pixel y, depth (-1..1), distance along view].
  // Returns false if the point is behind the camera.
  function project(out, x, y, z) {
    const m = viewProjection;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0) return false;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
    out[0] = (cx / w * 0.5 + 0.5) * width;
    out[1] = (0.5 - cy / w * 0.5) * height;
    out[2] = cz / w;
    out[3] = w;
    return true;
  }

  // Optional input: drag to orbit, wheel or pinch to zoom.
  // Returns a function that removes the listeners again.
  function attachPointer(el, { rotateSpeed = 0.005, zoomSpeed = 0.001 } = {}) {
    const pointers = new Map(); // pointerId -> { x, y }
    let pinch = 0;

    const spread = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    function down(e) {
      el.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = pointers.size === 2 ? spread() : 0;
    }

    function move(e) {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;

      if (pointers.size === 1) {
        if (!orbitHeld) orbit(-dx * rotateSpeed, dy * rotateSpeed); // the face follows the finger
      } else if (pointers.size === 2) {
        const d = spread();
        if (pinch > 0 && d > 0) zoom(pinch / d);
        pinch = d;
      }
    }

    function up(e) {
      pointers.delete(e.pointerId);
      pinch = pointers.size === 2 ? spread() : 0;
    }

    function wheel(e) {
      e.preventDefault();
      zoom(Math.exp(e.deltaY * zoomSpeed));
    }

    const oldTouchAction = el.style.touchAction;
    el.style.touchAction = 'none'; // otherwise the browser scrolls instead
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });

    return () => {
      el.style.touchAction = oldTouchAction;
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }

  rebuild(); // matrices are valid straight away

  return {
    settings, goal, current, offset,
    view, projection, viewProjection, position,
    get width() { return width; },
    get height() { return height; },
    get focal() { return focal; },
    get locked() { return locked; },
    holdOrbit(on) { orbitHeld = !!on; },
    get orbitHeld() { return orbitHeld; },
    resize, orbit, zoom, fit, lock, update, snap, project, attachPointer,
  };
}