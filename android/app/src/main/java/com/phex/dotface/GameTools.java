package com.phex.dotface;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rikka.shizuku.Shizuku;

/**
 * The floater's Tools ring (overlay.html, src/app/tools.js): switch the Google
 * Play Games account of a game without the dance of closing it by hand.
 *
 * Through Shizuku (the user starts it once per reboot with Wireless debugging,
 * no root) the app runs ADB shell commands in ShellService:
 *   Restart         am force-stop the game, start it again: with Play Games set
 *                   to "Ask each time", the account picker comes up.
 *   Switch account  stop the game, open Play Games' "Sign in account" screen,
 *                   and start the game again once you leave that screen.
 * The game is the app under the floater (dumpsys), or one picked in the ring.
 * Nothing switches accounts silently: Android lets no app do that.
 *
 * Talks to the page with JSON through dotface.tools(...): {type: 'state'},
 * {type: 'top'}, {type: 'status', step, text}.
 */
final class GameTools {
    static final String SHIZUKU = "moe.shizuku.privileged.api";
    private static final String GMS = "com.google.android.gms";
    private static final String SETTINGS = "com.android.settings";
    private static final int ASK_CODE = 4711;
    private static final String TAG = "PointellaTools";
    private static final Pattern PKG = Pattern.compile("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+");
    private static final Pattern RESUMED = Pattern.compile("(?:topResumedActivity|mResumedActivity|ResumedActivity)[^\\n]*? u\\d+ ([A-Za-z0-9_.]+)/");

    interface Page { void send(String json); }

    private final Context ctx;
    private final Page page;
    private final Prefs prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private final ExecutorService watcher = Executors.newSingleThreadExecutor();
    private volatile IShell shell;
    private volatile CountDownLatch binding;
    private volatile int watchId; // a new command stops an older watch
    private boolean bound;

    private final Shizuku.UserServiceArgs args;
    private final ServiceConnection conn = new ServiceConnection() {
        @Override public void onServiceConnected(ComponentName name, IBinder binder) {
            if (binder != null && binder.pingBinder()) shell = IShell.Stub.asInterface(binder);
            CountDownLatch l = binding;
            if (l != null) l.countDown();
        }
        @Override public void onServiceDisconnected(ComponentName name) { shell = null; }
    };
    private final Shizuku.OnRequestPermissionResultListener permitted = (code, result) -> {
        if (code == ASK_CODE) sendState();
    };
    private final Shizuku.OnBinderReceivedListener arrived = this::sendState;
    private final Shizuku.OnBinderDeadListener died = () -> { shell = null; bound = false; sendState(); };

    GameTools(Context ctx, Page page) {
        this.ctx = ctx;
        this.page = page;
        this.prefs = new Prefs(ctx);
        args = new Shizuku.UserServiceArgs(new ComponentName(ctx.getPackageName(), ShellService.class.getName()))
                .daemon(false).processNameSuffix("shell").debuggable(false).version(3); // 2: grey + crop (account recipes), 3: jpeg (IG event)
        Shizuku.addRequestPermissionResultListener(permitted);
        Shizuku.addBinderReceivedListenerSticky(arrived);
        Shizuku.addBinderDeadListener(died);
    }

    void close() {
        watchId++;
        Shizuku.removeRequestPermissionResultListener(permitted);
        Shizuku.removeBinderReceivedListener(arrived);
        Shizuku.removeBinderDeadListener(died);
        if (bound) {
            try { Shizuku.unbindUserService(args, conn, true); } catch (Throwable ignored) { }
        }
        work.shutdownNow();
        watcher.shutdownNow();
    }

    // ---------- Shizuku ----------

    /** missing (not installed), stopped (not started), old, ask, denied or ready. */
    String state() {
        try { ctx.getPackageManager().getPackageInfo(SHIZUKU, 0); }
        catch (PackageManager.NameNotFoundException e) { return "missing"; }
        try {
            if (!Shizuku.pingBinder()) return "stopped";
            if (Shizuku.isPreV11()) return "old";
            if (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) return "ready";
            return Shizuku.shouldShowRequestPermissionRationale() ? "denied" : "ask";
        } catch (Throwable t) {
            return "stopped";
        }
    }

    private void sendState() {
        try { page.send(new JSONObject().put("type", "state").put("shizuku", state()).toString()); }
        catch (JSONException ignored) { }
    }

