package com.phex.dotface;

import android.app.ActivityOptions;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.text.TextUtils;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Discord in the floater (💬 Discord in the menu), without leaving the game.
 *
 * Discord has no way for another app to control its Android app, so this
 * reads Discord's own notifications (Android's "notification access", asked
 * once in Setup):
 *   messages   the newest ones peek on the face; a reply goes through the
 *              notification's own Reply box (RemoteInput), like a watch does.
 *   voice      Discord's ongoing "connected to voice" notification: its own
 *              buttons (Mute, Deafen, Disconnect, whatever it shows) become
 *              ring buttons. An incoming call's Accept / Decline the same.
 *
 * The floater (OverlayService) listens through {@link #watch}; the page gets
 * {@link #state} as JSON (src/app/discord.js).
 */
public class DiscordListener extends NotificationListenerService {
    static final String DISCORD = "com.discord";
    private static final int KEEP = 8; // messages kept for the Messages ring

    /** Something changed: a new message (peek = it, else null) or the voice buttons. */
    interface Watcher { void changed(JSONObject peek); }

    private static DiscordListener live;
    private static Watcher watcher;

    static void watch(Watcher w) { watcher = w; }

    /** Has Android given this app notification access? */
    static boolean allowed(Context c) {
        String on = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        if (on == null) return false;
        ComponentName me = new ComponentName(c, DiscordListener.class);
        for (String s : on.split(":")) {
            ComponentName cn = ComponentName.unflattenFromString(s);
            if (me.equals(cn)) return true;
        }
        return false;
    }

    /** Android's switch for this app's notification access (its own page on Android 11+). */
    static Intent accessScreen(Context c) {
        if (Build.VERSION.SDK_INT >= 30) {
            return new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                            new ComponentName(c, DiscordListener.class).flattenToString());
        }
        return new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
    }

    @Override public void onListenerConnected() { live = this; tell(null); }
    @Override public void onListenerDisconnected() { if (live == this) live = null; tell(null); }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (!DISCORD.equals(sbn.getPackageName())) return;
        JSONObject peek = null;
        if (kind(sbn).equals("message")) {
            // Only a new or updated message peeks (silent updates: Discord edits the group).
            Notification n = sbn.getNotification();
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) == 0) {
                try { peek = message(sbn); } catch (JSONException ignored) { }
            }
        }
        tell(peek);
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        if (DISCORD.equals(sbn.getPackageName())) tell(null);
    }

    private static void tell(JSONObject peek) {
        Watcher w = watcher;
        if (w != null) w.changed(peek);
    }

    private static StatusBarNotification[] discord() {
        DiscordListener l = live;
        if (l == null) return new StatusBarNotification[0];
        List<StatusBarNotification> out = new ArrayList<>();
        try {
            for (StatusBarNotification s : l.getActiveNotifications()) {
                if (DISCORD.equals(s.getPackageName())) out.add(s);
            }
        } catch (RuntimeException ignored) { /* not bound yet */ }
        return out.toArray(new StatusBarNotification[0]);
    }

    /** message (a chat), call (ringing), voice (connected, ongoing), other. */
    private static String kind(StatusBarNotification s) {
        Notification n = s.getNotification();
        if (Notification.CATEGORY_CALL.equals(n.category)) return "call";
        if ((n.flags & Notification.FLAG_ONGOING_EVENT) != 0 || s.isOngoing()) return "voice";
        if (Notification.CATEGORY_MESSAGE.equals(n.category) || reply(n) != null
                || n.extras.containsKey(Notification.EXTRA_MESSAGES)) return "message";
        return "other";
    }

    private static Notification.Action reply(Notification n) {
        if (n.actions == null) return null;
        for (Notification.Action a : n.actions) {
            if (a.getRemoteInputs() != null && a.getRemoteInputs().length > 0) return a;
        }
        return null;
    }

    private static String str(CharSequence c) { return c == null ? "" : c.toString(); }

    /** A chat notification: who, where, the newest line. */
    private static JSONObject message(StatusBarNotification s) throws JSONException {
        Notification n = s.getNotification();
        Bundle x = n.extras;
        String from = str(x.getCharSequence(Notification.EXTRA_TITLE));
        String text = str(x.getCharSequence(Notification.EXTRA_TEXT));
        String where = str(x.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE));
        if (where.isEmpty()) where = str(x.getCharSequence(Notification.EXTRA_SUB_TEXT));
        // MessagingStyle: the last message and its sender are the freshest.
        Parcelable[] msgs = x.getParcelableArray(Notification.EXTRA_MESSAGES);
        if (msgs != null && msgs.length > 0 && msgs[msgs.length - 1] instanceof Bundle) {
            Bundle last = (Bundle) msgs[msgs.length - 1];
            CharSequence t = last.getCharSequence("text");
            if (t != null) text = t.toString();
            CharSequence who = last.getCharSequence("sender");
            if (who == null && Build.VERSION.SDK_INT >= 28) {
                Object p = last.get("sender_person");
                if (p instanceof android.app.Person) who = ((android.app.Person) p).getName();
            }
            if (who != null) from = who.toString();
        }
        return new JSONObject().put("key", s.getKey()).put("from", from).put("text", text)
                .put("where", where).put("time", s.getPostTime()).put("reply", reply(n) != null);
    }

    private static JSONArray actions(Notification n) throws JSONException {
        JSONArray a = new JSONArray();
        if (n.actions == null) return a;
        for (int i = 0; i < n.actions.length; i++) {
            Notification.Action act = n.actions[i];
            if (act.getRemoteInputs() != null && act.getRemoteInputs().length > 0) continue; // typing, not a button
            a.put(new JSONObject().put("i", i).put("title", str(act.title)));
        }
        return a;
    }

    /**
     * Everything the ring shows, as JSON: {access, connected, voice: {key,
     * title, text, actions: [{i, title}]} or null, call: same or null,
     * messages: [{key, from, text, where, time, reply}] newest first}.
     */
    static String state(Context c) {
        try {
            JSONObject o = new JSONObject().put("access", allowed(c)).put("connected", live != null);
            JSONArray msgs = new JSONArray();
            List<JSONObject> all = new ArrayList<>();
            for (StatusBarNotification s : discord()) {
                Notification n = s.getNotification();
                String k = kind(s);
                if (k.equals("voice") || k.equals("call")) {
                    o.put(k, new JSONObject().put("key", s.getKey())
                            .put("title", str(n.extras.getCharSequence(Notification.EXTRA_TITLE)))
                            .put("text", str(n.extras.getCharSequence(Notification.EXTRA_TEXT)))
                            .put("actions", actions(n)));
                } else if (k.equals("message") && (n.flags & Notification.FLAG_GROUP_SUMMARY) == 0) {
                    all.add(message(s));
                }
            }
            all.sort((a, b) -> Long.compare(b.optLong("time"), a.optLong("time")));
            for (int i = 0; i < Math.min(KEEP, all.size()); i++) msgs.put(all.get(i));
            return o.put("messages", msgs).toString();
        } catch (JSONException e) {
            return "{\"access\":false,\"error\":" + JSONObject.quote(e.getMessage()) + "}";
        }
    }

    private static StatusBarNotification find(String key) {
        for (StatusBarNotification s : discord()) if (s.getKey().equals(key)) return s;
        return null;
    }

    /** Opening Discord from the background: allowed for us (we draw over apps), Android 14 wants it said. */
    private static Bundle startOptions() {
        if (Build.VERSION.SDK_INT < 34) return null;
        return ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(
                ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle();
    }

    private static void fire(Context c, PendingIntent pi, Intent fill) throws PendingIntent.CanceledException {
        pi.send(c, 0, fill, null, null, null, startOptions());
    }

    /** Presses one of the notification's buttons (index as {@link #state} gave it). "" or what went wrong. */
    static String press(Context c, String key, int index) {
        StatusBarNotification s = find(key);
        if (s == null) return "That Discord notification is gone";
        Notification.Action[] acts = s.getNotification().actions;
        if (acts == null || index < 0 || index >= acts.length) return "That button is gone";
        try { fire(c, acts[index].actionIntent, null); return ""; }
        catch (PendingIntent.CanceledException e) { return "Discord did not take it"; }
    }

    /** Answers a message through its Reply box. "" or what went wrong. */
    static String reply(Context c, String key, String text) {
        StatusBarNotification s = find(key);
        if (s == null) return "That message is gone from the notifications";
        Notification.Action a = reply(s.getNotification());
        if (a == null) return "Discord gives no reply box for that one";
        Intent fill = new Intent();
        Bundle results = new Bundle();
        for (RemoteInput ri : a.getRemoteInputs()) results.putCharSequence(ri.getResultKey(), text);
        RemoteInput.addResultsToIntent(a.getRemoteInputs(), fill, results);
        try { fire(c, a.actionIntent, fill); return ""; }
        catch (PendingIntent.CanceledException e) { return "Discord did not take the reply"; }
    }

    /** Opens what the notification points at in Discord (or Discord itself). */
    static String open(Context c, String key) {
        StatusBarNotification s = TextUtils.isEmpty(key) ? null : find(key);
        try {
            if (s != null && s.getNotification().contentIntent != null) {
                fire(c, s.getNotification().contentIntent, null);
                return "";
            }
        } catch (PendingIntent.CanceledException ignored) { /* fall back to the app */ }
        Intent i = c.getPackageManager().getLaunchIntentForPackage(DISCORD);
        if (i == null) return "Discord is not installed";
        c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        return "";
    }

    /** Clears a message from the notifications. */
    static void dismiss(String key) {
        DiscordListener l = live;
        if (l != null) try { l.cancelNotification(key); } catch (RuntimeException ignored) { }
    }

    /** Everything Discord shows now, for a text file (to see what its notifications offer). */
    static String dump(Context c) {
        StringBuilder b = new StringBuilder("Pointella: Discord's notifications\naccess=" + allowed(c)
                + " connected=" + (live != null) + "\n");
        for (StatusBarNotification s : discord()) {
            Notification n = s.getNotification();
            b.append("\n--- ").append(s.getKey()).append("\nkind=").append(kind(s))
                    .append(" category=").append(n.category).append(" channel=")
                    .append(Build.VERSION.SDK_INT >= 26 ? n.getChannelId() : "").append(" flags=")
                    .append(Integer.toHexString(n.flags)).append(" ongoing=").append(s.isOngoing()).append('\n');
            for (String k : n.extras.keySet()) {
                Object v = n.extras.get(k);
                if (v instanceof CharSequence || v instanceof Number || v instanceof Boolean) {
                    b.append("  ").append(k).append(" = ").append(v).append('\n');
                }
            }
            if (n.actions != null) {
                for (int i = 0; i < n.actions.length; i++) {
                    Notification.Action a = n.actions[i];
                    b.append("  action ").append(i).append(": ").append(a.title)
                            .append(a.getRemoteInputs() != null ? " (reply box)" : "").append('\n');
                }
            }
        }
        return b.toString();
    }
}
