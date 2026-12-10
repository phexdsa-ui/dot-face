package com.phex.dotface;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.os.Build;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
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
 * picture. The controls are a small pill you drag aside (TeachPill); the
 * name is asked on 💾. Saved through GameTools.saveRecipe.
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
            { setWillNotDraw(false); num.setColor(Brand.ON_DOT); num.setTypeface(Brand.display(ctx)); num.setTextAlign(Paint.Align.CENTER); num.setTextSize(13 * density); }
            @Override protected void onDraw(Canvas c) {
                int[] at = new int[2];
                getLocationOnScreen(at);
                int i = 1;
                for (Step s : steps) {
                    dot.setColor(s.find ? Brand.MOOD_AMBER : Brand.DOT);
                    c.drawCircle(s.x - at[0], s.y - at[1], 15 * density, dot);
                    c.drawText(String.valueOf(i++), s.x - at[0], s.y - at[1] + 5 * density, num);
                }
                if (avatarAt[0] >= 0) {
                    dot.setColor(Brand.MOOD_MINT);
                    dot.setStyle(Paint.Style.STROKE);
                    dot.setStrokeWidth(3 * density);
                    float h = 32 * density;
                    c.drawRect(avatarAt[0] - at[0] - h, avatarAt[1] - at[1] - h, avatarAt[0] - at[0] + h, avatarAt[1] - at[1] + h, dot);
                    dot.setStyle(Paint.Style.FILL);
                }
            }
        };
        root.setBackgroundColor(Color.argb(40, 0, 0, 0));

        // The controls: a small pill you drag out of the way (TeachPill); the name is asked on Save.
        TeachPill pill = new TeachPill(ctx, root);
        TextView kind = pill.button("📍", "Spot or picture: how the next tap finds its screen", null);
        TextView face = pill.button("🙂", "Avatar: the next tap marks your character", null);
        TextView undo = pill.button("↶", "Undo", null);
        TextView save = pill.button("💾", "Save", null);
        TextView cancel = pill.button("✕", "Cancel", null);
        // The name box, shown on Save.
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(14 * density);
        box.setPadding(pad, pad, pad, pad);
        // Dialog pattern (docs/brand.md): a panel, an emoji and a title, the field, two pills.
        box.setBackground(Brand.panel(ctx));
        box.setElevation(8 * density);
        TextView ask = new TextView(ctx);
        ask.setText("🙂  Name on the button");
        Brand.body(ask, Brand.INK, 20);
        ask.setTypeface(Brand.text(ctx), android.graphics.Typeface.BOLD);
        box.addView(ask);
        EditText name = new EditText(ctx);
        name.setText(suggested);
        name.setSingleLine(true);
        Brand.body(name, Brand.INK, 16);
        name.setHintTextColor(Brand.INK_MUTED);
        name.setMinWidth(Math.round(240 * density));
        int fp = Math.round(12 * density);
        name.setPadding(fp, fp, fp, fp);
        name.setBackground(Brand.round(ctx, Brand.NIGHT_700, Brand.RIM_STRONG, 1.5f, 10));
        LinearLayout.LayoutParams np = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        np.topMargin = np.bottomMargin = Math.round(12 * density);
        box.addView(name, np);
        LinearLayout row = new LinearLayout(ctx);
        row.setGravity(Gravity.END);
        Button back = new Button(ctx), ok = new Button(ctx);
        back.setText("Not now");
        ok.setText("Save account");
        Brand.button(back, false);
        Brand.button(ok, true);
        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        gap.leftMargin = Math.round(8 * density);
        row.addView(back);
        row.addView(ok, gap);
        box.addView(row);
        box.setVisibility(View.GONE);
        box.setClickable(true); // a tap on it is no step
        root.addView(box, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        Runnable paint = () -> {
            kind.setText(find[0] ? "🔍" : "📍");
            pill.lit(face, avatarNext[0]);
            pill.count(steps.size());
            String first = google.isEmpty() ? "" : "Be in " + gameLabel + " as " + google + " already. ";
            pill.hint(busy[0] ? "Reading the screen…"
                    : avatarNext[0] ? "Tap your character: its square becomes the button's picture."
                    : first + "Tap each step that switches to this account; each tap goes to the game. "
                    + (find[0] ? "🔍 the next tap's picture is looked for anywhere (accounts that swap places)."
                            : "📍 the next tap waits for the same screen at that spot. Tap 📍 for 🔍.")
                    + " Drag ⋮ to move this bar; tap the number for this help.");
            pill.enable(undo, !steps.isEmpty() || !avatar[0].isEmpty());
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
        Runnable askName = () -> {
            box.setVisibility(View.VISIBLE);
            lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
            try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { }
            name.post(() -> { name.requestFocus(); name.selectAll(); if (ime != null) ime.showSoftInput(name, 0); });
        };
        name.setOnTouchListener((v, ev) -> {
            if (ev.getActionMasked() == MotionEvent.ACTION_DOWN && (lp.flags & WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0) {
                lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
                try { wm.updateViewLayout(root, lp); } catch (RuntimeException ignored) { }
                name.post(() -> { name.requestFocus(); if (ime != null) ime.showSoftInput(name, 0); });
            }
            return false;
        });
        name.setOnEditorActionListener((v, action, ev) -> { ok.performClick(); return true; });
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
            if (ev.getActionMasked() != MotionEvent.ACTION_UP || busy[0] || box.getVisibility() == View.VISIBLE) return true;
            int x = Math.round(ev.getRawX()), y = Math.round(ev.getRawY());
            busy[0] = true;
            paint.run();
            root.postDelayed(() -> {
                hide.run();
                root.postDelayed(() -> {
                    if (avatarNext[0]) {
                        tools.grabAvatar(x, y, Math.round(64 * density), (url) -> {
                            avatarNext[0] = false;
                            if (url.isEmpty()) BrandToast.show(ctx, "The screen could not be read (Shizuku?)", Brand.BAD);
                            else { avatar[0] = url; avatarAt[0] = x; avatarAt[1] = y; }
                            showAgain.run();
                        });
                        return;
                    }
                    tools.grabPatch(x, y, (patch) -> {
                        Step s = new Step();
                        s.x = x; s.y = y; s.find = find[0]; s.patch = patch;
                        steps.add(s);
                        if (patch.isEmpty()) BrandToast.show(ctx, "No picture of this step (screen not readable): it will tap after a pause", Brand.MOOD_AMBER);
                        tools.tapThrough(x, y, () -> root.postDelayed(showAgain, 250));
                    });
                }, 120); // the layer is off the screen before it is read
            }, 30);
            return true;
        });
        kind.setOnClickListener(v -> { find[0] = !find[0]; paint.run(); pill.showHint(); });
        face.setOnClickListener(v -> { avatarNext[0] = !avatarNext[0]; paint.run(); pill.showHint(); });
        undo.setOnClickListener(v -> {
            if (!steps.isEmpty()) steps.remove(steps.size() - 1);
            else { avatar[0] = ""; avatarAt[0] = avatarAt[1] = -1; }
            paint.run();
        });
        cancel.setOnClickListener(v -> { unfocus.run(); close.run(); });
        back.setOnClickListener(v -> { unfocus.run(); box.setVisibility(View.GONE); });
        save.setOnClickListener(v -> {
            if (steps.isEmpty() && google.isEmpty()) {
                BrandToast.show(ctx, "A Facebook slot needs its taps: tap the steps first", Brand.MOOD_AMBER);
                return;
            }
            askName.run();
        });
        ok.setOnClickListener(v -> {
            unfocus.run();
            String n = name.getText().toString().trim();
            if (n.isEmpty()) n = suggested.isEmpty() ? "Account" : suggested;
            try {
                JSONArray a = new JSONArray();
                for (Step s : steps) a.put(new JSONObject().put("x", s.x).put("y", s.y).put("find", s.find)
                        .put("size", GameTools.PATCH).put("scale", GameTools.SCALE).put("patch", s.patch));
                JSONObject r = new JSONObject().put("id", "r" + System.currentTimeMillis()).put("name", n)
                        .put("google", google).put("avatar", avatar[0]).put("steps", a);
                tools.saveRecipe(pkg, r);
                BrandToast.show(ctx, "Saved: " + n + " (" + steps.size() + " steps)", Brand.MOOD_MINT);
            } catch (JSONException e) {
                BrandToast.show(ctx, "Not saved: " + e.getMessage(), Brand.BAD);
            }
            close.run();
        });
        paint.run();
        wm.addView(root, lp);
        root.post(pill::showHint); // the explanation once, then it folds away
    }
}
