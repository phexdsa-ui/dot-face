package com.phex.dotface;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.concurrent.TimeUnit;

/**
 * Runs inside Shizuku's process as the ADB "shell" user (not in the app), so
 * it may do what ADB may: stop another app (am force-stop), see which app is
 * on screen (dumpsys), start activities. Started by GameTools through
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
}
