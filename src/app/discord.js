// 💬 Discord in the floater's menu (app only): what a gamer needs from
// Discord without leaving the game.
//
// Discord has no remote control for its Android app, so the app reads
// Discord's own notifications (android/.../DiscordListener.java, once
// notification access is on in Discord › Setup):
//   voice      the buttons of Discord's "connected to voice" notification
//              (Mute, Deafen, Disconnect: whatever Discord shows there) and an
//              incoming call's Accept / Decline, as ring buttons. A small badge
//              on the face says you are in voice, or muted.
//   messages   new ones peek on the face for a few seconds; 📨 lists the
//              latest, each with quick replies (Setup's list), ✍️ Type (a small
//              box over the game), 👀 Open in Discord and 🗑️ Clear.
//   posts      📣 fixed posts such as "@everyone call to arms", sent to one
//              channel through its webhook (DiscordPost.java), and ✍️ Write.
//
// The app tells the page through dotface.discord(message):
//   {state, peek}   state as Android.discordState() gives it; peek: a new message or null
//   {posted}        a quick post went out (true) or not

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const short = (s, n = 12) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// A voice or call button of Discord's: its icon and our short name, by its title.
// Un- first: "Unmute" also holds "mute".
const VOICE = [
  [/unmute/i, '🎙️', 'Unmute'],
  [/undeafen/i, '🔊', 'Undeafen'],
  [/mute/i, '🔇', 'Mute'],
  [/deafen/i, '🙉', 'Deafen'],
  [/disconnect|leave|hang ?up|end call/i, '📴', 'Leave'],
  [/accept|answer|join/i, '📞', 'Answer'],
  [/decline|ignore|reject|dismiss/i, '❌', 'Decline'],
  [/speaker/i, '🔈', 'Speaker'],
];
export function voiceButton(title) {
  for (const [re, icon, label] of VOICE) if (re.test(title)) return { icon, label };
  return { icon: '🔘', label: short(title, 11) };
}

// What the voice notification's buttons say about you: a Unmute button means muted.
export function voiceStatus(state) {
  const v = state?.voice;
  if (!v) return null;
  const titles = (v.actions ?? []).map((a) => a.title);
  return {
    muted: titles.some((t) => /unmute/i.test(t)),
    deafened: titles.some((t) => /undeafen/i.test(t)),
  };
}

// A letter on a colour of its own, for whoever wrote.
function badge(name) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  const letter = [...(name.trim() || '?')][0];
  return `<i class="acc" style="background:hsl(${h},55%,42%)">${esc(letter.toUpperCase())}</i>`;
}

// A quick reply or post's button: its own leading emoji if it has one.
const EMOJI = /^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)\s*/u;
export function splitIcon(text, fallback) {
  const m = String(text).match(EMOJI);
  if (!m) return { icon: fallback, label: text };
  const rest = text.slice(m[0].length).trim();
  return { icon: m[1], label: rest || text };
}

/**
 * app: window.Android (or undefined in a browser); say(text): a toast;
 * react(what): the face answers (message, posted, error, voice);
 * peek(msg): show a new message on the face; badge(status): the voice badge
 * (null = not in voice); repaint(), relayout(name) as for the Tools ring;
 * game(): the game in game mode ({pkg, label}) or null: its own webhook and posts.
 */