    /** The next step to get Shizuku ready, whatever is missing. */
    void setup() {
        main.post(() -> {
            switch (state()) {
                case "missing":
                    toast("Install Shizuku, start it with Wireless debugging, then tap Shizuku here again");
                    open(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + SHIZUKU)),
                            new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + SHIZUKU)));
                    break;
                case "stopped":
                    toast("In Shizuku tap Start (Wireless debugging must be on; once per restart of the phone)");
                    open(ctx.getPackageManager().getLaunchIntentForPackage(SHIZUKU));
                    break;
                case "old":
                    toast("This Shizuku is too old: update it");
                    open(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + SHIZUKU)));
                    break;
                case "ask":
                    try { Shizuku.requestPermission(ASK_CODE); }
                    catch (Throwable t) { toast("Shizuku did not answer: " + t.getMessage()); }
                    break;
                case "denied":
                    toast("Pointella was refused: in Shizuku, Authorized applications, switch Pointella on");
                    open(ctx.getPackageManager().getLaunchIntentForPackage(SHIZUKU));
                    break;
                default:
                    toast("Shizuku is ready");
            }
            sendState();
        });
    }

    private IShell shell() throws Exception {
        IShell s = shell;
        if (s != null && s.asBinder().pingBinder()) return s;
        String st = state();
        if (!"ready".equals(st)) throw new IllegalStateException(why(st));
        CountDownLatch l = new CountDownLatch(1);
        binding = l;
        main.post(() -> {
            try { Shizuku.bindUserService(args, conn); bound = true; }
            catch (Throwable t) { Log.w(TAG, "bindUserService", t); l.countDown(); }
        });
        if (!l.await(10, TimeUnit.SECONDS) || shell == null) throw new IOException("Shizuku did not start its helper");
        return shell;
    }

    private static String why(String state) {
        switch (state) {
            case "missing": return "Shizuku is not installed: tap Shizuku in Switcher";
            case "stopped": return "Shizuku is not running: tap Shizuku in Switcher";
            case "ask": return "Pointella may not use Shizuku yet: tap Shizuku in Switcher";
            case "denied": return "Shizuku refused Pointella: allow it in Shizuku";
            case "old": return "Shizuku is too old: update it";
            default: return "Shizuku is not ready";
        }
    }

    /** Exit code and output of a shell command (see IShell). */
    private String[] run(String command) throws Exception {
        String r = shell().run(command);
        int nl = r.indexOf('\n');
        return nl < 0 ? new String[] { r, "" } : new String[] { r.substring(0, nl), r.substring(nl + 1) };
    }

    // ---------- for the IG event (IgRun) ----------

    /** A shell command for IgRun: {exit code, output}. Throws when Shizuku is not ready. */
    String[] shellRun(String command) throws Exception { return run(command); }

    /** The screen as JPEG for IgRun's text recognition (empty when it could not be read). */
    byte[] screenJpeg() throws Exception { return shell().jpeg(80); }

    // ---------- the game ----------

    /** The app on screen under the floater (not this one), or null. */
    private String topApp() throws Exception {
        String fast = topFromUsage();
        if (fast != null) return fast;
        String out = run("dumpsys activity activities | grep -E 'ResumedActivity'")[1];
        Matcher m = RESUMED.matcher(out);
        while (m.find()) {
            String pkg = m.group(1);
            if (!pkg.equals(ctx.getPackageName())) return pkg;
        }
        return null;
    }

    private boolean usageAsked; // usage access was granted through Shizuku once this run

    /**
     * The app in front from usage events: a few milliseconds, no shell call.
     * Needs usage access, which Pointella grants itself once through Shizuku
     * (appops); null without it (then dumpsys is asked, as before).
     */
    private String topFromUsage() {
        try {
            if (!usageAllowed()) {
                if (usageAsked) return null;
                usageAsked = true;
                run("appops set " + ctx.getPackageName() + " GET_USAGE_STATS allow");
                if (!usageAllowed()) return null;
            }
            UsageStatsManager um = (UsageStatsManager) ctx.getSystemService(Context.USAGE_STATS_SERVICE);
            if (um == null) return null;
            long now = System.currentTimeMillis();
            UsageEvents events = um.queryEvents(now - 3 * 3_600_000L, now);
            java.util.ArrayList<Integer> types = new java.util.ArrayList<>();
            java.util.ArrayList<String> pkgs = new java.util.ArrayList<>();
            UsageEvents.Event e = new UsageEvents.Event();
            while (events.hasNextEvent()) {
                events.getNextEvent(e);
                if (e.getEventType() != TopApp.RESUMED) continue;
                types.add(e.getEventType());
                pkgs.add(e.getPackageName());
            }
            int[] t = new int[types.size()];
            for (int i = 0; i < t.length; i++) t[i] = types.get(i);
            return TopApp.last(t, pkgs.toArray(new String[0]), ctx.getPackageName());
        } catch (Exception e) {
            Log.w(TAG, "usage events", e);
            return null;
        }
    }

    private boolean usageAllowed() {
        AppOpsManager ops = (AppOpsManager) ctx.getSystemService(Context.APP_OPS_SERVICE);
        if (ops == null) return false;
        int uid = android.os.Process.myUid();
        int mode = android.os.Build.VERSION.SDK_INT >= 29
                ? ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, ctx.getPackageName())
                : ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, ctx.getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    /** Asks for the app under the floater; the answer comes as {type: 'top', app}. */
    void peek() { peek(false); }

    /** tap: asked at a finger down outside game mode (a short tap may turn game mode on). */
    void peek(boolean tap) {
        if (!"ready".equals(state())) { if (!tap) sendState(); return; }
        work.execute(() -> {
            try {
                String pkg = topApp();
                JSONObject o = new JSONObject().put("type", "top").put("tap", tap);
                if (pkg != null && isUsable(pkg)) o.put("app", describe(pkg, 72));
                // The accounts are not read here any more (Phex: read once at setup):
                // the page asks with toolsReadAccounts when it has none, or on Read again.
                o.put("lastAccount", prefs.lastAccount());
                page.send(o.toString());
            } catch (Exception e) {
                Log.w(TAG, "peek", e);
            }
        });
    }

    /** Launchable games (else all launchable apps), recent picks first, as JSON. */
    String games() {
        PackageManager pm = ctx.getPackageManager();
        List<ResolveInfo> all = pm.queryIntentActivities(
                new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0);
        List<String> games = new ArrayList<>(), apps = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ResolveInfo r : all) {
            ApplicationInfo ai = r.activityInfo.applicationInfo;
            if (ai.packageName.equals(ctx.getPackageName()) || !seen.add(ai.packageName)) continue;
            @SuppressWarnings("deprecation")
            boolean game = ai.category == ApplicationInfo.CATEGORY_GAME || (ai.flags & ApplicationInfo.FLAG_IS_GAME) != 0;
            (game ? games : apps).add(ai.packageName);
        }
        List<String> list = games.isEmpty() ? apps : games;
        List<String> recent = prefs.recentGames();
        Collections.sort(list, (a, b) -> {
            int ra = recent.indexOf(a), rb = recent.indexOf(b);
            if (ra >= 0 || rb >= 0) return (ra < 0 ? 999 : ra) - (rb < 0 ? 999 : rb);
            return label(a).compareToIgnoreCase(label(b));
        });
        JSONArray out = new JSONArray();
        try {
            for (String pkg : list.subList(0, Math.min(40, list.size()))) out.put(describe(pkg, 72));
            return new JSONObject().put("onlyGames", !games.isEmpty()).put("list", out).toString();
        } catch (JSONException e) {
            return "{\"list\":[]}";
        }
    }

    /**
     * Stop the game and start it again (with Ask each time, Play Games then
     * asks for the account). With an account (an e-mail), the face then taps
     * it in Play Games' list itself; "" leaves the choice to you.
     */
    void restart(String wanted, String account) {
        int id = ++watchId;
        work.execute(() -> {
            try {
                String pkg = target(wanted);
                String name = label(pkg);
                status("stopping", "");
                run("am force-stop " + pkg);
                Thread.sleep(150);
                if (id != watchId) return;
                launch(pkg);
                if (account == null || account.isEmpty()) {
                    status("done", "");
                    return;
                }
                prefs.lastAccount(account);
                status("starting", "Starting " + name + ", then picking the account");
                watcher.execute(() -> {
                    if (pick(id, pkg, account, true)) prefs.activeRecipe(pkg, ""); // a plain Google switch
                });
            } catch (Exception e) {
                fail(e);
            }
        });
    }

    // ---------- the account ----------

    private static final Pattern ACCOUNT = Pattern.compile("Account \\{name=([^,}]+), type=com\\.google\\}");
    private volatile List<String> accounts = new ArrayList<>();

    /** The phone's Google accounts (from the last read), as a JSON array of e-mails. */
    String accounts() { return new JSONArray(accounts).toString(); }

    /** Reads the phone's Google accounts once; the answer comes as {type: 'accounts', accounts}. */
    void readAccountsNow() {
        if (!"ready".equals(state())) { sendState(); return; }
        work.execute(() -> {
            try {
                readAccounts();
                page.send(new JSONObject().put("type", "accounts").put("accounts", new JSONArray(accounts)).toString());
            } catch (Exception e) {
                fail(e);
            }
        });
    }

    private void readAccounts() throws Exception {
        String out = run("dumpsys account | grep -oE 'Account \\{name=[^,}]+, type=com\\.google\\}'")[1];
        List<String> list = new ArrayList<>();
        Matcher m = ACCOUNT.matcher(out);
        while (m.find()) if (!list.contains(m.group(1))) list.add(m.group(1));
        accounts = list;
    }


    /**
     * Waits for Play Games' account list (read with uiautomator, as ADB can),
     * scrolls it until the account shows, and taps it. Gives up after 60 s (the game may first need its own sign-in button).
     */
    private boolean pick(int id, String game, String account, boolean report) {
        Pattern mine = UiScreen.accountPattern(account);
        long start = System.currentTimeMillis();
        int swipes = 0, reads = 0, opens = 0, picks = 0;
        boolean sawList = false;
        String last = "", before = "", seen = "";
        boolean settling = false;
        int settles = 0;
        try {
            while (id == watchId && System.currentTimeMillis() - start < 60_000) {
                String xml = readScreen();
                if (xml.isEmpty()) { Thread.sleep(150); continue; }
                reads++;
                seen = xml;
                UiScreen s = UiScreen.read(xml, ctx.getPackageName(), game, mine);
                int[] hit = s.hit, list = s.list, shown = s.shown, go = s.go;
                boolean picker = s.picker;
                int emails = s.emails;
                sawList |= picker;
                // After a swipe, act only once the list stands still: a read
                // taken while it still moves shows rows where they no longer
                // are (Phex: it scrolled past IGLegion0002).
                if (settling && !xml.equals(last) && settles++ < 6) {
                    last = xml;
                    Thread.sleep(150);
                    continue;
                }
                settling = false;
                // A dropdown (Phex's sign-in screen): one e-mail shown, the others
                // behind it. Tap it to open the list; with several shown it is the
                // list itself, and tapping one would pick the wrong account.
                if (hit == null && emails == 1 && shown != null && opens < 3) {
                    run("input tap " + UiScreen.middle(shown));
                    opens++;
                    Thread.sleep(500);
                    continue;
                }
                // The account shows as the chosen one (alone): sign in with Continue.
                if (hit != null && emails <= 1 && go != null) {
                    run("input tap " + UiScreen.middle(go));
                    return picked(game, account, report);
                }
                if (hit != null) {
                    // In the open list: pick it, then look again for Continue.
                    run("input tap " + UiScreen.middle(hit));
                    if (++picks >= 3 || emails <= 1) return picked(game, account, report); // no Continue on this screen
                    Thread.sleep(600);
                    continue;
                }
                if (picker && list != null) {
                    // The account is further down: scroll down; once the list stops
                    // moving (its end), scroll back up. Give up after both ways.
                    if (swipes < 12 && xml.equals(before)) swipes = 12;
                    if (swipes >= 24) break;
                    run(UiScreen.swipe(list, swipes < 12));
                    swipes++;
                    before = xml;
                    last = xml;
                    settling = true;
                    settles = 0;
                    Thread.sleep(250);
                    continue;
                }
                Thread.sleep(100); // reading the screen takes its own time
            }
            if (id != watchId) return false;
            // Why, so it can be fixed: the screen as read last goes to Downloads.
            if (seen.isEmpty()) seen = lastRaw;
            run("cat > /sdcard/Download/pointella-ui.txt <<'POINTELLA_EOF'\n" + seen.replace("POINTELLA_EOF", "") + "\nPOINTELLA_EOF");
            Log.w(TAG, "auto-pick failed: reads=" + reads + " list=" + sawList);
            status("error", reads == 0
                    ? "Could not read the screen (uiautomator). Pick the account yourself. Details: Download/pointella-ui.txt"
                    : !sawList
                    ? "No account list seen. Pick the account yourself. Details: Download/pointella-ui.txt"
                    : "The account was not in the list. Pick it yourself. Details: Download/pointella-ui.txt");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            fail(e);
        }
        return false;
    }

    /** The account is picked: it is the game's Google account now. */
    private boolean picked(String game, String account, boolean report) {
        prefs.activeGoogle(game, account);
        if (report) status("done", "");
        return true;
    }

    private volatile boolean ttyDump = true; // false once this phone refused `uiautomator dump /dev/tty`
    private volatile String lastRaw = "";

    /**
     * The screen as uiautomator reads it, "" if it could not. Straight to the
     * app (/dev/tty) saves writing, reading and deleting a file on every read;
     * the file way stays for phones that refuse it.
     */
    private String readScreen() throws Exception {
        if (ttyDump) {
            String out = run("uiautomator dump /dev/tty 2>&1")[1];
            String xml = UiScreen.xmlOf(out);
            if (!xml.isEmpty()) return xml;
            lastRaw = out;
            if (out.contains("tty") || out.contains("No such") || out.contains("ermission")) ttyDump = false;
            else return "";
        }
        String out = run("uiautomator dump /data/local/tmp/pointella-ui.xml >/dev/null 2>&1; "
                + "cat /data/local/tmp/pointella-ui.xml; rm -f /data/local/tmp/pointella-ui.xml")[1];
        String xml = UiScreen.xmlOf(out);
        if (xml.isEmpty()) lastRaw = out;
        return xml;
    }

    /** Stop the game, open Play Games' account choice, start the game once that screen is left. */
    void switchAccount(String wanted) {
        int id = ++watchId;
        work.execute(() -> {
            try {
                String pkg = target(wanted);
                String name = label(pkg);
                status("stopping", "Closing " + name + "…");
                run("am force-stop " + pkg);
                Thread.sleep(400);
                String how = openAccountScreen();
                status("account", how.isEmpty()
                        ? "Change the account for " + name + ", then go back: it starts again"
                        : how);
                watcher.execute(() -> waitAndLaunch(id, pkg, name));
            } catch (Exception e) {
                fail(e);
            }
        });
    }

    /** Waits until the settings screens are left (Back or Home), then starts the game. */
    private void waitAndLaunch(int id, String pkg, String name) {
        long start = System.currentTimeMillis();
        boolean seen = false;
        try {
            while (id == watchId && System.currentTimeMillis() - start < 10 * 60_000) {
                Thread.sleep(800);
                String top = topApp();
                if (top == null) continue;
                boolean inSettings = top.equals(GMS) || top.equals(SETTINGS) || top.startsWith("com.samsung.android.settings")
                        || top.equals(ctx.getPackageName());
                if (inSettings) { seen = true; continue; }
                if (!seen && System.currentTimeMillis() - start < 6000) continue; // still opening
                break;
            }
            if (id != watchId) return;
            status("starting", "Starting " + name + " again");
            launch(pkg);
            status("done", name + " started with the new account");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            fail(e);
        }
    }

    /**
     * Play Games' "Sign in account" screen (Settings › Google › All services ›
     * Play Games). Google gives it no public address, so: the one that worked
     * before, else Play Games settings screens found in Play services, else
     * Android's Settings. Says what the person has to do, or "".
     */
    private String openAccountScreen() throws Exception {
        String saved = prefs.accountScreen();
        if (!saved.isEmpty() && start(saved)) return "";
        List<String> found = new ArrayList<>();
        String out = run("dumpsys package " + GMS
                + " | grep -oiE 'com\\.google\\.android\\.gms/[A-Za-z0-9_.$]*games[A-Za-z0-9_.$]*' | sort -u")[1];
        for (String line : out.split("\n")) {
            String c = line.trim();
            String lc = c.toLowerCase(Locale.ROOT);
            if (c.isEmpty() || !lc.contains("setting") && !lc.contains("signin") && !lc.contains("account")) continue;
            if (lc.contains("service") || lc.contains("receiver") || lc.contains("provider")) continue;
            found.add(c);
        }
        Collections.sort(found, (a, b) -> score(b) - score(a));
        Log.i(TAG, "Play Games screens found: " + found);
        for (String c : found.subList(0, Math.min(4, found.size()))) {
            if (start(c)) {
                prefs.accountScreen(c);
                Log.i(TAG, "opened " + c);
                return "";
            }
        }
        run("am start -a android.settings.SETTINGS");
        return "In Settings: Google › All services › Play Games › Sign in account. Change it, then go back";
    }

    private static int score(String component) {
        String lc = component.toLowerCase(Locale.ROOT);
        int s = 0;
        if (lc.contains("signin") || lc.contains("account")) s += 2;
        if (lc.contains("setting")) s += 1;
        return s;
    }

    /** am start -n; true if Android started it. */
    private boolean start(String component) throws Exception {
        if (!component.matches("[A-Za-z0-9_.]+/[A-Za-z0-9_.$]+")) return false;
        String[] r = run("am start -n '" + component + "'");
        String out = r[1];
        return "0".equals(r[0].trim()) && !out.contains("Error") && !out.contains("Exception");
    }

    /** Starts the app's launcher screen, as from its icon. */
    private void launch(String pkg) throws Exception {
        Intent i = ctx.getPackageManager().getLaunchIntentForPackage(pkg);
        ComponentName c = i == null ? null : i.getComponent();
        if (c != null && start(c.flattenToString())) return;
        String[] r = run("monkey -p " + pkg + " -c android.intent.category.LAUNCHER 1");
        if (!"0".equals(r[0].trim())) throw new IOException("Could not start " + label(pkg));
    }

    /** The picked game, else the app under the floater, else the last one used. */
    private String target(String wanted) throws Exception {
        String pkg = wanted != null && PKG.matcher(wanted).matches() ? wanted : null;
        if (pkg == null) pkg = topApp();
        if (pkg != null && !isUsable(pkg)) pkg = null;
        if (pkg == null) pkg = prefs.lastGame();
        if (pkg == null || !PKG.matcher(pkg).matches())
            throw new IllegalStateException("Open the game first, or pick it in Switcher");
        prefs.usedGame(pkg);
        return pkg;
    }

    /** An app with a launcher icon, not a settings or home screen. */
    private boolean isUsable(String pkg) {
        if (pkg.equals(GMS) || pkg.equals(SETTINGS) || pkg.equals(SHIZUKU) || pkg.equals(ctx.getPackageName())) return false;
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).setPackage(pkg);
        if (!ctx.getPackageManager().queryIntentActivities(home, 0).isEmpty()) return false; // the launcher
        return ctx.getPackageManager().getLaunchIntentForPackage(pkg) != null;
    }

    private String label(String pkg) {
        PackageManager pm = ctx.getPackageManager();
        try { return pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString(); }
        catch (PackageManager.NameNotFoundException e) { return pkg; }
    }

    // A game's icon as a data: URL, drawn once (Pick game showed up to 40, drawn on every open).
    private final java.util.Map<String, String> icons = new java.util.concurrent.ConcurrentHashMap<>();

    private JSONObject describe(String pkg, int px) throws JSONException {
        JSONObject o = new JSONObject().put("pkg", pkg).put("label", label(pkg));
        String kept = icons.get(pkg + "@" + px);
        if (kept != null) return o.put("icon", kept);
        try {
            Drawable d = ctx.getPackageManager().getApplicationIcon(pkg);
            Bitmap b = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(b);
            d.setBounds(0, 0, px, px);
            d.draw(c);
            ByteArrayOutputStream png = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.PNG, 100, png);
            String url = "data:image/png;base64," + Base64.encodeToString(png.toByteArray(), Base64.NO_WRAP);
            icons.put(pkg + "@" + px, url);
            o.put("icon", url);
        } catch (Exception ignored) { }
        return o;
    }

    // ---------- say in game (game mode) ----------

    /**
     * Types text into the game's focused chat box: plain ASCII as key
     * presses (`input text`), anything else (emoji, umlauts) through the
     * clipboard and the Paste key. Enter after it if asked. The floater never
     * takes the keyboard, so the box the player tapped keeps it.
     */
    void say(String text, boolean enter) { say(text, enter, ""); }

    /** Says it in that game's chat: its taps (ChatTeach) open the chat box and send. */
    void say(String text, boolean enter, String game) {
        if (text.isEmpty()) return;
        boolean plain = ChatSay.plain(text);
        int[][] before = new int[0][], after = new int[0][];
        String taps = game == null || game.isEmpty() ? "" : prefs.chatTaps(game);
        if (!taps.isEmpty()) {
            try {
                JSONObject o = new JSONObject(taps);
                before = points(o.optJSONArray("before"));
                after = points(o.optJSONArray("after"));
            } catch (JSONException e) { Log.w(TAG, "chat taps", e); }
        }
        final int[][] b = before, a = after;
        if (!plain) {
            ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Pointella", text));
        }
        work.execute(() -> {
            try {
                Thread.sleep(350); // the menu folds away first
                String[] r = run(ChatSay.command(text, b, a, enter));
                if (!"0".equals(r[0].trim())) throw new IOException("The game did not take it (" + r[0].trim() + ")");
                status("said", "");
            } catch (Exception e) {
                fail(e);
            }
        });
    }

    /**
     * Say › Taps: a tap noted by the teaching layer goes on to the game
     * (ChatSay.passCommand). done runs on the main thread, also when it
     * failed (the layer must take touches again).
     */
    void tapThrough(int x, int y, Runnable done) {
        if (!"ready".equals(state())) {
            toast("Shizuku is not ready: the tap was noted, but not passed to the game");
            main.post(done);
            return;
        }
        work.execute(() -> {
            try {
                Thread.sleep(60); // the layer lets touches through first
                run(ChatSay.passCommand(x, y));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (Exception e) {
                Log.w(TAG, "tap through", e);
            } finally {
                main.post(done);
            }
        });
    }

    /**
     * Say › Taps: a key or text for the game while teaching (✏️ types a sample
     * word, ⌨️ the Enter key). done runs on the main thread.
     */
    void shellThrough(String cmd, Runnable done) {
        if (!"ready".equals(state())) {
            toast("Shizuku is not ready: noted, but not passed to the game");
            main.post(done);
            return;
        }
        work.execute(() -> {
            try {
                run(cmd);
            } catch (Exception e) {
                Log.w(TAG, "shell through", e);
            } finally {
                main.post(done);
            }
        });
    }

    // ---------- account recipes (game mode › Switch) ----------
    //
    // A game's account button can be a recipe (Phex 2026-12-10): a Google
    // account to pick in Play Games (restart only when it is not the active
    // one) and/or taught taps after it, each waiting for its picture on
    // screen (ScreenMatch): at its spot, or found anywhere (accounts that
    // swap places). A Facebook slot is taps only. Kept in Prefs
    // recipes.<pkg> as JSON: [{id, name, google, avatar, steps: [{x, y,
    // find, size, scale, patch (base64 grey)}]}].

    static final int SCALE = 4;      // the grey screen: 1/4 of the screen's size
    static final int PATCH = 24;     // a step's picture: 24 x 24 grey pixels (96 screen pixels)
    private static final long STEP_WAIT_MS = 30_000;

    /** The game's recipes for the page: {active, list: [{id, name, google, avatar, steps}]} (no pictures). */
    String recipes(String pkg) {
        try {
            JSONArray all = recipeList(pkg), out = new JSONArray();
            for (int i = 0; i < all.length(); i++) {
                JSONObject r = all.getJSONObject(i);
                out.put(new JSONObject().put("id", r.optString("id")).put("name", r.optString("name"))
                        .put("google", r.optString("google")).put("avatar", r.optString("avatar"))
                        .put("steps", r.optJSONArray("steps") == null ? 0 : r.getJSONArray("steps").length()));
            }
            return new JSONObject().put("active", prefs.activeRecipe(pkg)).put("activeGoogle", prefs.activeGoogle(pkg))
                    .put("list", out).toString();
        } catch (JSONException e) {
            return "{\"list\":[]}";
        }
    }

    JSONArray recipeList(String pkg) {
        try { return new JSONArray(prefs.recipes(pkg).isEmpty() ? "[]" : prefs.recipes(pkg)); }
        catch (JSONException e) { return new JSONArray(); }
    }

    /** Adds or replaces a recipe (same id); the page hears {type: 'recipes', pkg}. */
    void saveRecipe(String pkg, JSONObject recipe) {
        JSONArray all = recipeList(pkg), out = new JSONArray();
        String[] ids = new String[all.length()], names = new String[all.length()];
        for (int i = 0; i < all.length(); i++) {
            JSONObject r = all.optJSONObject(i);
            ids[i] = r == null ? "" : r.optString("id");
            names[i] = r == null ? "" : r.optString("name");
        }
        // The same account taught again (same id, or the same name: Phex 2026-12-10
        // got two "Evilz") replaces it in its place, keeping its picture if the new one has none.
        int at = RecipeMerge.replaces(ids, names, recipe.optString("id"), recipe.optString("name"));
        for (int i = 0; i < all.length(); i++) {
            JSONObject r = all.optJSONObject(i);
            if (r == null) continue;
            if (i != at) { out.put(r); continue; }
            try {
                recipe.put("id", r.optString("id"));
                if (recipe.optString("avatar").isEmpty()) recipe.put("avatar", r.optString("avatar"));
            } catch (JSONException ignored) { }
            out.put(recipe);
        }
        if (at < 0) out.put(recipe);
        prefs.recipes(pkg, out.toString());
        recipesChanged(pkg);
    }

    void deleteRecipe(String pkg, String id) {
        JSONArray all = recipeList(pkg), out = new JSONArray();
        for (int i = 0; i < all.length(); i++) {
            JSONObject r = all.optJSONObject(i);
            if (r != null && !r.optString("id").equals(id)) out.put(r);
        }
        prefs.recipes(pkg, out.toString());
        if (prefs.activeRecipe(pkg).equals(id)) prefs.activeRecipe(pkg, "");
        recipesChanged(pkg);
    }

    private void recipesChanged(String pkg) {
        try { page.send(new JSONObject().put("type", "recipes").put("pkg", pkg).toString()); }
        catch (JSONException ignored) { }
    }

    /** The grey screen now, or null (Shizuku not ready, screencap refused). */
    private ScreenMatch.Grey grey() throws Exception {
        return ScreenMatch.parse(shell().grey(SCALE), SCALE);
    }

    /** Teaching: the picture around a tap (base64), or "" if the screen could not be read. done gets it on the main thread. */
    void grabPatch(int x, int y, java.util.function.Consumer<String> done) {
        work.execute(() -> {
            String out = "";
            try {
                ScreenMatch.Grey g = grey();
                if (g != null) out = Base64.encodeToString(ScreenMatch.patch(g, x, y, PATCH), Base64.NO_WRAP);
            } catch (Exception e) {
                Log.w(TAG, "grab patch", e);
            }
            String r = out;
            main.post(() -> done.accept(r));
        });
    }

    /** Teaching: an avatar, the colour square of side px round a point, as a data: URL ("" if not). */
    void grabAvatar(int x, int y, int side, java.util.function.Consumer<String> done) {
        work.execute(() -> {
            String out = "";
            try {
                byte[] png = shell().crop(x - side / 2, y - side / 2, side, side, 96);
                if (png != null && png.length > 0) out = "data:image/png;base64," + Base64.encodeToString(png, Base64.NO_WRAP);
            } catch (Exception e) {
                Log.w(TAG, "grab avatar", e);
            }
            String r = out;
            main.post(() -> done.accept(r));
        });
    }

    /** Switches the game to a recipe: Google pick only if that account is not the active one, then the taught steps. */
    void runRecipe(String pkg, String rid) { runRecipe(pkg, rid, null); }

    /** then (⏩ Add steps): called on the main thread with the recipe once all its steps ran. */
    void runRecipe(String pkg, String rid, java.util.function.Consumer<JSONObject> then) {
        int id = ++watchId;
        watcher.execute(() -> {
            try {
                JSONObject recipe = null;
                JSONArray all = recipeList(pkg);
                for (int i = 0; i < all.length(); i++) if (all.getJSONObject(i).optString("id").equals(rid)) recipe = all.getJSONObject(i);
                if (recipe == null) throw new IllegalArgumentException("That account is gone: teach it again");
                String google = recipe.optString("google");
                String name = recipe.optString("name", "the account");
                // Already on it: nothing to do (a game will not switch to the account it is on).
                if (then == null && ScreenMatch.alreadyOn(rid, prefs.activeRecipe(pkg), google, prefs.activeGoogle(pkg))) {
                    status("done", "Already on " + name);
                    return;
                }
                if (ScreenMatch.needsRestart(google, prefs.activeGoogle(pkg))) {
                    status("stopping", "");
                    run("am force-stop " + pkg);
                    Thread.sleep(150);
                    if (id != watchId) return;
                    launch(pkg);
                    prefs.lastAccount(google);
                    status("starting", "Starting " + label(pkg) + ", then " + name);
                    if (!pick(id, pkg, google, false)) return; // it said why
                } else {
                    status("starting", "Switching to " + name);
                }
                JSONArray steps = recipe.optJSONArray("steps");
                int n = steps == null ? 0 : steps.length();
                for (int i = 0; i < n; i++) {
                    if (id != watchId) return;
                    if (!step(id, i + 1, n, steps.getJSONObject(i))) return;
                }
                prefs.activeRecipe(pkg, rid);
                if (!google.isEmpty()) prefs.activeGoogle(pkg, google);
                status("done", name);
                if (then != null) { JSONObject done = recipe; main.post(() -> then.accept(done)); }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (Exception e) {
                fail(e);
            }
        });
    }

    /** One taught step: wait for its picture, then tap (where it is now, for a find step). */
    private boolean step(int id, int k, int n, JSONObject s) throws Exception {
        byte[] patch = Base64.decode(s.optString("patch"), Base64.NO_WRAP);
        int size = s.optInt("size", PATCH), x = s.optInt("x"), y = s.optInt("y");
        boolean find = s.optBoolean("find");
        if (patch.length != size * size) { // taught without a picture (screen not readable then): tap after a pause
            Thread.sleep(1500);
            run(ChatSay.passCommand(x, y));
            return true;
        }
        long start = System.currentTimeMillis();
        status("step", "Step " + k + "/" + n + ": waiting for its screen");
        while (id == watchId && System.currentTimeMillis() - start < STEP_WAIT_MS) {
            ScreenMatch.Grey g = grey();
            if (g != null) {
                if (find) {
                    ScreenMatch.Found f = ScreenMatch.find(g, patch, size);
                    if (f.alike()) { status("error", "Step " + k + ": two places look the same. Tap it yourself"); return false; }
                    if (f.same()) { run(ChatSay.passCommand(f.x, f.y)); Thread.sleep(700); return true; }
                } else if (ScreenMatch.at(g, patch, size, x, y) <= ScreenMatch.SAME) {
                    run(ChatSay.passCommand(x, y));
                    Thread.sleep(700);
                    return true;
                }
            }
            Thread.sleep(400);
        }
        if (id == watchId) status("error", "Step " + k + "/" + n + ": its screen did not come in 30 s. Do the rest yourself");
        return false;
    }

    private static int[][] points(JSONArray a) throws JSONException {
        if (a == null) return new int[0][];
        int[][] out = new int[a.length()][];
        for (int i = 0; i < a.length(); i++) {
            JSONArray p = a.optJSONArray(i);
            out[i] = p == null ? ChatSay.ENTER : new int[] { p.getInt(0), p.getInt(1) }; // "enter": the Enter key
        }
        return out;
    }

    private static String shellQuote(String s) { return "'" + s.replace("'", "'\\''") + "'"; }

    // ---------- talking ----------

    private void status(String step, String text) {
        try { page.send(new JSONObject().put("type", "status").put("step", step).put("text", text).toString()); }
        catch (JSONException ignored) { }
    }

    private void fail(Exception e) {
        Log.w(TAG, "tool failed", e);
        String msg = e.getMessage() == null ? e.toString() : e.getMessage();
        status("error", msg);
        if (e instanceof IllegalStateException && msg.startsWith("Shizuku")) sendState();
    }

    private void toast(String text) { main.post(() -> Toasts.show(ctx, text)); }

    private void open(Intent... intents) {
        for (Intent i : intents) {
            if (i == null) continue;
            try {
                ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return;
            } catch (Exception ignored) { }
        }
    }
}
