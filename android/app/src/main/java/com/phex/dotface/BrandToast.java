package com.phex.dotface;

import android.content.Context;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * .pt-toast (docs/brand.md): the app's news as a night pill with a mood dot,
 * instead of Android's grey toast. Shown over other apps near the bottom for
 * a few seconds; touches go through it. mood: Brand.MOOD_MINT for done,
 * MOOD_AMBER for a warning, BAD for an error.
 */
final class BrandToast {
    private BrandToast() { }

    static void show(Context ctx, String text, int mood) {
        new Handler(Looper.getMainLooper()).post(() -> {
            WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
            LinearLayout pill = new LinearLayout(ctx);
            pill.setOrientation(LinearLayout.HORIZONTAL);
            pill.setGravity(Gravity.CENTER_VERTICAL);
            pill.setPadding(Brand.dp(ctx, 12), Brand.dp(ctx, 10), Brand.dp(ctx, 16), Brand.dp(ctx, 10));
            pill.setBackground(Brand.round(ctx, Brand.glass(240), Brand.RIM, 1, 999));
            pill.setElevation(Brand.dp(ctx, 8));
            View dot = new View(ctx);
            GradientDrawable d = new GradientDrawable();
            d.setShape(GradientDrawable.OVAL);
            d.setColor(mood);
            dot.setBackground(d);
            LinearLayout.LayoutParams dp = new LinearLayout.LayoutParams(Brand.dp(ctx, 12), Brand.dp(ctx, 12));
            dp.rightMargin = Brand.dp(ctx, 12);
            pill.addView(dot, dp);
            TextView t = new TextView(ctx);
            Brand.body(t, Brand.INK, 15);
            t.setText(text);
            t.setMaxWidth(Brand.dp(ctx, 300));
            pill.addView(t);
            WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                    PixelFormat.TRANSLUCENT);
            lp.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
            lp.y = Brand.dp(ctx, 72);
            try { wm.addView(pill, lp); } catch (RuntimeException e) { return; }
            pill.setAlpha(0f);
            pill.animate().alpha(1f).setDuration(150).start();
            long ms = Math.min(6000, 2000 + text.length() * 40L);
            pill.postDelayed(() -> pill.animate().alpha(0f).setDuration(200).withEndAction(() -> {
                try { wm.removeView(pill); } catch (RuntimeException ignored) { }
            }).start(), ms);
        });
    }
}
