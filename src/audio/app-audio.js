// Listen along: the mouth follows what other apps play (Spotify, YouTube, a
// game...), live, with the voice split from the music as it plays
// (centre.js, in an AudioWorklet).
//
// Where the sound comes from:
//   In the Android app  the app captures other apps' sound itself (Android 10
//                       and up, AudioPlaybackCapture; Android asks each time,
//                       like for screen sharing; some apps opt out and then
//                       give silence). The page pulls it with
//                       Android.listenRead(): base64 of 16-bit stereo at
//                       Android.listenRate() Hz, and plays it into Web Audio
//                       (never to the speakers: the other app plays it
//                       already). With the app's AI filter on
//                       (Android.listenMode() 'ai', VoiceSplitter.java) that
//                       is the voice alone, about 0.25 s late; else the mix,
//                       split here.
//   In a desktop browser getDisplayMedia: share a tab (or the screen) with
//                       "Share audio" ticked.
//   Phone browsers      can't capture other apps.
//
// const listen = createAppAudio({ core, app: window.Android, split: true })
//   listen.start()    starts; resolves to 'asking' (Android shows its
//                     question), 'on', or throws
//   listen.stop()
//   listen.state      'off', 'asking', 'on'
// Announces appaudio:status { state, error } with state asking, on, silent
// (nothing heard for a while: maybe the app opts out of capture), off, error.
// While on, lipsync:status says source 'apps'.

import { CentreSplit } from './centre.js';

export const RATE = 24000; // what the app sends, if it doesn't say (Android.listenRate)
const POLL_MS = 25;
const LEAD = 0.08;         // seconds of buffer ahead of the clock
const SILENT_AFTER = 8;    // seconds with nothing heard before saying so
const ASK_FOR = 120;       // seconds to wait for Android's question to be answered
const RANGE = 16;          // dB below the running peak that counts as silence (split voice)

// base64 of little-endian 16-bit interleaved stereo -> [left, right] Float32.
export function decodePcm(b64) {
  const bin = atob(b64);
  const frames = bin.length >> 2;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0, p = 0; i < frames; i++, p += 4) {
    let l = bin.charCodeAt(p) | (bin.charCodeAt(p + 1) << 8);
    let r = bin.charCodeAt(p + 2) | (bin.charCodeAt(p + 3) << 8);
    if (l & 0x8000) l -= 0x10000;
    if (r & 0x8000) r -= 0x10000;
    left[i] = l / 32768;
    right[i] = r / 32768;
  }
  return [left, right];
}

// The reverse, for tests and fake bridges.
export function encodePcm(left, right = left) {
  let s = '';
  for (let i = 0; i < left.length; i++) {
    for (const x of [left[i], right[i]]) {
      const v = Math.max(-32768, Math.min(32767, Math.round(x * 32768))) & 0xffff;
      s += String.fromCharCode(v & 0xff, v >> 8);
    }
  }
  return btoa(s);
}

