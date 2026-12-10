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
import android.view.VelocityTracker;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/**
 * The singer as an overlay: the whole Sing along page (tests/test-sing.html
 * with ?app&overlay, see-through) over every app, with its size, zoom,
 * gestures and menu, as on its own screen.
 *
 * Float (in the page's hot row) folds it into a floater: the buttons and
 * menus go, only the face stays, in a small window you can drag anywhere
 * while you use your apps. A long press (HOLD_MS) on that floater brings the
 * face to the middle with a ring (ui/float-ring.js, the floater's look):
 * Full (full screen with all its menus again), Mood, Music (full screen on
 * the Library), Close (held: the app ends), Mic, Small (the singer closes,
 * the plain floater comes back), and the song card below. The face stays
 * touchable in the ring; a tap outside the window goes back to small. Back to the floater in the page's menu closes
 * the singer and the plain floater comes back.
 *
 * What a service window cannot do: open the phone's file picker or save to
 * Downloads. Songs and pictures from the phone are picked in the full screen
 * singer; the sample song, the camera and everything else work here.
 */
final class SingerOverlay {
    static final String PAGE = WebAssets.ROOT + "tests/test-sing.html?app&overlay";
    static final long HOLD_MS = 800;   // longer than the page's own press (0.45 s)

    interface Host {
        boolean pageMay(String resource); // camera or microphone, as the floater may
        void singerOverlayClosed();
        void quit(); // Close in the floater's ring: the whole app ends
        void singerFullScreen(); // after Full screen: open the full screen singer instead
    }

