package com.phex.dotface;

import android.Manifest;
import android.app.Activity;
import android.media.projection.MediaProjectionManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

/**
 * Opening the app starts the floating face straight away and steps aside
 * (see-through, no screen of its own). Only the first time, Android's
 * "display over other apps" switch is shown first.
 *
 * The settings screen (start or stop, darkness, size, dots) only shows when
 * Settings is picked in the face's menu, or when the switch was left off.
 */
public class MainActivity extends Activity {
    /** Set by the overlay (Me in its menu): ask for the camera. */
    static final String EXTRA_ASK_CAMERA = "askCamera";
    static final String EXTRA_ASK_MIC = "askMic";
    /** Set by the overlay (Listen in its menu): Android's question to capture other apps' sound. */
    static final String EXTRA_ASK_LISTEN = "askListen";
    private static final int ASK_LISTEN = 4;
    private static final int ASK_LISTEN_MIC = 5; // recording, asked on the way to Listen
    /** Set by the overlay (Settings in its menu): show the settings screen. */
    static final String EXTRA_SETTINGS = "settings";
    private static final int ASK_CAMERA = 2;
    private static final int ASK_MIC = 3;

    private Prefs prefs;
    private TextView status;
    private Button toggle;

    private boolean launching;   // opened from the launcher: start the face and go
    private boolean askedOverlay; // sent to Android's switch once already

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = new Prefs(this);
        Intent in = getIntent();
        if (in != null && in.getBooleanExtra(EXTRA_ASK_LISTEN, false)) {
            askListen(in);
            return;
        }
        boolean settings = in != null && in.getBooleanExtra(EXTRA_SETTINGS, false);
        boolean camera = in != null && (in.getBooleanExtra(EXTRA_ASK_CAMERA, false) || in.getBooleanExtra(EXTRA_ASK_MIC, false));
        if (settings || camera) {
            showSettings();
            askCamera(in);
            return;
        }
        launching = true; // onResume starts the face
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent.getBooleanExtra(EXTRA_ASK_LISTEN, false)) {
            launching = false;
            askListen(intent);
            return;
        }
        if (intent.getBooleanExtra(EXTRA_SETTINGS, false) || intent.getBooleanExtra(EXTRA_ASK_CAMERA, false)
                || intent.getBooleanExtra(EXTRA_ASK_MIC, false)) {
            launching = false;
            showSettings();
            askCamera(intent);
        }
    }

    private void showSettings() {
        if (status != null) return;
        // The Setup screen in the brand's look (docs/brand.md): night ground,
        // Fredoka text, Bungee title and tags, rows on night-700, pills and
        // dot-blue switches and sliders.
        getWindow().setStatusBarColor(Brand.NIGHT_800);
        getWindow().setNavigationBarColor(Brand.NIGHT_800);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(20), dp(32), dp(20), dp(32));
        col.setBackgroundColor(Brand.NIGHT_800);

        TextView title = text("Pointella", 30);
        title.setTypeface(Brand.display(this));
        col.addView(title);
        TextView about = text("Floats the dot face over your other apps. Drag it to move it, "
                + "pinch it to resize it, tap the face and it reacts. Hold it for the menu. "
                + "Close it from the menu or its notification.", 15);
        about.setTextColor(Brand.INK_MUTED);
        about.setPadding(0, dp(8), 0, dp(20));
        col.addView(about);

        status = text("", 15);
        status.setPadding(0, 0, 0, dp(12));
        col.addView(status);

        toggle = new Button(this);
        toggle.setOnClickListener(v -> {
            if (OverlayService.running) stop(); else start();
        });
        col.addView(toggle, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        col.addView(tag("LOOK"));
        col.addView(slider("Darkness behind the face", 0, 100, prefs.darkness(), "%",
                v -> { prefs.darkness(v); apply(); }));
        col.addView(slider("Size", Prefs.MIN_WIDTH_DP, Prefs.MAX_WIDTH_DP, prefs.widthDp(), " dp",
                v -> { prefs.widthDp(v); apply(); }));
        col.addView(slider("Dots (fewer is lighter on the battery)", 2, 100, prefs.dots() / 1000, " thousand",
                v -> { prefs.dots(v * 1000); apply(); }));

        // Which feature sets the menu offers (Phex: switch off what you don't use).
        col.addView(tag("IN THE MENU"));
        for (String[] f : Prefs.FEATURES) {
            android.widget.Switch sw = new android.widget.Switch(this);
            sw.setText(f[1]);
            Brand.body(sw, Brand.INK, 16);
            brandSwitch(sw);
            sw.setChecked(prefs.feature(f[0]));
            sw.setOnCheckedChangeListener((b, on) -> { prefs.feature(f[0], on); apply(); });
            col.addView(row(sw));
        }

        // Which build this is, and whether a newer one is out (tap = Update).
        TextView build = text("", 13);
        build.setPadding(0, dp(28), 0, 0);
        build.setTextColor(Brand.INK_MUTED);
        long mine;
        try { mine = Updater.versionCode(this); } catch (Exception e) { mine = -1; }
        build.setText(Updater.buildLine(mine, -1));
        build.setOnClickListener(v -> Updater.run(this));
        col.addView(build);
        Updater.check(this, (latest, me) -> runOnUiThread(() -> build.setText(Updater.buildLine(me, latest))));

        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.setBackgroundColor(Brand.NIGHT_800);
        scroll.addView(col);
        setContentView(scroll);
        refresh();
    }

    /** Asks for the camera (Me) or the microphone (Mic) when the floater sent us for it. */
    private void askCamera(Intent intent) {
        if (intent == null) return;
        boolean mic = intent.getBooleanExtra(EXTRA_ASK_MIC, false);
        if (!mic && !intent.getBooleanExtra(EXTRA_ASK_CAMERA, false)) return;
        intent.removeExtra(EXTRA_ASK_CAMERA);
        intent.removeExtra(EXTRA_ASK_MIC);
        String permission = mic ? Manifest.permission.RECORD_AUDIO : Manifest.permission.CAMERA;
        if (checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) {
            ready(mic);
        } else {
            requestPermissions(new String[] { permission }, mic ? ASK_MIC : ASK_CAMERA);
        }
    }

    /**
     * Listen in one go: recording first if not yet allowed, then Android's own
     * question (like for screen sharing); the answer goes to the floater.
     */
    private void askListen(Intent intent) {
        intent.removeExtra(EXTRA_ASK_LISTEN);
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, ASK_LISTEN_MIC);
            return;
        }
        askCapture();
    }

    private void askCapture() {
        MediaProjectionManager mpm = getSystemService(MediaProjectionManager.class);
        try {
            // Android 14+ also offers "a single app" (Phex wants it): Android
            // then opens that app; the face comes back on top once answered.
            startActivityForResult(mpm.createScreenCaptureIntent(), ASK_LISTEN);
        } catch (RuntimeException e) {
            answerListen(RESULT_CANCELED, null);
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == ASK_LISTEN) answerListen(result, data);
    }

    // Started from here, in front, so the floater may take the projection type.
    private void answerListen(int result, Intent data) {
        Intent to = new Intent(this, OverlayService.class)
                .setAction(OverlayService.ACTION_LISTEN)
                .putExtra(OverlayService.EXTRA_CODE, result);
        if (data != null) to.putExtra(OverlayService.EXTRA_DATA, data);
        // A yes must start in the foreground (the projection type); a no only tells it.
        if (OverlayService.running) {
            if (result == RESULT_OK && data != null) startForegroundService(to);
            else startService(to);
        }
        finish(); // back to whatever was playing, the face on top
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == ASK_LISTEN_MIC) {
            boolean yes = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
            if (yes) askCapture();
            else answerListen(RESULT_CANCELED, null);
            return;
        }
        if (code != ASK_CAMERA && code != ASK_MIC) return;
        boolean mic = code == ASK_MIC;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) ready(mic);
        else status.setText(mic
                ? "Without the microphone the mouth can't follow your voice. You can allow it later in Android's app settings."
                : "Without the camera the face can't copy yours. You can allow it later in Android's app settings.");
    }

    // The floating face may use the camera or microphone only if its service
    // (re)starts while this screen is in front, so start it again now, then step aside.
    private void ready(boolean mic) {
        if (OverlayService.running) startForegroundService(new Intent(this, OverlayService.class));
        status.setText(mic ? "Microphone allowed. Hold the face and tap Action, then Mic." : "Camera allowed. Hold the face and tap Me.");
        status.postDelayed(this::finish, 900);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (launching) {
            if (Settings.canDrawOverlays(this)) {
                start();
                finish(); // the face floats; nothing to show here
                return;
            }
            if (!askedOverlay) { // first run: Android's switch, then back here
                askedOverlay = true;
                start();
                return;
            }
            launching = false; // came back without the switch: explain on the settings screen
            showSettings();
        }
        refresh();
    }

    private void start() {
        if (!Settings.canDrawOverlays(this)) {
            // Android asks the person once, on its own settings screen.
            startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getPackageName())));
            return;
        }
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 1);
        }
        startForegroundService(new Intent(this, OverlayService.class));
        if (status != null) status.postDelayed(this::refresh, 300);
    }

    private void stop() {
        startService(new Intent(this, OverlayService.class).setAction(OverlayService.ACTION_STOP));
        status.postDelayed(this::refresh, 300);
    }

    // Settings changed: a running face picks them up.
    private void apply() {
        if (OverlayService.running) {
            startService(new Intent(this, OverlayService.class).setAction(OverlayService.ACTION_APPLY));
        }
    }

    private void refresh() {
        if (status == null) return;
        boolean allowed = Settings.canDrawOverlays(this);
        if (OverlayService.running) {
            status.setText("The face is floating.");
            toggle.setText("Close the face");
            Brand.button(toggle, false);
        } else if (!allowed) {
            status.setText("First allow Pointella to \"display over other apps\". The button opens that setting; come back here after.");
            toggle.setText("Allow and start");
            Brand.button(toggle, true);
        } else {
            status.setText("Ready.");
            toggle.setText("Start floating face");
            Brand.button(toggle, true);
        }
    }

    interface OnValue { void set(int v); }

    private android.view.View slider(String label, int min, int max, int value, String unit, OnValue on) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        TextView name = text("", 16);
        box.addView(name);
        SeekBar bar = new SeekBar(this);
        bar.setMax(max - min);
        bar.setProgress(Prefs.clamp(value, min, max) - min);
        bar.setProgressTintList(android.content.res.ColorStateList.valueOf(Brand.DOT));
        bar.setThumbTintList(android.content.res.ColorStateList.valueOf(Brand.DOT));
        bar.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(Brand.RIM_STRONG));
        bar.setPadding(dp(8), dp(12), dp(8), dp(4));
        name.setText(label + ": " + (bar.getProgress() + min) + unit);
        bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar b, int p, boolean user) {
                name.setText(label + ": " + (p + min) + unit);
            }
            @Override public void onStartTrackingTouch(SeekBar b) { }
            @Override public void onStopTrackingTouch(SeekBar b) { on.set(b.getProgress() + min); }
        });
        box.addView(bar);
        return row(box);
    }

    /** .pt-row: a Setup row on night-700 with the medium radius, 8dp apart. */
    private android.view.View row(android.view.View inside) {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.VERTICAL);
        r.setPadding(dp(16), dp(12), dp(16), dp(12));
        r.setBackground(Brand.round(this, Brand.NIGHT_700, 0, 0, 16));
        r.addView(inside, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(8);
        r.setLayoutParams(lp);
        return r;
    }

    /** .pt-tag: a small Bungee section tag in dot-soft. */
    private TextView tag(String s) {
        TextView t = text(s, 13);
        t.setTypeface(Brand.display(this));
        t.setTextColor(Brand.DOT_SOFT);
        t.setLetterSpacing(0.08f);
        t.setPadding(dp(4), dp(28), 0, dp(4));
        return t;
    }

    /** .pt-switch: on = a dot-blue track with an on-dot thumb; off = night with a muted thumb. */
    private static void brandSwitch(android.widget.Switch sw) {
        int[][] states = { { android.R.attr.state_checked }, { } };
        sw.setThumbTintList(new android.content.res.ColorStateList(states, new int[] { Brand.ON_DOT, Brand.INK_MUTED }));
        sw.setTrackTintList(new android.content.res.ColorStateList(states, new int[] { Brand.DOT, Brand.RIM_STRONG }));
        sw.setMinHeight(Math.round(40 * sw.getResources().getDisplayMetrics().density));
    }

    private TextView text(String s, int sp) {
        TextView t = new TextView(this);
        t.setText(s);
        Brand.body(t, Brand.INK, sp);
        t.setGravity(Gravity.START);
        return t;
    }

    private int dp(float v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
