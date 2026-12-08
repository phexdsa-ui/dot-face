// The music library: songs the singer can sing, from free catalogs on the
// web and from the phone. Data only: ui/library-panel.js shows it.
//
//   const lib = createLibrary({ fetch, app });   // both optional
//   const tracks = await lib.search('vocals', 'rain', { free: true });
//   const blob = await lib.load(track, (progress) => {});   // the song's bytes
//   credit(track)  // "Title" by Artist, CC BY 4.0, via ccMixter
//
// Sources (SOURCES below):
//   music    Openverse (api.openverse.org): Creative Commons music gathered
//            from Jamendo, ccMixter, Wikimedia and others. No key needed.
//   vocals   a cappella songs (Openverse, ccMixter left out: its files only
//            download in a browser that has visited the site, so they failed
//            in the app): the singing voice alone, no Split voice needed.
//   archive  Internet Archive items that carry a Creative Commons licence
//            or public domain mark.
//   samples  the songs that come with Pointella (media/samples.js), given
//            as createLibrary({ samples }); they work offline
//   phone    the phone's own songs: in the Android app the list Android
//            keeps (window.AndroidSing.songs()), in a browser picked files.
//
// Every web track carries its licence, its creator and a link to its page,
// because the licences ask for that credit wherever the song is used.
//
// free: true (the default) keeps only licences that allow any use, sharing
// and changes: CC0, public domain mark, CC BY, CC BY-SA. free: false adds
// NC (non-commercial) and ND (no derivatives). Phone songs are the owner's
// own and carry no licence here.
//
// Songs are fetched whole as bytes, so lip sync and Split voice can read
// them (a song played straight from another site is silent to Web Audio
// unless that site allows it). In the Android app the fetch goes through
// the app (app.net), which reads any site.

export const SOURCES = [
  { id: 'samples', label: 'Built in', about: 'Songs that come with Pointella: they play without the internet' },
  { id: 'music', label: 'Free music', about: 'Creative Commons songs from Jamendo, ccMixter, Wikimedia and more (Openverse)' },
  { id: 'vocals', label: 'Vocals', about: 'A cappella singing: the mouth follows it without Split voice' },
  { id: 'archive', label: 'Archive', about: 'Openly licensed and public domain recordings at the Internet Archive' },
  { id: 'phone', label: 'Phone', about: 'Songs on this phone' },
];

const PAGE = 20;

// ---------- licences ----------

// What a licence URL or name allows. kind: 'pd' | 'by' | 'by-sa' | 'nc' | 'nd' | null.
export function licence(urlOrName = '', version = '') {
  const s = String(urlOrName).toLowerCase();
  if (!s) return { kind: null, label: '', free: false, url: '' };
  const url = /^https?:/.test(s) ? String(urlOrName) : '';
  if (/publicdomain|cc0|pdm|public domain/.test(s)) {
    const label = /zero|cc0/.test(s) ? 'CC0' : 'Public domain';
    return { kind: 'pd', label, free: true, url };
  }
  // "by-nc-sa", "Attribution Noncommercial", "licenses/by-nd/3.0/" ...
  const nc = /(^|[-_\s/])nc([-_\s/]|$)|noncommercial|non-commercial/.test(s);
  const nd = /(^|[-_\s/])nd([-_\s/]|$)|noderiv|no deriv|no-deriv/.test(s);
  const sa = /(^|[-_\s/])sa([-_\s/]|$)|sharealike|share-alike|share alike/.test(s);
  const by = /(^|[-_\s/])by([-_\s/]|$)|attribution/.test(s) || nc || nd || sa;
  if (!by) return { kind: null, label: String(urlOrName), free: false, url };
  const v = version || (s.match(/\/(\d\.\d)\b/) || [])[1] || '';
  const parts = ['BY', nc && 'NC', nd && 'ND', sa && 'SA'].filter(Boolean).join('-');
  return {
    kind: nd ? 'nd' : nc ? 'nc' : sa ? 'by-sa' : 'by',
    label: `CC ${parts}${v ? ` ${v}` : ''}`,
    free: !nc && !nd,
    url,
  };
}

// The credit line the licences ask for.
export function credit(t) {
  if (!t) return '';
  const who = t.artist ? ` by ${t.artist}` : '';
  const lic = t.licence?.label ? `, ${t.licence.label}` : '';
  const via = t.via ? `, via ${t.via}` : '';
  return `"${t.title}"${who}${lic}${via}`;
}

