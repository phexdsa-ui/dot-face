# Person face: the dots become you

Design, 7 December 2026. Status: approved by Phex on 7 December 2026; built.

## Intent

Anyone should be able to take a picture or a short film of themself and
become the singer: the dot face takes their proportions and their colours,
and then sings, follows the webcam and shows expressions as it does today.

It stays a dot face. The person should recognise themself "to some extent";
it is not a portrait.

## Goals

- From one capture of a face, the dot face gets that person's colours and
  the proportions of their face.
- The result is still the living face: lip sync, expressions and webcam
  tracking work unchanged on it.
- One step brings the built-in blue face back.
- It works in the browser alone, on a phone as well as a desktop.

## Non-goals (first version)

- Hair, ears, neck. The dot face ends at the hairline and the jaw today,
  and stays so. This is the main limit on recognition, and it is accepted.
- Glasses or beards as shape. They show as colour only.
- Keeping a person after the page is closed, or more than one person.
- Changing the face tables (`LAYOUT`, `HEAD_FORM`, `RELIEF`) per person.

## Anti-goals

- No picture, landmark or colour leaves the device. No upload, no server.
- It must not work for light skin only. Dark skin on a black background
  with additive dots is the hard case and has to read as a face.
- No monsters: a bad detection must not give a distorted face. Offsets are
  limited, and a capture that is not usable is refused with a reason.
- The mouth must still open, close and form vowels correctly on a person's
  face. Singing is the point.
- No visible drop in frame rate at the default dot count.

## How the face works today (what this builds on)

- Every dot has a home on one face map: skin dots at `(u, v)`, curve dots
  along a feature curve (`src/face/regions/`). `u` is signed: negative is
  the other half of the face.
- `src/face/rig/surface.js` turns a map position and a height into a 3D
  point (smooth head plus relief). `bind.js` uses it once per spawned dot to
  write the dot's record: the neutral point and one movement per expression
  slot. `rig.placeAll` poses all records every frame.
- Dots live 1 to 2.5 seconds and then respawn at a new place
  (`config.dots.life`, `renew`), so the face is rebuilt all the time.
- All dots share one colour (`uColor`), brightened by fade, depth and
  twinkle; a dot in flight shifts to `uFlightColor`. Blending is additive
  (`gl.ONE, gl.ONE`): overlapping dots add up to a glow.
- `facetrack.js` runs MediaPipe Face Landmarker on the camera and announces
  `facetrack:frame { landmarks, pose, mirror, video }`: 478 points with
  x, y in the picture and an estimated relative depth z.
- `camview.js` already binds two rig points (the eye centres) and reads
  landmark positions in the picture.

## Approaches

**A. Fit the built-in face to the person (chosen).** The map, curves and
rig stay. From the capture about 40 points are measured and compared with
the same points on the built-in face. The differences become a smooth
personal offset over the face map, which moves each dot's home. Colours are
baked once into a small picture laid out like the face map; a dot looks up
its colour when it spawns. One new piece between surface and dots, nothing
rebuilt, asymmetric faces work. Limit: on a very different face the lid and
lip curves are stretched, not redrawn.

**B. Rebuild the face from the person's numbers.** `LAYOUT`, `HEAD_FORM`
and `RELIEF` become inputs. Cleanest model, but those tables are fixed data
read by 11 files, so it is a wide refactor before anything shows; `LAYOUT`
describes one half and mirrors it, so every face would be symmetric; shapes
the tables cannot express are lost.

**C. Use MediaPipe's mesh as the face.** Shape for free, but it throws the
rig away: jaw, lips, brows and the singing mouth would have to be rebuilt.
Dropped.

Phex chose A, built in three steps that each show something.

## Design

### The person

One plain object describes a person. Everything else reads it.

```
person = {
  anchors,   // per anchor: map position (u, v), and what was measured
  offset(out, u, v),   // personal 3D offset at a map position, head units
  colourAt(out, u, v), // r, g, b (0..1) at a map position
}
```

`null` means the built-in face.

### Anchors: the measuring points

A data table lists about 40 anchors. Each pairs a place on the face map,
taken from `LAYOUT` (eye corners, brow inner/peak/outer, nose top, tip,
base and wings, mouth corners, lip dip and lower edge, chin, jaw mid and
corner, cheekbone, temple; both halves, so real asymmetry is kept), with
the MediaPipe landmark index for the same place. Which landmark index
matches which place is left to the builder; `camview.js` already uses the
eye corners and the face outline.

### Fit: from landmarks to differences

1. Take the landmarks of one frame (x, y in the picture, z estimated).
2. Find the similarity transform (turn, uniform scale, shift) that lays the
   person's anchors onto the built-in face's anchors (their neutral 3D
   points from the surface) as well as possible. This removes where the
   head was in the picture, how big, and a small tilt.
