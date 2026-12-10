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
}
