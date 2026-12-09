// The floater's game switcher (🔀 Switcher in the main ring, ring name 'tools'),
// in the Android app only.
//
// Switch account: a game's Google Play Games account, without closing the
// game by hand. The app (android/.../GameTools.java) does it through Shizuku,
// which runs ADB shell commands for it (no root):
//   one button per Google account on the phone: one tap stops the game,
//                      starts it again, and taps that account in Play Games'
//                      list (Play Games set to "Ask each time" shows it).
//   🔄 Restart         the same, but you pick the account yourself.
// The game is the one picked with 🎮 (kept; pick it again to unpick), else
// the app under the floater. 🔑 Shizuku
// shows its state and takes the next setup step (install, start, allow).
// (GameTools.switchAccount, via Play Games' settings screen, is left out of
// the ring: too slow, Phex 2026-12-08.)
//
// The app answers through dotface.tools(message) (overlay.html passes it to
// receive): {type: 'state', shizuku}, {type: 'top', app}, {type: 'status', step, text}.

const PAGE = 7; // games per ring in the picker
const ACCOUNTS = 6; // accounts per page in the Tools ring
const KEY = 'dotface:tools:accounts'; // the accounts, so the ring has them before the app answers
const ORDER = 'dotface:tools:order'; // Phex's order of the accounts (long press moves one between pages)
const GAME = 'dotface:tools:game'; // the game picked with 🎮, kept between starts (Phex)

