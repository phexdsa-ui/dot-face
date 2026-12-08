// Lip sync plugin: moves the mouth with the singing in playing music.
// Owns the "voice" layer, which adds on top of the expression and tracking
// layers, so the face keeps its expression while it sings.
//
// How it listens: the stereo signal is split into mid (L + R) and side
// (L - R). Lead vocals are usually mixed to the centre, so per frequency the
// side level is taken away from the mid level, which keeps much of the voice
// and drops much of the wide-panned band. From what is left:
//   loudness in the voice band (200 to 4000 Hz)        -> how far the mouth moves
//   first formant high or low (550-1000 vs 200-450 Hz) -> jaw wide open (ah) or less
//   strong upper formants (1800 to 3500 Hz)            -> mouthWide (ee, eh)
//   weak upper formants                                -> mouthRound (oo, oh)
//   hiss (4500 to 9000 Hz)                             -> jaw nearly shut, lips wide (s, sh)
// Loudness is measured against a running peak, so quiet and loud songs both
// use the whole range.
//
// Commands (events it listens for):
//   lipsync:play   { element }        follow an <audio> or <video> element;
//                                     its sound still plays through the speakers
//   lipsync:attach { node, clean, source, release, range }
//                                     follow any Web Audio node (not routed to
//                                     the speakers; the caller does that).
//                                     clean: the node is the voice alone (no
//                                     centre trick); source: a name for
//                                     lipsync:status; release(): called once
//                                     when it is no longer followed; range: dB,
//                                     instead of the range option, for this node
//   lipsync:mic    { on }             follow the microphone: the mouth moves with
//                                     your own voice (sing or talk along). Never
//                                     sent to the speakers. The microphone is
//                                     let go on lipsync:mic { on: false }, on
//                                     lipsync:stop and when something else is
//                                     followed.
//   lipsync:stop                      stop following; the mouth closes
//   lipsync:volume { value }          0 to 1: the volume of what lipsync:play
//                                     sends to the speakers (a gain node, as
//                                     iOS ignores audio.volume). What is analysed
//                                     is not changed, so the mouth does not get
//                                     smaller when the volume goes down. Kept
//                                     when sent before any play. Not applied to
//                                     lipsync:attach nodes (the caller routes them).
// Announcements (events it emits):
//   lipsync:status { state, error, source }   state: listening, stopped, error;
//                                     source 'mic' while the microphone is followed,
//                                     or the source given to lipsync:attach
//
// Options (defaults from config.voice): attack, release, gain, focus, range,
// fall, floor, adapt, fftSize, and for tests readSpectra(): () => { mid, side, binHz } in dB,
// or null, audioContext: the context to use instead of a new AudioContext, and
// openMic(): a promise of a MediaStream (default: getUserMedia, audio only, with
// echo cancellation so a song from the speakers counts less).

// ---------- spectrum -> features ----------

export const BANDS = {
  voice: [200, 4000],
  close: [200, 450],    // first formant of closed vowels (ee, oo)
  open: [550, 1000],    // first formant of open vowels (ah, aa)
  bright: [1800, 3500], // second and third formants of front vowels (ee, eh)
  hiss: [4500, 9000],   // s, sh, t
};

const amp = (db) => (Number.isFinite(db) ? 10 ** (db / 20) : 0);

