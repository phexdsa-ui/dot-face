# Pointella

A face drawn as dots (WebGL2, plain ES modules, no build step), with an
Android app (android/) that shows the same pages in WebViews: the floater
(overlay.html), the singer, the mini-games (games/).

## Tests are a must for new features

Every new feature, and every change to how a feature behaves, comes with
tests in the same pull request. No tests, no merge.

- A test page lives in `tests/` (`tests/test-<name>.html`) and gets an entry
  at the TOP of `tests.js` (newest first). Long pages set `limit` there.
- The page writes its checks to `<pre id="out">`: one line per check,
  `ok   ...` or `FAIL ...`, while running it starts with "running", and it ends
  with `N checks, all passed` (or `N checks, K FAILED`). The start page's
  Run / Run all judge it from that.
- Test what the person does, not only the functions: tap, hold and drag with
  simulated touches (`tests/test-touch.js`: `tap`, `drag`, `until`,
  `openOverlay`, `keepStorage`). Put a page back the way it was (localStorage,
  elements added) when it is done.
- Android-only parts: test the page's side with a fake `window.Android`
  that records calls (see `tests/test-floater.html`). Plain Java logic that
  needs no phone (parsing, maths, version checks) gets a JVM unit test.
  What only a real phone can show (overlay window, Shizuku, permissions,
  screen capture), say so in the pull request, with how it was checked.
- A bug fix gets a check that fails without the fix.
- Run the new page and the pages it touches before merging, and say in the
  pull request what ran where (headless, phone, the index's Run all).

## Look

All UI (pages, floater, games, native Android screens) follows the brand
design in [docs/brand.md](docs/brand.md): night ground, the face's blue as the
only glow, mood dots, Fredoka + Bungee, discs and pills, dots instead of
lines. Use the tokens and `.pt-*` classes in `ui/brand.css` (same values for
JS in `ui/brand.js`) instead of new colours. Read it before styling anything.

## Conventions

- Only "Phex" may appear as a name in files, commits and pull requests.
- New JS goes in a folder (`src/`, `ui/`, `games/`, `tests/`), not at the root.
- Pages load `test-errors.js` as a plain script first, so errors show on a
  phone without a console.
- App WebViews must never navigate away from appassets: links out go through
  `WebAssets.openOutside`.
