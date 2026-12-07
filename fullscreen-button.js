// Fullscreen button for the live test pages: goes fullscreen and hides every
// button bar and text output, leaving only the face (and the backdrop and
// camera picture, if any). Press the button again, or leave fullscreen with
// the back gesture or Esc, to bring everything back.
//
//   addFullscreenButton();
//
// A page with its own button (the live menu) uses the logic alone:
//
//   const fs = createFullscreen({ root });  // { on, toggle(), enter(), leave(), onChange(fn) }
//   fs.onChange((on) => ...);
//
// Elements with the class dotface-keep stay visible while the interface is
// hidden.
//
// Where the browser has no fullscreen (iPhone Safari), the interface still
// collapses.

const STYLE = `
html.dotface-clean body > *:not(canvas):not(video):not([data-dotface-layer]):not(.dotface-keep) { display: none !important; }
.dotface-full { position: fixed; left: 50%; top: 8px; transform: translateX(-50%); z-index: 20; width: 40px; height: 40px;
  border: 1px solid #6af8; border-radius: 6px; background: #000a; color: #cde; font: 20px/1 sans-serif;
  padding: 0; cursor: pointer; }
html.dotface-clean .dotface-full { opacity: 0.25; }
html.dotface-clean .dotface-full:hover, html.dotface-clean .dotface-full:active { opacity: 1; }
`;

export function createFullscreen({ root = document.documentElement } = {}) {
  if (!document.getElementById('dotface-fullscreen-style')) { // once, however often this is called
    const style = document.createElement('style');
    style.id = 'dotface-fullscreen-style';
    style.textContent = STYLE;
    document.head.append(style);
  }
  const listeners = [];
  const clean = () => root.classList.contains('dotface-clean');
  const tell = () => listeners.forEach((fn) => fn(clean()));

  function enter() {
    if (clean()) return;
    root.classList.add('dotface-clean');
    root.requestFullscreen?.({ navigationUI: 'hide' }).catch?.(() => {});
    tell();
  }
  function leave() {
    if (!clean()) return;
    root.classList.remove('dotface-clean');
    if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
    tell();
  }
  const toggle = () => (clean() ? leave() : enter());
  // Leaving fullscreen some other way (back gesture, Esc) brings the controls back.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && clean()) leave();
  });
  return {
    get on() { return clean(); },
    toggle, enter, leave,
    onChange: (fn) => { listeners.push(fn); },
  };
}

export function addFullscreenButton({ root = document.documentElement } = {}) {
  const button = document.createElement('button');
  button.className = 'dotface-full dotface-keep';
  button.title = 'Fullscreen, without the controls';
  button.setAttribute('aria-label', button.title);
  document.body.append(button);

  const fs = createFullscreen({ root });
  const show = () => { button.textContent = fs.on ? '×' : '⛶'; };
  fs.onChange(show);
  button.onclick = fs.toggle;
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && fs.on) fs.leave(); });
  show();
  return { button, enter: fs.enter, leave: fs.leave };
}
