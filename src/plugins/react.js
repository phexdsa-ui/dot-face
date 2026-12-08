// React plugin: the face answers throws with emotions, through the
// expression plugin, and goes back to what it showed before.
//
// Hits escalate within angerWindow seconds:
//   first hit             surprise (a light one: half as strong)
//   second hit, or a hard one   pain (fear), then sadness while it settles
//   angerHits hits        anger, until angerHold seconds pass without one
// Every emotion shows for at least minShow seconds, at `boost` times the
// preset's strength. Settled + hold: back to the face from before.
//
// Shown over face tracking: this plugin's own layer (priority 17, above
// facetrack's 15, below lipsync's 20) copies the expression layer's face
// parameters (not the head pose) while it reacts and fades out after, so
// a tracked face still shows its emotions and then mirrors again.
//
// Listens for: impact:hit, impact:settled, expression:change (to remember
// the face from before). Sends: expression:set, expression:mix.
// Announces: react:emotion { name, intensity }, react:done {}.
// Settings: config.impact.react.

const REACT = {
  light: 0.3, hard: 0.8, angerHits: 3, angerWindow: 2, angerHold: 2,
  hold: 0.8, sad: 1.2, snap: 0.08, back: 0.6, minShow: 2, boost: 1.25,
};

const HEAD = /^head/;

export default {
  name: 'react',
  layer: { priority: 17, mode: 'override', weight: 0 },

  init(ctx) {
    this.ctx = ctx;
    this.cfg = { ...REACT, ...ctx.config.impact?.react };
    this.clock = 0;
    this.hits = [];       // times of recent throws
    this.mood = null;     // 'surprise' | 'pain' | 'anger' | 'sad' while reacting
    this.angerUntil = 0;
    this.settledAt = -1;  // when the head last came to rest, -1 while moving
    this.sadUntil = 0;
    this.lastHit = -Infinity;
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
    this.lastHit = t;
    this.hits.push(t);
    while (this.hits.length && t - this.hits[0] > c.angerWindow) this.hits.shift();
    const k = c.boost;

    if (this.hits.length >= c.angerHits || this.mood === 'anger') {
      this.mood = 'anger';
      this.angerUntil = t + c.angerHold;
      this.show('anger', k * (0.7 + 0.3 * Math.min(1, strength)), c.snap);
    } else if (this.hits.length >= 2 || strength >= c.hard) {
      this.mood = 'pain';
      this.show('fear', k, c.snap);
    } else {
      this.mood = 'surprise';
      this.show('surprise', k * (strength >= c.light ? 1 : 0.5), c.snap);
    }
  },

  // Over a tracked face: copy the emotion (the expression layer) while reacting.
  params(out) {
    const expr = this.ctx.layers.get('expression');
    for (const key in out) delete out[key];
    if (!expr || !(this.ctx.layer.weight > 0)) return;
    for (const key in expr.values) if (!HEAD.test(key)) out[key] = expr.values[key];
  },

  update(dt) {
    this.clock += dt;
    // The layer fades in at once with a reaction, and out as the face goes back.
    const goal = this.mood ? 1 : 0;
    const w = this.ctx.layer.weight;
    const rate = dt / Math.max(1e-3, goal > w ? this.cfg.snap : this.cfg.back);
    this.ctx.layer.weight = goal > w ? Math.min(goal, w + rate) : Math.max(goal, w - rate);
    if (!this.mood || this.settledAt < 0) return;
    const c = this.cfg;
    const t = this.clock;
    if (this.mood === 'anger' && t < this.angerUntil) return;
    if (t - this.settledAt < c.hold || t - this.lastHit < c.minShow) return;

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
