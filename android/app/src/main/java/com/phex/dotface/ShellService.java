package com.phex.dotface;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.concurrent.TimeUnit;

/**
 * Runs inside Shizuku's process as the ADB "shell" user (not in the app), so
 * it may do what ADB may: stop another app (am force-stop), see which app is
 * on screen (dumpsys), start activities, read the screen (screencap) for
 * the account recipes' pictures. Started by GameTools through
 * Shizuku.bindUserService. No root.
 */
public class ShellService extends IShell.Stub {
    private static final int MAX = 64 * 1024;

    public ShellService() { }

    @Override public void destroy() { System.exit(0); }

    @Override public String run(String command) {
        try {
            Process p = new ProcessBuilder("sh", "-c", command).redirectErrorStream(true).start();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            try (InputStream in = p.getInputStream()) {
                for (int n; (n = in.read(buf)) > 0; ) {
                    if (out.size() < MAX) out.write(buf, 0, Math.min(n, MAX - out.size()));
                }
            }
            if (!p.waitFor(20, TimeUnit.SECONDS)) { p.destroy(); return "124\n" + out; }
            return p.exitValue() + "\n" + out;
        } catch (Exception e) {
            return "127\n" + e;
        }
    }

    private static final String SCREEN = "/data/local/tmp/pointella-screen.png";

    private Bitmap screen(int scale) {
        String r = run("screencap -p " + SCREEN);
        if (!r.startsWith("0")) return null;
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inSampleSize = Math.max(1, scale);
        Bitmap b = BitmapFactory.decodeFile(SCREEN, o);
        new File(SCREEN).delete();
        return b;
    }

    @Override public byte[] grey(int scale) {
        try {
            Bitmap b = screen(scale);
            if (b == null) return new byte[0];
            int w = b.getWidth(), h = b.getHeight();
            int[] px = new int[w * h];
            b.getPixels(px, 0, w, 0, 0, w, h);
            b.recycle();
            byte[] out = new byte[8 + w * h];
            out[0] = (byte) (w >>> 24); out[1] = (byte) (w >>> 16); out[2] = (byte) (w >>> 8); out[3] = (byte) w;
            out[4] = (byte) (h >>> 24); out[5] = (byte) (h >>> 16); out[6] = (byte) (h >>> 8); out[7] = (byte) h;
            for (int i = 0; i < px.length; i++) {
                int c = px[i];
                out[8 + i] = (byte) ((((c >> 16) & 255) * 77 + ((c >> 8) & 255) * 150 + (c & 255) * 29) >> 8);
            }
            return out;
        } catch (Throwable t) {
            return new byte[0];
        }
    }

    @Override public byte[] crop(int x, int y, int w, int h, int size) {
        try {
            Bitmap b = screen(1);
            if (b == null) return new byte[0];
            int x0 = Math.max(0, Math.min(x, b.getWidth() - 1)), y0 = Math.max(0, Math.min(y, b.getHeight() - 1));
            int cw = Math.max(1, Math.min(w, b.getWidth() - x0)), ch = Math.max(1, Math.min(h, b.getHeight() - y0));
            Bitmap part = Bitmap.createScaledBitmap(Bitmap.createBitmap(b, x0, y0, cw, ch), size, size, true);
            b.recycle();
            ByteArrayOutputStream png = new ByteArrayOutputStream();
            part.compress(Bitmap.CompressFormat.PNG, 100, png);
            return png.toByteArray();
        } catch (Throwable t) {
            return new byte[0];
        }
    }

    @Override public byte[] jpeg(int quality) {
        try {
            Bitmap b = screen(1);
            if (b == null) return new byte[0];
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.JPEG, Math.max(1, Math.min(100, quality)), out);
            b.recycle();
            return out.toByteArray();
        } catch (Throwable t) {
            return new byte[0];
        }
    }
}
