// Minimal event bus. No dependencies.

export function createEvents() {
  const map = new Map(); // type -> Set of listeners

  function on(type, fn) {
    let set = map.get(type);
    if (!set) map.set(type, (set = new Set()));
    set.add(fn);
    return () => off(type, fn); // call to unsubscribe
  }

  function off(type, fn) {
    const set = map.get(type);
    if (!set) return;
    set.delete(fn);
    if (set.size === 0) map.delete(type);
  }

  function once(type, fn) {
    const stop = on(type, (payload) => {
      stop();
      fn(payload);
    });
    return stop;
  }

  function emit(type, payload) {
    const set = map.get(type);
    if (!set) return;
    // Copy first, so listeners may unsubscribe while we iterate.
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[dotface] listener for "${type}" failed`, err);
      }
    }
  }

  function clear() {
    map.clear();
  }

  return { on, off, once, emit, clear };
}