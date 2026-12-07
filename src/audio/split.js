// Splits the singing voice out of a song, in the browser, with Demucs
// (htdemucs, MIT) run by ONNX Runtime Web. Lip sync then follows the clean
// voice while the full song plays.
//
//   const { vocals, seconds } = await splitVocals(file, { onProgress });
//   // vocals: a WAV Blob, mono, same length as the song
//
// Nothing is bundled. On first use this loads, from their own hosts:
//   onnxruntime-web    (MIT)  cdn.jsdelivr.net
//   demucs-web         (MIT)  cdn.jsdelivr.net
//   htdemucs model     (MIT)  huggingface.co, about 172 MB
// The model is kept in the browser's Cache Storage, so later splits start
// at once. It is slow on phones: expect about as long as the song, or more.
//
// onProgress({ stage, progress }) with stage 'download', 'decode', 'split'
// or 'encode', and progress 0..1.

export const SPLIT = {
  ortVersion: '1.31.1',
  demucsVersion: '1.0.2',
  model: 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx',
  cacheName: 'dotface-models',
  rate: 44100, // what the model expects
};

const ortBase = () => `https://cdn.jsdelivr.net/npm/onnxruntime-web@${SPLIT.ortVersion}/dist/`;
const demucsUrl = () => `https://cdn.jsdelivr.net/npm/demucs-web@${SPLIT.demucsVersion}/src/index.js`;

let loaded = null; // { ort, processor } once the model is ready

// Fetches the model once and keeps it in Cache Storage where there is one.
async function fetchModel(url, onProgress) {
  const cache = globalThis.caches ? await caches.open(SPLIT.cacheName).catch(() => null) : null;
  const hit = await cache?.match(url);
  if (hit) return hit.arrayBuffer();

  const response = await fetch(url);
  if (!response.ok) throw new Error(`model download failed (${response.status})`);
  const total = Number(response.headers.get('Content-Length')) || 172e6;
  const reader = response.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress({ stage: 'download', progress: Math.min(1, got / total) });
  }
  const blob = new Blob(chunks);
  await cache?.put(url, new Response(blob)).catch(() => {}); // full storage: just don't keep it
  return blob.arrayBuffer();
}

export async function loadSplitter({ onProgress = () => {}, onLog = () => {} } = {}) {
  if (loaded) return loaded;
  const ort = await import(`${ortBase()}ort.all.min.mjs`);
  ort.env.wasm.wasmPaths = ortBase();
  // Threads need cross-origin isolation, which a plain local server lacks.
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  const { DemucsProcessor } = await import(demucsUrl());
  const processor = new DemucsProcessor({
    ort,
    onLog,
    onProgress: (p) => onProgress({ stage: 'split', progress: p.progress }),
  });
  const model = await fetchModel(SPLIT.model, onProgress);
  const webgpu = !!navigator.gpu;
  processor.sessionOptions = { executionProviders: webgpu ? ['webgpu', 'wasm'] : ['wasm'] };
  await processor.loadModel(model);
  loaded = { ort, processor };
  return loaded;
}

// Any audio the browser can play -> two Float32Arrays at 44.1 kHz.
export async function decodeStereo(data) {
  const bytes = data instanceof Blob ? await data.arrayBuffer() : data;
  const probe = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
  const decoded = await probe.decodeAudioData(bytes.slice(0));
  probe.close?.();
  const length = Math.ceil(decoded.duration * SPLIT.rate);
  const offline = new OfflineAudioContext(2, length, SPLIT.rate);
  const source = offline.createBufferSource();
  source.buffer = decoded; // a mono song is spread to both channels
  source.connect(offline.destination);
  source.start();
  const out = await offline.startRendering();
  return { left: out.getChannelData(0), right: out.getChannelData(1), seconds: decoded.duration };
}

// 16-bit mono WAV. Lip sync needs no stereo, and this halves the size.
export function encodeWav(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export async function splitVocals(data, { onProgress = () => {}, onLog = () => {} } = {}) {
  const { processor } = await loadSplitter({ onProgress, onLog });
  onProgress({ stage: 'decode', progress: 0 });
  const { left, right, seconds } = await decodeStereo(data);
  onProgress({ stage: 'split', progress: 0 });
  const { vocals } = await processor.separate(left, right);
  onProgress({ stage: 'encode', progress: 0 });
  const mono = new Float32Array(vocals.left.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (vocals.left[i] + vocals.right[i]) / 2;
  onProgress({ stage: 'encode', progress: 1 });
  return { vocals: encodeWav(mono, SPLIT.rate), seconds };
}
