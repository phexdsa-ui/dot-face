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

    /** Game mode: the face's fixed size, the smallest the floater has (Phex). */
    static final int GAME_WIDTH_DP = 90; // Prefs.MIN_WIDTH_DP (Prefs needs Android, this class must not)

    /** Game mode: how long a flick may fly before the face heads home. */
    static final long GAME_FLIGHT_MS = 900;
    /** Game mode: how long the way home takes. */
    static final long GAME_HOME_MS = 350;

    /**
     * Game mode's fixed place for a w x h face: the saved spot (savedX -1 =
     * none yet), else where the face is now (cx, cy = its middle), kept on
     * the sw x sh screen. Returns {x, y}.
     */
    static int[] home(int savedX, int savedY, int cx, int cy, int w, int h, int sw, int sh) {
        int x = savedX >= 0 ? savedX : cx - w / 2;
        int y = savedX >= 0 ? savedY : cy - h / 2;
        x = Math.max(0, Math.min(x, sw - w));
        y = Math.max(0, Math.min(y, sh - h));
        return new int[] { x, y };
    }

    // ---- the teach pill (TeachPill): a small bar you drag out of the way ----

    /**
     * Where the pill goes in a W x H layer: its middle at fx, fy (shares of
     * the layer, so it keeps its place when the screen turns; fx -1 = not
     * moved yet: top middle, top px down), kept inside. Returns {left, top}.
     */
    static int[] pill(float fx, float fy, int W, int H, int w, int h, int top) {
        int cx = fx < 0 ? W / 2 : Math.round(fx * W);
        int cy = fx < 0 ? top + h / 2 : Math.round(fy * H);
        int left = Math.max(0, Math.min(cx - w / 2, W - w));
        int t = Math.max(0, Math.min(cy - h / 2, H - h));
        return new int[] { left, t };
    }

    /** The pill's middle as shares of the layer, for pill() later. */
    static float[] pillShare(int left, int top, int W, int H, int w, int h) {
        return new float[] { (left + w / 2f) / Math.max(1, W), (top + h / 2f) / Math.max(1, H) };
    }
}
