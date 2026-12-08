package com.phex.dotface;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

/**
 * The app's one screen: start or stop the floating face, and set how dark
 * its patch is, how big it is and how many dots it has.
 */
public class MainActivity extends Activity {
    /** Set by the overlay (Me in its menu): ask for the camera. */
    static final String EXTRA_ASK_CAMERA = "askCamera";
    private static final int ASK_CAMERA = 2;

    private Prefs prefs;
    private TextView status;
    private Button toggle;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = new Prefs(this);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(24), dp(32), dp(24), dp(24));
        col.setBackgroundColor(Color.rgb(8, 12, 22));

        TextView title = text("Dot face", 26);
        col.addView(title);
        TextView about = text("Floats the dot face over your other apps. Drag it to move it, "
                + "pinch it to resize it, tap the face and it reacts. Hold it for the menu. "
                + "Close it from the menu or its notification.", 15);
        about.setPadding(0, dp(8), 0, dp(20));
        col.addView(about);

        status = text("", 15);
        col.addView(status);

        toggle = new Button(this);
        toggle.setOnClickListener(v -> {
            if (OverlayService.running) stop(); else start();
        });
        col.addView(toggle);

        col.addView(slider("Darkness behind the face", 0, 100, prefs.darkness(), "%",
                v -> { prefs.darkness(v); apply(); }));
        col.addView(slider("Size", Prefs.MIN_WIDTH_DP, Prefs.MAX_WIDTH_DP, prefs.widthDp(), " dp",
                v -> { prefs.widthDp(v); apply(); }));
        col.addView(slider("Dots (fewer is lighter on the battery)", 2, 100, prefs.dots() / 1000, " thousand",
                v -> { prefs.dots(v * 1000); apply(); }));

        setContentView(col);
        askCamera(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        askCamera(intent);
    }

    private void askCamera(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(EXTRA_ASK_CAMERA, false)) return;
        intent.removeExtra(EXTRA_ASK_CAMERA);
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            cameraReady();
        } else {
            requestPermissions(new String[] { Manifest.permission.CAMERA }, ASK_CAMERA);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != ASK_CAMERA) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) cameraReady();
        else status.setText("Without the camera the face can't copy yours. You can allow it later in Android's app settings.");
    }

    // The floating face may use the camera only if its service (re)starts
    // while this screen is in front, so start it again now, then step aside.
    private void cameraReady() {
        if (OverlayService.running) startForegroundService(new Intent(this, OverlayService.class));
        status.setText("Camera allowed. Hold the face and tap Me.");
        status.postDelayed(this::moveTaskToBack, 900);
    }

    private void moveTaskToBack() { moveTaskToBack(true); }

    @Override
    protected void onResume() {
        super.onResume();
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
        status.postDelayed(this::refresh, 300);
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
        boolean allowed = Settings.canDrawOverlays(this);
        if (OverlayService.running) {
            status.setText("The face is floating.");
            toggle.setText("Close the face");
        } else if (!allowed) {
            status.setText("First allow Dot face to \"display over other apps\". The button opens that setting; come back here after.");
            toggle.setText("Allow and start");
        } else {
            status.setText("Ready.");
            toggle.setText("Start floating face");
        }
    }

    interface OnValue { void set(int v); }

    private LinearLayout slider(String label, int min, int max, int value, String unit, OnValue on) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(0, dp(20), 0, 0);
        TextView name = text("", 15);
        box.addView(name);
        SeekBar bar = new SeekBar(this);
        bar.setMax(max - min);
        bar.setProgress(Prefs.clamp(value, min, max) - min);
        name.setText(label + ": " + (bar.getProgress() + min) + unit);
        bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar b, int p, boolean user) {
                name.setText(label + ": " + (p + min) + unit);
            }
            @Override public void onStartTrackingTouch(SeekBar b) { }
            @Override public void onStopTrackingTouch(SeekBar b) { on.set(b.getProgress() + min); }
        });
        box.addView(bar);
        return box;
    }

    private TextView text(String s, int sp) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(Color.rgb(205, 221, 238));
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setGravity(Gravity.START);
        return t;
    }

    private int dp(float v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
