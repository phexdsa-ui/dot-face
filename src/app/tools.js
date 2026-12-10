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
// Reads cost time (each is a shell command through Shizuku), so (Phex
// 2026-12-10) the accounts and the game list are read once and kept; ✏️ Which
// and the picker have a 🔁 Read again row for a new account or game. Opening
// the menu with a game picked reads nothing.
//
// The app answers through dotface.tools(message) (overlay.html passes it to
// receive): {type: 'state', shizuku}, {type: 'top', app}, {type: 'accounts',
// accounts}, {type: 'status', step, text}.

const PAGE = 7; // games per ring in the picker
const ACCOUNTS = 6; // accounts per page in the Tools ring
const KEY = 'dotface:tools:accounts'; // the accounts, so the ring has them before the app answers
const ORDER = 'dotface:tools:order'; // Phex's order of the accounts (long press moves one between pages)
const GAME = 'dotface:tools:game'; // the game picked with 🎮, kept between starts (Phex)
const GAME_ACCOUNTS = 'dotface:tools:gameAccounts'; // {pkg: [emails]}: the accounts a game uses (Phex: "matching to the game")
const GAMES = 'dotface:tools:games'; // the game list, read once (Read again in the picker)
const MODE = 'dotface:tools:mode';
const MODE_GAMES = 'dotface:tools:modeGames'; // games that were in game mode once: auto game mode knows them // game mode on: the menu opens on the picked game's ring (overlay.html)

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
// Screens a switch passes through, never "another app" for auto game mode
// (Phex: "be careful with the turn off, we got a restart in the process").
const PASSING = /^(com\.google\.android\.(gms|play\.games|gsf)|com\.android\.vending|com\.facebook\.|com\.android\.settings|com\.samsung\.android\.settings|moe\.shizuku|com\.phex\.|com\.android\.systemui|com\.sec\.android\.app\.launcher|com\.google\.android\.apps\.nexuslauncher)/;
const SWITCH_MS = 90_000; // a switch (restart, Play Games, the game loading) counts as running this long at most

/**
 * auto(what, game): game mode switched by itself ('on', 'off', 'game': another set-up game).
 */
