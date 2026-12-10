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

    @Test public void aNotedTapIsPassedOnRounded() {
        assertEquals("input tap 541 1200", ChatSay.passCommand(540.6f, 1199.5f));
    }

    @Test public void aTapOffTheTopLeftIsKeptOnScreen() {
        assertEquals("input tap 0 0", ChatSay.passCommand(-3f, -0.6f));
    }

    // Phex 2026-12-10 (Infinite Galaxy): the game types into its own bar with
    // OK over the keyboard; Send shows only after OK. Before, Send was tapped
    // right after the typing, onto the open keyboard.
    @Test public void typesThenOkThenWaitsThenSend() {
        assertEquals("input tap 100 900 && sleep 0.6 && input text 'gg' && sleep 0.25 && input tap 2180 390"
                + " && sleep 0.6 && input tap 1050 1025",
                ChatSay.command("gg", new int[][] { { 100, 900 } }, new int[][] { { 2180, 390 }, { 1050, 1025 } }, true));
    }

    @Test public void theKeyboardsOkIsTheEnterKeyAsAStep() {
        assertEquals("input text 'gg' && sleep 0.25 && input keyevent 66 && sleep 0.6 && input tap 1050 1025",
                ChatSay.command("gg", NONE, new int[][] { ChatSay.ENTER, { 1050, 1025 } }, false));
        assertTrue(ChatSay.isEnter(ChatSay.ENTER));
        assertFalse(ChatSay.isEnter(new int[] { 1, 2 }));
    }

    @Test public void theTeachingSampleIsTypedWithoutEnter() {
        assertEquals("input text 'hi'", ChatSay.command(ChatSay.SAMPLE, NONE, NONE, false));
    }
}
