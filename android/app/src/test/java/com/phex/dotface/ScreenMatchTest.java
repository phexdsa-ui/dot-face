package com.phex.dotface;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Random;
import org.junit.Test;

/** Account recipes: a taught step's picture found again on the screen (ScreenMatch). */
public class ScreenMatchTest {
    private static final int W = 120, H = 200, SCALE = 4, SIZE = 16;

    /** A grey "screen" of noise with a drawn square somewhere. */
    private static byte[] noise(long seed) {
        Random r = new Random(seed);
        byte[] px = new byte[W * H];
        for (int i = 0; i < px.length; i++) px[i] = (byte) (40 + r.nextInt(30));
        return px;
    }

    /** A little picture (a "card" with a face) at its top left in grey pixels. */
    private static void card(byte[] px, int x0, int y0, int kind) {
        for (int y = 0; y < SIZE; y++)
            for (int x = 0; x < SIZE; x++) {
                int v = (x + y * kind) % 7 < 3 ? 230 : 120 + kind * 20;
                if (Math.hypot(x - 8, y - 8) < 3 + kind) v = 10;
                px[(y0 + y) * W + x0 + x] = (byte) v;
            }
    }

    private static ScreenMatch.Grey grey(byte[] px) { return new ScreenMatch.Grey(W, H, SCALE, px); }

    @Test public void parsesTheShellsBytes() {
        byte[] raw = new byte[8 + 6];
        raw[3] = 3; raw[7] = 2; raw[8] = (byte) 200;
        ScreenMatch.Grey g = ScreenMatch.parse(raw, 4);
        assertEquals(3, g.w);
        assertEquals(2, g.h);
        assertEquals(200, g.at(0, 0));
        assertNull("cut short", ScreenMatch.parse(new byte[10], 4));
        assertNull(ScreenMatch.parse(new byte[0], 4));
    }

    @Test public void theSameScreenMatchesAtTheSpot() {
        byte[] px = noise(1);
        card(px, 40, 60, 1);
        ScreenMatch.Grey g = grey(px);
        int sx = (40 + 8) * SCALE, sy = (60 + 8) * SCALE; // the tap, in screen pixels
        byte[] p = ScreenMatch.patch(g, sx, sy, SIZE);
        assertEquals(0, ScreenMatch.at(g, p, SIZE, sx, sy), 0.001);
        byte[] loading = noise(2); // the game still loading: other pixels there
        assertTrue(ScreenMatch.at(grey(loading), p, SIZE, sx, sy) > ScreenMatch.SAME);
    }

    @Test public void aPictureThatMovedIsFoundWhereItIsNow() {
        byte[] taught = noise(3);
        card(taught, 10, 20, 2);
        byte[] p = ScreenMatch.patch(grey(taught), (10 + 8) * SCALE, (20 + 8) * SCALE, SIZE);
        byte[] now = noise(4);
        card(now, 90, 150, 2); // the slots swapped places
        card(now, 10, 20, 1); // another account's card where it was
        ScreenMatch.Found f = ScreenMatch.find(grey(now), p, SIZE);
        assertTrue("found: " + f.best, f.same());
        assertFalse(f.alike());
        assertEquals((90 + 8) * SCALE, f.x);
        assertEquals((150 + 8) * SCALE, f.y);
    }

    @Test public void twoPlacesTooAlikeAreNotGuessed() {
        byte[] taught = noise(5);
        card(taught, 10, 20, 2);
        byte[] p = ScreenMatch.patch(grey(taught), (10 + 8) * SCALE, (20 + 8) * SCALE, SIZE);
        byte[] now = noise(6);
        card(now, 20, 40, 2);
        card(now, 80, 140, 2);
        ScreenMatch.Found f = ScreenMatch.find(grey(now), p, SIZE);
        assertTrue(f.same());
        assertTrue("both look the same", f.alike());
    }

    @Test public void notOnScreenIsNotFound() {
        byte[] taught = noise(7);
        card(taught, 10, 20, 3);
        byte[] p = ScreenMatch.patch(grey(taught), (10 + 8) * SCALE, (20 + 8) * SCALE, SIZE);
        assertFalse(ScreenMatch.find(grey(noise(8)), p, SIZE).same());
    }

    @Test public void aTapAtTheEdgeKeepsThePictureOnScreen() {
        byte[] px = noise(9);
        ScreenMatch.Grey g = grey(px);
        byte[] p = ScreenMatch.patch(g, 0, H * SCALE + 50, SIZE);
        assertEquals(SIZE * SIZE, p.length);
        assertEquals(0, ScreenMatch.at(g, p, SIZE, 0, H * SCALE + 50), 0.001);
    }

    @Test public void restartOnlyWhenTheGoogleAccountChanges() {
        assertTrue(ScreenMatch.needsRestart("a@gmail.com", "b@gmail.com"));
        assertTrue(ScreenMatch.needsRestart("a@gmail.com", ""));
        assertFalse("already active: only the in-game taps", ScreenMatch.needsRestart("a@gmail.com", "A@gmail.com"));
        assertFalse("a Facebook slot never restarts", ScreenMatch.needsRestart("", "b@gmail.com"));
        assertFalse(ScreenMatch.needsRestart(null, null));
    }

    // Phex 2026-12-11: a game will not switch to the account it is on.
    @Test public void alreadyOnItNothingRuns() {
        assertTrue(ScreenMatch.alreadyOn("r1", "r1", "a@gmail.com", "A@gmail.com"));
        assertTrue("a Facebook slot", ScreenMatch.alreadyOn("r2", "r2", "", "a@gmail.com"));
        assertFalse("another taught account", ScreenMatch.alreadyOn("r1", "r2", "a@gmail.com", "a@gmail.com"));
        assertFalse("same one, Google account changed since", ScreenMatch.alreadyOn("r1", "r1", "a@gmail.com", "b@gmail.com"));
        assertFalse("none active yet", ScreenMatch.alreadyOn("r1", "", "a@gmail.com", ""));
    }
}
