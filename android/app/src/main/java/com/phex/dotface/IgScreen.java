package com.phex.dotface;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * One read of an Infinite Galaxy screen for the IG event (IgRun): the lines
 * text recognition found (IgOcr), and what they mean. Where a button is (by
 * its word, so any screen size works), which row of Mail's thread list is a
 * thread, and which lines of a thread are one player's post (name above,
 * text below). Plain Java, so IgScreenTest feeds it lines read off Phex's
 * screenshots (2026-12-10).
 */
final class IgScreen {
    /** A line of text and its box on screen, in screen pixels. */
    static final class Line {
        final String text;
        final int l, t, r, b;
        Line(String text, int l, int t, int r, int b) {
            this.text = text == null ? "" : text.trim();
            this.l = l; this.t = t; this.r = r; this.b = b;
        }
        int cx() { return (l + r) / 2; }
        int cy() { return (t + b) / 2; }
        int h() { return Math.max(1, b - t); }
        @Override public String toString() { return text + " [" + l + "," + t + "," + r + "," + b + "]"; }
    }

    /** One post in a thread: the line with the player's name and the first line of the text. */
    static final class Post {
        final Line name, body;
        Post(Line name, Line body) { this.name = name; this.body = body; }
        /** What tells this post apart from the others on later screens (the read text, not the copied one). */
        String key() { return norm(name.text) + "|" + norm(body.text); }
    }

    private static final Pattern TIME = Pattern.compile("^\\d{2}-\\d{2}\\s+\\d{1,2}:\\d{2}$");
    private static final Pattern CUT = Pattern.compile("(\\.\\.\\.|…)$");

    final List<Line> lines;
    final int width, height;

    IgScreen(List<Line> lines, int width, int height) {
        this.lines = lines == null ? new ArrayList<>() : lines;
        this.width = width;
        this.height = height;
    }

    static String norm(String s) {
        return s == null ? "" : s.toLowerCase(Locale.ROOT).replaceAll("\\s+", "");
    }

    /**
     * The line that is the word (a button's label: Mail, Alliance, Send),
     * else the shortest line holding it. null when it is not on screen.
     */
    Line find(String word) {
        String w = norm(word);
        Line best = null;
        for (Line ln : lines) {
            String n = norm(ln.text);
            if (n.equals(w)) return ln;
            if (n.contains(w) && (best == null || n.length() < norm(best.text).length())) best = ln;
        }
        return best;
    }

    boolean has(String word) { return find(word) != null; }

    /**
     * The game cuts long names in Mail's list ("SS_Active_1300_03..."): is
     * this row that thread? (The same rule as listShows in ig/event-logic.js.)
     */
    static boolean listShows(String row, String name) {
        String r = row == null ? "" : row.trim();
        boolean cut = CUT.matcher(r).find();
        r = CUT.matcher(r).replaceAll("").trim();
        if (r.isEmpty()) return false;
        if (r.equals(name)) return true;
        return cut && r.length() >= 10 && name.startsWith(r);
    }

    /**
     * The thread's row in Mail's list (the left part of the screen, up to
     * maxX), the highest one: the list has the newest first. null if none.
     */
    Line thread(String name, int maxX) {
        Line best = null;
        for (Line ln : lines) {
            if (ln.l > maxX) continue;
            if (listShows(ln.text.replace(' ', '_'), name) || listShows(ln.text, name)) {
                if (best == null || ln.t < best.t) best = ln;
            }
        }
        return best;
    }

    /** The thread's own name is on screen (its first message: "... to join the Group Chat NAME"). */
    boolean showsChat(String name) {
        StringBuilder all = new StringBuilder();
        for (Line ln : lines) all.append(ln.text);
        return norm(all.toString()).contains(norm(name));
    }

    /** The top of a thread: its first message (System's invite) is on screen. */
    boolean atTop() {
        for (Line ln : lines) if (invite(ln)) return true;
        return false;
    }

    private static boolean invite(Line ln) {
        String n = norm(ln.text);
        return n.contains("hasinvited") || n.contains("tojointhegroup");
    }

