package com.phex.dotface;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Game mode's quick list: the widened window keeps the face where it is (QuickPlace). */
public class QuickPlaceTest {
    private static final int SW = 1080, SH = 2400, LIST = 660, ROWS = 1428;

    private static void faceStays(int x, int y, int w, int h, int[] r) {
        assertTrue("the face's left edge inside", x >= r[0]);
        assertTrue("the face's right edge inside", x + w <= r[0] + r[2]);
        assertTrue("the face's top inside", y >= r[1]);
        assertTrue("the face's bottom inside", y + h <= r[1] + r[3]);
    }

    @Test public void faceOnTheLeftListToTheRight() {
        int[] r = QuickPlace.place(40, 1000, 300, 375, SW, SH, LIST, ROWS);
        assertEquals(1, r[4]);
        assertEquals("the window starts at the face", 40, r[0]);
        assertEquals(300 + LIST, r[2]);
        assertEquals(ROWS, r[3]);
        faceStays(40, 1000, 300, 375, r);
        assertEquals("rows centred on the face", 1000 + 375 / 2 - ROWS / 2, r[1]);
    }

    @Test public void faceOnTheRightListToTheLeft() {
        int[] r = QuickPlace.place(700, 600, 300, 375, SW, SH, LIST, ROWS);
        assertEquals(0, r[4]);
        assertEquals(700 - LIST, r[0]);
        assertEquals(300 + LIST, r[2]);
        faceStays(700, 600, 300, 375, r);
    }

    @Test public void nearTheTopTheRowsGoDown() {
        int[] r = QuickPlace.place(40, 20, 300, 375, SW, SH, LIST, ROWS);
        assertEquals("not above the screen", 0, r[1]);
        faceStays(40, 20, 300, 375, r);
    }

    @Test public void nearTheBottomTheRowsGoUp() {
        int[] r = QuickPlace.place(40, 2000, 300, 375, SW, SH, LIST, ROWS);
        assertEquals("not below the screen", SH - ROWS, r[1]);
        faceStays(40, 2000, 300, 375, r);
    }

    @Test public void aLandscapeScreenShorterThanTheRows() {
        int[] r = QuickPlace.place(100, 200, 300, 375, 2400, 1080, LIST, ROWS);
        assertEquals("as high as the screen", 1080, r[3]);
        assertEquals(0, r[1]);
        faceStays(100, 200, 300, 375, r);
    }

    @Test public void theListNeverPassesTheScreenEdge() {
        int[] r = QuickPlace.place(500, 1000, 300, 375, 1000, SH, LIST, ROWS); // middle right of a narrow screen
        assertTrue(r[0] >= 0);
        assertTrue(r[0] + r[2] <= 1000);
        faceStays(500, 1000, 300, 375, r);
    }

    @Test public void aFacePartlyOffScreenStaysWhereItIs() {
        int[] r = QuickPlace.place(-50, -40, 300, 375, SW, SH, LIST, ROWS);
        faceStays(-50, -40, 300, 375, r);
    }

    // ---- game mode's spot (Phex: fixed place and size, drag or flick comes back) ----

    @Test public void theSpotIsWhereItWasLockedIn() {
        int[] at = QuickPlace.home(400, 120, 2000, 900, 236, 295, SW, SH);
        assertEquals(400, at[0]);
        assertEquals(120, at[1]);
    }

    @Test public void noSpotYetItStaysWhereItIsCentredOnTheFace() {
        int[] at = QuickPlace.home(-1, -1, 600, 500, 236, 295, SW, SH);
        assertEquals(600 - 118, at[0]);
        assertEquals(500 - 147, at[1]);
    }

    @Test public void theSpotStaysOnScreenAfterTheScreenTurns() {
        int[] at = QuickPlace.home(2100, 900, 0, 0, 236, 295, 1080, 2316); // locked in landscape, now portrait
        assertEquals(1080 - 236, at[0]);
        assertEquals(900, at[1]);
        int[] low = QuickPlace.home(-1, -1, 5, 5, 236, 295, SW, SH);
        assertEquals(0, low[0]);
        assertEquals(0, low[1]);
    }

    @Test public void gameModeIsSmallAndComesBackQuickly() {
        assertEquals("the smallest size Setup allows", 90, QuickPlace.GAME_WIDTH_DP);
        assertTrue("a flick flies under a second", QuickPlace.GAME_FLIGHT_MS > 0 && QuickPlace.GAME_FLIGHT_MS <= 1000);
        assertTrue("the way back is quick", QuickPlace.GAME_HOME_MS > 0 && QuickPlace.GAME_HOME_MS <= 400);
    }

    // ---- the teach pill (Phex: the panel covered the game; portrait did not fit) ----

    @Test public void thePillStartsSmallAtTheTopMiddle() {
        int[] at = QuickPlace.pill(-1, -1, 2316, 1080, 300, 56, 70);
        assertEquals((2316 - 300) / 2, at[0]);
        assertEquals(70, at[1]);
    }

    @Test public void thePillKeepsItsPlaceWhenTheScreenTurns() {
        float[] share = QuickPlace.pillShare(1900, 900, 2316, 1080, 300, 56); // bottom right in landscape
        int[] portrait = QuickPlace.pill(share[0], share[1], 1080, 2316, 300, 56, 70);
        assertTrue("still on the right", portrait[0] + 150 > 1080 * 0.8);
        assertTrue("still low", portrait[1] > 2316 * 0.75);
        assertTrue("inside the screen", portrait[0] >= 0 && portrait[0] + 300 <= 1080 && portrait[1] + 56 <= 2316);
    }

    @Test public void thePillNeverLeavesTheScreen() {
        int[] at = QuickPlace.pill(1.2f, -0.1f + 0.0f, 1080, 2316, 300, 56, 70);
        assertEquals(1080 - 300, at[0]);
        assertEquals(0, at[1]);
        int[] wide = QuickPlace.pill(0.5f, 0.5f, 200, 400, 300, 56, 70); // a pill wider than the screen
        assertEquals(0, wide[0]);
    }
}
