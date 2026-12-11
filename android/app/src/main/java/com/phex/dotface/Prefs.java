package com.phex.dotface;

import android.content.Context;
import android.content.SharedPreferences;

/** The overlay's settings, kept between runs. */
final class Prefs {
    static final int MIN_WIDTH_DP = 90;
    static final int MAX_WIDTH_DP = 420;
    static final float ASPECT = 1.25f; // window height / width: a face is taller than wide

    private final SharedPreferences p;

    Prefs(Context context) {
        p = context.getSharedPreferences("overlay", Context.MODE_PRIVATE);
    }

    /** Darkness of the patch under the face, 0..100 (percent). */
    int darkness() { return p.getInt("darkness", 50); }
    void darkness(int v) { p.edit().putInt("darkness", clamp(v, 0, 100)).apply(); }

    /** Window width in dp. */
    int widthDp() { return p.getInt("width", 170); }
    void widthDp(int v) { p.edit().putInt("width", clamp(v, MIN_WIDTH_DP, MAX_WIDTH_DP)).apply(); }

    /** Number of dots. */
    int dots() { return p.getInt("dots", 20000); }
    void dots(int v) { p.edit().putInt("dots", clamp(v, 2000, 100000)).apply(); }

    /** Listen: the AI voice filter (VoiceSplitter) on. */
    boolean aiVoice() { return p.getBoolean("aiVoice", true); }
    void aiVoice(boolean on) { p.edit().putBoolean("aiVoice", on).apply(); }

    /** Tools: games picked or restarted, latest first (at most 8). */
    java.util.List<String> recentGames() {
        String s = p.getString("recentGames", "");
        java.util.List<String> out = new java.util.ArrayList<>();
        for (String g : s.split(",")) if (!g.isEmpty()) out.add(g);
        return out;
    }
    void usedGame(String pkg) {
        java.util.List<String> list = recentGames();
        list.remove(pkg);
        list.add(0, pkg);
        while (list.size() > 8) list.remove(list.size() - 1);
        p.edit().putString("recentGames", String.join(",", list)).apply();
    }
    /** The last game Tools worked on, or null. */
    String lastGame() {
        java.util.List<String> list = recentGames();
        return list.isEmpty() ? null : list.get(0);
    }

    /** Settings › Update started an install: start the floater again once it is done. */
    boolean restartAfterUpdate() { return p.getBoolean("restartAfterUpdate", false); }
    void restartAfterUpdate(boolean on) { p.edit().putBoolean("restartAfterUpdate", on).commit(); }

    /** Tools: the Google account picked last ("" = none). */
    String lastAccount() { return p.getString("lastAccount", ""); }
    void lastAccount(String email) { p.edit().putString("lastAccount", email).apply(); }

    /** Tools: the Play Games account screen that opened last time ("" = not found yet). */
    String accountScreen() { return p.getString("accountScreen", ""); }
    void accountScreen(String component) { p.edit().putString("accountScreen", component).apply(); }

    /** Discord: the channel webhook quick posts go to ("" = not set up). */
    String discordWebhook() { return p.getString("discordWebhook", ""); }
    void discordWebhook(String url) { p.edit().putString("discordWebhook", url.trim()).apply(); }

    /** Discord: quick posts, one per line as "label | text" (Phex: an @everyone call to arms). */
    static final String DISCORD_POSTS = "📣 Call to arms | @everyone call to arms! Get in voice 🎮\n"
            + "⏳ 5 min | On in 5 min\n"
            + "🛑 Done | Done for today, gg all";
    String discordPosts() { return p.getString("discordPosts", DISCORD_POSTS); }
    void discordPosts(String lines) { p.edit().putString("discordPosts", lines).apply(); }

    /** Discord: quick replies to a message, one per line. */
    static final String DISCORD_REPLIES = "👍\nomw\n1 min\nin game, later\ngg";
    String discordReplies() { return p.getString("discordReplies", DISCORD_REPLIES); }
    void discordReplies(String lines) { p.edit().putString("discordReplies", lines).apply(); }

