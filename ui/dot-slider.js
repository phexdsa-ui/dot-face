// Dot count slider for the live test pages.
//
// The dot field allocates its buffers once, so a new count needs a fresh
// start: the slider writes ?dots=N into the address and reloads the page.
//
//   import { dotCount, addDotSlider } from './dot-slider.js';
//   const config = createConfig({ seed: 3, dots: dotOptions() });
//   addDotSlider();
//
// A menu with its own slider uses toSlider(count) (0 to 100), fromSlider(position)
// and label(count) for the log scale and the text.
//
// The range is 10k to 1M on a log scale. The default stays what config.js
// says (50k) when the address has no ?dots.

import { DEFAULTS } from '../src/config.js';

export const DOT_RANGE = { min: 10000, max: 1000000 };

const clamp = (n) => Math.min(DOT_RANGE.max, Math.max(DOT_RANGE.min, n));

// Two significant digits: 12000, 150000, 1000000.
export function roundCount(n) {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return clamp(Math.round(n / step) * step);
}

export function dotCount(search = globalThis.location?.search ?? '') {
  const n = Number(new URLSearchParams(search).get('dots'));
  return Number.isFinite(n) && n > 0 ? roundCount(n) : DEFAULTS.dots.count;
}

// Overrides for createConfig's dots block. New dots are bound to the face a
// few hundred per frame; that budget grows with the count, so a big field
// still keeps itself filled.
export function dotOptions(count = dotCount()) {
  const base = DEFAULTS.dots;
  const scale = count / base.count;
  return { count, maxSpawnsPerFrame: Math.round(base.maxSpawnsPerFrame * Math.max(1, scale)) };
}

export const toSlider = (n) => (Math.log(n / DOT_RANGE.min) / Math.log(DOT_RANGE.max / DOT_RANGE.min)) * 100;
export const fromSlider = (t) => roundCount(DOT_RANGE.min * (DOT_RANGE.max / DOT_RANGE.min) ** (t / 100));
export const label = (n) => (n >= 1e6 ? `${n / 1e6}M` : `${n / 1000}k`);

// Adds the slider to #bar when the page has one, else to the bottom left.
export function addDotSlider({ parent = document.getElementById('bar'), count = dotCount() } = {}) {
  const wrap = document.createElement('label');
  wrap.style.cssText = 'display:inline-flex; align-items:center; gap:4px; margin:0 6px; font:12px monospace; color:#cde;';
  if (!parent) {
    wrap.style.cssText += 'position:fixed; left:8px; bottom:8px; padding:4px; background:#000c; z-index:2;';
  }
  const input = document.createElement('input');
  input.type = 'range';
  input.min = '0';
  input.max = '100';
  input.step = '0.5';
  input.value = String(toSlider(count));
  input.style.width = '120px';
  const text = document.createElement('span');
  text.textContent = `dots ${label(count)}`;
  input.oninput = () => { text.textContent = `dots ${label(fromSlider(Number(input.value)))}`; };
  input.onchange = () => {
    const next = fromSlider(Number(input.value));
    if (next === count) return;
    const url = new URL(location.href);
    url.searchParams.set('dots', String(next));
    location.replace(url);
  };
  wrap.append(input, text);
  (parent ?? document.body).append(wrap);
  return input;
}
