package com.phex.dotface;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The IG event's sheet script (ig/sheet-script.gs, a Google Apps Script web
 * app): the page's request with the saved key added, sent by POST. Apps
 * Script answers a POST with a redirect to where the answer waits, which
 * has to be fetched with GET (Java would repeat the POST, or not follow a
 * redirect to another host at all). Plain Java (no Android), see IgSheetTest.
 */
final class IgSheet {
    private static final int TIMEOUT_MS = 60_000;

    private IgSheet() { }

    /** The request as sent: the page's JSON with the key put in (the page never sees the key). */
    static String body(String pageJson, String key) throws JSONException {
        return new JSONObject(pageJson == null || pageJson.isEmpty() ? "{}" : pageJson).put("key", key).toString();
    }

    /** Only a deployed Apps Script web app: no other address gets the key. */
    static boolean scriptUrl(String url) {
        return url != null && url.matches("https://script\\.google\\.com/macros/s/[\\w-]+/exec");
    }

    /** Asks the script; the answer's JSON, or {ok: false, error} when it could not be asked. */
    static String ask(String url, String key, String pageJson) {
        try {
            if (!scriptUrl(url)) return fail("Set up the sheet script first (🛠️ at the bottom)");
            if (key == null || key.isEmpty()) return fail("The sheet script's key is not saved");
            HttpURLConnection c = (HttpURLConnection) java.net.URI.create(url).toURL().openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(TIMEOUT_MS);
            c.setReadTimeout(TIMEOUT_MS);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            try (OutputStream out = c.getOutputStream()) { out.write(body(pageJson, key).getBytes(StandardCharsets.UTF_8)); }
            int code = c.getResponseCode();
            String text;
            if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                HttpURLConnection g = (HttpURLConnection) java.net.URI.create(c.getHeaderField("Location")).toURL().openConnection();
                g.setConnectTimeout(TIMEOUT_MS);
                g.setReadTimeout(TIMEOUT_MS);
                code = g.getResponseCode();
                text = read(code < 400 ? g.getInputStream() : g.getErrorStream());
            } else {
                text = read(code < 400 ? c.getInputStream() : c.getErrorStream());
            }
            return answer(code, text);
        } catch (IOException | JSONException e) {
            return fail("The sheet script could not be reached: " + e.getMessage());
        }
    }

    /** The script's answer, or why it is not one (a Google sign-in page means the web app is not open to "Anyone"). */
    static String answer(int code, String text) {
        String t = text == null ? "" : text.trim();
        if (code >= 400) return fail("The sheet script answered " + code);
        try {
            JSONObject o = new JSONObject(t);
            if (!o.has("ok")) return fail("The sheet script answered something odd");
            return o.toString();
        } catch (JSONException e) {
            if (t.startsWith("<")) return fail("Google showed a page instead: deploy the script with access \"Anyone\"");
            return fail("The sheet script answered something odd");
        }
    }

    static String fail(String why) {
        try { return new JSONObject().put("ok", false).put("error", why).toString(); }
        catch (JSONException e) { return "{\"ok\":false}"; }
    }

    private static String read(InputStream in) throws IOException {
        if (in == null) return "";
        try (InputStream i = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = i.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString("UTF-8");
        }
    }
}
