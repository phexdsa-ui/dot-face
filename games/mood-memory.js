// Mood memory: the face shows a row of moods, one after the other, and you
// tap them back in the same order on the ring of mood buttons around it.
// Every round the row grows by one and plays a little faster. One wrong tap
// ends the run; the best run is kept. The face's dots take the colour of the
// mood it shows. The streak counts correct taps in a row, over rounds: a
// number and a row of little plain white heads, one per tap. Tap a head to
// peek: for a moment it shows the mood that tap was, in its colour (pictures
// of the big face, taken the first time it shows each mood). The best
// streak is kept too.
// Every tap has a 10 second clock: the seconds left are the tap's points
// (the score), and when it runs out the run ends.
//
//   const game = createMoodMemory({ host, face, events, act });
//   game.stop();
//
// face:   the element holding the dot face (the game centres and sizes it)
// act:    { mood(name, intensity, seconds), tint(regions | null, rgb, mix) } from overlay.html
// events: { exit() }

import { createKit, DISPLAY } from './kit.js';
import { REGIONS } from '../src/face/regions.js';

const heads = []; // a picture of the face per mood (data URL), kept for the next game
let plainHead = ''; // the face without a mood, in white

// The streak's coins: one head of a colour stands for this many taps.
export const TIERS = [
  { n: 100, color: '#ffd700' },
  { n: 50, color: '#ff4fa3' },
  { n: 20, color: '#b388eb' },
  { n: 10, color: '#4fd1ff' },
  { n: 5, color: '#5ef0a0' },
];
const tintCache = new Map(); // tier -> data URL (the plain head in its colour)
function tinted(tier) {
  if (!plainHead) return '';
  const key = `${tier.n}:${plainHead.length}`;
  if (tintCache.has(key)) return tintCache.get(key);
  // Drawn once the plain picture has loaded; until then the plain one shows.
  tintCache.set(key, plainHead);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    // The dots (bright) take the colour; the dark patch stays dark.
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = tier.color;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(img, 0, 0);
    tintCache.set(key, c.toDataURL('image/png'));
  };
  img.src = plainHead;
  return plainHead;
}

export const MOODS = [
  { name: 'joy', icon: '😊', color: '#f5c400', freq: 523 },
  { name: 'surprise', icon: '😮', color: '#29b6f6', freq: 587 },
  { name: 'anger', icon: '😠', color: '#e53935', freq: 659 },
  { name: 'sadness', icon: '😢', color: '#5c6bc0', freq: 698 },
  { name: 'fear', icon: '😨', color: '#ab47bc', freq: 784 },
  { name: 'disgust', icon: '🤢', color: '#43a047', freq: 880 },
];

