# Live menu: icons, hot switches, bars

Design, 7 December 2026. Status: approved by Phex on 7 December 2026; built.

## Intent

The Sing along page is used on a phone held upright. Today its 14 controls
are text buttons in one bar that wraps to six rows and covers the lower
third of the face. The page should feel like the thing itself, not like a
test bench: icons, a menu sorted by what the options are for, and the few
functions people toggle all the time one tap away.

## What Phex decided

- Icons instead of text buttons, in a menu sorted by options.
- Layout A from the mockup: group tabs at the bottom, each opening a sheet
  above them; hot switches in a row along the top.
- Hot switches for the most interesting functions. They stay visible in
  fullscreen (and the status line while it has something to say: added
  after the review, the controller's ruling); everything else hides there.
- Taking the picture ("Make me the singer") turns the camera on by itself.
- The page opens in full view: the camera picture fills the screen behind
  the dots, not the small preview.
- Dots and volume are see-through bars at the bottom.
- Changing the dot count must not lose the state.
- (Reported while planning.) In the full views the dot face can still be
  turned and zoomed with the finger, which gives odd results.
- A new view, **follow**: no camera picture, as in View: off, but the dot
  face moves and grows with the real face, as in View: face.

## Goals

- Usable with one thumb on a 360 to 430 px wide phone in portrait.
- Works with mouse and keyboard on a desktop as well.
- Every control shows its state: a lit switch is on.
- The face is never covered by more than the top row, the bars and the tab
  row, unless a sheet is open.

## Non-goals

- The other live pages (`test-facetrack.html`, `test-lipsync.html`,
  `test-person.html`, expressions, presets) keep their bars. The menu is
  built as one shared piece so they can take it later.
- Landscape gets no layout of its own; it must only not break.
- No new functions beyond the ones listed here.
- Nothing is stored: no settings saved between visits.

## Anti-goals

- A control whose state cannot be seen (is the camera on? which view?).
- Controls too small to hit: nothing a thumb must hit is under 40 px.
- Losing the person, the song or the camera when the dot count changes.
- A menu that only works on a phone, or only with a mouse.

## The screen (portrait)

```
+--------------------------------------+
| (cam) (me) (play) (colour) (view) [] |   hot switches, [] = fullscreen
|                                      |
|                                      |
|              the face                |
|                                      |
|   +------------------------------+   |
|   | You                          |   |   sheet of the open tab
|   | (camera)(make me)(calib)(mir)|   |   (closed by default)
|   +------------------------------+   |
|  ::  ------o-------------   50k      |   dots bar      (see-through)
|  <)  -----------o--------            |   volume bar    (see-through)
|  >   --o-----------------  0:12      |   song bar, only with a song
|   (you)   (music)  (look)  (screen)  |   group tabs
+--------------------------------------+
```

In fullscreen the hot switches stay, dimmed until touched, and the status
line while it has something to say; everything else hides.

## Groups and what is in them

| Tab | Items |
|-----|-------|
| You | Camera on/off · Make me the singer / Generic face · Calibrate · Mirror on/off |
| Music | Play/pause · Stop · Sample song · Music file · Demo singer · Split voice · Save voice (only after a split) · Mouth: auto / music / camera |
| Look | Colour scheme (one swatch per scheme) · View: mask / face / follow / small / off · Backdrop picture |
| Screen | Fullscreen · Show the checks · Run the live checks (while the list shows and they did not run) |

A sheet shows icon tiles with a short label under each. A tap on a tile
acts and leaves the sheet open; a tap on the open tab, on another tab or
on the face closes it. Items that choose one of several (colour, view,
mouth) show all choices at once with the current one lit, so the sheet
never needs a second level.

## Hot switches

Always on screen, one tap, lit when on:

| Switch | Tap | Lit when |
|--------|-----|----------|
| Camera | on / off | the camera runs (pulses while it starts) |
| Me | Make me the singer / Generic face; with a person set the first tap arms the reset and a second within 3 s resets (added after the first use) | a person is set; yellow while the reset is armed |
| Play | play / pause; with no song loaded, loads and plays the sample song | music plays |
| Colour | next colour scheme | never lit; shows the current scheme's colour |
| View | next view: mask, face, follow, small, off; with the camera off and a camera view chosen, starts the camera instead (added after the first use) | shows the current view's icon; dimmed while the chosen view waits for the camera |
| Fullscreen | on / off | fullscreen is on |

## Behaviour

- **Make me the singer starts the camera.** With the camera off, a tap
  starts it, waits until it runs, then counts down and takes the picture.
  If the camera cannot start (no permission, no camera), the status says so
  and nothing else happens. The camera stays on afterwards.
- **Reset protection on Me.** (Added after the first use, Phex's
  decision.) With a person set, the first tap on Me (hot switch or tile)
  changes nothing: it arms the reset for `config.person.resetConfirm`
  seconds (3). The switch and the tile turn yellow (the menu's `warn`
  state), the status says `tap again for the generic face`, and the
  item's name and tooltip say `Tap again for the generic face`. A second
  tap in that time goes back to the generic face; without one the switch
  is lit again and the status clears. Other actions leave the person
  alone. It works in fullscreen, where the status line stays.
- **Opening view.** The page starts with View: mask (the whole camera
  picture behind the dots). Until the camera runs there is no picture, so
  it looks like the plain dot face. (Controller's call: mask, not face.
  Phex chose "the picture fills the screen" and did not say which.)
- **Camera views start the camera.** (Added after the first use, Phex's
  decision.) The views mask, face, follow and small need the camera; off
  does not. Picking one while the camera is off (a View tile, or the View
  hot switch) starts the camera inside the tap, as Me does; the status
  says `starting the camera`, or `the camera did not start: <reason>`, and
  the chosen view stays chosen. The hot switch's first tap with the camera
  off starts the camera with the view already chosen; once it runs, a tap
  steps to the next view. While the camera does not run, every view looks
  and behaves as View: off (the plain dot face, centred, no picture, no
  preview, free to turn and zoom); the View switch and tiles are dimmed
  then, so "mask chosen, camera off" reads apart from "mask on". The page
  still opens with mask chosen and the camera off, and does not start the
  camera by itself. Stopping the camera keeps the chosen view.
- **The picture is dimmed in the full views.** Dots only add light, so on a
  bright camera picture they burn out, as the first look showed. In mask
  and face view the picture is shown at reduced brightness (a config value,
  starting at 0.45), so the dots read. (Controller's call.)
- **View: follow.** A fifth view next to off, small, mask and face. It
  shows no camera picture and no cut-out face: only the dot face, over the
  page's background or the backdrop picture, exactly as View: off looks.
  But the dot face is laid where the real face is on screen and at its
  size, with the same fit and smoothing as mask and face use. It needs the
  camera running; without a face in view the dot face stays where it last
  was, as in the other fitted views. Order when cycling: mask, face,
  follow, small, off.
- **No turning or zooming in the fitted views while the camera runs.**
  (Changed after the review, the controller's ruling: before, the lock held
  in these views always.) While the view is mask, face or follow and the
  camera runs, the orbit camera returns to the straight front view and
  ignores drag, wheel and pinch: there the dot face is laid onto the real
  one, and a turned or zoomed dot face no longer fits. When the camera
  stops, the fit is dropped: the dot face goes back to its own place and
  can be turned again; when the camera runs again it is locked and fitted
  again. In small and off it works as today.
- **Dot count without a reload.** Releasing the dots bar builds a new dot
  field of the new size inside the running page and hands it the person and
  the colour scheme; camera, song, view and everything else are untouched.
  The face assembles again from the new dots. The address keeps `?dots=N`
  so a reload or a shared link opens with the same count.
- **Volume bar** sets the song's volume. **Song bar** shows and sets the
  position; it appears only while a song is loaded. The browser's own audio
  player is no longer shown.
- **Status line.** One short line above the bars, shown only when it has
  something to say (a countdown, a refusal, "loading the camera", a split's
  progress); it fades after a few seconds.
- **The checks.** (Changed after the review, the controller's ruling.) A
  plain load runs only the checks that use their own core; they paint
  nothing over the face. The checks that operate the live page (menu,
  audio, camera, dots) run only with `?checks` in the address, or `?run`
  from the index page's runner. The check list is hidden from the start
  and shown when the address asks for the checks or when a check fails.
  "Show the checks" in the Screen tab brings it up; when the live checks
  did not run, the list ends with a line that says so, and a "Run the live
  checks" tile reloads the page with `?checks` (the dot count stays). The
  parameter readout goes with the list.
- **Keyboard.** Every switch, tab and tile is a real button: reachable with
  Tab, operated with Enter and Space, with a text label for screen readers
  and as a tooltip. Esc closes an open sheet.
- **Desktop and landscape.** Same parts in the same places; sheets and bars
  get a maximum width (about 480 px) and sit centred.

## Approaches

**Menu: one shared piece driven by data (chosen).** A module at the repo
root (next to `voice-track.js`, `dot-slider.js`) builds the hot switches,
tabs, sheets and bars from a description the page hands it: groups, items,
what each sends, and which announcement tells it its state. Icons are line
drawings in one data file, drawn in the current text colour. The page's
existing wiring (who has the mouth, the voice track, the backdrop) stays
and is reached through the same events and calls as today. Other pages can
adopt it by writing their own description.
*Not chosen:* hand-written HTML for the Sing along page only. Less code
now, but the next page would copy it, and state handling would be spread
over the page again.

**Dot count: a new field, swapped in (chosen).** Plugins read the field
from the core at the moment they use it, the renderer can be given a new
source, and the core can remove and add a system. So a new field can
replace the old one without anyone else noticing.
*Not chosen:* allocating the largest count once and drawing fewer (a
million dots' records are several hundred megabytes, too much for a phone);
keeping the reload and carrying the state over it (the person must not be
stored, so it would be lost or retaken).

Phex left the how to the builder; these are the controller's picks.

## Parts

- `live-menu.js` (new, repo root): builds the menu from a description;
  owns sheets, tabs, hot switches, bars, the status line; no knowledge of
  what the items do.
- `live-icons.js` (new, repo root): the icons, data only.
- `dot-slider.js`: exports its helpers for the dots bar; `addDotSlider`
  and its reload stay for the other pages (call 3).
- `src/render/camera.js`, `src/plugins/camview.js`: the new view `follow`;
  the lock in the fitted views; the dimmed picture; `mask` as a possible start mode (it is one
  already; the page asks for it).
- `fullscreen-button.js`: its hiding rule already spares elements marked to
  keep; the hot switches carry that mark. Its on/off logic is exported for
  the Fullscreen hot switch (call 3).
- `voice-track.js`: `split()` and `voice:status` (call 1).
- `test-sing.html`: the description of its menu, the field swap, the
  implicit camera start, hidden checks.
- Checks: on `test-sing.html` and a small page for the menu piece itself:
  every item exists and is a button of at least 40 px; a switch lights up
  when its announcement arrives; a sheet opens and closes; Esc closes it;
  the swap keeps person and scheme and changes the count; with the camera
  off "Me" sends a camera start before any countdown; in mask view a drag
  does not turn the camera while it runs, in small view it does; in follow view no
  picture and no stage is shown and the canvas is moved to the face; in fullscreen only the
  hot switches are shown.

## Calls made after the builder check

A reviewer read this as the builder and asked seven questions. All were
about how, which Phex left to the builder; these are the controller's
answers.

1. **Voice track.** `voice-track.js` keeps its state in its own buttons
   today and announces nothing. It gains a small interface: a `split()`
   call, and an announcement `voice:status { state, text, saveUrl,
   saveName }` with state `mixed`, `splitting` or `separated` on every
   change. It builds its own button, link and note only when a page hands
   it a bar, so the pages that do so are unchanged. The Sing along page
   hands it none and feeds the Split and Save tiles and the status line
   from the announcement. While a split runs, its full-screen cover stays
   as it is and lies over the menu: everything is paused then anyway.
2. **Backdrop.** `backdrop-button.js` is not touched and not used on this
   page. The menu's Backdrop tile owns a hidden file input and sends
   `backdrop:set` and `backdrop:clear` itself; its lit state follows
   `backdrop:changed`.
3. **Dot slider and fullscreen button.** `addDotSlider` keeps its reload,
   so the six other pages are unchanged. `dot-slider.js` exports the
   helpers the bar needs (slider position to count and back, the label,
   `dotOptions`); the dots bar itself is built by the menu.
   `fullscreen-button.js` exports its on/off logic (enter, leave, a
   listener for changes) apart from its button; `addFullscreenButton`
   keeps working for the other pages, and the Fullscreen hot switch uses
   the logic directly.
4. **The field swap.** The page keeps its one config object and writes the
   new count and spawn budget into `config.dots` (`dotOptions(count)`).
   Then: remove the `dots` system from the core, make the new field,
   provide it as `dots`, add its system, give it to the renderer with
   `setSource`, and hand it the person and the scheme of the old field.
   A capture that waits survives, because the person plugin asks the core
   for the field when it sets the person. A wipe in progress simply ends:
   the new field starts by assembling. A split cannot meet a swap, because
   its cover lies over the menu. If the new field cannot be made (out of
   memory), the old one stays and the status line says so. The range stays
   10k to 1M.
5. **The dimmed picture.** Mask view: the camera picture is shown with CSS
   `filter: brightness()`, which keeps its colours. Face view: the real
   face is drawn dimmed by the same amount; the background behind it is
   not changed. Not dimmed: the small preview and the backdrop picture.
6. **Hot switches in fullscreen.** Every tap acts at once; there is no
   tap that only wakes them. They rest at reduced opacity and are fully
   shown while pressed and for two seconds after any tap. Esc closes an
   open sheet; with no sheet open it leaves fullscreen.
7. **Colour swatches.** A fixed scheme's swatch is its colour from
   `config.render.schemes`. The person scheme has no single colour: its
   tile and the hot switch show a small face icon instead. The tiles are
   the scheme names `colors:changed` reports, so the person tile comes and
   goes with the person; the menu can change a choice list while running.

## Left to the builder

- The icon drawings, colours and exact sizes within the rules above.
- How a pulse, a fade and the sheet's opening move.
- The wording of labels and tooltips, in the plain style of the page.
- How the description of a menu looks.

## Risks

- Mask as the opening view makes the first camera start the first thing a
  user sees; if the dimmed picture still fights the dots, the value needs
  tuning with a real camera.
- Swapping the field while a capture waits, a wipe runs or a split is in
  progress: each must leave a whole face.
- Icons without text are easy to misread; the labels under the tiles and
  the tooltips are the guard.
