// Mood memory: the face shows a row of moods, one after the other, and you
// tap them back in the same order on the ring of mood buttons around it.
// Every round the row grows by one and plays a little faster. One wrong tap
// ends the run; the best run is kept.
//
//   const game = createMoodMemory({ host, face, events, act });
//   game.stop();
//
// face:   the element holding the dot face (the game centres and sizes it)
// act:    { mood(name, intensity, seconds) } from overlay.html, sets the face's expression
// events: { exit() }

import { createKit } from './kit.js';

export const MOODS = [
  { name: 'joy', icon: '😊', color: '#f5c400', freq: 523 },
  { name: 'surprise', icon: '😮', color: '#29b6f6', freq: 587 },
  { name: 'anger', icon: '😠', color: '#e53935', freq: 659 },
  { name: 'sadness', icon: '😢', color: '#5c6bc0', freq: 698 },
  { name: 'fear', icon: '😨', color: '#ab47bc', freq: 784 },
  { name: 'disgust', icon: '🤢', color: '#43a047', freq: 880 },
];

export function createMoodMemory({ host, face, events = {}, act = {}, rng = Math.random }) {
  const kit = createKit({ host, face, name: 'mood-memory' });
  const mood = (name, intensity = 1) => act.mood?.(name, intensity, 1e9);
  // A soft dark patch behind the ring, so it reads over any app.
  const shade = document.createElement('div');
  Object.assign(shade.style, { position: 'fixed', inset: '0', pointerEvents: 'none',
    background: 'radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0.55) 0, rgba(0, 0, 0, 0.35) 45%, rgba(0, 0, 0, 0.15) 75%)' });
  host.prepend(shade);
  kit.adopt(shade);
  const text = kit.label();
  kit.bar(['↺', () => newRun()], ['✕', () => events.exit?.()]);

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
    b.style.background = on ? m.color : 'rgba(8, 14, 28, 0.8)';
    b.style.boxShadow = on ? `0 0 22px ${m.color}` : '';
    b.style.transform = on ? 'scale(1.18)' : '';
  };

  let seq = [];
  let pos = 0;          // how far the player got in this round
  let phase = 'idle';   // 'show' | 'input' | 'over'
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const clear = () => { timers.forEach(clearTimeout); timers = []; };

  function newRun() {
    clear();
    buttons.forEach((_, i) => light(i, false));
    seq = [];
    mood('neutral');
    text.textContent = 'Watch the face, then copy its moods';
    later(nextRound, 1200);
  }

  function nextRound() {
    seq.push(Math.floor(rng() * MOODS.length));
    pos = 0;
    phase = 'show';
    text.textContent = `Round ${seq.length} · watch…`;
    // Faster as it grows, but never too fast for the face to change.
    const on = Math.max(380, 800 - seq.length * 35), off = Math.max(160, 300 - seq.length * 12);
    let t = 500;
    seq.forEach((i) => {
      later(() => { light(i, true); mood(MOODS[i].name); kit.tone(MOODS[i].freq, on / 1000 * 0.8); }, t);
      later(() => { light(i, false); mood('neutral', 0.6); }, t + on);
      t += on + off;
    });
    later(() => {
      phase = 'input';
      text.textContent = `Round ${seq.length} · your turn (0/${seq.length})`;
    }, t);
  }

  function tap(i) {
    if (phase !== 'input') return;
    light(i, true);
    later(() => light(i, false), 220);
    if (i !== seq[pos]) return gameOver(i);
    kit.tone(MOODS[i].freq, 0.18);
    mood(MOODS[i].name);
    pos++;
    text.textContent = `Round ${seq.length} · your turn (${pos}/${seq.length})`;
    if (pos === seq.length) {
      phase = 'show';
      later(() => { mood('joy', 1); text.textContent = `Round ${seq.length} done!`; }, 300);
      later(nextRound, 1300);
    }
  }

  function gameOver(wrong) {
    phase = 'over';
    kit.tone(140, 0.5, 'sawtooth', 0.08);
    mood('sadness', 1);
    const score = seq.length - 1;
    const best = kit.best(score);
    // Show what it should have been.
    const right = seq[pos];
    later(() => light(right, true), 250);
    later(() => light(right, false), 1100);
    text.textContent = `Oops, it was ${MOODS[right].icon}, not ${MOODS[wrong].icon}. ${score} round${score === 1 ? '' : 's'} · best ${best} · ↺ to play again`;
  }

  layout();
  newRun();

  return {
    stop() {
      clear();
      removeEventListener('resize', layout);
      kit.stop();
    },
    // For tests.
    get state() { return { phase, seq: [...seq], pos }; },
    tap,
  };
}
