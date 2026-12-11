package com.phex.dotface;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.PixelFormat;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The IG event's steps in Infinite Galaxy (Phex 2026-12-11), asked for on
 * the event page (ig/event.html, IgEventActivity):
 *   create  Alliance › the group icon on the Alliance Wall › topic › Confirm
 *           Create, once per thread name (all members stay ticked).
 *   read    Mail › Commander › the signup thread, from its top (System's
 *           invite) down: every post's name and text copied with the game's
 *           own Copy (long press), so names in any script come out exact.
 *   post    Mail › Commander › the Assignment thread: each order pasted into
 *           "Tap to chat" and sent; every tenth one checked on screen.
 * Every button is found by its word on screen (IgOcr, IgScreen), never by a
 * saved spot, so it works on other phones too; every step waits for the
 * screen it expects and stops with what went wrong. The floater hides while
 * it runs; a small pill says what is happening, and a tap on it stops.
 * Phone only (Shizuku, the game): IgScreenTest checks the screen reading.
 */
final class IgRun {
    private static final String TAG = "PointellaIg";
    private static final int PASTE = 279, ENTER = 66, BACK = 4;
    private static final int MAX_SCREENS = 90;
    private static final Pattern NUMBER = Pattern.compile("\\d{4,}");

    interface Host {
        /** The floater out of the way (true) or back (false). */
        void hideFloater(boolean hide);
        /** The job ended: the result JSON is saved; show the event page again. */
        void done(String result);
    }

    /** A tap on the pill. */
    static final class Stopped extends Exception { Stopped() { super("Stopped"); } }

    private final Context ctx;
    private final GameTools tools;
    private final Host host;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final WindowManager wm;
    private volatile boolean stop;
    private volatile Thread worker;
    private View pill;
    private TextView pillText;
    private volatile int[] pillBox; // where the pill is on screen: l, t, r, b

    IgRun(Context ctx, GameTools tools, Host host) {
        this.ctx = ctx;
        this.tools = tools;
        this.host = host;
        this.wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
    }

    boolean busy() { return worker != null; }

    /** Starts a job; "" when it started, else why not. */
    String start(String json) {
        if (busy()) return "Already running";
        JSONObject job;
        try { job = new JSONObject(json); } catch (JSONException e) { return "Bad job"; }
        if (!"ready".equals(tools.state())) return "Shizuku is not ready: tap Shizuku in Switcher";
        stop = false;
        Thread t = new Thread(() -> runJob(job), "ig-event");
        worker = t;
        main.post(() -> { host.hideFloater(true); showPill(); });
        t.start();
        return "";
    }

    void stop() { stop = true; }

    private void runJob(JSONObject job) {
        JSONObject out = new JSONObject();
        String kind = job.optString("job");
        try {
            out.put("job", kind);
            Thread.sleep(1200); // the event page steps aside, the game is in front
            switch (kind) {
                case "create": create(job, out); break;
                case "read": read(job, out); break;
                case "post": post(job, out); break;
                default: throw new IllegalArgumentException("Unknown job " + kind);
            }
            out.put("ok", true);
        } catch (Throwable e) {
            Log.w(TAG, kind, e);
            try {
                out.put("ok", false).put("error", e instanceof Stopped ? "Stopped" : String.valueOf(e.getMessage()));
            } catch (JSONException ignored) { }
        }
        try { out.put("at", System.currentTimeMillis()); } catch (JSONException ignored) { }
        new Prefs(ctx).igLast(out.toString());
        worker = null;
        main.post(() -> {
            hidePill();
            host.hideFloater(false);
            host.done(out.toString());
        });
    }

    // ---------- the jobs ----------

    private void create(JSONObject job, JSONObject out) throws Exception {
        JSONArray names = job.getJSONArray("names");
        JSONArray made = new JSONArray();
        out.put("made", made);
        for (int i = 0; i < names.length(); i++) {
            String topic = names.getString(i);
            say("Creating " + topic + " (" + (i + 1) + "/" + names.length() + ")");
            toMain();
            tapWord("Alliance", 8000);
            IgScreen s = waitFor(x -> x.has("Alliance Wall"), 6000, null);
            if (s == null) { // another tab of the Alliance page is open
                tapWord("Main Page", 4000);
                s = waitFor(x -> x.has("Alliance Wall"), 6000, "The Alliance page did not open");
            }
            int[] icon = IgScreen.groupIcon(s.find("Alliance Wall"));
            tap(icon[0], icon[1]);
            IgScreen dialog = waitFor(x -> x.has("Confirm Create"), 4000, null);
            if (dialog == null) { // the icon is not where it was on Phex's phone: the player taps it once
                say("Tap the group icon on the Alliance Wall");
                dialog = waitFor(x -> x.has("Confirm Create"), 30_000, "The Group Chat window did not open");
            }
            IgScreen.Line field = dialog.find("Please input the topic"), label = dialog.find("Chat Topic");
            if (field != null) tap(field.cx(), field.cy());
            else if (label != null) tap(label.r + label.h() * 4, label.cy()); // the field is right of its label
            else throw new IllegalStateException("No topic field in Group Chat");
            Thread.sleep(700);
            shell("input text " + topic);
            Thread.sleep(400);
            key(ENTER); // the game's own text bar takes it with OK
            Thread.sleep(800);
            IgScreen typed = waitFor(x -> x.has("Confirm Create"), 5000, "The Group Chat window closed while typing");
            if (!IgScreen.norm(join(typed)).contains(IgScreen.norm(topic))) throw new IllegalStateException("The topic did not go in: " + topic);
            tapWord("Confirm Create", 3000);
            waitFor(x -> !x.has("Confirm Create"), 8000, "Confirm Create did not go through");
            made.put(topic);
            Thread.sleep(1000);
        }
        toMain();
    }

