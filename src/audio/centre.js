// Live voice split: pulls the singing out of a stereo mix as it plays.
//
// Demucs (src/audio/split.js) splits far better, but it needs whole
// seconds of music at a time and runs much slower than real time on a
// phone, so it cannot follow live audio. This is the light, live kind:
// most songs mix the lead voice in the middle (the same in left and right),
// and most instruments, reverb and backing more to the sides. Per frequency
// and every ~20 ms it measures how alike left and right are, in loudness
// and in phase, and keeps the middle part (L + R) / 2 only where they match:
//
//   likeness = 2 Re(L conj R) / (|L|^2 + |R|^2)     1 = dead centre, 0 or less = wide
//   kept     = smoothstep(lo, hi, likeness)          a soft mask, eased over time
//   voice    = mask * mid, then only 120 to 8000 Hz (the voice's range)
//
// Bass and kick drums are usually centred too: the band limit drops most of
// them. Drums and other noisy sounds are dropped by a second, tonal mask:
// a sung vowel is a comb of sharp peaks (its harmonics), a drum hit is a
// flat smear. Per bin, below 4 kHz, the level is compared with the median of
// its neighbours (about +-190 Hz) in the same frame:
//
//   peak  = |mid| / median(|mid| of the 17 bins around it)
//   tonal = smoothstep(peakLo, peakHi, peak)
//
// which needs no look ahead, so no lag. Above 4 kHz noise is kept: that is
// where s and sh are. A mono song passes the centre mask whole, as there is
// nothing to tell apart; the tonal mask still drops its drums. Latency: one
// FFT frame (about 43 ms).
//
// new CentreSplit({ sampleRate, size, lo, hi, band, smooth })
//   .push(left, right) -> Float32Array of the voice, same length as the input
//     (delayed by size samples). Any block length works.
//   .likeness           Float32Array, the last frame's likeness per bin (for meters)

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// In-place radix-2 FFT on separate real and imaginary arrays.
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

export const CENTRE_DEFAULTS = {
  lo: 0.8,           // likeness at or below which a bin is dropped
  hi: 0.99,          // likeness at or above which it is kept whole
  band: [120, 8000], // Hz kept
  smooth: 0.7,       // 0..1: how much of the last frame's mask is kept (eases warble)
  tonal: 1,          // 0..1: how strongly flat, noisy sound (drums) is dropped
  peakLo: 1.6,       // peak ratio at or below which a bin counts as noise
  peakHi: 3.5,         // ... at or above which it counts as a clear tone
  tonalTop: 4000,    // Hz: above this noise is kept (s, sh)
  reach: 8,          // bins either side for the neighbours' median
};

export class CentreSplit {
  constructor({ sampleRate = 48000, size, ...options } = {}) {
    const o = { ...CENTRE_DEFAULTS, ...options };
    // About 43 ms frames: 1024 at 24 kHz, 2048 at 44.1 / 48 kHz.
    this.size = size ?? (sampleRate > 32000 ? 2048 : 1024);
    this.hop = this.size / 2;
    this.lo = o.lo; this.hi = o.hi; this.smooth = o.smooth;
    this.tonal = o.tonal; this.peakLo = o.peakLo; this.peakHi = o.peakHi; this.reach = o.reach;
    const n = this.size;
    // sqrt-Hann in and out, half overlap: the windows sum to exactly one.
    this.win = new Float32Array(n);
    for (let i = 0; i < n; i++) this.win[i] = Math.sin((Math.PI * (i + 0.5)) / n);
    const binHz = sampleRate / n;
    this.bandLo = Math.max(0, Math.floor(o.band[0] / binHz));
    this.bandHi = Math.min(n / 2, Math.ceil(o.band[1] / binHz));
    this.tonalHi = Math.min(n / 2, Math.round(o.tonalTop / binHz));
    this.mag = new Float32Array(n / 2 + 1);
    this.near = new Float32Array(2 * o.reach + 1); // scratch for the median
    this.inL = new Float32Array(n); this.inR = new Float32Array(n);
    this.fill = n - this.hop; // samples gathered toward the next frame
    this.outBuf = new Float32Array(n); // overlap-add
    this.ready = new Float32Array(0);  // finished samples not yet handed out
    this.mask = new Float32Array(n / 2 + 1);
    this.likeness = new Float32Array(n / 2 + 1);
    this.lr = new Float32Array(n); this.li = new Float32Array(n);
    this.rr = new Float32Array(n); this.ri = new Float32Array(n);
    this.pending = [];   // finished hops, oldest first
    this.pendingLen = 0;
    // Silence handed out first, so finished samples never run short at the
    // end of a block. With the frame's own lag the whole delay is size samples.
    this.delayed = this.hop;
  }

