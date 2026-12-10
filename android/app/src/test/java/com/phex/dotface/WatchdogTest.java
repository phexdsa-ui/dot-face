package com.phex.dotface;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The crash watchdog's freeze watch: when a quiet page counts as stuck, and when it gives up. */
public class WatchdogTest {
    @Test public void nothingLoadedIsNeverStalled() {
        Watchdog w = new Watchdog();
        assertFalse(w.stalled(1_000_000));
    }

    @Test public void aBeatingPageIsFine() {
        Watchdog w = new Watchdog();
        w.loaded(0);
        for (long t = 2000; t <= 60_000; t += 2000) {
            w.beat(t);
            assertFalse("beating at " + t, w.stalled(t + 1000));
        }
    }

    @Test public void quietTooLongIsStalled() {
        Watchdog w = new Watchdog();
        w.loaded(0);
        w.beat(1000);
        assertFalse(w.stalled(1000 + Watchdog.QUIET_MS));
        assertTrue(w.stalled(1001 + Watchdog.QUIET_MS));
    }

    @Test public void aFreshPageGetsLongerForItsFirstBeat() {
        Watchdog w = new Watchdog();
        w.loaded(0);
        assertFalse("still loading", w.stalled(Watchdog.QUIET_MS + 5000));
        assertTrue("never beat at all", w.stalled(Watchdog.LOAD_MS + 1));
    }

    @Test public void quietWhilePausedDoesNotCount() {
        Watchdog w = new Watchdog();
        w.loaded(0);
        w.beat(1000);
        w.pause(true, 2000); // screen off
        assertFalse(w.stalled(600_000));
        w.pause(false, 600_000); // back on: the clock starts again
        assertFalse(w.stalled(600_000 + Watchdog.QUIET_MS));
        assertTrue(w.stalled(600_001 + Watchdog.QUIET_MS));
    }

    @Test public void aRestartWaitsForTheNewPage() {
        Watchdog w = new Watchdog();
        w.loaded(0);
        assertTrue(w.restart(100_000));
        assertFalse("paused until it loads", w.stalled(500_000));
        w.loaded(500_000);
        assertFalse(w.stalled(500_000 + Watchdog.QUIET_MS + 1));
    }

    @Test public void givesUpAfterThreeRestartsInAFewMinutes() {
        Watchdog w = new Watchdog();
        assertTrue(w.restart(0));
        assertTrue(w.restart(60_000));
        assertFalse("third within 3 min: leave it be", w.restart(120_000));
    }

    @Test public void restartsFarApartAreFine() {
        Watchdog w = new Watchdog();
        assertTrue(w.restart(0));
        assertTrue(w.restart(10 * 60_000));
        assertTrue(w.restart(20 * 60_000));
        assertTrue(w.restart(30 * 60_000));
    }
}