3. What remains per anchor, person minus built-in, is that anchor's
   difference: sideways and up/down from the picture, in/out from the
   estimated depth.
4. Each difference is limited to a maximum length, so one wrong landmark
   cannot pull the face apart.

One smooth interpolator over the face map (builder's choice; it must pass
through the anchors and fade to nothing away from them) is used twice:

- for **shape**: anchor differences give `offset(u, v)`;
- for **colour**: anchor positions in the picture give "where in the
  picture is map position (u, v)".

The fit is pure maths on numbers, with no browser or camera in it, so it
can be checked with made-up faces.

### When a capture is usable

A face is taken only when it looks about straight ahead and is neutral
(mouth closed, no strong smile). Otherwise it is refused and the page says
why ("look straight at the camera", "close your mouth"). A smile baked
into the neutral face would make every sung vowel wrong.

Calls made after the builder check (mine, not Phex's):

- **The gate sits in `person:set`**, so a picture from a file is judged
  like one from the camera. "Straight ahead" comes from the turn the fit
  finds, so it needs nothing but the landmarks. "Neutral" comes from the
  blendshape scores, which `person:set` takes as an optional `scores`
  field; MediaPipe gives them for any source. Without scores only the turn
  is judged. `facetrack:frame` gains a `scores` field for this.
- **Neutral is judged on the raw scores with generous limits**, so only a
  clearly open mouth or a clear smile is refused. Raw scores carry a small
  offset per person; tight limits would refuse some people every time.
- **A capture from the camera is also taken as the new rest**
  (`facetrack:calibrate`). The person's resting face is then in the shape,
  and live tracking does not add it a second time.

### Shape

The surface gets an optional personal offset: the point for `(u, v)` is
the built-in point plus `offset(u, v)`. Because `bind.js` places both the
neutral point and every expression movement through the surface, a lip
that slides across the map takes the offset of where it lands, and
expressions stay consistent.

Two strengths in the config, 0 to 1: one for sideways and up/down, one for
depth. Depth defaults lower, because it is an estimate. 0 and 0 is the
built-in shape.

The jaw hinge and the neck pivot stay where they are.

Records are written at spawn, so a new person reaches the dots as they
respawn. When a person is set or cleared, the field wipes (`dots.wipe`),
so the dots fly off and gather again as the new face. Other holders of
bound points must rebind: `camview.js` binds its two eye points once.

### Colour

- **Bake:** once per capture, a small picture laid out like the face map
  is filled: for each cell, find its place in the camera picture with the
  interpolator and take the colour there. Cells that face away from the
  camera (far sides of the head) take the colour of the nearest cell that
  was seen.
- **Per dot:** the store gets a colour per dot, set at spawn from the dot's
  neutral map position (for a curve dot, the point on its curve). The
  renderer passes it to the shader as a new attribute.
- **Features stay bright (Phex's decision).** The dot face is drawn by its
  features: brows, lid lines, lip lines, nostrils and the iris are bright
  dots on black, and in a photo those are the darkest places. So curve dots
  take only the tint of the picture and keep their brightness: brown brows,
  red lips, the person's eye colour. Skin dots take the full colour with
  its light and shadow. The face stays a line drawing in light, and the
  singing mouth stays easy to read.
- **Shader:** the dot's colour replaces `uColor` by a mix factor, 0 =
  built-in colour, 1 = the person's. A dot in flight still shifts to
  `uFlightColor`, so knocked-away dots keep lighting up.
- **Readable for every skin:** the baked colours are brought to a common
  brightness before use, so the face as a whole is about as bright as the
  built-in one, while light and shadow on the skin are kept. How exactly is the builder's call; the check is that a
  dark-skinned and a light-skinned test face both read as faces.
- **Additive glow:** at high dot counts overlapping dots wash colours out
  towards white. The builder tunes intensity for the person's face so the
  colours survive at the default count; this is the main visual risk.

### Plugin and commands

A new plugin `person` owns the current person. Its pure parts (anchors,
fit, interpolator, bake) live under `src/face/person/`.

- Commands: `person:capture` (take the next usable camera frame),
  `person:set { landmarks, image, mirror, scores }` (from any source;
  `scores` optional),
  `person:reset`.
- Announcements: `person:status { state, reason }` (`waiting`, `refused`
  with a reason, `set`, `none`), `person:changed { person }`.

It needs facetrack for `person:capture`; `person:set` works without it.
The capture follows facetrack's mirror setting, so the person's face
appears the same way round as in the mirror view.

### On the Sing along page

```
[Start camera] [Make me the singer] [Calibrate] [Mouth: auto] [View] ...
```

- "Make me the singer" needs the camera running. A short countdown, then
  the capture. Refused: the reason shows in the status line and it tries
  again for a few seconds.
- After it, the button reads "Generic face" and resets.

### Steps

1. **Colour.** Anchors, fit, interpolator, bake, per-dot colour, the plugin
   with capture/set/reset, the button. Result: your colours on the
   built-in shape.
2. **Shape.** The personal offset in the surface, the strengths, the wipe,
   rebinding. Result: your proportions too.
3. **Film and upload.** Colour and anchors averaged over about a second of
   frames; a picture or film from a file; a slow head turn to measure depth
   instead of estimating it. This step gets its own short design before it
   is built. Steps 1 and 2 must not have to change for it: `person:set`
   already takes landmarks and a picture from any source.

### Checks

A new test page `test-person.html`, first in `tests.js`, with checks that
need no camera:

- A made-up face: the built-in anchors moved by known amounts. The fit
  gives those amounts back; a tilted and scaled copy gives the same.
- One wild landmark is limited and does not move far-away dots.
- A made-up picture with flat colour patches: a skin dot gets its patch's
  colour; a lip dot and an iris dot get their patch's tint.
- A feature dot over a black patch is as bright as on the built-in face.
- With a person set, the mouth still closes at `jawOpen` 0 and opens at 1;
  the lips meet.
- Reset gives the built-in points and colour back exactly.
- A non-neutral or turned face is refused with a reason.

The page also shows the result live with a camera.

## Left to the builder

- The anchor list and its landmark indices.
- The interpolator, the size of the baked picture, the limit on offsets,
  the default strengths.
- How colours are brought to a common brightness.
- How the colour buffer is uploaded without costing frame rate.
- The countdown and the exact wording on the page.

## Risks

- MediaPipe's depth is a guess; noses may come out too flat or too long.
  The depth strength is the brake; step 3 is the cure.
- Colour wash-out under additive blending (above).
- Without hair, recognition is limited. Accepted for this version.
- A phone held close distorts the face (large nose, narrow jaw), and the
  fit takes that for the person's shape. The limit on offsets holds it
  back; the page asks to hold the phone at arm's length.

## After the first look

The first try with a real camera, at 450000 dots, washed the person's
colours out to white. These changes followed.

- **Colour schemes.** The dot colour is now a choice of schemes, listed in
  `config.render.schemes`: blue (the original), person (the person's own
  colours, offered only while a person is set), amber, green, rose and
  white. The person's shape is separate and stays when the scheme
  changes. Setting a person chooses the person scheme; clearing the person
  from there goes back to blue. `field.setScheme(name)` recolours every
  living dot at once. The `colors` plugin offers `colors:scheme` and
  `colors:next` and announces `colors:changed`; the pages have a
  "Colour" button.
- **Flight.** A dot in flight was mixed towards `flightColor`, also with a
  person, and warm skin plus cool white gave grey. Now a dot with its own
  colour goes towards white by the scheme's flight amount: 0.73 for the
  fixed schemes, which keeps blue as it looked, and 0.25 for the person,
  which keeps the hue. Sources without colours per dot are as before.
- **Skin.** The skin gain comes from face skin only. Each seen cell counts
  by the skin density of the face map. The reference is an upper quantile
  of the weighted luminance, `config.person.skinQuantile` (0.7), brought
  to the built-in brightness, at most `config.person.maxGain`. Skin is the
  bright part of a face; beard, hair, brows, glasses and shadow are darker,
  so the reference stays on skin while skin is more than about a third of
  the weight. A median tipped at half: a beard with dark hair at the sides
  was enough. As the reference is the brighter skin, the typical skin of
  an evenly lit, clean shaven face lands a little below the built-in
  brightness. Where a channel would pass 1, the whole colour is divided by
  its largest channel, so a bright cheek keeps its hue.
- **Brightness by count.** Dots only add light, so many dots glowed too
  brightly. The renderer multiplies the intensity by
  `min(1, (countRef / count) ^ countPower)`, with 50000 and 0.6: up to
  50000 dots nothing changes, 450000 get about 0.27. The built-in face is
  dimmer at high counts too.
- **Camera button.** The camera button on the pages also turns the camera
  off: it says "Stop camera" while the camera loads or runs. A camera stop
  cancels a countdown on the page and a capture waiting in the person
  plugin; both say "no picture taken: the camera stopped", so a restart
  never takes a picture without a countdown.
- **Debug view.** With the `debug` option the person plugin announces the
  picture and landmarks it used. `test-person.html` shows them, and the
  baked skin colours, so a capture can be judged on the page.
