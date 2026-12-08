// React plugin: the face answers throws with emotions, through the
// expression plugin, and goes back to what it showed before.
//
//   a light throw         surprise, a little
//   a medium throw        surprise, fully
//   a hard throw          pain (fear), then sadness while it settles
//   angerHits throws in angerWindow seconds: anger, until angerHold seconds pass without one
//   settled + hold        back to the expression from before the first throw
//
// Listens for: impact:hit, impact:settled, expression:change (to remember
// the face from before). Sends: expression:set, expression:mix.
// Announces: react:emotion { name, intensity }, react:done {}.
// Settings: config.impact.react.

const REACT = {
  light: 0.5, hard: 0.8, angerHits: 3, angerWindow: 2, angerHold: 2,
  hold: 0.8, sad: 1, snap: 0.08, back: 0.6,
};

export default {
  name: 'react',

  init(ctx) {
    this.ctx = ctx;
    this.cfg = { ...REACT, ...ctx.config.impact?.react };
    this.clock = 0;
    this.hits = [];       // times of recent throws
    this.mood = null;     // 'surprise' | 'pain' | 'anger' | 'sad' while reacting
    this.angerUntil = 0;
    this.settledAt = -1;  // when the head last came to rest, -1 while moving
    this.sadUntil = 0;
    this.before = { weights: { neutral: 1 }, intensity: 1 }; // the face to go back to
    this.mine = false;    // true while this plugin sends to the expression plugin

    ctx.events.on('expression:change', (e) => {
      if (this.mine || this.mood) return; // only remember faces set by others, before a reaction
      this.before = { weights: { ...e.weights }, intensity: e.intensity };
    });
    ctx.events.on('impact:hit', (e = {}) => this.hit(e.strength ?? 1));
    ctx.events.on('impact:settled', () => { this.settledAt = this.clock; });
  },

  show(name, intensity, duration) {
    this.mine = true;
    this.ctx.events.emit('expression:set', { name, intensity, duration });
    this.mine = false;
    this.ctx.events.emit('react:emotion', { name, intensity });
  },

  hit(strength) {
    const c = this.cfg;
    const t = this.clock;
    this.settledAt = -1;
    this.hits.push(t);
    while (this.hits.length && t - this.hits[0] > c.angerWindow) this.hits.shift();

    if (this.hits.length >= c.angerHits || this.mood === 'anger') {
      this.mood = 'anger';
      this.angerUntil = t + c.angerHold;
      this.show('anger', 0.6 + 0.4 * Math.min(1, strength), c.snap);
    } else if (strength >= c.hard) {
      this.mood = 'pain';
      this.show('fear', 1, c.snap);
    } else {
      this.mood = 'surprise';
      this.show('surprise', strength >= c.light ? 1 : 0.5, c.snap);
    }
  },

  update(dt) {
    this.clock += dt;
    if (!this.mood || this.settledAt < 0) return;
    const c = this.cfg;
    const t = this.clock;
    if (this.mood === 'anger' && t < this.angerUntil) return;
    if (t - this.settledAt < c.hold) return;

    if (this.mood === 'pain') {
      this.mood = 'sad';
      this.sadUntil = t + c.sad;
      this.show('sadness', 0.6, c.back);
      return;
    }
    if (this.mood === 'sad' && t < this.sadUntil) return;

    // Back to the face from before the first throw.
    this.mood = null;
    this.hits.length = 0;
    this.mine = true;
    this.ctx.events.emit('expression:mix', { weights: this.before.weights, intensity: this.before.intensity, duration: c.back });
    this.mine = false;
    this.ctx.events.emit('react:done', {});
  },

  get reacting() { return this.mood; },
};