    private void read(JSONObject job, JSONObject out) throws Exception {
        out.put("active", readThread(job.getString("active")));
        out.put("passive", readThread(job.getString("passive")));
        toMain();
    }

    private void post(JSONObject job, JSONObject out) throws Exception {
        JSONObject threads = job.getJSONObject("threads");
        JSONObject sent = new JSONObject().put("active", 0).put("passive", 0);
        out.put("sent", sent);
        for (String kind : new String[] { "active", "passive" }) {
            JSONArray orders = job.optJSONArray(kind);
            if (orders == null || orders.length() == 0) continue;
            String name = threads.getString(kind);
            Mail mail = openThread(name);
            toTop(mail, name);
            IgScreen s = shot();
            IgScreen.Line box = s.find("Tap to chat"), send = s.find("Send");
            if (box == null || send == null) throw new IllegalStateException("No chat box in " + name);
            for (int i = 0; i < orders.length(); i++) {
                String text = orders.getString(i);
                say("Posting " + (i + 1) + "/" + orders.length() + " in " + name);
                tap(box.cx(), box.cy());
                Thread.sleep(600);
                setClip(text);
                key(PASTE);
                Thread.sleep(500);
                key(ENTER);
                Thread.sleep(500);
                tap(send.cx(), send.cy());
                Thread.sleep(1800);
                sent.put(kind, i + 1);
                if ((i + 1) % 10 == 0 || i == orders.length() - 1) {
                    Matcher m = NUMBER.matcher(text);
                    String mark = null;
                    while (m.find()) mark = m.group();
                    if (mark != null) {
                        final String want = mark;
                        if (waitFor(x -> join(x).contains(want), 4000, null) == null)
                            throw new IllegalStateException("Order " + (i + 1) + " in " + name + " did not show up");
                    }
                }
            }
        }
        toMain();
    }

    // ---------- Mail ----------

    /** Where Mail's parts are, from its words: the thread list on the left, the messages on the right. */
    private static final class Mail {
        int listX, x0, y0, x1, y1;
    }

    private Mail mail(IgScreen s) {
        IgScreen.Line del = s.find("Delete All Read"), box = s.find("Tap to chat"), tab = s.find("Commander");
        Mail m = new Mail();
        m.x0 = del != null ? del.l - del.h() : s.width * 3 / 10;
        m.listX = Math.max(1, m.x0 - del.h() * 2);
        m.x1 = s.width;
        m.y0 = tab != null ? tab.b + tab.h() / 2 : s.height / 8;
        m.y1 = box != null ? box.t - box.h() / 2 : s.height * 3 / 4;
        return m;
    }

    private Mail openThread(String name) throws Exception {
        say("Opening " + name);
        IgScreen s = shot();
        if (!s.has("Delete All Read")) {
            toMain();
            tapWord("Mail", 8000);
            s = waitFor(x -> x.has("Delete All Read"), 10_000, "Mail did not open");
        }
        IgScreen.Line tab = s.find("Commander");
        if (tab != null) { tap(tab.cx(), tab.cy()); Thread.sleep(800); s = shot(); }
        Mail m = mail(s);
        int lx = m.listX / 2, top = m.y0 + (m.y1 - m.y0) / 6, low = m.y1 - (m.y1 - m.y0) / 6;
        for (int i = 0; i < 4; i++) swipe(lx, top, lx, low, 300); // the list's top: the newest threads
        Thread.sleep(600);
        IgScreen before = null;
        for (int i = 0; i < 15; i++) {
            s = shot();
            IgScreen.Line row = s.thread(name, m.listX);
            if (row != null) {
                tap(row.cx(), row.cy());
                Thread.sleep(1200);
                return mail(shot());
            }
            if (IgScreen.same(before, s, 0, m.y0, m.listX, m.y1)) break;
            before = s;
            swipe(lx, low, lx, top, 800);
            Thread.sleep(700);
        }
        throw new IllegalStateException(name + " is not in Mail › Commander");
    }

