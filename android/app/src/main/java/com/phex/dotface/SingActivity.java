package com.phex.dotface;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/**
 * The singer: the whole Sing along page (tests/test-sing.html, bundled in
 * the app) on a full screen of its own. Singer in the floater's menu opens it;
 * the floater hides meanwhile and comes back when this closes (Back, or Back
 * to the floater in the page's menu).
 *
 * The page gets what a phone browser would give it: the front camera (asked
 * for here), song and picture files from the phone, and saving the split
 * voice to Downloads. The web (for Split voice's model) is reached as usual.
 * For the music library it also lists the phone's songs (asking for the
 * music permission first) and reads catalog songs from the web
 * (WebAssets /net/ and /phone/audio/).
 */
public class SingActivity extends Activity {
    static final String PAGE = WebAssets.ROOT + "tests/test-sing.html?app";
    /** Open with the music Library showing (the floater's Music item). */
    static final String EXTRA_LIBRARY = "library";
    private static final int ASK_CAMERA = 3;
    private static final int PICK_FILE = 4;
    private static final int ASK_SONGS = 5;

    private WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private PermissionRequest waiting;            // the page's camera request, while Android asks
    private ValueCallback<Uri[]> picked;          // the page's file picker, while the phone's is open
    private OutputStream saving;                  // a file the page is saving
    private Uri savingUri;
    private String savingName;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return WebAssets.respond(SingActivity.this, request);
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return WebAssets.openOutside(SingActivity.this, request); // links leave for the browser
            }
            /**
             * The page's process died (most often out of memory, as in a long
             * Split voice): instead of taking the whole app down, the singer
             * starts again on its Library.
             */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                restartAfterCrash(view);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                main.post(() -> cameraFor(request));
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (waiting == request) waiting = null;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picked != null) picked.onReceiveValue(null);
                picked = callback;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (ActivityNotFoundException e) {
                    picked = null;
                    Toast.makeText(SingActivity.this, "No app to pick files with", Toast.LENGTH_LONG).show();
                    return false;
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidSing");
        setContentView(web);
        fullScreen();
        web.loadUrl(getIntent().getBooleanExtra(EXTRA_LIBRARY, false) ? PAGE + "&library" : PAGE);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // Already open: Music in the floater's menu shows the Library.
        if (web != null && intent.getBooleanExtra(EXTRA_LIBRARY, false)) {
            web.evaluateJavascript("window.dotfaceLibrary && dotfaceLibrary()", null);
        }
    }

    private void restartAfterCrash(WebView dead) {
        if (dead.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) dead.getParent()).removeView(dead);
        dead.destroy();
        if (web == dead) web = null;
        Toast.makeText(this, "The singer ran out of memory and restarted", Toast.LENGTH_LONG).show();
        setIntent(getIntent().putExtra(EXTRA_LIBRARY, true));
        recreate();
    }

    /** Edge to edge with the bars hidden; a swipe from an edge shows them for a moment. */
    private void fullScreen() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) fullScreen();
    }

    // ---------- camera ----------

    /** Only the camera and the microphone (Sing with the mic) are given to the page,
     *  and only once Android allows them. */
    private void cameraFor(PermissionRequest request) {
        java.util.List<String> missing = new java.util.ArrayList<>();
        for (String r : request.getResources()) {
            String p = PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) ? Manifest.permission.CAMERA
                    : PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) ? Manifest.permission.RECORD_AUDIO : null;
            if (p == null) { request.deny(); return; }
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) missing.add(p);
        }
        if (missing.isEmpty()) {
            request.grant(request.getResources());
            return;
        }
        if (waiting != null) waiting.deny();
        waiting = request;
        requestPermissions(missing.toArray(new String[0]), ASK_CAMERA);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == ASK_SONGS) {
            // The library looks again (ui/library-panel.js listens for this).
            if (web != null) web.evaluateJavascript("dispatchEvent(new Event('android-songs'))", null);
            return;
        }
        if (code != ASK_CAMERA || waiting == null) return;
        PermissionRequest r = waiting;
        waiting = null;
        boolean all = results.length > 0;
        for (int result : results) all &= result == PackageManager.PERMISSION_GRANTED;
        if (all) r.grant(r.getResources());
        else r.deny();
    }

    // ---------- the phone's songs (music library) ----------

    private static String songsPermission() {
        return Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    /** The phone's songs as JSON [{ id, title, artist, duration (ms) }], or "ask" without the permission. */
    String songsJson() {
        if (checkSelfPermission(songsPermission()) != PackageManager.PERMISSION_GRANTED) return "ask";
        JSONArray out = new JSONArray();
        String[] cols = { MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE,
                MediaStore.Audio.Media.ARTIST, MediaStore.Audio.Media.DURATION };
        try (Cursor c = getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, cols,
                MediaStore.Audio.Media.IS_MUSIC + " != 0", null, MediaStore.Audio.Media.TITLE + " COLLATE NOCASE")) {
            while (c != null && c.moveToNext() && out.length() < 2000) {
                JSONObject s = new JSONObject();
                s.put("id", c.getLong(0));
                s.put("title", c.getString(1));
                s.put("artist", c.getString(2));
                s.put("duration", c.getLong(3));
                out.put(s);
            }
        } catch (JSONException | SecurityException e) {
            return "[]";
        }
        return out.toString();
    }

    // ---------- files from the phone ----------

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != PICK_FILE || picked == null) return;
        picked.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        picked = null;
    }

    // ---------- leaving ----------

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { finish(); }

    @Override protected void onPause() {
        super.onPause();
        if (web != null) web.onPause(); // the song stops when the singer is not on screen
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    private boolean switching; // Over apps: the service shows the singer next, not the floater

    @Override protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        closeSave(false);
        // The floater comes back (not while the singer only restarts: recreate(),
        // nor when it moved over the apps).
        if (OverlayService.running && !isChangingConfigurations() && !switching) {
            startService(new Intent(this, OverlayService.class).setAction(OverlayService.ACTION_SINGER_DONE));
        }
        super.onDestroy();
    }

    // ---------- saving (Save voice) ----------

    private void openSave(String name, String mime) throws IOException { openSave(name, mime, false); }

    /** music: into the phone's Music/Pointella folder (a Library song), else Downloads. */
    private void openSave(String name, String mime, boolean music) throws IOException {
        closeSave(false);
        String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        savingName = (music ? "Music/Pointella/" : "Downloads/") + safe;
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
            v.put(MediaStore.Downloads.MIME_TYPE, mime);
            v.put(MediaStore.Downloads.IS_PENDING, 1);
            if (music) v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/Pointella");
            savingUri = getContentResolver().insert(music ? MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
                    : MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (savingUri == null) throw new IOException(music ? "Music is not available" : "Downloads is not available");
            saving = getContentResolver().openOutputStream(savingUri);
        } else {
            // Before Android 10, without asking for storage: the app's own Downloads folder.
            File dir = getExternalFilesDir(music ? Environment.DIRECTORY_MUSIC : Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) throw new IOException("no storage");
            savingUri = Uri.fromFile(new File(dir, safe));
            saving = new FileOutputStream(new File(dir, safe));
        }
    }

    /** Ends the file being saved; keep=false throws it away. Says where it went. */
    private String closeSave(boolean keep) {
        if (saving == null) return null;
        try { saving.close(); } catch (IOException ignored) { }
        saving = null;
        String where = null;
        if (Build.VERSION.SDK_INT >= 29 && savingUri != null) {
            if (keep) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(savingUri, v, null, null);
                where = savingName;
            } else {
                getContentResolver().delete(savingUri, null, null);
            }
        } else if (savingUri != null) {
            File f = new File(savingUri.getPath());
            if (keep) where = f.getAbsolutePath();
            else f.delete();
        }
        savingUri = null;
        return where;
    }

    /** What the page may ask of the app (window.AndroidSing; see src/app/android.js). */
    private class Bridge {
        /** The monitor (ui/perf-hud.js): the app's CPU, memory, battery and thermal numbers (PerfStats). */
        @JavascriptInterface public String perfStats() { return PerfStats.json(SingActivity.this); }
        /** The phone's songs for the library, or "ask". */
        @JavascriptInterface public String songs() { return songsJson(); }
        /** Asks Android for the music permission; the page hears 'android-songs' after. */
        @JavascriptInterface public void askSongs() {
            main.post(() -> requestPermissions(new String[] { songsPermission() }, ASK_SONGS));
        }
        /** Back to the floater. */
        @JavascriptInterface public void close() { main.post(SingActivity.this::finish); }
        /** Over apps in the page: the singer goes on in a see-through window over every app. */
        @JavascriptInterface public void overApps() {
            main.post(() -> {
                if (!OverlayService.running) return;
                switching = true;
                startService(new Intent(SingActivity.this, OverlayService.class).setAction(OverlayService.ACTION_SINGER_OVER_APPS));
                finish();
            });
        }
        @JavascriptInterface public void toast(String text) {
            main.post(() -> Toast.makeText(SingActivity.this, text, Toast.LENGTH_LONG).show());
        }
        /** Like saveStart, for a Library song: it goes to Music/Pointella, where music apps and the Phone tab find it. */
        @JavascriptInterface public synchronized void saveMusicStart(String name, String mime) {
            try {
                openSave(name == null || name.isEmpty() ? "dotface-song.mp3" : name, mime == null ? "audio/mpeg" : mime, true);
            } catch (IOException | RuntimeException e) {
                closeSave(false);
                toast("Not saved: " + e.getMessage());
            }
        }
        // A file in pieces: saveStart, saveChunk (base64) as often as needed, saveEnd.
        @JavascriptInterface public synchronized void saveStart(String name, String mime) {
            try {
                openSave(name == null || name.isEmpty() ? "dotface-file" : name, mime == null ? "application/octet-stream" : mime);
            } catch (IOException e) {
                closeSave(false);
                toast("Not saved: " + e.getMessage());
            }
        }
        @JavascriptInterface public synchronized void saveChunk(String base64) {
            if (saving == null) return;
            try {
                saving.write(Base64.decode(base64, Base64.DEFAULT));
            } catch (IOException | IllegalArgumentException e) {
                closeSave(false);
                toast("Not saved: " + e.getMessage());
            }
        }
        @JavascriptInterface public synchronized String saveEnd() {
            String where = closeSave(true);
            if (where != null) toast("Saved: " + where);
            return where == null ? "" : where;
        }
    }
}
