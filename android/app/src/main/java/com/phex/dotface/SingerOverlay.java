package com.phex.dotface;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/**
 * The singer as an overlay: the whole Sing along page (tests/test-sing.html
 * with ?app&overlay, see-through) over every app, with its size, zoom,
 * gestures and menu, as on its own screen.
 *
 * A long press (finger still for HOLD_MS) switches how a finger works. At
 * first the singer takes every touch: you steer the face. After a long press
 * touches go through to the apps underneath and the face just plays on top;
 * only a small invisible patch over the middle of the face stays with the
 * singer, and a long press there gives the face back its touches. Back to the
 * floater in the page's menu closes it.
 *
 * What a service window cannot do: open the phone's file picker or save to
 * Downloads. Songs and pictures from the phone are picked in the full screen
 * singer; the sample song, the camera and everything else work here.
 */
final class SingerOverlay {
    static final String PAGE = WebAssets.ROOT + "tests/test-sing.html?app&overlay";
    static final long HOLD_MS = 800;   // longer than the page's own press (0.45 s)

    interface Host {
        boolean cameraAllowed();
        void singerOverlayClosed();
    }

    private final Context context;
    private final WindowManager wm;
    private final Host host;
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView web;
    private HoldFrame frame;               // holds the WebView, watches for a long press
    private WindowManager.LayoutParams lp;
    private HoldFrame patch;               // over the face while touches go through
    private WindowManager.LayoutParams patchLp;
    private boolean through;               // touches go to the apps underneath

    SingerOverlay(Context context, WindowManager wm, Host host) {
        this.context = context;
        this.wm = wm;
        this.host = host;
    }

    boolean showing() { return web != null; }

    @SuppressLint("SetJavaScriptEnabled")
    void show() {
        if (web != null) return;
        web = new WebView(context);
        web.setBackgroundColor(Color.TRANSPARENT);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return WebAssets.respond(context, request);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                for (String r : request.getResources()) {
                    if (!PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) || !host.cameraAllowed()) {
                        request.deny();
                        main.post(() -> toast("Allow the camera with Me in the floater's menu first"));
                        return;
                    }
                }
                request.grant(request.getResources());
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                toast("Pick files in the full screen singer (Singer › Full screen)");
                return false;
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidSing");

        frame = new HoldFrame(context, () -> setThrough(true));
        frame.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        wm.addView(frame, lp);
        web.loadUrl(PAGE);
        toast("Long press to use your apps under the singer");
    }

    private void setThrough(boolean on) {
        if (web == null || through == on) return;
        through = on;
        if (on) lp.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        else lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        wm.updateViewLayout(frame, lp);
        if (on) addPatch(); else removePatch();
        frame.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
        toast(on ? "Your apps get the touches · long press the face to steer it again"
                 : "You steer the face · long press to use your apps");
    }

    /** An invisible square over the middle of the screen (where the face sits)
     *  that keeps its touches while the rest goes through: long press it to steer again. */
    private void addPatch() {
        int side = Math.round(Math.min(context.getResources().getDisplayMetrics().widthPixels,
                context.getResources().getDisplayMetrics().heightPixels) * 0.4f);
        patch = new HoldFrame(context, () -> setThrough(false));
        patch.setOnTouchListener((v, e) -> true); // a touch on the face is not for the app below
        patchLp = new WindowManager.LayoutParams(side, side,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
        patchLp.gravity = Gravity.CENTER;
        wm.addView(patch, patchLp);
    }

    private void removePatch() {
        if (patch == null) return;
        try { wm.removeView(patch); } catch (IllegalArgumentException ignored) { }
        patch = null;
    }

    /** Takes the overlay away; the floater comes back. */
    void close() {
        if (web == null) return;
        removePatch();
        try { wm.removeView(frame); } catch (IllegalArgumentException ignored) { }
        web.destroy();
        web = null;
        frame = null;
        through = false;
        host.singerOverlayClosed();
    }

    /** Watches every touch that passes through it (never takes one) and calls
     *  onHold when one finger stays down and still for HOLD_MS. */
    private static final class HoldFrame extends FrameLayout {
        private final Runnable onHold;
        private final Runnable fire = this::fire;
        private final int slop;
        private float downX, downY;
        private boolean waiting;

        HoldFrame(Context context, Runnable onHold) {
            super(context);
            this.onHold = onHold;
            this.slop = ViewConfiguration.get(context).getScaledTouchSlop() * 2;
        }

        private void fire() { waiting = false; onHold.run(); }

        private void cancel() { if (waiting) { removeCallbacks(fire); waiting = false; } }

        @Override public boolean dispatchTouchEvent(MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = e.getRawX(); downY = e.getRawY();
                    cancel(); waiting = true; postDelayed(fire, HOLD_MS);
                    break;
                case MotionEvent.ACTION_MOVE:
                    if (Math.hypot(e.getRawX() - downX, e.getRawY() - downY) > slop) cancel();
                    break;
                case MotionEvent.ACTION_POINTER_DOWN: // two fingers = zoom, not a hold
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    cancel();
                    break;
                default: break;
            }
            return super.dispatchTouchEvent(e);
        }
    }

    private void toast(String text) { Toast.makeText(context, text, Toast.LENGTH_LONG).show(); }

    private int dp(float v) { return Math.round(v * context.getResources().getDisplayMetrics().density); }

    /** What the page may ask (window.AndroidSing, as in SingActivity; no saving here). */
    private class Bridge {
        @JavascriptInterface public void close() { main.post(SingerOverlay.this::close); }
        @JavascriptInterface public void toast(String text) { main.post(() -> SingerOverlay.this.toast(text)); }
    }
}