    /** Scrolls the thread to its first message and checks it is the right one. */
    private void toTop(Mail m, String name) throws Exception {
        int x = (m.x0 + m.x1) / 2;
        IgScreen before = null;
        for (int i = 0; i < MAX_SCREENS; i++) {
            IgScreen s = shot();
            if (s.atTop()) {
                if (!s.showsChat(name)) throw new IllegalStateException("This is not " + name);
                return;
            }
            if (IgScreen.same(before, s, m.x0, m.y0, m.x1, m.y1)) break;
            before = s;
            swipe(x, m.y0 + (m.y1 - m.y0) / 8, x, m.y1 - (m.y1 - m.y0) / 8, 250);
            Thread.sleep(250);
        }
        throw new IllegalStateException("Could not find the start of " + name);
    }

    private JSONArray readThread(String name) throws Exception {
        Mail m = openThread(name);
        say("Going to the first post of " + name);
        toTop(m, name);
        JSONArray posts = new JSONArray();
        Set<String> seen = new HashSet<>();
        int x = (m.x0 + m.x1) / 2;
        IgScreen s = shot();
        for (int i = 0; i < MAX_SCREENS; i++) {
            for (IgScreen.Post p : s.posts(m.x0, m.y0, m.x1, m.y1)) {
                if (!seen.add(p.key())) continue;
                say("Reading " + name + ": " + (posts.length() + 1));
                String body = copy(p.body), who = copy(p.name);
                posts.put(new JSONObject()
                        .put("name", who != null ? who : p.name.text)
                        .put("text", body != null ? body : p.body.text)
                        .put("copied", who != null && body != null));
            }
            // About two thirds of the area up: the next posts, with a little overlap.
            swipe(x, m.y1 - (m.y1 - m.y0) / 6, x, m.y1 - (m.y1 - m.y0) * 5 / 6, 900);
            Thread.sleep(800);
            IgScreen next = shot();
            if (IgScreen.same(s, next, m.x0, m.y0, m.x1, m.y1)) break; // the last post
            s = next;
        }
        return posts;
    }

    /** The line's text through the game's own Copy (long press): exact, any script. null if it did not work. */
    private String copy(IgScreen.Line line) throws Exception {
        String mark = "pointella-" + System.nanoTime();
        setClip(mark);
        shell("input swipe " + line.cx() + " " + line.cy() + " " + line.cx() + " " + line.cy() + " 900");
        IgScreen s = waitFor(x -> x.find("Copy") != null, 2500, null);
        if (s == null) return null;
        IgScreen.Line c = s.find("Copy");
        tap(c.cx(), c.cy());
        Thread.sleep(300);
        String got = readClip();
        return got == null || got.equals(mark) || got.trim().isEmpty() ? null : got.trim();
    }

    // ---------- the game's main screen ----------

    /** Back until the main screen's bottom bar (Mail, Alliance) shows. */
    private void toMain() throws Exception {
        for (int i = 0; i < 6; i++) {
            IgScreen s = shot();
            if (s.has("Mail") && s.has("Alliance") && s.has("Depot")) return;
            key(BACK);
            Thread.sleep(900);
        }
        throw new IllegalStateException("Could not get back to the game's main screen");
    }

    // ---------- the screen, taps, keys ----------

    /** The screen, without our own pill's words (it is in the screenshot too). */
    private IgScreen shot() throws Exception {
        check();
        IgScreen s = IgOcr.read(tools.screenJpeg());
        int[] p = pillBox;
        if (p != null) s.lines.removeIf(l -> l.cx() >= p[0] && l.cx() <= p[2] && l.cy() >= p[1] && l.cy() <= p[3]);
        return s;
    }

    /** Waits for a screen; null after ms when fail is null, else it stops with fail. */
    private IgScreen waitFor(Predicate<IgScreen> ok, long ms, String fail) throws Exception {
        long end = System.currentTimeMillis() + ms;
        do {
            IgScreen s = shot();
            if (ok.test(s)) return s;
            Thread.sleep(400);
        } while (System.currentTimeMillis() < end);
        if (fail != null) throw new IllegalStateException(fail);
        return null;
    }

    private void tapWord(String word, long ms) throws Exception {
        IgScreen s = waitFor(x -> x.has(word), ms, "No \"" + word + "\" on screen");
        IgScreen.Line ln = s.find(word);
        tap(ln.cx(), ln.cy());
        Thread.sleep(700);
    }