  frame() {
    const { size: n, win, lr, li, rr, ri } = this;
    for (let i = 0; i < n; i++) {
      lr[i] = this.inL[i] * win[i]; li[i] = 0;
      rr[i] = this.inR[i] * win[i]; ri[i] = 0;
    }
    fft(lr, li); fft(rr, ri);
    const half = n / 2;
    const keep = this.smooth;
    const mag = this.mag;
    for (let k = 0; k <= half; k++) mag[k] = Math.hypot(lr[k] + rr[k], li[k] + ri[k]);
    for (let k = 0; k <= half; k++) {
      const pl = lr[k] * lr[k] + li[k] * li[k];
      const pr = rr[k] * rr[k] + ri[k] * ri[k];
      const cross = lr[k] * rr[k] + li[k] * ri[k];
      const like = pl + pr > 1e-12 ? (2 * cross) / (pl + pr) : 0;
      this.likeness[k] = like;
      const inBand = k >= this.bandLo && k <= this.bandHi;
      let m = inBand ? smoothstep(this.lo, this.hi, like) : 0;
      if (m > 0 && this.tonal > 0 && k <= this.tonalHi) {
        const peak = mag[k] / (this.median(k) + 1e-9);
        m *= 1 - this.tonal * (1 - smoothstep(this.peakLo, this.peakHi, peak));
      }
      this.mask[k] = keep * this.mask[k] + (1 - keep) * m;
      const g = this.mask[k] * 0.5;
      // mid = (L + R) / 2, masked; the result goes into lr/li.
      lr[k] = (lr[k] + rr[k]) * g; li[k] = (li[k] + ri[k]) * g;
      if (k > 0 && k < half) { lr[n - k] = lr[k]; li[n - k] = -li[k]; }
    }
    li[0] = 0; li[half] = 0;
    fft(lr, li, true);
    const out = this.outBuf;
    for (let i = 0; i < n; i++) out[i] += lr[i] * win[i];
    // The first hop is done: hand it out, shift the rest down.
    this.pending.push(out.slice(0, this.hop));
    this.pendingLen += this.hop;
    out.copyWithin(0, this.hop);
    out.fill(0, n - this.hop);
    // The input moves on by one hop.
    this.inL.copyWithin(0, this.hop);
    this.inR.copyWithin(0, this.hop);
  }

  // Median level of the bins around k (k itself included), this frame.
  median(k) {
    const a = this.near, mag = this.mag, last = mag.length - 1;
    let c = 0;
    for (let j = k - this.reach; j <= k + this.reach; j++) {
      const v = mag[j < 0 ? -j : j > last ? 2 * last - j : j];
      let i = c++;
      while (i > 0 && a[i - 1] > v) { a[i] = a[i - 1]; i--; } // insertion sort
      a[i] = v;
    }
    return a[c >> 1];
  }

  push(left, right = left) {
    const len = left.length;
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      this.inL[this.fill] = left[i];
      this.inR[this.fill] = right[i];
      if (++this.fill === this.size) {
        this.frame();
        this.fill = this.size - this.hop;
      }
    }
    // Hand out what is finished, after the start-up delay.
    let w = 0;
    while (w < len && this.delayed > 0) { w++; this.delayed--; }
    while (w < len && this.pendingLen > 0) {
      const head = this.pending[0];
      const take = Math.min(head.length, len - w);
      out.set(head.subarray(0, take), w);
      w += take;
      this.pendingLen -= take;
      if (take === head.length) this.pending.shift();
      else this.pending[0] = head.subarray(take);
    }
    return out;
  }
}
