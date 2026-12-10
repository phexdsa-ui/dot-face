// Game mode's quick list (Phex 2026-12-10): in game mode a short tap on the
// face opens a list of rows beside it instead of the big ring. The face
// stays where it is (the app widens its window on the side with more room
// and says where the face sits in it); every further tap on the face moves
// on to the next list, and the face's colour and a small circle on it say
// which list is open:
//   Switch (the game's accounts) -> Say -> Discord -> More -> closed.
// A row acts like the ring's button it comes from: a row with a ring of its
// own (Discord's Messages, More's Which) shows that ring's rows in the list,
// with Back; one that changes its neighbours stays; the rest act and close.
// A tap off the face and off the rows closes it (overlay.html).

export const LISTS = [
  { id: 'switch', icon: '🔀', label: 'Switch', scheme: 'blue' },
  { id: 'say', icon: '⌨️', label: 'Say', scheme: 'green', ring: 'gameSay' },
  { id: 'discord', icon: '💬', label: 'Discord', scheme: 'rose', ring: 'discord' },
  { id: 'more', icon: '☰', label: 'More', scheme: 'white' },
];
export const ROW = 46; // px a row takes (44 + gap)
const PAD = 8;


const value = (v) => (typeof v === 'function' ? v() : v);

/**
 * root: <html>; face: the face's element; el: the list's element; badge: the
 * small circle on the face; items(id): the rows of a list; ring(name): the
 * rows of a ring (a nested list); usable(item): shown here (feature, app);
 * prepare(id): a list may need something first (Say: its texts);
 * tint(scheme | null): the face's colour for a list, null = back to its own;
 * close(): the menu closes (the app shrinks the window again).
 */
export function createQuick({ root, face, el, badge, items, ring, usable = () => true, prepare = () => {}, tint = () => {}, close }) {
  const st = { open: false, index: 0, nested: null, page: 0, geo: null };

  // The window's size: the app says it in geo (it grows the window only
  // after the page has placed the face), else the page's own.
  const height = () => st.geo?.H ?? innerHeight;

  function place(geo) {
    const W = geo?.W ?? innerWidth, H = geo?.H ?? innerHeight;
    // Where the face sits in the (widened) window; without one, as it is.
    const g = geo ?? (() => {
      const r = face.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height, side: r.left + r.width / 2 < W / 2 ? 'right' : 'left' };
    })();
    st.geo = g;
    face.style.setProperty('--qx', `${g.x}px`);
    face.style.setProperty('--qy', `${g.y}px`);
    face.style.setProperty('--qw', `${g.w}px`);
    face.style.setProperty('--qh', `${g.h}px`);
    const room = g.side === 'right' ? W - (g.x + g.w) - PAD * 2 : g.x - PAD * 2;
    el.style.width = `${Math.max(120, room)}px`;
    el.style.left = g.side === 'right' ? `${g.x + g.w + PAD}px` : `${Math.max(PAD, g.x - PAD - Math.max(120, room))}px`;
    el.dataset.side = g.side;
    return H;
  }

  // How many rows fit in the window's height (Phex: as many as fit, 7 and more).
  const fits = () => Math.max(3, Math.floor((height() - PAD * 2) / ROW));

  function rows() {
    const list = LISTS[st.index];
    const raw = st.nested ? value(ring(st.nested)) ?? [] : value(items(list.id)) ?? [];
    let shown = raw.filter((it) => usable(it) && !it.hold && !(st.nested ? false : it.back));
    if (st.nested) {
      // Back where the ring's own Back goes (a message -> the messages), else to the list.
      const to = raw.find((it) => it.back)?.ring;
      const up = !to || to === 'main' || to === 'tools' || to === list.ring ? null : to;
      shown = shown.filter((it) => !it.back);
      shown.push({ icon: '↩', label: 'Back', quickBack: true, to: up });
    }
    const max = fits();
    if (shown.length <= max) return shown;
    const per = max - 1;
    const pages = Math.ceil(shown.length / per);
    st.page %= pages;
    return [...shown.slice(st.page * per, st.page * per + per),
      { icon: '⏭️', label: `More ${st.page + 1}/${pages}`, quickPage: true }];
  }

  function show() {
    const list = LISTS[st.index];
    tint(list.scheme);
    badge.textContent = st.nested ? '↪' : list.icon;
    badge.dataset.list = list.id;
    badge.classList.add('show');
    el.textContent = '';
    const shown = rows();
    for (const it of shown) {
      const b = document.createElement('button');
      b.className = 'qrow';
      const paint = () => {
        b.innerHTML = `<b>${value(it.icon) ?? ''}</b><span>${value(it.label) ?? ''}</span>`;
        b.classList.toggle('lit', !!it.on?.());
      };
      paint();
      b.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        const r = b.getBoundingClientRect(), m = 6; // slid off: nothing
        if (e.clientX < r.left - m || e.clientX > r.right + m || e.clientY < r.top - m || e.clientY > r.bottom + m) return;
        pick(it);
      });
      el.append(b);
    }
    // Next to the face, as high as its middle allows, inside the window.
    const g = st.geo;
    const h = shown.length * ROW;
    const top = Math.min(Math.max(PAD, g.y + g.h / 2 - h / 2), Math.max(PAD, height() - h - PAD));
    el.style.top = `${top}px`;
    root.classList.add('qshown');
  }

  function pick(it) {
    if (it.quickBack) { st.nested = it.to ?? null; st.page = 0; show(); return; }
    if (it.quickPage) { st.page++; show(); return; }
    if (it.ring) {
      it.act?.();
      const list = LISTS[st.index];
      if (it.back || it.ring === 'main' || it.ring === 'tools' || it.ring === list.ring) { st.nested = null; st.page = 0; show(); return; }
      st.nested = it.ring;
      st.page = 0;
      show();
      return;
    }
    it.act?.();
    if (it.stay || it.again || it.keepOpen) show();
    else close();
  }

  return {
    get open() { return st.open; },
    get list() { return st.open ? LISTS[st.index].id : null; },
    get nested() { return st.nested; },
    /** The app widened the window: geo = where the face sits in it ({x, y, w, h, side}, CSS px). */
    start(geo) {
      st.open = true;
      st.index = 0;
      st.nested = null;
      st.page = 0;
      root.classList.add('quick');
      place(geo);
      prepare(LISTS[0].id);
      show();
    },
    /** A tap on the face: the next list; after the last, closed. */
    next() {
      if (!st.open) return;
      st.nested = null;
      st.page = 0;
      st.index++;
      if (st.index >= LISTS.length) { close(); return; }
      prepare(LISTS[st.index].id);
      show();
    },
    /** Rows again (a ring's content changed). */
    refresh() { if (st.open) show(); },
    /** The menu closed. */
    reset() {
      if (!st.open && !root.classList.contains('quick')) return;
      st.open = false;
      root.classList.remove('quick', 'qshown');
      el.textContent = '';
      badge.classList.remove('show');
      tint(null);
    },
  };
}