export function createTools({ app, say, react, repaint, relayout, auto = () => {} }) {
  const can = !!app?.toolsState;
  let kept = [];
  let keptGame = null;
  let order = [];
  try { order = JSON.parse(localStorage.getItem(ORDER)) || []; } catch { /* none yet */ }
  try { kept = JSON.parse(localStorage.getItem(KEY)) || []; } catch { /* none yet */ }
  try { keptGame = JSON.parse(localStorage.getItem(GAME)); } catch { /* none yet */ }
  let gameAccounts = {};
  try { gameAccounts = JSON.parse(localStorage.getItem(GAME_ACCOUNTS)) || {}; } catch { /* none yet */ }
  let keptGames = null;
  try { keptGames = JSON.parse(localStorage.getItem(GAMES)); } catch { /* none yet */ }
  let mode = false;
  try { mode = localStorage.getItem(MODE) === '1' && !!keptGame; } catch { /* private */ }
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
    st.accountPage = 0; // page 1, where it went or where it left
    say(onFirst ? `${email.split('@')[0]}: moved back` : `${email.split('@')[0]}: moved to page 1`);
    relayout('tools');
  }
  // The accounts of the game in hand: those marked for it (✏️ Which), else all.
  const listFor = (pkg) => (pkg && Array.isArray(gameAccounts[pkg]) ? gameAccounts[pkg] : null);
  const mine = () => { const l = listFor(target()?.pkg); return l ? sorted().filter((e) => l.includes(e)) : sorted(); };
  function toggleAccount(email) {
    const pkg = target()?.pkg;
    if (!pkg) return;
    const now = listFor(pkg) ?? [...st.accounts];
    const next = now.includes(email) ? now.filter((e) => e !== email) : [...now, email];
    gameAccounts = { ...gameAccounts, [pkg]: next };
    try { localStorage.setItem(GAME_ACCOUNTS, JSON.stringify(gameAccounts)); } catch { /* private */ }
    st.accountPage = 0;
  }
  const keepPicked = () => {
    try { st.picked ? localStorage.setItem(GAME, JSON.stringify(st.picked)) : localStorage.removeItem(GAME); } catch { /* private */ }
  };
  // Game mode: the picked game (else the one under the floater) becomes the menu's focus.
  function setMode(on) {
    if (on && !st.picked && st.top) { st.picked = st.top; keepPicked(); }
    // Left by hand: auto game mode leaves this game alone until another app was under the floater.
    if (!on && mode && st.picked) left = st.picked.pkg;
    mode = !!on && !!st.picked;
    try { localStorage.setItem(MODE, mode ? '1' : '0'); } catch { /* private */ }
    if (mode) known(st.picked.pkg);
    app?.gameMode?.(mode); // the app: a short tap opens the quick list, the face stays put
    if (on && !mode) say('Pick a game first');
  }
  const ready = () => st.shizuku === 'ready';

  // ---------- account recipes (game mode › Switch) ----------
  // A game's account button can be a recipe the app keeps (GameTools,
  // RecipeTeach): a Google account and/or taught taps, with the avatar and
  // name captured for that game. Google accounts without one stay as before.
  let recipes = { pkg: null, active: '', list: [] };
  const recipesOf = (pkg) => {
    if (!pkg || !app?.recipes) return { active: '', list: [] };
    if (recipes.pkg !== pkg) {
      try { recipes = { pkg, ...JSON.parse(app.recipes(pkg)) }; } catch { recipes = { pkg, active: '', list: [] }; }
      recipes.list ??= [];
    }
    return recipes;
  };
  const recipeIcon = (r) => (r.avatar && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(r.avatar)
    ? `<img class="ic av" src="${r.avatar}" alt="">` : badge(r.name || '?'));

  // ---------- auto game mode ----------
  // A game set up for game mode (in game mode once, accounts marked in Which,
  // or chat taps taught) under the floater turns game mode on for it; another
  // app turns it off. Never while a switch runs, never for the screens a
  // switch passes. (Texts to say are not a sign: every game has the defaults.)
  let left = null;
  let modeGames = [];
  try { modeGames = JSON.parse(localStorage.getItem(MODE_GAMES)) || []; } catch { /* none yet */ }
  const known = (pkg) => {
    if (!pkg || modeGames.includes(pkg)) return;
    modeGames = [...modeGames, pkg];
    try { localStorage.setItem(MODE_GAMES, JSON.stringify(modeGames)); } catch { /* private */ }
  };
  if (mode) known(st.picked?.pkg);
  let switching = 0; // when the running switch started (0: none)
  let checking = false; // a peek asked for auto game mode
  const isSetUp = (pkg) => {
    if (!pkg) return false;
    if (modeGames.includes(pkg) || Array.isArray(gameAccounts[pkg])) return true;
    return !!app?.gameTaught?.(pkg);
  };
  const inSwitch = () => switching && Date.now() - switching < SWITCH_MS;
  function autoMode(top) {
    if (!top?.pkg || PASSING.test(top.pkg) || inSwitch()) return;
    if (left && top.pkg !== left) left = null;
    if (mode && st.picked) {
      if (top.pkg === st.picked.pkg) return;
      if (isSetUp(top.pkg)) { st.picked = top; keepPicked(); auto('game', top); return; }
      mode = false;
      try { localStorage.setItem(MODE, '0'); } catch { /* private */ }
      app?.gameMode?.(false);
      auto('off', st.picked);
    } else if (!mode && isSetUp(top.pkg) && top.pkg !== left) {
      st.picked = top;
      keepPicked();
      mode = true;
      try { localStorage.setItem(MODE, '1'); } catch { /* private */ }
      app?.gameMode?.(true);
      auto('on', top);
    }
  }
  if (can) app.gameMode?.(mode); // the app starts not knowing

  // A short tap outside game mode (Phex 2026-12-10): when the app under the
  // face (read at the finger down) is a set-up game, game mode turns on and
  // the tap opens its list. True when it did.
  function tapGame() {
    const top = st.top;
    if (mode || !top?.pkg || Date.now() - (st.topAt ?? 0) > 4000) return false;
    if (!isSetUp(top.pkg) || top.pkg === left || PASSING.test(top.pkg) || inSwitch()) return false;
    autoMode(top);
    return mode;
  }

  // Accounts asked for and not yet answered: asked once.
  let asking = false;
  let loud = false; // Read again: say what came back
  function readAccounts(again = false) {
    if (!app?.toolsReadAccounts || asking) return;
    asking = true;
    loud = again;
    app.toolsReadAccounts();
  }

  // The menu opened: what state Shizuku is in, and which app is under the
  // floater (only when no game is picked: a picked game is the one in hand).
  // The accounts only on first use, never again by themselves.
  // check: game mode's quick list opened, see whether the game is still there.
  function refresh({ check = false } = {}) {
    if (!can) return;
    st.shizuku = app.toolsState();
    if (!ready()) return;
    // Outside game mode the app under the floater is asked for (the target
    // when none is picked, and auto game mode); in game mode only on check.
    if (!st.picked || !mode || check) { st.top = null; checking = true; app.toolsPeek(); }
    if (!st.accounts.length) readAccounts();
  }

  function setAccounts(list) {
    if (!Array.isArray(list) || !list.length || JSON.stringify(list) === JSON.stringify(st.accounts)) return false;
    st.accounts = list;
    st.accountPage = 0;
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private */ }
    return true;
  }

  function receive(msg) {
    if (msg.type === 'state') {
      st.shizuku = msg.shizuku;
      asking = false; // not ready: a read asked for is not coming
      if (ready() && !st.top && !st.picked) app.toolsPeek();
      if (ready() && !st.accounts.length) readAccounts();
    } else if (msg.type === 'top') {
      st.top = msg.app ?? null;
      if (msg.tap) st.topAt = Date.now(); // read at a finger down: tapGame decides on lift
      st.lastAccount = msg.lastAccount ?? st.lastAccount;
      if (checking) { checking = false; autoMode(st.top); }
      // An older app still sends the accounts with every peek.
      if (setAccounts(msg.accounts)) { relayout('tools'); return; }
    } else if (msg.type === 'recipes') {
      recipes.pkg = null; // taught or forgotten: read again
      relayout('tools');
      return;
    } else if (msg.type === 'accounts') {
      asking = false;
      const changed = setAccounts(msg.accounts);
      if (loud) say(changed ? `${st.accounts.length} accounts` : 'Accounts: no change');
      if (changed) { relayout('tools'); relayout('toolPickAccounts'); return; }
    } else if (msg.type === 'status') {
      if (msg.text) say(msg.text);
      if (['stopping', 'account', 'starting', 'step'].includes(msg.step)) switching ||= Date.now();
      else if (['done', 'error'].includes(msg.step)) switching = 0;
      if (msg.step === 'done') recipes.pkg = null; // the active account may have changed: read again
      if (msg.step === 'error') asking = false;
      if (msg.step === 'error' && mode && /Shizuku/.test(msg.text ?? '')) st.shizuku = app.toolsState();
      react(msg.step);
    }
    repaint();
  }

  // The picker's games: read once and kept (they hardly change); again = Read again.
  function loadGames(again = false) {
    st.page = 0;
    if (!again && keptGames?.list?.length) {
      st.games = keptGames.list;
      st.onlyGames = keptGames.onlyGames !== false;
      return;
    }
    try {
      const r = JSON.parse(app.toolsGames());
      st.games = r.list ?? [];
      st.onlyGames = r.onlyGames !== false;
      keptGames = { onlyGames: st.onlyGames, list: st.games };
      try { localStorage.setItem(GAMES, JSON.stringify(keptGames)); } catch { /* full or private */ }
      if (again) say(`${st.games.length} games`);
    } catch (err) {
      st.games = [];
      say(`No games listed: ${err.message}`);
    }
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
        ring: 'toolGames', act: () => loadGames(),
      },
      // One tap: restart the game as that account.
      // Hold one to move it between page 1 and the rest.
      ...mine().slice(st.accountPage * ACCOUNTS, st.accountPage * ACCOUNTS + ACCOUNTS).map((email) => ({
        icon: badge(email, st.accounts), label: coinName(email.split('@')[0]), theme: 'coin', on: () => st.lastAccount === email,
        act: whenReady((pkg) => { st.lastAccount = email; app.toolsRestartAs(pkg, email); }),
        long: () => move(email),
      })),
      ...(mine().length > ACCOUNTS ? [{
        icon: '⏭️', label: `More ${st.accountPage + 1}/${Math.ceil(mine().length / ACCOUNTS)}`,
        act: () => { st.accountPage = (st.accountPage + 1) % Math.ceil(mine().length / ACCOUNTS); },
        ring: 'tools', again: true,
      }] : []),
      // Which accounts this game uses: the rest stay out of its ring.
      ...(target() && st.accounts.length > 1 ? [{ icon: '✏️', label: 'Which', ring: 'toolPickAccounts' }] : []),
      { icon: '🔄', label: 'Restart', act: whenReady((pkg) => app.toolsRestart(pkg)) },
      // Closes the menu: Shizuku's own question must not sit under the big window.
      { icon: () => SHIZUKU[st.shizuku]?.icon ?? '🔑', label: () => SHIZUKU[st.shizuku]?.label ?? 'Shizuku', act: () => app.toolsSetup() },
      // Game mode: the menu opens on this game's own ring from now on.
      ...(!mode && target() ? [{ icon: '🎯', label: 'Game mode', act: () => setMode(true), ring: 'main', again: true }] : []),
      back('main'),
    ],
    // ➕ Teach account (game mode › More): which account to teach, a Google
    // one (Play Games picks it, then the taught taps) or a Facebook slot (taps only).
    recipeNew: () => {
      const g = target();
      const n = recipesOf(g?.pkg).list.filter((x) => !x.google).length;
      return [
        ...mine().map((email) => ({
          icon: badge(email, st.accounts), label: esc(email.split('@')[0]),
          act: () => app.recipeTeach(g?.pkg ?? '', g?.label ?? '', email, email.split('@')[0]),
        })),
        { icon: '📘', label: 'Facebook slot', act: () => app.recipeTeach(g?.pkg ?? '', g?.label ?? '', '', `FB ${n + 1}`) },
        back('tools'),
      ];
    },
    // ⏩ Add steps (Phex 2026-12-10, "spool forward"): the account is switched
    // to as usual, then the teaching layer opens with its steps, to tap on.
    recipeMore: () => [
      ...recipesOf(target()?.pkg).list.map((x) => ({
        icon: recipeIcon(x), label: esc(x.name), act: whenReady((pkg) => { recipes.active = x.id; app.recipeExtend(pkg, x.id, target()?.label ?? ''); }),
      })),
      back('tools'),
    ],
    // 🗑️ Forget account: a tap forgets that taught account.
    recipeForget: () => [
      ...recipesOf(target()?.pkg).list.map((x) => ({
        icon: recipeIcon(x), label: esc(x.name), act: () => app.recipeDelete(target()?.pkg ?? '', x.id), stay: true,
      })),
      back('tools'),
    ],
    // ✏️ Which: every account, lit = this game uses it; a tap switches it.
    toolPickAccounts: () => [
      ...sorted().map((email) => ({
        icon: badge(email, st.accounts), label: coinName(email.split('@')[0]), theme: 'coin',
        on: () => (listFor(target()?.pkg) ?? st.accounts).includes(email),
        act: () => toggleAccount(email), stay: true,
      })),
      // A new Google account on the phone: read them again (the only read after the first).
      { icon: '🔁', label: 'Read again', act: whenReady(() => readAccounts(true)), stay: true },
      back('tools'),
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
            // In game mode a pick changes the game (no unpicking: Leave ends game mode).
            st.picked = st.picked?.pkg === g.pkg && !mode ? null : g;
            keepPicked();
            if (mode) known(g.pkg);
            // Unpicked: the app under the floater again (not asked while one was picked).
            if (!st.picked && ready()) { st.top = null; app.toolsPeek(); }
          },
          ring: mode ? 'main' : 'tools', again: mode,
        })),
        ...(pages > 1 ? [{ icon: '⏭️', label: `More ${st.page + 1}/${pages}`, act: () => { st.page = (st.page + 1) % pages; }, ring: 'toolGames', again: true }] : []),
        ...(!shown.length ? [{ icon: '🤷', label: 'No games', act: () => say('No apps found to pick'), stay: true }] : []),
        // A newly installed game: read the list again.
        { icon: '🔁', label: 'Read again', act: () => loadGames(true), ring: 'toolGames', again: true },
        back('tools'),
      ];
    },
  };

  return {
    can, refresh, receive, rings, setMode, loadGames, isSetUp, tapGame,
    // Game mode's quick list: the game's accounts, each a switch (no pages:
    // the list has its own). Taught ones (recipes) first, with their avatars;
    // then the Google accounts no recipe uses.
    switchItems: () => {
      const r = recipesOf(target()?.pkg);
      const used = new Set(r.list.map((x) => x.google).filter(Boolean));
      return [
        ...r.list.map((x) => ({
          icon: recipeIcon(x), label: esc(x.name), on: () => recipesOf(target()?.pkg).active === x.id,
          act: whenReady((pkg) => { recipes.active = x.id; app.recipeRun(pkg, x.id); }),
        })),
        ...mine().filter((email) => !used.has(email)).map((email) => ({
          icon: badge(email, st.accounts), label: esc(email.split('@')[0]), on: () => !recipesOf(target()?.pkg).active && st.lastAccount === email,
          act: whenReady((pkg) => { st.lastAccount = email; app.toolsRestartAs(pkg, email); }),
        })),
      ];
    },
    hasRecipes: () => recipesOf(target()?.pkg).list.length > 0,
    canTeach: () => !!app?.recipeTeach && !!target(),
    canExtend: () => !!app?.recipeExtend && !!target(),
    get state() { return st; },
    get mode() { return mode && !!st.picked; },
    get game() { return target(); },
    restart: whenReady((pkg) => app.toolsRestart(pkg)),
  };
}
