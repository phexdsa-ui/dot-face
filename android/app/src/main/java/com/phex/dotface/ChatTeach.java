package com.phex.dotface;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.os.Build;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Game mode › Say › 📍 Taps: shows the game through a see-through layer and
 * notes where you tap, once per game: first what opens the chat box (one or
 * more taps, in order), then ✏️ where the text is typed (a sample word goes
 * in, so the game's own bar shows OK: Phex 2026-12-10, Infinite Galaxy), then
 * the steps after it (taps such as OK, ⌨️ the Enter key), then 🏁 and the
 * last tap (Send): noted but not passed on, so the sample is never sent. 💾
 * saves without a last tap (games that send on OK). Say then does those
 * taps itself around the typing (GameTools.say). Each tap is noted and then
 * passed on to the game (Phex: "hard to find the next spot" otherwise): the
 * layer lets touches through for a moment while Shizuku taps the same spot.
 * The controls are a small pill you drag aside (TeachPill).
 * Kept in Prefs as chatTaps.<game>: {"before": [[x, y], ...], "after": [[x, y] or "enter", ...]}
 * in screen pixels.
 */
final class ChatTeach {
    private ChatTeach() { }

    /**
     * Passes what was noted on to the game: a tap (GameTools.tapThrough) or a
     * shell command (GameTools.shellThrough: ✏️'s sample word, ⌨️'s Enter), then runs done.
     */
    interface Pass {
        void tap(int x, int y, Runnable done);
        void shell(String cmd, Runnable done);
    }

    /** Teaching steps: taps before the text, steps after it (taps, Enter), the last tap (not passed on). */
    static final int BEFORE = 0, AFTER = 1, LAST = 2;

    static void show(Context ctx, String game, String label) { show(ctx, game, label, null); }

    static void show(Context ctx, String game, String label, Pass pass) {
        WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        Prefs prefs = new Prefs(ctx);
        List<float[]> before = new ArrayList<>(), after = new ArrayList<>();
        int[] phase = { BEFORE };
        float density = ctx.getResources().getDisplayMetrics().density;

        FrameLayout root = new FrameLayout(ctx) {
            final Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG), num = new Paint(Paint.ANTI_ALIAS_FLAG);
            { setWillNotDraw(false); num.setColor(Brand.ON_DOT); num.setTypeface(Brand.display(ctx)); num.setTextAlign(Paint.Align.CENTER); num.setTextSize(14 * density); }
            @Override protected void onDraw(Canvas c) {
                int[] at = new int[2];
                getLocationOnScreen(at);
                int i = 1;
                for (float[] p : before) mark(c, p[0] - at[0], p[1] - at[1], Brand.DOT, String.valueOf(i++));
                for (float[] p : after) if (p.length == 2) mark(c, p[0] - at[0], p[1] - at[1], Brand.MOOD_MINT, "➤");
            }
            void mark(Canvas c, float x, float y, int color, String text) {
                dot.setColor(color);
                c.drawCircle(x, y, 16 * density, dot);
                c.drawText(text, x, y + 5 * density, num);
            }
        };
        root.setBackgroundColor(Color.argb(70, 0, 0, 0));

        // The controls: a small pill you drag out of the way (TeachPill).
        TeachPill pill = new TeachPill(ctx, root);
        TextView undo = pill.button("↶", "Undo", null);
        TextView type = pill.button("✏️", "Text goes here", null);
        TextView key = pill.button("⌨️", "Keyboard OK (Enter key)", null);
        TextView last = pill.button("🏁", "Next tap is the last one (Send)", null);
        TextView done = pill.button("💾", "Save", null);
        TextView cancel = pill.button("✕", "Cancel", null);

        Runnable paint = () -> {
            pill.count(phase[0] == BEFORE ? before.size() : after.size());
            pill.hint(hint(phase[0], label, pass != null));
            type.setVisibility(phase[0] == BEFORE ? View.VISIBLE : View.GONE);
            key.setVisibility(phase[0] == AFTER ? View.VISIBLE : View.GONE);
            last.setVisibility(phase[0] == AFTER ? View.VISIBLE : View.GONE);
            done.setVisibility(phase[0] == AFTER ? View.VISIBLE : View.GONE);
            pill.enable(undo, !before.isEmpty() || phase[0] != BEFORE);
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
                BrandToast.show(ctx, saved(before.size(), after.size()), Brand.MOOD_MINT);
            } catch (JSONException e) {
                BrandToast.show(ctx, "Not saved: " + e.getMessage(), Brand.BAD);
            }
            close.run();
        };

        // A noted tap goes on to the game: the layer stops taking touches, the
        // same spot is tapped through Shizuku, then the layer takes them again.
        boolean[] passing = { false };
        Runnable shut = () -> {
            passing[0] = true;
            lp.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
            try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { }
        };
        Runnable open = () -> root.postDelayed(() -> {
            passing[0] = false;
            lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
            try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { } // gone already (saved)
        }, 150);
        java.util.function.Consumer<float[]> through = (p) -> {
            if (pass == null) return;
            shut.run();
            pass.tap(Math.round(p[0]), Math.round(p[1]), open);
        };
        java.util.function.Consumer<String> shell = (cmd) -> {
            if (pass == null) return;
            shut.run();
            pass.shell(cmd, open);
        };
        root.setOnTouchListener((v, ev) -> {
            if (ev.getActionMasked() != MotionEvent.ACTION_UP || passing[0]) return true;
            float[] p = { ev.getRawX(), ev.getRawY() };
            if (phase[0] == BEFORE) { before.add(p); paint.run(); through.accept(p); }
            else if (phase[0] == AFTER) { after.add(p); paint.run(); through.accept(p); }
            else { after.add(p); paint.run(); root.postDelayed(save, 350); } // the last tap (Send): not passed on
            return true;
        });
        type.setOnClickListener(v -> {
            phase[0] = AFTER;
            paint.run();
            pill.showHint();
            shell.accept(ChatSay.command(ChatSay.SAMPLE, new int[0][], new int[0][], false));
        });
        key.setOnClickListener(v -> { after.add(new float[] { -1 }); paint.run(); shell.accept(ChatSay.KEY_ENTER); });
        last.setOnClickListener(v -> { phase[0] = LAST; paint.run(); pill.showHint(); });
        done.setOnClickListener(v -> save.run());
        cancel.setOnClickListener(v -> close.run());
        undo.setOnClickListener(v -> {
            if (phase[0] == LAST) phase[0] = AFTER;
            else if (phase[0] == AFTER && !after.isEmpty()) after.remove(after.size() - 1);
            else if (phase[0] == AFTER) phase[0] = BEFORE;
            else if (!before.isEmpty()) before.remove(before.size() - 1);
            paint.run();
        });
        paint.run();
        wm.addView(root, lp);
        root.post(pill::showHint); // the explanation once, then it folds away
    }

    private static JSONArray points(List<float[]> list) throws JSONException {
        JSONArray a = new JSONArray();
        for (float[] p : list) {
            if (p.length == 1) a.put("enter");
            else a.put(new JSONArray().put(Math.round(p[0])).put(Math.round(p[1])));
        }
        return a;
    }

    /** The pill's explanation for a teaching phase. */
    static String hint(int phase, String label, boolean passes) {
        if (phase == BEFORE) {
            return "Tap what opens the chat box in " + label + " and its text field, in order. Then ✏️: "
                    + "the text goes here" + (passes ? " (a sample word is typed)." : ".")
                    + (passes ? " Each tap also goes to the game." : " The game gets no taps while this is open.")
                    + " Drag ⋮ to move this bar; tap the number for this help.";
        }
        if (phase == AFTER) {
            return "Now tap what comes after the typing, such as OK. ⌨️ = the keyboard's OK / Done. "
                    + "Then 🏁 and tap Send, or 💾 if it already sent.";
        }
        return "Tap Send. It is noted, not pressed, so the sample is not sent.";
    }

    /** The toast after saving. */
    static String saved(int before, int after) {
        return "Saved: Say now taps " + before + " time(s), types, then "
                + (after == 0 ? "Enter" : after == 1 ? "taps Send" : "does " + after + " steps");
    }
}
