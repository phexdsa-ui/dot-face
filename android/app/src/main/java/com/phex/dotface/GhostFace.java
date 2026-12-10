package com.phex.dotface;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

/**
 * Game mode's spot (Phex): a second, small Pointella (ghost.html) where the
 * face goes back to after a drag or a flick. No dark patch, random colours
 * each time it shows, and every touch goes through it (FLAG_NOT_TOUCHABLE).
 * Made when game mode starts and kept, paused and hidden, until it ends, so
 * it shows at once; it only draws while it is seen.
 */
final class GhostFace {
    private static final long FADE_MS = 220;

    private final Context ctx;
    private final WindowManager wm;
    private final WebViewAssetLoader.PathHandler assets;
    private WebView web;
    private WindowManager.LayoutParams lp;
    private boolean shown, loaded;

    GhostFace(Context ctx, WindowManager wm, WebViewAssetLoader.PathHandler assets) {
        this.ctx = ctx;
        this.wm = wm;
        this.assets = assets;
    }

    /** Makes the window (hidden) if it is not there yet. */
    @SuppressLint("SetJavaScriptEnabled")
    void prepare(int w, int h) {
        if (web != null) return;
        web = new WebView(ctx);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // the built-in face picked in the floater
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder().addPathHandler("/assets/", assets).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return WebAssets.openOutside(ctx, request);
            }
            // Paused only once loaded: paused while loading, it took longer than
            // test-errors.js's stall time and showed its red box (Phex, over a game).
            @Override public void onPageFinished(WebView view, String url) {
                loaded = true;
                if (view == web && !shown) view.onPause();
            }
            @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                if (view == web) close(); // made again on the next show
                return true;
            }
        });
        web.setAlpha(0f);
        web.setVisibility(View.INVISIBLE);
        lp = new WindowManager.LayoutParams(w, h,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        web.addJavascriptInterface(new Object() {
            @android.webkit.JavascriptInterface public void pageError(String text) {
                android.util.Log.w("Pointella", "spot marker error: " + text);
            }
        }, "PointellaErrors");
        wm.addView(web, lp);
        web.loadUrl(WebAssets.ROOT + "ghost.html");
    }

    /**
     * Shows it at x, y (w x h), new colours. The floater's window must be
     * added after it, or brought up again, to stay above: see OverlayService.
     */
    void show(int x, int y, int w, int h) {
        prepare(w, h);
        lp.x = x;
        lp.y = y;
        lp.width = w;
        lp.height = h;
        wm.updateViewLayout(web, lp);
        if (!shown) {
            shown = true;
            web.onResume();
            web.evaluateJavascript("window.dotface && dotface.show()", null);
            web.setVisibility(View.VISIBLE);
            web.animate().cancel();
            web.animate().alpha(1f).setDuration(FADE_MS).start();
        }
    }

    /** Fades it out and pauses it. */
    void hide() {
        if (web == null || !shown) return;
        shown = false;
        WebView v = web;
        v.animate().cancel();
        v.animate().alpha(0f).setDuration(FADE_MS).withEndAction(() -> {
            if (v != web || shown) return;
            v.setVisibility(View.INVISIBLE);
            if (loaded) v.onPause();
        }).start();
    }

    boolean showing() { return shown; }

    /** Game mode is over: the window goes. */
    void close() {
        shown = false;
        if (web == null) return;
        WebView v = web;
        web = null;
        loaded = false;
        v.animate().cancel();
        try { wm.removeView(v); } catch (IllegalArgumentException ignored) { }
        v.destroy();
    }
}