export function createDiscord({ app, say, react, peek, badge: showBadge, repaint, relayout, game = () => null }) {
  const can = !!app?.discordState;
  const st = { access: false, voice: null, call: null, messages: [], posts: [], replies: [], webhook: false,
    peekOn: true, picked: null };

  function take(state) {
    if (!state) return;
    const before = JSON.stringify([st.voice?.actions, st.call?.actions, st.messages.length, st.posts.length]);
    Object.assign(st, { access: !!state.access, voice: state.voice ?? null, call: state.call ?? null,
      messages: state.messages ?? [], posts: state.posts ?? st.posts, replies: state.replies ?? st.replies,
      webhook: !!state.webhook, peekOn: state.peekOn !== false });
    if (st.picked) st.picked = st.messages.find((m) => m.key === st.picked.key) ?? st.picked;
    showBadge?.(voiceStatus(st));
    const after = JSON.stringify([st.voice?.actions, st.call?.actions, st.messages.length, st.posts.length]);
    if (before !== after) relayout?.();
    else repaint?.();
  }

  // The menu opened: what Discord shows now.
  function refresh() {
    if (!can) return;
    try { take(JSON.parse(app.discordState(game()?.pkg ?? ''))); } catch { /* keep what we had */ }
  }

  function receive(msg) {
    if (!msg) return;
    if ('posted' in msg) { react(msg.posted ? 'posted' : 'error'); return; }
    const hadCall = !!st.call;
    take(msg.state);
    if (st.call && !hadCall) react('call');
    if (msg.peek && st.peekOn) { peek(msg.peek); react('message'); }
  }

  const back = (ring) => ({ icon: '↩', label: 'Back', ring, back: true });
  const press = (n, a) => () => { app.discordPress(n.key, a.i); react('voice'); };
  const buttonsOf = (n) => (n?.actions ?? []).map((a) => ({ ...voiceButton(a.title), act: press(n, a) }));
  const pkg = () => game()?.pkg ?? '';
  const setup = () => app.discordSetup(pkg(), game()?.label ?? '');

  const rings = {
    discord: () => [
      ...(!st.access ? [{ icon: '🔑', label: 'Allow access', act: setup }] : []),
      ...buttonsOf(st.call),
      ...buttonsOf(st.voice),
      ...(st.access && !st.voice && !st.call ? [{ icon: '🔈', label: 'Open voice', act: () => app.discordOpen('') }] : []),
      { icon: '📨', label: () => (st.messages.length ? `Messages ${st.messages.length}` : 'Messages'), ring: 'discordMsgs' },
      { icon: '📣', label: 'Posts', ring: 'discordPosts' },
      ...(st.access ? [{ icon: '🛠️', label: 'Setup', act: setup }] : []),
      back('main'),
    ],
    // The latest messages, newest first: one to answer.
    discordMsgs: () => [
      ...st.messages.map((m) => ({
        icon: badge(m.from || m.where || '?'), label: esc(short(m.from || m.where, 11)),
        act: () => { st.picked = m; peek(m); }, ring: 'discordMsg',
      })),
      ...(!st.messages.length ? [{ icon: '🤷', label: st.access ? 'None new' : 'Allow access first',
        act: () => (st.access ? say('No new Discord messages in the notifications') : setup()), stay: st.access }] : []),
      back('discord'),
    ],
    // One message: quick replies, type, open, clear.
    discordMsg: () => {
      const m = st.picked;
      if (!m) return [back('discordMsgs')];
      return [
        ...(m.reply ? st.replies.map((r) => ({ ...splitIcon(esc(short(r, 14)), '💬'),
          act: () => { app.discordReply(m.key, r); react('posted'); } })) : []),
        ...(m.reply ? [{ icon: '✍️', label: 'Type', act: () => app.discordType(m.key, `Answer ${m.from}`, '') }] : []),
        { icon: '👀', label: 'Open', act: () => app.discordOpen(m.key) },
        { icon: '🗑️', label: 'Clear', act: () => { app.discordDismiss(m.key); st.messages = st.messages.filter((x) => x !== m); st.picked = null; }, ring: 'discordMsgs' },
        back('discordMsgs'),
      ];
    },
    // Fixed posts through the channel's webhook (Setup), and a typed one.
    discordPosts: () => [
      ...(!st.webhook ? [{ icon: '🛠️', label: 'Set webhook', act: setup }] : []),
      ...st.posts.map((p) => ({ ...splitIcon(esc(short(p.label, 16)), '📣'),
        act: () => (st.webhook ? app.discordPost(p.text, pkg()) : setup()) })),
      { icon: '✍️', label: 'Write', act: () => (st.webhook ? app.discordType('', 'Post to the channel', pkg()) : setup()) },
      back('discord'),
    ],
  };

  return { can, refresh, receive, rings, get state() { return st; } };
}
