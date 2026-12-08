// A made-up singer for the lip sync pages: a voice in the centre singing
// "la lee loo sss" over and over, with a synth chord panned hard left and
// right (which the lip sync's focus on the centre should ignore).
//
//   const singer = await startSinger();   // needs a tap or click first (autoplay rules)
//   core.events.emit('lipsync:attach', { node: singer.out });
//   singer.stop();
// window.__demoSyllable names the syllable being sung, for tests.

export async function startSinger() {
  const context = new AudioContext();
  await context.resume();
  const out = context.createGain();
  out.gain.value = 0.5;
  out.connect(context.destination);

  const voice = context.createOscillator();
  voice.type = 'sawtooth';
  voice.frequency.value = 196;
  const vibrato = context.createOscillator();
  vibrato.frequency.value = 5.5;
  const depth = context.createGain();
  depth.gain.value = 3;
  vibrato.connect(depth).connect(voice.frequency);
  const noise = context.createBufferSource();
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  buffer.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });
  noise.buffer = buffer;
  noise.loop = true;
  const hissFilter = context.createBiquadFilter();
  hissFilter.type = 'highpass';
  hissFilter.frequency.value = 5000;
  const hissGain = context.createGain();
  hissGain.gain.value = 0;
  noise.connect(hissFilter).connect(hissGain).connect(out);

  // One vocal tract per vowel: three formant resonators in series (as in a
  // Klatt synthesiser), each with its own gate.
  const resonator = (F, B) => {
    const T = 1 / context.sampleRate;
    const C = -Math.exp(-2 * Math.PI * B * T);
    const Bc = 2 * Math.exp(-Math.PI * B * T) * Math.cos(2 * Math.PI * F * T);
    return context.createIIRFilter([1 - Bc - C], [1, -Bc, -C]);
  };
  const VOWELS = { la: [730, 1090, 2440], lee: [270, 2290, 3010], loo: [300, 870, 2240] };
  const gates = {};
  for (const [name, [F1, F2, F3]] of Object.entries(VOWELS)) {
    const gate = context.createGain();
    gate.gain.value = 0;
    voice.connect(resonator(F1, 90)).connect(resonator(F2, 110)).connect(resonator(F3, 170)).connect(gate).connect(out);
    gates[name] = gate;
  }

  const chord = [130.8, 164.8, 196].map((hz, i) => {
    const o = context.createOscillator();
    o.type = 'square';
    o.frequency.value = hz;
    const pan = context.createStereoPanner();
    pan.pan.value = i % 2 ? 1 : -1;
    const g = context.createGain();
    g.gain.value = 0.04;
    o.connect(g).connect(pan).connect(out);
    return o;
  });

  const syllables = ['la', 'lee', 'loo', 'sss'];
  let k = 0;
  const next = () => {
    const name = syllables[k++ % syllables.length];
    const t = context.currentTime;
    window.__demoSyllable = name;
    if (name === 'sss') {
      hissGain.gain.setTargetAtTime(0.6, t, 0.02);
      hissGain.gain.setTargetAtTime(0, t + 0.35, 0.03);
    } else {
      gates[name].gain.setTargetAtTime(0.6, t, 0.02);
      gates[name].gain.setTargetAtTime(0, t + 0.45, 0.04);
    }
  };
  [voice, vibrato, noise, ...chord].forEach((n) => n.start());
  next();
  const timer = setInterval(next, 650);
  return {
    context, out,
    stop() { clearInterval(timer); context.close(); },
  };
}
