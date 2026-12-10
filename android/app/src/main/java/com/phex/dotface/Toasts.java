package com.phex.dotface;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

/**
 * Every short message the app shows: the brand's toast pill (BrandToast,
 * docs/brand.md) with a mood dot that says what kind of news it is. Without
 * the draw-over-apps permission (the pill is an overlay window) it falls
 * back to Android's own toast, so the words are never lost.
 */
final class Toasts {
    private Toasts() { }

    /** The mood dot for a message: an error is BAD, a warning or a request MOOD_AMBER, news MOOD_MINT. */
    static int mood(String text) {
        String t = text == null ? "" : text.trim().toLowerCase(java.util.Locale.ROOT);
        String[] bad = { "not saved", "not installed", "did not", "didn't", "could not", "couldn't", "can't", "cannot",
                "failed", "error", "refused", "ran out of", "no app", "no browser", "no picture", "not found" };
        for (String b : bad) if (t.contains(b)) return Brand.BAD;
        String[] warn = { "allow ", "install ", "update it", "too old", "tap start", "needs ", "first", "try again", "start it" };
        for (String w : warn) if (t.contains(w)) return Brand.MOOD_AMBER;
        return Brand.MOOD_MINT;
    }

    static void show(Context ctx, String text) { show(ctx, text, mood(text)); }

    static void show(Context ctx, String text, int mood) {
        String s = text == null ? "" : text;
        Context app = ctx.getApplicationContext() != null ? ctx.getApplicationContext() : ctx;
        if (Settings.canDrawOverlays(app)) BrandToast.show(app, s, mood);
        else new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(app, s, Toast.LENGTH_LONG).show());
    }
}
