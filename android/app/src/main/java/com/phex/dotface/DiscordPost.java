package com.phex.dotface;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Quick posts (💬 Discord › Posts): a fixed message, such as an @everyone
 * call to arms, sent to a channel through its webhook. The webhook is made in
 * Discord (channel › Edit channel › Integrations › Webhooks › Copy URL) and
 * pasted in Setup; it posts under the webhook's own name and picture.
 */
final class DiscordPost {
    interface Done { void done(String error); } // "" when posted

    private DiscordPost() { }

    /** A Discord webhook address? */
    static boolean valid(String url) {
        return url != null && url.trim().matches(
                "https://(?:(?:ptb|canary)\\.)?discord(?:app)?\\.com/api/(?:v\\d+/)?webhooks/\\d+/[\\w-]+/?");
    }

    /** Posts text (on a thread of its own); done is called on the main thread. */
    static void send(String webhook, String text, Done done) {
        Handler main = new Handler(Looper.getMainLooper());
        if (!valid(webhook)) { main.post(() -> done.done("Paste the channel's webhook in Discord › Setup first")); return; }
        new Thread(() -> {
            String err;
            HttpURLConnection c = null;
            try {
                // @everyone, @here and role pings ring, as typed (a call to arms should).
                JSONObject body = new JSONObject().put("content", text)
                        .put("allowed_mentions", new JSONObject().put("parse",
                                new JSONArray().put("everyone").put("roles").put("users")));
                c = (HttpURLConnection) new URL(webhook.trim()).openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(10000);
                c.setReadTimeout(10000);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setRequestProperty("User-Agent", "Pointella");
                try (OutputStream out = c.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
                int code = c.getResponseCode();
                if (code / 100 == 2) err = "";
                else if (code == 401 || code == 404) err = "Discord does not know that webhook any more (deleted?)";
                else if (code == 429) err = "Discord says slow down: try again in a moment";
                else err = "Discord answered " + code;
            } catch (Exception e) {
                err = "Not posted: " + e.getMessage();
            } finally {
                if (c != null) c.disconnect();
            }
            String e = err;
            main.post(() -> done.done(e));
        }, "discord-post").start();
    }

    /** "label | text" lines -> [{label, text}] (a line without | is both). */
    static JSONArray parse(String lines) {
        JSONArray a = new JSONArray();
        if (lines == null) return a;
        for (String line : lines.split("\n")) {
            String l = line.trim();
            if (l.isEmpty()) continue;
            int bar = l.indexOf('|');
            String label = bar < 0 ? l : l.substring(0, bar).trim();
            String text = bar < 0 ? l : l.substring(bar + 1).trim();
            if (text.isEmpty()) continue;
            try { a.put(new JSONObject().put("label", label.isEmpty() ? text : label).put("text", text)); }
            catch (org.json.JSONException ignored) { }
        }
        return a;
    }
}
