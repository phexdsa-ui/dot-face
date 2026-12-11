// Infinite Galaxy event distribution (Phex 2026-12-11): the plain rules of
// an event run, no page and no app. The page (ig/event.js) and its test
// (tests/test-ig-event.html) use them; the sheet's own side is
// ig/sheet-script.gs. Plan: docs/app/ig-event.md.
//
// An event has four group chats in the game, all with the same stamp:
//   SS_Active_1300_03Sep              active players sign up: "92!", "97m", "210m! (2x)"
//   SS_Passive_1300_03Sep             passive players pull a number: "1", "2"
//   SS_Active_Assignment_1300_03Sep   the orders for the active players
//   SS_Passive_Assignment_1300_03Sep  the orders for the passive players
// Players write what they like (Phex: "human made up mess"), so a post that is
// not just the format is kept as it is and marked for Phex to look at.

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');

/** date 'YYYY-MM-DD', time 'HH:MM' -> the stamp '1300_03Sep', or '' when either is missing. */
export function stamp(date, time) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  const t = /^(\d{1,2}):(\d{2})$/.exec(time ?? '');
  if (!d || !t) return '';
  const month = MONTHS[Number(d[2]) - 1];
  if (!month) return '';
  return `${pad(t[1])}${t[2]}_${d[3]}${month}`;
}

/** The event's four thread names, or null when the date or time is missing. */
export function threadNames(date, time) {
  const s = stamp(date, time);
  if (!s) return null;
  return {
    active: `SS_Active_${s}`,
    passive: `SS_Passive_${s}`,
    activeOrders: `SS_Active_Assignment_${s}`,
    passiveOrders: `SS_Passive_Assignment_${s}`,
  };
}

/**
 * A thread name as players type it ('SS_Passive_1300_Sep03': the day and
 * month either way round, Phex: "just human error") -> {kind, orders, time,
 * day, month} or null.
 */
export function parseThreadName(name) {
  const m = /^SS_(Active|Passive)(_Assignment)?_(\d{3,4})_(?:(\d{1,2})([A-Za-z]{3})|([A-Za-z]{3})(\d{1,2}))$/i.exec(String(name ?? '').trim());
  if (!m) return null;
  const word = (m[5] ?? m[6]).toLowerCase();
  const month = MONTHS.findIndex((x) => x.toLowerCase() === word);
  if (month < 0) return null;
  const hhmm = m[3].padStart(4, '0');
  return {
    kind: m[1].toLowerCase(),
    orders: !!m[2],
    time: `${hhmm.slice(0, 2)}:${hhmm.slice(2)}`,
    day: Number(m[4] ?? m[7]),
    month: month + 1,
  };
}

/** The game cuts long names in its list ('SS_Active_1300_03...'): does that row stand for name? */
export function listShows(row, name) {
  const r = String(row ?? '').trim().replace(/(\.\.\.|…)$/, '').trim();
  if (!r) return false;
  if (r === name) return true;
  const cut = /(\.\.\.|…)$/.test(String(row ?? '').trim());
  return cut && r.length >= 10 && name.startsWith(r);
}

// Cyrillic letters that look like Latin ones, as players type them ("124м!").
const LOOKALIKE = { 'м': 'm', 'М': 'M', 'к': 'k', 'К': 'K', 'х': 'x', 'Х': 'X' };
const plain = (text) => String(text ?? '').replace(/[мМкКхХ]/g, (c) => LOOKALIKE[c]).replace(/\s+/g, ' ').trim();
const number = (s) => Number(String(s).replace(',', '.'));

/**
 * An active post: power (millions), "!" = reliable, "(2x)" = two accounts.
 * {power, reliable, accounts, exact}: exact = the post is only the format,
 * so it can go to the sheet without a look. Otherwise power and reliable
 * are a best guess (null when there is no number at all).
 */
