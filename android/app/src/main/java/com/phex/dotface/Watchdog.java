package com.phex.dotface;

/**
 * Freeze watch for the floater's page (no Android in here: WatchdogTest).
 *
 * The page sends a heartbeat every couple of seconds (src/app/heartbeat.js,
 * Android.alive). OverlayService asks stalled(now) every few seconds: true
 * when the page has gone quiet for too long while it should be running, and
 * then it makes the page again. Quiet is fine while the screen is off or the
 * floater is away (the singer has it): the clock starts again on resume.
 * A page that never beats at all after a load counts as stuck after LOAD_MS.
 * Too many restarts close together (a page that freezes right away every
 * time) and it gives up, so the phone is not kept busy reloading.
 */
final class Watchdog {
    static final long QUIET_MS = 12_000;   // no heartbeat for this long: frozen
    static final long LOAD_MS = 40_000;    // a fresh page's first heartbeat, at the latest
    static final int GIVE_UP_AFTER = 3;    // restarts ...
    static final long GIVE_UP_WINDOW_MS = 3 * 60_000L; // ... within this long

    private long since;        // the last heartbeat, or the load / resume
    private boolean beating;   // a heartbeat came since the load
    private boolean paused = true; // nothing loaded yet
    private final long[] restarts = new long[GIVE_UP_AFTER];
    private int restartCount;

    /** A page started loading. */
    void loaded(long now) { since = now; beating = false; paused = false; }

    /** The page's heartbeat. */
    void beat(long now) { since = now; beating = true; }

    /** The screen went off or the floater went away (true), or back (false). */
    void pause(boolean on, long now) {
        if (!on && paused) since = now; // quiet while paused does not count
        paused = on;
    }

    boolean paused() { return paused; }

    /** Has the page gone quiet for too long? */
    boolean stalled(long now) {
        if (paused) return false;
        return now - since > (beating ? QUIET_MS : LOAD_MS);
    }

    /** The page is made again now. False: too many restarts lately, leave it be. */
    boolean restart(long now) {
        restarts[restartCount % GIVE_UP_AFTER] = now;
        restartCount++;
        paused = true; // until the new page loads
        return !tooMany(now);
    }

    /** Were the last GIVE_UP_AFTER restarts all within GIVE_UP_WINDOW_MS? */
    boolean tooMany(long now) {
        if (restartCount < GIVE_UP_AFTER) return false;
        long oldest = Long.MAX_VALUE;
        for (long t : restarts) oldest = Math.min(oldest, t);
        return now - oldest <= GIVE_UP_WINDOW_MS;
    }
}