const SHIZUKU = {
  ready: { icon: '🔑', label: 'Shizuku ✓' },
  ask: { icon: '🔑', label: 'Allow Shizuku' },
  stopped: { icon: '🔑', label: 'Start Shizuku' },
  missing: { icon: '🔑', label: 'Get Shizuku' },
  denied: { icon: '🔑', label: 'Shizuku: allow' },
  old: { icon: '🔑', label: 'Update Shizuku' },
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const short = (s, n = 11) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
// Accounts and games are 'coin' buttons (overlay.html): the whole name curves
// along the lower rim, so it is only cut when very long.
const coinName = (s) => esc(short(s, 24));
// How far an account's name runs the same as another's (iglegion001, iglegion002).
function sharedStart(email, all) {
  const me = email.split('@')[0];
  let p = 0;
  for (const other of all) {
    if (other === email) continue;
    const o = other.split('@')[0];
    let i = 0;
    while (i < me.length && i < o.length && me[i] === o[i]) i++;
    p = Math.max(p, i);
  }
  return p < me.length ? p : 0;
}
const iconOf = (app) => (app?.icon ? `<img class="ic" src="${app.icon}" alt="">` : '🎮');
// An account's button: a letter on a colour of its own. Look-alike accounts
// show the first letter that tells them apart (1, 2, 3 for iglegion001…003).
function badge(email, all = []) {
  let h = 0;
  for (const c of email) h = (h * 31 + c.charCodeAt(0)) % 360;
  const letter = email[sharedStart(email, all) >= 4 ? sharedStart(email, all) : 0];
  return `<i class="acc" style="background:hsl(${h},55%,42%)">${esc(letter.toUpperCase())}</i>`;
}

/**
 * app: window.Android (or undefined in a browser); say(text): a toast;
 * react(step): the face answers a step (stopping, account, starting, done, error);
 * repaint(): the open ring's buttons show the new labels.
 */
export function createTools({ app, say, react, repaint, relayout }) {
  const can = !!app?.toolsState;
  let kept = [];
  let keptGame = null;
  let order = [];
  try { order = JSON.parse(localStorage.getItem(ORDER)) || []; } catch { /* none yet */ }
  try { kept = JSON.parse(localStorage.getItem(KEY)) || []; } catch { /* none yet */ }
  try { keptGame = JSON.parse(localStorage.getItem(GAME)); } catch { /* none yet */ }
  const st = { shizuku: 'missing', top: null, picked: keptGame, games: [], page: 0, onlyGames: true,
    accounts: kept, accountPage: 0, lastAccount: '' };

  const target = () => st.picked ?? st.top;
  // The accounts in Phex's order: those moved come where they were put, new ones after.
  const sorted = () => [...order.filter((e) => st.accounts.includes(e)), ...st.accounts.filter((e) => !order.includes(e))];
  // Long press: on page 1 an account goes to the end (page 2 on); elsewhere to the front (page 1).
  function move(email) {
    const list = sorted().filter((e) => e !== email);
    const onFirst = sorted().indexOf(email) < ACCOUNTS;
    order = onFirst ? [...list, email] : [email, ...list];
    try { localStorage.setItem(ORDER, JSON.stringify(order)); } catch { /* private */ }
    say(onFirst ? `${email.split('@')[0]}: moved back` : `${email.split('@')[0]}: moved to page 1`);
    relayout('tools');
  }
  const ready = () => st.shizuku === 'ready';

  // The menu opened: what state Shizuku is in, and which app is under the floater.
  function refresh() {
    if (!can) return;
    st.top = null;
    st.shizuku = app.toolsState();
    if (ready()) app.toolsPeek();
  }

  function receive(msg) {
    if (msg.type === 'state') {
      st.shizuku = msg.shizuku;
      if (ready() && !st.top) app.toolsPeek();
    } else if (msg.type === 'top') {
      st.top = msg.app ?? null;
      st.lastAccount = msg.lastAccount ?? st.lastAccount;
      const list = Array.isArray(msg.accounts) ? msg.accounts : st.accounts;
      if (list.length && JSON.stringify(list) !== JSON.stringify(st.accounts)) {
        st.accounts = list;
        st.accountPage = 0;
        try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private */ }
        relayout('tools'); // more or fewer buttons
        return;
      }
    } else if (msg.type === 'status') {
      if (msg.text) say(msg.text);
      react(msg.step);
    }
    repaint();
  }

  function loadGames() {
    try {
      const r = JSON.parse(app.toolsGames());
      st.games = r.list ?? [];
      st.onlyGames = r.onlyGames !== false;
    } catch (err) {
      st.games = [];
      say(`No games listed: ${err.message}`);
    }
    st.page = 0;
  }

  // Restart and Switch account need Shizuku: if it is not ready, its next step instead.
  const whenReady = (fn) => () => {
    if (!ready()) { st.shizuku = app.toolsState(); }
    if (!ready()) { app.toolsSetup(); return; }
    fn(target()?.pkg ?? '');
  };

  const back = (ring) => ({ icon: '↩', label: 'Back', ring, back: true });

  const rings = {
    tools: () => [
      {
        icon: () => iconOf(target()),
        label: () => (target() ? coinName(target().label) : 'Pick game'), theme: 'coin',
        on: () => !!st.picked,
        ring: 'toolGames', act: loadGames,
      },
      // One tap: restart the game as that account.
      // Hold one to move it between page 1 and the rest.
      ...sorted().slice(st.accountPage * ACCOUNTS, st.accountPage * ACCOUNTS + ACCOUNTS).map((email) => ({
        icon: badge(email, st.accounts), label: coinName(email.split('@')[0]), theme: 'coin', on: () => st.lastAccount === email,
        act: whenReady((pkg) => { st.lastAccount = email; app.toolsRestartAs(pkg, email); }),
        long: () => move(email),
      })),
      ...(st.accounts.length > ACCOUNTS ? [{
        icon: '⏭️', label: `More ${st.accountPage + 1}/${Math.ceil(st.accounts.length / ACCOUNTS)}`,
        act: () => { st.accountPage = (st.accountPage + 1) % Math.ceil(st.accounts.length / ACCOUNTS); },
        ring: 'tools', again: true,
      }] : []),
      { icon: '🔄', label: 'Restart', act: whenReady((pkg) => app.toolsRestart(pkg)) },
      // Closes the menu: Shizuku's own question must not sit under the big window.
      { icon: () => SHIZUKU[st.shizuku]?.icon ?? '🔑', label: () => SHIZUKU[st.shizuku]?.label ?? 'Shizuku', act: () => app.toolsSetup() },
      back('main'),
    ],
    // The picker: a page of games, More for the next page, Back to Tools.
    toolGames: () => {
      const pages = Math.max(1, Math.ceil(st.games.length / PAGE));
      const shown = st.games.slice(st.page * PAGE, st.page * PAGE + PAGE);
      return [
        ...shown.map((g) => ({
          icon: iconOf(g), label: coinName(g.label), theme: 'coin', on: () => st.picked?.pkg === g.pkg,
          // Picked stays picked (also after a restart of the app); the lit one again unpicks it.
          act: () => {
            st.picked = st.picked?.pkg === g.pkg ? null : g;
            try { st.picked ? localStorage.setItem(GAME, JSON.stringify(st.picked)) : localStorage.removeItem(GAME); } catch { /* private */ }
          },
          ring: 'tools',
        })),
        ...(pages > 1 ? [{ icon: '⏭️', label: `More ${st.page + 1}/${pages}`, act: () => { st.page = (st.page + 1) % pages; }, ring: 'toolGames', again: true }] : []),
        ...(!shown.length ? [{ icon: '🤷', label: 'No games', act: () => say('No apps found to pick'), stay: true }] : []),
        back('tools'),
      ];
    },
  };

  return { can, refresh, receive, rings, get state() { return st; } };
}