export function parseActive(text) {
  const t = plain(text);
  const m = /^(\d+(?:[.,]\d+)?)\s*(m|mil|kk)?\s*(\+)?\s*(!)?\s*(?:\(\s*(\d)\s*x\s*\)|x\s*(\d)|(\d)\s*x)?$/i.exec(t);
  if (m) {
    return { power: number(m[1]), reliable: !!m[4], accounts: Number(m[5] ?? m[6] ?? m[7] ?? 1), exact: true };
  }
  const n = /(\d+(?:[.,]\d+)?)/.exec(t);
  const x = /\(?\s*(\d)\s*x\s*\)?/i.exec(t.replace(n?.[0] ?? '', ''));
  return { power: n ? number(n[1]) : null, reliable: t.includes('!'), accounts: x ? Number(x[1]) : 1, exact: false };
}

/** A passive post: the pulled number. {pull, exact} (pull null when there is none). */
export function parsePassive(text) {
  const t = plain(text);
  const m = /^#?\s*(\d{1,3})\.?$/.exec(t);
  if (m) return { pull: Number(m[1]), exact: true };
  const n = /(\d{1,3})/.exec(t);
  return { pull: n ? Number(n[1]) : null, exact: false };
}

const sameName = (a, b) => plain(a).toLowerCase() === plain(b).toLowerCase();

/**
 * Posts as read from a thread, oldest first ([{name, text}]) -> rows for
 * the review list, in thread order: {name, text, kind, ...parsed, flags,
 * dropped}. flags (what Phex should look at): 'needs you' (not just the
 * format), 'twice' (a later post of the same player replaces this one, which
 * is dropped), '2 accounts', 'same number' (passive), 'check value' (far
 * from the others: a typo or a misread).
 */
export function reviewRows(posts, kind) {
  const rows = (posts ?? []).map((p) => {
    const parsed = kind === 'active' ? parseActive(p.text) : parsePassive(p.text);
    const flags = [];
    if (!parsed.exact) flags.push('needs you');
    if (kind === 'active' && parsed.accounts > 1) flags.push(`${parsed.accounts} accounts`);
    return { name: String(p.name ?? '').trim(), text: String(p.text ?? '').trim(), kind, ...parsed, flags, dropped: false };
  });
  rows.forEach((r, i) => {
    if (rows.slice(i + 1).some((later) => sameName(later.name, r.name))) {
      r.dropped = true;
      r.flags.push('twice');
    }
  });
  const kept = rows.filter((r) => !r.dropped);
  if (kind === 'passive') {
    for (const r of kept) {
      if (r.pull != null && kept.some((o) => o !== r && o.pull === r.pull)) r.flags.push('same number');
    }
  } else {
    const powers = kept.map((r) => r.power).filter((p) => p > 0).sort((a, b) => a - b);
    const median = powers.length ? powers[Math.floor(powers.length / 2)] : 0;
    if (powers.length >= 5) {
      for (const r of kept) {
        if (r.power > 0 && (r.power > median * 4 || r.power < median / 5)) r.flags.push('check value');
      }
    }
  }
  return rows;
}

/** What goes to the sheet. Active: [{name, text}] in thread order. Passive: names sorted by their number. */
export function sheetRows(rows, kind) {
  const kept = (rows ?? []).filter((r) => !r.dropped && r.name);
  if (kind === 'active') return kept.map((r) => ({ name: r.name, text: r.text }));
  return kept
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.pull ?? Infinity) - (b.r.pull ?? Infinity) || a.i - b.i)
    .map(({ r }) => r.name);
}

/**
 * The Orders tab's cells -> the posts to send, in order: empty cells (a
 * passive slot with nobody) dropped. A post longer than limit is cut at a
 * space into parts.
 */
export function orderPosts(cells, limit = 0) {
  const out = [];
  for (const c of cells ?? []) {
    const text = String(c ?? '').replace(/\s+/g, ' ').trim();
    if (!text || !/[\p{L}]/u.test(text)) continue;
    if (!limit || text.length <= limit) { out.push(text); continue; }
    let rest = text;
    while (rest.length > limit) {
      let cut = rest.lastIndexOf(' ', limit);
      if (cut < limit / 2) cut = limit;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

/** How many rows need a look before the sheet is filled. */
export function needsLook(rows) {
  return (rows ?? []).filter((r) => !r.dropped && r.flags.length).length;
}
