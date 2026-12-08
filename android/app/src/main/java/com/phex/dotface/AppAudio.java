package com.phex.dotface;

import android.annotation.SuppressLint;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioPlaybackCaptureConfiguration;
import android.media.AudioRecord;
import android.media.projection.MediaProjection;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;

/**
 * Listen along (Action › Listen in the floater's menu): records what other
 * apps play (Android 10 and up, AudioPlaybackCapture), so the face's mouth can
 * follow a song playing in Spotify, YouTube and so on. Android asks each time
 * (the screen-sharing question); apps can opt out, and then give silence.
 * Nothing is saved: the sound only goes to the page, which follows it live.
 *
 * The page pulls the sound with read(): base64 of 16-bit little-endian
 * stereo at 24 kHz (half of the 48 kHz recorded, which is plenty for the
 * voice), everything since the last read, at most one second.
 */
final class AppAudio {
    static final int RATE = 24000;
    private static final int IN_RATE = 48000;
    private static final String TAG = "dotface";

    private final Object lock = new Object();
    private final short[] ring = new short[RATE * 2]; // one second, stereo
    private int head, size;               // ring start and number of shorts waiting

    private MediaProjection projection;
    private AudioRecord record;
    private Thread reader;
    private volatile boolean running;
    private volatile String state = "off"; // off, asking, on, denied, error: ...

    String state() { return state; }

    void asking() { if (!running) state = "asking"; }

    void denied() { if (!running) state = "denied"; }

    /** Starts recording other apps' sound through this projection (just allowed). */
    @SuppressLint("MissingPermission") // RECORD_AUDIO is checked before Android is asked
    void start(MediaProjection p) {
        stop();
        if (Build.VERSION.SDK_INT < 29) { state = "error: needs Android 10"; return; }
        projection = p;
        try {
            p.registerCallback(new MediaProjection.Callback() {
                @Override public void onStop() { if (projection == p) stop(); } // ended from the status bar
            }, new Handler(Looper.getMainLooper()));
            AudioPlaybackCaptureConfiguration config = new AudioPlaybackCaptureConfiguration.Builder(p)
                    .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                    .addMatchingUsage(AudioAttributes.USAGE_GAME)
                    .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                    .build();
            AudioFormat format = new AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(IN_RATE)
                    .setChannelMask(AudioFormat.CHANNEL_IN_STEREO)
                    .build();
            int min = AudioRecord.getMinBufferSize(IN_RATE, AudioFormat.CHANNEL_IN_STEREO, AudioFormat.ENCODING_PCM_16BIT);
            record = new AudioRecord.Builder()
                    .setAudioFormat(format)
                    .setBufferSizeInBytes(Math.max(min, IN_RATE / 5 * 4)) // 200 ms
                    .setAudioPlaybackCaptureConfig(config)
                    .build();
            if (record.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("recorder did not start");
            record.startRecording();
        } catch (RuntimeException e) {
            Log.e(TAG, "listen along failed", e);
            String message = e.getMessage();
            stop();
            state = "error: " + (message == null ? e.getClass().getSimpleName() : message);
            return;
        }
        synchronized (lock) { head = size = 0; }
        running = true;
        state = "on";
        AudioRecord r = record;
        reader = new Thread(() -> pump(r), "dotface-listen");
        reader.start();
    }

    /** Reads 20 ms blocks, halves the rate (pairs averaged) and keeps them for the page. */
    private void pump(AudioRecord r) {
        short[] block = new short[IN_RATE / 50 * 2];
        while (running) {
            int n = r.read(block, 0, block.length);
            if (n <= 0) {
                if (n < 0) { Log.w(TAG, "listen along read " + n); break; }
                continue;
            }
            synchronized (lock) {
                for (int i = 0; i + 3 < n; i += 4) {
                    put((short) ((block[i] + block[i + 2]) / 2));     // left
                    put((short) ((block[i + 1] + block[i + 3]) / 2)); // right
                }
            }
        }
    }

    private void put(short v) {
        if (size == ring.length) { head = (head + 1) % ring.length; size--; } // full: the oldest goes
        ring[(head + size) % ring.length] = v;
        size++;
    }

    /** Everything recorded since the last call, as base64; empty if nothing. */
    String read() {
        byte[] bytes;
        synchronized (lock) {
            int pairs = size / 2 * 2;
            if (pairs == 0) return "";
            bytes = new byte[pairs * 2];
            for (int i = 0; i < pairs; i++) {
                short v = ring[(head + i) % ring.length];
                bytes[2 * i] = (byte) v;
                bytes[2 * i + 1] = (byte) (v >> 8);
            }
            head = (head + pairs) % ring.length;
            size -= pairs;
        }
        return Base64.encodeToString(bytes, Base64.NO_WRAP);
    }

    void stop() {
        running = false;
        Thread t = reader;
        reader = null;
        AudioRecord r = record;
        record = null;
        if (r != null) {
            try { r.stop(); } catch (IllegalStateException ignored) { }
        }
        if (t != null) {
            try { t.join(300); } catch (InterruptedException ignored) { }
        }
        if (r != null) r.release();
        MediaProjection p = projection;
        projection = null;
        if (p != null) p.stop(); // onStop calls back here: nothing left to do then
        state = "off";
    }
}
