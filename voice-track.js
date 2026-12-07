// Song plus separated voice, for the lip sync and sing-along pages.
//
// The page's <audio> plays the full song. A hidden second element holds the
// singing voice alone, either pre-split (media/samples.js `vocals`) or split
// here from an uploaded song (src/audio/split.js). Lip sync follows the
// voice when there is one, else the song.
//
//   const voice = createVoiceTrack({ core, audio, bar });
//   voice.setSong(sample.file, { vocals: sample.vocals });
//   voice.setSong(URL.createObjectURL(file), { file });
//   audio.addEventListener('play', () => voice.play());

import { splitVocals } from './src/audio/split.js';

export function createVoiceTrack({ core, audio, bar = document.getElementById('bar') }) {
  const vocals = new Audio();
  vocals.preload = 'auto';
  let file = null;      // the song to split: an uploaded File, or a URL
  let owned = null;     // blob URL we made, to release later
  let busy = false;

  const button = document.createElement('button');
  button.textContent = 'Split voice';
  button.title = 'Separate the singing voice from the music (Demucs), so the mouth follows only the voice';
  const save = document.createElement('a');
  save.textContent = 'Save voice';
  save.style.cssText = 'margin:0 4px; color:#8cf; display:none;';
  const note = document.createElement('span');
  note.style.cssText = 'margin:0 4px; font:11px monospace; color:#cde;';
  bar?.append(button, save, note);

  // While splitting, everything else stops (music, camera, the face), so the
  // phone gives the split all it has. A cover says how far it is.
  const cover = document.createElement('div');
  cover.style.cssText = 'position:fixed; inset:0; z-index:10; display:none; align-items:center; justify-content:center;' +
    'flex-direction:column; gap:8px; background:#000e; color:#cde; font:14px monospace; text-align:center;';
  const coverText = document.createElement('div');
  const coverHint = document.createElement('div');
  coverHint.style.cssText = 'font-size:11px; opacity:0.6; max-width:80vw;';
  coverHint.textContent = 'Everything else is paused. The first split downloads the model (about 172 MB); then it takes about as long as the song.';
  cover.append(coverText, coverHint);
  document.body.append(cover);
  let camera = 'stopped';
  core.events.on('facetrack:status', ({ state }) => { if (!busy) camera = state; });

  function pauseAll() {
    const was = { running: core.running, camera: camera === 'running' || camera === 'loading' };
    audio.pause();
    core.events.emit('lipsync:stop');
    if (was.camera) core.events.emit('facetrack:stop');
    core.stop();
    cover.style.display = 'flex';
    return was;
  }
  function resumeAll(was) {
    cover.style.display = 'none';
    if (was.running) core.start();
    if (was.camera) core.events.emit('facetrack:start');
  }

  const show = () => {
    const has = !!vocals.getAttribute('src');
    button.disabled = busy || !file || has;
    if (!busy) note.textContent = has ? 'voice: separated' : file ? 'voice: mixed (press Split voice)' : 'voice: mixed';
  };

  function setVocals(src) {
    if (owned && owned !== src) URL.revokeObjectURL(owned);
    owned = src?.startsWith('blob:') ? src : null;
    if (src) vocals.src = src;
    else vocals.removeAttribute('src');
    save.style.display = owned ? '' : 'none';
    if (owned) save.href = owned;
    show();
  }

  function setSong(src, { vocals: voiceSrc = null, file: upload = null } = {}) {
    audio.src = src;
    file = upload ?? src; // a sample can be split too
    const name = (upload?.name ?? src.split('/').pop()).replace(/\.[^.]+$/, '');
    save.download = `${name}-voice.wav`;
    setVocals(voiceSrc);
  }

  function play() {
    const voice = vocals.getAttribute('src') ? vocals : null;
    core.events.emit('lipsync:play', { element: audio, vocals: voice });
  }

  button.onclick = async () => {
    if (!file || busy) return;
    busy = true;
    show();
    const was = pauseAll();
    note.textContent = 'loading splitter';
    coverText.textContent = 'Separating the voice: loading splitter';
    const started = performance.now();
    const names = { download: 'downloading model', decode: 'reading song', split: 'separating', encode: 'saving' };
    try {
      const song = typeof file === 'string' ? await (await fetch(file)).blob() : file;
      const { vocals: wav } = await splitVocals(song, {
        onProgress: ({ stage, progress }) => {
          note.textContent = `${names[stage] ?? stage} ${Math.round(progress * 100)}%`;
          coverText.textContent = `Separating the voice: ${note.textContent}`;
        },
      });
      busy = false;
      resumeAll(was);
      setVocals(URL.createObjectURL(wav));
      note.textContent = `voice: separated in ${Math.round((performance.now() - started) / 1000)} s`;
    } catch (err) {
      busy = false;
      resumeAll(was);
      console.error('[dotface] voice split failed', err);
      note.textContent = `split failed: ${err.message ?? err}`;
      button.disabled = false;
    }
  };

  show();
  return { setSong, play, vocals, button };
}
