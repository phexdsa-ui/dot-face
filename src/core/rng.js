// Seeded random generator (mulberry32). Same seed, same sequence.

function hashString(str) {
  let h = 2166136261; // FNV-1a
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function toSeed(seed) {
  if (seed == null) return (Math.random() * 4294967296) >>> 0;
  if (typeof seed === 'number') return seed >>> 0;
  return hashString(String(seed));
}

export function createRng(seed) {
  const origin = toSeed(seed);
  let state = origin;
  let spare = null; // cached second value from gauss()

  // Float in [0, 1)
  function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Float in [a, b). Also accepts a pair: range([a, b])
  function range(a, b) {
    if (Array.isArray(a)) [a, b] = a;
    return a + (b - a) * next();
  }

  // Integer in [a, b], both inclusive
  function int(a, b) {
    return a + Math.floor(next() * (b - a + 1));
  }

  function chance(p) {
    return next() < p;
  }

  function sign() {
    return next() < 0.5 ? -1 : 1;
  }

  function pick(arr) {
    return arr[Math.floor(next() * arr.length)];
  }

  // Normal distribution (Box-Muller)
  function gauss(mean = 0, sd = 1) {
    if (spare !== null) {
      const z = spare;
      spare = null;
      return mean + sd * z;
    }
    const r = Math.sqrt(-2 * Math.log(1 - next())); // 1 - next() avoids log(0)
    const a = 2 * Math.PI * next();
    spare = r * Math.sin(a);
    return mean + sd * r * Math.cos(a);
  }

  // Writes a random unit vector into out[offset .. offset + 2]
  function unitVec(out, offset = 0) {
    const z = 2 * next() - 1;
    const a = 2 * Math.PI * next();
    const r = Math.sqrt(1 - z * z);
    out[offset] = r * Math.cos(a);
    out[offset + 1] = r * Math.sin(a);
    out[offset + 2] = z;
    return out;
  }

  // Independent stream derived from the original seed and a label.
  // The result does not depend on how many numbers were drawn before.
  function fork(label) {
    return createRng((origin ^ hashString(String(label))) >>> 0);
  }

  function reset() {
    state = origin;
    spare = null;
  }

  return {
    next, range, int, chance, sign, pick, gauss, unitVec, fork, reset,
    get seed() { return origin; },
  };
}