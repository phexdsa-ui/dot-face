// The IG event page (ig/event.html): the steps of an event run, what was
// read, and the app's answers. The rules live in ig/event-logic.js.
//
// The app (IgEventActivity.java) gives window.Android:
//   igSettings()            '{"url": "...", "key": true}' (the key itself stays in the app)
//   igSaveSettings(url, key) key '' = keep the saved one
//   igRun(json)             a job in the game: {job: 'create', names: [..]} |
//                           {job: 'read', active, passive} | {job: 'post', threads, active, passive}.
//                           The page steps aside (the game comes to the front); the
//                           result is there when the page shows again: igLast().
//   igLast()                the last job's result as JSON, or ''
//   igSheet(json)           the sheet script ({action: 'copy' | 'fill' | 'orders', ...});
//                           the answer comes back as window.igSheetDone(json)
//   openOutside(url)        a link in the browser (the sheet, the setup doc)
// The app calls window.igResume() when the page shows again.

import { threadNames, reviewRows, sheetRows, orderPosts, needsLook } from './event-logic.js';

const KEY = 'pointella:ig:event';
const app = window.Android ?? null;
const $ = (id) => document.getElementById(id);

const blank = () => ({ date: '', time: '', active: [], passive: [], seen: 0, created: [], sheet: null, orders: null, posted: null });
let st = load();
let kind = 'active';

function load() {
  try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return blank(); }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* private */ } }

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const note = (id, text, bad = false) => { const el = $(id); el.textContent = text; el.classList.toggle('bad', bad); };
const names = () => threadNames(st.date, st.time);

// ---------- asking before anything touches the game or the sheet ----------

function ask(title, text, yes = 'Go') {
  return new Promise((resolve) => {
    $('ask-title').textContent = title;
    $('ask-text').textContent = text;
    $('ask-yes').textContent = yes;
    $('ask').classList.add('show');
    const done = (v) => { $('ask').classList.remove('show'); $('ask-yes').onclick = $('ask-no').onclick = null; resolve(v); };
    $('ask-yes').onclick = () => done(true);
    $('ask-no').onclick = () => done(false);
  });
}

function run(job) {
  if (!app?.igRun) { note(`${job.job}-note`, 'Only in the app', true); return; }
  const err = app.igRun(JSON.stringify(job));
  if (err) note(`${job.job}-note`, err, true);
}

// ---------- 1 when ----------

function paintWhen() {
  $('date').value = st.date;
  $('time').value = st.time;
  const n = names();
  $('names').innerHTML = n
    ? Object.values(n).map((x) => `<div>💬 <b>${esc(x)}</b></div>`).join('')
    : '<div>Pick the date and time.</div>';
  $('s-when').classList.toggle('done', !!n);
}
for (const id of ['date', 'time']) {
  $(id).addEventListener('change', () => { st[id] = $(id).value; save(); paint(); });
}

// ---------- 2 create ----------

$('create').addEventListener('click', async () => {
  const n = names();
  if (!n) { note('create-note', 'Pick the date and time first', true); return; }
  if (!await ask('Create four threads?', `${Object.values(n).join(', ')}. With all alliance members.`)) return;
  note('create-note', 'Creating in the game…');
  run({ job: 'create', names: Object.values(n) });
});

// ---------- 3 read and review ----------

$('read').addEventListener('click', async () => {
  const n = names();
  if (!n) { note('read-note', 'Pick the date and time first', true); return; }
  if (st.active.length + st.passive.length && !await ask('Read again?', 'What was read and changed here so far is replaced.', 'Read again')) return;
  note('read-note', 'Reading in the game…');
  run({ job: 'read', active: n.active, passive: n.passive });
});

for (const b of document.querySelectorAll('#kinds button')) {
  b.addEventListener('click', () => { kind = b.dataset.kind; paintPosts(); });
}

