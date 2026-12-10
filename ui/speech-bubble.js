// A speech bubble the face "says": a comic bubble beside the mouth with a
// tail pointing at it. Used for a library song's credits.
//
//   const bubble = createSpeechBubble({ anchor: () => ({ x, y }) });  // where the tail points, in window pixels
//   bubble.say([ 'Now singing ', { text: 'Rain', href: 'https://...' }, ' by Ann' ], { ms: 9000 });
//   bubble.hide(); bubble.shown; bubble.text; bubble.el; bubble.dispose();
//
// Parts are plain strings or links ({ text, href }); links open in a new tab.
// The bubble follows the anchor while shown, stays inside the window, and
// goes away after ms (0: stays) or with a tap on it outside a link.
// anchor() may return null: the bubble then sits above the window's middle.

const STYLE_ID = 'speech-bubble-style';
// The brand's bubble (docs/brand.md: only the face talks in bubbles): paper,
// a 2px ink outline, Fredoka. The font comes with ui/brand.css; the face
// added here too, so a page without brand.css gets it.
const FONT = new URL('../media/fonts/Fredoka.ttf', import.meta.url).href;
const STYLE = `
@font-face { font-family: 'Fredoka'; src: url('${FONT}') format('truetype'); font-weight: 300 700; font-display: swap; }
.speech-bubble { position: fixed; z-index: 6; max-width: min(260px, 70vw); box-sizing: border-box;
  padding: 10px 14px; border-radius: 18px; background: #f4f8ff; color: #0b1626; border: 2px solid #0b1626;
  font: 14px/1.35 'Fredoka', system-ui, sans-serif; box-shadow: 0 4px 18px #0008; cursor: pointer;
  opacity: 0; transform: scale(.85); transform-origin: var(--tail-x, 20px) 100%;
  transition: opacity .2s, transform .2s cubic-bezier(.3, 1.6, .5, 1); pointer-events: none; }
.speech-bubble.on { opacity: 1; transform: none; pointer-events: auto; }
.speech-bubble a { color: #1559c0; text-decoration: underline; }
.speech-bubble::before, .speech-bubble::after { content: ''; position: absolute; left: var(--tail-x, 20px);
  width: 0; height: 0; border-style: solid; }
.speech-bubble::before { bottom: -14px; margin-left: -9px; border-width: 14px 9px 0 9px; border-color: #0b1626 transparent transparent; }
.speech-bubble::after { bottom: -10px; margin-left: -6px; border-width: 11px 6px 0 6px; border-color: #f4f8ff transparent transparent; }
.speech-bubble.below::before { bottom: auto; top: -14px; border-width: 0 9px 14px 9px; border-color: transparent transparent #0b1626; }
.speech-bubble.below::after { bottom: auto; top: -10px; border-width: 0 6px 11px 6px; border-color: transparent transparent #f4f8ff; }
.speech-bubble.below { transform-origin: var(--tail-x, 20px) 0; }
`;

export function createSpeechBubble({ anchor = () => null, parent = document.body } = {}) {
  if (!document.getElementById(STYLE_ID)) {
    document.head.append(Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: STYLE }));
  }
  const el = document.createElement('div');
  el.className = 'speech-bubble';
  el.setAttribute('role', 'status');
  el.hidden = true;
  parent.append(el);

  let timer = 0;
  let frame = 0;
  let shown = false;

  function place() {
    if (!shown) return;
    const a = anchor() ?? { x: innerWidth / 2, y: innerHeight * 0.45 };
    const w = el.offsetWidth, h = el.offsetHeight, gap = 18, edge = 8;
    // Up and to the right of the mouth, like a comic; below it when there is no room above.
    let left = Math.min(innerWidth - w - edge, Math.max(edge, a.x - 24));
    let top = a.y - h - gap;
    const below = top < edge + 56; // keep clear of the hot row
    if (below) top = Math.min(innerHeight - h - edge, a.y + gap);
    el.classList.toggle('below', below);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.setProperty('--tail-x', `${Math.min(w - 18, Math.max(18, a.x - left))}px`);
    frame = requestAnimationFrame(place);
  }

  function hide() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    shown = false;
    el.classList.remove('on');
    setTimeout(() => { if (!shown) el.hidden = true; }, 220);
  }

  function say(parts, { ms = 9000 } = {}) {
    el.replaceChildren(...[].concat(parts).map((p) => (typeof p === 'string' ? document.createTextNode(p)
      : Object.assign(document.createElement('a'), { textContent: p.text, href: p.href, target: '_blank', rel: 'noopener' }))));
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    el.hidden = false;
    shown = true;
    place();
    requestAnimationFrame(() => { if (shown) el.classList.add('on'); });
    if (ms > 0) timer = setTimeout(hide, ms);
  }

  el.addEventListener('click', (e) => { if (!e.target.closest('a')) hide(); });

  return {
    say, hide, el,
    get shown() { return shown; },
    get text() { return el.textContent; },
    dispose() { hide(); el.remove(); },
  };
}
