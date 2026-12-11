package com.phex.dotface;

import android.content.ContentUris;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * The app's own web files (copied into the APK's assets/web at build time),
 * served at https://appassets.androidplatform.net/assets/web/..., with the
 * types that modules and WebAssembly need, and with byte ranges, so a song's
 * position bar can jump around in a bundled song.
 *
 * Two more ways out for the music library (src/audio/library.js):
 *   /net/?u=<address>     a song or a catalog's answer from the web, read by
 *                         the app, so the page can read its bytes whatever
 *                         the site allows browsers (only the catalog sites
 *                         in NET_HOSTS)
 *   /phone/audio/<id>     a song on the phone, by its MediaStore id (needs
 *                         the music permission SingActivity asks for)
 */
final class WebAssets {
    static final String HOST = "appassets.androidplatform.net";
    static final String ROOT = "https://" + HOST + "/assets/web/";

    /** The sites /net/ may read: the music catalogs and where their songs are kept. */
    static final List<String> NET_HOSTS = Arrays.asList(
            "openverse.org", "jamendo.com", "ccmixter.org", "archive.org",
            "wikimedia.org", "freesound.org", "wikipedia.org");

    private WebAssets() { }

    /**
     * Keeps the app's WebViews on the app's own pages: a link to anywhere
     * else (a song's page, a licence, from the Library or the speech bubble)
     * opens in the phone's browser instead of replacing the page, which
     * left the app with no way back. For shouldOverrideUrlLoading.
     */
    static boolean openOutside(Context c, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (HOST.equals(url.getHost())) return false;
        String scheme = url.getScheme();
        if (!"http".equals(scheme) && !"https".equals(scheme)) return true; // nothing else is followed
        try {
            c.startActivity(new Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            Toasts.show(c, "No browser to open " + url.getHost());
        }
        return true;
    }

    /** A link a page hands over itself (the IG event's sheet, a setup doc): only https, in the browser. */
    static void openOutside(Context c, String address) {
        Uri url = address == null ? null : Uri.parse(address);
        if (url == null || !"https".equals(url.getScheme()) || HOST.equals(url.getHost())) return;
        try {
            c.startActivity(new Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            Toasts.show(c, "No browser to open " + url.getHost());
        }
    }

    /** The answer for a request to the app's files, or null to let the WebView fetch it from the web. */
    static WebResourceResponse respond(Context c, WebResourceRequest request) {
        Uri url = request.getUrl();
        String path = url.getPath();
        if (!HOST.equals(url.getHost()) || path == null) return null;
        if (path.equals("/net/") || path.equals("/net")) return net(url.getQueryParameter("u"), request);
        if (path.startsWith("/phone/audio/")) return phoneSong(c, path.substring("/phone/audio/".length()), request);
        if (!path.startsWith("/assets/")) return null;
        path = path.substring("/assets/".length());
        Map<String, String> headers = new HashMap<>();
        headers.put("Accept-Ranges", "bytes");
        headers.put("Cache-Control", "no-cache");
        String mime = mime(path);
        String range = rangeOf(request);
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
        return slice(c.getAssets().open(path), mime, headers, range, length);
    }

    /** The asked byte range of a stream of the given length. */
    private static WebResourceResponse slice(InputStream in, String mime, Map<String, String> headers,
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
            in.close();
            headers.put("Content-Range", "bytes */" + length);
            return new WebResourceResponse(mime, null, 416, "Range Not Satisfiable", headers, null);
        }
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

    private static String rangeOf(WebResourceRequest request) {
        String range = request.getRequestHeaders().get("Range");
        return range != null ? range : request.getRequestHeaders().get("range");
    }

    static boolean netAllowed(String address) {
        if (address == null) return false;
        Uri u = Uri.parse(address);
        String host = u.getHost();
        if (host == null || !("https".equals(u.getScheme()) || "http".equals(u.getScheme()))) return false;
        host = host.toLowerCase(Locale.ROOT);
        for (String h : NET_HOSTS) if (host.equals(h) || host.endsWith("." + h)) return true;
        return false;
    }

    /** A web address read by the app, with the byte range the page asked for. */
    private static WebResourceResponse net(String address, WebResourceRequest request) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        if (!netAllowed(address)) {
            return new WebResourceResponse("text/plain", null, 403, "Not a music catalog", headers, null);
        }
        try {
            HttpURLConnection con = open(address, rangeOf(request), 0);
            int code = con.getResponseCode();
            String type = con.getContentType();
            String mime = type == null ? "application/octet-stream" : type.split(";")[0].trim();
            String charset = type != null && type.contains("charset=") ? type.substring(type.indexOf("charset=") + 8).trim() : null;
            for (String h : new String[] { "Content-Length", "Content-Range", "Accept-Ranges" }) {
                String v = con.getHeaderField(h);
                if (v != null) headers.put(h, v);
            }
            InputStream in = code >= 400 ? con.getErrorStream() : con.getInputStream();
            String reason = con.getResponseMessage();
            return new WebResourceResponse(mime, charset, code, reason == null || reason.isEmpty() ? "OK" : reason, headers, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", null, 502, "Not reached", headers, null);
        }
    }

    /** Follows redirects (also http to https, which Java does not), but only to allowed sites. */
    private static HttpURLConnection open(String address, String range, int hops) throws IOException {
        if (hops > 5 || !netAllowed(address)) throw new IOException("redirected away");
        HttpURLConnection con = (HttpURLConnection) new URL(address).openConnection();
        con.setInstanceFollowRedirects(false);
        con.setConnectTimeout(15000);
        con.setReadTimeout(30000);
        con.setRequestProperty("User-Agent", "Pointella/1 (Android)");
        if (range != null) con.setRequestProperty("Range", range);
        int code = con.getResponseCode();
        String next = con.getHeaderField("Location");
        if (code >= 300 && code < 400 && next != null) {
            next = new URL(new URL(address), next).toString();
            con.disconnect();
            return open(next, range, hops + 1);
        }
        return con;
    }

    /** A song on the phone, by its MediaStore id, with byte ranges. */
    private static WebResourceResponse phoneSong(Context c, String id, WebResourceRequest request) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Accept-Ranges", "bytes");
        try {
            Uri song = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, Long.parseLong(id));
            String mime = c.getContentResolver().getType(song);
            if (mime == null) mime = "audio/mpeg";
            long length = -1;
            try (AssetFileDescriptor fd = c.getContentResolver().openAssetFileDescriptor(song, "r")) {
                if (fd != null) length = fd.getLength();
            }
            InputStream in = c.getContentResolver().openInputStream(song);
            if (in == null) throw new IOException("no song");
            String range = rangeOf(request);
            if (range != null && range.startsWith("bytes=") && length >= 0) return slice(in, mime, headers, range, length);
            if (length >= 0) headers.put("Content-Length", String.valueOf(length));
            return new WebResourceResponse(mime, null, 200, "OK", headers, in);
        } catch (IOException | NumberFormatException | SecurityException e) {
            return new WebResourceResponse("text/plain", null, 404, "Not found", headers, null);
        }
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
        if (p.endsWith(".ttf")) return "font/ttf";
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
