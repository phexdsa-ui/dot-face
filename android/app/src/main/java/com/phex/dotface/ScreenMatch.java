package com.phex.dotface;

/**
 * The account recipes' pictures (phase 3 of game mode): a taught step keeps
 * a small grey picture of the screen around its tap. Before the step is
 * replayed the screen must show that picture again: at the same spot (the
 * game has loaded that screen), or anywhere (Phex: game accounts can swap
 * places), then the tap goes where it is now. Plain Java on the grey screen
 * ShellService.grey gives, so the JVM tests (ScreenMatchTest) can run it.
 */
final class ScreenMatch {
    /** Mean brightness difference (0..255) that still counts as the same picture. */
    static final double SAME = 22;
    /** A second place this close to the best one: the two look too alike to choose. */
    static final double ALIKE = 6;

    private ScreenMatch() { }

    /** A grey screen: w x h brightness bytes, each standing for scale x scale screen pixels. */
    static final class Grey {
        final int w, h, scale;
        final byte[] px;
        Grey(int w, int h, int scale, byte[] px) { this.w = w; this.h = h; this.scale = scale; this.px = px; }
        int at(int x, int y) { return px[y * w + x] & 255; }
    }

    /** ShellService.grey's bytes, or null when the screen could not be read. */
    static Grey parse(byte[] raw, int scale) {
        if (raw == null || raw.length < 8) return null;
        int w = ((raw[0] & 255) << 24) | ((raw[1] & 255) << 16) | ((raw[2] & 255) << 8) | (raw[3] & 255);
        int h = ((raw[4] & 255) << 24) | ((raw[5] & 255) << 16) | ((raw[6] & 255) << 8) | (raw[7] & 255);
        if (w <= 0 || h <= 0 || raw.length != 8 + (long) w * h) return null;
        byte[] px = new byte[w * h];
        System.arraycopy(raw, 8, px, 0, px.length);
        return new Grey(w, h, scale, px);
    }

    /** The size x size picture around a screen pixel (in screen pixels), kept inside the screen. */
    static byte[] patch(Grey g, int sx, int sy, int size) {
        int x0 = corner(sx / g.scale, size, g.w), y0 = corner(sy / g.scale, size, g.h);
        byte[] out = new byte[size * size];
        for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
                out[y * size + x] = g.px[Math.min(g.h - 1, y0 + y) * g.w + Math.min(g.w - 1, x0 + x)];
        return out;
    }

    private static int corner(int c, int size, int max) { return Math.max(0, Math.min(c - size / 2, max - size)); }

    /** Mean difference of the picture laid with its top left at (x0, y0) in grey pixels. */
    static double diff(Grey g, byte[] patch, int size, int x0, int y0) {
        long sum = 0;
        for (int y = 0; y < size; y++) {
            int row = (y0 + y) * g.w + x0;
            for (int x = 0; x < size; x++) sum += Math.abs((g.px[row + x] & 255) - (patch[y * size + x] & 255));
        }
        return sum / (double) (size * size);
    }

    /** The picture at the spot it was taught (screen pixels): the difference there. */
    static double at(Grey g, byte[] patch, int size, int sx, int sy) {
        if (size > g.w || size > g.h) return 255;
        return diff(g, patch, size, corner(sx / g.scale, size, g.w), corner(sy / g.scale, size, g.h));
    }

    /** Where the picture is on screen. */
    static final class Found {
        /** Its middle, in screen pixels. */
        final int x, y;
        /** The best difference, and the best one well away from it. */
        final double best, second;
        Found(int x, int y, double best, double second) { this.x = x; this.y = y; this.best = best; this.second = second; }
        boolean same() { return best <= SAME; }
        /** Another place looks almost the same: no safe choice. */
        boolean alike() { return same() && second - best < ALIKE; }
    }

    /** Looks for the picture anywhere on screen. */
    static Found find(Grey g, byte[] patch, int size) {
        if (size > g.w || size > g.h) return new Found(0, 0, 255, 255);
        int step = Math.max(1, size / 8);
        double best = Double.MAX_VALUE;
        int bx = 0, by = 0;
        double[][] coarse = new double[(g.h - size) / step + 1][(g.w - size) / step + 1];
        for (int j = 0; j < coarse.length; j++)
            for (int i = 0; i < coarse[0].length; i++) {
                double d = diff(g, patch, size, i * step, j * step);
                coarse[j][i] = d;
                if (d < best) { best = d; bx = i * step; by = j * step; }
            }
        // Fine search round the best coarse spot.
        for (int y = Math.max(0, by - step); y <= Math.min(g.h - size, by + step); y++)
            for (int x = Math.max(0, bx - step); x <= Math.min(g.w - size, bx + step); x++) {
                double d = diff(g, patch, size, x, y);
                if (d < best) { best = d; bx = x; by = y; }
            }
        // The best place at least a picture's size away from it.
        double second = 255;
        for (int j = 0; j < coarse.length; j++)
            for (int i = 0; i < coarse[0].length; i++)
                if (Math.abs(i * step - bx) >= size || Math.abs(j * step - by) >= size) second = Math.min(second, coarse[j][i]);
        return new Found((bx + size / 2) * g.scale, (by + size / 2) * g.scale, best, second);
    }

    /** A taught account is the one the game was switched to last (same id, same Google account). */
    static boolean alreadyOn(String id, String activeId, String google, String activeGoogle) {
        if (id == null || id.isEmpty() || !id.equals(activeId)) return false;
        return google == null || google.isEmpty() || google.equalsIgnoreCase(activeGoogle);
    }

    /** A recipe restarts the game (and picks in Play Games) only when its Google account is not the active one. */
    static boolean needsRestart(String google, String active) {
        return google != null && !google.isEmpty() && !google.equalsIgnoreCase(active == null ? "" : active);
    }
}
