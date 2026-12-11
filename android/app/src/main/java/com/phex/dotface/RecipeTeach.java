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
 * name is asked on 💾 (it waits for a step still being read). Saved through
 * GameTools.saveRecipe: the same name replaces that account. ⏩ Add steps
 * opens it after running an account, with its steps, to tap on from there.
 */
final class RecipeTeach {
    private RecipeTeach() { }

    private static final class Step { int x, y; boolean find; String patch = ""; }

    static void show(Context ctx, GameTools tools, String pkg, String gameLabel, String google, String suggested) {
        show(ctx, tools, pkg, gameLabel, google, suggested, null);
    }

    /** ⏩ Add steps: teach on from a taught account's last step (the switch to it just ran). */
    static void show(Context ctx, GameTools tools, String pkg, String gameLabel, JSONObject recipe) {
        show(ctx, tools, pkg, gameLabel, recipe.optString("google"), recipe.optString("name"), recipe);
    }

    private static void show(Context ctx, GameTools tools, String pkg, String gameLabel, String google, String suggested, JSONObject from) {
        WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        float density = ctx.getResources().getDisplayMetrics().density;
        List<Step> steps = new ArrayList<>();
        boolean[] find = { false }, avatarNext = { false }, busy = { false }, saveNext = { false };
        String[] avatar = { "" };
        float[] avatarAt = { -1, -1 };
        String id = from == null ? "" : from.optString("id");
        JSONArray had = from == null ? null : from.optJSONArray("steps");
        for (int i = 0; had != null && i < had.length(); i++) {
            JSONObject o = had.optJSONObject(i);
            if (o == null) continue;
            Step st = new Step();
            st.x = o.optInt("x"); st.y = o.optInt("y"); st.find = o.optBoolean("find"); st.patch = o.optString("patch");
            steps.add(st);
        }
        int kept = steps.size(); // the steps it came with: undo stops there
        if (from != null) avatar[0] = from.optString("avatar");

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
        // The name box, shown on Save. A fixed width, so the two buttons fit side by
        // side (Phex 2026-12-11: wrapped to the field, Save account was cut off), and
        // in a scroll view, so it fits above the keyboard in landscape.
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(14 * density);
        box.setPadding(pad, pad, pad, pad);
        // Dialog pattern (docs/brand.md): a panel, an emoji and a title, the field, two pills.
        box.setBackground(Brand.panel(ctx));
        box.setElevation(8 * density);
        TextView ask = new TextView(ctx);
        ask.setText("🙂  Name on the button");
        ask.setSingleLine(false);
        Brand.body(ask, Brand.INK, 20);
        ask.setTypeface(Brand.text(ctx), android.graphics.Typeface.BOLD);
        box.addView(ask);
        EditText name = new EditText(ctx);
        name.setText(suggested);
        name.setSingleLine(true);
        Brand.body(name, Brand.INK, 16);
        name.setHintTextColor(Brand.INK_MUTED);
        int fp = Math.round(12 * density);
        name.setPadding(fp, fp, fp, fp);
        name.setBackground(Brand.round(ctx, Brand.NIGHT_700, Brand.RIM_STRONG, 1.5f, 10));
        LinearLayout.LayoutParams np = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        np.topMargin = np.bottomMargin = Math.round(12 * density);
        box.addView(name, np);
        // Names already taught for this Google account (or Facebook slots): a tap
        // puts that name in, so saving replaces it (Phex 2026-12-10: two
        // characters per Google account, so each is offered, none is guessed).
        if (from == null) {
            JSONArray all = tools.recipeList(pkg);
            LinearLayout taught = new LinearLayout(ctx);
            taught.setOrientation(LinearLayout.VERTICAL); // one full-width pill each: two characters per Google account
            for (int i = 0; i < all.length(); i++) {
                JSONObject r = all.optJSONObject(i);
                if (r == null || !r.optString("google").equals(google)) continue;
                String n = r.optString("name");
                Button b = new Button(ctx);
                b.setText("↻ " + n);
                b.setAllCaps(false);
                Brand.button(b, false);
                b.setOnClickListener(v -> { name.setText(n); name.setSelection(n.length()); });
                LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                bp.bottomMargin = Math.round(6 * density);
                taught.addView(b, bp);
            }
            if (taught.getChildCount() > 0) {
                TextView again = new TextView(ctx);
                again.setText("Taught already: tap one to replace it, or type a new name");
                Brand.body(again, Brand.INK_MUTED, 13);
                box.addView(again, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
                LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                tp.topMargin = Math.round(6 * density);
                tp.bottomMargin = Math.round(12 * density);
                box.addView(taught, tp);
            }
        }
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        Button back = new Button(ctx), ok = new Button(ctx);
        back.setText("Not now");
        ok.setText("Save account");
        Brand.button(back, false);
        Brand.button(ok, true);
        // Two equal halves of the box's width: both always show.
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1);
        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1);
        gap.leftMargin = Math.round(8 * density);
        row.addView(back, half);
        row.addView(ok, gap);
        box.addView(row, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        box.setClickable(true); // a tap on it is no step
        android.widget.ScrollView dialog = new android.widget.ScrollView(ctx);
        dialog.setFillViewport(false);
        dialog.setClipToPadding(false);
        int edge = Math.round(16 * density);
        dialog.setPadding(edge, edge, edge, edge);
        dialog.addView(box, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT));
        dialog.setVisibility(View.GONE);
        int boxW = Math.min(Math.round(400 * density), ctx.getResources().getDisplayMetrics().widthPixels);
        root.addView(dialog, new FrameLayout.LayoutParams(boxW, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.CENTER_HORIZONTAL));

