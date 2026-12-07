// Backdrop plugin: a colour, picture or video behind the dot face, on any
// page, with or without the camera.
//
//   core.use(backdrop, { canvas: renderer.canvas })
//
// Needs the renderer's canvas, made with contextAttributes { alpha: true }, so
// the backdrop can show through where there are no dots.
//
// Commands:
//   backdrop:set { color }                 e.g. '#102030'
//   backdrop:set { src, kind }             kind 'image' or 'video'; a video loops, muted
//   backdrop:set { image } / { video }     an element you made yourself
//   backdrop:clear                         back to the page's own background
// Announcement:
//   backdrop:changed { kind }              'none', 'color', 'image' or 'video'
//
// The camera view (camview.js) stacks its picture or cut-out face on top of
// the backdrop and under the dots.

const LAYER_STYLE = {
  position: 'fixed', left: '0', top: '0', width: '100%', height: '100%',
  objectFit: 'cover', display: 'block', pointerEvents: 'none', border: '0', margin: '0',
};

export const BACKDROP_ATTR = 'data-dotface-layer';

export default {
  name: 'backdrop',

  init(ctx) {
    this.ctx = ctx;
    this.canvas = ctx.options.canvas;
    if (!this.canvas) throw new Error('[dotface] backdrop needs { canvas }');
    this.el = null;
    this.kind = 'none';
    this.owned = false; // whether we made the element (and may stop it)
    ctx.events.on('backdrop:set', (e = {}) => this.set(e));
    ctx.events.on('backdrop:clear', () => this.clear());
    const o = ctx.options;
    if (o.color || o.src || o.image || o.video) this.set(o);
  },

  set({ color, src, kind, image, video } = {}) {
    let el;
    let k;
    let owned = true;
    if (video || image) {
      el = video ?? image;
      k = video ? 'video' : 'image';
      owned = false;
    } else if (src) {
      k = kind ?? (/\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(src) ? 'video' : 'image');
      if (k === 'video') {
        el = document.createElement('video');
        Object.assign(el, { muted: true, loop: true, playsInline: true, autoplay: true });
        el.setAttribute('playsinline', '');
        el.src = src;
        el.play?.().catch?.(() => {}); // autoplay may wait for a tap
      } else {
        el = document.createElement('img');
        el.src = src;
        el.alt = '';
      }
    } else if (color) {
      el = document.createElement('div');
      el.style.background = color;
      k = 'color';
    } else {
      return this.clear();
    }
    this.clear(false);
    Object.assign(el.style, LAYER_STYLE);
    el.setAttribute(BACKDROP_ATTR, 'backdrop');
    document.body.prepend(el); // first in the page: under everything else
    this.el = el;
    this.owned = owned;
    this.kind = k;
    this.apply();
  },

  clear(announce = true) {
    const el = this.el;
    if (el) {
      if (this.owned && el.tagName === 'VIDEO') { el.pause(); el.removeAttribute('src'); el.load?.(); }
      el.removeAttribute(BACKDROP_ATTR);
      el.remove();
    }
    this.el = null;
    this.kind = 'none';
    if (announce) this.apply();
  },

  // The dots' canvas lets the backdrop through and stays above it.
  apply() {
    const config = this.ctx.config;
    const on = this.kind !== 'none';
    if (config.render) {
      config.render.backdrop = on;
      // The camera view may also want a clear background; it reads the flag.
      if (on) config.render.backgroundAlpha = 0;
      else if (!config.render.cameraLayer) config.render.backgroundAlpha = 1;
    }
    // A positioned canvas paints after (over) the fixed backdrop.
    if (on && !this.canvas.style.position) this.canvas.style.position = 'relative';
    this.ctx.events.emit('backdrop:changed', { kind: this.kind });
  },

  dispose() {
    this.clear(false);
    if (this.ctx.config.render) {
      this.ctx.config.render.backdrop = false;
      if (!this.ctx.config.render.cameraLayer) this.ctx.config.render.backgroundAlpha = 1;
    }
  },
};
