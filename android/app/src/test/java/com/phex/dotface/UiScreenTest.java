package com.phex.dotface;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Switcher's account pick: reading Play Games' screen (UiScreen). */
public class UiScreenTest {
    private static final String OWN = "com.phex.dotface";
    private static final String GAME = "com.example.game";

    private static String node(String pkg, String text, String bounds, boolean scrollable) {
        return "<node index=\"0\" text=\"" + text + "\" resource-id=\"\" class=\"android.widget.TextView\" package=\"" + pkg
                + "\" content-desc=\"\" checkable=\"false\" scrollable=\"" + scrollable + "\" bounds=\"" + bounds + "\" />";
    }

    private static String screen(String... nodes) {
        return "<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation=\"0\">"
                + String.join("", nodes) + "</hierarchy>";
    }

    // Phex's "Select a Play Games profile" card: one e-mail in a dropdown and Continue.
    private static final String CARD = screen(
            node("com.google.android.gms", "Select a Play Games profile", "[60,800][1020,880]", false),
            node("com.google.android.gms", "player1@gmail.com", "[60,900][1020,1000]", false),
            node("com.google.android.gms", "Continue", "[600,1100][1020,1200]", false),
            node(OWN, "me@gmail.com", "[0,0][100,100]", false),
            node(GAME, "boss@gmail.com", "[0,0][100,100]", false));

    private static final String LIST = screen(
            node("com.google.android.gms", "", "[0,400][1080,1800]", true),
            node("com.google.android.gms", "player1@gmail.com", "[60,500][1020,600]", false),
            node("com.google.android.gms", "player2@gmail.com", "[60,600][1020,700]", false),
            node("com.google.android.gms", "aplayer3@gmail.com", "[60,700][1020,800]", false));

    @Test public void theDropdownCardShowsOneEmailAndContinue() {
        UiScreen s = UiScreen.read(CARD, OWN, GAME, UiScreen.accountPattern("player2@gmail.com"));
        assertTrue(s.picker);
        assertEquals("our own and the game's e-mails do not count", 1, s.emails);
        assertNull("player2 is not shown yet: open the dropdown", s.hit);
        assertArrayEquals(new int[] { 60, 900, 1020, 1000 }, s.shown);
        assertArrayEquals(new int[] { 600, 1100, 1020, 1200 }, s.go);
        assertNull(s.list);
    }

    @Test public void theChosenAccountAloneWithContinue() {
        UiScreen s = UiScreen.read(CARD, OWN, GAME, UiScreen.accountPattern("Player1@gmail.com"));
        assertNotNull(s.hit);
        assertEquals("case does not matter; tap its middle", "540 950", UiScreen.middle(s.hit));
        assertEquals(1, s.emails);
        assertNotNull("then Continue", s.go);
    }

    @Test public void theOpenListFindsTheWholeAddressOnly() {
        UiScreen s = UiScreen.read(LIST, OWN, GAME, UiScreen.accountPattern("player3@gmail.com"));
        assertNull("aplayer3 is not player3", s.hit);
        assertEquals(3, s.emails);
        assertArrayEquals(new int[] { 0, 400, 1080, 1800 }, s.list);
        UiScreen t = UiScreen.read(LIST, OWN, GAME, UiScreen.accountPattern("player2@gmail.com"));
        assertEquals("540 650", UiScreen.middle(t.hit));
    }

    @Test public void ourOwnAndTheGamesTextsAreLeftOut() {
        UiScreen s = UiScreen.read(CARD, OWN, GAME, UiScreen.accountPattern("me@gmail.com"));
        assertNull(s.hit);
        assertNull(UiScreen.read(CARD, OWN, GAME, UiScreen.accountPattern("boss@gmail.com")).hit);
    }

    @Test public void continueInGerman() {
        String x = screen(node("com.google.android.gms", "Weiter", "[0,0][10,10]", false));
        assertNotNull(UiScreen.read(x, OWN, GAME, UiScreen.accountPattern("a@b.c")).go);
        assertFalse(UiScreen.read(x, OWN, GAME, UiScreen.accountPattern("a@b.c")).picker);
    }

    @Test public void xmlFromTheTtyDump() {
        String out = CARD + "UI hierchary dumped to: /dev/tty\n";
        assertEquals(CARD, UiScreen.xmlOf(out));
        assertEquals("the file way: only the XML", CARD, UiScreen.xmlOf(CARD));
        assertEquals("", UiScreen.xmlOf("ERROR: null root node returned by UiTestAutomationBridge."));
        assertEquals("", UiScreen.xmlOf("java.io.FileNotFoundException: /dev/tty: open failed: ENXIO"));
        assertEquals("", UiScreen.xmlOf(null));
        String cut = CARD.substring(0, CARD.length() - 20);
        assertEquals("a cut-off dump is no screen", "", UiScreen.xmlOf(cut));
    }

    /** Phex: the list flung past IGLegion0002, it never showed. A swipe must be slow and under one page. */
    @Test public void swipeIsSlowAndShorterThanThePage() {
        int[] list = { 300, 190, 2030, 1080 };
        String down = UiScreen.swipe(list, true), up = UiScreen.swipe(list, false);
        String[] d = down.split(" "), u = up.split(" ");
        assertEquals("input", d[0]);
        assertEquals("swipe", d[1]);
        int y1 = Integer.parseInt(d[3]), y2 = Integer.parseInt(d[5]), ms = Integer.parseInt(d[6]);
        assertTrue("down drags upwards", y1 > y2);
        assertTrue("moves at most half the list", y1 - y2 <= (list[3] - list[1]) / 2);
        assertTrue("slow, no fling", ms >= 800);
        assertTrue("both inside the list", y2 > list[1] && y1 < list[3]);
        assertTrue("up drags downwards", Integer.parseInt(u[3]) < Integer.parseInt(u[5]));
    }

    @Test public void attributesAndBounds() {
        String n = node("p.q", "hi &amp; bye", "[1,2][3,4]", true);
        assertEquals("hi &amp; bye", UiScreen.attr(n, "text"));
        assertEquals("p.q", UiScreen.attr(n, "package"));
        assertEquals("", UiScreen.attr(n, "content-desc"));
        assertArrayEquals(new int[] { 1, 2, 3, 4 }, UiScreen.bounds(n));
    }
}
