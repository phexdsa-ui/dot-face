// Copy me: the face pulls a face, you copy it with your own (front camera).
// Each round shows a face for a moment, then you have a few seconds to match
// it; the closest moment counts, 0 to 100. Five rounds, the best total is kept.
// The dot face keeps your head turns while it holds its expression, and a
// small mirror in the corner shows you.
//
//   const game = createCopyMe({ host, face, events, act });
//   game.stop();
//
// act:    from overlay.html: pose(values | null) holds the face's expression,
//         track(on) opens the camera (false while the app asks for it),
//         tracked() -> { found, values, video, error }: your own face's parameters,
//         mood(name, intensity, seconds)
// events: { exit() }

import { createKit, DISPLAY } from './kit.js';

// The faces to copy: face parameters (src/face/params.js).
export const FACES = [
  { name: 'Big grin', icon: '😁', params: { smile: 1, cheekRaise: 0.9, eyeSquint: 0.4, jawOpen: 0.3 } },
  { name: 'Wow', icon: '😮', params: { jawOpen: 0.7, browRaise: 1, eyeWide: 0.8 } },
  { name: 'Grumpy', icon: '😠', params: { browFurrow: 1, lipPress: 0.7, smile: -0.4, eyeSquint: 0.3 } },
  { name: 'Sad', icon: '😢', params: { smile: -0.9, browInnerUp: 0.9 } },
  { name: 'Yuck', icon: '🤢', params: { noseWrinkle: 0.9, upperLipRaise: 0.8, browFurrow: 0.5, eyeSquint: 0.4 } },
  { name: 'Kiss', icon: '😗', params: { mouthRound: 1 } },
  { name: 'Eek', icon: '😬', params: { mouthWide: 1, eyeWide: 0.6, browInnerUp: 0.5 } },
  { name: 'Sleepy', icon: '😪', params: { eyeClose: 0.85, jawOpen: 0.35, browRaise: 0 } },
  { name: 'Shocked', icon: '😱', params: { jawOpen: 1, eyeWide: 1, browRaise: 0.8, browInnerUp: 0.6 } },
  { name: 'Smug', icon: '😏', params: { smile: 0.5, eyeSquint: 0.5, lipPress: 0.4 } },
];

// The parameters that make an expression (no head turns, no gaze).
export const KEYS = ['browRaise', 'browInnerUp', 'browFurrow', 'eyeWide', 'eyeClose', 'eyeSquint',
  'noseWrinkle', 'cheekRaise', 'jawOpen', 'smile', 'mouthWide', 'mouthRound', 'lipPress', 'upperLipRaise'];

// How close a face is to the target, 0..100: how far you go on each thing
// the target does (70% of the way counts as all, as the camera reads faces
// weaker than the dots show them), less whatever else your face does.
export function match(target, yours) {
  let reach = 0, active = 0, leak = 0, idle = 0;
  for (const k of KEYS) {
    const t = target[k] ?? 0, y = yours[k] ?? 0;
    if (Math.abs(t) > 0.15) {
      const along = (y * Math.sign(t)) / (0.7 * Math.abs(t));
      const w = Math.abs(t);
      reach += w * Math.max(0, Math.min(1, along));
      active += w;
    } else {
      leak += Math.max(0, Math.abs(y - t) - 0.15);
      idle++;
    }
  }
  const got = active ? reach / active : 1;
  const extra = idle ? Math.min(0.6, (leak / idle) * 2.5) : 0;
  return Math.round(100 * got * (1 - extra));
}

const ROUNDS = 5, SHOW = 1.6, COPY = 4;