    private static String join(IgScreen s) {
        StringBuilder b = new StringBuilder();
        for (IgScreen.Line l : s.lines) b.append(l.text).append(' ');
        return b.toString();
    }

    private void tap(int x, int y) throws Exception { shell("input tap " + x + " " + y); }
    private void swipe(int x1, int y1, int x2, int y2, int ms) throws Exception {
        shell("input swipe " + x1 + " " + y1 + " " + x2 + " " + y2 + " " + ms);
    }
    private void key(int code) throws Exception { shell("input keyevent " + code); }

    private void shell(String cmd) throws Exception {
        check();
        String[] r = tools.shellRun(cmd);
        if (!"0".equals(r[0].trim())) throw new IllegalStateException("The phone refused: " + cmd);
    }

    private void check() throws Stopped {
        if (stop || Thread.currentThread().isInterrupted()) throw new Stopped();
    }

    // ---------- clipboard ----------

    private void setClip(String text) throws Exception {
        onMain(() -> {
            ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Pointella", text));
            return null;
        });
    }

    /**
     * What the game copied. Android lets only the app in front read the
     * clipboard, so a tiny focusable window of ours takes the focus for a
     * moment (not touchable: the game keeps every touch).
     */
    private String readClip() throws Exception {
        CountDownLatch focused = new CountDownLatch(1);
        AtomicReference<View> holder = new AtomicReference<>();
        onMain(() -> {
            View v = new View(ctx) {
                @Override public void onWindowFocusChanged(boolean has) {
                    super.onWindowFocusChanged(has);
                    if (has) focused.countDown();
                }
            };
            WindowManager.LayoutParams p = new WindowManager.LayoutParams(1, 1,
                    WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                    PixelFormat.TRANSLUCENT);
            p.gravity = Gravity.TOP | Gravity.START;
            wm.addView(v, p);
            holder.set(v);
            return null;
        });
        try {
            focused.await(800, TimeUnit.MILLISECONDS);
            return onMain(() -> {
                ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
                ClipData clip = cm == null ? null : cm.getPrimaryClip();
                if (clip == null || clip.getItemCount() == 0) return null;
                CharSequence t = clip.getItemAt(0).coerceToText(ctx);
                return t == null ? null : t.toString();
            });
        } finally {
            onMain(() -> { View v = holder.get(); if (v != null) wm.removeView(v); return null; });
        }
    }

    private interface Call<T> { T call() throws Exception; }

    private <T> T onMain(Call<T> c) throws Exception {
        AtomicReference<T> out = new AtomicReference<>();
        AtomicReference<Exception> err = new AtomicReference<>();
        CountDownLatch l = new CountDownLatch(1);
        main.post(() -> {
            try { out.set(c.call()); } catch (Exception e) { err.set(e); } finally { l.countDown(); }
        });
        if (!l.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("The app did not answer");
        if (err.get() != null) throw err.get();
        return out.get();
    }

    // ---------- the pill: what is happening, tap to stop ----------

    private void say(String text) {
        Log.i(TAG, text);
        main.post(() -> { if (pillText != null) pillText.setText(text + "   ✕"); });
    }

    private void showPill() {
        if (pill != null) return;
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        int pad = Brand.dp(ctx, 10);
        row.setPadding(pad, pad / 2, pad, pad / 2);
        row.setBackground(Brand.round(ctx, Brand.glass(240), Brand.RIM, 1, 999));
        TextView dot = new TextView(ctx);
        dot.setText("●  ");
        dot.setTextColor(Brand.MOOD_SKY);
        TextView t = new TextView(ctx);
        Brand.body(t, Brand.INK, 13);
        t.setMaxWidth(Brand.dp(ctx, 260));
        t.setSingleLine(true);
        t.setText("Starting   ✕");
        row.addView(dot);
        row.addView(t);
        row.setOnClickListener(v -> { stop = true; t.setText("Stopping…"); });
        row.addOnLayoutChangeListener((v, l, top, r, b, ol, ot, or, ob) -> {
            int[] at = new int[2];
            v.getLocationOnScreen(at);
            pillBox = new int[] { at[0], at[1], at[0] + v.getWidth(), at[1] + v.getHeight() };
        });
        WindowManager.LayoutParams p = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT);
        // Top left: the game's panels start below and right of it.
        p.gravity = Gravity.TOP | Gravity.START;
        p.x = Brand.dp(ctx, 4);
        p.y = Brand.dp(ctx, 2);
        try {
            wm.addView(row, p);
            pill = row;
            pillText = t;
        } catch (RuntimeException e) {
            Log.w(TAG, "pill", e);
        }
    }

    private void hidePill() {
        if (pill == null) return;
        try { wm.removeView(pill); } catch (RuntimeException ignored) { }
        pill = null;
        pillText = null;
        pillBox = null;
    }

}
