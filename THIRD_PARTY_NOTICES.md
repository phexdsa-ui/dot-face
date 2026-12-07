# Third-party notices

dot-face bundles no third-party code. The webcam plugin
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

The sample recording in `media/` has its own notes in
[media/LICENSE.md](media/LICENSE.md).
