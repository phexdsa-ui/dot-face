package com.phex.dotface;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * The crash watchdog's notebook (Phex, 2026-12-10).
 *
 * install() (from App, before anything else runs) catches an app crash: the
 * error and where it happened are written down at once, then Android's own
 * handler ends the app as before. The floater service is START_STICKY, so
 * Android starts it again; on that start OverlayService finds the crash
 * still unseen and Pointella says so in her red speech bubble
 * (dotface.error, src/app/oops.js). The page's own troubles go in here too:
 * a page that froze (Watchdog) or whose process died (onRenderProcessGone).
 * Settings › Report in the floater saves the whole log with the monitor's
 * numbers.
 *
 * Everything that needs no phone (the texts, the crash-loop count) is plain
 * Java below the storage part: CrashLogTest.
 */
final class CrashLog {
    private static final String FILE = "crashes";
    private static final String LOG = "log";       // newest first, up to MAX_LOG characters
    private static final String UNSEEN = "unseen"; // the last crash's one line, until the bubble said it
    private static final String UNSEEN_AT = "unseenAt";
    private static final String TIMES = "times";   // the last few crash times, comma separated
    static final int MAX_LOG = 24_000;
    static final int KEEP_TIMES = 5;
    static final int LOOP_CRASHES = 3;             // this many app crashes ...
    static final long LOOP_MS = 2 * 60_000L;       // ... within this long: a crash loop, no restart
    private static final int MAX_FRAMES = 25;      // stack lines kept per error
    private static boolean installed;

    private CrashLog() { }

    // ---------- storage (the phone) ----------

