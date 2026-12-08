// The Android app (android/) shows some pages in its own WebView, from files
// bundled in the APK. This module is what those pages need to fit in there:
//
//   inSingerApp        true when the app's Hook opened the page (?app in the address)
//   useBundledMediaPipe(MEDIAPIPE)
//                      face tracking from the APK (the workflow bundles MediaPipe
//                      and its model in mediapipe/), so the camera face works offline
//   routeSaves(bridge) "save a file" links (<a download> with a blob: or data: address)
//                      go to the app, which writes them to Downloads: a WebView
//                      cannot save such links on its own
//
// In a plain browser none of it is used.

export const inSingerApp = typeof location !== 'undefined'
  && new URLSearchParams(location.search).has('app');

// mediapipe/ sits next to src/ in the app's files, wherever the page is.
const bundled = (path) => new URL(`../../mediapipe/${path}`, import.meta.url).href;

export function useBundledMediaPipe(MEDIAPIPE) {
  Object.defineProperty(MEDIAPIPE, 'bundle', { get: () => bundled('vision_bundle.js'), configurable: true });
  Object.defineProperty(MEDIAPIPE, 'wasm', { get: () => bundled('wasm'), configurable: true });
  MEDIAPIPE.model = bundled('face_landmarker.task');
}

// The bytes go over in pieces of base64, so a long song never has to be one huge string.
const PIECE = 3 * 256 * 1024; // a multiple of 3: every piece's base64 stands alone

// music: a song for the phone's Music folder (bridge.saveMusicStart), else Downloads.
// blob: the bytes, when they are at hand already.
export async function saveThroughApp(bridge, href, name, { music = false, blob = null } = {}) {
  blob ??= await (await fetch(href)).blob();
  const start = music && bridge.saveMusicStart ? 'saveMusicStart' : 'saveStart';
  bridge[start](name || 'dotface-file', blob.type || 'application/octet-stream');
  for (let at = 0; at < blob.size; at += PIECE) {
    const bytes = new Uint8Array(await blob.slice(at, at + PIECE).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    bridge.saveChunk(btoa(text));
  }
  return bridge.saveEnd();
}

// Catches both kinds of save link: one tapped on the page and one clicked by
// code (link.click() on a link that is not on the page).
export function routeSaves(bridge) {
  if (!bridge?.saveStart) return;
  const isSave = (a) => a instanceof HTMLAnchorElement && a.hasAttribute('download') && /^(blob|data):/.test(a.href);
  const send = (a) => saveThroughApp(bridge, a.href, a.getAttribute('download')).catch((err) => {
    console.error('[dotface] save:', err);
    bridge.toast?.(`Not saved: ${err?.message ?? err}`);
  });
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (isSave(this)) send(this); else click.call(this);
  };
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a') : null;
    if (!isSave(a)) return;
    e.preventDefault();
    send(a);
  }, true);
}