export function createCopyMe({ host, face, events = {}, act = {}, rng = Math.random }) {
  const kit = createKit({ host, face, name: 'copy-me' });
  const hud = kit.hud({
    icon: '🪞', title: 'Copy me',
    stats: [['round', 'Round'], ['last', 'Last'], ['total', 'Total']],
    buttons: [['↺', () => newRun()], ['✕', () => events.exit?.()]],
  });
  const text = kit.label({ top: '64px', left: '110px', right: '10px' });
  const INTRO = 'The face pulls a face. Copy it with yours on the front camera within 4 seconds. Your closest moment scores up to 100. Five rounds.';

  // Big words under the face, and a meter of how close you are.
  const big = kit.label({ top: 'auto', bottom: '84px', font: `28px ${DISPLAY}` });
  const meter = document.createElement('div');
  Object.assign(meter.style, {
    position: 'fixed', left: '15%', right: '15%', bottom: '60px', height: '12px', borderRadius: '6px',
    background: 'rgba(255, 255, 255, 0.15)', overflow: 'hidden', zIndex: '4', pointerEvents: 'none',
  });
  const fill = document.createElement('div');
  Object.assign(fill.style, { height: '100%', width: '0%', background: '#6af', transition: 'width 0.1s' });
  meter.append(fill);
  kit.add(meter);

  // You, small and mirrored, top left.
  const mirror = document.createElement('canvas');
  mirror.width = 120; mirror.height = 160;
  Object.assign(mirror.style, {
    position: 'fixed', left: '12px', top: '62px', width: '90px', height: '120px', borderRadius: '10px',
    border: '1px solid #6af8', background: 'rgba(0, 0, 0, 0.5)', transform: 'scaleX(-1)', zIndex: '4', pointerEvents: 'none',
  });
  kit.add(mirror);
  const mg = mirror.getContext('2d');

  let round = 0, total = 0, scores = [];
  let phase = 'idle';   // 'idle' (card) | 'wait' (camera) | 'show' | 'copy' | 'result' | 'over'
  let target = null, bestNow = 0, phaseT = 0, live = 0;
  let order = [];
  let raf = 0, last = performance.now();
  let asked = 0;

  function layout() {
    const W = innerWidth, H = innerHeight;
    const fw = Math.min(W * 0.8, (H - 260) / 1.25);
    kit.placeFace(W / 2, 60 + (H - 200) / 2, fw);
  }
  addEventListener('resize', layout);

  function newRun() {
    kit.closeScreen();
    round = 0; total = 0; scores = [];
    hud.set('round', `0/${ROUNDS}`); hud.set('last', '–'); hud.set('total', 0);
    order = [...FACES].sort(() => rng() - 0.5).slice(0, ROUNDS);
    act.pose?.(null);
    act.mood?.('neutral', 1, 1e9);
    phase = 'wait'; phaseT = 0;
    startCamera();
  }

  function startCamera() {
    if (act.track?.(true) === false) { // the app is asking for the camera
      text.textContent = 'Allow the camera, then tap ↺';
      return;
    }
    text.textContent = 'Look at the camera…';
  }

  function nextRound() {
    target = order[round];
    round++;
    phase = 'show'; phaseT = 0; bestNow = 0;
    act.pose?.(Object.fromEntries(KEYS.map((k) => [k, target.params[k] ?? 0])));
    big.textContent = `${target.icon} ${target.name}`;
    text.textContent = 'Watch…';
    hud.set('round', `${round}/${ROUNDS}`);
    kit.tone(660, 0.12);
  }

  function step(dt) {
    if (phase === 'idle') return;
    phaseT += dt;
    const seen = act.tracked?.() ?? { found: false, values: {} };
    drawMirror(seen.video);
    live = seen.found && target ? match(target.params, seen.values) : 0;
    if (phase === 'wait') {
      big.textContent = '';
      if (seen.error) text.textContent = `The camera did not start: ${seen.error}`;
      else if (seen.found && phaseT > 0.8) nextRound();
      else if (!seen.found && phaseT > 8 && !asked) { asked = 1; text.textContent = 'No face seen yet: more light, face the phone'; }
      fill.style.width = '0%';
      return;
    }
    if (phase === 'show' && phaseT > SHOW) {
      phase = 'copy'; phaseT = 0;
      kit.tone(880, 0.12);
    }
    if (phase === 'copy') {
      bestNow = Math.max(bestNow, live);
      const left = Math.ceil(COPY - phaseT);
      text.textContent = `Copy it! ${left}`;
      fill.style.width = `${live}%`;
      fill.style.background = live > 75 ? '#4caf50' : live > 45 ? '#f5c400' : '#6af';
      if (!seen.found) big.textContent = 'Where are you?';
      else big.textContent = `${target.icon} ${target.name} · ${live}`;
      if (phaseT > COPY) endRound();
    }
    if (phase === 'result' && phaseT > 1.6) {
      if (round < ROUNDS) nextRound();
      else finish();
    }
  }

  function endRound() {
    phase = 'result'; phaseT = 0;
    scores.push(bestNow);
    total += bestNow;
    act.pose?.(null);
    const good = bestNow >= 70;
    act.mood?.(good ? 'joy' : bestNow >= 40 ? 'surprise' : 'sadness', 1, 1.5);
    kit.tone(good ? 1046 : 330, 0.25, good ? 'sine' : 'triangle');
    big.textContent = `${bestNow} ${good ? '🎉' : bestNow >= 40 ? '👍' : '🙈'}`;
    text.textContent = '';
    hud.set('last', bestNow);
    hud.set('total', total);
  }

  function finish() {
    phase = 'over';
    const result = kit.record(total, scores.join(' · '));
    act.mood?.(total >= 350 ? 'joy' : 'neutral', 1, 1e9);
    act.track?.(false);
    big.textContent = '';
    text.textContent = '';
    fill.style.width = '0%';
    setTimeout(() => {
      if (phase !== 'over') return;
      kit.screen({ icon: '🪞', title: 'Copy me', score: total, scoreLabel: `Out of ${ROUNDS * 100}`, result,
        sub: `Rounds: ${scores.join(' · ')}`, onPlay: newRun, onExit: () => events.exit?.() });
      if (result.isBest) kit.tone(1046, 0.4);
    }, 900);
  }

  function drawMirror(video) {
    mg.fillStyle = '#000';
    mg.fillRect(0, 0, mirror.width, mirror.height);
    if (!video || !(video.videoWidth > 0)) return;
    // Cover the box with the middle of the picture.
    const s = Math.max(mirror.width / video.videoWidth, mirror.height / video.videoHeight);
    const w = video.videoWidth * s, h = video.videoHeight * s;
    try { mg.drawImage(video, (mirror.width - w) / 2, (mirror.height - h) / 2, w, h); } catch { /* not ready */ }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
  }

  layout();
  kit.screen({ icon: '🪞', title: 'Copy me', sub: INTRO, onPlay: newRun, onExit: () => events.exit?.() });
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      cancelAnimationFrame(raf);
      removeEventListener('resize', layout);
      act.pose?.(null);
      act.track?.(false);
      kit.stop();
    },
    get state() { return { phase, round, total, scores: [...scores], live }; },
  };
}
