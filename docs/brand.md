# Pointella brand design

How Pointella looks, for every page, the floater, the games and the app's
native screens. Agreed with Phex on 2026-12-10. The values live in
[`ui/brand.css`](../ui/brand.css) (custom properties, fonts, the `.pt-*`
classes) and [`ui/brand.js`](../ui/brand.js) (the same numbers for canvas,
WebGL and tests). Change a value in both; `tests/test-brand.html` checks
that they match.

**Pointella is round, lit from inside, made of dots, on a night-blue ground.**
Every control should look like it could be one of the face's own dots.

## Principles

1. **The face leads.** The UI is night and quiet, so the blue dots are the
   brightest thing on screen. Nothing else glows in dot blue unless it is "on".
2. **Everything you tap is round.** Use discs and pills. Only surfaces you
   read (panels, dialogs, cards) have corners, and those are big (`--radius-lg`).
3. **Dots, not lines.** Dividers are rows of dots (`.pt-dotline`), drag grips
   are dot grids (`.pt-grip`), and the focus ring is dotted. Don't use solid
   rules or square checkboxes.
4. **Light, not shadow.** On night, the active thing glows (`--glow-dot`).
   A drop shadow (`--lift`) only separates a floating piece from the app
   below it.
5. **Small over other apps.** Anything floating over a game takes as little
   room as it can and can be dragged away.

## Voice

