# Third-party notices

Pointella bundles no third-party code. It bundles two fonts (see Fonts below). The webcam plugin
(`src/plugins/facetrack.js`) and the voice splitter (`src/audio/split.js`)
load these at runtime, from their own hosts:

| What | Version | From | License |
| --- | --- | --- | --- |
| MediaPipe Tasks Vision (`@mediapipe/tasks-vision`) | 1.3.0 | cdn.jsdelivr.net | Apache-2.0 |
| Face Landmarker model (`face_landmarker.task`) | float16/1 | storage.googleapis.com | Apache-2.0 |
| ONNX Runtime Web (`onnxruntime-web`) | 1.31.1 | cdn.jsdelivr.net | MIT |
| Demucs Web (`demucs-web`), by timcsy | 1.0.2 | cdn.jsdelivr.net | MIT |
| HTDemucs model, ONNX export (`htdemucs_embedded.onnx`) | main | huggingface.co/timcsy/demucs-web-onnx | Demucs by Meta, MIT; see the model page |

Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0

Copyright for MediaPipe: Google LLC. Demucs: Meta Platforms, Inc.
MIT License: https://opensource.org/license/mit

## In the Android app (APK)

The APK build (`.github/workflows/android-overlay.yml`) also bundles, for
Listen's AI voice filter (`VoiceModel.java`):

| What | Version | From | License |
| --- | --- | --- | --- |
| ONNX Runtime for Android (`onnxruntime-android`) | 1.20.0 | Maven Central | MIT |
| Spleeter 2-stem vocals model, by Deezer | 2stems | github.com/deezer/spleeter | MIT |
| Its 8-bit ONNX export (`sherpa-onnx-spleeter-2stems-int8`), by k2-fsa | source-separation-models | github.com/k2-fsa/sherpa-onnx releases | Apache-2.0 |

For Tools › Switch account (`GameTools.java`):

| What | Version | From | License |
| --- | --- | --- | --- |
| Shizuku API (`dev.rikka.shizuku:api`, `:provider`), by RikkaApps | 13.1.5 | Maven Central | Apache-2.0 |

The build makes the model take short windows (`android/tools/free-frames.py`);
the weights are not changed.

## Fonts

The mini-games (`games/kit.js`) use two fonts kept in `media/fonts/`, each
with its license file next to it. Both are under the SIL Open Font License 1.1
(https://openfontlicense.org), from github.com/google/fonts:

| Font | File | Copyright |
| --- | --- | --- |
| Bungee | `Bungee-Regular.ttf` | 2023 The Bungee Project Authors |
| Fredoka | `Fredoka.ttf` (variable) | 2016 The Fredoka Project Authors |

## Data taken into the repository

`src/face/person/canonical.js` holds a table of 39 vertex positions taken
from MediaPipe's canonical face model (`canonical_face_model.obj`, MediaPipe
Face Mesh, Copyright Google LLC, Apache-2.0). The person face uses it as the
average human face.

The sample recording in `media/` has its own notes in
[media/LICENSE.md](media/LICENSE.md).
