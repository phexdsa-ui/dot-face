// Small shared pieces for the floater's mini-games (games/*.js, started from
// overlay.html's Games ring). Pool predates this and keeps its own.
//
//   const kit = createKit({ host, face, name: 'memory' });
//   kit.bar(['↺', restart], ['✕', exit]);   round buttons, top right
//   kit.placeFace(x, y, width)               centre of the face, CSS px
//   kit.tone(440, 0.2)                       a short beep (Web Audio)
//   kit.best(score)                          keeps and returns the best score
//   kit.stop()                               removes all it added, frees the face

export function createKit({ host, face, name }) {
  const added = [];
  let audio = null;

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
    // A line of text, for the score and hints.
    label(style = {}) {
      const el = document.createElement('div');
      Object.assign(el.style, {
        position: 'fixed', left: '12px', top: '18px', right: '120px', color: 'rgba(205, 221, 238, 0.92)',
        font: '15px system-ui', textShadow: '0 1px 3px #000', pointerEvents: 'none', zIndex: '4',
      }, style);
      return kit.add(el);
    },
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