    /**
     * The posts in the message area (x0..x1, y0..y1), top to bottom. A post
     * is a name line with the post's text under it: the text starts where
     * the name does (others' posts, on the left) or ends where it ends (your
     * own, on the right), one to three line heights lower. Times between
     * posts ("09-03 05:35") and System's messages are left out; so are the
     * further lines of a long text.
     */
    List<Post> posts(int x0, int y0, int x1, int y1) {
        List<Line> in = new ArrayList<>();
        for (Line ln : lines) {
            if (ln.cx() < x0 || ln.cx() > x1 || ln.cy() < y0 || ln.cy() > y1) continue;
            if (TIME.matcher(ln.text).matches() || ln.text.isEmpty()) continue;
            in.add(ln);
        }
        Collections.sort(in, (a, b) -> a.t != b.t ? Integer.compare(a.t, b.t) : Integer.compare(a.l, b.l));
        boolean[] used = new boolean[in.size()];
        List<Post> out = new ArrayList<>();
        for (int i = 0; i < in.size(); i++) {
            if (used[i]) continue;
            Line name = in.get(i);
            int h = name.h();
            int j = below(in, used, i, h);
            if (j < 0) continue;
            Line body = in.get(j);
            used[i] = used[j] = true;
            // A long text's further lines belong to it, not to a next post.
            Line last = body;
            for (int k = j + 1; k < in.size(); k++) {
                Line more = in.get(k);
                if (used[k]) continue;
                if (more.t - last.b > h * 0.9) break;
                if (Math.abs(more.l - body.l) < h * 2 || Math.abs(more.r - body.r) < h * 2) { used[k] = true; last = more; }
            }
            if (name.text.length() < 2 || norm(name.text).equals("system") || invite(name)) continue;
            out.add(new Post(name, body));
        }
        return out;
    }

    /** The text under name: lined up with it on the left or the right, 1 to 3.5 line heights down. */
    private static int below(List<Line> in, boolean[] used, int i, int h) {
        Line name = in.get(i);
        for (int j = i + 1; j < in.size(); j++) {
            if (used[j]) continue;
            Line c = in.get(j);
            int dy = c.t - name.t;
            if (dy < h * 1.1) continue;
            if (dy > h * 3.5) break;
            boolean left = c.l - name.l >= -h && c.l - name.l <= h * 2.5;
            // Your own posts sit on the right: the text starts left of the name and reaches toward it.
            boolean right = (Math.abs(c.r - name.r) <= h * 2.5 || (c.l < name.l && c.r >= name.l - h * 6))
                    && c.r - c.l > h * 2;
            if (left || right) return j;
        }
        return -1;
    }

    /** The same screen as before (the scrolling has reached the end): the same lines, near the same places. */
    static boolean same(IgScreen a, IgScreen b, int x0, int y0, int x1, int y1) {
        if (a == null || b == null) return false;
        List<String> sa = texts(a, x0, y0, x1, y1), sb = texts(b, x0, y0, x1, y1);
        return !sa.isEmpty() && sa.equals(sb);
    }

    private static List<String> texts(IgScreen s, int x0, int y0, int x1, int y1) {
        List<String> out = new ArrayList<>();
        for (Line ln : s.lines) {
            if (ln.cx() < x0 || ln.cx() > x1 || ln.cy() < y0 || ln.cy() > y1) continue;
            out.add(norm(ln.text) + "@" + (ln.t / Math.max(8, ln.h())));
        }
        Collections.sort(out);
        return out;
    }

    /**
     * Where the group icon of the Alliance Wall is, from the heading "Alliance
     * Wall": at its box's bottom left. Measured on Phex's phone (2026-12-10:
     * heading at 1690..1860 x 180..210, icon at 1555, 605), kept as line
     * heights so it scales with the screen. {x, y}.
     */
    static int[] groupIcon(Line wall) {
        int h = wall.h();
        return new int[] { Math.round(wall.cx() - h * 7.3f), Math.round(wall.cy() + h * 13.7f) };
    }
}
