// The Pointella brand in numbers, for code that can't read CSS (canvas,
// WebGL, the Android side, tests). ui/brand.css holds the same values as
// custom properties and the shared classes; docs/brand.md says how to use
// them. Change a value in both files: tests/test-brand.html checks they match.
//
//   import { BRAND, addBrandStyle } from '../ui/brand.js';
//   addBrandStyle();                  links ui/brand.css once (fonts, tokens, .pt-* classes)
//   ctx.fillStyle = BRAND.color.dot;  the face's blue

export const BRAND = Object.freeze({
  color: Object.freeze({
    'night-900': '#05070f', // deepest ground: full-screen pages
    'night-800': '#0a0e1f', // panels, dialogs, toasts, the Setup screen
    'night-700': '#121a33', // raised: rows, cards, inner ring
    'night-600': '#1b2647', // fill of discs and chips
    rim: '#2a3d6b',         // decorative hairlines only
    'rim-strong': '#5878b8', // rims of discs, pills, inputs
    ink: '#eaf0ff',
    'ink-muted': '#9fb0d4',
    dot: '#408cff',         // the face's blue: primary, on, focus
    'dot-soft': '#8fbaff',  // links on night
    'on-dot': '#04122b',    // text on dot
    paper: '#f4f8ff',       // the speech bubble, only when the face talks
    'paper-ink': '#0b1626',
    'mood-rose': '#ff4fa3',
    'mood-coral': '#ff7b54',
    'mood-amber': '#ffd166', // also warning
    'mood-mint': '#5ef0a0',  // also success
    'mood-sky': '#4fd1ff',
    'mood-peri': '#7b8cff',
    'mood-lilac': '#b388eb',
    bad: '#ff6b6b',
  }),
  // Games and celebrations only.
  gameGradient: 'linear-gradient(90deg, #ffd166, #ff7b54 35%, #ff4fa3 65%, #7b8cff)',
  font: Object.freeze({
    text: "'Fredoka', system-ui, sans-serif",
    display: "'Bungee', 'Fredoka', system-ui, sans-serif",
  }),
  space: Object.freeze([4, 8, 12, 16, 24, 32]),
  radius: Object.freeze({ sm: 10, md: 16, lg: 24, round: 999 }),
  // Sizes of things you tap, CSS px.
  size: Object.freeze({ disc: 56, discBig: 96, discSmall: 40, pill: 44, pillGame: 52 }),
});

export const MOODS = Object.freeze(['rose', 'coral', 'amber', 'mint', 'sky', 'peri', 'lilac']
  .map((m) => BRAND.color[`mood-${m}`]));

// Links ui/brand.css into doc once; resolves when it has loaded.
export function addBrandStyle(doc = document) {
  const href = new URL('./brand.css', import.meta.url).href;
  const have = [...doc.querySelectorAll('link[rel="stylesheet"]')].find((l) => l.href === href);
  if (have) return have.sheet ? Promise.resolve(have) : new Promise((ok) => have.addEventListener('load', () => ok(have), { once: true }));
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  const done = new Promise((ok, fail) => { link.onload = () => ok(link); link.onerror = fail; });
  doc.head.append(link);
  return done;
}

// WCAG contrast of two #rrggbb colours (1 to 21).
export function contrast(a, b) {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [lo, hi] = [lum(a), lum(b)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
}
