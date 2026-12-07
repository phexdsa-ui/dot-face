# Person Face Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From one camera frame of a face, the dot face takes that person's colours (step 1) and proportions (step 2), and still sings.

**Architecture:** About 40 anchors pair places on the face map with MediaPipe landmarks. A similarity fit lays the person's anchors onto the built-in face; what remains per anchor is that person's difference. One interpolator over the face map turns anchor values into a smooth field, used for the 3D offset (shape) and for "where in the picture is this map position" (colour). Colours are baked once into a small map; each dot takes its colour at spawn. The surface adds the offset, so the rig and all expressions stay as they are.

**Tech Stack:** Plain ES modules in the browser, WebGL2, no build step, no dependencies. MediaPipe Face Landmarker as already loaded by `src/plugins/facetrack.js`. Checks live in test pages (`test-*.html`) listed in `tests.js`.

**Spec:** `docs/superpowers/specs/2026-12-07-person-face-design.md`. Step 3 of the spec (film, upload, head turn) is not in this plan; it gets its own design.

## Global Constraints

- No picture, landmark or colour leaves the device: no `fetch`, no upload, no storage in any file of this plan.
- No new dependency, no build step. Browser ES modules only.
- `LAYOUT`, `HEAD_FORM`, `RELIEF`, the curves, masks and deformers are not changed.
- The jaw hinge and the neck pivot stay where they are.
- All tunable numbers live in `src/config.js` under `person`; modules read them from the config they are given.
- Identifiers use `color` (as `uColor`, `config.render.color` do); prose and comments may say colour.
- Every source file starts with a comment block saying what it does and how to call it, like its neighbours.
- Checks go into `test-person.html` with the page pattern: `check(label, ok)`, lines into `<pre id="out">`, last line `N checks, all passed` or `K of N checks FAILED`.
- Branch `feature/person-face`. Before each commit read `git status --short` and stage by name. No push without Phex's OK.
- Exact page texts (refusal reasons, button labels) are given in Tasks 4 and 6; use them verbatim.

## Running the checks

```bash
cd ~/Development/dot-face
python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 &
C=$(ls ~/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell)
run() { $C --no-sandbox --enable-unsafe-swiftshader --window-size=1000,700 \
  --virtual-time-budget=8000 --dump-dom http://127.0.0.1:8765/$1 2>/dev/null \
  | grep -E "^(FAIL|ok  )|checks, all passed|checks FAILED|^ERROR"; }
run test-person.html
```

"Passes" means: no line starting with `FAIL` or `ERROR`, and a last line `N checks, all passed`. Stop the server with `kill %1` when done.

## Review Focus

Inputs the spec implies but does not spell out. Each has its test in the task named.

1. "Make me the singer" pressed with the camera stopped or no face in view: the status says why, nothing throws, the face stays as it was (Task 6).
2. A landmark list that is too short or misses an anchor's index (a model without iris points gives 468, not 478): refused with `no face found`, never `NaN` in a dot (Task 2).
3. A picture of size zero (video not ready): refused, no exception (Task 4).
4. A face partly outside the picture: cells that fall outside take the nearest seen colour; no black holes (Task 3).
5. WebGL context lost and restored while a person is set: the dots keep the person's colours (Task 5).

---

## File structure

| File | Responsibility |
|------|----------------|
| `src/face/person/anchors.js` (new) | Data: the anchor table. |
| `src/face/person/interp.js` (new) | Smooth field over the face map from values at points. |
| `src/face/person/fit.js` (new) | Landmarks to similarity fit, differences, turn. |
| `src/face/person/bake.js` (new) | Picture to colour map; brightness and tint rules. |
| `src/face/person/person.js` (new) | Gate plus assembly: `createPerson`. |
| `src/plugins/person.js` (new) | Commands, capture from the camera, hands the person to field and rig. |
| `src/config.js` | `person` block. |
| `src/dots/store.js`, `src/dots/field.js` | Per-dot colour, `setPerson`. |
| `src/render/shaders.js`, `src/render/renderer.js` | `aColor` attribute. |
| `src/face/rig/surface.js`, `src/face/rig.js` | Optional personal offset. |
| `src/plugins/facetrack.js` | `scores` in `facetrack:frame`. |
| `src/plugins/camview.js` | Rebinds its eye points on `person:changed`. |
| `test-person.html` (new), `tests.js`, `test-sing.html` | Checks; the button. |

---

### Task 1: Config, anchors and interpolator

**Files:**
- Modify: `src/config.js` (add `person` to `DEFAULTS`, after `render`)
- Create: `src/face/person/anchors.js`, `src/face/person/interp.js`
- Create: `test-person.html`; Modify: `tests.js` (entry at the top of `TESTS`)