function paintPosts() {
  const rows = { active: reviewRows(st.active, 'active'), passive: reviewRows(st.passive, 'passive') };
  $('kinds').hidden = !(st.active.length + st.passive.length);
  for (const b of document.querySelectorAll('#kinds button')) b.classList.toggle('on', b.dataset.kind === kind);
  $('n-active').textContent = sheetRows(rows.active, 'active').length;
  $('n-passive').textContent = sheetRows(rows.passive, 'passive').length;
  const list = $('posts');
  list.textContent = '';
  rows[kind].forEach((r, i) => {
    const el = document.createElement('div');
    el.className = `post${r.flags.length && !r.dropped ? ' flagged' : ''}${r.dropped ? ' dropped' : ''}`;
    el.dataset.i = i;
    const value = kind === 'active'
      ? (r.power == null ? '?' : `${r.power}${r.reliable ? ' !' : ''}${r.accounts > 1 ? ` ×${r.accounts}` : ''}`)
      : (r.pull == null ? '?' : `#${r.pull}`);
    el.innerHTML = `<input class="name" value="${esc(r.name)}" aria-label="Name">
      <input class="text" value="${esc(r.text)}" aria-label="Post">
      <button class="pt-disc sm del" title="${r.dropped ? 'Keep' : 'Leave out'}">${r.dropped ? '↩' : '✕'}</button>
      <div class="flags"><span class="pt-chip"><span class="pt-mood" style="color: var(--mood-${r.flags.length ? 'amber' : 'mint'})"></span>${esc(value)}</span>${
        r.flags.map((f) => `<span class="pt-chip">${esc(f)}</span>`).join('')}${
        r.accounts > 1 && !r.dropped ? '<button class="pt-chip second">＋ 2nd account</button>' : ''}</div>`;
    const post = st[kind][i];
    el.querySelector('.name').addEventListener('change', (e) => { post.name = e.target.value; save(); paintPosts(); });
    el.querySelector('.text').addEventListener('change', (e) => { post.text = e.target.value; save(); paintPosts(); });
    // Leave out: the post stays in the list (greyed), so it can come back.
    el.querySelector('.del').addEventListener('click', () => { post.out = !post.out; save(); paintPosts(); });
    el.querySelector('.second')?.addEventListener('click', () => {
      st[kind].splice(i + 1, 0, { name: '', text: post.text.replace(/\(?\s*\d\s*x\s*\)?/i, '').trim() });
      post.text = post.text.replace(/\(?\s*\d\s*x\s*\)?/i, '').trim();
      save(); paintPosts();
      list.querySelector(`.post[data-i="${i + 1}"] .name`)?.focus();
    });
    if (post.out) { el.classList.add('dropped'); el.querySelector('.del').textContent = '↩'; }
    list.append(el);
  });
  const look = needsLook(rows.active) + needsLook(rows.passive);
  if (st.active.length + st.passive.length) {
    note('read-note', `${rows.active.length} active and ${rows.passive.length} passive posts${look ? `, ${look} to look at (yellow)` : ''}.`);
  }
  $('s-read').classList.toggle('done', st.active.length + st.passive.length > 0);
}

/** What goes to the sheet: the review's rows without the ones left out. */
function chosen(k) {
  const rows = reviewRows(st[k], k).map((r, i) => ({ ...r, dropped: r.dropped || !!st[k][i].out }));
  return sheetRows(rows, k);
}

// ---------- 4 sheet ----------

let sheetWait = null;
window.igSheetDone = (json) => {
  let r;
  try { r = typeof json === 'string' ? JSON.parse(json) : json; } catch { r = { ok: false, error: 'The script answered something odd' }; }
  const w = sheetWait;
  sheetWait = null;
  w?.(r);
};
function sheet(req) {
  return new Promise((resolve) => {
    if (!app?.igSheet) { resolve({ ok: false, error: 'Only in the app' }); return; }
    sheetWait = resolve;
    app.igSheet(JSON.stringify(req));
  });
}

$('sheet').addEventListener('click', async () => {
  if (!st.date || !st.time) { note('sheet-note', 'Pick the date and time first', true); return; }
  const active = chosen('active'), passive = chosen('passive');
  if (!active.length && !passive.length) { note('sheet-note', 'Read the signups first', true); return; }
  const look = needsLook(reviewRows(st.active, 'active')) + needsLook(reviewRows(st.passive, 'passive'));
  const text = `${active.length} active, ${passive.length} passive${look ? `. ${look} posts are still yellow: they go in as written.` : '.'}`;
  if (!await ask(st.sheet ? 'Fill the sheet again?' : 'Copy the sheet and fill it?', text)) return;
  if (!st.sheet) {
    note('sheet-note', 'Copying the last event…');
    const r = await sheet({ action: 'copy', date: st.date, time: st.time });
    if (!r.ok) { note('sheet-note', r.error ?? 'Could not copy', true); return; }
    st.sheet = { id: r.id, name: r.name, url: r.url, from: r.from };
    save();
  }
  note('sheet-note', 'Filling…');
  const f = await sheet({ action: 'fill', id: st.sheet.id, active, passive });
  if (!f.ok) { note('sheet-note', f.error ?? 'Could not fill', true); return; }
  st.sheet.filled = Date.now();
  save();
  paintSheet();
});

