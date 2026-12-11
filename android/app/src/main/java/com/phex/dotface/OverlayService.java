package com.phex.dotface;

import android.animation.ValueAnimator;
import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Choreographer;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.VelocityTracker;
import android.view.ViewConfiguration;
import android.content.res.Configuration;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.IOException;
import java.io.InputStream;
import java.util.Random;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.WebViewRenderProcess;

/**
 * Floats the dot face (overlay.html, bundled in the app) in a small
 * see-through window over every other app.
 *
 * Drag it with one finger to move it, pinch with two to resize it, tap the
 * face and it is hit there. A flick throws the window across the screen:
 * it bounces off the edges and the face takes each bump. A long press brings the face to the middle of the
 * screen and opens a ring menu around it (drawn by the page); the window
 * grows for it and goes back when the menu closes. Close it from its
 * notification, the menu or the app.
 */
public class OverlayService extends Service {
    static final String ACTION_STOP = "com.phex.dotface.STOP";
    static final String ACTION_APPLY = "com.phex.dotface.APPLY"; // settings changed
    static final String ACTION_SINGER_DONE = "com.phex.dotface.SINGER_DONE"; // the singer closed: show again
    static final String ACTION_SINGER_OVER_APPS = "com.phex.dotface.SINGER_OVER_APPS"; // full screen singer -> over apps
    /** Android answered the listen-along question (MainActivity): EXTRA_CODE, EXTRA_DATA. */
    static final String ACTION_LISTEN = "com.phex.dotface.LISTEN";
    static final String ACTION_IG_RUN = "com.phex.dotface.IG_RUN"; // the IG event page asks for a job in the game (IgRun)
    static final String EXTRA_CODE = "code";
    static final String EXTRA_DATA = "data";
    private static final String CHANNEL = "overlay";
    private static final int NOTE_ID = 1;

    static boolean running = false;

    private static final long LONG_PRESS_MS = 500;
    private static final int MENU_FACE_MAX_DP = 180; // the face's width while the menu is open, at most
    private static final long MOVE_MS = 260;          // the jump to the middle and back
    private static final long FOLD_MS = 170;          // the ring folding in before the window shrinks

    private WindowManager wm;
    private WindowManager.LayoutParams lp;
    private DragFrame frame;
    private WebView web;
    private Prefs prefs;
    private String loadedUrl;
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean menuOpen;
    private boolean closing;         // the ring folds in, the window shrinks after
    private int[] beforeMenu;        // x, y, width, height of the window before the menu
    // Game mode (the page says, Android.gameMode): a short tap opens the quick
    // list beside the face (src/app/quick.js) instead of kicking it, and the
    // face stays put: no throws. Hold and drag work as always.
    private boolean quickMode;
    private boolean quickOpen;
    private static final int QUICK_LIST_DP = 220;  // the list's width beside the face
    private static final int QUICK_ROWS_DP = 10 * 46 + 16; // about 10 rows (Phex: "I want to see 7+"), if the screen has them
    private ValueAnimator moving;
    private boolean cameraType;      // the service runs with the camera type (needed from Android 11)
    private boolean micType;         // ... and with the microphone type
    private boolean projecting;      // ... and with the media projection type (Listen)
    private AppAudio appAudio; // Listen: other apps' sound (made in onCreate: it needs the context)
    private GameTools tools;   // Tools ring: switch a game's Play Games account (Shizuku)
    private boolean away;            // hidden while the singer (SingActivity or SingerOverlay) is open
    private SingerOverlay singerOverlay; // the singer over every app (Singer › Over apps)

    // Wander: the window strolls around the screen.
    private boolean wandering;
    private final Random rng = new Random();
    private float vx, vy, heading, turn;  // px per second; radians
    private long lastFrame, lastTold;
    private float posX, posY;