export function createAppAudio({ core, app = globalThis.Android, split = true, context = null } = {}) {
  let state = 'off';
  let ctx = context;
  let input = null, output = null, stream = null, timer = null;
  let nextTime = 0, heard = 0, quietFor = 0, saidSilent = false, askedAt = 0;
  let mode = 'plain', rate = RATE, gen = 0, sinceMode = 0, rebuilding = false, dirty = false;
  // AI + filter: the page's light filter also runs on what the AI filter sends.
  const BOTH_KEY = 'dotface:listenBoth';
  let both = (() => { try { return localStorage.getItem(BOTH_KEY) === '1'; } catch { return false; } })();
  const emit = (s, error) => {
    core.events.emit('appaudio:status', error ? { state: s, error } : { state: s });
  };

  async function graph() {
    ctx ??= new AudioContext();
    await ctx.resume?.().catch?.(() => {});
    const my = ++gen;
    try { input?.disconnect(); output?.disconnect(); } catch { /* closed */ }
    mode = String(app?.listenMode?.() ?? 'plain');
    rate = Number(app?.listenRate?.()) || RATE;
    input = ctx.createGain();
    input.channelCount = 2;
    input.channelCountMode = 'explicit';
    output = input;
    if (mode === 'ai' && !both) {
      // The app sends the voice alone already.
      core.events.emit('lipsync:attach', {
        node: input, clean: true, source: 'apps',
        release: () => { if (my === gen) stop(true); },
      });
      return;
    }
    if (split && ctx.audioWorklet) {
      try {
        await ctx.audioWorklet.addModule(new URL('./centre-worklet.js', import.meta.url));
        output = new AudioWorkletNode(ctx, 'centre-split', {
          numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
          channelCount: 2, channelCountMode: 'explicit',
          processorOptions: {},
        });
        input.connect(output);
      } catch (err) {
        console.warn('[dotface] live voice split unavailable, using the plain mix', err);
        output = input;
      }
    }
    core.events.emit('lipsync:attach', {
      node: output, clean: output !== input, source: 'apps',
      // What the live split leaves of the instruments sits about 15 dB under
      // the voice: a narrower range than lip sync's 30 dB keeps it shut.
      // After the AI filter there is little left: the usual range.
      range: output !== input && mode !== 'ai' ? RANGE : undefined,
      release: () => { if (my === gen) stop(true); }, // not when it is only rebuilt
    });
  }

  // Android: one chunk of captured sound into Web Audio, in time order.
  function feed(b64) {
    const [left, right] = decodePcm(b64);
    if (!left.length) return;
    let peak = 0;
    for (let i = 0; i < left.length; i += 8) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    if (peak > 1e-3) { heard = 1; quietFor = 0; }
    const buffer = ctx.createBuffer(2, left.length, rate);
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(input);
    const now = ctx.currentTime;
    // Fell behind (a pause, a hiccup) or drifted too far ahead: start again close to now.
    if (nextTime < now + 0.01 || nextTime > now + 0.4) nextTime = now + LEAD;
    node.start(nextTime);
    nextTime += buffer.duration;
  }

  function poll() {
    if (state === 'asking') {
      if (performance.now() - askedAt > ASK_FOR * 1000) { stop(false, 'off'); return; } // left unanswered
      const s = String(app.listenState?.() ?? 'off');
      if (s === 'on') { begin(); return; }
      if (s === 'asking') return;
      const no = s === 'denied' || s === 'off';
      stop(false, no ? 'off' : 'error', no ? null : new Error(s.replace(/^error:\s*/, '')));
      return;
    }
    if (state !== 'on') return;
    const s = app ? app.listenRead() : '';
    if (s) feed(s);
    else if (app && app.listenState?.() !== 'on') { stop(false, 'off'); return; }
    // The AI filter switched on or off, or finished loading: rebuild.
    sinceMode += POLL_MS;
    if (app?.listenMode && sinceMode > 1000) {
      sinceMode = 0;
      if ((dirty || String(app.listenMode()) !== mode) && !rebuilding) {
        rebuilding = true;
        dirty = false;
        graph().catch((err) => stop(false, 'error', err)).finally(() => { rebuilding = false; emit('on'); });
      }
    }
    quietFor += POLL_MS / 1000;
    // The voice alone is silent between verses: only the whole mix says the app is silent.
    if (quietFor > SILENT_AFTER && !saidSilent && mode !== 'ai') {
      saidSilent = true;
      emit('silent');
    }
  }

  async function begin() {
    clearInterval(timer);
    state = 'on';
    try {
      await graph();
      if (state !== 'on') return; // stopped meanwhile
      nextTime = 0; heard = 0; quietFor = 0; saidSilent = false;
      if (app) timer = setInterval(poll, POLL_MS);
      emit('on');
    } catch (err) {
      stop(false, 'error', err);
    }
  }

  async function start() {
    if (state === 'asking') stop(false, 'off'); // tapped again: ask again
    if (state !== 'off') return state;
    if (app?.listen) {
      const r = String(app.listen());
      if (r === 'on') { await begin(); return state; }
      if (r === 'asking') {
        state = 'asking';
        askedAt = performance.now();
        emit('asking');
        timer = setInterval(poll, 250);
        return 'asking';
      }
      throw new Error(r === 'old' ? 'Needs Android 10 or newer' : r);
    }
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('This browser can not capture other apps');
    stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
    for (const t of stream.getVideoTracks()) t.stop();
    const track = stream.getAudioTracks()[0];
    if (!track) { stream = null; throw new Error('No sound shared: tick "Share audio" when picking'); }
    track.addEventListener('ended', () => stop());
    state = 'on';
    ctx ??= new AudioContext();
    await graph();
    ctx.createMediaStreamSource(stream).connect(input);
    emit('on');
    return state;
  }

  // fromLipsync: lipsync let go of it (stopped, or follows something else now).
  function stop(fromLipsync = false, as = 'off', error = null) {
    if (state === 'off') return;
    state = 'off';
    clearInterval(timer);
    timer = null;
    app?.listenStop?.();
    for (const t of stream?.getTracks() ?? []) t.stop();
    stream = null;
    try { input?.disconnect(); output?.disconnect(); } catch { /* closed */ }
    const ours = input;
    input = output = null;
    if (!fromLipsync && ours) core.events.emit('lipsync:stop');
    emit(as, error);
  }

  return {
    start, stop: () => stop(),
    get state() { return state; },
    get mode() { return mode; }, // 'ai' while the app's AI filter sends the voice alone
    /** The app's AI voice filter on or off (Android only). */
    ai(on) { app?.listenAi?.(on); sinceMode = 1e9; },
    get aiOn() { return Boolean(app?.listenAiOn?.()); },
    get canAi() { return Boolean(app?.listenAi); },
    /**
     * Which filter takes the voice out of the song: 'light' (the page's own,
     * instant), 'ai' (the app's AI filter, about 0.25 s late) or 'both' (the
     * light filter on top of the AI one). Kept for next time. In a browser
     * only 'light'.
     */
    get filter() {
      if (!app?.listenAi) return 'light';
      return !app.listenAiOn?.() ? 'light' : both ? 'both' : 'ai';
    },
    set filter(name) {
      if (!app?.listenAi) return;
      both = name === 'both';
      try { localStorage.setItem(BOTH_KEY, both ? '1' : '0'); } catch { /* private mode */ }
      app.listenAi(name !== 'light');
      dirty = true;
      sinceMode = 1e9;
    },
    get heard() { return heard > 0; },
    feed: (b64) => feed(b64), // tests
  };
}

// The same split without Web Audio, for checks: stereo in, voice out.
export function splitVoice(left, right, sampleRate = RATE) {
  return new CentreSplit({ sampleRate }).push(left, right);
}