        Runnable paint = () -> {
            kind.setText(find[0] ? "🔍" : "📍");
            pill.lit(face, avatarNext[0]);
            pill.count(steps.size());
            // The steps switch TO this account, so teaching starts on another one: the
            // game will not switch to the account it is on (Phex 2026-12-11).
            String first = "Start on another account in " + gameLabel
                    + (google.isEmpty() ? "" : " (signed in with " + google + ")") + ": the steps switch from there to this one. ";
            pill.hint(busy[0] ? (saveNext[0] ? "Reading the screen, then saving…" : "Reading the screen…")
                    : avatarNext[0] ? "Tap your character: its square becomes the button's picture."
                    : (kept > 0 ? "Its " + kept + " steps ran. Tap the steps that come next. " : first) + "Tap each step that switches to this account; each tap goes to the game. "
                    + (find[0] ? "🔍 the next tap's picture is looked for anywhere (accounts that swap places)."
                            : "📍 the next tap waits for the same screen at that spot. Tap 📍 for 🔍.")
                    + " Drag ⋮ to move this bar; tap the number for this help.");
            pill.enable(undo, steps.size() > kept || (kept == 0 && !avatar[0].isEmpty()));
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
        lp.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE; // the name box stays above the keyboard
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
            dialog.setVisibility(View.VISIBLE);
            pill.visible(false);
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
            if (saveNext[0]) { saveNext[0] = false; save.performClick(); } // 💾 was pressed while a step was read
        };

        root.setOnTouchListener((v, ev) -> {
            if (ev.getActionMasked() != MotionEvent.ACTION_UP || busy[0] || dialog.getVisibility() == View.VISIBLE) return true;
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
            if (steps.size() > kept) steps.remove(steps.size() - 1);
            else if (kept == 0) { avatar[0] = ""; avatarAt[0] = avatarAt[1] = -1; }
            paint.run();
        });
        cancel.setOnClickListener(v -> { unfocus.run(); close.run(); });
        back.setOnClickListener(v -> { unfocus.run(); dialog.setVisibility(View.GONE); pill.visible(true); });
        save.setOnClickListener(v -> {
            if (busy[0]) { saveNext[0] = true; paint.run(); return; } // the last tap is still being read: save after it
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
                JSONObject r = new JSONObject().put("id", id.isEmpty() ? "r" + System.currentTimeMillis() : id).put("name", n)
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