// mid, side: Float32Array of levels in dB, one per bin (as AnalyserNode gives).
// focus: how much of the side level to take away from the mid (0 = none).
// Returns the energy (linear amplitude) in each band, voice-focused.
export function features(mid, side, binHz, focus = 1) {
  const out = { voice: 0, close: 0, open: 0, bright: 0, hiss: 0 };
  for (let i = 1; i < mid.length; i++) {
    const hz = i * binHz;
    if (hz > BANDS.hiss[1]) break;
    const m = amp(mid[i]);
    const v = side ? Math.max(0, m - focus * amp(side[i])) : m;
    const e = v * v;
    for (const band in BANDS) {
      const [lo, hi] = BANDS[band];
      if (hz >= lo && hz < hi) out[band] += e;
    }
  }
  for (const band in out) out[band] = Math.sqrt(out[band]);
  return out;
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Band energies + loudness (0..1) -> mouth parameters. The thresholds come
// from source-filter vowel spectra with textbook formants (Peterson and
// Barney), at pitches from 110 to 330 Hz:
//   open - close (dB):   ah +7..+13, oh +4..+11, eh -9..+1, ee and oo -7..-33
//   bright - F1 (dB):    ee, eh -13..-33, ah -34..-42, oh -46..-49, oo -43..-56
const db = (x) => (x > 0 ? 20 * Math.log10(x) : -200);

// Brightness (bright - F1, dB) of a typical sung vowel. Recordings differ a
// lot in tonal balance (an old 78 measures about 25 dB brighter than a clean
// voice), so the plugin measures each song's own average while it sings and
// passes the difference from this as tilt.
export const BRIGHT_REF = -33;

export const brightness = (f) => db(f.bright) - db(Math.hypot(f.open, f.close));

export function shape(f, level, tilt = 0) {
  const openness = smoothstep(-12, 6, db(f.open) - db(f.close));
  const bright = brightness(f) - tilt;
  const hiss = f.voice > 0 ? f.hiss / (f.voice + f.hiss) : 0;
  const sibilant = smoothstep(0.35, 0.6, hiss);      // s, sh, t
  // The lip shape shows fully on any clear note, even a quieter one;
  // only the jaw follows the loudness all the way.
  const lips = smoothstep(0.05, 0.3, level) * (0.6 + 0.4 * level);
  return {
    jawOpen: level * (0.45 + 0.55 * openness) * (1 - 0.8 * sibilant),
    mouthWide: lips * Math.max(smoothstep(-40, -30, bright), 0.6 * sibilant),
    // Open vowels (ah) can be nearly as dull as oh, so they must be duller still to count as round.
    mouthRound: lips * smoothstep(-36 - 6 * openness, -42 - 4 * openness, bright) * (1 - sibilant),
  };
}

export const LIPSYNC_DEFAULTS = {
  attack: 0.02,   // seconds for the mouth to open
  release: 0.12,  // seconds for it to close
  gain: 1,        // scales every mouth movement
  focus: 1,       // how strongly to favour the centre of the mix (0 = off)
  range: 30,      // dB below the running peak that counts as silence
  fall: 4,        // dB per second the running peak sinks in quiet parts
  floor: -75,     // dB of the voice band below which it is silence, however quiet the song
  fftSize: 2048,
  adapt: 3,       // seconds over which the song's own tonal balance is learned (0 = off)
};

const KEYS = ['jawOpen', 'mouthWide', 'mouthRound'];

// Keeps a silent copy (the separated voice) in step with the playing song.
// Returns a function that stops following.
export function follow(main, copy, { tolerance = 0.08 } = {}) {
  const sync = () => {
    if (Math.abs(copy.currentTime - main.currentTime) > tolerance) copy.currentTime = main.currentTime;
    copy.playbackRate = main.playbackRate;
    if (main.paused && !copy.paused) copy.pause();
    if (!main.paused && copy.paused) copy.play?.().catch?.(() => {});
  };
  const events = ['play', 'pause', 'seeked', 'ratechange', 'timeupdate', 'ended'];
  for (const e of events) main.addEventListener(e, sync);
  sync();
  return () => {
    for (const e of events) main.removeEventListener(e, sync);
    copy.pause?.();
  };
}

// ---------- plugin ----------

export default {
  name: 'lipsync',
  layer: { priority: 20, mode: 'add' },

  init(ctx) {
    this.ctx = ctx;
    const o = ctx.options;
    const c = ctx.config.voice ?? {};
    const pick = (key) => o[key] ?? c[key] ?? LIPSYNC_DEFAULTS[key];
    for (const key of Object.keys(LIPSYNC_DEFAULTS)) this[key] = pick(key);
    this.readSpectra = o.readSpectra ?? null; // tests replace the audio graph

    this.now = {};
    this.target = {};
    for (const key of KEYS) this.now[key] = this.target[key] = 0;
    this.peak = -Infinity;  // running peak of the voice band, dB
    this.level = 0;         // 0..1, last loudness
    this.tone = BRIGHT_REF; // the song's average brightness while singing, dB
    this.graph = null;      // audio nodes while listening
    this.sources = new WeakMap(); // element -> MediaElementSource (one per element, ever)
    this.volume = 1;        // 0..1, for the speakers
    this.speakers = null;   // the gain node on the way to them, made with the first play
    this.state = this.readSpectra ? 'listening' : 'stopped';

    ctx.events.on('lipsync:play', (e = {}) => this.play(e.element, e.vocals));
    ctx.events.on('lipsync:attach', (e = {}) => this.attach(e.node, e));
    ctx.events.on('lipsync:mic', (e = {}) => (e.on === false ? this.micOff() : this.mic()));
    ctx.events.on('lipsync:stop', () => this.stop());
    ctx.events.on('lipsync:volume', (e = {}) => this.setVolume(e.value));
  },

  setVolume(value) {
    if (!Number.isFinite(value)) return;
    this.volume = Math.min(1, Math.max(0, value));
    if (this.speakers) this.speakers.gain.value = this.volume;
  },

  status(state, error) {
    this.state = state;
    const source = state !== 'listening' ? undefined : this.micStream ? 'mic' : this.graph?.source;
    this.ctx.events.emit('lipsync:status', source ? { state, error, source } : { state, error });
  },

  // Follows the microphone (your own voice). The voice alone: no centre trick.
  async mic() {
    if (this.micStream || this.micOpening) return;
    this.micOpening = true;
    try {
      const open = this.ctx.options.openMic ?? (() => navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      }));
      const stream = await open();
      const context = this.audioContext ??= this.ctx.options.audioContext ?? new AudioContext();
      context.resume?.()?.catch?.(() => {});
      const source = context.createMediaStreamSource(stream);
      this.detach(); // whatever was followed before
      this.micStream = stream;
      this.attach(source, { clean: true });
    } catch (err) {
      console.error('[dotface] lipsync could not open the microphone', err);
      this.status('error', err);
    } finally {
      this.micOpening = false;
    }
  },

  micOff() {
    if (!this.micStream) return;
    this.stop();
  },

  // Lets go of the microphone, if it is open.
  closeMic() {
    const stream = this.micStream;
    if (!stream) return;
    this.micStream = null;
    for (const track of stream.getTracks?.() ?? []) track.stop();
  },

  // Follows a media element. Its sound is routed through Web Audio to the
  // speakers, so it keeps playing as before.
  //
  // With vocals (a second media element holding only the singing voice, for
  // example from src/audio/split.js), the mouth follows that instead: it is
  // kept in step with the element and analysed, but never heard.
  play(element, vocals = null) {
    this.closeMic();
    try {
      if (!element) throw new Error('lipsync:play needs { element }');
      const context = this.audioContext ??= this.ctx.options.audioContext ?? new AudioContext();
      // Without a tap the browser keeps resume() waiting; closing the context
      // then rejects it. That is no error: there was nothing to hear yet.
      context.resume?.()?.catch?.(() => {});
      const source = this.sourceFor(element, context);
      if (!this.speakers) {
        this.speakers = context.createGain();
        this.speakers.gain.value = this.volume;
        this.speakers.connect(context.destination);
      }
      source.connect(this.speakers); // connecting twice is harmless; analysed below, before the volume
      if (!vocals) {
        this.attach(source);
        return;
      }
      const voice = this.sourceFor(vocals, context); // not connected to the speakers
      this.attach(voice, { clean: true });
      this.graph.unfollow = follow(element, vocals);
    } catch (err) {
      console.error('[dotface] lipsync could not follow the element', err);
      this.status('error', err);
    }
  },

  // An element can only ever have one source node, so they are kept.
  sourceFor(element, context) {
    let source = this.sources.get(element);
    if (!source) {
      source = context.createMediaElementSource(element);
      this.sources.set(element, source);
    }
    return source;
  },

  // Follows any audio node: splits it into mid and side and analyses both.
  // clean: the node is the voice alone, so the centre-of-mix trick is off.
  attach(node, { clean = false, source, release, range } = {}) {
    this.detach();
    if (!node) {
      release?.();
      this.status('error', new Error('lipsync:attach needs { node }'));
      return;
    }
    const context = node.context;
    // Always two channels: a mono source is spread to both, so its side is silent.
    const input = context.createGain();
    input.channelCount = 2;
    input.channelCountMode = 'explicit';
    input.channelInterpretation = 'speakers';
    const split = context.createChannelSplitter(2);
    node.connect(input);
    input.connect(split);

    const analyser = () => {
      const a = context.createAnalyser();
      a.fftSize = this.fftSize;
      a.smoothingTimeConstant = 0.2;
      return a;
    };
    const mid = analyser();
    const side = analyser();
    const gains = [[0, mid, 0.5], [1, mid, 0.5], [0, side, 0.5], [1, side, -0.5]].map(([channel, target, value]) => {
      const g = context.createGain();
      g.gain.value = value;
      split.connect(g, channel);
      g.connect(target);
      return g;
    });

    this.graph = {
      node, input, split, gains, mid, side, clean, unfollow: null, source, release, range,
      midData: new Float32Array(mid.frequencyBinCount),
      sideData: new Float32Array(side.frequencyBinCount),
      binHz: context.sampleRate / this.fftSize,
    };
    this.peak = -Infinity;
    this.tone = BRIGHT_REF;
    this.status('listening');
  },

  detach() {
    const g = this.graph;
    if (!g) return;
    if (this.micStream && g.node.mediaStream !== this.micStream) this.closeMic(); // something else replaces the mic
    this.graph = null;
    g.unfollow?.();
    g.release?.();
    try {
      g.node.disconnect(g.input);
      g.input.disconnect();
      g.split.disconnect();
      for (const gain of g.gains) gain.disconnect();
    } catch { /* its audio context is already closed */ }
  },

  stop() {
    this.detach();
    this.closeMic();
    this.readSpectra = null;
    for (const key of KEYS) this.target[key] = 0;
    if (this.state !== 'stopped') this.status('stopped');
  },

  read() {
    if (this.readSpectra) return this.readSpectra();
    const g = this.graph;
    if (!g) return null;
    g.mid.getFloatFrequencyData(g.midData);
    g.side.getFloatFrequencyData(g.sideData);
    return { mid: g.midData, side: g.sideData, binHz: g.binHz };
  },

  update(dt) {
    const spectra = this.read();
    if (spectra) {
      const focus = this.graph?.clean ? 0 : this.focus;
      const f = features(spectra.mid, spectra.side, spectra.binHz, focus);
      const db = f.voice > 0 ? 20 * Math.log10(f.voice) : -Infinity;
      // Running peak: jumps up at once, sinks slowly in quiet parts.
      this.peak = Math.max(db, this.peak - this.fall * dt);
      const lower = Math.max(this.peak - (this.graph?.range ?? this.range), this.floor);
      this.level = this.peak > lower ? clamp01((db - lower) / (this.peak - lower)) : 0;
      // Soft knee: the bottom of the range (backing, hum) stays shut, and
      // quieter vowels still open the mouth well.
      // Learn the song's tonal balance from its louder, sung parts.
      if (this.adapt > 0 && this.level > 0.4) {
        const b = brightness(f);
        if (Number.isFinite(b)) this.tone += (b - this.tone) * (1 - Math.exp(-dt / this.adapt));
      }
      const target = shape(f, smoothstep(0.15, 0.75, this.level), this.tone - BRIGHT_REF);
      for (const key of KEYS) this.target[key] = target[key] * this.gain;
    }

    for (const key of KEYS) {
      const tau = this.target[key] > this.now[key] ? this.attack : this.release;
      const k = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
      this.now[key] += (this.target[key] - this.now[key]) * k;
    }
  },

  params(out) {
    for (const key of KEYS) out[key] = this.now[key];
  },

  dispose() {
    this.stop();
    if (this.audioContext !== this.ctx.options.audioContext) this.audioContext?.close?.(); // a context passed in is not ours
  },
};
