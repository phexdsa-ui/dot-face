package com.phex.dotface;

/**
 * The shell command for Game mode › Say (run through Shizuku by GameTools.say):
 * the taps that open the chat box (ChatTeach), the text, then the steps
 * after it (taps, the Enter key) or just the Enter key. Plain Java, so a JVM unit test covers it (ChatSayTest).
 */
final class ChatSay {
    private ChatSay() { }

    /** Can `input text` type it (printable ASCII)? Else it is pasted. */
    static boolean plain(String text) { return text.matches("[\\x20-\\x7E]+"); }

    /**
     * before/after: taps as {x, y} in screen pixels (may be empty). Without a
     * Send tap, enter adds the Enter key. Text that is not plain is pasted
     * (KEYCODE_PASTE: the caller puts it on the clipboard first).
     */
    static String command(String text, int[][] before, int[][] after, boolean enter) {
        StringBuilder b = new StringBuilder();
        for (int[] p : before) b.append("input tap ").append(p[0]).append(' ').append(p[1]).append(" && sleep 0.6 && ");
        b.append(plain(text) ? "input text " + quote(text.replace("%", "\\%").replace(" ", "%s")) : "input keyevent 279");
        if (after.length > 0) {
            // A step after the typing: a tap, or the Enter key (ENTER: the
            // keyboard's OK / Done). Games like Infinite Galaxy type into their
            // own bar with OK over the keyboard; Send only shows once it closed.
            boolean first = true;
            for (int[] p : after) {
                b.append(first ? " && sleep 0.25 && " : " && sleep 0.6 && ");
                if (isEnter(p)) b.append(KEY_ENTER);
                else b.append("input tap ").append(p[0]).append(' ').append(p[1]);
                first = false;
            }
        } else if (enter) {
            b.append(" && sleep 0.15 && input keyevent 66");
        }
        return b.toString();
    }

    /** The keyboard's OK / Done / Enter. */
    static final String KEY_ENTER = "input keyevent 66";

    /** A step that is the Enter key, not a tap (kept as "enter" in chatTaps). */
    static final int[] ENTER = { -1 };

    static boolean isEnter(int[] p) { return p.length == 1 && p[0] == -1; }

    /** Say › Taps › ✏️: a word typed while teaching, so the game's bar shows OK. */
    static final String SAMPLE = "hi";

    /** Say › Taps: the shell command that passes a noted tap on to the game (ChatTeach). */
    static String passCommand(float x, float y) {
        return "input tap " + Math.max(0, Math.round(x)) + " " + Math.max(0, Math.round(y));
    }

    static String quote(String s) { return "'" + s.replace("'", "'\\''") + "'"; }
}
