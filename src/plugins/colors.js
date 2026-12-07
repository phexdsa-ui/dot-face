// Colours plugin: chooses the colour scheme of the dots (config.render.schemes).
// Needs the dots (provided as "dots"); see dots/field.js for the schemes.
//
//   core.use(colors)
//
// Commands:       colors:scheme { name }   that scheme, if it is available now
//                 colors:next              the next available scheme, wrapping
// Announcements:  colors:changed { name, names }
//                   after every change, also when a person is set or cleared
//                   (person:changed); names are the schemes available now
//
// A name that is not available now changes nothing and is not announced.

export default {
  name: 'colors',

  init(ctx) {
    this.ctx = ctx;
    ctx.events.on('colors:scheme', ({ name } = {}) => this.set(name));
    ctx.events.on('colors:next', () => {
      const names = ctx.dots.schemes();
      this.set(names[(names.indexOf(ctx.dots.scheme) + 1) % names.length]);
    });
    ctx.events.on('person:changed', () => this.say());
  },

  set(name) {
    if (this.ctx.dots.setScheme(name)) this.say();
  },

  say() {
    const dots = this.ctx.dots;
    this.ctx.events.emit('colors:changed', { name: dots.scheme, names: dots.schemes() });
  },
};