const seconds = (v) => (Number.isFinite(+v) && +v > 0 ? +v : null);
const text = (v) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v)).trim();

// ---------- the sources' answers, turned into tracks ----------

// A track: { id, source, title, artist, duration (s or null), url (the
// audio), page (its page on the source), licence, via, voiceOnly }

// Openverse's source ids, as people know them.
const SITE_NAMES = { jamendo: 'Jamendo', ccmixter: 'ccMixter', wikimedia_audio: 'Wikimedia', wikimedia: 'Wikimedia',
  freesound: 'Freesound', europeana: 'Europeana', smithsonian: 'Smithsonian' };
const siteName = (id) => SITE_NAMES[id] ?? id;

export function fromOpenverse(json, { source = 'music', voiceOnly = false } = {}) {
  return (json?.results ?? []).filter((r) => r?.url).map((r) => ({
    id: `openverse:${r.id}`,
    source,
    title: text(r.title) || 'Untitled',
    artist: text(r.creator),
    duration: r.duration ? r.duration / 1000 : null, // Openverse gives milliseconds
    url: r.url,
    page: r.foreign_landing_url || '',
    licence: { ...licence(r.license_url || `cc-${r.license}`, r.license_version), url: r.license_url || '' },
    via: [siteName(text(r.source || r.provider)), 'Openverse'].filter(Boolean).join(' / '),
    voiceOnly,
  }));
}

export function fromCcMixter(json, { voiceOnly = true } = {}) {
  const list = Array.isArray(json) ? json : json?.results ?? [];
  return list.map((u) => {
    const files = u.files ?? [];
    const audio = files.find((f) => /mp3$/i.test(f.download_url ?? f.file_name ?? '')) ??
      files.find((f) => /audio/.test(f.file_format_info?.['media-type'] ?? f.file_format_info?.mime_type ?? ''));
    const url = audio?.download_url;
    if (!url) return null;
    return {
      id: `ccmixter:${u.upload_id ?? url}`,
      source: voiceOnly ? 'vocals' : 'music',
      title: text(u.upload_name) || 'Untitled',
      artist: text(u.user_real_name || u.user_name),
      duration: seconds(audio.file_format_info?.ps ? parseClock(audio.file_format_info.ps) : null),
      url,
      page: u.file_page_url || '',
      licence: { ...licence(u.license_url || u.license_name), url: u.license_url || '' },
      via: 'ccMixter',
      voiceOnly,
    };
  }).filter(Boolean);
}

// "3:25" -> 205
function parseClock(s) {
  const p = String(s).split(':').map(Number);
  return p.some((n) => !Number.isFinite(n)) ? null : p.reduce((a, n) => a * 60 + n, 0);
}

// The Internet Archive answers in two steps: a search for items, then each
// item's file list. These turn the search's docs into items and an item's
// metadata into a track.
export function fromArchiveSearch(json) {
  return (json?.response?.docs ?? [])
    .filter((d) => d.identifier && /creativecommons\.org/i.test(text(d.licenseurl)))
    .map((d) => ({
      identifier: d.identifier,
      title: text(d.title) || d.identifier,
      artist: text(d.creator),
      licenseurl: text(d.licenseurl),
    }));
}

export function fromArchiveItem(item, meta) {
  const files = meta?.files ?? [];
  const mp3 = files.find((f) => /mp3/i.test(f.format ?? '') && f.source !== 'metadata' && /\.mp3$/i.test(f.name))
    ?? files.find((f) => /\.mp3$/i.test(f.name ?? ''));
  if (!mp3) return null;
  return {
    id: `archive:${item.identifier}/${mp3.name}`,
    source: 'archive',
    title: text(mp3.title) || item.title,
    artist: text(mp3.creator || mp3.artist) || item.artist,
    duration: seconds(mp3.length?.includes?.(':') ? parseClock(mp3.length) : mp3.length),
    url: `https://archive.org/download/${encodeURIComponent(item.identifier)}/${mp3.name.split('/').map(encodeURIComponent).join('/')}`,
    page: `https://archive.org/details/${encodeURIComponent(item.identifier)}`,
    licence: licence(item.licenseurl),
    via: 'Internet Archive',
    voiceOnly: false,
  };
}

// media/samples.js entries.
export function fromSamples(list) {
  return (list ?? []).map((s, i) => ({
    id: `sample:${i}`,
    source: 'samples',
    title: s.title,
    artist: s.artist ?? '',
    duration: null,
    url: s.file,
    vocals: s.vocals ?? null,
    page: s.page ?? '',
    licence: licence(s.licence ?? ''),
    via: 'Pointella',
    voiceOnly: false,
  }));
}

