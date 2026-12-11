package com.phex.dotface;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * The teach layers' controls (RecipeTeach, ChatTeach), Phex 2026-12-10: the
 * big panel covered what had to be tapped, and in portrait its buttons did
 * not fit. Now one small pill of icons: the count of taps so far, then the
 * layer's buttons. Drag it by its grip (⋮) anywhere; it keeps its place as a
 * share of the screen (Prefs pillX/Y), so it is in the same spot after the
 * screen turns. The explanation shows under it for a few seconds at the
 * start and again on a tap on the count. Looks: docs/brand.md (.pt-pill,
 * .pt-grip, .pt-count, .pt-disc.sm, .pt-panel), values in Brand.
 */
final class TeachPill {
    private static final long HINT_MS = 5000;

    private final Context ctx;
    private final FrameLayout layer;
    private final Prefs prefs;
    private final float density;
    private final LinearLayout bar;
    private final TextView count, hint;
    private final Runnable fold;

    TeachPill(Context ctx, FrameLayout layer) {
        this.ctx = ctx;
        this.layer = layer;
        this.prefs = new Prefs(ctx);
        this.density = ctx.getResources().getDisplayMetrics().density;

        bar = new LinearLayout(ctx);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        // .pt-pill (docs/brand.md): night glass, 1px rim, fully round, a lift shadow.
        bar.setPadding(dp(6), dp(6), dp(6), dp(6));
        bar.setBackground(Brand.round(ctx, Brand.glass(240), Brand.RIM, 1, 999));
        bar.setElevation(dp(8));

        // .pt-grip: a small grid of dots, not lines.
        View grip = new View(ctx) {
            final Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
            { dot.setColor(Brand.INK_MUTED); }
            @Override protected void onDraw(Canvas c) {
                float r = 1.4f * density, gx = 5 * density, gy = 6.5f * density;
                for (int col = 0; col < 2; col++)
                    for (int row = 0; row < 4; row++)
                        c.drawCircle(dp(8) + col * gx, (getHeight() - 3 * gy) / 2 + row * gy, r, dot);
            }
        };
        grip.setContentDescription("Drag to move");
        bar.addView(grip, new LinearLayout.LayoutParams(dp(20), dp(40)));

        // .pt-count: the taps so far, in Bungee, dot-soft.
        count = new TextView(ctx);
        count.setText("0");
        count.setGravity(Gravity.CENTER);
        count.setTypeface(Brand.display(ctx));
        count.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        count.setTextColor(Brand.DOT_SOFT);
        count.setMinWidth(dp(36));
        count.setContentDescription("Taps so far; tap for help");
        bar.addView(count, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(40)));

        // The explanation folds into a .pt-panel.
        hint = new TextView(ctx);
        Brand.body(hint, Brand.INK, 15);
        hint.setLineSpacing(0, 1.3f);
        hint.setPadding(dp(16), dp(12), dp(16), dp(12));
        hint.setBackground(Brand.panel(ctx));
        hint.setElevation(dp(8));
        hint.setVisibility(View.GONE);
        hint.setMaxWidth(dp(320));

