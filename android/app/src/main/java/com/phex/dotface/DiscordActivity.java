package com.phex.dotface;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/**
 * 💬 Discord › Setup: notification access (for messages and voice buttons),
 * the channel webhook and the quick posts and replies. Saved as typed.
 */
public class DiscordActivity extends Activity {
    /** Game mode: set up this game (package) instead: Say in game, its own webhook and posts. */
    static final String EXTRA_GAME = "game";
    static final String EXTRA_LABEL = "label";

    private Prefs prefs;
    private TextView access;
    private Button accessButton;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = new Prefs(this);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(24), dp(32), dp(24), dp(32));

        String game = getIntent().getStringExtra(EXTRA_GAME);
        String label = getIntent().getStringExtra(EXTRA_LABEL);
        boolean forGame = game != null && !game.isEmpty();
        if (forGame) {
            // Game mode: this game's own things first.
            col.addView(text("🎯 " + (label == null || label.isEmpty() ? game : label), 26));
            col.addView(pad(text("Game mode: what the menu offers for this game. Discord access is further down.", 15), 8, 12));
            col.addView(pad(text("Say in game", 18), 12, 4));
            col.addView(text("One per line. Tap the game's chat box first, then pick one in ⌨️ Say: Pointella pastes "
                    + "it in (needs Shizuku, like the Switcher).", 13));
            EditText says = field(prefs.gameTexts(game), "", true);
            says.addTextChangedListener(saver(v -> prefs.gameTexts(game, v)));
            col.addView(says);
            android.widget.Switch enter = new android.widget.Switch(this);
            enter.setText("Press Enter after it (sends it in most chats)");
            enter.setTextColor(Color.rgb(205, 221, 238));
            enter.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            enter.setPadding(0, dp(10), 0, dp(10));
            enter.setChecked(prefs.gameEnter(game));
            enter.setOnCheckedChangeListener((b, on) -> prefs.gameEnter(game, on));
            col.addView(enter);
            col.addView(pad(text("This game's Discord channel", 18), 20, 4));
            col.addView(text("Its own webhook and posts. Left empty, the main ones below are used.", 13));
            EditText gh = field(prefs.discordWebhook(game), "https://discord.com/api/webhooks/… (empty = main)", false);
            gh.addTextChangedListener(saver(v -> prefs.discordWebhook(game, v)));
            col.addView(gh);
            EditText gp = field(prefs.discordPosts(game), "📣 Raid | @everyone raid now! (empty = main)", true);
            gp.addTextChangedListener(saver(v -> prefs.discordPosts(game, v)));
            col.addView(gp);
            col.addView(pad(text("Discord", 26), 28, 0));
        } else {
            col.addView(text("Discord", 26));
        }
        col.addView(pad(text("Discord has no remote control for its app, so Pointella uses Discord's own "
                + "notifications: new messages peek on the face and you can answer them, and the buttons of "
                + "Discord's voice notification (mute, leave, ...) are in the menu. Quick posts go to one "
                + "channel through its webhook.", 15), 8, 20));

        col.addView(text("1. Notification access", 18));
        access = pad(text("", 15), 4, 4);
        col.addView(access);
        accessButton = new Button(this);
        accessButton.setOnClickListener(v -> {
            try { startActivity(DiscordListener.accessScreen(this)); }
            catch (RuntimeException e) { startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); }
        });
        col.addView(accessButton);
        col.addView(pad(text("Greyed out, or \"Restricted setting\"? Android guards it for apps not from the "
                + "Play Store. Tap below, then ⋮ (top right) › Allow restricted settings, and try again.", 13), 4, 0));
        Button info = new Button(this);
        info.setText("App info (for Allow restricted settings)");
        info.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getPackageName()))));
        col.addView(info);
        android.widget.Switch peek = new android.widget.Switch(this);
        peek.setText("Show new messages on the face");
        peek.setTextColor(Color.rgb(205, 221, 238));
        peek.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        peek.setPadding(0, dp(10), 0, dp(10));
        peek.setChecked(prefs.discordPeek());
        peek.setOnCheckedChangeListener((b, on) -> prefs.discordPeek(on));
        col.addView(peek);

        col.addView(pad(text("2. Channel webhook (quick posts)", 18), 24, 4));
        col.addView(text("In Discord: the channel › Edit channel › Integrations › Webhooks › New webhook › "
                + "Copy webhook URL. Paste it here. Posts show with the webhook's name and picture.", 13));
        EditText hook = field(prefs.discordWebhook(), "https://discord.com/api/webhooks/…", false);
        hook.addTextChangedListener(saver(s -> prefs.discordWebhook(s)));
        col.addView(hook);
        Button test = new Button(this);
        test.setText("Send a test post");
        test.setOnClickListener(v -> DiscordPost.send(prefs.webhookFor(game), "Pointella is set up 👋",
                err -> toast(err.isEmpty() ? "Posted: look in the channel" : err)));
        col.addView(test);

        col.addView(pad(text("3. Quick posts", 18), 24, 4));
        col.addView(text("One per line: button name | message. @everyone and @here ping.", 13));
        EditText posts = field(prefs.discordPosts(), "", true);
        posts.addTextChangedListener(saver(s -> prefs.discordPosts(s)));
        col.addView(posts);

        col.addView(pad(text("4. Quick replies", 18), 24, 4));
        col.addView(text("One per line. They answer a message from the menu without typing.", 13));
        EditText replies = field(prefs.discordReplies(), "", true);
        replies.addTextChangedListener(saver(s -> prefs.discordReplies(s)));
        col.addView(replies);

        col.addView(pad(text("Something not working?", 18), 24, 4));
        Button dump = new Button(this);
        dump.setText("Save what Discord shows now (Download/pointella-discord.txt)");
        dump.setOnClickListener(v -> {
            try { toast("Saved: " + OverlayService.saveTextFile(this, "pointella-discord.txt", DiscordListener.dump(this))); }
            catch (Exception e) { toast("Not saved: " + e.getMessage()); }
        });
        col.addView(dump);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.rgb(8, 12, 22));
        scroll.addView(col);
        setContentView(scroll);
    }

    @Override
    protected void onResume() {
        super.onResume();
        boolean on = DiscordListener.allowed(this);
        access.setText(on ? "✓ Allowed. Messages and voice buttons work." : "Off: Pointella can't see Discord yet.");
        accessButton.setText(on ? "Notification access settings" : "Allow notification access");
    }

    interface Save { void save(String s); }

    private android.text.TextWatcher saver(Save s) {
        return new android.text.TextWatcher() {
            @Override public void beforeTextChanged(CharSequence c, int a, int b, int d) { }
            @Override public void onTextChanged(CharSequence c, int a, int b, int d) { }
            @Override public void afterTextChanged(android.text.Editable e) { s.save(e.toString()); }
        };
    }

    private EditText field(String value, String hint, boolean lines) {
        EditText e = new EditText(this);
        e.setText(value);
        e.setHint(hint);
        e.setTextColor(Color.WHITE);
        e.setHintTextColor(Color.rgb(110, 125, 145));
        e.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        e.setInputType(lines ? InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE
                : InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        if (lines) e.setMinLines(3);
        return e;
    }

    private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }

    private <T extends TextView> T pad(T v, int top, int bottom) {
        v.setPadding(0, dp(top), 0, dp(bottom));
        return v;
    }

    private TextView text(String s, int sp) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(Color.rgb(205, 221, 238));
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setGravity(Gravity.START);
        return t;
    }

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    /**
     * A small box to type in, over the game: an answer to a Discord message
     * (EXTRA_KEY = the notification) or a post through the webhook (no key).
     * The floater can't type (its window never takes the keyboard).
     */
    public static class Type extends Activity {
        static final String EXTRA_KEY = "key";
        static final String EXTRA_TITLE = "title";
        static final String EXTRA_GAME = "game"; // a post: that game's webhook (game mode)

        @Override
        protected void onCreate(Bundle saved) {
            super.onCreate(saved);
            String key = getIntent().getStringExtra(EXTRA_KEY);
            String title = getIntent().getStringExtra(EXTRA_TITLE);
            setTitle(title != null ? title : key != null ? "Answer" : "Post to the channel");
            LinearLayout col = new LinearLayout(this);
            col.setOrientation(LinearLayout.VERTICAL);
            int p = Math.round(16 * getResources().getDisplayMetrics().density);
            col.setPadding(p, p / 2, p, p / 2);
            EditText box = new EditText(this);
            box.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
                    | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
            box.setImeOptions(EditorInfo.IME_ACTION_SEND);
            box.setMinWidth(Math.round(280 * getResources().getDisplayMetrics().density));
            col.addView(box);
            Button send = new Button(this);
            send.setText("Send");
            send.setOnClickListener(v -> send(key, box.getText().toString().trim()));
            col.addView(send);
            setContentView(col);
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
            box.requestFocus();
        }

        private void send(String key, String text) {
            if (text.isEmpty()) { finish(); return; }
            if (key != null) {
                String err = DiscordListener.reply(this, key, text);
                Toast.makeText(this, err.isEmpty() ? "Sent" : err, Toast.LENGTH_SHORT).show();
                finish();
            } else {
                DiscordPost.send(new Prefs(this).webhookFor(getIntent().getStringExtra(EXTRA_GAME)), text, err ->
                        Toast.makeText(getApplicationContext(), err.isEmpty() ? "Posted" : err, Toast.LENGTH_LONG).show());
                finish();
            }
        }
    }
}
