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
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Game mode › More › ➕ Teach account: a see-through layer over the game that
 * notes the taps which switch the game to one account (after Play Games for
 * a Google account; alone for a Facebook slot). Each tap goes on to the
 * game, and the layer keeps a small picture of the screen round it first
 * (ScreenMatch), so a switch later waits for that screen before tapping.
 * 📍 Spot: the picture must be back at the same place. 🔍 Picture: it is
 * looked for anywhere (accounts that swap places) and tapped where it is.
 * 🙂 Avatar: the next tap marks your character; its square is the button's
 * picture. The name is typed at the top. Saved through GameTools.saveRecipe.
 */
final class RecipeTeach {
    private RecipeTeach() { }

    private static final class Step { int x, y; boolean find; String patch = ""; }

    static void show(Context ctx, GameTools tools, String pkg, String gameLabel, String google, String suggested) {
        WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        float density = ctx.getResources().getDisplayMetrics().density;
        List<Step> steps = new ArrayList<>();
        boolean[] find = { false }, avatarNext = { false }, busy = { false };
        String[] avatar = { "" };
        float[] avatarAt = { -1, -1 };

        FrameLayout root = new FrameLayout(ctx) {
            final Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG), num = new Paint(Paint.ANTI_ALIAS_FLAG);
            { setWillNotDraw(false); num.setColor(Color.WHITE); num.setTextAlign(Paint.Align.CENTER); num.setTextSize(13 * density); }
            @Override protected void onDraw(Canvas c) {
                int[] at = new int[2];
                getLocationOnScreen(at);
                int i = 1;
                for (Step s : steps) {
                    dot.setColor(s.find ? Color.rgb(230, 150, 40) : Color.rgb(60, 140, 255));
                    c.drawCircle(s.x - at[0], s.y - at[1], 15 * density, dot);
                    c.drawText(String.valueOf(i++), s.x - at[0], s.y - at[1] + 5 * density, num);
                }
                if (avatarAt[0] >= 0) {
                    dot.setColor(Color.rgb(40, 190, 110));
                    dot.setStyle(Paint.Style.STROKE);
                    dot.setStrokeWidth(3 * density);
                    float h = 32 * density;
                    c.drawRect(avatarAt[0] - at[0] - h, avatarAt[1] - at[1] - h, avatarAt[0] - at[0] + h, avatarAt[1] - at[1] + h, dot);
                    dot.setStyle(Paint.Style.FILL);
                }
            }
        };
        root.setBackgroundColor(Color.argb(40, 0, 0, 0));

        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = Math.round(10 * density);
        box.setPadding(pad, pad, pad, pad);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.argb(235, 8, 14, 28));
        bg.setCornerRadius(14 * density);
        bg.setStroke(Math.round(density), Color.rgb(100, 170, 255));
        box.setBackground(bg);
        EditText name = new EditText(ctx);
        name.setText(suggested);
        name.setSingleLine(true);
        name.setTextColor(Color.WHITE);
        name.setHint("Name on the button");
        box.addView(name);
        TextView say = new TextView(ctx);
        say.setTextColor(Color.rgb(205, 221, 238));
        say.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        say.setGravity(Gravity.CENTER);
        box.addView(say);
        LinearLayout row = new LinearLayout(ctx);
        row.setGravity(Gravity.CENTER);
        Button kind = new Button(ctx), face = new Button(ctx), undo = new Button(ctx), save = new Button(ctx), cancel = new Button(ctx);
        face.setText("🙂 Avatar");
        undo.setText("Undo");
        save.setText("Save");
        cancel.setText("✕");
        row.addView(kind);
        row.addView(face);
        row.addView(undo);
        row.addView(save);
        row.addView(cancel);
        box.addView(row);
        FrameLayout.LayoutParams bp = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP);
        bp.topMargin = Math.round(20 * density);
        bp.leftMargin = bp.rightMargin = Math.round(8 * density);
        root.addView(box, bp);

        Runnable paint = () -> {
            kind.setText(find[0] ? "🔍 Picture" : "📍 Spot");
            String first = google.isEmpty() ? "" : "Be in " + gameLabel + " as " + google + " already. ";
            say.setText(busy[0] ? "Reading the screen…"
                    : avatarNext[0] ? "Tap your character: its square becomes the button's picture."
                    : first + "Tap each step that switches to this account (" + steps.size() + " so far); each tap goes to the game. "
                    + (find[0] ? "🔍 the next tap's picture is looked for anywhere." : "📍 the next tap waits for the same screen at that spot."));
            undo.setEnabled(!steps.isEmpty() || !avatar[0].isEmpty());
            root.invalidate();
        };

        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                // Not focusable, so the game keeps the input focus (a passed tap that
                // opens its text box gets the real keyboard); focusable only while
                // the name is typed.
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                        | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
        if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;

        Runnable close = () -> { try { wm.removeView(root); } catch (RuntimeException ignored) { } };
        // The layer hides while the screen is read (its dim and marks must not be in the picture)
        // and lets touches through while the tap goes on to the game.
        android.view.inputmethod.InputMethodManager ime =
                (android.view.inputmethod.InputMethodManager) ctx.getSystemService(Context.INPUT_METHOD_SERVICE);
        Runnable unfocus = () -> {
            if ((lp.flags & WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0) return;
            if (ime != null) ime.hideSoftInputFromWindow(name.getWindowToken(), 0);
            name.clearFocus();
            lp.flags |= WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
            try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { }
        };
        name.setOnTouchListener((v, ev) -> {
            if (ev.getActionMasked() == MotionEvent.ACTION_DOWN && (lp.flags & WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0) {
                lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
                try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { }
                name.post(() -> { name.requestFocus(); if (ime != null) ime.showSoftInput(name, 0); });
            }
            return false;
        });
        name.setOnEditorActionListener((v, action, ev) -> { unfocus.run(); return true; });
        Runnable hide = () -> {
            unfocus.run();
            root.setVisibility(View.INVISIBLE);
            lp.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
            try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { }
        };
        Runnable showAgain = () -> {
            busy[0] = false;
            root.setVisibility(View.VISIBLE);
            lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
            try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { }
            paint.run();
        };

        root.setOnTouchListener((v, ev) -> {
            if (ev.getActionMasked() != MotionEvent.ACTION_UP || busy[0]) return true;
            int x = Math.round(ev.getRawX()), y = Math.round(ev.getRawY());
            busy[0] = true;
            paint.run();
            root.postDelayed(() -> {
                hide.run();
                root.postDelayed(() -> {
                    if (avatarNext[0]) {
                        tools.grabAvatar(x, y, Math.round(64 * density), (url) -> {
                            avatarNext[0] = false;
                            if (url.isEmpty()) Toast.makeText(ctx, "The screen could not be read (Shizuku?)", Toast.LENGTH_LONG).show();
                            else { avatar[0] = url; avatarAt[0] = x; avatarAt[1] = y; }
                            showAgain.run();
                        });
                        return;
                    }
                    tools.grabPatch(x, y, (patch) -> {
                        Step s = new Step();
                        s.x = x; s.y = y; s.find = find[0]; s.patch = patch;
                        steps.add(s);
                        if (patch.isEmpty()) Toast.makeText(ctx, "No picture of this step (screen not readable): it will tap after a pause", Toast.LENGTH_LONG).show();
                        tools.tapThrough(x, y, () -> root.postDelayed(showAgain, 250));
                    });
                }, 120); // the layer is off the screen before it is read
            }, 30);
            return true;
        });
        kind.setOnClickListener(v -> { find[0] = !find[0]; paint.run(); });
        face.setOnClickListener(v -> { avatarNext[0] = true; paint.run(); });
        undo.setOnClickListener(v -> {
            if (!steps.isEmpty()) steps.remove(steps.size() - 1);
            else { avatar[0] = ""; avatarAt[0] = avatarAt[1] = -1; }
            paint.run();
        });
        cancel.setOnClickListener(v -> { unfocus.run(); close.run(); });
        save.setOnClickListener(v -> {
            unfocus.run();
            String n = name.getText().toString().trim();
            if (n.isEmpty()) n = suggested.isEmpty() ? "Account" : suggested;
            if (steps.isEmpty() && google.isEmpty()) {
                Toast.makeText(ctx, "A Facebook slot needs its taps: tap the steps first", Toast.LENGTH_LONG).show();
                return;
            }
            try {
                JSONArray a = new JSONArray();
                for (Step s : steps) a.put(new JSONObject().put("x", s.x).put("y", s.y).put("find", s.find)
                        .put("size", GameTools.PATCH).put("scale", GameTools.SCALE).put("patch", s.patch));
                JSONObject r = new JSONObject().put("id", "r" + System.currentTimeMillis()).put("name", n)
                        .put("google", google).put("avatar", avatar[0]).put("steps", a);
                tools.saveRecipe(pkg, r);
                Toast.makeText(ctx, "Saved: " + n + " (" + steps.size() + " steps)", Toast.LENGTH_LONG).show();
            } catch (JSONException e) {
                Toast.makeText(ctx, "Not saved: " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
            close.run();
        });
        paint.run();
        wm.addView(root, lp);
    }
}
