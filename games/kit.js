// Small shared pieces for the floater's mini-games (games/*.js, started from
// overlay.html's Games ring). Pool predates this and keeps its own.
//
//   const kit = createKit({ host, face, name: 'memory' });
//   kit.bar(['↺', restart], ['✕', exit]);   round buttons, top right
//   kit.placeFace(x, y, width)               centre of the face, CSS px
//   kit.tone(440, 0.2)                       a short beep (Web Audio)
//   kit.best(score)                          keeps and returns the best score
//   kit.stop()                               removes all it added, frees the face
//
// The look every game shares (fonts in media/fonts, OFL):
//   const hud = kit.hud({ icon: '🌠', title: 'Catch', stats: [['score', 'Score'], ...],
//                         buttons: [['↺', restart], ['✕', exit]] });
//   hud.set('score', 120)                    a stat's value; it pops when it changes
//   kit.record(score, detail) -> { rank, best, board, isBest }   the lasting leaderboard
//   kit.screen({ ... })                      the full-screen card between games

import { BRAND } from '../ui/brand.js';

const FONT = new URL('../media/fonts/', import.meta.url);
const C = BRAND.color; // the brand's night, ink and discs (docs/brand.md); the gradient stays the games' own
export const DISPLAY = "'Bungee', 'Fredoka', system-ui, sans-serif";
export const TEXT = "'Fredoka', system-ui, sans-serif";
// The colours of the games' type: warm to cool, as on the stats.
export const GRADIENT = 'linear-gradient(90deg, #ffd166, #ff7b54 35%, #ff4fa3 65%, #7b8cff)';
const PALETTE = ['#ffd166', '#ff7b54', '#ff4fa3', '#b388eb', '#7b8cff', '#4fd1ff', '#5ef0a0'];