**Interfaces:**
- Produces:
  - `config.person = { shape: 1, depth: 0.5, limit: 0.12, reach: 0.35, mapSize: 96, maxTurn: 0.2, maxJawOpen: 0.25, maxSmile: 0.4, countdown: 3, retry: 5 }`. `limit` in head units, `reach` in map units, `maxTurn` in radians, `countdown` and `retry` in seconds. Starting values; tune in Task 8.
  - `ANCHORS`: array of `{ name, u, v, landmark }`. `u, v` from `LAYOUT`, `u` signed (both halves listed, midline points once). `landmark` is the MediaPipe Face Mesh index of the same place. Names are camelCase with `L`/`R` for the viewer's left and right (`u < 0` / `u > 0`); later checks use `noseTip` and `jawCornerR`. About 40 entries: eye inner/outer corners, brow inner/peak/outer, nose top/tip/base/wings, mouth corners, upper lip dip, lower lip edge, chin point, jaw mid/corner, cheekbone, temple.
  - `createInterp(points, values, width, { reach })`: `points` Float32Array of `n * 2` (u, v), `values` Float32Array of `n * width`. Returns `at(out, u, v)` writing `width` numbers. It equals the given values at the points and goes to 0 far from all points (farther than about `3 * reach`).

- [ ] **Step 1: Create `test-person.html` with the page skeleton and the failing checks**

Copy the head of `test-lipsync.html` (doctype, `test-errors.js`, `#out` style, canvas not needed yet). Checks:

```js
import { ANCHORS } from './src/face/person/anchors.js';
import { createInterp } from './src/face/person/interp.js';
import { createConfig } from './src/config.js';

const cfg = createConfig().person;
check('anchors: about 40, each with a landmark index', ANCHORS.length >= 34 && ANCHORS.length <= 48
  && ANCHORS.every((a) => Number.isInteger(a.landmark) && a.landmark >= 0 && a.landmark < 478));
check('anchors: both halves of the face', ANCHORS.some((a) => a.u < -0.1) && ANCHORS.some((a) => a.u > 0.1));
check('anchors: no landmark used twice', new Set(ANCHORS.map((a) => a.landmark)).size === ANCHORS.length);

const pts = new Float32Array(ANCHORS.flatMap((a) => [a.u, a.v]));
const vals = new Float32Array(ANCHORS.flatMap((a, i) => [i * 0.01, -i * 0.02, 0.5]));
const at = createInterp(pts, vals, 3, { reach: cfg.reach });
const o = [0, 0, 0];
check('interp: passes through every point', ANCHORS.every((a, i) => {
  at(o, a.u, a.v);
  return near(o[0], i * 0.01, 1e-3) && near(o[1], -i * 0.02, 1e-3) && near(o[2], 0.5, 1e-3);
}));
at(o, 5, 5);
check('interp: nothing far from all points', Math.hypot(o[0], o[1], o[2]) < 1e-3);
at(o, 0.3, 0.1); const p = [...o]; at(o, 0.301, 0.1);
check('interp: smooth, no jump between neighbours', Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) < 0.01);
```

`near(x, y, eps)` as in `test-sing.html`.

- [ ] **Step 2: Add the `tests.js` entry and run; expect failure**

`{ file: 'test-person.html', title: 'Person face', group: 'plugins', about: 'The dots take a person\'s colours and shape from one camera picture' }` at the top of `TESTS`.
Run: `run test-person.html`. Expected: `ERROR` (module not found).

- [ ] **Step 3: Add the `person` block to `src/config.js`** with a comment per value.

- [ ] **Step 4: Write `src/face/person/anchors.js`**

Data only. Take `u, v` from `LAYOUT` (import it; mirror with `-u`). Take landmark indices from the MediaPipe Face Mesh map; `camview.js` already uses eye corners `33, 133, 362, 263` and `FACE_OVAL`.

- [ ] **Step 5: Write `createInterp` in `src/face/person/interp.js`**

Gaussian radial basis functions with width `reach`, weights from solving the `n x n` system once at creation (plain Gaussian elimination with pivoting; n is about 40). Distances on the map use `LAYOUT.aspect` for `u`.

- [ ] **Step 6: Run; expect 6 checks, all passed**

- [ ] **Step 7: Commit**

```bash
git add src/config.js src/face/person/anchors.js src/face/person/interp.js test-person.html tests.js
git commit -m "Person face: anchors and the interpolator over the face map"
```

---

### Task 2: Fit

**Files:**
- Create: `src/face/person/fit.js`
- Test: `test-person.html`

