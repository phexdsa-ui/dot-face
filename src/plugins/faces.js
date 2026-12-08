// Faces plugin: chooses the built-in face the dots take (face/faces.js), such
// as the neutral, male, female or elder one. Needs the dots (provided as "dots"). A
// person's own face (person.js) goes over the built-in one while it is set.
//
//   core.use(faces)
//   core.use(faces, { keep: true })   // the choice outlives the page
//
// Commands:       face:set { name }   that built-in face. With a person set, it
//                                     also resets the person (person:reset), so
//                                     the face shows at once.
//                 face:next           the next built-in face, wrapping
// Announcements:  face:changed { name, names }   after every change, and once
//                                     at the start; names are the built-in
//                                     faces in order
//
// Options:  face   the face to start with (default config.faces.default)
//           keep   true: the choice is saved in localStorage and comes back on
//                  the next visit; pages sharing an origin share it (the
//                  Android app's floater and singer). Default false.
//
// An unknown name changes nothing and is not announced.

import { FACES, FACE_IDS, faceOffset } from '../face/faces.js';

const KEY = 'dotface:face';
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export default {
  name: 'faces',

  init(ctx) {
    this.ctx = ctx;
    this.keep = ctx.options.keep === true;
    this.person = false;
    let start = ctx.options.face ?? ctx.config.faces?.default ?? 'neutral';
    if (this.keep) { try { start = storage()?.getItem(KEY) ?? start; } catch { /* nothing kept */ } }
    this.name = null;
    this.use(FACES[start] ? start : 'neutral');
    this.started = false; // face:changed once on the first update, so the page listens already

    ctx.events.on('face:set', ({ name } = {}) => this.set(name));
    ctx.events.on('face:next', () => this.set(FACE_IDS[(FACE_IDS.indexOf(this.name) + 1) % FACE_IDS.length]));
    ctx.events.on('person:changed', ({ person } = {}) => { this.person = !!person; });
  },

  use(name) {
    this.name = name;
    this.ctx.dots.setFace(faceOffset(name, { reach: this.ctx.config.person.reach }));
  },

  set(name) {
    if (!FACES[name]) return;
    const same = name === this.name;
    const person = this.person; // the reset below clears it at once
    if (!same) this.use(name);
    if (person) this.ctx.events.emit('person:reset');
    if (same && !person) return;
    if (this.keep) { try { storage()?.setItem(KEY, name); } catch { /* not kept */ } }
    this.say();
  },

  say() {
    this.ctx.events.emit('face:changed', { name: this.name, names: FACE_IDS });
  },

  update() {
    if (this.started) return;
    this.started = true;
    this.say();
  },
};
