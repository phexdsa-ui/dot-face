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
 * Float (in the page's hot row) folds it into a floater: the buttons and
 * menus go, only the face stays, in a small window you can drag anywhere
 * while you use your apps. A long press (HOLD_MS) on that floater opens the
 * singer again, full screen with all its menus. Back to the floater in the
 * page's menu closes it.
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
    private boolean folded;                // only the face, in a small floater
    private int foldX = -1, foldY = -1;    // where the floater was last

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

        frame = new HoldFrame(context, () -> setFolded(false), this::moveBy);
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
        toast("Float (top row): only the face stays, over your apps · long press it to open the menu again");
    }

    /** Folds the singer into a face-only floater, or opens it full screen again. */
    private void setFolded(boolean on) {
        if (web == null || folded == on) return;
        folded = on;
        frame.folded = on;
        android.util.DisplayMetrics m = context.getResources().getDisplayMetrics();
        if (on) {
            int side = Math.round(Math.min(m.widthPixels, m.heightPixels) * 0.42f);
            lp.width = side;
            lp.height = side;
            lp.x = foldX >= 0 ? foldX : (m.widthPixels - side) / 2;
            lp.y = foldY >= 0 ? foldY : (m.heightPixels - side) / 2;
            lp.flags |= WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS;
        } else {
            foldX = lp.x;
            foldY = lp.y;
            lp.width = WindowManager.LayoutParams.MATCH_PARENT;
            lp.height = WindowManager.LayoutParams.MATCH_PARENT;
            lp.x = 0;
            lp.y = 0;
            lp.flags &= ~WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS;
        }
        web.evaluateJavascript("window.singerFloat && singerFloat(" + on + ")", null);
        wm.updateViewLayout(frame, lp);
        frame.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
    }

    /** A drag on the folded floater moves it. */
    private void moveBy(float dx, float dy) {
        if (!folded || frame == null) return;
        lp.x += Math.round(dx);
        lp.y += Math.round(dy);
        wm.updateViewLayout(frame, lp);
    }

    /** Takes the overlay away; the floater comes back. */
    void close() {
        if (web == null) return;
        try { wm.removeView(frame); } catch (IllegalArgumentException ignored) { }
        web.destroy();
        web = null;
        frame = null;
        folded = false;
        host.singerOverlayClosed();
    }

    interface Mover { void moveBy(float dx, float dy); }

    /**
     * Full screen: passes every touch to the page untouched. Folded: keeps
     * every touch itself, a drag moves the window, a finger held still for
     * HOLD_MS calls onHold.
     */
    private static final class HoldFrame extends FrameLayout {
        boolean folded;
        private final Runnable onHold;
        private final Mover mover;
        private final Runnable fire = this::fire;
        private final int slop;
        private float downX, downY, lastX, lastY;
        private boolean waiting, held, dragging;

        HoldFrame(Context context, Runnable onHold, Mover mover) {
            super(context);
            this.onHold = onHold;
            this.mover = mover;
            this.slop = ViewConfiguration.get(context).getScaledTouchSlop() * 2;
        }

        private void fire() {
            waiting = false;
            if (!folded) return;
            held = true; // the rest of this touch is used up
            onHold.run();
        }

        private void cancel() { if (waiting) { removeCallbacks(fire); waiting = false; } }

        @Override public boolean dispatchTouchEvent(MotionEvent e) {
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) held = false;
            if (!folded && !held) return super.dispatchTouchEvent(e); // full screen: all the page's
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = lastX = e.getRawX(); downY = lastY = e.getRawY();
                    held = false; dragging = false;
                    cancel(); waiting = true; postDelayed(fire, HOLD_MS);
                    break;
                case MotionEvent.ACTION_MOVE:
                    if (Math.hypot(e.getRawX() - downX, e.getRawY() - downY) > slop) { cancel(); dragging = true; }
                    if (folded && dragging && !held) mover.moveBy(e.getRawX() - lastX, e.getRawY() - lastY);
                    lastX = e.getRawX(); lastY = e.getRawY();
                    break;
                case MotionEvent.ACTION_POINTER_DOWN: // two fingers = zoom, not a hold
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    cancel();
                    break;
                default: break;
            }
            if (folded || held) return true; // the floater's own, or a hold already used up
            return super.dispatchTouchEvent(e);
        }
    }

    private void toast(String text) { Toast.makeText(context, text, Toast.LENGTH_LONG).show(); }

    private int dp(float v) { return Math.round(v * context.getResources().getDisplayMetrics().density); }

    /** What the page may ask (window.AndroidSing, as in SingActivity; no saving here). */
    private class Bridge {
        @JavascriptInterface public void close() { main.post(SingerOverlay.this::close); }
        /** Float in the page: fold into the face-only floater. */
        @JavascriptInterface public void fold() { main.post(() -> setFolded(true)); }
        @JavascriptInterface public void toast(String text) { main.post(() -> SingerOverlay.this.toast(text)); }
    }
}