**Interfaces:**
- Consumes: `ANCHORS`, `SURFACE` from `src/face/rig/surface.js` (`SURFACE.neutral(out, u, v)` gives world units; `SURFACE.scale` is world units per head unit).
- Produces: `fitAnchors(landmarks, { width, height, mirror = false, limit, surface = SURFACE, anchors = ANCHORS })`:
  - `landmarks`: array of `{ x, y, z }`, MediaPipe normalised (x, y in 0..1 of the picture, y down, z in units of the picture width, smaller is nearer).
  - Returns `null` if `landmarks` is missing, an anchor's index is beyond its length, any used value is not finite, or `width`/`height` is not above 0.
  - Else `{ diff, turn, toPicture }`:
    - `diff`: Float32Array `n * 3`, person minus built-in at each anchor, in head units, head axes (+x viewer's right, +y up, +z towards the viewer), each vector cut to length `limit`.
    - `turn`: `{ yaw, pitch, roll }` in radians, the rotation the fit removed.
    - `toPicture(out, x, y, z)`: a world point of the built-in face to picture pixels `[px, py]` (inverse of the fit; with `mirror` the x flip is undone too).

Picture to head axes before fitting: `X = (mirror ? 1 - x : x) * width`, `Y = -y * height`, `Z = -z * width`.

- [ ] **Step 1: Add the helper and the failing checks**

Helper in the test page: `fakeLandmarks(move, { width = 640, height = 480, scale = 200, roll = 0, yaw = 0, mirror = false } = {})` returns 478 landmarks, all at the picture centre except the anchors: anchor `i` sits at `SURFACE.neutral(u, v) + move(anchor, i)` (world units), then turned by `yaw` and `roll`, scaled by `scale` pixels per world unit, centred in the picture, and written back as normalised `{ x, y, z }` (inverse of the conversion above).

```js
const none = () => [0, 0, 0];
const wide = (a) => [Math.sign(a.u) * 0.03, 0, 0];           // a wider face
const S = SURFACE.scale;
const opt = { width: 640, height: 480, limit: cfg.limit };

let f = fitAnchors(fakeLandmarks(none), opt);
check('fit: the built-in face has no differences', f.diff.every((d) => Math.abs(d) < 1e-3));
check('fit: ...and no turn', Math.abs(f.turn.yaw) < 1e-3 && Math.abs(f.turn.roll) < 1e-3);

f = fitAnchors(fakeLandmarks(wide), opt);
const g = fitAnchors(fakeLandmarks(wide, { scale: 120, roll: 0.1 }), opt);
check('fit: a tilted, smaller copy gives the same differences', f.diff.every((d, i) => near(d, g.diff[i], 2e-3)));
check('fit: ...and reports the tilt', near(Math.abs(g.turn.roll), 0.1, 0.01));
const iR = ANCHORS.findIndex((a) => a.u > 0.3), iL = ANCHORS.findIndex((a) => a.u < -0.3);
check('fit: a wider face moves the sides apart', f.diff[iR * 3] > 0.005 && f.diff[iL * 3] < -0.005);

f = fitAnchors(fakeLandmarks(() => [0, 0, 0], { yaw: 0.4 }), opt);
check('fit: a turned head is reported as yaw', near(Math.abs(f.turn.yaw), 0.4, 0.03));

f = fitAnchors(fakeLandmarks((a, i) => (i === 3 ? [2, 0, 0] : [0, 0, 0])), opt);
check('fit: one wild landmark is cut to the limit',
  Math.hypot(f.diff[9], f.diff[10], f.diff[11]) <= cfg.limit + 1e-6);

const px = [0, 0]; const w = [0, 0, 0];
f = fitAnchors(fakeLandmarks(none), opt);
SURFACE.neutral(w, 0, 0);
f.toPicture(px, w[0], w[1], w[2]);
check('fit: toPicture puts the face middle near the picture middle', near(px[0], 320, 40) && near(px[1], 240, 80));

check('fit: a list without iris points (468) is refused when an anchor needs them, never NaN', (() => {
  const r = fitAnchors(fakeLandmarks(none).slice(0, 468), opt);
  return r === null || r.diff.every(Number.isFinite);
})());
check('fit: no landmarks, or a picture of size zero, is refused',
  fitAnchors(null, opt) === null && fitAnchors(fakeLandmarks(none), { ...opt, width: 0 }) === null);
```

- [ ] **Step 2: Run; expect `ERROR` (fit.js missing)**

- [ ] **Step 3: Write `fitAnchors`**

Least-squares similarity in 3D (Horn's quaternion method or Umeyama; write the small eigen or SVD step by hand, power iteration on the 4 x 4 matrix is enough). Fit person to built-in, apply it, subtract, divide by `surface.scale`, cut to `limit`. `turn` from the rotation matrix with the same angle order as `poseFromMatrix` in `src/plugins/facetrack.js`.

- [ ] **Step 4: Run; expect all checks passed**

- [ ] **Step 5: Commit**

```bash
git add src/face/person/fit.js test-person.html
git commit -m "Person face: fit landmarks to the built-in face"
```

---

### Task 3: Colour map

**Files:**
- Create: `src/face/person/bake.js`
- Test: `test-person.html`

**Interfaces:**
- Consumes: `fitAnchors(...).toPicture`, `createInterp`, `SURFACE`, `SKIN` from `src/face/regions.js`.
- Produces: `bakeColors(image, { toPicture, residual, size, base, surface = SURFACE })`:
  - `image`: `{ width, height, data }` as an `ImageData` (RGBA bytes).
  - `residual(out, u, v)`: the person's offset at a map position in head units (the shape interpolator from Task 4), so colours are read where the person's features really are. May be `null`.
  - `size`: cells per side (`config.person.mapSize`). The map covers `u` in `-1.15..1.15`, `v` in `-1..1`.
  - `base`: the built-in dot colour `[r, g, b]` (`config.render.color`).
  - Returns `colorAt(out, u, v, feature = SKIN)` writing r, g, b in 0..1.

Rules, from the spec:
- A cell whose picture position is outside the picture, or whose surface normal points away from the camera, takes the colour of the nearest cell that was seen.
- Skin: the picture's colour, scaled by one gain for the whole face so the mean skin luminance equals the luminance of `base`. Results are clamped to 0..1.
- Features (`feature !== SKIN`): tint only. The colour is scaled so its luminance equals the luminance of `base`; a colour too dark to carry a tint (luminance under 0.02) becomes `base`.
- Luminance: `0.2126 r + 0.7152 g + 0.0722 b`.

- [ ] **Step 1: Add the helper and the failing checks**

Helper `patchPicture(colourOf)`: a 640 x 480 `ImageData` where pixel `(px, py)` has `colourOf(px, py)`. Use `fitAnchors(fakeLandmarks(none), opt)` for `toPicture`.

```js
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const base = createConfig().render.color;
const bake = (colourOf, fit = fitAnchors(fakeLandmarks(none), opt)) =>
  bakeColors(patchPicture(colourOf), { toPicture: fit.toPicture, residual: null, size: cfg.mapSize, base });
const c = [0, 0, 0];

// Left half of the picture red, right half green.
let colorAt = bake((px) => (px < 320 ? [200, 40, 40] : [40, 200, 40]));
colorAt(c, -0.3, 0); const left = [...c]; colorAt(c, 0.3, 0);
check('colour: picture left lands on the viewer\'s left of the face', left[0] > left[1] && c[1] > c[0]);

const flipped = fitAnchors(fakeLandmarks(none, { mirror: true }), { ...opt, mirror: true });
colorAt = bake((px) => (px < 320 ? [200, 40, 40] : [40, 200, 40]), flipped);
colorAt(c, -0.3, 0);
check('colour: with mirror on, picture left lands on the viewer\'s right', c[1] > c[0]);

// Skin brightness is brought to the built-in level, for dark and light skin.
for (const [name, rgb] of [['dark', [60, 40, 30]], ['light', [240, 210, 190]]]) {
  colorAt = bake(() => rgb);
  colorAt(c, 0.2, -0.2);
  check(`colour: ${name} skin is as bright as the built-in face`, near(lum(c), lum(base), 0.05));
  check(`colour: ${name} skin keeps its tint (more red than blue)`, c[0] > c[2]);
}

// Light and shadow on the skin are kept.
colorAt = bake((px, py) => (py < 240 ? [200, 160, 140] : [100, 80, 70]));
colorAt(c, 0.2, 0.4); const top = lum(c); colorAt(c, 0.2, -0.6);
check('colour: shadow on the skin stays darker than light', top > lum(c) * 1.3);

// Features take the tint and keep their brightness.
colorAt = bake(() => [150, 30, 30]);
colorAt(c, 0, -0.58, FEATURE_ID.upperLipSeam);
check('colour: a lip dot takes the tint', c[0] > 2 * c[1]);
check('colour: ...at the built-in brightness', near(lum(c), lum(base), 0.05));
colorAt = bake(() => [0, 0, 0]);
colorAt(c, 0.235, 0.035, FEATURE_ID.irisR);
check('colour: a feature dot over black is as bright as on the built-in face', near(lum(c), lum(base), 0.02));

// A face partly outside the picture: no black holes.
const off = fitAnchors(fakeLandmarks(none, { scale: 600 }), opt);
colorAt = bake(() => [200, 160, 140], off);
colorAt(c, 0.6, -0.8);
check('colour: cells outside the picture take the nearest seen colour', lum(c) > 0.05 && c.every(Number.isFinite));
```

- [ ] **Step 2: Run; expect `ERROR` (bake.js missing)**

- [ ] **Step 3: Write `bakeColors`**

Fill a `size x size x 3` Float32Array once: per cell, `surface.neutral`, add `residual * surface.scale` when given, `toPicture`, read the nearest pixel. Then fill unseen cells from the nearest seen one (a few passes of neighbour spreading is enough). Compute the one skin gain over seen cells. `colorAt` reads the cell (nearest is enough) and applies the skin or the feature rule.

- [ ] **Step 4: Run; expect all checks passed**

- [ ] **Step 5: Commit**

```bash
git add src/face/person/bake.js test-person.html
git commit -m "Person face: bake a picture into a colour map over the face"
```

---

### Task 4: Gate and `createPerson`

**Files:**
- Create: `src/face/person/person.js`
- Test: `test-person.html`

**Interfaces:**
- Consumes: `fitAnchors`, `createInterp`, `bakeColors`, `ANCHORS`.
- Produces: `createPerson({ landmarks, image, mirror = false, scores = null }, config)` returning
  - `{ ok: false, reason }` with exactly one of these reasons, checked in this order:
    - `'no face found'` (fit is `null`, or `image` missing or of size zero)
    - `'look straight at the camera'` (any of `|yaw|`, `|pitch|`, `|roll|` above `config.person.maxTurn`)
    - `'close your mouth'` (`scores.jawOpen > maxJawOpen`)
    - `'relax your face'` (mean of `scores.mouthSmileLeft` and `mouthSmileRight` above `maxSmile`)
  - or `{ ok: true, person }` with `person = { anchors, offset(out, u, v), colorAt(out, u, v, feature) }`.
    - `offset` in head units: the interpolated `diff`, x and y times `config.person.shape`, z times `config.person.depth`.
    - Without `scores` only the turn is judged.

- [ ] **Step 1: Add the failing checks**

```js
const config = createConfig();
const pic = patchPicture(() => [200, 160, 140]);
const make = (lm, extra = {}) => createPerson({ landmarks: lm, image: pic, ...extra }, config);

// One anchor moved alone. (A move shared by all anchors is taken up by the
// fit as shift or scale and leaves no difference.)
const side = ANCHORS.find((a) => a.name === 'jawCornerR');
const tip = ANCHORS.find((a) => a.name === 'noseTip');
const only = (anchor, move) => (a) => (a === anchor ? move : [0, 0, 0]);
let r = make(fakeLandmarks(only(side, [0.03, 0, 0])));
check('person: a straight, neutral face is taken', r.ok === true);
const d = [0, 0, 0];
r.person.offset(d, side.u, side.v);
check('person: the offset at an anchor is its difference', near(d[0], 0.03 / S, 4e-3));
r.person.offset(d, 0, 3);
check('person: no offset far from the face', Math.hypot(...d) < 1e-3);

const deep = make(fakeLandmarks(only(tip, [0, 0, 0.05])));
deep.person.offset(d, tip.u, tip.v);
check('person: depth is taken at half strength', near(d[2], 0.5 * 0.05 / S, 4e-3));

check('person: a turned face is refused', make(fakeLandmarks(none, { yaw: 0.4 })).reason === 'look straight at the camera');
check('person: an open mouth is refused', make(fakeLandmarks(none), { scores: { jawOpen: 0.6 } }).reason === 'close your mouth');
check('person: a smile is refused',
  make(fakeLandmarks(none), { scores: { mouthSmileLeft: 0.7, mouthSmileRight: 0.7 } }).reason === 'relax your face');
check('person: a slight resting smile is let through',
  make(fakeLandmarks(none), { scores: { jawOpen: 0.05, mouthSmileLeft: 0.2, mouthSmileRight: 0.2 } }).ok);
check('person: no landmarks is refused', make(null).reason === 'no face found');
check('person: a picture of size zero is refused',
  createPerson({ landmarks: fakeLandmarks(none), image: { width: 0, height: 0, data: new Uint8ClampedArray(0) } }, config)
    .reason === 'no face found');
```

- [ ] **Step 2: Run; expect `ERROR` (person.js missing)**

- [ ] **Step 3: Write `createPerson`**

Fit with `width`/`height` from `image`, judge, build the offset interpolator over `diff` (width 3), bake with `residual` = that interpolator and `base` = `config.render.color`.

- [ ] **Step 4: Run; expect all checks passed**

- [ ] **Step 5: Commit**

```bash
git add src/face/person/person.js test-person.html
git commit -m "Person face: judge a capture and build the person"
```

---

### Task 5: A colour per dot

**Files:**
- Modify: `src/dots/store.js`, `src/dots/field.js`, `src/render/shaders.js`, `src/render/renderer.js`
- Test: `test-person.html`; also run `test-renderer.html`, `test-shaders.html`, `test-field.html`

**Interfaces:**
- Consumes: `person.colorAt(out, u, v, feature)`; `neutralUV(out, feature, a, b)` from `src/face/regions.js`.
- Produces:
  - `dots.color`: `Uint8Array(capacity * 3)`, r, g, b in 0..255. `dots.colorDirty`: boolean, set whenever `color` changed.
  - `field.setPerson(person | null)`: remembers the person, calls `wipe()`. From then on `assign(i)` writes the dot's colour: `person.colorAt` at the dot's neutral map position and feature, or `config.render.color` without a person. `field.person` reads it back.
  - Shader attribute `aColor` (location 4, vec3, normalised bytes) and uniform `uColorMix`: `rgb = mix(mix(uColor, aColor, uColorMix), uFlightColor, aHeat) * brightness`.
  - Renderer: a source with a `color` array gets `uColorMix = 1` and the array uploaded when `colorDirty` is set (then cleared) and after every `build()` (context restore). A source without `color` gets `uColorMix = 0` and the attribute array disabled, so existing pages draw as before.

- [ ] **Step 1: Add the failing checks**

```js
const rig5 = createRig();
const cfg5 = createConfig({ seed: 5, dots: { count: 2000, intro: 'instant' } });
const core5 = createCore({ config: cfg5, schema: PARAMS });
const field = createField({ config: cfg5, rig: rig5, rng: core5.rng.fork('dots') });
const rgbOf = (i) => [field.color[i * 3], field.color[i * 3 + 1], field.color[i * 3 + 2]];
const baseBytes = cfg5.render.color.map((x) => Math.round(x * 255));
check('dots: without a person every dot has the built-in colour',
  rgbOf(0).every((x, k) => x === baseBytes[k]) && rgbOf(1999).every((x, k) => x === baseBytes[k]));

const red = { anchors: [], offset: (o) => { o[0] = o[1] = o[2] = 0; },
  colorAt: (o, u, v, feature) => { o[0] = 1; o[1] = feature ? 0.5 : 0; o[2] = 0; } };
field.setPerson(red);
for (let i = 0; i < 600; i++) field.step(1 / 60, core5.ctx.params); // long enough for every dot to respawn
const skin = [...Array(2000).keys()].find((i) => field.feature[i] === 0 && field.state[i] === 3);
const curve = [...Array(2000).keys()].find((i) => field.feature[i] !== 0 && field.state[i] === 3);
check('dots: with a person a skin dot has its colour', rgbOf(skin).join() === '255,0,0');
check('dots: ...and a feature dot is asked with its feature', rgbOf(curve).join() === '255,128,0');
check('dots: a change marks the colours for upload', field.colorDirty === true);

field.setPerson(null);
for (let i = 0; i < 600; i++) field.step(1 / 60, core5.ctx.params);
check('dots: reset gives the built-in colour back',
  [...Array(2000).keys()].filter((i) => field.state[i] === 3).every((i) => rgbOf(i).every((x, k) => x === baseBytes[k])));
```

Context restore, with a real renderer on a small canvas:

```js
const cv = document.createElement('canvas'); cv.width = cv.height = 64;
const ren = createRenderer(cv, { config: cfg5, camera: createCamera({ fov: cfg5.render.fov }), fitRadius: 1 });
ren.setSource(field);
const gl = cv.getContext('webgl2');
const ext = gl.getExtension('WEBGL_lose_context');
field.colorDirty = false;
ext.loseContext(); await wait(50); ext.restoreContext(); await wait(50);
check('renderer: after a context restore the colours are uploaded again', ren.stats?.colorUploads >= 2);
```

Add `colorUploads` to whatever stats object the renderer already exposes (see `test-renderer.html` for how the page reads renderer state; if there is none, expose `renderer.colorUploads`) and adjust the check to it. Skip this one check with an `ok   (skipped: no WEBGL_lose_context)` line when the extension is missing.

- [ ] **Step 2: Run; expect FAIL lines for the new checks**

- [ ] **Step 3: Store and field**

`store.js`: add `color` and `colorDirty` under "Read by the renderer". `field.js`: `setPerson`, colour writing at the end of `assign(i)`, initial fill with the built-in colour, export `setPerson` and a `person` getter in the returned object.

- [ ] **Step 4: Shader and renderer**

`shaders.js`: `aColor: 4` in `ATTRIBUTES`, `'uColorMix'` in `UNIFORMS`, the mix line above. `renderer.js`: buffer, `gl.vertexAttribPointer(location, 3, gl.UNSIGNED_BYTE, true, 0, 0)`, upload rule from Interfaces; `allocate()` must not throw for a source without `color`.

- [ ] **Step 5: Run all four pages; expect all passed**

```bash
for p in test-person test-renderer test-shaders test-field; do echo "== $p"; run $p.html | tail -3; done
```

- [ ] **Step 6: Commit**

```bash
git add src/dots/store.js src/dots/field.js src/render/shaders.js src/render/renderer.js test-person.html
git commit -m "Dots carry their own colour; the field takes a person"
```

---

### Task 6: Plugin, capture and the Sing along button (step 1 complete)

**Files:**
- Create: `src/plugins/person.js`
- Modify: `src/plugins/facetrack.js:295` (add `scores: this.raw.blend` to `facetrack:frame`; document it in the file header)
- Modify: `test-sing.html` (button, wiring), `test-person.html` (plugin checks and a live part)

**Interfaces:**
- Consumes: `createPerson`, `ctx.dots.setPerson`, `ctx.config.person`, events `facetrack:frame { landmarks, mirror, video, scores }`, `facetrack:status { state }`.
- Produces: plugin `person` (default export, `name: 'person'`), needs `dots` in the context.
  - Option `grab(video)`: returns an `ImageData` of the current frame (default: draw the video to a scratch canvas of `videoWidth x videoHeight`; returns `null` when the video has no size).
  - Commands:
    - `person:capture`: for up to `config.person.retry` seconds, tries each new `facetrack:frame`. First usable one is set.
    - `person:set { landmarks, image, mirror, scores }`: one try, from any source.
    - `person:reset`.
  - Announcements:
    - `person:status { state, reason }` with `state` one of `'waiting'`, `'refused'`, `'set'`, `'none'`. `refused` carries the reason from `createPerson`. During `person:capture` a `refused` is announced on each change of reason; when the time is up the last one stands and the state returns to what it was before.
    - `person:changed { person }` (`person` is `null` after a reset) after the field has it.
  - Extra reasons from the plugin itself: `'start the camera first'` (capture while facetrack is not `running`), `'no face found'` (no frame with landmarks arrived).
  - After a successful `person:capture` it emits `facetrack:calibrate`. Not after `person:set`.

- [ ] **Step 1: Add the failing plugin checks**

A core with `expression`, a fake `dots` object `{ setPerson(p) { this.person = p; } }` provided as `dots`, and the plugin with `grab: () => pic`.

```js
const seen = [];
core6.events.on('person:status', (e) => seen.push(e.state + (e.reason ? `: ${e.reason}` : '')));
let calibrated = 0;
core6.events.on('facetrack:calibrate', () => calibrated++);
const frame = (lm, scores = {}) => core6.events.emit('facetrack:frame', { landmarks: lm, mirror: false, video: {}, scores });

core6.events.emit('person:capture');
check('plugin: capture with the camera stopped says so, and nothing changes',
  seen.at(-1) === 'refused: start the camera first' && fake.person === undefined);

core6.events.emit('facetrack:status', { state: 'running' });
core6.events.emit('person:capture');
check('plugin: capture waits for a frame', seen.at(-1) === 'waiting');
frame(fakeLandmarks(none, { yaw: 0.4 }));
check('plugin: a turned face is refused with the reason', seen.at(-1) === 'refused: look straight at the camera');
frame(fakeLandmarks(wide));
check('plugin: the next usable frame is taken', seen.at(-1) === 'set' && fake.person?.colorAt);
check('plugin: ...and becomes the resting face', calibrated === 1);
frame(fakeLandmarks(none));
check('plugin: later frames change nothing', seen.at(-1) === 'set');

core6.events.emit('person:reset');
check('plugin: reset clears the person', fake.person === null && seen.at(-1) === 'none');

core6.events.emit('person:capture');
for (let i = 0; i < 6 * 60; i++) core6.tick(1 / 60);
check('plugin: no face within the time is reported, and waiting ends', seen.at(-1) === 'refused: no face found');
frame(fakeLandmarks(wide));
check('plugin: a frame after the time is up is not taken', fake.person === null);

core6.events.emit('person:set', { landmarks: fakeLandmarks(wide), image: pic, mirror: false });
check('plugin: set takes a face from any source, without calibrating', fake.person?.offset && calibrated === 1);
```

- [ ] **Step 2: Run; expect `ERROR` (plugin missing)**

- [ ] **Step 3: Write `src/plugins/person.js`** and add `scores` to `facetrack:frame`.

The retry clock runs in the plugin's `update(dt)`.

- [ ] **Step 4: Run `test-person.html` and `test-facetrack.html`; expect all passed**

- [ ] **Step 5: The button on `test-sing.html`**

- In the first `.row` after `Start camera`: `<button id="me">Make me the singer</button>`.
- `core.use(person)` after `core.use(dots.system)`.
- Click with no person: count down `config.person.countdown` seconds in the status line (`hold still, look straight: 3`, `2`, `1`), then `person:capture`.
- `person:status`: `refused` shows the reason in the status line; `set` turns the button text to `Generic face`; `none` turns it back to `Make me the singer`.
- Click with a person set: `person:reset`.
- The status line gets the hint `hold the phone at arm's length` during the countdown on screens narrower than 600 px.
- The page's existing status text is rebuilt by `applyMouth()`; keep a `note` string that `applyMouth()` appends, so the reason is not overwritten by the next camera status.

- [ ] **Step 6: A live part on `test-person.html`**

Below the checks, like `test-facetrack.html`'s live part: canvas, bar with `Start camera`, `Make me the singer`, `View`, the dot slider. This is the page for trying it by hand.

- [ ] **Step 7: Run `test-person.html`, `test-sing.html`, `test-facetrack.html`; expect all passed**

- [ ] **Step 8: Commit**

```bash
git add src/plugins/person.js src/plugins/facetrack.js test-person.html test-sing.html
git commit -m "Person plugin: capture from the camera; Make me the singer on the sing-along page"
```

---

### Task 7: Shape (step 2 complete)

**Files:**
- Modify: `src/face/rig/surface.js`, `src/face/rig.js`, `src/dots/field.js`, `src/plugins/camview.js`
- Test: `test-person.html`; also run `test-rig.html`, `test-surface.html`, `test-jaw.html`, `test-mouth.html`, `test-facetrack.html`, `test-sing.html`

**Interfaces:**
- Consumes: `person.offset(out, u, v)` in head units.
- Produces:
  - `surface.setOffset(fn | null)`: when set, `place(out, u, v, h, o)` adds `fn(u, v) * surface.scale` to the point. `neutral` goes through `place`, so it follows.
  - `rig.setOffset(fn | null)`: passes it to the rig's own surface (not to the shared `SURFACE` export).
  - `field.setPerson(person)` now also calls `rig.setOffset(person?.offset ?? null)` before the wipe.
  - `camview.js` rebinds its two eye points on `person:changed` (move the binding in `init` into a method and call it from both places).

- [ ] **Step 1: Add the failing checks**

```js
const rig7 = createRig();
const SIZE7 = rig7.recordSize;
const rec = new Float32Array(SIZE7 * 2), home = new Float32Array(6);
const at7 = (feature, a, b, k = 0) => { rig7.bind(rec, k * SIZE7, feature, a, b); };
const pose7 = (params) => { rig7.pose({ ...P0, ...params }); rig7.placeAll(home, rec, 2); };
// P0: every parameter of PARAMS at its default.

const sideA = side; // jawCornerR, from the Task 4 checks
const person7 = createPerson({ landmarks: fakeLandmarks(only(sideA, [0.03, 0, 0])), image: pic }, config).person;
at7(SKIN, sideA.u, sideA.v); pose7({});
const before = home[0];
rig7.setOffset(person7.offset);
at7(SKIN, sideA.u, sideA.v); pose7({});
check('shape: a dot at an anchor moves by the person\'s difference', near(home[0] - before, 0.03, 4e-3));

// The mouth still works on a person's face.
const gap = (jawOpen) => {
  at7(FEATURE_ID.upperLipSeam, 0.5, 0, 0); at7(FEATURE_ID.lowerLipSeam, 0.5, 0, 1);
  pose7({ jawOpen });
  return home[1] - home[4];
};
const shut = gap(0), open = gap(1);
rig7.setOffset(null);
const shut0 = gap(0), open0 = gap(1);
check('shape: with a person the lips still meet', near(shut, shut0, 0.01));
check('shape: ...and the jaw opens as far as before', near(open, open0, 0.02) && open > shut + 0.05);

at7(SKIN, sideA.u, sideA.v); pose7({});
check('shape: reset gives the built-in point back exactly', home[0] === before);

// Strength 0 is the built-in shape.
const flat = createPerson({ landmarks: fakeLandmarks(only(sideA, [0.03, 0, 0])), image: pic },
  createConfig({ person: { shape: 0, depth: 0 } })).person;
flat.offset(d, sideA.u, sideA.v);
check('shape: strengths 0 and 0 give no offset', d.every((x) => x === 0));
```

And with the field from Task 5: after `field.setPerson(person7)` and 600 steps, `rig5.surface` places `sideA` moved (same check as the first, through `field.rig`); after `setPerson(null)` it is back.

- [ ] **Step 2: Run; expect FAIL lines**

- [ ] **Step 3: Surface, rig, field, camview**

- [ ] **Step 4: Run all pages named under Files; expect all passed**

```bash
for p in test-person test-rig test-surface test-jaw test-mouth test-facetrack test-sing; do echo "== $p"; run $p.html | tail -2; done
```

- [ ] **Step 5: Commit**

```bash
git add src/face/rig/surface.js src/face/rig.js src/dots/field.js src/plugins/camview.js test-person.html
git commit -m "Person face: the surface takes the person's offset, so the dots take their shape"
```

---

### Task 8: Look at it and tune

This task needs a person in front of a camera; headless checks cannot judge it.

**Files:**
- Modify: `src/config.js` (`person` values only), possibly `src/face/person/anchors.js` (a wrong landmark index)
- Create: `thumbs/person.jpg` (square, about 360 px) and add `card: 'thumbs/person.jpg'` to the `tests.js` entry

- [ ] **Step 1: Run every page once more and the index's "Run all"**

```bash
for p in $(ls test-*.html); do printf "%-24s " $p; run $p | tail -1; done
```

Expected: no `FAIL`, no `ERROR`.

- [ ] **Step 2: Hand over to Phex for a look with a real camera** on `test-person.html` and `test-sing.html`, desktop and phone. What to look at, and the value that steers it:

| Looks wrong | Change |
|-------------|--------|
| Colours wash out to white | lower `render.intensity` while a person is set (add `person.intensity`, applied by the plugin) |
| Nose too long or too flat | `person.depth` |
| Face distorted at the edges | `person.reach`, `person.limit` |
| A feature sits in the wrong place | that anchor's `landmark` in `anchors.js` |
| Refused although neutral | `person.maxSmile`, `person.maxJawOpen` |
| Frame rate drops when dots respawn | `person.mapSize`; cache per-dot lookups |

- [ ] **Step 3: Apply what the look showed, re-run the checks, commit**

```bash
git add src/config.js src/face/person/anchors.js thumbs/person.jpg tests.js
git commit -m "Person face: tuned on real faces"
```

Stage only the files that changed.