    // Thrown: the window flies after a flick, slows down and bounces off the edges.
    private boolean flying;
    private float flyX, flyY, flyVx, flyVy;
    private long flyLast, flyStart;
    // Game mode's spot (Phex): its marker, a second see-through Pointella (GhostFace, ghost.html).
    private GhostFace ghost;
    private static final float FLY_FRICTION = 1.6f; // per second
    private static final float FLY_BOUNCE = 0.65f;  // share of speed kept by a bounce

    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            if (web == null) return;
            // Nothing to see with the screen off: stop drawing to save battery.
            screenOff = Intent.ACTION_SCREEN_OFF.equals(i.getAction());
            if (screenOff) { web.onPause(); web.pauseTimers(); }
            else { web.onResume(); web.resumeTimers(); }
            watchPause();
        }
    };

    // ---------- the crash watchdog (Phex, 2026-12-10) ----------
    // Freezes: the page beats (src/app/heartbeat.js, Android.alive); quiet too
    // long and it is made again (Watchdog). Its process gone: made again
    // (onRenderProcessGone). App crashes: CrashLog (installed by App), told in
    // the red bubble on the next start; START_STICKY brings the service back.
    private static final long WATCH_EVERY_MS = 4000;
    private final Watchdog watchdog = new Watchdog();
    private boolean screenOff;
    private boolean watchdogKill;   // the watchdog ended the page's process itself
    private String sayAfterLoad;    // the bubble's words once the page made again is up
    private final Runnable watch = new Runnable() {
        @Override public void run() {
            main.postDelayed(this, WATCH_EVERY_MS);
            if (web == null || frame == null || !watchdog.stalled(SystemClock.uptimeMillis())) return;
            pageFroze();
        }
    };

    private void watchPause() {
        watchdog.pause(screenOff || away, SystemClock.uptimeMillis());
    }

    /** The page stopped beating: end its process (onRenderProcessGone makes it again), or make it again here. */
    private void pageFroze() {
        if (!watchdog.restart(SystemClock.uptimeMillis())) {
            CrashLog.note(this, "The page froze again: left as it is (3 restarts in 3 min)");
            Toasts.show(this, "Pointella's page keeps freezing. Settings › Report saves the details");
            return; // paused until something loads it again
        }
        CrashLog.note(this, "The page froze (no heartbeat for " + (Watchdog.QUIET_MS / 1000) + " s): made again");
        sayAfterLoad = "I froze for a moment and started again.";
        // A page stuck in a loop holds the one process all the app's pages share:
        // only ending that process frees it (the singer's and the marker's pages come back too).
        if (Build.VERSION.SDK_INT >= 29 && WebViewFeature.isFeatureSupported(WebViewFeature.GET_WEB_VIEW_RENDERER)
                && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_VIEW_RENDERER_TERMINATE)) {
            WebViewRenderProcess p = WebViewCompat.getWebViewRenderProcess(web);
            watchdogKill = true;
            if (p != null && p.terminate()) return;
            watchdogKill = false;
        }
        remakeWeb();
    }

    /** The floater's page anew, in a fresh WebView. */
    private void remakeWeb() {
        if (frame == null) return;
        if (web != null) {
            frame.removeView(web);
            web.destroy();
        }
        loadedUrl = null;
        makeWeb();
        if (away) web.onPause();
        load();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    // A newer build on GitHub: the page shows a speech bubble (src/app/update-notice.js).
    private static final long UPDATE_FIRST_MS = 20_000; // after the intro
    private static final long UPDATE_EVERY_MS = 6 * 60 * 60 * 1000L;
    private String updateFound; // the last check's message for the page, or null
    private final Runnable updateCheck = new Runnable() {
        @Override public void run() {
            Updater.check(OverlayService.this, (latest, mine) -> main.post(() -> {
                updateFound = Updater.message(latest, mine);
                tellUpdate();
            }));
            main.postDelayed(this, UPDATE_EVERY_MS);
        }
    };

    /** A crash since the last start, or the page made again just now: Pointella says so in her red bubble. */
    private void tellTrouble() {
        if (web == null) return;
        String say = sayAfterLoad;
        sayAfterLoad = null;
        String crash = CrashLog.takeUnseen(this);
        if (crash != null) say = crash;
        if (say == null) return;
        js("dotface.error(" + org.json.JSONObject.quote(say) + ")");
    }

    private void tellUpdate() {
        if (web != null && updateFound != null) {
            js("window.dotface && dotface.update && dotface.update(" + updateFound + ")");
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        appAudio = new AppAudio(this, new Prefs(this).aiVoice());
        tools = new GameTools(this, json -> main.post(() -> {
            if (web != null) js("window.dotface && dotface.tools && dotface.tools(" + json + ")");
        }));
        igRun = new IgRun(this, tools, new IgRun.Host() {
            @Override public void hideFloater(boolean hide) { igHide(hide); }
            @Override public void done(String result) { openIgEvent(); }
        });
        // Discord's notifications changed (a message came, the voice buttons changed): tell the page.
        DiscordListener.watch(peek -> main.post(() -> {
            if (web == null) return;
            String msg = "{\"state\":" + discordState(discordGame) + ",\"peek\":" + (peek == null ? "null" : peek.toString()) + "}";
            js("window.dotface && dotface.discord && dotface.discord(" + msg + ")");
        }));
        main.postDelayed(updateCheck, UPDATE_FIRST_MS);
        main.postDelayed(watch, WATCH_EVERY_MS);
    }

    /** The game in game mode (its own webhook and posts), "" for none: the page says with discordState. */
    private volatile String discordGame = "";

    /** DiscordListener.state plus the quick posts and replies from Setup, for src/app/discord.js. */
    private String discordState(String game) {
        try {
            Prefs prefs = new Prefs(this); // also before onStartCommand
            org.json.JSONObject o = new org.json.JSONObject(DiscordListener.state(this));
            o.put("posts", DiscordPost.parse(prefs.postsFor(game)));
            org.json.JSONArray replies = new org.json.JSONArray();
            for (String r : prefs.discordReplies().split("\n")) if (!r.trim().isEmpty()) replies.put(r.trim());
            o.put("replies", replies).put("webhook", DiscordPost.valid(prefs.webhookFor(game)))
                    .put("peekOn", prefs.discordPeek());
            return o.toString();
        } catch (org.json.JSONException e) {
            return "{}";
        }
    }

    private void discordToast(String err) {
        if (err != null && !err.isEmpty()) main.post(() -> Toasts.show(this, err));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_LISTEN.equals(action)) {
            listen(intent);
            return START_STICKY;
        }
        if (ACTION_IG_RUN.equals(action)) {
            if (frame != null && igRun != null) {
                String err = igRun.start(intent.getStringExtra(IgEventActivity.EXTRA_JOB));
                if (!err.isEmpty()) { Toasts.show(this, err); openIgEvent(); }
            }
            return START_STICKY;
        }
        if (ACTION_SINGER_OVER_APPS.equals(action)) {
            if (frame != null) openSingerOverlay();
            return START_STICKY;
        }
        if (intent == null && CrashLog.looping(this)) {
            // Android starting the service again after a crash, but it crashed
            // again and again lately: stop here instead of crashing on.
            CrashLog.note(this, "Crashed " + CrashLog.LOOP_CRASHES + " times in " + (CrashLog.LOOP_MS / 60_000)
                    + " min: not started again (open Pointella to start it)");
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_SINGER_DONE.equals(action)) {
            // Not startInForeground again: the app may be in the background now,
            // and the camera type may only be started from the front.
            if (frame != null) comeBack();
            return START_STICKY;
        }
        try {
            startInForeground(intent == null);
        } catch (RuntimeException e) {
            if (intent != null) throw e;
            // Started again by Android after a crash, from the background: Android may refuse it now.
            CrashLog.note(this, "Not started again after the crash: " + CrashLog.summary(e));
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (frame == null) show();
        else applySettings();
        return START_STICKY;
    }

    private void startInForeground() { startInForeground(false); }

    /** again: Android starting the service after a crash, from the background, where the camera and mic types are refused. */
    private void startInForeground(boolean again) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Floating face", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).putExtra(MainActivity.EXTRA_SETTINGS, true),
                PendingIntent.FLAG_IMMUTABLE);
        PendingIntent close = PendingIntent.getService(this, 1,
                new Intent(this, OverlayService.class).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification note = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_face)
                .setContentTitle("Pointella is floating")
                .setContentText("Drag to move, pinch to resize, hold for the menu")
                .setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, "Close", close).build())
                .setOngoing(true)
                .build();
        // The camera and microphone types only once they are allowed. They count
        // only when this runs while the app's screen is in front (MainActivity
        // starts the service again after one was allowed).
        int media = 0;
        if (Build.VERSION.SDK_INT >= 30 && !again) {
            if (cameraAllowed()) media |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
            if (micAllowed()) media |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
        }
        // Listen: the media projection type, needed before the projection is
        // taken, and only right after Android's question was answered yes.
        if (projecting && Build.VERSION.SDK_INT >= 29) media |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
        try {
            startTyped(note, media);
        } catch (SecurityException e) {
            if ((media & ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION) == 0) throw e;
            projecting = false;
            media &= ~ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
            startTyped(note, media);
        }
        cameraType = (media & ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA) != 0;
        micType = (media & ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE) != 0;
    }

    private void startTyped(Notification note, int media) {
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTE_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE | media);
        } else if (media != 0) {
            startForeground(NOTE_ID, note, media);
        } else {
            startForeground(NOTE_ID, note);
        }
    }

    /** Android's answer to the listen-along question: start capturing, or say no. */
    @SuppressWarnings("deprecation") // getParcelableExtra(String): the typed one needs Android 13
    private void listen(Intent intent) {
        unhideAfterQuestion();
        int code = intent.getIntExtra(EXTRA_CODE, Activity.RESULT_CANCELED);
        Intent data = intent.getParcelableExtra(EXTRA_DATA);
        if (code != Activity.RESULT_OK || data == null || Build.VERSION.SDK_INT < 29) {
            appAudio.denied();
            return;
        }
        projecting = true;
        startInForeground(); // the projection type first, as Android 14 requires
        if (!projecting) {
            appAudio.denied();
            return;
        }
        try {
            MediaProjection p = getSystemService(MediaProjectionManager.class).getMediaProjection(code, data);
            if (p == null) throw new IllegalStateException("no projection");
            appAudio.start(p);
        } catch (RuntimeException e) {
            appAudio.stop();
            Toasts.show(this, "Listen did not start: " + e.getMessage());
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void show() {
        prefs = new Prefs(this);
        wm = getSystemService(WindowManager.class);
        screenW = getResources().getDisplayMetrics().widthPixels;
        screenH = getResources().getDisplayMetrics().heightPixels;
        singerOverlay = new SingerOverlay(this, wm, new SingerOverlay.Host() {
            @Override public boolean pageMay(String resource) { return OverlayService.this.pageMay(resource); }
            @Override public void singerOverlayClosed() { comeBack(); }
            @Override public void singerFullScreen() { openSinger(); } // the floater stays away
            @Override public void quit() { stopSelf(); }
        });

        lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                        | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        sizeWindow(dp(prefs.widthDp()));
        int sw = getResources().getDisplayMetrics().widthPixels;
        int sh = getResources().getDisplayMetrics().heightPixels;
        lp.x = prefs.x() >= 0 ? prefs.x() : sw - lp.width - dp(12);
        lp.y = prefs.y() >= 0 ? prefs.y() : sh / 3;
        // The start: a small head in the middle first (intro() plays once the page is there).
        introTo = new int[] { lp.width, lp.height };
        sizeWindow(Math.round(lp.width * 0.4f));
        lp.x = (sw - lp.width) / 2;
        lp.y = (sh - lp.height) / 2;

        frame = new DragFrame(this);
        makeWeb();
        wm.addView(frame, lp);
        load();

        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_SCREEN_OFF);
        f.addAction(Intent.ACTION_SCREEN_ON);
        registerReceiver(screen, f);
        running = true;
    }

    /** The floater's page, in the window's frame. Made again if its process dies. */
    private void makeWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", this::asset)
                .build();
        web.setWebChromeClient(new WebChromeClient() {
            // The page's camera (Me) and microphone (Mic): only with the app's own permission.
            @Override public void onPermissionRequest(PermissionRequest request) {
                for (String r : request.getResources()) {
                    if (!pageMay(r)) {
                        request.deny();
                        String why = whyNot(r);
                        main.post(() -> Toasts.show(OverlayService.this, why));
                        return;
                    }
                }
                request.grant(request.getResources());
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return WebAssets.openOutside(OverlayService.this, request); // links leave for the browser
            }
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                if (view != web) return;
                watchdog.loaded(SystemClock.uptimeMillis());
                watchPause();
            }
            @Override
            public void onPageFinished(WebView view, String url) {
                if (view == web) main.postDelayed(OverlayService.this::tellTrouble, introTo != null ? 4500 : 1500);
                if (introTo != null) main.postDelayed(OverlayService.this::intro, 350); // its first frames first
                if (updateFound != null) main.postDelayed(OverlayService.this::tellUpdate, 3000); // a page made again
            }
            /**
             * The app's pages share one process: when it dies (out of memory,
             * say in a long Split voice) the floater's page goes too. It is
             * made again instead of taking the app down.
             */
            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                if (view != web || frame == null) return true;
                if (watchdogKill) {
                    watchdogKill = false; // pageFroze() counted and noted it
                } else {
                    boolean crashed = detail != null && detail.didCrash();
                    CrashLog.note(OverlayService.this, crashed ? "The page's process crashed: made again"
                            : "Android ended the page's process (low memory?): made again");
                    sayAfterLoad = crashed ? "My page crashed and I started again." : null;
                    if (!watchdog.restart(SystemClock.uptimeMillis())) {
                        CrashLog.note(OverlayService.this, "The page's process died 3 times in 3 min: Pointella closed");
                        Toasts.show(OverlayService.this, "Pointella closed: her page kept crashing. Settings › Report has the details");
                        frame.removeView(view);
                        view.destroy();
                        web = null;
                        stopSelf();
                        return true;
                    }
                }
                remakeWeb();
                return true;
            }
        });

        web.addJavascriptInterface(new Bridge(), "Android");
        frame.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    }

    /** Files in the app's assets, with the types that modules and WebAssembly need. */
    private WebResourceResponse asset(String path) {
        try {
            InputStream in = getAssets().open(path);
            return new WebResourceResponse(mime(path), null, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", null, 404, "Not found", null, null);
        }
    }

    private static String mime(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".jpg")) return "image/jpeg";
        return "application/octet-stream";
    }

    private boolean cameraAllowed() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean micAllowed() {
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    /** Why pageMay said no, for a toast (so a refusal on a phone can be told apart). */
    private String whyNot(String resource) {
        boolean cam = PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource);
        boolean mic = PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource);
        if (!cam && !mic) return "Blocked: " + resource;
        String what = cam ? "camera" : "microphone";
        if (cam ? !cameraAllowed() : !micAllowed()) return "The " + what + " is not allowed for Pointella yet";
        return "The floater runs without the " + what + " type (Android " + Build.VERSION.SDK_INT
                + "): open the app once from its icon, then try again";
    }

    /** May a page here use this WebView resource now (camera or microphone)? */
    private boolean pageMay(String resource) {
        boolean old = Build.VERSION.SDK_INT < 30;
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) return cameraAllowed() && (old || cameraType);
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return micAllowed() && (old || micType);
        return false;
    }

    private void load() {
        String url = prefs.url();
        if (!url.equals(loadedUrl)) {
            loadedUrl = url;
            web.loadUrl(url);
        }
    }

    /** The face's width: Setup's size, or game mode's fixed small one. */
    private int faceWidth() {
        return dp(quickMode ? QuickPlace.GAME_WIDTH_DP : prefs.widthDp());
    }

    private void applySettings() {
        if (menuOpen) return; // picked up when the menu closes
        sizeWindow(faceWidth());
        wm.updateViewLayout(frame, lp);
        load();
    }

    private void sizeWindow(int width) {
        lp.width = width;
        lp.height = Math.round(width * Prefs.ASPECT);
    }

    private int dp(float v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    // ---------- the ring menu ----------

    /** Long press: the face jumps to the middle, the window grows, the page opens the ring. */
    private void openMenu() {
        if (menuOpen || frame == null) return;
        menuOpen = true;
        frame.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
        beforeMenu = new int[] { lp.x, lp.y, lp.width, lp.height };
        float density = getResources().getDisplayMetrics().density;
        int faceDp = Math.min(Math.round(lp.width / density), MENU_FACE_MAX_DP);
        int sw = getResources().getDisplayMetrics().widthPixels;
        int sh = getResources().getDisplayMetrics().heightPixels;
        int side = Math.min(Math.min(sw, sh), dp(ringSide(faceDp)));
        js("dotface.menu(true, " + faceDp + ")");
        // The ring pops out only once the window has grown, so no item is cut by its edge.
        moveTo((sw - side) / 2, (sh - side) / 2, side, side, () -> {
            if (web != null && menuOpen && !closing) js("dotface.opened && dotface.opened()");
        });
    }

    /**
     * Game mode, a short tap: the window widens on the side with more room,
     * the face stays where it is, and the page shows the quick list there.
     */
    private void openQuick() {
        if (menuOpen || frame == null || web == null) return;
        menuOpen = true;
        quickOpen = true;
        frame.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
        beforeMenu = new int[] { lp.x, lp.y, lp.width, lp.height };
        int sw = getResources().getDisplayMetrics().widthPixels;
        int sh = getResources().getDisplayMetrics().heightPixels;
        int[] r = QuickPlace.place(lp.x, lp.y, lp.width, lp.height, sw, sh, dp(QUICK_LIST_DP), dp(QUICK_ROWS_DP));
        float d = getResources().getDisplayMetrics().density;
        // Where the face sits in the new window, in CSS px (dp).
        String geo = String.format(java.util.Locale.ROOT, "{x:%.1f,y:%.1f,w:%.1f,h:%.1f,W:%.1f,H:%.1f,side:'%s'}",
                (lp.x - r[0]) / d, (lp.y - r[1]) / d, lp.width / d, lp.height / d, r[2] / d, r[3] / d, r[4] == 1 ? "right" : "left");
        // The page places the face first, then the window grows around it: no jump.
        web.evaluateJavascript(safe("dotface.quick(true, " + geo + ")"), v -> {
            if (frame == null || !quickOpen) return;
            lp.x = r[0]; lp.y = r[1]; lp.width = r[2]; lp.height = r[3];
            wm.updateViewLayout(frame, lp);
        });
    }

    /** Room for the rings, in dp: as overlay.html places them (radius = face * 0.62 + 34;
     *  the games ring at 1.08 times that, with circles of 68). */
    private static int ringSide(int faceDp) {
        return Math.round(2 * (1.08f * (faceDp * 0.62f + 34) + 34 + 30)); // + room for the pop's overshoot and the halo's soft edge
    }

    /** A game from the menu: the window fills the screen, then the page starts it. */
    private boolean gaming; // a game fills the screen: a touch outside (the system bars) must not end it

    private void startGame(String name) {
        if (!menuOpen || frame == null) return;
        gaming = true;
        setWander(false);
        stopFlying();
        int sw = getResources().getDisplayMetrics().widthPixels;
        int sh = getResources().getDisplayMetrics().heightPixels;
        String safe = name.replaceAll("[^a-z]", "");
        moveTo(0, 0, sw, sh, () -> {
            if (web != null) js("dotface.gameStart('" + safe + "')");
        });
    }

    /** The page's ring is gone: the window goes back to where it was, then the face fills it again. */
    private void closeMenu() {
        if (!menuOpen || frame == null || closing) return;
        closing = true;
        if (quickOpen) { // no folding ring: the face fills its own window again at once
            web.evaluateJavascript(safe("dotface.menu(false)"), v -> {
                int[] b = beforeMenu;
                if (frame != null) {
                    lp.x = b[0]; lp.y = b[1]; lp.width = b[2]; lp.height = b[3];
                    wm.updateViewLayout(frame, lp);
                }
                menuOpen = false;
                quickOpen = false;
                closing = false;
                applySettings();
            });
            return;
        }
        // First the ring folds in (0.15 s in overlay.html), then the window
        // shrinks: shrinking at once would cut the items still on their way.
        js("dotface.closing()");
        main.postDelayed(() -> {
            if (frame == null || !menuOpen) { closing = false; return; }
            int[] b = beforeMenu;
            moveTo(b[0], b[1], b[2], b[3], () -> {
                menuOpen = false;
                closing = false;
                if (web != null) js("dotface.menu(false)");
                applySettings(); // in case they changed meanwhile
            });
        }, FOLD_MS);
    }

    /** Animates the window to a place and size. */
    private void moveTo(int x, int y, int w, int h, Runnable done) {
        moveTo(x, y, w, h, MOVE_MS, new DecelerateInterpolator(), done);
    }

    private void moveTo(int x, int y, int w, int h, long ms, android.animation.TimeInterpolator how, Runnable done) {
        if (moving != null) moving.cancel();
        int x0 = lp.x, y0 = lp.y, w0 = lp.width, h0 = lp.height;
        moving = ValueAnimator.ofFloat(0f, 1f);
        moving.setDuration(ms);
        moving.setInterpolator(how);
        moving.addUpdateListener(a -> {
            if (frame == null) return;
            float t = (float) a.getAnimatedValue();
            lp.x = Math.round(x0 + (x - x0) * t);
            lp.y = Math.round(y0 + (y - y0) * t);
            lp.width = Math.round(w0 + (w - w0) * t);
            lp.height = Math.round(h0 + (h - h0) * t);
            wm.updateViewLayout(frame, lp);
        });
        if (done != null) {
            moving.addListener(new android.animation.AnimatorListenerAdapter() {
                @Override public void onAnimationEnd(android.animation.Animator a) { done.run(); }
            });
        }
        moving.start();
    }

    // ---------- the singer (Singer in the menu) ----------

    // ---------- listen: Android's question ----------
    // The floater is an overlay, above every app and above Android's question
    // too: its (grown, see-through) window would take the taps meant for Start.
    // So it steps out of the way while the question is open.
    private boolean questionHidden;

    // ---------- IG event: the floater out of the game's way while IgRun works ----------
    private IgRun igRun;
    private boolean igHidden;

    private void igHide(boolean hide) {
        if (frame == null || away || hide == igHidden) return;
        igHidden = hide;
        frame.setVisibility(hide ? android.view.View.INVISIBLE : android.view.View.VISIBLE);
        if (hide) lp.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        else lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        wm.updateViewLayout(frame, lp);
    }

    /** The IG event page (game mode › More › Event, and again after a job). */
    private void openIgEvent() {
        try {
            startActivity(new Intent(this, IgEventActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
        } catch (RuntimeException e) {
            Toasts.show(this, "The event page did not open: " + e.getMessage());
        }
    }
    private final Runnable questionTimeout = this::unhideAfterQuestion;

    private void hideForQuestion() {
        if (frame == null || away || questionHidden) return;
        questionHidden = true;
        frame.setVisibility(android.view.View.INVISIBLE);
        lp.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        wm.updateViewLayout(frame, lp);
        main.postDelayed(questionTimeout, 90_000); // never answered: back anyway
    }

    private void unhideAfterQuestion() {
        main.removeCallbacks(questionTimeout);
        if (!questionHidden || frame == null) return;
        questionHidden = false;
        if (away) return; // the singer has it now
        lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        wm.updateViewLayout(frame, lp);
        frame.setVisibility(android.view.View.VISIBLE);
    }

    /** Hides the floater while a singer is open. */
    private void goAway() {
        setWander(false);
        stopFlying();
        away = true;
        watchPause();
        frame.setVisibility(android.view.View.INVISIBLE);
        web.onPause();
        // A hidden window still takes the touches on its patch of screen: let them through.
        lp.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        wm.updateViewLayout(frame, lp);
    }

    /** Singer › Over apps: the singer, see-through, over every app (SingerOverlay). */
    private void openSingerOverlay() {
        if (frame == null || singerOverlay == null || singerOverlay.showing()) return;
        if (!away) goAway(); // away already when it comes from the full screen singer
        try {
            singerOverlay.show();
        } catch (RuntimeException e) {
            comeBack();
            Toasts.show(this, "The singer did not open: " + e.getMessage());
        }
    }

    /** Singer in the menu: the floater hides and the singer opens full screen. The page closes the menu itself. */
    private void openSinger() {
        if (frame == null) return;
        if (!away) goAway(); // away already when it comes from the singer over apps
        try {
            startActivity(new Intent(this, SingActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    .putExtra(SingActivity.EXTRA_LIBRARY, takeLibrary()));
        } catch (RuntimeException e) {
            comeBack();
            Toasts.show(this, "The singer did not open: " + e.getMessage());
        }
    }

    private boolean libraryNext; // the singer opens with its music Library showing (Music in the menu)

    private boolean takeLibrary() {
        boolean was = libraryNext;
        libraryNext = false;
        return was;
    }

    /** The singer closed: the floater is back where it was. */
    private void comeBack() {
        if (!away || frame == null) return;
        away = false;
        watchPause();
        if (moving != null) moving.cancel();
        if (menuOpen && beforeMenu != null) { // the menu's close was cut short: back to the floater's place
            menuOpen = false;
            lp.x = beforeMenu[0]; lp.y = beforeMenu[1]; lp.width = beforeMenu[2]; lp.height = beforeMenu[3];
            js("dotface.menu(false)");
        }
        lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        wm.updateViewLayout(frame, lp);
        frame.setVisibility(android.view.View.VISIBLE);
        web.onResume();
        js("dotface.singerDone && dotface.singerDone()");
    }

    // ---------- the start ----------

    private int[] introTo; // the floater's size, while the start still has to play

    /**
     * The start sequence: the small head in the middle quickly grows into a big
     * head (wide eyes, a flash of every dot colour), shrinks to its size and
     * walks off to the top left, where it stays.
     */
    private void intro() {
        int[] to = introTo;
        introTo = null;
        if (to == null || frame == null || web == null || menuOpen || away) return;
        int sw = getResources().getDisplayMetrics().widthPixels;
        int sh = getResources().getDisplayMetrics().heightPixels;
        int bigW = Math.round(Math.min(sw, sh / Prefs.ASPECT) * 0.8f), bigH = Math.round(bigW * Prefs.ASPECT);
        moveTo((sw - bigW) / 2, (sh - bigH) / 2, bigW, bigH, 380, new android.view.animation.OvershootInterpolator(1.6f), () -> {
            if (web == null) return;
            js("dotface.intro && dotface.intro('big')");
            main.postDelayed(() -> {
                if (frame == null || menuOpen || away) return;
                moveTo((sw - to[0]) / 2, (sh - to[1]) / 2, to[0], to[1], 420, new AccelerateDecelerateInterpolator(), () -> {
                    if (frame == null || menuOpen || away || web == null) return;
                    int tx = dp(12), ty = dp(36); // the top left, below the status bar
                    float dist = (float) Math.hypot(tx - lp.x, ty - lp.y);
                    long ms = Math.max(700, Math.min(1800, Math.round(dist / dp(260) * 1000)));
                    js("dotface.walk(-1)");
                    moveTo(tx, ty, to[0], to[1], ms, new AccelerateDecelerateInterpolator(), () -> {
                        if (web == null) return;
                        js("dotface.walk(0); dotface.intro && dotface.intro('done')");
                        prefs.place(lp.x, lp.y);
                    });
                });
            }, 1100);
        });
    }

    // ---------- the phone turns ----------

    private int screenW, screenH; // the screen the window was last placed on

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        // The new size can lag a moment behind the change.
        main.postDelayed(this::screenTurned, 120);
    }

    /** Portrait <-> landscape: the face walks to the same part of the new screen
     *  (a game or the menu refits at once). */
    private void screenTurned() {
        if (frame == null) return;
        int sw = getResources().getDisplayMetrics().widthPixels;
        int sh = getResources().getDisplayMetrics().heightPixels;
        int ow = screenW, oh = screenH;
        if (sw == ow && sh == oh) return;
        screenW = sw;
        screenH = sh;
        if (ow <= 0 || oh <= 0) return;
        if (gaming) { moveTo(0, 0, sw, sh, null); return; } // the game fills the new screen
        // Where the face's middle was, as a share of the old screen, on the new one.
        if (menuOpen) {
            if (beforeMenu != null) { // where it goes back to after the menu
                beforeMenu[0] = clamp(Math.round((beforeMenu[0] + beforeMenu[2] / 2f) / ow * sw - beforeMenu[2] / 2f), sw - beforeMenu[2]);
                beforeMenu[1] = clamp(Math.round((beforeMenu[1] + beforeMenu[3] / 2f) / oh * sh - beforeMenu[3] / 2f), sh - beforeMenu[3]);
            }
            moveTo((sw - lp.width) / 2, (sh - lp.height) / 2, lp.width, lp.height, null);
            return;
        }
        if (quickMode && !away) { if (flying) stopFlying(); else goHome(); return; } // game mode: its spot, kept on the new screen
        int tx = clamp(Math.round((lp.x + lp.width / 2f) / ow * sw - lp.width / 2f), sw - lp.width);
        int ty = clamp(Math.round((lp.y + lp.height / 2f) / oh * sh - lp.height / 2f), sh - lp.height);
        if (away) { lp.x = tx; lp.y = ty; wm.updateViewLayout(frame, lp); return; } // hidden: just there when it comes back
        if (wandering) { posX = tx; posY = ty; lp.x = tx; lp.y = ty; wm.updateViewLayout(frame, lp); return; }
        if (flying) stopFlying();
        // A walk, not a jump: at a stroll's pace, the head turned where it goes.
        float dist = (float) Math.hypot(tx - lp.x, ty - lp.y);
        long ms = Math.max(500, Math.min(1600, Math.round(dist / dp(260) * 1000)));
        if (web != null && dist > dp(4)) js("dotface.walk(" + (tx > lp.x ? 1 : -1) + ")");
        moveTo(tx, ty, lp.width, lp.height, ms, new AccelerateDecelerateInterpolator(), () -> {
            if (web != null) js("dotface.walk(0)");
            prefs.place(lp.x, lp.y);
        });
    }

    /** v kept within 0..max (0 if max is below 0). */
    private static int clamp(int v, int max) { return Math.max(0, Math.min(v, Math.max(0, max))); }

    // ---------- wander ----------

    private void setWander(boolean on) {
        if (on == wandering || frame == null) return;
        wandering = on;
        if (on) {
            heading = rng.nextFloat() * 6.283f;
            turn = 0;
            posX = lp.x;
            posY = lp.y;
            lastFrame = 0;
            Choreographer.getInstance().postFrameCallback(walker);
        } else {
            Choreographer.getInstance().removeFrameCallback(walker);
            prefs.place(lp.x, lp.y);
            if (web != null) js("dotface.walk(0)");
        }
    }

    /** One step of the stroll: a slow, wavering walk that turns away from the screen's edges. */
    private final Choreographer.FrameCallback walker = new Choreographer.FrameCallback() {
        @Override public void doFrame(long now) {
            if (!wandering || frame == null) return;
            Choreographer.getInstance().postFrameCallback(this);
            float dt = lastFrame == 0 ? 0 : Math.min(0.05f, (now - lastFrame) / 1e9f);
            lastFrame = now;
            if (menuOpen || frame.busy() || flying) { posX = lp.x; posY = lp.y; return; }
            float speed = dp(55);
            if (rng.nextFloat() < dt * 0.6f) turn = (rng.nextFloat() - 0.5f) * 1.6f; // a new mind now and then
            if (rng.nextFloat() < dt * 0.15f) turn = 0;
            heading += turn * dt;
            vx = (float) Math.cos(heading) * speed;
            vy = (float) Math.sin(heading) * speed;
            int sw = getResources().getDisplayMetrics().widthPixels;
            int sh = getResources().getDisplayMetrics().heightPixels;
            posX += vx * dt;
            posY += vy * dt;
            // Bounce off the edges, keeping the whole face on screen.
            if (posX < 0) { posX = 0; heading = (float) Math.PI - heading; }
            if (posX > sw - lp.width) { posX = sw - lp.width; heading = (float) Math.PI - heading; }
            if (posY < 0) { posY = 0; heading = -heading; }
            if (posY > sh - lp.height) { posY = sh - lp.height; heading = -heading; }
            lp.x = Math.round(posX);
            lp.y = Math.round(posY);
            wm.updateViewLayout(frame, lp);
            if (now - lastTold > 200_000_000L && web != null) { // the head turns where it goes
                lastTold = now;
                js("dotface.walk(" + (vx / speed) + ")");
            }
        }
    };

    // ---------- thrown ----------

    private float shortSide() {
        return Math.min(getResources().getDisplayMetrics().widthPixels, getResources().getDisplayMetrics().heightPixels);
    }

    /** A flick: vx, vy in px a second. */
    private void fling(float vx, float vy) {
        if (frame == null) return;
        flyX = lp.x;
        flyY = lp.y;
        flyVx = vx;
        flyVy = vy;
        flyLast = 0;
        flyStart = System.currentTimeMillis();
        float s = shortSide();
        js("dotface.kick(" + (vx / s) + "," + (vy / s) + ")");
        if (!flying) {
            flying = true;
            Choreographer.getInstance().postFrameCallback(flyer);
        }
    }

    private void stopFlying() {
        if (!flying) return;
        flying = false;
        Choreographer.getInstance().removeFrameCallback(flyer);
        posX = lp.x;
        posY = lp.y; // wander goes on from here
        if (quickMode) { goHome(); return; } // game mode: back to its place, quickly
        prefs.place(lp.x, lp.y);
    }

    /** Runs a call into the page: only once it is there, and what it throws goes to its error bubble (PageCall). */
    private void js(String code) {
        if (web != null) web.evaluateJavascript(safe(code), null);
    }

    private static String safe(String code) { return PageCall.wrap(code); }

    /** Game mode's spot: {x, y, w, h} of the face's window there. */
    private int[] spot() {
        int w = dp(QuickPlace.GAME_WIDTH_DP), h = Math.round(w * Prefs.ASPECT);
        int[] at = QuickPlace.home(prefs.gameX(), prefs.gameY(), lp.x + lp.width / 2, lp.y + lp.height / 2, w, h,
                getResources().getDisplayMetrics().widthPixels, getResources().getDisplayMetrics().heightPixels);
        return new int[] { at[0], at[1], w, h };
    }

    /** Game mode: the face glides to its spot at its fixed size; the marker fades meanwhile. */
    private void goHome() {
        if (frame == null) return;
        int[] at = spot();
        if (ghost != null) ghost.hide();
        moveTo(at[0], at[1], at[2], at[3], QuickPlace.GAME_HOME_MS, new DecelerateInterpolator(), () -> {
            if (web != null) js("dotface.spotLook(0, 0)");
        });
    }

    /** Game mode, dragged or thrown off its spot: the marker shows there, the face looks to it. */
    private void awayFromSpot() {
        int[] at = spot();
        if (ghost == null) ghost = new GhostFace(this, wm, this::asset);
        ghost.show(at[0], at[1], at[2], at[3]);
        lookToSpot();
    }

    private void lookToSpot() {
        if (web == null) return;
        int[] at = spot();
        int dx = at[0] + at[2] / 2 - (lp.x + lp.width / 2), dy = at[1] + at[3] / 2 - (lp.y + lp.height / 2);
        js("dotface.spotLook(" + dx + "," + dy + ")");
    }

    private final Choreographer.FrameCallback flyer = new Choreographer.FrameCallback() {
        @Override public void doFrame(long now) {
            if (!flying || frame == null) return;
            if (menuOpen || frame.busy()) { stopFlying(); return; }
            Choreographer.getInstance().postFrameCallback(this);
            float dt = flyLast == 0 ? 0 : Math.min(0.05f, (now - flyLast) / 1e9f);
            flyLast = now;
            float k = (float) Math.exp(-FLY_FRICTION * dt);
            flyVx *= k;
            flyVy *= k;
            flyX += flyVx * dt;
            flyY += flyVy * dt;
            int sw = getResources().getDisplayMetrics().widthPixels;
            int sh = getResources().getDisplayMetrics().heightPixels;
            String edge = null;
            float hit = 0;
            if (flyX < 0) { flyX = 0; hit = Math.abs(flyVx); flyVx = -flyVx * FLY_BOUNCE; edge = "left"; }
            if (flyX > sw - lp.width) { flyX = sw - lp.width; hit = Math.abs(flyVx); flyVx = -flyVx * FLY_BOUNCE; edge = "right"; }
            if (flyY < 0) { flyY = 0; hit = Math.abs(flyVy); flyVy = -flyVy * FLY_BOUNCE; edge = "top"; }
            if (flyY > sh - lp.height) { flyY = sh - lp.height; hit = Math.abs(flyVy); flyVy = -flyVy * FLY_BOUNCE; edge = "bottom"; }
            if (edge != null && hit > dp(150) && web != null) {
                frame.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                js("dotface.wall('" + edge + "'," + (hit / shortSide()) + ")");
            }
            lp.x = Math.round(flyX);
            lp.y = Math.round(flyY);
            wm.updateViewLayout(frame, lp);
            if (quickMode) lookToSpot();
            if (Math.hypot(flyVx, flyVy) < dp(30)
                    || (quickMode && System.currentTimeMillis() - flyStart > QuickPlace.GAME_FLIGHT_MS)) stopFlying();
        }
    };

    /** Writes a text file to the phone's Downloads (the monitor's report). */
    static String saveTextFile(android.content.Context c, String name, String text) throws IOException {
        String safe = (name == null || name.isEmpty() ? "pointella.txt" : name).replaceAll("[\\\\/:*?\"<>|]", "_");
        byte[] bytes = text.getBytes(java.nio.charset.StandardCharsets.UTF_8);
        if (Build.VERSION.SDK_INT >= 29) {
            android.content.ContentValues v = new android.content.ContentValues();
            v.put(android.provider.MediaStore.Downloads.DISPLAY_NAME, safe);
            v.put(android.provider.MediaStore.Downloads.MIME_TYPE, "text/plain");
            android.net.Uri uri = c.getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new IOException("Downloads is not available");
            try (java.io.OutputStream out = c.getContentResolver().openOutputStream(uri)) {
                if (out == null) throw new IOException("Downloads is not available");
                out.write(bytes);
            }
            return "Download/" + safe;
        }
        // Before Android 10, without asking for storage: the app's own Downloads folder.
        java.io.File dir = c.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) throw new IOException("no storage");
        java.io.File f = new java.io.File(dir, safe);
        try (java.io.FileOutputStream out = new java.io.FileOutputStream(f)) { out.write(bytes); }
        return f.getAbsolutePath();
    }

    /** Writes a PNG to the phone's Pictures/Pointella (gallery apps find it there). */
    private String savePng(String name, byte[] png) throws IOException {
        String safe = (name == null || name.isEmpty() ? "dotface.png" : name).replaceAll("[\\\\/:*?\"<>|]", "_");
        if (Build.VERSION.SDK_INT >= 29) {
            android.content.ContentValues v = new android.content.ContentValues();
            v.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, safe);
            v.put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/png");
            v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/Pointella");
            android.net.Uri uri = getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new IOException("Pictures is not available");
            try (java.io.OutputStream out = getContentResolver().openOutputStream(uri)) {
                if (out == null) throw new IOException("Pictures is not available");
                out.write(png);
            }
            return "Pictures/Pointella/" + safe;
        }
        // Before Android 10, without asking for storage: the app's own Pictures folder.
        java.io.File dir = getExternalFilesDir(android.os.Environment.DIRECTORY_PICTURES);
        if (dir == null) throw new IOException("no storage");
        java.io.File f = new java.io.File(dir, safe);
        try (java.io.FileOutputStream out = new java.io.FileOutputStream(f)) { out.write(png); }
        return f.getAbsolutePath();
    }

    /** What the page may ask of the app (window.Android in overlay.html). */
    private class Bridge {
        @JavascriptInterface public void closeMenu() { main.post(OverlayService.this::closeMenu); }
        /** The page's heartbeat (src/app/heartbeat.js): frames drawn since the last one. */
        @JavascriptInterface public void alive(int frames) { main.post(() -> watchdog.beat(SystemClock.uptimeMillis())); }
        /** Crashes and page troubles, newest first, for Settings › Report. */
        @JavascriptInterface public String crashLog() { return CrashLog.log(OverlayService.this); }
        @JavascriptInterface public void quit() { main.post(OverlayService.this::stopSelf); }
        @JavascriptInterface public void toast(String text) {
            main.post(() -> Toasts.show(OverlayService.this, text));
        }
        @JavascriptInterface public void game(String name) { main.post(() -> startGame(name == null ? "" : name)); }
        /** The singer with its music Library open (Music in the menu). */
        @JavascriptInterface public void singerLibrary() { main.post(() -> { libraryNext = true; openSinger(); }); }
        /** The game ended: back to the floater, as when the menu closes. */
        @JavascriptInterface public void gameOver() { main.post(() -> { gaming = false; closeMenu(); }); }
        /** A picture from a game (Dot sculpt): a PNG, base64, into Pictures/Pointella. Says where, or "". */
        @JavascriptInterface public String savePicture(String name, String base64) {
            try {
                String where = savePng(name, android.util.Base64.decode(base64, android.util.Base64.DEFAULT));
                main.post(() -> Toasts.show(OverlayService.this, "Saved: " + where));
                return where;
            } catch (IOException | RuntimeException e) {
                main.post(() -> Toasts.show(OverlayService.this, "Not saved: " + e.getMessage()));
                return "";
            }
        }
        /** Settings › Monitor: the app's CPU, memory, battery and thermal numbers, as JSON (PerfStats). */
        @JavascriptInterface public String perfStats() { return PerfStats.json(OverlayService.this); }
        /** An error on the page (test-errors.js, src/app/oops.js): the page shows it; here it goes to the log. */
        @JavascriptInterface public void pageError(String text) { android.util.Log.w("Pointella", "page error: " + text); }
        /** A text file (the monitor's report) into Downloads. Says where, or "". */
        @JavascriptInterface public String saveText(String name, String text) {
            try {
                String where = saveTextFile(OverlayService.this, name, text == null ? "" : text);
                main.post(() -> Toasts.show(OverlayService.this, "Saved: " + where));
                return where;
            } catch (IOException | RuntimeException e) {
                main.post(() -> Toasts.show(OverlayService.this, "Not saved: " + e.getMessage()));
                return "";
            }
        }
        @JavascriptInterface public void singer() { main.post(OverlayService.this::openSinger); }
        @JavascriptInterface public void singerOverlay() { main.post(OverlayService.this::openSingerOverlay); }
        @JavascriptInterface public void wander(boolean on) { main.post(() -> setWander(on)); }
        @JavascriptInterface public void setDarkness(int percent) {
            main.post(() -> {
                prefs.darkness(percent);
                loadedUrl = prefs.url(); // the page has it already: no reload
            });
        }
        /** True if the camera may be used now; else asks for it in the app and says false. */
        @JavascriptInterface public boolean camera() {
            if (pageMay(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) return true;
            main.post(() -> {
                Toasts.show(OverlayService.this, "Allow the camera, then hold the face and tap Me again");
                startActivity(new Intent(OverlayService.this, MainActivity.class)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        .putExtra(MainActivity.EXTRA_ASK_CAMERA, true));
                closeMenu();
            });
            return false;
        }
        /**
         * Listen along: the mouth follows other apps' sound. Says "asking"
         * (the app asks for recording if needed, then Android asks; follow
         * listenState()), "on" (already) or "old" (Android 9 or older can't).
         */
        @JavascriptInterface public String listen() {
            if (Build.VERSION.SDK_INT < 29) return "old";
            if ("on".equals(appAudio.state())) return "on";
            // Recording (if not yet allowed) and Android's question, one after the other.
            appAudio.asking();
            main.post(() -> {
                hideForQuestion();
                startActivity(new Intent(OverlayService.this, MainActivity.class)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        .putExtra(MainActivity.EXTRA_ASK_LISTEN, true));
                closeMenu();
            });
            return "asking";
        }
        /** off, asking, on, denied, or "error: ..." */
        @JavascriptInterface public String listenState() { return appAudio.state(); }
        /** The sound since the last call: base64, 16-bit stereo, 24 kHz; "" if none. */
        @JavascriptInterface public String listenRead() { return appAudio.read(); }
        /** The rate of what listenRead() gives, in Hz. */
        @JavascriptInterface public int listenRate() { return appAudio.rate(); }
        /** "ai": listenRead() gives the voice alone (the AI filter); "plain": the whole mix. */
        @JavascriptInterface public String listenMode() { return appAudio.mode(); }
        /** The AI filter on or off (kept for next time). */
        @JavascriptInterface public void listenAi(boolean on) {
            new Prefs(OverlayService.this).aiVoice(on);
            appAudio.setAi(on);
        }
        /** Is the AI filter switched on (it may still be loading)? */
        @JavascriptInterface public boolean listenAiOn() { return new Prefs(OverlayService.this).aiVoice(); }
        /** Why the AI filter is off, or how fast it runs; "" if nothing to say. */
        @JavascriptInterface public String listenNote() { return appAudio.aiNote(); }
        @JavascriptInterface public void listenStop() {
            appAudio.stop();
            main.post(() -> projecting = false);
        }
        /** True if the microphone may be used now; else asks for it in the app and says false. */
        @JavascriptInterface public boolean mic() {
            if (pageMay(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) return true;
            main.post(() -> {
                Toasts.show(OverlayService.this, "Allow the microphone, then hold the face and tap Mic again");
                startActivity(new Intent(OverlayService.this, MainActivity.class)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        .putExtra(MainActivity.EXTRA_ASK_MIC, true));
                closeMenu();
            });
            return false;
        }
        // Tools (GameTools): Shizuku's state, its next setup step, the app under
        // the floater (answer via dotface.tools), the games, Restart and Switch account.
        @JavascriptInterface public String toolsState() { return tools.state(); }
        @JavascriptInterface public void toolsSetup() { tools.setup(); }
        @JavascriptInterface public void toolsPeek() { tools.peek(); }
        /** A short tap turned game mode on (the page): its list opens as in game mode. */
        @JavascriptInterface public void openQuick() { main.post(() -> { if (quickMode) OverlayService.this.openQuick(); }); }
        @JavascriptInterface public void toolsReadAccounts() { tools.readAccountsNow(); }
        // Game mode › Switch: account recipes (GameTools, RecipeTeach).
        @JavascriptInterface public String recipes(String pkg) { return tools.recipes(pkg == null ? "" : pkg); }
        @JavascriptInterface public void recipeRun(String pkg, String id) {
            main.post(() -> { closeMenu(); tools.runRecipe(pkg == null ? "" : pkg, id == null ? "" : id); });
        }
        /** ⏩ Add steps: switch to the account as usual, then teach on from its last step. */
        @JavascriptInterface public void recipeExtend(String pkg, String id, String label) {
            String p = pkg == null ? "" : pkg, r = id == null ? "" : id;
            main.post(() -> {
                closeMenu();
                tools.runRecipe(p, r, (recipe) -> main.postDelayed(() -> RecipeTeach.show(OverlayService.this, tools, p,
                        label == null || label.isEmpty() ? "the game" : label, recipe), 400));
            });
        }
        @JavascriptInterface public void recipeDelete(String pkg, String id) { tools.deleteRecipe(pkg == null ? "" : pkg, id == null ? "" : id); }
        @JavascriptInterface public void recipeTeach(String pkg, String label, String google, String name) {
            main.post(() -> {
                closeMenu();
                main.postDelayed(() -> RecipeTeach.show(OverlayService.this, tools, pkg == null ? "" : pkg,
                        label == null ? "the game" : label, google == null ? "" : google, name == null ? "" : name), 450);
            });
        }
        // Game mode on or off (src/app/tools.js): a short tap opens the quick list then.
        @JavascriptInterface public void gameMode(boolean on) { main.post(() -> {
            boolean was = quickMode;
            quickMode = on;
            if (on && wandering) { setWander(false); if (web != null) js("dotface.wandering(false)"); }
            if (on != was && frame != null) {
                if (on) { if (ghost == null) ghost = new GhostFace(OverlayService.this, wm, OverlayService.this::asset); ghost.prepare(dp(QuickPlace.GAME_WIDTH_DP), Math.round(dp(QuickPlace.GAME_WIDTH_DP) * Prefs.ASPECT)); }
                else if (ghost != null) { ghost.close(); ghost = null; }
            }
            if (on != was && !menuOpen) { // Phex: game mode has a fixed place and size
                if (on) goHome();
                else {
                    int w = dp(prefs.widthDp()), h = Math.round(w * Prefs.ASPECT);
                    int x = prefs.x() >= 0 ? prefs.x() : lp.x, y = prefs.x() >= 0 ? prefs.y() : lp.y;
                    moveTo(x, y, w, h, null);
                }
            }
        }); }
        @JavascriptInterface public String toolsGames() { return tools.games(); }
        @JavascriptInterface public void toolsRestart(String pkg) { tools.restart(pkg, ""); }
        /** Restart the game and tap that Google account (an e-mail) in Play Games' list. */
        @JavascriptInterface public void toolsRestartAs(String pkg, String account) { tools.restart(pkg, account); }
        @JavascriptInterface public void toolsSwitch(String pkg) { tools.switchAccount(pkg); }
        // Discord (DiscordListener: its notifications; DiscordPost: quick posts through a webhook).
        /** game: the package in game mode ("" = none): its own webhook and posts if it has them. */
        @JavascriptInterface public String discordState(String game) {
            discordGame = game == null ? "" : game;
            return OverlayService.this.discordState(discordGame);
        }
        /** Presses a button of a Discord notification (voice: Mute, Disconnect...; call: Accept...). */
        @JavascriptInterface public void discordPress(String key, int index) {
            discordToast(DiscordListener.press(OverlayService.this, key, index));
        }
        /** Answers a message with a quick reply. */
        @JavascriptInterface public void discordReply(String key, String text) {
            String err = DiscordListener.reply(OverlayService.this, key, text);
            main.post(() -> Toasts.show(OverlayService.this, err.isEmpty() ? "Sent: " + text : err));
        }
        @JavascriptInterface public void discordDismiss(String key) { DiscordListener.dismiss(key); }
        /** Opens the message (or Discord) in Discord itself. */
        @JavascriptInterface public void discordOpen(String key) {
            main.post(() -> { closeMenu(); discordToast(DiscordListener.open(OverlayService.this, key)); });
        }
        /** A box to type in: an answer to that message, or (key "") a post through the webhook. */
        @JavascriptInterface public void discordType(String key, String title, String game) {
            main.post(() -> {
                Intent i = new Intent(OverlayService.this, DiscordActivity.Type.class)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
                if (key != null && !key.isEmpty()) i.putExtra(DiscordActivity.Type.EXTRA_KEY, key);
                if (title != null && !title.isEmpty()) i.putExtra(DiscordActivity.Type.EXTRA_TITLE, title);
                if (game != null && !game.isEmpty()) i.putExtra(DiscordActivity.Type.EXTRA_GAME, game);
                closeMenu();
                startActivity(i);
            });
        }
        /** Sends a fixed post through the channel's webhook; the page hears back via dotface.discord({posted}). */
        @JavascriptInterface public void discordPost(String text, String game) {
            main.post(() -> DiscordPost.send(new Prefs(OverlayService.this).webhookFor(game), text == null ? "" : text, err -> {
                Toasts.show(OverlayService.this, err.isEmpty() ? "Posted" : err);
                if (web != null) js("window.dotface && dotface.discord && dotface.discord({posted:"
                        + err.isEmpty() + "})");
            }));
        }
        /** Discord's Setup; with a game (game mode) that game's Say texts, webhook and posts first. */
        @JavascriptInterface public void discordSetup(String game, String label) {
            main.post(() -> {
                closeMenu();
                Intent i = new Intent(OverlayService.this, DiscordActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (game != null && !game.isEmpty()) i.putExtra(DiscordActivity.EXTRA_GAME, game).putExtra(DiscordActivity.EXTRA_LABEL, label);
                startActivity(i);
            });
        }
        // Game mode › Say in game: a text pasted into the game's chat box (GameTools, Shizuku).
        /** {texts: [...], enter} for that game. */
        @JavascriptInterface public String gameTexts(String game) {
            Prefs p = new Prefs(OverlayService.this);
            org.json.JSONArray a = new org.json.JSONArray();
            for (String t : p.gameTexts(game == null ? "" : game).split("\n")) if (!t.trim().isEmpty()) a.put(t.trim());
            try { return new org.json.JSONObject().put("texts", a).put("enter", p.gameEnter(game == null ? "" : game)).toString(); }
            catch (org.json.JSONException e) { return "{\"texts\":[]}"; }
        }
        @JavascriptInterface public void gameSay(String text, boolean enter) {
            main.post(() -> { closeMenu(); tools.say(text == null ? "" : text, enter); });
        }
        /** Say in that game: with its taps around the typing (ChatTeach), if taught. */
        @JavascriptInterface public void gameSayIn(String game, String text, boolean enter) {
            main.post(() -> { closeMenu(); tools.say(text == null ? "" : text, enter, game == null ? "" : game); });
        }
        /** Say › Taps: teach where the chat box opens and where Send is, for that game. */
        @JavascriptInterface public void gameTeach(String game, String label) {
            main.post(() -> { closeMenu(); main.postDelayed(() -> ChatTeach.show(OverlayService.this, game == null ? "" : game, label == null ? "" : label, new ChatTeach.Pass() {
                @Override public void tap(int x, int y, Runnable done) { tools.tapThrough(x, y, done); }
                @Override public void shell(String cmd, Runnable done) { tools.shellThrough(cmd, done); }
            }), 400); });
        }
        /** Has that game's chat been taught (Say › Taps)? */
        /** IG only: opens the event helper screen (IgEventActivity). */
        @JavascriptInterface public void igEvent() { main.post(OverlayService.this::openIgEvent); }
        @JavascriptInterface public boolean gameTaught(String game) { return !new Prefs(OverlayService.this).chatTaps(game == null ? "" : game).isEmpty(); }
        /** Settings › Update: the newest build from the repo's "app" release (Updater). */
        @JavascriptInterface public void update() {
            main.post(() -> { closeMenu(); Updater.run(OverlayService.this); });
        }
        @JavascriptInterface public void openSettings() {
            main.post(() -> {
                startActivity(new Intent(OverlayService.this, MainActivity.class)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        .putExtra(MainActivity.EXTRA_SETTINGS, true));
                closeMenu();
            });
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        appAudio.stop();
        if (igRun != null) igRun.stop();
        tools.close();
        DiscordListener.watch(null);
        if (moving != null) moving.cancel();
        wandering = false;
        flying = false;
        Choreographer.getInstance().removeFrameCallback(walker);
        Choreographer.getInstance().removeFrameCallback(flyer);
        main.removeCallbacksAndMessages(null);
        if (ghost != null) { ghost.close(); ghost = null; }
        if (singerOverlay != null && singerOverlay.showing()) {
            away = false; // no coming back: the service ends
            singerOverlay.close();
        }
        if (frame != null) {
            try { unregisterReceiver(screen); } catch (IllegalArgumentException ignored) { }
            wm.removeView(frame);
            if (web != null) web.destroy();
            frame = null;
            web = null;
        }
        super.onDestroy();
    }

    /**
     * The window's frame: a one-finger drag moves the window, two fingers
     * resize it, a still finger held opens the menu. A touch that does none
     * of these (a tap) goes to the page. While the menu is open every touch
     * goes to the page, and a touch outside the window closes the menu.
     */
    private class DragFrame extends FrameLayout {
        private final int slop;
        private float downX, downY;
        private int startX, startY, startW;
        private float startDist;
        private boolean dragging, pinching, held;
        /** Game mode: held, so this drag moves the spot itself. */
        private boolean lifted;
        private VelocityTracker tracker;
        private final Runnable longPress = () -> {
            if (dragging || pinching || menuOpen) return;
            if (quickMode && !gaming) { // game mode: a hold picks the face up to move its spot (Phex)
                lifted = true;
                performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                if (web != null) js("dotface.spotLift(true)");
                return;
            }
            held = true;
            openMenu();
        };

        /** A finger is moving or resizing the window. */
        boolean busy() { return dragging || pinching; }

        DragFrame(Context c) {
            super(c);
            slop = ViewConfiguration.get(c).getScaledTouchSlop();
        }

        @Override
        public boolean dispatchTouchEvent(MotionEvent ev) {
            if (ev.getActionMasked() == MotionEvent.ACTION_OUTSIDE) {
                // Outside the ring closes it; outside a game (a swipe from the
                // system bars to switch apps) does not: that shrank the window
                // under the running game, which then took no more shots.
                if (menuOpen && !gaming) closeMenu();
                return true;
            }
            return super.dispatchTouchEvent(ev);
        }

        @Override
        public boolean onInterceptTouchEvent(MotionEvent ev) {
            if (menuOpen && !held) return false; // the menu is the page's
            // Game mode: every touch is the frame's (a tap opens the quick list, no kick).
            if (quickMode && !gaming && ev.getActionMasked() == MotionEvent.ACTION_DOWN) {
                down(ev);
                return true;
            }
            switch (ev.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    down(ev);
                    // Outside game mode: which app is under the face, read now, so a short
                    // tap on a set-up game can turn game mode on (the page decides on lift).
                    if (!quickMode && !menuOpen && !gaming && tools != null) tools.peek(true);
                    break;
                case MotionEvent.ACTION_POINTER_DOWN:
                    removeCallbacks(longPress);
                    startPinch(ev);
                    break;
                case MotionEvent.ACTION_MOVE:
                    track(ev);
                    if (!dragging && Math.hypot(ev.getRawX() - downX, ev.getRawY() - downY) > slop) {
                        dragging = true;
                        removeCallbacks(longPress);
                        if (wandering) { // picked up: it stops strolling
                            setWander(false);
                            js("dotface.wandering(false)");
                        }
                    }
                    break;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    removeCallbacks(longPress);
                    break;
                default:
                    break;
            }
            // After a long press the rest of that touch is ours: the page gets
            // a cancel, so the finger's lift is not taken as a tap.
            boolean mine = dragging || pinching || held;
            int a = ev.getActionMasked();
            if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) held = false;
            return mine;
        }

        private void down(MotionEvent ev) {
            if (flying) stopFlying(); // caught in the air
            if (quickMode && moving != null && moving.isRunning()) moving.cancel(); // caught on its way home
            downX = ev.getRawX();
            downY = ev.getRawY();
            startX = lp.x;
            startY = lp.y;
            dragging = pinching = held = lifted = false;
            if (tracker != null) tracker.recycle();
            tracker = VelocityTracker.obtain();
            track(ev);
            removeCallbacks(longPress);
            postDelayed(longPress, LONG_PRESS_MS);
        }

        @SuppressLint("ClickableViewAccessibility")
        @Override
        public boolean onTouchEvent(MotionEvent ev) {
            if (held) { // the finger that opened the menu: nothing more to do with it
                int a = ev.getActionMasked();
                if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) held = false;
                return true;
            }
            if (menuOpen) return false;
            switch (ev.getActionMasked()) {
                case MotionEvent.ACTION_POINTER_DOWN:
                    startPinch(ev);
                    break;
                case MotionEvent.ACTION_MOVE:
                    // Game mode takes the touch from its start, so the drag starts here.
                    if (!dragging && !pinching && Math.hypot(ev.getRawX() - downX, ev.getRawY() - downY) > slop) {
                        dragging = true;
                        removeCallbacks(longPress);
                        if (quickMode && !lifted) awayFromSpot(); // only for a moment: it comes back
                    }
                    if (pinching && ev.getPointerCount() >= 2) {
                        float k = spread(ev) / Math.max(1f, startDist);
                        int w = Prefs.clamp(Math.round(startW * k), dp(Prefs.MIN_WIDTH_DP), dp(Prefs.MAX_WIDTH_DP));
                        int oldW = lp.width, oldH = lp.height;
                        sizeWindow(w);
                        lp.x -= (lp.width - oldW) / 2; // grow around the middle
                        lp.y -= (lp.height - oldH) / 2;
                        wm.updateViewLayout(this, lp);
                    } else if (dragging && !pinching) {
                        track(ev);
                        lp.x = startX + Math.round(ev.getRawX() - downX);
                        lp.y = startY + Math.round(ev.getRawY() - downY);
                        wm.updateViewLayout(this, lp);
                        if (quickMode && !lifted) lookToSpot();
                    }
                    break;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    removeCallbacks(longPress);
                    if (lifted) { // game mode: let go after a hold, this is the new spot
                        lifted = false;
                        dragging = pinching = false;
                        if (ev.getActionMasked() == MotionEvent.ACTION_UP) {
                            prefs.gamePlace(lp.x, lp.y);
                            performHapticFeedback(Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.VIRTUAL_KEY);
                            if (web != null) js("dotface.spotLock()");
                        } else if (web != null) {
                            js("dotface.spotLift(false)");
                            goHome();
                        }
                        return true;
                    }
                    if (dragging && !pinching && ev.getActionMasked() == MotionEvent.ACTION_UP && tracker != null) {
                        track(ev);
                        tracker.computeCurrentVelocity(1000);
                        float vx = tracker.getXVelocity(), vy = tracker.getYVelocity();
                        // A flick throws it; a slow let-go just puts it down. In game mode
                        // it flies briefly and comes back to its place (Phex).
                        if (Math.hypot(vx, vy) > dp(1000)) {
                            dragging = false;
                            fling(vx, vy);
                            return true;
                        }
                    }
                    if (quickMode && dragging) {
                        goHome(); // game mode: a plain drag is only for a moment
                    } else if (dragging || pinching) {
                        prefs.place(lp.x, lp.y);
                        prefs.widthDp(Math.round(lp.width / getResources().getDisplayMetrics().density));
                    } else if (quickMode && !gaming && ev.getActionMasked() == MotionEvent.ACTION_UP) {
                        openQuick(); // game mode: a short tap
                    }
                    dragging = pinching = false;
                    break;
                default:
                    break;
            }
            return true;
        }

        // Velocity in screen pixels: the window moves under the finger, so its
        // own coordinates would not show the finger's real speed.
        private void track(MotionEvent ev) {
            if (tracker == null) return;
            MotionEvent e = MotionEvent.obtain(ev);
            e.setLocation(ev.getRawX(), ev.getRawY());
            tracker.addMovement(e);
            e.recycle();
        }

        private void startPinch(MotionEvent ev) {
            if (ev.getPointerCount() < 2 || quickMode) return; // game mode: fixed size
            pinching = true;
            startDist = spread(ev);
            startW = lp.width;
        }

        private float spread(MotionEvent ev) {
            return (float) Math.hypot(ev.getX(0) - ev.getX(1), ev.getY(0) - ev.getY(1));
        }
    }
}
