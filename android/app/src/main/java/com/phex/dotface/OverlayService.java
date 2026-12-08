package com.phex.dotface;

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
import android.os.IBinder;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.view.WindowManager;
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
 * face and it reacts. Close it from its notification or from the app.
 */
public class OverlayService extends Service {
    static final String ACTION_STOP = "com.phex.dotface.STOP";
    static final String ACTION_APPLY = "com.phex.dotface.APPLY"; // settings changed
    private static final String CHANNEL = "overlay";
    private static final int NOTE_ID = 1;

    static boolean running = false;

    private WindowManager wm;
    private WindowManager.LayoutParams lp;
    private DragFrame frame;
    private WebView web;
    private Prefs prefs;
    private String loadedUrl;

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
                .setContentText("Drag to move, pinch to resize, tap the face")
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

    @Override
    public void onDestroy() {
        running = false;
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
     * resize it. A touch that does neither (a tap) goes to the page.
     */
    private class DragFrame extends FrameLayout {
        private final int slop;
        private float downX, downY;
        private int startX, startY, startW;
        private float startDist;
        private boolean dragging, pinching;

        DragFrame(Context c) {
            super(c);
            slop = ViewConfiguration.get(c).getScaledTouchSlop();
        }

        @Override
        public boolean onInterceptTouchEvent(MotionEvent ev) {
            switch (ev.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = ev.getRawX();
                    downY = ev.getRawY();
                    startX = lp.x;
                    startY = lp.y;
                    dragging = pinching = false;
                    break;
                case MotionEvent.ACTION_POINTER_DOWN:
                    startPinch(ev);
                    break;
                case MotionEvent.ACTION_MOVE:
                    if (Math.hypot(ev.getRawX() - downX, ev.getRawY() - downY) > slop) dragging = true;
                    break;
                default:
                    break;
            }
            return dragging || pinching;
        }

        @SuppressLint("ClickableViewAccessibility")
        @Override
        public boolean onTouchEvent(MotionEvent ev) {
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