        layer.addView(bar, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.START));
        layer.addView(hint, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.START));

        fold = () -> hint.setVisibility(View.GONE);
        count.setOnClickListener(v -> showHint());
        hint.setOnClickListener(v -> fold.run()); // a tap on it folds it, and is no step for the game
        dragBy(bar);
        dragBy(grip);
        // Placed once the layer and the pill have their sizes, and again when the screen turns.
        layer.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (r - l != or - ol || b - t != ob - ot) layer.post(this::place);
        });
        bar.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (r - l != or - ol) layer.post(this::place);
        });
    }

    /** One of the layer's buttons: an emoji in a circle. */
    TextView button(String icon, String what, View.OnClickListener click) {
        TextView b = disc(icon);
        b.setContentDescription(what);
        b.setOnClickListener(click);
        bar.addView(b);
        return b;
    }

    /** Lit (a mode that is on) or not. */
    void lit(TextView b, boolean on) { Brand.disc(b, on); }

    void enable(TextView b, boolean on) {
        b.setEnabled(on);
        b.setAlpha(on ? 1f : 0.35f);
    }

    void count(int n) { count.setText(String.valueOf(n)); }

    /** Hidden while a dialog of the layer is open (it was drawn over the name box). */
    void visible(boolean on) {
        bar.setVisibility(on ? View.VISIBLE : View.GONE);
        if (!on) hint.setVisibility(View.GONE);
    }

    /** The explanation's text; shown now if open. */
    void hint(String text) { hint.setText(text); place(); }

    /** Shows the explanation under (or over) the pill for a few seconds. */
    void showHint() {
        hint.setVisibility(View.VISIBLE);
        hint.removeCallbacks(fold);
        hint.postDelayed(fold, HINT_MS);
        layer.post(this::place);
    }

    private void place() {
        int W = layer.getWidth(), H = layer.getHeight(), w = bar.getWidth(), h = bar.getHeight();
        if (W == 0 || w == 0) return;
        int[] at = QuickPlace.pill(prefs.pillX(), prefs.pillY(), W, H, w, h, dp(28));
        move(at[0], at[1]);
    }

    private void move(int left, int top) {
        FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) bar.getLayoutParams();
        p.leftMargin = left;
        p.topMargin = top;
        bar.setLayoutParams(p);
        // The explanation: under the pill, or over it when the pill is low.
        FrameLayout.LayoutParams q = (FrameLayout.LayoutParams) hint.getLayoutParams();
        int hw = hint.getWidth() > 0 ? hint.getWidth() : dp(320), hh = hint.getHeight() > 0 ? hint.getHeight() : dp(80);
        int W = layer.getWidth(), H = layer.getHeight();
        q.leftMargin = Math.max(0, Math.min(left + bar.getWidth() / 2 - hw / 2, W - hw));
        q.topMargin = top + bar.getHeight() + dp(6) + hh < H ? top + bar.getHeight() + dp(6) : Math.max(0, top - dp(6) - hh);
        hint.setLayoutParams(q);
    }

    private void dragBy(View v) {
        float[] at = new float[4];
        boolean[] moving = { false };
        int slop = ViewConfiguration.get(ctx).getScaledTouchSlop();
        v.setOnTouchListener((view, ev) -> {
            FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) bar.getLayoutParams();
            switch (ev.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    at[0] = ev.getRawX(); at[1] = ev.getRawY(); at[2] = p.leftMargin; at[3] = p.topMargin;
                    moving[0] = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    if (!moving[0] && Math.hypot(ev.getRawX() - at[0], ev.getRawY() - at[1]) > slop) moving[0] = true;
                    if (moving[0]) {
                        int W = layer.getWidth(), H = layer.getHeight();
                        int left = Math.max(0, Math.min(Math.round(at[2] + ev.getRawX() - at[0]), W - bar.getWidth()));
                        int top = Math.max(0, Math.min(Math.round(at[3] + ev.getRawY() - at[1]), H - bar.getHeight()));
                        move(left, top);
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    if (moving[0]) {
                        float[] s = QuickPlace.pillShare(p.leftMargin, p.topMargin, layer.getWidth(), layer.getHeight(),
                                bar.getWidth(), bar.getHeight());
                        prefs.pill(s[0], s[1]);
                    }
                    return true; // a tap on the pill itself is not a step for the game
                default:
                    return true;
            }
        });
    }

    /** .pt-disc.sm: a 40dp disc with an emoji. */
    private TextView disc(String icon) {
        TextView t = new TextView(ctx);
        t.setText(icon);
        t.setGravity(Gravity.CENTER);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        Brand.disc(t, false);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(40), dp(40));
        lp.setMargins(dp(4), 0, dp(4), 0);
        t.setLayoutParams(lp);
        return t;
    }

    private int dp(float v) { return Math.round(v * density); }
}
