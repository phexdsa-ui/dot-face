package com.phex.dotface;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Game mode › Say: the shell command around the typing (ChatSay). */
public class ChatSayTest {
    private static final int[][] NONE = {};

    @Test public void typesAndPressesEnterWithoutTaps() {
        assertEquals("input text 'gg%swp' && sleep 0.15 && input keyevent 66",
                ChatSay.command("gg wp", NONE, NONE, true));
    }

    @Test public void noEnterWhenSwitchedOff() {
        assertEquals("input text 'hi'", ChatSay.command("hi", NONE, NONE, false));
    }

    @Test public void tapsOpenTheChatThenSendIsTapped() {
        assertEquals("input tap 120 1020 && sleep 0.6 && input tap 500 1030 && sleep 0.6 && "
                + "input text 'omw' && sleep 0.25 && input tap 1050 1025",
                ChatSay.command("omw", new int[][] { { 120, 1020 }, { 500, 1030 } }, new int[][] { { 1050, 1025 } }, true));
    }

    @Test public void sendTapReplacesEnter() {
        assertFalse(ChatSay.command("x", NONE, new int[][] { { 1, 2 } }, true).contains("keyevent 66"));
    }

    @Test public void quotesAndPercentAreSafe() {
        assertEquals("input text 'it'\\''s%s100\\%' && sleep 0.15 && input keyevent 66",
                ChatSay.command("it's 100%", NONE, NONE, true));
    }

    @Test public void nonAsciiIsPasted() {
        assertFalse(ChatSay.plain("Grüße"));
        assertTrue(ChatSay.command("Grüße 👍", NONE, NONE, true).startsWith("input keyevent 279"));
    }
}