export function createMoodMemory({ host, face, events = {}, act = {}, rng = Math.random }) {
  // Points since the 10 second clock (rounds before): a board of its own.
  const kit = createKit({ host, face, name: 'mood-memory-points' });
  const rgbOf = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
  // The face pulls a mood, its dots in that mood's colour (neutral: its own).
  const mood = (name, intensity = 1) => {
    act.mood?.(name, intensity, 1e9);
    const m = MOODS.find((x) => x.name === name);
    act.tint?.(m ? REGIONS : null, m ? rgbOf(m.color) : undefined, 0.85);
  };
  // A soft dark patch behind the ring, so it reads over any app.
  const shade = document.createElement('div');
  Object.assign(shade.style, { position: 'fixed', inset: '0', pointerEvents: 'none',
    background: 'radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0.55) 0, rgba(0, 0, 0, 0.35) 45%, rgba(0, 0, 0, 0.15) 75%)' });
  host.prepend(shade);
  kit.adopt(shade);
  const hud = kit.hud({
    icon: '🧠', title: 'Memory',
    stats: [['score', 'Score'], ['time', 'Time'], ['round', 'Round'], ['streak', 'Streak']],
    buttons: [['↺', () => newRun()], ['✕', () => events.exit?.()]],
  });
  // The streak as heads, under the bar: like coins, a coloured head stands
  // for 100, 50, 20, 10 or 5 taps, a plain white one for each tap left over.
  // A tap on a white head peeks at its mood; on a coloured one, shows its worth.
  const row = document.createElement('div');
  Object.assign(row.style, {
    position: 'fixed', left: '0', right: '0', top: '58px', display: 'flex', justifyContent: 'center', alignItems: 'center',
    gap: '3px', flexWrap: 'wrap', padding: '0 10px', zIndex: '4', pointerEvents: 'none', minHeight: '40px',
  });
  kit.add(row);
  const text = kit.label({ top: '104px' });
  let streak = 0, bestStreak = 0, taps = []; // taps: the moods of the streak's last taps
  try { bestStreak = Number(localStorage.getItem('dotface:best:mood-memory-streak')) || 0; } catch { /* no storage */ }
  const HEAD = 34;
  const showStreak = (added = false) => {
    if (streak > bestStreak) {
      bestStreak = streak;
      try { localStorage.setItem('dotface:best:mood-memory-streak', String(bestStreak)); } catch { /* no storage */ }
    }
    hud.set('streak', streak);
    drawRow(added);
  };
  const headEl = (src, size = HEAD) => {
    const el = document.createElement('img');
    el.alt = '';
    Object.assign(el.style, { width: `${size}px`, height: `${size}px`, borderRadius: '50%', display: 'block' });
    if (src) el.src = src; else el.style.filter = 'grayscale(1) brightness(2.2)';
    return el;
  };
  function drawRow(added = false) {
    const old = row.children.length;
    row.textContent = '';
    let left = streak;
    const coins = [];
    for (const tier of TIERS) while (left >= tier.n && tier.n > 1) { coins.push(tier); left -= tier.n; }
    for (const tier of coins) {
      const wrap = document.createElement('span');
      Object.assign(wrap.style, { position: 'relative', pointerEvents: 'auto', transition: 'transform 0.25s cubic-bezier(.2, 1.6, .5, 1)' });
      const img = headEl(tinted(tier));
      img.style.boxShadow = `0 0 10px ${tier.color}, inset 0 0 0 2px ${tier.color}`;
      const badge = document.createElement('b');
      badge.textContent = String(tier.n);
      Object.assign(badge.style, {
        position: 'absolute', right: '-4px', bottom: '-4px', font: `11px ${DISPLAY}`, color: '#120d2c',
        background: tier.color, borderRadius: '8px', padding: '1px 4px', lineHeight: '1.2',
      });
      wrap.append(img, badge);
      row.append(wrap);
    }
    // The singles: the streak's last taps, each a plain head that can be peeked at.
    const singles = taps.slice(taps.length - left);
    singles.forEach((i) => {
      const el = headEl(plainHead);
      el.style.pointerEvents = 'auto';
      el.style.background = 'rgba(6, 10, 20, 0.85)';
      el.style.transition = 'transform 0.25s cubic-bezier(.2, 1.6, .5, 1)';
      let back = 0;
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        clearTimeout(back);
        if (heads[i]) { el.src = heads[i]; el.style.filter = ''; }
        el.style.transform = 'scale(1.35)';
        el.style.boxShadow = `0 0 12px ${MOODS[i].color}`;
        back = setTimeout(() => {
          if (plainHead) el.src = plainHead; else el.style.filter = 'grayscale(1) brightness(2.2)';
          el.style.transform = ''; el.style.boxShadow = '';
        }, 1100);
      });
      row.append(el);
    });
    // The newest head pops in; a new coin pops bigger.
    const last = row.lastElementChild;
    if (added && last) {
      const grew = row.children.length < old || left === 0;
      const target = left === 0 ? row.children[coins.length - 1] : last;
      if (target) {
        target.style.transform = grew && left === 0 ? 'scale(1.8)' : 'scale(0.2)';
        requestAnimationFrame(() => requestAnimationFrame(() => { target.style.transform = ''; }));
      }
    }
  }
  const addHead = (i) => {
    taps.push(i);
    if (taps.length > 200) taps.shift();
    showStreak(true);
    if (streak % 5 === 0) { // a new coin
      kit.tone(880, 0.1); setTimeout(() => kit.tone(1320, 0.18), 90);
    }
  };
  const buttons = MOODS.map((m, i) => {
    const b = kit.roundButton(m.icon, () => tap(i), 64);
    Object.assign(b.style, {
      position: 'fixed', margin: '-32px 0 0 -32px', fontSize: '30px', zIndex: '3',
      borderColor: m.color, transition: 'transform 0.12s, background 0.12s, box-shadow 0.12s',
    });
    return kit.add(b);
  });

  function layout() {
    const W = innerWidth, H = innerHeight;
    const fw = Math.min(W, H / 1.25) * 0.55;
    kit.placeFace(W / 2, H / 2, fw);
    const r = Math.min(fw * 0.62 + 60, Math.min(W, H) / 2 - 40);
    buttons.forEach((b, i) => {
      const a = -Math.PI / 2 + (i / buttons.length) * Math.PI * 2;
      b.style.left = `${W / 2 + r * Math.cos(a)}px`;
      b.style.top = `${H / 2 + r * Math.sin(a)}px`;
    });
  }
  addEventListener('resize', layout);

  const light = (i, on) => {
    const b = buttons[i], m = MOODS[i];
    b.style.background = on ? `${m.color}66` : 'rgba(8, 14, 28, 0.8)';
    b.style.boxShadow = on ? `0 0 26px ${m.color}, 0 0 0 3px ${m.color}` : '';
    b.style.transform = on ? 'scale(1.18)' : '';
  };

  // The clock for each tap, as a bar under the hint that runs down.
  const TAP_TIME = 10; // seconds
  const clockBar = document.createElement('div');
  Object.assign(clockBar.style, { position: 'fixed', left: '50%', top: '138px', width: '220px', height: '8px', marginLeft: '-110px',
    borderRadius: '4px', background: 'rgba(255,255,255,0.12)', zIndex: '4', pointerEvents: 'none', overflow: 'hidden', opacity: '0', transition: 'opacity 0.2s' });
  const clockFill = document.createElement('div');
  Object.assign(clockFill.style, { height: '100%', width: '100%', borderRadius: '4px' });
  clockBar.append(clockFill);
  kit.add(clockBar);
  let score = 0, deadline = 0, clockRaf = 0;
  const secondsLeft = () => Math.max(0, (deadline - performance.now()) / 1000);
  function startClock() {
    deadline = performance.now() + TAP_TIME * 1000;
    clockBar.style.opacity = '1';
    cancelAnimationFrame(clockRaf);
    const tick = () => {
      if (phase !== 'input') return;
      const left = secondsLeft();
      hud.set('time', Math.ceil(left)); // whole seconds (a stat pops when it changes); the bar runs smoothly
      const k = left / TAP_TIME;
      clockFill.style.width = `${k * 100}%`;
      clockFill.style.background = `hsl(${Math.round(k * 120)}, 90%, 55%)`;
      if (left <= 0) { gameOver(null); return; }
      clockRaf = requestAnimationFrame(tick);
    };
    tick();
  }
  function stopClock() {
    cancelAnimationFrame(clockRaf);
    clockBar.style.opacity = '0';
  }

  let seq = [];
  let pos = 0;          // how far the player got in this round
  let phase = 'idle';   // 'show' | 'input' | 'over'
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const clear = () => { timers.forEach(clearTimeout); timers = []; };

  // ---------- the heads ----------
  // A picture of the face as it is now, the head cut out round, in one colour.
  // The face's canvas only holds a picture while a frame is drawn, so it is
  // read in an animation frame queued after the renderer's.
  const snap = (color) => new Promise((resolve) => setTimeout(() => requestAnimationFrame(() => {
    const src = face.querySelector('canvas');
    const dots = document.createElement('canvas');
    dots.width = dots.height = 128;
    const d = dots.getContext('2d');
    if (src?.width) {
      // The head fills about the middle 48% x 64% of the face's box.
      const sw = src.width * 0.6, sh = src.height * 0.7, sx = src.width * 0.2, sy = src.height * 0.16;
      const k = 120 / Math.max(sw, sh);
      d.drawImage(src, sx, sy, sw, sh, (128 - sw * k) / 2, (128 - sh * k) / 2 + 2, sw * k, sh * k);
      d.globalCompositeOperation = 'source-atop'; // every dot in the mood's colour
      d.fillStyle = color;
      d.fillRect(0, 0, 128, 128);
    }
    // On a dark round patch, the dots thickened, so the tiny head reads on any app.
    const out = document.createElement('canvas');
    out.width = out.height = 128;
    const g = out.getContext('2d');
    g.fillStyle = 'rgba(6, 10, 20, 0.85)';
    g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'lighter';
    for (const [ox, oy] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [0, 0]]) g.drawImage(dots, ox, oy); // thicker dots
    resolve(out.toDataURL('image/png'));
  }), 0));
  function newRun() {
    kit.closeScreen();
    clear();
    buttons.forEach((_, i) => light(i, false));
    seq = [];
    streak = 0;
    score = 0;
    taps = [];
    hud.set('round', 0);
    hud.set('score', 0);
    hud.set('time', TAP_TIME);
    showStreak();
    mood('neutral');
    text.textContent = 'Watch the face, then copy its moods';
    // The plain white head, once, while the face rests before the first round.
    if (!plainHead) later(() => snap('#ffffff').then((url) => { plainHead ||= url; }), 900);
    later(nextRound, 1200);
  }

  function nextRound() {
    seq.push(Math.floor(rng() * MOODS.length));
    pos = 0;
    phase = 'show';
    hud.set('round', seq.length);
    text.textContent = 'Watch…';
    // Faster as it grows, but never too fast for the face to change.
    const on = Math.max(380, 800 - seq.length * 35), off = Math.max(160, 300 - seq.length * 12);
    let t = 500;
    seq.forEach((i) => {
      later(() => { light(i, true); mood(MOODS[i].name); kit.tone(MOODS[i].freq, on / 1000 * 0.8); }, t);
      // The first time the face holds this mood, a picture of it for the streak.
      if (!heads[i]) later(() => { if (!heads[i]) snap(MOODS[i].color).then((url) => { heads[i] ??= url; }); }, t + on - 40);
      later(() => { light(i, false); mood('neutral', 0.6); }, t + on);
      t += on + off;
    });
    later(() => {
      phase = 'input';
      text.textContent = `Your turn 0/${seq.length}`;
      startClock();
    }, t);
  }

  function tap(i) {
    if (phase !== 'input') return;
    light(i, true);
    later(() => light(i, false), 220);
    if (i !== seq[pos]) return gameOver(i);
    // The seconds left on the clock are the points (at least 1).
    const points = Math.max(1, Math.ceil(secondsLeft()));
    score += points;
    hud.set('score', score);
    kit.tone(MOODS[i].freq, 0.18);
    mood(MOODS[i].name);
    pos++;
    streak++;
    addHead(i);
    text.textContent = `Your turn ${pos}/${seq.length} · +${points}`;
    if (pos < seq.length) startClock();
    if (pos === seq.length) {
      stopClock();
      phase = 'show';
      later(() => { act.mood?.('joy', 1, 1e9); act.tint?.(null); text.textContent = `Round ${seq.length} done!`; kit.tone(1046, 0.15); }, 300);
      later(nextRound, 1300);
    }
  }

  // wrong: the mood tapped, or null when the clock ran out.
  function gameOver(wrong) {
    phase = 'over';
    stopClock();
    kit.tone(140, 0.5, 'sawtooth', 0.08);
    mood('sadness', 1);
    const lost = streak;
    const rounds = seq.length - 1;
    const result = kit.record(score, `round ${seq.length} · ${lost} taps in a row`);
    // Show what it should have been, then the card.
    const right = seq[pos];
    later(() => light(right, true), 250);
    later(() => light(right, false), 1100);
    const why = wrong === null ? `Time's up! It was ${MOODS[right].icon}` : `Oops, it was ${MOODS[right].icon}, not ${MOODS[wrong].icon}`;
    text.textContent = why;
    later(() => {
      kit.screen({ icon: '🧠', title: 'Mood memory', score, scoreLabel: 'Points', result,
        sub: `${why} · ${rounds} rounds · ${lost} taps in a row`, onPlay: newRun, onExit: () => events.exit?.() });
      if (result.isBest) kit.tone(1046, 0.4);
    }, 1700);
  }

  layout();
  showStreak();
  mood('neutral');
  kit.screen({ icon: '🧠', title: 'Mood memory', onPlay: newRun, onExit: () => events.exit?.(),
    sub: 'The face shows a row of moods. Tap them back in order, one more every round. Each tap has 10 seconds: the seconds left are your points. Your streak builds up in heads: coloured ones are worth 5, 10, 20, 50 and 100.' });

  return {
    stop() {
      clear();
      stopClock();
      phase = 'stopped';
      act.tint?.(null);
      removeEventListener('resize', layout);
      kit.stop();
    },
    // For tests.
    get state() { return { phase, score, seq: [...seq], pos, streak, heads: heads.filter(Boolean).length, row: row.children.length }; },
    tap,
  };
}
