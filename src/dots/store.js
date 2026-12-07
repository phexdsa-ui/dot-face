// All per-dot data, as flat typed arrays. Allocation only, no behaviour.
// Index i is one dot; arrays with three values per dot use i * 3.

export const STATE = Object.freeze({
  UNBORN: 0,    // slot not in use yet (invisible)
  FRESH: 1,     // just spawned, waiting to be put at its starting point
  ARRIVING: 2,  // flying in and fading in
  HOLDING: 3,   // sitting on the face
  LEAVING: 4,   // drifting off and fading out
});

export function createStore(capacity, recordSize) {
  return {
    capacity,
    count: capacity, // how many the renderer draws; unborn dots have fade 0

    // Read by the renderer.
    position: new Float32Array(capacity * 3),
    fade: new Float32Array(capacity),   // 0..1 visibility
    heat: new Float32Array(capacity),   // 0 settled .. 1 in flight
    seed: new Float32Array(capacity),   // fixed random value per slot
    color: new Uint8Array(capacity * 3), // r, g, b 0..255 per dot
    colorDirty: true,                   // set whenever color changed; the renderer clears it
    flightWhite: 0,                     // how far a dot in flight goes towards white, 0..1 (set by the field's scheme)

    // Identity: where on the face the dot belongs (from the sampler).
    feature: new Uint8Array(capacity),
    a: new Float32Array(capacity),
    b: new Float32Array(capacity),
    region: new Uint8Array(capacity),

    // Rig: the dot's record and its current target position.
    record: new Float32Array(capacity * recordSize),
    home: new Float32Array(capacity * 3),

    // Motion.
    velocity: new Float32Array(capacity * 3),
    force: new Float32Array(capacity * 3),      // added by plugins, cleared each frame
    boost: new Float32Array(capacity).fill(1),  // spring stiffness factor
    delay: new Float32Array(capacity),          // seconds until the spring engages

    // Life.
    state: new Uint8Array(capacity),
    age: new Float32Array(capacity),    // seconds in the current state
    life: new Float32Array(capacity),   // seconds to hold
  };
}