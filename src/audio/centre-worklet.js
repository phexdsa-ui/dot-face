// The live voice split (centre.js) as an AudioWorklet: stereo in, the voice
// out (mono), off the main thread. Loaded by src/audio/app-audio.js with
// context.audioWorklet.addModule(); options: processorOptions = CentreSplit options.
import { CentreSplit } from './centre.js';

registerProcessor('centre-split', class extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.split = new CentreSplit({ sampleRate, ...(options?.processorOptions ?? {}) });
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const out = outputs[0][0];
    if (!input || input.length === 0) {
      // Nothing connected right now: keep the timing, feed silence.
      const zero = new Float32Array(out.length);
      out.set(this.split.push(zero, zero));
      return true;
    }
    const left = input[0];
    const right = input[1] ?? left;
    out.set(this.split.push(left, right));
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
});
