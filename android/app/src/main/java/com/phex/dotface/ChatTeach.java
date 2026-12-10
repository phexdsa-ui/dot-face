package com.phex.dotface;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Game mode › Say › 📍 Taps: shows the game through a see-through layer and
 * notes where you tap, once per game: first what opens the chat box (one or
 * more taps, in order), then Send (or the Enter key). Say then does those
 * taps itself around the typing (GameTools.say). Each tap is noted and then
 * passed on to the game (Phex: "hard to find the next spot" otherwise): the
 * layer lets touches through for a moment while Shizuku taps the same spot.
 * Kept in Prefs as chatTaps.<game>: {"before": [[x, y], ...], "after": [[x, y]]} in screen pixels.
 */
final class ChatTeach {
    private ChatTeach() { }

    /** Taps a spot on screen for the layer (GameTools.tapThrough), then runs done. */
    interface Pass { void tap(int x, int y, Runnable done); }

    static void show(Context ctx, String game, String label) { show(ctx, game, label, null); }

    static void show(Context ctx, String game, String label, Pass pass) {
        WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        Prefs prefs = new Prefs(ctx);
        List<float[]> before = new ArrayList<>(), after = new ArrayList<>();
        boolean[] sendPhase = { false };
        float density = ctx.getResources().getDisplayMetrics().density;

        FrameLayout root = new FrameLayout(ctx) {
            final Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG), num = new Paint(Paint.ANTI_ALIAS_FLAG);
            { setWillNotDraw(false); num.setColor(Color.WHITE); num.setTextAlign(Paint.Align.CENTER); num.setTextSize(14 * density); }
            @Override protected void onDraw(Canvas c) {
                int[] at = new int[2];
                getLocationOnScreen(at);
                int i = 1;
                for (float[] p : before) mark(c, p[0] - at[0], p[1] - at[1], Color.rgb(60, 140, 255), String.valueOf(i++));
                for (float[] p : after) mark(c, p[0] - at[0], p[1] - at[1], Color.rgb(40, 190, 110), "➤");
            }
            void mark(Canvas c, float x, float y, int color, String text) {
                dot.setColor(color);
                c.drawCircle(x, y, 16 * density, dot);
                c.drawText(text, x, y + 5 * density, num);
            }
        };
        root.setBackgroundColor(Color.argb(70, 0, 0, 0));

        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = Math.round(12 * density);
        box.setPadding(pad, pad, pad, pad);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.argb(235, 8, 14, 28));
        bg.setCornerRadius(14 * density);
        bg.setStroke(Math.round(density), Color.rgb(100, 170, 255));
        box.setBackground(bg);
        TextView say = new TextView(ctx);
        say.setTextColor(Color.rgb(205, 221, 238));
        say.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        say.setGravity(Gravity.CENTER);
        box.addView(say);
        LinearLayout row = new LinearLayout(ctx);
        row.setGravity(Gravity.CENTER);
        Button next = new Button(ctx), enter = new Button(ctx), undo = new Button(ctx), cancel = new Button(ctx);
        next.setText("Next: Send");
        enter.setText("Enter key");
        undo.setText("Undo");
        cancel.setText("Cancel");
        row.addView(undo);
        row.addView(next);
        row.addView(enter);
        row.addView(cancel);
        box.addView(row);
        FrameLayout.LayoutParams bp = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL | Gravity.TOP);
        bp.topMargin = Math.round(24 * density);
        root.addView(box, bp);

        Runnable paint = () -> {
            if (!sendPhase[0]) {
                say.setText("Tap what opens the chat box in " + label + ", in order (as often as needed: "
                        + before.size() + " so far). Then Next."
                        + (pass == null ? "\nThe game gets no taps while this is open." : "\nEach tap also goes to the game."));
                next.setVisibility(View.VISIBLE);
                enter.setVisibility(View.GONE);
            } else {
                say.setText("Now tap Send. No Send button? Enter key.");
                next.setVisibility(View.GONE);
                enter.setVisibility(View.VISIBLE);
            }
            undo.setEnabled(!before.isEmpty() || sendPhase[0]);
            root.invalidate();
        };

        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                // Not focusable: the game keeps the input focus, so the chat box a
                // passed tap opens gets the real keyboard (Phex 2026-12-10: with the
                // layer focused, Infinite Galaxy showed its grey fallback bar with OK).
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                        | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
        if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;

        Runnable close = () -> { try { wm.removeView(root); } catch (RuntimeException ignored) { } };
        Runnable save = () -> {
            try {
                JSONObject o = new JSONObject().put("before", points(before)).put("after", points(after));
                prefs.chatTaps(game, o.toString());
                if (after.isEmpty()) prefs.gameEnter(game, true);
                android.widget.Toast.makeText(ctx, "Saved: Say now taps " + before.size() + " time(s), types, then "
                        + (after.isEmpty() ? "Enter" : "Send"), android.widget.Toast.LENGTH_LONG).show();
            } catch (JSONException e) {
                android.widget.Toast.makeText(ctx, "Not saved: " + e.getMessage(), android.widget.Toast.LENGTH_LONG).show();
            }
            close.run();
        };

        // A noted tap goes on to the game: the layer stops taking touches, the
        // same spot is tapped through Shizuku, then the layer takes them again.
        boolean[] passing = { false };
        java.util.function.Consumer<float[]> through = (p) -> {
            if (pass == null) return;
            passing[0] = true;
            lp.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
            try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { }
            pass.tap(Math.round(p[0]), Math.round(p[1]), () -> root.postDelayed(() -> {
                passing[0] = false;
                lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
                try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { } // gone already (saved)
            }, 150));
        };
        root.setOnTouchListener((v, ev) -> {
            if (ev.getActionMasked() != MotionEvent.ACTION_UP || passing[0]) return true;
            float[] p = { ev.getRawX(), ev.getRawY() };
            if (!sendPhase[0]) { before.add(p); paint.run(); through.accept(p); }
            else { after.add(p); paint.run(); through.accept(p); root.postDelayed(save, 350); }
            return true;
        });
        next.setOnClickListener(v -> { sendPhase[0] = true; paint.run(); });
        enter.setOnClickListener(v -> save.run());
        cancel.setOnClickListener(v -> close.run());
        undo.setOnClickListener(v -> {
            if (sendPhase[0]) sendPhase[0] = false;
            else if (!before.isEmpty()) before.remove(before.size() - 1);
            paint.run();
        });
        paint.run();
        wm.addView(root, lp);
    }

    private static JSONArray points(List<float[]> list) throws JSONException {
        JSONArray a = new JSONArray();
        for (float[] p : list) a.put(new JSONArray().put(Math.round(p[0])).put(Math.round(p[1])));
        return a;
    }
}
