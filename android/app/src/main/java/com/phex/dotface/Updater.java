package com.phex.dotface;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Settings › Update in the floater: fetches the newest Pointella from the
 * repo's "app" release (built from main by .github/workflows/android-overlay.yml,
 * whose notes say "versionCode N") and installs it over this one. Android
 * asks once to allow installing from Pointella, then shows its Update question.
 * After the update the floater starts again by itself (Restarter).
 * check() only looks, quietly: the floater then shows a speech bubble
 * (src/app/update-notice.js) whose tap runs run().
 */
final class Updater {
    private static final String RELEASE = "https://api.github.com/repos/phexdsa-ui/pointella/releases/tags/app";
    private static final String APK = "https://github.com/phexdsa-ui/pointella/releases/download/app/pointella.apk";
    private static final String TAG = "PointellaUpdate";
    private static final Pattern VERSION = Pattern.compile("versionCode (\\d+)");
    private static volatile boolean busy;

    private Updater() { }

    /** Checks for a newer build and installs it; says what happens in toasts. */
    static void run(Context app) {
        Context ctx = app.getApplicationContext();
        if (busy) { toast(ctx, "The update is already on its way"); return; }
        busy = true;
        new Thread(() -> {
            try {
                long mine = versionCode(ctx);
                long latest = latest();
                if (latest <= mine) {
                    toast(ctx, "Pointella is up to date (build " + build(mine) + ")");
                    return;
                }
                if (Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) {
                    toast(ctx, "Allow Pointella to install apps, then tap Update again");
                    ctx.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + ctx.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    return;
                }
                toast(ctx, "Downloading build " + build(latest) + "…");
                install(ctx);
            } catch (Exception e) {
                Log.w(TAG, "update", e);
                toast(ctx, "Update failed: " + e.getMessage());
            } finally {
                busy = false;
            }
        }, "update").start();
    }

    /** The newest build and this one (versionCodes), for the floater's bubble. */
    interface Found { void found(long latest, long mine); }

    /** Looks for a newer build without a word: no network, no answer. */
    static void check(Context app, Found then) {
        Context ctx = app.getApplicationContext();
        new Thread(() -> {
            try {
                then.found(latest(), versionCode(ctx));
            } catch (Exception e) {
                Log.i(TAG, "check: " + e);
            }
        }, "update-check").start();
    }

    /** The build number people see: the versionCode without its 10000 offset. */
    static long build(long versionCode) { return versionCode - 10000; }

    /**
     * Setup's build line (Phex: show the build somewhere): this build, and
     * the newest one when it is newer; latest -1 = not known (yet).
     */
    static String buildLine(long mine, long latest) {
        if (mine <= 0) return "Build unknown";
        String line = "Build " + build(mine);
        if (latest > mine) return line + " · build " + build(latest) + " is out, tap to update";
        if (latest > 0) return line + " · the newest";
        return line;
    }

    /** The page's message for dotface.update. */
    static String message(long latest, long mine) {
        return "{\"latest\":" + latest + ",\"mine\":" + mine + "}";
    }

    @SuppressWarnings("deprecation")
    static long versionCode(Context ctx) throws PackageManager.NameNotFoundException {
        PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    /** The versionCode of the "app" release, from its notes. */
    private static long latest() throws IOException {
        HttpURLConnection c = open(RELEASE, "application/vnd.github+json");
        String json;
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            json = out.toString(StandardCharsets.UTF_8.name());
        } finally {
            c.disconnect();
        }
        long v = parseLatest(json);
        if (v < 0) throw new IOException("the release names no version");
        return v;
    }

    /** "versionCode N" in the release's JSON (its notes), or -1. */
    static long parseLatest(String json) {
        if (json == null) return -1;
        Matcher m = VERSION.matcher(json);
        if (!m.find()) return -1;
        try {
            return Long.parseLong(m.group(1));
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    /** Connected, headers set first (they can't be set once it is connected). */
    private static HttpURLConnection open(String url, String accept) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "Pointella-updater");
        if (accept != null) c.setRequestProperty("Accept", accept);
        if (c.getResponseCode() / 100 != 2) throw new IOException("HTTP " + c.getResponseCode());
        return c;
    }

    /** Streams the APK into a PackageInstaller session and commits it. */
    private static void install(Context ctx) throws IOException {
        PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = pi.createSession(params);
        try (PackageInstaller.Session session = pi.openSession(id)) {
            HttpURLConnection c = open(APK, null);
            try (InputStream in = c.getInputStream(); OutputStream out = session.openWrite("pointella.apk", 0, c.getContentLengthLong())) {
                byte[] buf = new byte[64 * 1024];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                session.fsync(out);
            } finally {
                c.disconnect();
            }
            new Prefs(ctx).restartAfterUpdate(true);
            Intent done = new Intent(ctx, Done.class);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(ctx, id, done, flags).getIntentSender());
        } catch (IOException | RuntimeException e) {
            pi.abandonSession(id);
            throw e;
        }
    }

    private static void toast(Context ctx, String text) {
        new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(ctx, text, Toast.LENGTH_LONG).show());
    }

    /** Android's answer to the install: ask the person, or say why it failed. */
    public static class Done extends BroadcastReceiver {
        @Override public void onReceive(Context ctx, Intent intent) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent ask = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (ask != null) ctx.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } else if (status != PackageInstaller.STATUS_SUCCESS) {
                new Prefs(ctx).restartAfterUpdate(false);
                String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                Toast.makeText(ctx, "Update not installed" + (msg != null ? ": " + msg : ""), Toast.LENGTH_LONG).show();
            }
        }
    }

    /** The app was replaced: if Update did it, the floater comes back. */
    public static class Restarter extends BroadcastReceiver {
        @Override public void onReceive(Context ctx, Intent intent) {
            if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
            Prefs prefs = new Prefs(ctx);
            if (!prefs.restartAfterUpdate()) return;
            prefs.restartAfterUpdate(false);
            try {
                ctx.startActivity(new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (RuntimeException e) {
                Log.w(TAG, "restart after update", e);
            }
        }
    }
}