// The Android app's list of the phone's songs.
export function fromPhone(list, net) {
  return (list ?? []).map((s) => ({
    id: `phone:${s.id}`,
    source: 'phone',
    title: s.title || 'Untitled',
    artist: s.artist && s.artist !== '<unknown>' ? s.artist : '',
    duration: s.duration ? s.duration / 1000 : null,
    url: net.phone(s.id),
    page: '',
    licence: null,
    via: '',
    voiceOnly: false,
  }));
}

// ---------- searching and loading ----------

const OPENVERSE = 'https://api.openverse.org/v1/audio/';
const ARCHIVE = 'https://archive.org/advancedsearch.php';
const ARCHIVE_META = 'https://archive.org/metadata/';

// The app's way to the web and to the phone's songs (WebAssets.java): any
// address through /net/?u=, and a phone song by its id.
export function appNet(root = 'https://appassets.androidplatform.net/') {
  return {
    url: (u) => `${root}net/?u=${encodeURIComponent(u)}`,
    phone: (id) => `${root}phone/audio/${encodeURIComponent(id)}`,
  };
}

export function createLibrary({ fetch: get = globalThis.fetch?.bind(globalThis), app = null, net = app ? appNet() : null, samples = [] } = {}) {
  const via = (u) => (net ? net.url(u) : u);
  const json = async (u) => {
    const res = await get(via(u));
    if (!res.ok) throw new Error(`${new URL(u).host} answered ${res.status}`);
    return res.json();
  };

  async function search(source, query = '', { free = true, page = 1 } = {}) {
    const q = query.trim();
    if (source === 'samples') {
      const want = q.toLowerCase();
      return fromSamples(samples).filter((t) => !want || `${t.title} ${t.artist}`.toLowerCase().includes(want));
    }
    if (source === 'music' || source === 'vocals') {
      const vocals = source === 'vocals';
      const words = vocals ? `${q} a cappella`.trim() : q || 'song';
      const p = new URLSearchParams({ q: words, page_size: PAGE, page });
      if (!vocals) p.set('category', 'music');
      // ccMixter's files only download in a browser that has visited ccmixter.org.
      p.set('excluded_source', 'ccmixter');
      // commercial + modification: CC0, public domain mark, BY, BY-SA only.
      if (free) p.set('license_type', 'commercial,modification');
      return fromOpenverse(await json(`${OPENVERSE}?${p}`), { source, voiceOnly: vocals }).filter((t) => !free || t.licence.free);
    }
    if (source === 'archive') {
      const words = q ? `(${q}) AND ` : '';
      const p = new URLSearchParams({ q: `${words}mediatype:audio AND licenseurl:*creativecommons.org*`, rows: PAGE, page, output: 'json' });
      for (const f of ['identifier', 'title', 'creator', 'licenseurl']) p.append('fl[]', f);
      p.append('sort[]', 'downloads desc');
      const items = fromArchiveSearch(await json(`${ARCHIVE}?${p}`))
        .filter((i) => !free || licence(i.licenseurl).free);
      const tracks = await Promise.all(items.map(async (i) => {
        try { return fromArchiveItem(i, await json(`${ARCHIVE_META}${encodeURIComponent(i.identifier)}`)); } catch { return null; }
      }));
      return tracks.filter(Boolean);
    }
    if (source === 'phone') {
      if (!app?.songs) return []; // in a browser the panel picks files instead
      const answer = app.songs();
      if (answer === 'ask') throw Object.assign(new Error('allow music access first'), { ask: true });
      const all = fromPhone(JSON.parse(answer || '[]'), net ?? appNet());
      const want = q.toLowerCase();
      return want ? all.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(want)) : all;
    }
    throw new Error(`no source "${source}"`);
  }

  // The song's bytes, with progress 0..1 when the size is known.
  async function load(track, onProgress = () => {}) {
    const res = await get(track.source === 'phone' || track.source === 'samples' ? track.url : via(track.url));
    if (!res.ok) throw new Error(`the song did not load (${res.status})`);
    const size = +res.headers?.get?.('content-length') || 0;
    if (!res.body?.getReader || !size) return res.blob();
    const reader = res.body.getReader();
    const parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      onProgress(Math.min(1, got / size));
    }
    return new Blob(parts, { type: res.headers.get('content-type') || 'audio/mpeg' });
  }

  return { search, load, net };
}
