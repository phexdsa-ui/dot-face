package com.phex.dotface;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * The app's own web files (copied into the APK's assets/web at build time),
 * served at https://appassets.androidplatform.net/assets/web/..., with the
 * types that modules and WebAssembly need, and with byte ranges, so a song's
 * position bar can jump around in a bundled song.
 */
final class WebAssets {
    static final String HOST = "appassets.androidplatform.net";
    static final String ROOT = "https://" + HOST + "/assets/web/";

    private WebAssets() { }

    /** The answer for a request to the app's files, or null to let the WebView fetch it from the web. */
    static WebResourceResponse respond(Context c, WebResourceRequest request) {
        Uri url = request.getUrl();
        String path = url.getPath();
        if (!HOST.equals(url.getHost()) || path == null || !path.startsWith("/assets/")) return null;
        path = path.substring("/assets/".length());
        Map<String, String> headers = new HashMap<>();
        headers.put("Accept-Ranges", "bytes");
        headers.put("Cache-Control", "no-cache");
        String mime = mime(path);
        String range = request.getRequestHeaders().get("Range");
        if (range == null) range = request.getRequestHeaders().get("range");
        try {
            if (range != null && range.startsWith("bytes=")) {
                long length = length(c, path);
                if (length >= 0) return partial(c, path, mime, headers, range, length);
            }
            InputStream in = c.getAssets().open(path);
            long length = length(c, path);
            if (length >= 0) headers.put("Content-Length", String.valueOf(length));
            return new WebResourceResponse(mime, null, 200, "OK", headers, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", null, 404, "Not found", headers, null);
        }
    }

    private static WebResourceResponse partial(Context c, String path, String mime, Map<String, String> headers,
                                               String range, long length) throws IOException {
        String[] ends = range.substring("bytes=".length()).split(",")[0].trim().split("-", -1);
        long from, to;
        if (ends[0].isEmpty()) { // the last N bytes
            long n = Long.parseLong(ends[1]);
            from = Math.max(0, length - n);
            to = length - 1;
        } else {
            from = Long.parseLong(ends[0]);
            to = ends.length > 1 && !ends[1].isEmpty() ? Math.min(Long.parseLong(ends[1]), length - 1) : length - 1;
        }
        if (from >= length || from > to) {
            headers.put("Content-Range", "bytes */" + length);
            return new WebResourceResponse(mime, null, 416, "Range Not Satisfiable", headers, null);
        }
        InputStream in = c.getAssets().open(path);
        long skipped = 0;
        while (skipped < from) {
            long s = in.skip(from - skipped);
            if (s <= 0) break;
            skipped += s;
        }
        headers.put("Content-Range", "bytes " + from + "-" + to + "/" + length);
        headers.put("Content-Length", String.valueOf(to - from + 1));
        return new WebResourceResponse(mime, null, 206, "Partial Content", headers, new Limited(in, to - from + 1));
    }

    /** The file's size, or -1 when the APK keeps it compressed (only stored files say it cheaply). */
    private static long length(Context c, String path) {
        try (AssetFileDescriptor fd = c.getAssets().openFd(path)) {
            return fd.getLength();
        } catch (IOException e) {
            return -1;
        }
    }

    static String mime(String path) {
        String p = path.toLowerCase(Locale.ROOT);
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    /** At most n bytes of a stream. */
    private static final class Limited extends InputStream {
        private final InputStream in;
        private long left;
        Limited(InputStream in, long n) { this.in = in; this.left = n; }
        @Override public int read() throws IOException {
            if (left <= 0) return -1;
            int b = in.read();
            if (b >= 0) left--;
            return b;
        }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = in.read(b, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }
        @Override public void close() throws IOException { in.close(); }
    }
}