    private static SharedPreferences store(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    /** Catch crashes on every thread of the app, then let Android end it as before. */
    static synchronized void install(Context ctx) {
        if (installed) return;
        installed = true;
        Context app = ctx.getApplicationContext();
        Thread.UncaughtExceptionHandler before = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                crashed(app, thread.getName(), error);
            } catch (Throwable ignored) {
                // Writing it down failed: still end the app the usual way.
            }
            if (before != null) before.uncaughtException(thread, error);
            else System.exit(10);
        });
    }

    /** An app crash: in the log, unseen for the bubble, its time for the crash-loop count. */
    static void crashed(Context ctx, String thread, Throwable error) {
        long now = System.currentTimeMillis();
        SharedPreferences s = store(ctx);
        s.edit()
                .putString(LOG, trim(entry(now, build(ctx), "App crash on " + thread, error) + s.getString(LOG, ""), MAX_LOG))
                .putString(UNSEEN, summary(error))
                .putLong(UNSEEN_AT, now)
                .putString(TIMES, addTime(s.getString(TIMES, ""), now))
                .commit(); // now: the app ends right after
    }

    /** Something the page went through (froze, its process died): in the log only. */
    static void note(Context ctx, String what) {
        long now = System.currentTimeMillis();
        SharedPreferences s = store(ctx);
        s.edit().putString(LOG, trim(header(now, build(ctx), what) + "\n\n" + s.getString(LOG, ""), MAX_LOG)).apply();
    }

    /** The bubble's text for a crash not told yet, or null; told once. */
    static String takeUnseen(Context ctx) {
        SharedPreferences s = store(ctx);
        String what = s.getString(UNSEEN, null);
        if (what == null) return null;
        long at = s.getLong(UNSEEN_AT, 0);
        s.edit().remove(UNSEEN).remove(UNSEEN_AT).apply();
        return bubble(what, at, System.currentTimeMillis());
    }

    /** The whole log, newest first ("" when nothing happened). */
    static String log(Context ctx) { return store(ctx).getString(LOG, ""); }

    /** Did the app crash LOOP_CRASHES times in the last LOOP_MS? Then a restart would only crash again. */
    static boolean looping(Context ctx) {
        return loop(store(ctx).getString(TIMES, ""), System.currentTimeMillis());
    }

    private static String build(Context ctx) {
        try {
            return "build " + Updater.build(Updater.versionCode(ctx));
        } catch (Exception e) {
            return "build ?";
        }
    }

    // ---------- plain Java (CrashLogTest) ----------

    static String time(long when) {
        return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT).format(new Date(when));
    }

    static String header(long when, String build, String what) {
        return "== " + time(when) + " · " + build + " · " + what;
    }

    /** One crash for the log: when, which build, what, and the stack (shortened). */
    static String entry(long when, String build, String what, Throwable error) {
        StringBuilder b = new StringBuilder(header(when, build, what)).append('\n');
        b.append(summary(error)).append('\n');
        int frames = 0;
        for (String line : stack(error).split("\n")) {
            String l = line.replace("\t", "  ");
            boolean frame = l.trim().startsWith("at ");
            if (frame && ++frames > MAX_FRAMES) continue;
            b.append(l).append('\n');
        }
        if (frames > MAX_FRAMES) b.append("  (").append(frames - MAX_FRAMES).append(" more lines)\n");
        return b.append('\n').toString();
    }

    private static String stack(Throwable error) {
        StringWriter w = new StringWriter();
        error.printStackTrace(new PrintWriter(w));
        return w.toString().trim();
    }

    /** One line: the deepest cause, its message, and Pointella's own line where it happened. */
    static String summary(Throwable error) {
        Throwable root = error;
        while (root.getCause() != null && root.getCause() != root) root = root.getCause();
        String msg = root.getMessage();
        StringBuilder b = new StringBuilder(root.getClass().getSimpleName());
        if (msg != null && !msg.trim().isEmpty()) {
            String m = msg.trim().replace('\n', ' ');
            b.append(": ").append(m.length() > 100 ? m.substring(0, 99) + "…" : m);
        }
        String where = ownLine(root);
        if (where == null && root != error) where = ownLine(error);
        if (where != null) b.append(" (").append(where).append(')');
        return b.toString();
    }

    /** The first stack line in Pointella's own code: "OverlayService.java:123". */
    static String ownLine(Throwable error) {
        for (StackTraceElement e : error.getStackTrace()) {
            if (e.getClassName().startsWith("com.phex.") && e.getFileName() != null) {
                return e.getFileName() + (e.getLineNumber() > 0 ? ":" + e.getLineNumber() : "");
            }
        }
        return null;
    }

    /** Pointella's words in the red bubble, the crash's own line after them. */
    static String bubble(String summary, long at, long now) {
        long min = Math.max(0, (now - at) / 60_000);
        String ago = at <= 0 ? "" : min < 1 ? " just now" : min < 60 ? " " + min + " min ago"
                : min < 48 * 60 ? " " + (min / 60) + " h ago" : " " + (min / (24 * 60)) + " days ago";
        return "I crashed" + ago + " and started again. " + summary + ". Settings › Report saves the details.";
    }

    /** Keep the newest log up to max characters, cut at an entry. */
    static String trim(String log, int max) {
        if (log.length() <= max) return log;
        int cut = log.lastIndexOf("\n== ", max);
        return log.substring(0, cut > 0 ? cut + 1 : max);
    }

    /** The crash times with now added, the last KEEP_TIMES kept. */
    static String addTime(String times, long now) {
        String all = times == null || times.isEmpty() ? String.valueOf(now) : times + "," + now;
        String[] parts = all.split(",");
        int from = Math.max(0, parts.length - KEEP_TIMES);
        StringBuilder b = new StringBuilder();
        for (int i = from; i < parts.length; i++) b.append(i > from ? "," : "").append(parts[i]);
        return b.toString();
    }

    /** LOOP_CRASHES or more crashes within LOOP_MS before now. */
    static boolean loop(String times, long now) {
        if (times == null || times.isEmpty()) return false;
        int recent = 0;
        for (String t : times.split(",")) {
            try {
                if (now - Long.parseLong(t.trim()) <= LOOP_MS) recent++;
            } catch (NumberFormatException ignored) { }
        }
        return recent >= LOOP_CRASHES;
    }
}
