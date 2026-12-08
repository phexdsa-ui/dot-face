// Line icons for the live menu: data only.
//
// Each entry is SVG path data in a 24 x 24 view box, drawn as a stroke in the
// current text colour (round caps and joins, one stroke width for all).
// Names in MENU_SOLID are filled as well, for shapes that read best solid.
//
//   import { MENU_ICONS, MENU_SOLID } from './live-icons.js';
//   path.setAttribute('d', MENU_ICONS.camera);
//
// live-menu.js draws them; a page names an icon by its key.

// A circle as path data: two arcs.
const circle = (x, y, r) => `M${x + r} ${y}a${r} ${r} 0 1 1 ${-2 * r} 0a${r} ${r} 0 1 1 ${2 * r} 0Z`;

// The phone screen the six view icons share.
const MENU_SCREEN = 'M5 4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5Z';

export const MENU_ICONS = {
  // You
  camera: 'M3 8.5A1.5 1.5 0 0 1 4.5 7h3L9 5h6l1.5 2h3A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5Z'
    + circle(12, 13, 3.5),
  // a person being added: make me the singer
  me: circle(10, 8.5, 3.5) + 'M3.5 20c.9-3.6 3.3-5.5 6.5-5.5s5.6 1.9 6.5 5.5M19 4v6M16 7h6',
  face: circle(12, 12, 9) + 'M9 9.5v1.5M15 9.5v1.5M8.5 14.5c1 1.3 2.1 2 3.5 2s2.5-.7 3.5-2',
  calibrate: circle(12, 12, 6.5) + 'M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4' + circle(12, 12, 1),
  // two halves mirrored on a dashed line
  mirror: 'M12 3v2.5M12 9.5v5M12 18.5V21M9 6.5 3.5 17.5H9ZM15 6.5l5.5 11H15Z',

  // Music
  play: 'M8 5.5v13l10.5-6.5Z',
  pause: 'M7 5.5h3v13H7ZM14 5.5h3v13h-3Z',
  stop: 'M6.5 6.5h11v11h-11Z',
  // a ready-made track: lines of a list and a note
  song: 'M3.5 6h10M3.5 10.5h10M3.5 15h5.5M18.5 16.5V4.5l3 1.5' + circle(16, 16.5, 2.5),
  // a folder to pick a file from
  file: 'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z',
  // the demo singer: a microphone
  demo: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  // one track forking into two
  split: 'M3 12h5c3.5 0 4.5-5 8-5h5M8 12c3.5 0 4.5 5 8 5h5M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5',
  save: 'M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4 15.5v3A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-3',
  mouth: 'M2.5 12c2.6-3.2 5.2-4.8 7-4.8 1 0 1.8.5 2.5 1.2.7-.7 1.5-1.2 2.5-1.2 1.8 0 4.4 1.6 7 4.8-2.6 3.3-5.8 5-9.5 5s-6.9-1.7-9.5-5ZM2.5 12h19',
  // the library: books on a shelf
  library: 'M4 4.5v15M8 4.5v15M12 6l3.5-1 3.5 14.5-3.5 1ZM3 19.5h18',
  // the Music tab: two beamed notes
  mic: 'M9 6.5a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
  music: 'M9 17.5V6l11-2v11.5M9 9.5l11-2' + circle(6.5, 17.5, 2.5) + circle(17.5, 15.5, 2.5),

  // Look
  palette: 'M12 3a9 9 0 1 0 0 18c1 0 1.7-.7 1.7-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7h2.1a4.5 4.5 0 0 0 4.5-4.5C21 6.7 17 3 12 3Z'
    + circle(7.5, 12, 1.2) + circle(9.5, 7.5, 1.2) + circle(14.5, 7.5, 1.2),
  // views: the screen, and what is on it
  viewMask: MENU_SCREEN + circle(12, 10, 3) + 'M6.5 20.5c.9-3.4 3-5.5 5.5-5.5s4.6 2.1 5.5 5.5', // the whole picture
  viewFace: MENU_SCREEN + 'M12 6.5c2.4 0 4 2 4 4.8S14.4 17 12 17s-4-2.9-4-5.7 1.6-4.8 4-4.8Z', // the face cut out
  viewFollow: MENU_SCREEN + 'M14 6c1.5 0 2.5 1.3 2.5 3s-1 3.5-2.5 3.5-2.5-1.8-2.5-3.5S12.5 6 14 6ZM8 18l3.5-3.5M8.5 14.5H11.5V17.5', // moves to the face
  viewDark: MENU_SCREEN + 'M5 15.5l3.5-3.5 2.5 2.5M12 6.5c2.4 0 4 2 4 4.8S14.4 17 12 17s-4-2.9-4-5.7 1.6-4.8 4-4.8Z'
    + circle(10.6, 10.5, 0.6) + circle(13.4, 10.5, 0.6) + circle(12, 14, 0.6), // a dotted face on a dark patch over a picture
  viewSmall: MENU_SCREEN + 'M12 13.5h4v4.5h-4Z', // a small picture in the corner
  viewOff: MENU_SCREEN + 'M3 3l18 18', // no picture
  backdrop: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5ZM3 16l5-5 4 4 2.5-2.5L21 19'
    + circle(16, 9.5, 1.5),
  // the Look tab: an eye
  look: 'M2.5 12C5 7.5 8.3 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.8 6.5-9.5 6.5S5 16.5 2.5 12Z' + circle(12, 12, 3),

  // Screen
  fullscreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  checks: 'M3.5 6l1.5 1.5L8 4.5M3.5 12l1.5 1.5 3-3M3.5 18l1.5 1.5 3-3M11 6h9.5M11 12h9.5M11 18h9.5',
  screen: 'M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15.5ZM8.5 20.5h7M12 17v3.5',

  // Bars and tabs
  dots: [6, 12, 18].flatMap((y) => [6, 12, 18].map((x) => circle(x, y, 1.6))).join(''),
  volume: 'M3.5 9.5H7l4.5-4v13L7 14.5H3.5ZM15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11',
  you: circle(12, 8, 3.5) + 'M5 20c1-3.8 3.8-6 7-6s6 2.2 7 6',
};

export const MENU_SOLID = new Set(['play', 'pause', 'stop', 'dots']);
