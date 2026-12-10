package com.phex.dotface;

/**
 * Game mode's quick list (OverlayService.openQuick): where the widened window
 * goes so that the face stays exactly where it is on screen and the list has
 * the side with more room. Plain Java, tested on the JVM (QuickPlaceTest).
 */
final class QuickPlace {
    private QuickPlace() { }

    /**
     * x, y, w, h: the face's window now; sw, sh: the screen; listW: the
     * list's width; rowsH: the height the rows want. Returns the new window
     * {x, y, w, h, right (1: the list is right of the face, 0: left)}.
     */
    static int[] place(int x, int y, int w, int h, int sw, int sh, int listW, int rowsH) {
        boolean right = x + w / 2 < sw / 2; // the face on the left half: the list to its right
        int room = right ? sw - (x + w) : x;
        int lw = Math.max(0, Math.min(listW, room)); // never past the screen's edge
        int nw = w + lw;
        int nx = right ? x : x - lw;
        int nh = Math.max(h, Math.min(rowsH, sh));
        // The rows centre on the face and stay on screen; the face must stay inside the window (that wins).
        int ny = y + h / 2 - nh / 2;
        ny = Math.max(0, Math.min(ny, sh - nh));
        ny = Math.max(y + h - nh, Math.min(ny, y));
        return new int[] { nx, ny, nw, nh, right ? 1 : 0 };
    }
}
