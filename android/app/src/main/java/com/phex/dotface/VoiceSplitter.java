package com.phex.dotface;

/**
 * Live AI voice split for Listen along: pulls the singing voice out of the
 * captured song as it plays, with a small neural network (Spleeter's vocals
 * model, see VoiceModel). Plain Java, no Android: the tests run it on a desktop.
 *
 * How: a short-time spectrum of each channel (44.1 kHz, 4096-sample frames,
 * a new frame every 1024 samples, as the model was trained). The model looks
 * at the last WINDOW frames (about 1.5 s) and estimates how loud the voice is
 * in every frequency of every frame. It runs once per STEP new frames; its
 * answer for frames LOOK frames short of the newest is used (they have a
 * little of what comes after them, which the model likes). Per bin:
 *
 *   keep = v^2 / (v^2 + rest^2)      v: the voice's level, rest = |X| - v
 *
 * and the kept spectrum goes back to sound (overlap-add). The lag:
 * one frame (93 ms) + LOOK + STEP frames (139 ms) + the model's own time.
 *
 * push(left, right, n) takes sound in any block size; the voice comes out
 * through the Sink in blocks of 1024 samples, stereo.
 */
final class VoiceSplitter {
    static final int RATE = 44100;
    static final int N = 4096;          // frame length
    static final int HOP = 1024;        // a new frame every HOP samples
    static final int BINS = 1024;       // bins the model sees (0 to 11 kHz)
    static final int WINDOW = 64;       // frames the model sees at once (it needs a multiple of 64)
    static final int STEP = 4;          // new frames per model run
    static final int LOOK = 2;          // frames after the ones used

    /** The network: in [2][WINDOW][BINS] magnitudes (left, right), out the voice's, same layout. */
    interface Model {
        void run(float[] in, float[] out);
    }

    interface Sink {
        void voice(float[] left, float[] right, int n);
    }

    private final Model model;
    private final Sink sink;
    private final float[] win = new float[N];
    private final Fft fft = new Fft(N);

    // Input: the last N samples per channel, filled HOP at a time.
    private final float[][] in = new float[2][N];
    private int fill = N - HOP;

    // Every frame's spectrum, kept until its mask is known (ring of WINDOW frames).
    private final float[][][] re = new float[2][WINDOW][N / 2 + 1];
    private final float[][][] im = new float[2][WINDOW][N / 2 + 1];
    private final float[] mags = new float[2 * WINDOW * BINS]; // ring by frame
    private long frames;       // frames made so far
    private long done;         // frames already masked and added back

    private final float[] modelIn = new float[2 * WINDOW * BINS];
    private final float[] modelOut = new float[2 * WINDOW * BINS];

    // Overlap-add: N samples per channel, starting at sample (done * HOP).
    private final float[][] ola = new float[2][N];
    private final float[] fr = new float[N], fi = new float[N];

    long runs;          // model runs so far
    long runNanos;      // time spent in them

    VoiceSplitter(Model model, Sink sink) {
        this.model = model;
        this.sink = sink;
        for (int i = 0; i < N; i++) win[i] = (float) (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); // periodic Hann
    }

    void push(float[] left, float[] right, int n) {
        for (int i = 0; i < n; i++) {
            in[0][fill] = left[i];
            in[1][fill] = right[i];
            if (++fill == N) {
                frame();
                System.arraycopy(in[0], HOP, in[0], 0, N - HOP);
                System.arraycopy(in[1], HOP, in[1], 0, N - HOP);
                fill = N - HOP;
            }
        }
    }

    /** One new frame: its spectrum is kept; every STEP frames the model runs. */
    private void frame() {
        int slot = (int) (frames % WINDOW);
        for (int c = 0; c < 2; c++) {
            for (int i = 0; i < N; i++) { fr[i] = in[c][i] * win[i]; fi[i] = 0; }
            fft.transform(fr, fi, false);
            float[] r = re[c][slot], m = im[c][slot];
            int base = (c * WINDOW + slot) * BINS;
            for (int k = 0; k <= N / 2; k++) {
                r[k] = fr[k];
                m[k] = fi[k];
                if (k < BINS) mags[base + k] = (float) Math.hypot(fr[k], fi[k]);
            }
        }
        frames++;
        if (frames % STEP == 0) separate();
    }

