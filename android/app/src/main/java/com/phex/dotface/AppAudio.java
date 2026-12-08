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
 * stereo at 22.05 kHz (half of the 44.1 kHz recorded, which is plenty for the
 * voice), everything since the last read, at most one second.
 *
 * With the AI filter on (the default; setAi), what the page gets is the voice
 * alone, split off by VoiceSplitter on a thread of its own (about 0.25 s
 * later than the song); mode() then says "ai". Otherwise the whole mix,
 * and the page splits it its own, lighter way ("plain").
 */
final class AppAudio {
    static final int RATE = 22050;
    private static final int IN_RATE = VoiceSplitter.RATE; // 44100, what the AI filter needs
    private static final String TAG = "dotface";

    private final Object lock = new Object();
    private final short[] ring = new short[RATE * 2]; // one second, stereo
    private int head, size;               // ring start and number of shorts waiting

    private MediaProjection projection;
    private AudioRecord record;
    private Thread reader;
    private volatile boolean running;
    private volatile String state = "off"; // off, asking, on, denied, error: ...

    // The AI filter.
    private final android.content.Context context;
    private volatile boolean ai;
    private volatile boolean aiReady;      // the model is loaded and running
    private VoiceModel model;              // loaded once, kept for the next Listen
    private java.util.concurrent.ArrayBlockingQueue<float[][]> toSplit;
    private Thread splitThread;
    private volatile String aiNote = "";   // why the AI filter is off, or how fast it runs

    AppAudio(android.content.Context context, boolean ai) {
        this.context = context.getApplicationContext();
        this.ai = ai;
    }

    /** "ai" while the voice is split off here, else "plain". */
    String mode() { return ai && aiReady ? "ai" : "plain"; }

    int rate() { return RATE; }

    String aiNote() { return aiNote; }

    /** The AI filter on or off; takes effect at once (the page asks mode() again). */
    void setAi(boolean on) {
        ai = on;
        if (running && on && splitThread == null) startSplitter();
        if (!on) stopSplitter();
    }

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
        if (ai) startSplitter();
        state = "on";
        AudioRecord r = record;
        reader = new Thread(() -> pump(r), "dotface-listen");
        reader.start();
    }

    /**
     * Reads 20 ms blocks. With the AI filter they go to the splitter's
     * thread; without, the rate is halved (pairs averaged) and they are kept
     * for the page.
     */
    private void pump(AudioRecord r) {
        short[] block = new short[IN_RATE / 50 * 2];
        while (running) {
            int n = r.read(block, 0, block.length);
            if (n <= 0) {
                if (n < 0) { Log.w(TAG, "listen along read " + n); break; }
                continue;
            }
            java.util.concurrent.ArrayBlockingQueue<float[][]> q = toSplit;
            if (ai && aiReady && q != null) {
                float[][] lr = new float[2][n / 2];
                for (int i = 0, j = 0; i + 1 < n; i += 2, j++) {
                    lr[0][j] = block[i] / 32768f;
                    lr[1][j] = block[i + 1] / 32768f;
                }
                if (!q.offer(lr)) { q.poll(); q.offer(lr); } // too slow: the oldest goes
                continue;
            }
            if (ai && !aiReady && splitThread != null) continue; // loading: nothing yet
            synchronized (lock) {
                for (int i = 0; i + 3 < n; i += 4) {
                    put((short) ((block[i] + block[i + 2]) / 2));     // left
                    put((short) ((block[i + 1] + block[i + 3]) / 2)); // right
                }
            }
        }
    }

    // ---------- the AI filter's thread ----------

    private void startSplitter() {
        if (splitThread != null) return;
        if (!VoiceModel.bundled(context)) { aiNote = "this build has no AI model"; return; }
        toSplit = new java.util.concurrent.ArrayBlockingQueue<>(25); // half a second
        Thread t = new Thread(this::split, "dotface-voice");
        t.setPriority(Thread.NORM_PRIORITY - 1);
        splitThread = t;
        t.start();
    }

    private void stopSplitter() {
        Thread t = splitThread;
        splitThread = null;
        aiReady = false;
        if (t != null) {
            t.interrupt();
            try { t.join(500); } catch (InterruptedException ignored) { }
        }
        toSplit = null;
    }

    private void split() {
        try {
            if (model == null) model = new VoiceModel(context);
        } catch (Exception | LinkageError e) {
            Log.e(TAG, "AI voice filter did not load", e);
            aiNote = "the AI model did not load: " + e.getMessage();
            ai = false;
            splitThread = null;
            return;
        }
        // The voice, halved in rate (pairs averaged), for the page.
        VoiceSplitter splitter = new VoiceSplitter(model, (l, r, n) -> {
            synchronized (lock) {
                for (int i = 0; i + 1 < n; i += 2) {
                    put(clip((l[i] + l[i + 1]) * 0.5f));
                    put(clip((r[i] + r[i + 1]) * 0.5f));
                }
            }
        });
        aiReady = true;
        long told = System.nanoTime();
        java.util.concurrent.ArrayBlockingQueue<float[][]> q = toSplit;
        try {
            while (splitThread == Thread.currentThread() && q != null) {
                float[][] lr = q.take();
                splitter.push(lr[0], lr[1], lr[0].length);
                if (System.nanoTime() - told > 5_000_000_000L) {
                    told = System.nanoTime();
                    aiNote = splitter.timing();
                    Log.i(TAG, "AI voice filter: " + aiNote);
                }
            }
        } catch (InterruptedException ignored) {
            // stopped
        } catch (RuntimeException e) {
            Log.e(TAG, "AI voice filter failed", e);
            aiNote = "the AI filter stopped: " + e.getMessage();
            ai = false;
        } finally {
            aiReady = false;
        }
    }

    private static short clip(float v) {
        int x = Math.round(v * 32767f);
        return (short) Math.max(-32768, Math.min(32767, x));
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
        stopSplitter();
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
