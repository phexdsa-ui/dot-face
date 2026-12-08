// The music library screen: pick a source, search, tap a song to sing it.
// The data comes from src/audio/library.js.
//
//   const panel = createLibraryPanel({ library, onPick, onSave, onSplit, app });
//   panel.open('vocals'); panel.close(); panel.opened; panel.el; panel.dispose();
//
// onPick gets the chosen track (and, for a file picked in a browser,
// track.file); the panel shows the row busy until onPick settles, and
// closes when it succeeds. Each row shows the licence and links to the
// song's page. With onSave, each song that is not on the phone already gets
// a ⬇ button that keeps a copy (the page saves it). With onSplit, each song
// that is not just a voice already (Vocals, a sample with its voice file)
// gets a ✂ button that splits its voice off right in the list:
//   onSplit(track, { onProgress({ stage, progress }), signal }) -> Promise
// The row shows a progress bar and a ✕ that aborts (signal); the song's
// other buttons are locked meanwhile, and one split runs at a time. Once
// split, the row says so (hasVoice(track) tells the panel after a new search). "Free licences only" (on by default) hides NC and ND songs.
// app: window.AndroidSing in the Android app, for the phone's own songs
// (songs(), askSongs()); a browser lists picked files under Phone instead.

import { SOURCES, credit } from '../src/audio/library.js';

const STYLE_ID = 'library-panel-style';
const STYLE = `
.lib { position: fixed; inset: 0; z-index: 8; display: flex; justify-content: center; background: #000a;
  font: 13px system-ui, sans-serif; color: #cde; }
.lib[hidden] { display: none; }
.lib-box { width: 100%; max-width: 520px; display: flex; flex-direction: column; gap: 8px; box-sizing: border-box;
  padding: max(10px, env(safe-area-inset-top)) 10px max(10px, env(safe-area-inset-bottom));
  background: #0b1626f2; border-left: 1px solid #6af5; border-right: 1px solid #6af5; }
.lib-head { display: flex; align-items: center; gap: 8px; }
.lib-head h2 { flex: 1; margin: 0; font-size: 15px; font-weight: 600; }
.lib button, .lib input[type=search] { font: inherit; color: inherit; background: #0b1626; border: 1px solid #6af6;
  border-radius: 10px; padding: 8px 10px; }
.lib button { cursor: pointer; touch-action: manipulation; }
.lib button:disabled { opacity: .4; cursor: default; }
.lib-tabs { display: flex; gap: 6px; }
.lib-tabs button { flex: 1; padding: 8px 4px; }
.lib-tabs [aria-selected=true] { background: #6af; color: #012; border-color: #9cf; }
.lib-find { display: flex; gap: 6px; }
.lib-find input { flex: 1; min-width: 0; }
.lib-about { font-size: 11px; opacity: .7; margin: 0 2px; display: flex; justify-content: space-between; gap: 8px; align-items: center; }
.lib-about label { white-space: nowrap; }
.lib-list { flex: 1; overflow-y: auto; margin: 0; padding: 0; list-style: none; overscroll-behavior: contain; }
.lib-list li { display: flex; align-items: center; gap: 8px; padding: 8px 4px; border-bottom: 1px solid #6af2; }
.lib-list .lib-play { flex: none; width: 40px; height: 40px; border-radius: 50%; padding: 0; }
.lib-list .lib-busy { animation: lib-pulse .8s ease-in-out infinite alternate; }
@keyframes lib-pulse { from { box-shadow: 0 0 0 0 #6af0; } to { box-shadow: 0 0 0 5px #6af9; } }
.lib-text { flex: 1; min-width: 0; }
.lib-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lib-meta { font-size: 11px; opacity: .7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lib-badge { display: inline-block; padding: 0 5px; margin-right: 4px; border-radius: 6px; font-size: 10px;
  background: #2a4; color: #fff; }
.lib-badge.nc, .lib-badge.nd { background: #b82; }
.lib-list a { color: #8cf; flex: none; padding: 6px; text-decoration: none; }
.lib-list li { flex-wrap: wrap; }
.lib-progress { flex: 1 0 100%; display: flex; align-items: center; gap: 8px; font-size: 11px; }
.lib-progress[hidden] { display: none; }
.lib-progress progress { flex: 1; height: 8px; accent-color: #6af; }
.lib-progress button { width: 32px; height: 32px; border-radius: 50%; padding: 0; flex: none; }
.lib-voice { color: #9e9; font-size: 11px; margin-left: 4px; }
.lib-list .lib-save, .lib-list .lib-split { flex: none; width: 36px; height: 36px; border-radius: 50%; padding: 0; }
.lib-note { min-height: 1.2em; font-size: 12px; margin: 0 2px; }
.lib-more { align-self: center; }
`;

const clock = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