When the face talks, it speaks in the first person ("I learned where the
switch is"). When the app talks, it says it plainly ("Recipe saved"). Keep
sentences short. Buttons start with a verb ("Save recipe", "Not now") and
use sentence case. Use one emoji per thing, as its icon, never as
decoration in a sentence. The only name in the app is Pointella.
Samples, mock-ups, previews and screenshots never name other companies'
games, apps or brands: write "this game" or "the helper app" instead.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `--night-900` | `#05070f` | The deepest ground: full-screen pages, behind the face on the start page. |
| `--night-800` | `#0a0e1f` | Default ground for panels, the Setup screen, dialogs and toasts (at 92% over other apps). |
| `--night-700` | `#121a33` | Raised surface inside a panel: list rows, cards, the inner ring of the menu. |
| `--night-600` | `#1b2647` | Fill of disc buttons and chips; pressed rows. |
| `--rim` | `#2a3d6b` | Decorative hairlines and dividers only (not enough contrast to mark a control). |
| `--rim-strong` | `#5878b8` | The 1.5px rim of disc buttons, pills and inputs: 4.4:1 on night-800. |
| `--ink` | `#eaf0ff` | Text and icons on any night surface (16.8:1 on night-800). |
| `--ink-muted` | `#9fb0d4` | Secondary text, captions, labels under discs (8.8:1 on night-800). |
| `--dot` | `#408cff` | The face's own blue. Primary fills, the active disc, focus ring, progress. Text on it is on-dot. |
| `--dot-soft` | `#8fbaff` | Links and highlighted text on night (9.7:1). |
| `--on-dot` | `#04122b` | Text on a dot fill (5.7:1). |
| `--paper` | `#f4f8ff` | The speech bubble: when the face itself talks. Only there. |
| `--paper-ink` | `#0b1626` | Text and the 2px outline of the speech bubble (17:1 on paper). |
| `--mood-rose` | `#ff4fa3` | Mood dot: happy/love; game highlights (your row on a leaderboard). |
| `--mood-coral` | `#ff7b54` | Mood dot: excited; middle of the games gradient. |
| `--mood-amber` | `#ffd166` | Mood dot: playful; also the warning colour. |
| `--mood-mint` | `#5ef0a0` | Mood dot: calm; also the success colour. |
| `--mood-sky` | `#4fd1ff` | Mood dot: curious; listening and live states. |
| `--mood-peri` | `#7b8cff` | Mood dot: dreamy; cool end of the games gradient. |
| `--mood-lilac` | `#b388eb` | Mood dot: surprised; secondary game accent. |
| `--bad` | `#ff6b6b` | Errors and destructive actions only. Always with words, never colour alone. |

- **Contrast:** `ink`, `ink-muted` and `dot-soft` pass 4.5:1 on every night
  surface. `rim` is too faint to mark a control: rims of things you tap use
  `rim-strong`.
- **The mood dots** are the only bright colours. Use them as dots (chips,
  toasts, the icon), never as large fills.
- **The games gradient** (`--game-gradient`, amber to coral to rose to
  periwinkle) is only for games and celebrations: game titles, the Play
  button, a new best score. Never use it on tools or settings.
- **Errors** use `bad`, always with words.

## Type

- **Fredoka** (300 to 700, `--font-text`) for everything people read and
  tap. It is round like the dots. It replaces `system-ui`.
- **Bungee** (`--font-display`) for game titles, scores, counters and small
  uppercase tags (`LEADERBOARD`, `SETUP`). Never for sentences.
- Both are OFL, in `media/fonts/`. On Android, copy them to `res/font/`.

| Style | Font | Size / line | Weight | Use |
| --- | --- | --- | --- | --- |
| display-xl | Bungee | 44 / 1.05 | 400 | game titles, once per screen |
| display-num | Bungee | 22 / 1 | 400 | scores, counters, the teach pill's count |
| display-tag | Bungee | 13 / 1.2, +1px | 400 | small section tags |
| title | Fredoka | 20 / 1.25 | 600 | panel and dialog titles |
| body | Fredoka | 16 / 1.4 | 400 | everything people read |
| label | Fredoka | 14 / 1.2 | 500 | disc labels, buttons, chips |
| caption | Fredoka | 12 / 1.3 | 400 | meta text, in `ink-muted` |

## Shapes and sizes

- Spacing steps: 4, 8, 12, 16, 24 and 32 px (`--space-1` to `--space-8`).
- Radius: `--radius-sm` 10 (inputs), `--radius-md` 16 (rows, cards),
  `--radius-lg` 24 (panels, dialogs), `--radius-round` (pills, discs, toasts,
  chips).
- Tap targets are never under 40 px. A disc is 56 px, 96 px as a ring item
  with a label, and 40 px in bars and pills. A pill is 44 px high, or 52 px
  for a game's Play button.
- Rims are 1.5 px `rim-strong` on controls, and 1 px `rim` on panels.

## Components (classes in ui/brand.css)

| Piece | Class | Rules |
| --- | --- | --- |
| Disc | `.pt-disc` (`.big`, `.sm`, `.on`) | The ring-menu button and every icon button. When on, it gets the dot fill and glow. |
| Button | `.pt-btn` (`.primary`, `.danger`, `.game`) | A pill. Use primary once per view, quiet for the rest, `.game` only in games. |
| Switch | `.pt-switch` (`.on`) | A dot that travels in a pill. |
| Mood dot / chip | `.pt-mood`, `.pt-chip` | Set `color` to a mood token. The dot takes that colour and glows. |
| Teach pill | `.pt-pill` + `.pt-grip` + `.pt-count` + `.pt-disc.sm` | Game mode teaching: drag it by the dotted grip. The count is in Bungee and opens the explanation in a panel. |
| Toast | `.pt-toast` + `.pt-mood` | A night pill with a mood dot, for the app's news. Never use Android's grey system toast. |
| Speech bubble | `.pt-bubble` (`ui/speech-bubble.js`) | Paper with a 2px ink outline and a tail pointing to the face. Only the face talks in bubbles. |
| Panel | `.pt-panel` | Night glass: teach explanations, sheets, the guide. |
| Dialog | `.pt-panel` + pills | An emoji, a title, one sentence, and at most two pills. |
| Setup row | `.pt-row` | An emoji, a title, one line of `ink-muted`, and a switch or a status on the right. |
| Divider | `.pt-dotline` | A row of dots. |
| Tag | `.pt-tag` (`.pt-grad` in games) | Small Bungee caps. |

The whole set is shown live in the design system page "Pointella brand
design" (Phex's claude.ai artifacts).

## Android (native parts)

Native screens use the same tokens: colours as `pt_night_800`, `pt_dot` and
so on in `res/values/colors.xml`, and a theme with window and dialog
backgrounds in `night-800`, `colorAccent` in `dot`, text in `ink` and
`ink-muted`, and Fredoka as the font. Dialogs use a layout that matches
**Dialog**. Teach panels become the **Teach pill**.

In code: `Brand.java` has the colours (checked against `ui/brand.js` by
`BrandTest`), the Fredoka and Bungee typefaces, and `round()`, `panel()`,
`disc()`, `button()` and `body()`. Every message goes through
`Toasts.show(ctx, text)`. It shows the **Toast** pill (`BrandToast`) with a
mood dot picked from the words (`Toasts.mood`: an error gets `bad`, a
request or warning gets amber, news gets mint). Without the draw-over-apps
permission it falls back to Android's toast. Don't call `Toast.makeText`
directly. The Setup screen (`MainActivity`) is built from these pieces:
Bungee title and tags, rows on `night-700`, pill start button, and dot-blue
switches and sliders.

## Checklist for new UI

- Link `ui/brand.css` (or call `addBrandStyle()`) and use its variables and
  classes. Don't add new hex colours to a page.
- Use Fredoka for text and Bungee only for titles, numbers and tags.
- Everything tappable is a disc or a pill, at least 40 px.
- Use dots instead of lines. Keep one primary per view. Use the gradient
  only in games.
- Over another app: keep it small, make it draggable, and use `--lift`.
