package com.phex.dotface;

import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.webkit.WebViewAssetLoader;

/**
 * Floats the dot face (overlay.html, bundled in the app) in a small
 * see-through window over every other app.
 *
 * Drag it with one finger to move it, pinch with two to resize it, tap the
 * face and it reacts. A long press brings the face to the middle of the
 * screen and opens a ring menu around it (drawn by the page); the window
 * grows for it and goes back when the menu closes. Close it from its
 * notification, the menu or the app.
 */
public class OverlayService extends Service {
    static final String ACTION_STOP = "com.phex.dotface.STOP";
    static final String ACTION_APPLY = "com.phex.dotface.APPLY"; // settings changed
    private static final String CHANNEL = "overlay";
    private static final int NOTE_ID = 1;

    static boolean running = false;

    private static final long LONG_PRESS_MS = 500;
    private static final int MENU_FACE_MAX_DP = 180; // the face's width while the menu is open, at most
    private static final long MOVE_MS = 260;          // the jump to the middle and back

    private WindowManager wm;
    private WindowManager.LayoutParams lp;
    private DragFrame frame;
    private WebView web;
    private Prefs prefs;
    private String loadedUrl;
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean menuOpen;
    private int[] beforeMenu;        // x, y, width, height of the window before the menu
    private ValueAnimator moving;

    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            if (web == null) return;
            // Nothing to see with the screen off: stop drawing to save battery.
            if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) { web.onPause(); web.pauseTimers(); }
            else { web.onResume(); web.resumeTimers(); }
        }
    };

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        startInForeground();
        if (!Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (frame == null) show();
        else applySettings();
        return START_STICKY;
    }

    private void startInForeground() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Floating face", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent close = PendingIntent.getService(this, 1,
                new Intent(this, OverlayService.class).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification note = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_face)
                .setContentTitle("Dot face is floating")
                .setContentText("Drag to move, pinch to resize, hold for the menu")
                .setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, "Close", close).build())
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTE_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTE_ID, note);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void show() {
        prefs = new Prefs(this);
        wm = getSystemService(WindowManager.class);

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
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }
        });

        web.addJavascriptInterface(new Bridge(), "Android");

        frame = new DragFrame(this);
        frame.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        wm.addView(frame, lp);
        load();

        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_SCREEN_OFF);
        f.addAction(Intent.ACTION_SCREEN_ON);
        registerReceiver(screen, f);
        running = true;
    }

    private void load() {
        String url = prefs.url();
        if (!url.equals(loadedUrl)) {
            loadedUrl = url;
            web.loadUrl(url);
        }
    }

    private void applySettings() {
        if (menuOpen) return; // picked up when the menu closes
        sizeWindow(dp(prefs.widthDp()));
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
        web.evaluateJavascript("dotface.menu(true, " + faceDp + ")", null);
        moveTo((sw - side) / 2, (sh - side) / 2, side, side, null);
    }

    /** Room for the ring, in dp: as overlay.html places it (radius = face * 0.62 + 34, buttons 58). */
    private static int ringSide(int faceDp) {
        return Math.round(2 * (faceDp * 0.62f + 34 + 29 + 8));
    }

    /** The page's ring is gone: the window goes back to where it was, then the face fills it again. */
    private void closeMenu() {
        if (!menuOpen || frame == null) return;
        web.evaluateJavascript("dotface.closing()", null);
        int[] b = beforeMenu;
        moveTo(b[0], b[1], b[2], b[3], () -> {
            menuOpen = false;
            if (web != null) web.evaluateJavascript("dotface.menu(false)", null);
            applySettings(); // in case they changed meanwhile
        });
    }

    /** Animates the window to a place and size. */
    private void moveTo(int x, int y, int w, int h, Runnable done) {
        if (moving != null) moving.cancel();
        int x0 = lp.x, y0 = lp.y, w0 = lp.width, h0 = lp.height;
        moving = ValueAnimator.ofFloat(0f, 1f);
        moving.setDuration(MOVE_MS);
        moving.setInterpolator(new DecelerateInterpolator());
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

    /** What the page may ask of the app (window.Android in overlay.html). */
    private class Bridge {
        @JavascriptInterface public void closeMenu() { main.post(OverlayService.this::closeMenu); }
        @JavascriptInterface public void quit() { main.post(OverlayService.this::stopSelf); }
        @JavascriptInterface public void openSettings() {
            main.post(() -> {
                startActivity(new Intent(OverlayService.this, MainActivity.class)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                closeMenu();
            });
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        if (moving != null) moving.cancel();
        main.removeCallbacksAndMessages(null);
        if (frame != null) {
            try { unregisterReceiver(screen); } catch (IllegalArgumentException ignored) { }
            wm.removeView(frame);
            web.destroy();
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
        private final Runnable longPress = () -> {
            if (dragging || pinching || menuOpen) return;
            held = true;
            openMenu();
        };

        DragFrame(Context c) {
            super(c);
            slop = ViewConfiguration.get(c).getScaledTouchSlop();
        }

        @Override
        public boolean dispatchTouchEvent(MotionEvent ev) {
            if (ev.getActionMasked() == MotionEvent.ACTION_OUTSIDE) {
                if (menuOpen) closeMenu();
                return true;
            }
            return super.dispatchTouchEvent(ev);
        }

        @Override
        public boolean onInterceptTouchEvent(MotionEvent ev) {
            if (menuOpen && !held) return false; // the menu is the page's
            switch (ev.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = ev.getRawX();
                    downY = ev.getRawY();
                    startX = lp.x;
                    startY = lp.y;
                    dragging = pinching = held = false;
                    postDelayed(longPress, LONG_PRESS_MS);
                    break;
                case MotionEvent.ACTION_POINTER_DOWN:
                    removeCallbacks(longPress);
                    startPinch(ev);
                    break;
                case MotionEvent.ACTION_MOVE:
                    if (Math.hypot(ev.getRawX() - downX, ev.getRawY() - downY) > slop) {
                        dragging = true;
                        removeCallbacks(longPress);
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
                    if (pinching && ev.getPointerCount() >= 2) {
                        float k = spread(ev) / Math.max(1f, startDist);
                        int w = Prefs.clamp(Math.round(startW * k), dp(Prefs.MIN_WIDTH_DP), dp(Prefs.MAX_WIDTH_DP));
                        int oldW = lp.width, oldH = lp.height;
                        sizeWindow(w);
                        lp.x -= (lp.width - oldW) / 2; // grow around the middle
                        lp.y -= (lp.height - oldH) / 2;
                        wm.updateViewLayout(this, lp);
                    } else if (dragging && !pinching) {
                        lp.x = startX + Math.round(ev.getRawX() - downX);
                        lp.y = startY + Math.round(ev.getRawY() - downY);
                        wm.updateViewLayout(this, lp);
                    }
                    break;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    removeCallbacks(longPress);
                    if (dragging || pinching) {
                        prefs.place(lp.x, lp.y);
                        prefs.widthDp(Math.round(lp.width / getResources().getDisplayMetrics().density));
                    }
                    dragging = pinching = false;
                    break;
                default:
                    break;
            }
            return true;
        }

        private void startPinch(MotionEvent ev) {
            if (ev.getPointerCount() < 2) return;
            pinching = true;
            startDist = spread(ev);
            startW = lp.width;
        }

        private float spread(MotionEvent ev) {
            return (float) Math.hypot(ev.getX(0) - ev.getX(1), ev.getY(0) - ev.getY(1));
        }
    }
}