function paintSheet() {
  const s = st.sheet;
  $('s-sheet').classList.toggle('done', !!s?.filled);
  if (!s) return;
  const el = $('sheet-note');
  el.classList.remove('bad');
  el.innerHTML = `${s.filled ? 'Filled' : 'Copied, not filled yet'}: <a href="#" id="open-sheet">${esc(s.name)}</a>${s.from ? ` (from ${esc(s.from)})` : ''}`;
  $('open-sheet').onclick = (e) => { e.preventDefault(); app?.openOutside?.(s.url); };
}

// ---------- 5 orders ----------

$('orders').addEventListener('click', async () => {
  if (!st.sheet) { note('post-note', 'Make the sheet first', true); return; }
  note('post-note', 'Reading the Orders tab…');
  const r = await sheet({ action: 'orders', id: st.sheet.id });
  if (!r.ok) { note('post-note', r.error ?? 'Could not read the orders', true); return; }
  st.orders = { active: orderPosts(r.active), passive: orderPosts(r.passive) };
  save();
  paintOrders();
});

$('post').addEventListener('click', async () => {
  const n = names();
  if (!n || !st.orders) return;
  const { active, passive } = st.orders;
  if (!await ask('Post the orders?', `${active.length} posts in ${n.activeOrders} and ${passive.length} in ${n.passiveOrders}. Tap the face to stop.`, 'Post')) return;
  note('post-note', 'Posting in the game…');
  run({ job: 'post', threads: { active: n.activeOrders, passive: n.passiveOrders }, active, passive });
});

function paintOrders() {
  const o = st.orders;
  $('post').disabled = !o || !(o.active.length + o.passive.length);
  $('order-list').innerHTML = o
    ? [...o.active.map((x) => `<div>🟠 ${esc(x)}</div>`), ...o.passive.map((x) => `<div>🔵 ${esc(x)}</div>`)].join('')
    : '';
  if (o) note('post-note', `${o.active.length} active and ${o.passive.length} passive orders.${st.posted ? ` Posted: ${st.posted}.` : ''}`);
  $('s-post').classList.toggle('done', !!st.posted);
}

// ---------- the app's answers ----------

function take(r) {
  if (!r || !r.at || r.at <= st.seen) return;
  st.seen = r.at;
  const id = r.job === 'create' ? 'create-note' : r.job === 'read' ? 'read-note' : 'post-note';
  if (r.job === 'create') {
    st.created = r.made ?? [];
    $('s-create').classList.toggle('done', !!r.ok);
  }
  if (r.job === 'read' && (r.active?.length || r.passive?.length)) {
    st.active = (r.active ?? []).map((p) => ({ name: p.name, text: p.text }));
    st.passive = (r.passive ?? []).map((p) => ({ name: p.name, text: p.text }));
  }
  if (r.job === 'post') st.posted = `${r.sent?.active ?? 0} active, ${r.sent?.passive ?? 0} passive`;
  save();
  paint();
  if (!r.ok) note(id, r.error || 'Stopped', true);
  else if (r.job === 'create') note(id, `Made: ${(r.made ?? []).join(', ')}`);
  else if (r.job === 'post') note(id, `Posted ${st.posted}.`);
}
window.igResume = () => {
  try { take(JSON.parse(app?.igLast?.() || 'null')); } catch { /* nothing yet */ }
};

// ---------- setup ----------

function paintSetup() {
  let s = {};
  try { s = JSON.parse(app?.igSettings?.() || '{}'); } catch { /* none */ }
  $('url').value = s.url ?? '';
  $('key').placeholder = s.key ? 'saved (unchanged)' : 'not set';
  if (!s.url) note('setup-note', 'Not set up: steps 4 and 5 need the sheet script.');
}
$('save').addEventListener('click', () => {
  const url = $('url').value.trim();
  if (url && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) { note('setup-note', 'That is not a web app address (…/exec)', true); return; }
  app?.igSaveSettings?.(url, $('key').value);
  $('key').value = '';
  note('setup-note', 'Saved');
  paintSetup();
});
$('help').addEventListener('click', () => app?.openOutside?.('https://github.com/phexdsa-ui/pointella/blob/main/docs/app/ig-event.md'));
$('reset').addEventListener('click', async () => {
  if (!await ask('Start a new event?', 'The date, the posts read and the sheet link here are forgotten. Nothing in the game or the sheet changes.', 'Start over')) return;
  st = { ...blank(), seen: st.seen };
  save();
  paint();
  for (const id of ['create-note', 'read-note', 'sheet-note', 'post-note']) note(id, '');
});

function paint() {
  paintWhen();
  paintPosts();
  paintSheet();
  paintOrders();
  $('s-create').classList.toggle('done', st.created.length > 0);
}

paint();
paintSetup();
window.igResume();
window.igEvent = { get state() { return st; }, paint };
