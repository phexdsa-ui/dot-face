package com.phex.dotface;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * One read of the screen (a uiautomator dump), as GameTools' account pick
 * needs it: where the wanted account is, how many e-mails show, the list that
 * scrolls, and Play Games' Continue button. Plain Java, so a JVM test can
 * feed it saved screens (UiScreenTest).
 */
final class UiScreen {
    /** The sign-in button of Play Games' profile screen (English and German). */
    static final Pattern GO = Pattern.compile("(?i)continue|weiter|fortfahren|sign in|anmelden");
    private static final Pattern NODE = Pattern.compile("<node [^>]*>");
    private static final Pattern BOUNDS = Pattern.compile("bounds=\"\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]\"");
    // Built once: a screen has hundreds of nodes, each read for several attributes.
    private static final Map<String, Pattern> ATTRS = new HashMap<>();
    static {
        for (String name : new String[] { "text", "content-desc", "package", "scrollable" })
            ATTRS.put(name, Pattern.compile(" " + name + "=\"([^\"]*)\""));
    }

    /** The wanted account (its node), the list that scrolls, the one e-mail shown, Continue. */
    int[] hit, list, shown, go;
    /** Some text with an @ (an account list or dropdown is on screen). */
    boolean picker;
    /** How many e-mails show, outside our own app and the game. */
    int emails;

    /**
     * The XML of a dump, from what the shell printed: `uiautomator dump
     * /dev/tty` prints the XML and then "UI hierchary dumped to: /dev/tty".
     * "" when there is none (the dump failed).
     */
    static String xmlOf(String out) {
        if (out == null) return "";
        int start = out.indexOf("<?xml");
        if (start < 0) start = out.indexOf("<hierarchy");
        int end = out.lastIndexOf("</hierarchy>");
        if (start < 0 || end < start) return "";
        return out.substring(start, end + "</hierarchy>".length());
    }

    /** The whole address: a@x.com must not match aa@x.com. */
    static Pattern accountPattern(String account) {
        String want = account.toLowerCase(Locale.ROOT);
        return Pattern.compile("(^|[^a-z0-9._%+-])" + Pattern.quote(want) + "($|[^a-z0-9.-])");
    }

    /** Reads a screen: own = this app's package, game = the game's (both ignored). */
    static UiScreen read(String xml, String own, String game, Pattern mine) {
        UiScreen s = new UiScreen();
        Matcher m = NODE.matcher(xml);
        while (m.find()) {
            String node = m.group();
            String pkg = attr(node, "package");
            String plain = attr(node, "text");
            String text = (plain + " " + attr(node, "content-desc")).toLowerCase(Locale.ROOT);
            s.picker |= text.contains("@"); // an account list shows e-mails
            boolean ownApp = pkg.equals(own);
            if (s.list == null && "true".equals(attr(node, "scrollable")) && !ownApp) s.list = bounds(node);
            boolean ours = ownApp || pkg.equals(game);
            if (ours) continue;
            if (s.hit == null && mine.matcher(text).find()) s.hit = bounds(node);
            if (plain.contains("@")) { s.emails++; s.shown = bounds(node); }
            if (GO.matcher(plain.trim()).matches()) s.go = bounds(node);
        }
        return s;
    }

    static String attr(String node, String name) {
        Pattern p = ATTRS.get(name);
        if (p == null) p = Pattern.compile(" " + name + "=\"([^\"]*)\"");
        Matcher m = p.matcher(node);
        return m.find() ? m.group(1) : "";
    }

    static int[] bounds(String node) {
        Matcher m = BOUNDS.matcher(node);
        if (!m.find()) return null;
        return new int[] { Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)),
                Integer.parseInt(m.group(3)), Integer.parseInt(m.group(4)) };
    }

    /** How long a list swipe takes: slow, so the list does not fling on past rows. */
    static final int SWIPE_MS = 900;

    /**
     * One page of the account list, down (to later rows) or back up: a slow
     * drag over 2/5 of the list, so the rows move by less than what shows and
     * none is skipped, and the list stops when the finger lifts.
     */
    static String swipe(int[] list, boolean down) {
        int x = (list[0] + list[2]) / 2, h = list[3] - list[1];
        int top = list[1] + h * 3 / 10, bottom = top + h * 2 / 5;
        return down ? "input swipe " + x + " " + bottom + " " + x + " " + top + " " + SWIPE_MS
                : "input swipe " + x + " " + top + " " + x + " " + bottom + " " + SWIPE_MS;
    }

    /** The middle of a node's bounds, for `input tap`. */
    static String middle(int[] b) { return (b[0] + b[2]) / 2 + " " + (b[1] + b[3]) / 2; }
}