let styled = false;
function addStyle() {
  if (styled) return;
  styled = true;
  const css = document.createElement('style');
  css.textContent = `
    @font-face { font-family: 'Bungee'; src: url('${new URL('Bungee-Regular.ttf', FONT)}') format('truetype'); font-display: swap; }
    @font-face { font-family: 'Fredoka'; src: url('${new URL('Fredoka.ttf', FONT)}') format('truetype'); font-weight: 300 700; font-display: swap; }
    .dfg-bar { position: fixed; left: 0; right: 0; top: 0; z-index: 7; display: flex; align-items: center; gap: 10px;
      padding: 8px 10px 8px 14px; min-height: 52px; box-sizing: border-box; font-family: ${TEXT};
      background: rgba(10, 14, 31, 0.94); color: ${C.ink}; border-radius: 0 0 24px 24px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55); }
    .dfg-bar::after { content: ''; position: absolute; left: 16px; right: 16px; bottom: -2px; height: 4px;
      background: radial-gradient(circle, ${C['mood-coral']} 1.6px, transparent 2px) 0 50% / 8px 4px repeat-x; }
    .dfg-title { font: 18px ${DISPLAY}; letter-spacing: 0.5px; white-space: nowrap; }
    .dfg-grad { background: ${GRADIENT}; -webkit-background-clip: text; background-clip: text; color: transparent; }
    .dfg-stats { flex: 1; display: flex; gap: 10px; justify-content: center; min-width: 0; overflow: hidden; }
    .dfg-stat { display: flex; flex-direction: column; align-items: center; line-height: 1; }
    .dfg-stat small { font: 500 10px ${TEXT}; letter-spacing: 1px; text-transform: uppercase; color: ${C['ink-muted']}; margin-bottom: 3px; }
    .dfg-stat b { font: 20px ${DISPLAY}; font-weight: normal; white-space: nowrap; transition: transform 0.15s; }
    .dfg-stat b.pop { transform: scale(1.35); }
    .dfg-btns { display: flex; gap: 8px; }
    .dfg-btn { width: 40px; height: 40px; border-radius: 50%; padding: 0; border: 1.5px solid ${C['rim-strong']}; font: 18px ${TEXT};
      color: ${C.ink}; background: ${C['night-600']}; }
    .dfg-btn:active { background: ${C.dot}; border-color: ${C.dot}; color: ${C['on-dot']}; }
    .dfg-screen { position: fixed; inset: 0; z-index: 20; display: flex; flex-direction: column; align-items: center;
      justify-content: center; gap: 14px; padding: 24px; box-sizing: border-box; font-family: ${TEXT}; color: ${C.ink};
      background: radial-gradient(circle, rgba(64, 140, 255, 0.22) 1.2px, transparent 1.6px) 0 0 / 14px 14px,
        radial-gradient(circle at 50% 28%, ${C['night-600']} 0, ${C['night-800']} 55%, ${C['night-900']} 100%); overflow-y: auto;
      animation: dfg-in 0.3s ease-out; }
    @keyframes dfg-in { from { opacity: 0; transform: scale(1.04); } to { opacity: 1; transform: none; } }
    .dfg-screen h1 { margin: 0; font: clamp(30px, 10vw, 52px) ${DISPLAY}; font-weight: normal; text-align: center; line-height: 1.05; }
    .dfg-screen .dfg-icon { font-size: 54px; line-height: 1; filter: drop-shadow(0 0 16px rgba(64, 140, 255, 0.55)); }
    .dfg-screen .dfg-sub { font: 500 16px ${TEXT}; color: ${C['ink-muted']}; text-align: center; max-width: 340px; }
    .dfg-stat b.dfg-big, .dfg-big { font: clamp(56px, 20vw, 96px) ${DISPLAY}; line-height: 1.05; padding: 0 4px; }
    .dfg-badge { font: 15px ${DISPLAY}; padding: 6px 14px; border-radius: 20px; color: #1a0f2e; background: ${GRADIENT};
      animation: dfg-glow 1s ease-in-out infinite alternate; }
    @keyframes dfg-glow { from { box-shadow: 0 0 6px #ff4fa3; } to { box-shadow: 0 0 22px #ffd166; } }
    .dfg-board { width: min(340px, 100%); border-radius: 16px; background: ${C['night-700']};
      padding: 10px 12px; box-sizing: border-box; }
    .dfg-board h2 { margin: 0 0 6px; font: 13px ${DISPLAY}; font-weight: normal; letter-spacing: 1px; text-align: center; }
    .dfg-row { display: grid; grid-template-columns: 28px 1fr auto; gap: 8px; align-items: baseline; padding: 4px 6px; border-radius: 8px; }
    .dfg-row b { font: 17px ${DISPLAY}; font-weight: normal; }
    .dfg-row span { font: 13px ${TEXT}; color: ${C['ink-muted']}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dfg-row i { font: 14px ${DISPLAY}; font-style: normal; color: ${C['ink-muted']}; }
    .dfg-row.me { background: rgba(255, 79, 163, 0.16); box-shadow: inset 0 0 0 1.5px ${C['mood-rose']}; border-radius: 999px; }
    .dfg-empty { text-align: center; font: 14px ${TEXT}; color: ${C['ink-muted']}; padding: 6px; }
    .dfg-actions { display: flex; gap: 12px; margin-top: 4px; }
    .dfg-play { font: 20px ${DISPLAY}; padding: 14px 28px; border: 0; border-radius: 30px; color: #1a0f2e; background: ${GRADIENT};
      box-shadow: 0 6px 22px rgba(255, 79, 163, 0.45); }
    .dfg-play:active { transform: scale(0.96); }
    .dfg-quit { font: 20px ${TEXT}; width: 56px; height: 56px; border-radius: 50%; border: 1.5px solid ${C['rim-strong']};
      color: ${C.ink}; background: ${C['night-600']}; }
    .dfg-quit:active { background: ${C.dot}; border-color: ${C.dot}; color: ${C['on-dot']}; }
    .dfg-hint { position: fixed; left: 0; right: 0; text-align: center; z-index: 4; pointer-events: none;
      font: 600 16px ${TEXT}; color: #fff; text-shadow: 0 1px 4px #000, 0 0 10px rgba(0, 0, 0, 0.6); }
  `;
  document.head.append(css);
}