    private void separate() {
        // The window, oldest frame first (frames before the start are silence).
        long first = frames - WINDOW;
        for (int c = 0; c < 2; c++) {
            for (int j = 0; j < WINDOW; j++) {
                long f = first + j;
                int dst = (c * WINDOW + j) * BINS;
                if (f < 0) java.util.Arrays.fill(modelIn, dst, dst + BINS, 0f);
                else System.arraycopy(mags, (c * WINDOW + (int) (f % WINDOW)) * BINS, modelIn, dst, BINS);
            }
        }
        long t = System.nanoTime();
        model.run(modelIn, modelOut);
        runNanos += System.nanoTime() - t;
        runs++;
        // Frames up to (newest - LOOK) get their masks now.
        long upTo = frames - LOOK; // exclusive
        while (done < upTo) {
            int j = (int) (done - first);
            if (j >= 0) addBack(done, j);
            else addBack(done, -1);
            done++;
        }
    }

    /** Frame f, masked by the model's answer at window position j (-1: none, silence), back to sound. */
    private void addBack(long f, int j) {
        int slot = (int) (f % WINDOW);
        for (int c = 0; c < 2; c++) {
            float[] r = re[c][slot], m = im[c][slot];
            int base = (c * WINDOW + j) * BINS;
            for (int k = 0; k <= N / 2; k++) {
                float g = 0;
                if (j >= 0 && k < BINS) {
                    float x = modelIn[base + k], v = Math.min(modelOut[base + k], x);
                    float rest = x - v;
                    float vv = v * v;
                    g = vv / (vv + rest * rest + 1e-10f);
                }
                fr[k] = r[k] * g;
                fi[k] = m[k] * g;
                if (k > 0 && k < N / 2) { fr[N - k] = fr[k]; fi[N - k] = -fi[k]; }
            }
            fft.transform(fr, fi, true);
            float[] o = ola[c];
            for (int i = 0; i < N; i++) o[i] += fr[i] * win[i] / 1.5f; // Hann in and out, 3/4 overlap: sums to 1.5
        }
        // The first HOP samples are final now: out they go.
        sink.voice(ola[0], ola[1], HOP);
        for (int c = 0; c < 2; c++) {
            System.arraycopy(ola[c], HOP, ola[c], 0, N - HOP);
            java.util.Arrays.fill(ola[c], N - HOP, N, 0f);
        }
    }

    /** Average milliseconds per model run, and the budget (a run per STEP frames of sound). */
    String timing() {
        double ms = runs == 0 ? 0 : runNanos / 1e6 / runs;
        return String.format(java.util.Locale.ROOT, "%.0f ms per run of %.0f ms", ms, STEP * HOP * 1000.0 / RATE);
    }

    /** Radix-2 complex FFT, in place. */
    static final class Fft {
        private final int n;
        private final float[] cos, sin;

        Fft(int n) {
            this.n = n;
            cos = new float[n / 2];
            sin = new float[n / 2];
            for (int i = 0; i < n / 2; i++) {
                cos[i] = (float) Math.cos(2 * Math.PI * i / n);
                sin[i] = (float) Math.sin(2 * Math.PI * i / n);
            }
        }

        void transform(float[] re, float[] im, boolean inverse) {
            for (int i = 1, j = 0; i < n; i++) {
                int bit = n >> 1;
                for (; (j & bit) != 0; bit >>= 1) j ^= bit;
                j ^= bit;
                if (i < j) {
                    float t = re[i]; re[i] = re[j]; re[j] = t;
                    t = im[i]; im[i] = im[j]; im[j] = t;
                }
            }
            for (int len = 2; len <= n; len <<= 1) {
                int half = len >> 1, step = n / len;
                for (int i = 0; i < n; i += len) {
                    for (int k = 0; k < half; k++) {
                        float wr = cos[k * step], wi = inverse ? sin[k * step] : -sin[k * step];
                        int a = i + k, b = a + half;
                        float xr = re[b] * wr - im[b] * wi;
                        float xi = re[b] * wi + im[b] * wr;
                        re[b] = re[a] - xr; im[b] = im[a] - xi;
                        re[a] += xr; im[a] += xi;
                    }
                }
            }
            if (inverse) for (int i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
        }
    }
}
