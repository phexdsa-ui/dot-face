# Notice: what the MIT licence covers, and what it does not

Pointella (formerly Dot Face): concept and design by Phex, built with AI assistance.
Copyright (c) 2026 Phex.

This repository has two parts with different terms. Every file falls in
exactly one of them.

## 1. Code: MIT

The source code (`.js`, `.html`, `.css`, `.kt`, `.kts`, `.xml` and the
other program and build files) is under the [MIT licence](LICENSE), except
the files listed in part 2. You may use, change and share it, also in your
own projects and commercially, as long as you keep the copyright notice.

## 2. The Pointella identity: all rights reserved

These are **not** covered by the MIT licence. All rights reserved by Phex:

| What | Where |
| --- | --- |
| The name "Pointella" as the name of an app, site or product | everywhere |
| The former name "Dot Face" (also written "dot-face" or "Dot face") as the name of an app, site or product | everywhere |
| The app icons and their generators | `android/app/src/main/res/mipmap-*/ic_launcher*.png`, `mipmap-anydpi-v26/ic_launcher.xml`, `android/app/src/main/res/drawable/ic_face.xml`, `android/tools/icon.py`, `android/tools/launcher-icon/` |
| The start page thumbnails | `thumbs/` |
| The look of the Herd Guard characters and meadow: the dotted cows, lumberjacks, trees, stumps and fence, and the start screen's scene (the drawings, not the code that draws them) | `drawCow`, `drawJack`, `drawAxe`, `drawTree`, `drawStump`, `drawDotFace`, the fence and the start scene in `games/herd-guard.js` |
| Images, screenshots, recordings and clips of the face published by Phex, including the artwork of the site phexdsa-ui.github.io | wherever Phex publishes them |

Without Phex's written permission you may not copy, change or share these
files, and you may not use the name or the icon for your own app, site,
store listing or product.

What this means in practice:

- You can build your own project from this code. Give it your own name and
  your own icon, and remove or replace `thumbs/`, `ic_launcher.png` and
  `ic_face.xml` before you publish it.
- You may say that your project is "based on Pointella by Phex" and link to
  this repository. That is a credit, not use of the name for your product.
- Pictures and videos that you make yourself by running the code are yours.
  Do not present them, or your project, as Pointella or Dot Face, or as made by Phex.

## 3. Third-party material: its own terms

Parts 1 and 2 do not change the terms of anything Phex did not make:

- Songs and recordings in `media/`: see [media/LICENSE.md](media/LICENSE.md).
  Phex claims no rights over them.
- Libraries and models loaded at runtime, and the MediaPipe data in
  `src/face/person/canonical.js`: see
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Songs played from the music library keep their own Creative Commons or
  public domain terms.