    private final Context context;
    private final WindowManager wm;
    private final Host host;
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView web;
    private HoldFrame frame;               // holds the WebView, watches for a long press
    private WindowManager.LayoutParams lp;
    private int mode = FULL;               // FULL, SMALL or MENU (setMode)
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
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return WebAssets.openOutside(context, request); // links leave for the browser
            }
            /** The page's process died (most often out of memory): the overlay goes, the app stays. */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view == web) {
                    Toasts.show(context, "The singer ran out of memory and closed");
                    close();
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                for (String r : request.getResources()) {
                    if (!host.pageMay(r)) {
                        request.deny();
                        main.post(() -> toast(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)
                                ? "Allow the microphone with Action › Mic in the floater's menu first"
                                : "Allow the camera with Me in the floater's menu first"));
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

        frame = new HoldFrame(context, () -> setMode(MENU), this::moveBy);
        frame.onOutside = () -> { if (mode == MENU) setMode(SMALL); }; // a tap off the ring: stay small
        frame.onDown = this::stopFlying; // caught in the air
        frame.thrower = this::fling;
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
        toast("Float (top row): only the face stays, over your apps · long press it for its menu");
    }

    static final int FULL = 0, SMALL = 1, MENU = 2;
    static final int MENU_CARD_DP = 150; // the ring's window: room under its square for the song card

    /**
     * FULL: the singer full screen with its menus. SMALL: only the face, in a
     * small floater (drag moves it). MENU: the face in the middle of the
     * screen with its ring and song card (ui/float-ring.js), after a long
     * press on SMALL; a tap outside the window goes back to SMALL.
     */
    private void setMode(int to) {
        if (web == null || mode == to) return;
        stopFlying();
        android.util.DisplayMetrics m = context.getResources().getDisplayMetrics();
        int shorter = Math.min(m.widthPixels, m.heightPixels);
        lp.flags &= ~WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH;
        if (mode == SMALL) { foldX = lp.x; foldY = lp.y; }
        mode = to;
        frame.folded = to == SMALL;
        if (to == FULL) {
            lp.width = WindowManager.LayoutParams.MATCH_PARENT;
            lp.height = WindowManager.LayoutParams.MATCH_PARENT;
            lp.x = 0;
            lp.y = 0;
            lp.flags &= ~WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS;
        } else {
            // The ring's window hears a tap outside it (and goes back to small).
            if (to == MENU) lp.flags |= WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH;
            int side = Math.round(shorter * (to == SMALL ? 0.42f : 0.9f));
            lp.width = side;
            // The ring fills a square; the song card (ui/float-ring.js) goes below it.
            lp.height = to == MENU ? side + dp(MENU_CARD_DP) : side;
            lp.x = to == SMALL && foldX >= 0 ? foldX : (m.widthPixels - side) / 2;
            lp.y = to == SMALL && foldY >= 0 ? foldY : (m.heightPixels - lp.height) / 2;
            lp.flags |= WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS;
        }
        String name = to == FULL ? "full" : to == SMALL ? "small" : "menu";
        web.evaluateJavascript("window.singerFloat && singerFloat('" + name + "')", null);
        wm.updateViewLayout(frame, lp);
        frame.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
    }

    /** A drag on the folded floater moves it. */
    private void moveBy(float dx, float dy) {
        if (mode != SMALL || frame == null) return;
        lp.x += Math.round(dx);
        lp.y += Math.round(dy);
        wm.updateViewLayout(frame, lp);
    }

    /** Takes the overlay away; the floater comes back. */
    void close() { close(true); }

    /** Takes the overlay away; with back, the floater comes back (else the host shows what is next). */
    private void close(boolean back) {
        if (web == null) return;
        stopFlying();
        try { wm.removeView(frame); } catch (IllegalArgumentException ignored) { }
        web.destroy();
        web = null;
        frame = null;
        mode = FULL;
        if (back) host.singerOverlayClosed();
    }

    interface Mover { void moveBy(float dx, float dy); }
    interface Thrower { void fling(float vx, float vy); }

    /**
     * Full screen: passes every touch to the page untouched. Folded (the
     * small singer face): a touch goes to the page too, so a tap hits the face
     * and a press dents it, as on the floater; once the finger moves it is a
     * drag of the window (the page gets a cancel), let go fast it is a throw;
     * a finger held still for HOLD_MS calls onHold (the ring).
     */
    private static final class HoldFrame extends FrameLayout {
        boolean folded;
        Runnable onOutside;  // a tap outside the window (only heard while the ring is up)
        Runnable onDown;     // a finger came down on the small face (catches it in the air)
        Thrower thrower;     // let go fast after a drag
        private final Runnable onHold;
        private final Mover mover;
        private final Runnable fire = this::fire;
        private final int slop;
        private final float flickSpeed; // px a second
        private float downX, downY, lastX, lastY;
        private boolean waiting, held, dragging, pageHas;
        private VelocityTracker tracker;

        HoldFrame(Context context, Runnable onHold, Mover mover) {
            super(context);
            this.onHold = onHold;
            this.mover = mover;
            this.slop = ViewConfiguration.get(context).getScaledTouchSlop() * 2;
            this.flickSpeed = 1000 * context.getResources().getDisplayMetrics().density;
        }

        private void fire() {
            waiting = false;
            if (!folded) return;
            held = true; // the rest of this touch is used up
            cancelPage();
            onHold.run();
        }

        private void cancel() { if (waiting) { removeCallbacks(fire); waiting = false; } }

        /** The page had this touch (a tap or press so far): it is a drag or a hold now, so the page lets it go. */
        private void cancelPage() {
            if (!pageHas) return;
            pageHas = false;
            long now = android.os.SystemClock.uptimeMillis();
            MotionEvent c = MotionEvent.obtain(now, now, MotionEvent.ACTION_CANCEL, lastX - getX(), lastY - getY(), 0);
            super.dispatchTouchEvent(c);
            c.recycle();
        }

        // Velocity in screen pixels: the window moves under the finger.
        private void track(MotionEvent e) {
            if (tracker == null) return;
            MotionEvent m = MotionEvent.obtain(e);
            m.setLocation(e.getRawX(), e.getRawY());
            tracker.addMovement(m);
            m.recycle();
        }

        @Override public boolean dispatchTouchEvent(MotionEvent e) {
            int a = e.getActionMasked();
            if (a == MotionEvent.ACTION_OUTSIDE) {
                if (onOutside != null) onOutside.run();
                return true;
            }
            if (a == MotionEvent.ACTION_DOWN) held = false;
            if (!folded && !held) return super.dispatchTouchEvent(e); // full screen and the ring: all the page's
            switch (a) {
                case MotionEvent.ACTION_DOWN:
                    downX = lastX = e.getRawX(); downY = lastY = e.getRawY();
                    held = false; dragging = false;
                    pageHas = folded;
                    if (onDown != null) onDown.run();
                    if (tracker != null) tracker.recycle();
                    tracker = VelocityTracker.obtain();
                    track(e);
                    cancel(); waiting = true; postDelayed(fire, HOLD_MS);
                    break;
                case MotionEvent.ACTION_MOVE:
                    track(e);
                    if (!dragging && Math.hypot(e.getRawX() - downX, e.getRawY() - downY) > slop) {
                        cancel();
                        dragging = true;
                        cancelPage();
                    }
                    if (folded && dragging && !held) mover.moveBy(e.getRawX() - lastX, e.getRawY() - lastY);
                    lastX = e.getRawX(); lastY = e.getRawY();
                    break;
                case MotionEvent.ACTION_UP:
                    cancel();
                    if (folded && dragging && !held && tracker != null && thrower != null) {
                        track(e);
                        tracker.computeCurrentVelocity(1000);
                        float vx = tracker.getXVelocity(), vy = tracker.getYVelocity();
                        if (Math.hypot(vx, vy) > flickSpeed) thrower.fling(vx, vy); // a flick throws it
                    }
                    break;
                case MotionEvent.ACTION_POINTER_DOWN: // two fingers = zoom, not a hold
                case MotionEvent.ACTION_CANCEL:
                    cancel();
                    break;
                default: break;
            }
            // A tap or a press on the small face is the page's (it hits the face there).
            if (pageHas && folded && !dragging && !held) super.dispatchTouchEvent(e);
            if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) {
                pageHas = false;
                if (tracker != null) { tracker.recycle(); tracker = null; }
            }
            return true; // the floater's own, or a hold already used up
        }
    }

    // ---------- thrown ----------

    private Flight flight;
    private long flyLast;

    /** A flick on the small singer face: the window flies, slows down and bounces off the screen's edges. */
    private void fling(float vx, float vy) {
        if (frame == null || mode != SMALL) return;
        flight = new Flight(lp.x, lp.y, vx, vy);
        flyLast = 0;
        float s = shortSide();
        web.evaluateJavascript("window.singerKick && singerKick(" + (vx / s) + "," + (vy / s) + ")", null);
        android.view.Choreographer.getInstance().postFrameCallback(flyer);
    }

    private void stopFlying() {
        if (flight == null) return;
        flight = null;
        android.view.Choreographer.getInstance().removeFrameCallback(flyer);
    }

    private float shortSide() {
        android.util.DisplayMetrics m = context.getResources().getDisplayMetrics();
        return Math.min(m.widthPixels, m.heightPixels);
    }

    private final android.view.Choreographer.FrameCallback flyer = new android.view.Choreographer.FrameCallback() {
        @Override public void doFrame(long now) {
            if (flight == null || frame == null || web == null || mode != SMALL) { flight = null; return; }
            float dt = flyLast == 0 ? 0 : Math.min(0.05f, (now - flyLast) / 1e9f);
            flyLast = now;
            android.util.DisplayMetrics m = context.getResources().getDisplayMetrics();
            String edge = flight.step(dt, m.widthPixels, m.heightPixels, lp.width, lp.height);
            if (edge != null && flight.hit > dp(150)) {
                frame.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY);
                web.evaluateJavascript("window.singerWall && singerWall('" + edge + "'," + (flight.hit / shortSide()) + ")", null);
            }
            lp.x = Math.round(flight.x);
            lp.y = Math.round(flight.y);
            wm.updateViewLayout(frame, lp);
            if (flight.slow(dp(30))) { flight = null; return; }
            android.view.Choreographer.getInstance().postFrameCallback(this);
        }
    };

    private void toast(String text) { Toasts.show(context, text); }

    private int dp(float v) { return Math.round(v * context.getResources().getDisplayMetrics().density); }

    /** What the page may ask (window.AndroidSing, as in SingActivity; no saving here). */
    private class Bridge {
        /** The monitor (ui/perf-hud.js): the app's CPU, memory, battery and thermal numbers (PerfStats). */
        @JavascriptInterface public String perfStats() { return PerfStats.json(context); }
        @JavascriptInterface public void close() { main.post(SingerOverlay.this::close); }
        /** Full screen in the page: the singer moves to its own screen (SingActivity). */
        @JavascriptInterface public void fullScreen() {
            // The full screen singer starts first, while this window still shows:
            // Android 15 lets an app with an overlay start a screen from the
            // background only while that overlay is visible (the floater is
            // hidden now). Closed the other way round, nothing came up and
            // Pointella was gone (Phex).
            main.post(() -> { host.singerFullScreen(); SingerOverlay.this.close(false); });
        }
        /** Float in the page: only the face, small. */
        @JavascriptInterface public void fold() { main.post(() -> setMode(SMALL)); }
        /** Singer in the floater's ring: full screen with its menus again. */
        @JavascriptInterface public void unfold() { main.post(() -> setMode(FULL)); }
        /** Close in the floater's ring (held): the app ends. */
        @JavascriptInterface public void quit() { main.post(host::quit); }
        @JavascriptInterface public void toast(String text) { main.post(() -> SingerOverlay.this.toast(text)); }
    }
}
