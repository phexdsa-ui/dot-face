package com.phex.dotface;

import android.content.Context;
import android.content.SharedPreferences;

/** The overlay's settings, kept between runs. */
final class Prefs {
    static final int MIN_WIDTH_DP = 90;
    static final int MAX_WIDTH_DP = 420;
    static final float ASPECT = 1.25f; // window height / width: a face is taller than wide

    private final SharedPreferences p;

    Prefs(Context context) {
        p = context.getSharedPreferences("overlay", Context.MODE_PRIVATE);
    }

    /** Darkness of the patch under the face, 0..100 (percent). */
    int darkness() { return p.getInt("darkness", 50); }
    void darkness(int v) { p.edit().putInt("darkness", clamp(v, 0, 100)).apply(); }

    /** Window width in dp. */
    int widthDp() { return p.getInt("width", 170); }
    void widthDp(int v) { p.edit().putInt("width", clamp(v, MIN_WIDTH_DP, MAX_WIDTH_DP)).apply(); }

    /** Number of dots. */
    int dots() { return p.getInt("dots", 20000); }
    void dots(int v) { p.edit().putInt("dots", clamp(v, 2000, 100000)).apply(); }

    /** Listen: the AI voice filter (VoiceSplitter) on. */
    boolean aiVoice() { return p.getBoolean("aiVoice", true); }
    void aiVoice(boolean on) { p.edit().putBoolean("aiVoice", on).apply(); }

    /** Window position in pixels; -1 = not placed yet. */
    int x() { return p.getInt("x", -1); }
    int y() { return p.getInt("y", -1); }
    void place(int x, int y) { p.edit().putInt("x", x).putInt("y", y).apply(); }

    /** The page address inside the app, with the settings in it. */
    String url() {
        return "https://appassets.androidplatform.net/assets/web/overlay.html"
                + "?surface=" + (darkness() / 100f)
                + "&dots=" + dots();
    }

    static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }
}
