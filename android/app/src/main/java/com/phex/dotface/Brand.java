package com.phex.dotface;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.TextView;

/**
 * The Pointella brand on the Android side: the values of ui/brand.js
 * (docs/brand.md) for native views, and the pieces built from them: discs,
 * pills, panels. Change a value there and here together.
 */
final class Brand {
    private Brand() { }

    static final int NIGHT_800 = 0xFF0A0E1F;
    static final int NIGHT_700 = 0xFF121A33;
    static final int NIGHT_600 = 0xFF1B2647;
    static final int RIM = 0xFF2A3D6B;
    static final int RIM_STRONG = 0xFF5878B8;
    static final int INK = 0xFFEAF0FF;
    static final int INK_MUTED = 0xFF9FB0D4;
    static final int DOT = 0xFF408CFF;
    static final int DOT_SOFT = 0xFF8FBAFF;
    static final int ON_DOT = 0xFF04122B;
    static final int MOOD_AMBER = 0xFFFFD166;
    static final int MOOD_MINT = 0xFF5EF0A0;
    static final int MOOD_SKY = 0xFF4FD1FF;
    static final int BAD = 0xFFFF6B6B;

    /** night-800 over other apps (92% to 94%). */
    static int glass(int alpha) { return Color.argb(alpha, 10, 14, 31); }

    private static Typeface text, display;

    /** Fredoka, from the page files in the APK (media/fonts); the system font if missing. */
    static Typeface text(Context c) {
        if (text == null) text = font(c, "web/media/fonts/Fredoka.ttf");
        return text;
    }

    /** Bungee: counters, scores, small tags. */
    static Typeface display(Context c) {
        if (display == null) display = font(c, "web/media/fonts/Bungee-Regular.ttf");
        return display;
    }

    private static Typeface font(Context c, String path) {
        try { return Typeface.createFromAsset(c.getAssets(), path); }
        catch (RuntimeException e) { return Typeface.DEFAULT; }
    }

    static int dp(Context c, float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }

    /** A round shape: fill and a rim (rim width in dp; 0 = none). */
    static GradientDrawable round(Context c, int fill, int rim, float rimDp, float radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(fill);
        d.setCornerRadius(dp(c, radiusDp));
        if (rimDp > 0) d.setStroke(Math.max(1, Math.round(rimDp * c.getResources().getDisplayMetrics().density)), rim);
        return d;
    }

    /** .pt-panel: night glass, 1px rim, radius 24. */
    static GradientDrawable panel(Context c) { return round(c, glass(235), RIM, 1, 24); }

    /** .pt-disc.sm: a 40dp disc, night-600 with a strong rim; on = dot. */
    static void disc(TextView t, boolean on) {
        Context c = t.getContext();
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setColor(on ? DOT : NIGHT_600);
        d.setStroke(Math.max(1, Math.round(1.5f * c.getResources().getDisplayMetrics().density)), on ? DOT : RIM_STRONG);
        t.setBackground(d);
        t.setTextColor(on ? ON_DOT : INK);
    }

    /** .pt-btn: a 44dp pill; primary = dot fill (once per view). */
    static void button(TextView t, boolean primary) {
        Context c = t.getContext();
        t.setAllCaps(false);
        t.setTypeface(text(c), primary ? Typeface.BOLD : Typeface.NORMAL);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        t.setTextColor(primary ? ON_DOT : INK);
        t.setGravity(Gravity.CENTER);
        t.setMinHeight(dp(c, 44));
        t.setMinimumHeight(dp(c, 44));
        t.setPadding(dp(c, 24), 0, dp(c, 24), 0);
        t.setBackground(round(c, primary ? DOT : Color.TRANSPARENT, primary ? DOT : RIM_STRONG, 1.5f, 999));
        t.setStateListAnimator(null);
    }

    /** Body text in Fredoka. */
    static void body(TextView t, int color, float sp) {
        t.setTypeface(text(t.getContext()));
        t.setTextColor(color);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
    }
}