export function createKit({ host, face, name }) {
  const added = [];
  let audio = null;
  addStyle();

  const roundButton = (text, act, size = 42) => {
    const b = document.createElement('button');
    b.textContent = text;
    Object.assign(b.style, {
      width: `${size}px`, height: `${size}px`, borderRadius: '50%', border: '1px solid #6af8',
      background: 'rgba(8, 14, 28, 0.8)', color: '#cde', font: `${Math.round(size * 0.43)}px system-ui`, padding: '0',
    });
    b.addEventListener('pointerup', (e) => { e.stopPropagation(); act(); });
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    return b;
  };

  const kit = {
    add(el) { host.append(el); added.push(el); return el; },
    adopt(el) { added.push(el); return el; }, // placed by the game, removed by stop()
    roundButton,
    bar(...buttons) {
      const bar = document.createElement('div');
      Object.assign(bar.style, { position: 'fixed', right: '10px', top: '10px', display: 'flex', gap: '8px', zIndex: '5' });
      for (const [text, act] of buttons) bar.append(roundButton(text, act));
      return kit.add(bar);
    },
    // A line of text, for hints; under the top bar unless placed elsewhere.
    label(style = {}) {
      const el = document.createElement('div');
      el.className = 'dfg-hint';
      Object.assign(el.style, { top: '64px' }, style);
      return kit.add(el);
    },

    // The top bar: the game's name, its stats in the middle, its buttons.
    hud({ icon = '', title = '', stats = [], buttons = [] }) {
      const bar = document.createElement('div');
      bar.className = 'dfg-bar';
      const t = document.createElement('div');
      t.className = 'dfg-title';
      t.innerHTML = `${icon} <span class="dfg-grad">${title}</span>`;
      const mid = document.createElement('div');
      mid.className = 'dfg-stats';
      const values = {};
      stats.forEach(([key, label], i) => {
        const st = document.createElement('div');
        st.className = 'dfg-stat';
        st.innerHTML = `<small>${label}</small><b></b>`;
        values[key] = st.lastChild;
        values[key].style.color = PALETTE[i % PALETTE.length];
        values[key].style.textShadow = `0 0 12px ${PALETTE[i % PALETTE.length]}66`;
        mid.append(st);
      });
      const right = document.createElement('div');
      right.className = 'dfg-btns';
      const btns = buttons.map(([text, act]) => {
        const b = document.createElement('button');
        b.className = 'dfg-btn';
        b.textContent = text;
        b.addEventListener('pointerup', (e) => { e.stopPropagation(); act(); });
        b.addEventListener('pointerdown', (e) => e.stopPropagation());
        right.append(b);
        return b;
      });
      // Narrow screens: the title gives way to the stats.
      if (stats.length * 64 + 150 > innerWidth - 120) t.innerHTML = icon;
      bar.append(t, mid, right);
      bar.addEventListener('pointerdown', (e) => e.stopPropagation());
      bar.addEventListener('pointerup', (e) => e.stopPropagation());
      kit.add(bar);
      return {
        el: bar, buttons: btns, height: 52,
        set(key, value) {
          const el = values[key];
          if (!el) return;
          const text = String(value);
          if (el.textContent === text) return;
          el.textContent = text;
          el.classList.remove('pop');
          void el.offsetWidth;
          el.classList.add('pop');
          clearTimeout(el.popT);
          el.popT = setTimeout(() => el.classList.remove('pop'), 150);
        },
        html(key, html) { if (values[key]) values[key].innerHTML = html; },
      };
    },

    // The lasting leaderboard: the 10 best runs, kept on the phone.
    // Returns where this run landed (rank 1.., or 0 if not in the top 10).
    record(score, detail = '') {
      const key = `dotface:board:${name}`;
      let board = [];
      try { board = JSON.parse(localStorage.getItem(key) || '[]'); } catch { /* none yet */ }
      const prevBest = Math.max(kit.best(0), board[0]?.score ?? 0);
      const entry = { score, detail, at: Date.now() };
      board.push(entry);
      board.sort((a, b) => b.score - a.score || a.at - b.at);
      board = board.slice(0, 10);
      try { localStorage.setItem(key, JSON.stringify(board)); } catch { /* no storage */ }
      const best = kit.best(score);
      return { rank: board.indexOf(entry) + 1, best, board, isBest: score > prevBest && score > 0 };
    },
    board() {
      try { return JSON.parse(localStorage.getItem(`dotface:board:${name}`) || '[]'); } catch { return []; }
    },

    // The full-screen card between games: before the first (no score) and
    // after each. Play starts a game, ✕ leaves.
    screen({ icon = '', title = '', sub = '', score = null, scoreLabel = 'Score', result = null, play = 'Play', onPlay, onExit }) {
      kit.closeScreen();
      const el = document.createElement('div');
      el.className = 'dfg-screen';
      const board = result?.board ?? kit.board();
      const best = result?.best ?? kit.best(0);
      const when = (at) => {
        const d = new Date(at), today = new Date();
        return d.toDateString() === today.toDateString()
          ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
      };
      const rows = board.map((r, i) => `<div class="dfg-row${result?.rank === i + 1 ? ' me' : ''}">
          <i>${i + 1}</i><span><b class="dfg-grad">${r.score}</b> ${r.detail ? `· ${r.detail}` : ''}</span><span>${when(r.at)}</span></div>`).join('');
      el.innerHTML = `
        <div class="dfg-icon">${icon}</div>
        <h1 class="dfg-grad">${score === null ? title : result?.isBest ? 'New highscore!' : 'Game over'}</h1>
        ${score === null ? `<div class="dfg-sub">${sub}</div>` : `
          <div class="dfg-stat"><small>${scoreLabel}</small><b class="dfg-big dfg-grad">${score}</b></div>
          ${result?.isBest ? '<div class="dfg-badge">★ best ever ★</div>' : `<div class="dfg-sub">Highscore <b class="dfg-grad" style="font-family:${DISPLAY}">${best}</b>${result?.rank ? ` · #${result.rank} on the board` : ''}</div>`}
          ${sub ? `<div class="dfg-sub">${sub}</div>` : ''}`}
        <div class="dfg-board"><h2 class="dfg-grad">Leaderboard</h2>${rows || '<div class="dfg-empty">No games yet. Be the first!</div>'}</div>
        <div class="dfg-actions"><button class="dfg-play">▶ ${score === null ? play : 'Again'}</button><button class="dfg-quit">✕</button></div>`;
      const stop = (e) => e.stopPropagation();
      el.addEventListener('pointerdown', stop);
      el.addEventListener('pointerup', stop);
      el.querySelector('.dfg-play').addEventListener('pointerup', (e) => { e.stopPropagation(); kit.closeScreen(); onPlay?.(); });
      el.querySelector('.dfg-quit').addEventListener('pointerup', (e) => { e.stopPropagation(); onExit?.(); });
      // A count up to the score.
      const big = el.querySelector('.dfg-big');
      if (big && score > 0) {
        const t0 = performance.now(), dur = Math.min(1200, 300 + score * 4);
        const tick = (now) => {
          const k = Math.min(1, (now - t0) / dur);
          big.textContent = String(Math.round(score * (1 - (1 - k) ** 3)));
          if (k < 1 && el.isConnected) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
      kit.add(el);
      kit.screenEl = el;
      return el;
    },
    closeScreen() { kit.screenEl?.remove(); kit.screenEl = null; },
    get screenOpen() { return !!kit.screenEl; },

    canvas() {
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
      const c = document.createElement('canvas');
      Object.assign(c.style, { position: 'fixed', left: '0', top: '0', width: '100%', height: '100%', touchAction: 'none' });
      const fit = () => { c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr); };
      fit();
      c.fit = fit;
      c.dpr = dpr;
      return kit.add(c);
    },
    placeFace(x, y, w, extra = {}) {
      const h = w * 1.25;
      Object.assign(face.style, {
        position: 'fixed', width: `${w}px`, height: `${h}px`, left: `${x - w / 2}px`, top: `${y - h / 2}px`,
        transform: '', opacity: '1',
      }, extra);
    },
    tone(freq, seconds = 0.18, type = 'sine', volume = 0.12) {
      try {
        audio ??= new AudioContext();
        if (audio.state === 'suspended') audio.resume();
        const t = audio.currentTime;
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = type; o.frequency.value = freq;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(volume, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
        o.connect(g).connect(audio.destination);
        o.start(t); o.stop(t + seconds + 0.02);
      } catch { /* no sound here */ }
    },
    best(score) {
      const key = `dotface:best:${name}`;
      let best = 0;
      try { best = Number(localStorage.getItem(key)) || 0; } catch { /* no storage */ }
      if (score > best) {
        best = score;
        try { localStorage.setItem(key, String(best)); } catch { /* no storage */ }
      }
      return best;
    },
    stop() {
      for (const el of added) el.remove();
      added.length = 0;
      for (const k of ['position', 'width', 'height', 'left', 'top', 'transform', 'opacity', 'transition', 'filter']) face.style[k] = '';
      audio?.close?.().catch(() => {});
      audio = null;
    },
  };
  return kit;
}
