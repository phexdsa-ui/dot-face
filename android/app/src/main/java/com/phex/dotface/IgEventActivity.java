package com.phex.dotface;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The IG event page (ig/event.html), opened from game mode › More › Event
 * while Infinite Galaxy is the game. Its window.Android is listed in
 * ig/event.js. A job in the game (create, read, post) goes to the floater's
 * service, which owns the Shizuku helper (OverlayService › IgRun); this page
 * steps aside so the game is in front, and comes back with the result.
 */
public class IgEventActivity extends Activity {
    static final String PAGE = WebAssets.ROOT + "ig/event.html";
    static final String EXTRA_JOB = "igJob";

    private WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService net = Executors.newSingleThreadExecutor();

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(5, 7, 15));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return WebAssets.respond(IgEventActivity.this, request);
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return WebAssets.openOutside(IgEventActivity.this, request);
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        setContentView(web);
        web.loadUrl(PAGE);
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.evaluateJavascript("window.igResume && igResume()", null);
    }

    @Override protected void onDestroy() {
        net.shutdownNow();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    private void js(String code) {
        main.post(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    private class Bridge {
        @JavascriptInterface public String igSettings() {
            Prefs p = new Prefs(IgEventActivity.this);
            try { return new JSONObject().put("url", p.igUrl()).put("key", !p.igKey().isEmpty()).toString(); }
            catch (JSONException e) { return "{}"; }
        }

        @JavascriptInterface public void igSaveSettings(String url, String key) {
            Prefs p = new Prefs(IgEventActivity.this);
            p.igUrl(url == null ? "" : url.trim());
            if (key != null && !key.isEmpty()) p.igKey(key);
        }

        /** A job in the game: handed to the floater's service; "" when it went, else why not. */
        @JavascriptInterface public String igRun(String json) {
            if (!OverlayService.running) return "Start the floating face first";
            main.post(() -> {
                startService(new Intent(IgEventActivity.this, OverlayService.class)
                        .setAction(OverlayService.ACTION_IG_RUN).putExtra(EXTRA_JOB, json));
                moveTaskToBack(true); // the game is in front again
            });
            return "";
        }

        @JavascriptInterface public String igLast() { return new Prefs(IgEventActivity.this).igLast(); }

        /** The sheet script, off the main thread; the answer goes to window.igSheetDone. */
        @JavascriptInterface public void igSheet(String json) {
            Prefs p = new Prefs(IgEventActivity.this);
            String url = p.igUrl(), key = p.igKey();
            net.execute(() -> {
                String answer = IgSheet.ask(url, key, json);
                js("window.igSheetDone && igSheetDone(" + PageCall.quote(answer) + ")");
            });
        }

        @JavascriptInterface public void openOutside(String url) {
            main.post(() -> WebAssets.openOutside(IgEventActivity.this, url));
        }

        @JavascriptInterface public void close() { main.post(IgEventActivity.this::finish); }
    }
}