    // Game mode (overlay.html): a game's own Discord webhook and posts ("" = the main ones above),
    // and its "Say in game" texts.
    private static String k(String key, String game) { return key + "." + game; }
    /** Game mode › account recipes (GameTools.runRecipe): JSON array per game, "" = none. */
    String recipes(String game) { return p.getString(k("recipes", game), ""); }
    void recipes(String game, String json) { p.edit().putString(k("recipes", game), json).apply(); }
    /** The recipe (its id) or "" that a game was switched to last, and its Google account then. */
    String activeRecipe(String game) { return p.getString(k("activeRecipe", game), ""); }
    void activeRecipe(String game, String id) { p.edit().putString(k("activeRecipe", game), id).apply(); }
    String activeGoogle(String game) { return p.getString(k("activeGoogle", game), ""); }
    void activeGoogle(String game, String email) { p.edit().putString(k("activeGoogle", game), email).apply(); }
    String gameWebhook(String game) { return p.getString(k("discordWebhook", game), ""); }
    void gameWebhook(String game, String url) { p.edit().putString(k("discordWebhook", game), url.trim()).apply(); }
    String gamePosts(String game) { return p.getString(k("discordPosts", game), ""); }
    void gamePosts(String game, String lines) { p.edit().putString(k("discordPosts", game), lines).apply(); }
    /** The webhook and posts a game uses: its own if set, else the main ones. */
    String webhookFor(String game) {
        String own = game == null || game.isEmpty() ? "" : gameWebhook(game);
        return own.isEmpty() ? discordWebhook() : own;
    }
    String postsFor(String game) {
        String own = game == null || game.isEmpty() ? "" : gamePosts(game);
        return own.trim().isEmpty() ? discordPosts() : own;
    }
    /** Say in game: texts pasted into the game's chat, one per line. */
    static final String GAME_TEXTS = "gg\nwait for me\nneed help\ngo go go\nbrb";
    String gameTexts(String game) { return p.getString(k("gameTexts", game), GAME_TEXTS); }
    void gameTexts(String game, String lines) { p.edit().putString(k("gameTexts", game), lines).apply(); }
    /** Say in game: press Enter after the text (sends it in most chats). */
    /** Game mode › Say › Taps (ChatTeach): JSON {"before": [[x, y]...], "after": [[x, y]]}, "" = none. */
    String chatTaps(String game) { return p.getString(k("chatTaps", game), ""); }
    void chatTaps(String game, String json) { p.edit().putString(k("chatTaps", game), json).apply(); }
    boolean gameEnter(String game) { return p.getBoolean(k("gameEnter", game), true); }
    void gameEnter(String game, boolean on) { p.edit().putBoolean(k("gameEnter", game), on).apply(); }

    /** Discord: messages peek on the face as they come. */
    boolean discordPeek() { return p.getBoolean("discordPeek", true); }
    void discordPeek(boolean on) { p.edit().putBoolean("discordPeek", on).apply(); }

    /** Window position in pixels; -1 = not placed yet. */
    int x() { return p.getInt("x", -1); }
    int y() { return p.getInt("y", -1); }
    void place(int x, int y) { p.edit().putInt("x", x).putInt("y", y).apply(); }

    /** The teach pill's place (TeachPill): its middle as shares of the screen; -1 = not moved yet. */
    float pillX() { return p.getFloat("pillX", -1f); }
    float pillY() { return p.getFloat("pillY", -1f); }
    void pill(float x, float y) { p.edit().putFloat("pillX", x).putFloat("pillY", y).apply(); }

    /** Game mode's fixed place (pixels; -1 = none yet): where it was last put down in game mode. */
    int gameX() { return p.getInt("gameX", -1); }
    int gameY() { return p.getInt("gameY", -1); }
    void gamePlace(int x, int y) { p.edit().putInt("gameX", x).putInt("gameY", y).apply(); }

    /**
     * The menu's feature sets (main ring groups) that can be switched off in
     * Setup: key (as overlay.html's main ring knows it) and name.
     */
    static final String[][] FEATURES = {
        { "you", "You (your face, camera)" }, { "moods", "Mood" }, { "action", "Action (sing, mic, listen, sleep, wander)" },
        { "look", "Look (colours, darkness)" }, { "games", "Games" }, { "singer", "Singer" }, { "music", "Music" },
        { "switcher", "Game switcher (Play Games accounts, needs Shizuku)" },
        { "discord", "Discord (voice buttons, messages, quick posts)" },
    };

    /** Is that feature set in the menu? All are, until switched off. */
    boolean feature(String key) { return !p.getBoolean("off." + key, false); }
    void feature(String key, boolean on) { p.edit().putBoolean("off." + key, !on).apply(); }

    /** The switched-off feature sets, comma separated ("" = none). */
    String featuresOff() {
        StringBuilder b = new StringBuilder();
        for (String[] f : FEATURES) if (!feature(f[0])) b.append(b.length() > 0 ? "," : "").append(f[0]);
        return b.toString();
    }

    /** The page address inside the app, with the settings in it. */
    String url() {
        return "https://appassets.androidplatform.net/assets/web/overlay.html"
                + "?surface=" + (darkness() / 100f)
                + "&dots=" + dots()
                + (featuresOff().isEmpty() ? "" : "&off=" + featuresOff());
    }

    // ---------- IG event (IgEventActivity, IgRun) ----------

    /** The sheet script's web app address ("" = not set up). */
    String igUrl() { return p.getString("igUrl", ""); }
    void igUrl(String url) { p.edit().putString("igUrl", url == null ? "" : url).apply(); }
    /** The sheet script's key: stays in the app, the page only learns whether there is one. */
    String igKey() { return p.getString("igKey", ""); }
    void igKey(String key) { p.edit().putString("igKey", key == null ? "" : key).apply(); }
    /** The last IG job's result (JSON, "" = none): the page reads it when it shows again. */
    String igLast() { return p.getString("igLast", ""); }
    void igLast(String json) { p.edit().putString("igLast", json == null ? "" : json).commit(); }

    static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }
}
