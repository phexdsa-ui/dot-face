// The floater's Tools ring (overlay.html), in the Android app only.
//
// Switch account: a game's Google Play Games account, without closing the
// game by hand. The app (android/.../GameTools.java) does it through Shizuku,
// which runs ADB shell commands for it (no root):
//   🔄 Restart         the game is stopped and started again; with Play Games
//                      set to "Ask each time" it then asks for the account.
//   👤 Switch account  the game is stopped, Play Games' "Sign in account"
//                      screen opens, and once you leave it the game starts again.
// Both are held for a second (a game loses what was not saved). The game is
// the app under the floater, or one picked with 🎮. 🔑 Shizuku shows its state
// and takes the next setup step (install, start, allow).
//
// The app answers through dotface.tools(message) (overlay.html passes it to
// receive): {type: 'state', shizuku}, {type: 'top', app}, {type: 'status', step, text}.

const PAGE = 7; // games per ring in the picker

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
const iconOf = (app) => (app?.icon ? `<img class="ic" src="${app.icon}" alt="">` : '🎮');

/**
 * app: window.Android (or undefined in a browser); say(text): a toast;
 * react(step): the face answers a step (stopping, account, starting, done, error);
 * repaint(): the open ring's buttons show the new labels.
 */
export function createTools({ app, say, react, repaint }) {
  const can = !!app?.toolsState;
  const st = { shizuku: 'missing', top: null, picked: null, games: [], page: 0, onlyGames: true };

  const target = () => st.picked ?? st.top;
  const ready = () => st.shizuku === 'ready';

  // The menu opened: what state Shizuku is in, and which app is under the floater.
  function refresh() {
    if (!can) return;
    st.picked = null;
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
        label: () => (target() ? esc(short(target().label)) : 'Pick game'),
        on: () => !!st.picked,
        ring: 'toolGames', act: loadGames,
      },
      { icon: '🔄', label: 'Restart', hold: 1, act: whenReady((pkg) => app.toolsRestart(pkg)) },
      { icon: '👤', label: 'Switch account', hold: 1, act: whenReady((pkg) => app.toolsSwitch(pkg)) },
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
          icon: iconOf(g), label: esc(short(g.label)), on: () => st.picked?.pkg === g.pkg,
          act: () => { st.picked = g; }, ring: 'tools',
        })),
        ...(pages > 1 ? [{ icon: '⏭️', label: `More ${st.page + 1}/${pages}`, act: () => { st.page = (st.page + 1) % pages; }, ring: 'toolGames', again: true }] : []),
        ...(!shown.length ? [{ icon: '🤷', label: 'No games', act: () => say('No apps found to pick'), stay: true }] : []),
        back('tools'),
      ];
    },
  };

  return { can, refresh, receive, rings, get state() { return st; } };
}