export function createLibraryPanel({ library, onPick, onSave = null, onSplit = null, hasVoice = () => false, app = null, parent = document.body }) {
  if (!document.getElementById(STYLE_ID)) {
    document.head.append(Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: STYLE }));
  }
  const el = document.createElement('div');
  el.className = 'lib';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Music library');
  el.innerHTML = `<div class="lib-box">
    <div class="lib-head"><h2>Library</h2><button class="lib-close" aria-label="Close">✕</button></div>
    <div class="lib-tabs" role="tablist"></div>
    <form class="lib-find"><input type="search" placeholder="Search songs" aria-label="Search"><button>Search</button></form>
    <div class="lib-about"><span class="lib-what"></span><label><input type="checkbox" class="lib-free" checked> Free licences only</label></div>
    <div class="lib-note" aria-live="polite"></div>
    <ul class="lib-list"></ul>
    <button class="lib-more" hidden>More</button>
  </div>`;
  parent.append(el);
  const $ = (s) => el.querySelector(s);
  const input = $('.lib-find input');
  const free = $('.lib-free');
  const list = $('.lib-list');
  const note = $('.lib-note');
  const more = $('.lib-more');

  let source = 'samples';
  let page = 1;
  let turn = 0;            // a newer search makes an older answer stale
  let picked = [];         // files picked in a browser (Phone)
  let busy = false;

  const tabs = SOURCES.map((s) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: s.label, title: s.about });
    b.setAttribute('role', 'tab');
    b.onclick = () => {
      if (splitting) { note.textContent = 'a split is running: wait for it or press ✕'; return; }
      source = s.id; showTabs(); run();
    };
    $('.lib-tabs').append(b);
    return [s.id, b];
  });
  function showTabs() {
    for (const [id, b] of tabs) b.setAttribute('aria-selected', String(id === source));
    $('.lib-what').textContent = SOURCES.find((s) => s.id === source).about;
    free.parentElement.hidden = source === 'phone' || source === 'samples';
  }

  function row(track) {
    const li = document.createElement('li');
    const play = Object.assign(document.createElement('button'), { className: 'lib-play', textContent: '▶', type: 'button' });
    play.setAttribute('aria-label', `Sing ${track.title}`);
    play.onclick = () => pick(track, play);
    const textBox = document.createElement('div');
    textBox.className = 'lib-text';
    const title = Object.assign(document.createElement('div'), { className: 'lib-title', textContent: track.title });
    const meta = document.createElement('div');
    meta.className = 'lib-meta';
    if (track.licence?.label) {
      meta.append(Object.assign(document.createElement('span'), { className: `lib-badge ${track.licence.kind ?? ''}`, textContent: track.licence.label }));
    }
    meta.append([track.artist, clock(track.duration), track.via].filter(Boolean).join(' · '));
    textBox.append(title, meta);
    li.append(play, textBox);
    if (onSplit && !track.voiceOnly && !track.vocals) {
      const split = Object.assign(document.createElement('button'), { className: 'lib-split', textContent: '✂', type: 'button' });
      split.setAttribute('aria-label', `Split the voice of ${track.title}`);
      split.title = 'Split voice: the mouth then follows only the singing';
      split.onclick = () => splitRow(track, li);
      li.append(split);
      if (hasVoice(track)) markSplit(li);
    }
    if (onSave && track.source !== 'phone') {
      const save = Object.assign(document.createElement('button'), { className: 'lib-save', textContent: '⬇', type: 'button' });
      save.setAttribute('aria-label', `Save ${track.title} to the phone`);
      save.onclick = () => keep(track, save);
      li.append(save);
    }
    if (track.page) {
      const a = Object.assign(document.createElement('a'), { href: track.page, target: '_blank', rel: 'noopener', textContent: '↗' });
      a.title = `Open its page: ${credit(track)}`;
      li.append(a);
    }
    li.track = track;
    return li;
  }

  // ---------- ✂ in the row ----------
  let splitting = null; // { li, controller } while a split runs
  const STAGES = { download: 'getting the splitter', decode: 'reading the song', split: 'splitting', encode: 'saving', load: 'loading the song' };

  function markSplit(li) {
    const title = li.querySelector('.lib-title');
    if (!title.querySelector('.lib-voice')) title.append(Object.assign(document.createElement('span'), { className: 'lib-voice', textContent: '· voice split' }));
    const split = li.querySelector('.lib-split');
    if (split) { split.dataset.done = '1'; split.disabled = true; split.title = 'The voice is split: ▶ sings with it'; }
  }

  function lockRow(li, on) {
    for (const b of li.querySelectorAll('.lib-play, .lib-save, .lib-split')) b.disabled = on || (b.classList.contains('lib-split') && b.dataset.done === '1');
  }

  async function splitRow(track, li) {
    if (splitting) { note.textContent = 'one split at a time: wait for it or press ✕'; return; }
    const controller = new AbortController();
    splitting = { li, controller };
    const bar = document.createElement('div');
    bar.className = 'lib-progress';
    const label = document.createElement('span');
    const meter = Object.assign(document.createElement('progress'), { max: 1, value: 0 });
    const stop = Object.assign(document.createElement('button'), { type: 'button', textContent: '✕' });
    stop.setAttribute('aria-label', 'Stop splitting');
    stop.onclick = () => controller.abort();
    bar.append(label, meter, stop);
    li.append(bar);
    lockRow(li, true);
    li.querySelector('.lib-split')?.classList.add('lib-busy');
    label.textContent = 'starting';
    note.textContent = '';
    const started = performance.now();
    try {
      await onSplit(track, {
        signal: controller.signal,
        onProgress: ({ stage, progress }) => {
          label.textContent = `${STAGES[stage] ?? stage} ${Math.round((progress ?? 0) * 100)}%`;
          if (Number.isFinite(progress)) meter.value = progress; else meter.removeAttribute('value');
        },
      });
      bar.remove();
      lockRow(li, false);
      const split = li.querySelector('.lib-split');
      if (split) split.dataset.done = '1';
      markSplit(li);
      note.textContent = `voice of "${track.title}" split in ${Math.round((performance.now() - started) / 1000)} s: ▶ sings with it`;
    } catch (err) {
      bar.remove();
      lockRow(li, false);
      note.textContent = controller.signal.aborted ? 'splitting stopped' : `split failed: ${err?.message ?? err}`;
    } finally {
      li.querySelector('.lib-split')?.classList.remove('lib-busy');
      splitting = null;
    }
  }

  async function pick(track, button, run = onPick) {
    if (busy) return;
    busy = true;
    button.classList.add('lib-busy');
    note.textContent = `loading "${track.title}"`;
    try {
      await run(track);
      note.textContent = '';
      close();
    } catch (err) {
      note.textContent = `${err?.message ?? err}`;
    } finally {
      busy = false;
      button.classList.remove('lib-busy');
    }
  }

  async function keep(track, button) {
    if (button.disabled) return;
    button.disabled = true;
    button.classList.add('lib-busy');
    note.textContent = `saving "${track.title}"`;
    try {
      const where = await onSave(track);
      note.textContent = `saved "${track.title}"${where ? ` to ${where}` : ''}`;
      button.textContent = '✓';
    } catch (err) {
      note.textContent = `not saved: ${err?.message ?? err}`;
      button.disabled = false;
    } finally {
      button.classList.remove('lib-busy');
    }
  }

  // Phone in a browser: songs picked from the device, kept for this visit.
  function pickFiles() {
    const chooser = Object.assign(document.createElement('input'), { type: 'file', accept: 'audio/*', multiple: true });
    chooser.onchange = () => {
      for (const file of chooser.files ?? []) {
        picked.push({ id: `file:${file.name}:${file.size}`, source: 'phone', title: file.name.replace(/\.[^.]+$/, ''),
          artist: '', duration: null, url: URL.createObjectURL(file), page: '', licence: null, via: '', voiceOnly: false, file });
      }
      run();
    };
    chooser.click();
  }

  async function run({ append = false } = {}) {
    const mine = ++turn;
    if (splitting && !append) { note.textContent = 'a split is running: wait for it or press ✕'; return; } // its row would go
    if (!append) { page = 1; list.replaceChildren(); }
    more.hidden = true;
    const q = input.value;
    if (source === 'phone' && !app?.songs) {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Pick songs on this device' });
      button.onclick = pickFiles;
      const want = q.trim().toLowerCase();
      const shown = picked.filter((t) => !want || t.title.toLowerCase().includes(want));
      const li = document.createElement('li');
      li.append(button);
      list.replaceChildren(li, ...shown.map(row));
      note.textContent = shown.length ? '' : 'Songs you pick stay here until the page closes.';
      return;
    }
    note.textContent = 'searching';
    try {
      const tracks = await library.search(source, q, { free: free.checked, page });
      if (mine !== turn) return;
      list.append(...tracks.map(row));
      note.textContent = list.children.length ? '' : 'nothing found';
      more.hidden = source === 'phone' || source === 'samples' || tracks.length < 10;
    } catch (err) {
      if (mine !== turn) return;
      if (err?.ask && app?.askSongs) {
        note.textContent = '';
        const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Allow access to your music' });
        button.onclick = () => app.askSongs();
        const li = document.createElement('li');
        li.append(button);
        list.replaceChildren(li);
        return;
      }
      note.textContent = `could not search: ${err?.message ?? err}`;
    }
  }

  $('.lib-find').onsubmit = (e) => { e.preventDefault(); run(); };
  free.onchange = () => run();
  more.onclick = () => { page += 1; run({ append: true }); };
  $('.lib-close').onclick = () => close();
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  const onKey = (e) => { if (e.key === 'Escape' && !el.hidden) { e.stopPropagation(); close(); } };
  addEventListener('keydown', onKey, true);
  // The app says when Android allowed music access.
  const onSongs = () => { if (!el.hidden && source === 'phone') run(); };
  addEventListener('android-songs', onSongs);

  function open(which = source) {
    el.hidden = false;
    if (splitting) return; // the list stays as it is while a split runs
    source = which;
    showTabs();
    run();
  }
  function close() { el.hidden = true; } // a running split goes on; its row shows it when the Library opens again

  showTabs();
  return {
    open, close, el, run,
    get opened() { return !el.hidden; },
    get source() { return source; },
    get splitting() { return !!splitting; },
    dispose() { removeEventListener('keydown', onKey, true); removeEventListener('android-songs', onSongs); el.remove(); },
  };
}
