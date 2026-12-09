package com.phex.dotface;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Debug;
import android.os.PowerManager;
import android.os.Process;
import android.os.SystemClock;
import android.view.WindowManager;
import android.webkit.WebView;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.FileReader;
import java.io.IOException;

/**
 * The app's own numbers for the page's monitor (ui/perf-hud.js, Settings › Monitor):
 * CPU time, memory (PSS split into Java, native, graphics, code), threads,
 * the phone's free memory, battery temperature and thermal status, and what
 * the phone and WebView are. As JSON; the page works out CPU % from two reads.
 *
 * Debug.getMemoryInfo takes a few ms, so the page asks only every 2 s.
 */
final class PerfStats {
    private PerfStats() {}

    static String json(Context ctx) {
        JSONObject o = new JSONObject();
        try {
            o.put("wallMs", SystemClock.elapsedRealtime());
            o.put("cpuMs", Process.getElapsedCpuTime()); // this process, all threads, since it started
            o.put("cores", Runtime.getRuntime().availableProcessors());
            o.put("threads", procStatus("Threads:"));

            Debug.MemoryInfo mi = new Debug.MemoryInfo();
            Debug.getMemoryInfo(mi);
            o.put("pssKb", mi.getTotalPss());
            o.put("javaHeapKb", stat(mi, "summary.java-heap"));
            o.put("nativeHeapKb", stat(mi, "summary.native-heap"));
            o.put("graphicsKb", stat(mi, "summary.graphics"));
            o.put("codeKb", stat(mi, "summary.code"));
            o.put("stackKb", stat(mi, "summary.stack"));

            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(m);
                o.put("availMb", m.availMem / 1048576.0);
                o.put("totalMb", m.totalMem / 1048576.0);
                o.put("lowMemory", m.lowMemory);
                o.put("memoryClassMb", am.getMemoryClass());
            }

            Intent battery = ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (battery != null) {
                int temp = battery.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE);
                if (temp != Integer.MIN_VALUE) o.put("batteryC", temp / 10.0);
                int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                if (level >= 0 && scale > 0) o.put("batteryPct", Math.round(level * 100f / scale));
                int plugged = battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                o.put("charging", plugged != 0);
            }

            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                o.put("powerSave", pm.isPowerSaveMode());
                o.put("thermal", Build.VERSION.SDK_INT >= 29 ? pm.getCurrentThermalStatus() : -1);
            }

            WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
            if (wm != null) o.put("refreshHz", wm.getDefaultDisplay().getRefreshRate());

            o.put("maker", Build.MANUFACTURER);
            o.put("model", Build.MODEL);
            o.put("release", Build.VERSION.RELEASE);
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("version", version(ctx));
            PackageInfo web = WebView.getCurrentWebViewPackage();
            if (web != null) o.put("webview", web.packageName + " " + web.versionName);
        } catch (JSONException | RuntimeException e) {
            try { o.put("error", String.valueOf(e)); } catch (JSONException ignored) { /* nothing more to say */ }
        }
        return o.toString();
    }

    private static int stat(Debug.MemoryInfo mi, String key) {
        try {
            String v = mi.getMemoryStat(key);
            return v == null ? 0 : Integer.parseInt(v);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /** A number from /proc/self/status, e.g. "Threads:"; -1 if not there. */
    private static int procStatus(String key) {
        try (BufferedReader r = new BufferedReader(new FileReader("/proc/self/status"))) {
            for (String line; (line = r.readLine()) != null; ) {
                if (line.startsWith(key)) return Integer.parseInt(line.substring(key.length()).trim().split("\\s+")[0]);
            }
        } catch (IOException | NumberFormatException e) {
            // not readable: leave it out
        }
        return -1;
    }

    private static String version(Context ctx) {
        try {
            PackageInfo p = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            return p.versionName + " (" + (Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode) + ")";
        } catch (Exception e) {
            return "?";
        }
    }
}
