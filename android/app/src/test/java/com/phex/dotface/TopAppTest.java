package com.phex.dotface;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/** The app in front from usage events (TopApp). */
public class TopAppTest {
    private static final String OWN = "com.phex.dotface";

    @Test public void theLastOneToComeToTheFront() {
        assertEquals("com.ig.game", TopApp.last(new int[] { 1, 2, 1, 2 },
                new String[] { "com.whatsapp", "com.whatsapp", "com.ig.game", "com.ig.game" }, OWN));
    }

    @Test public void notPointellaItself() {
        assertEquals("com.ig.game", TopApp.last(new int[] { 1, 1 }, new String[] { "com.ig.game", OWN }, OWN));
    }

    @Test public void otherEventsDoNotCount() {
        assertEquals("a", TopApp.last(new int[] { 1, 2, 23, 5 }, new String[] { "a", "b", "c", "d" }, OWN));
    }

    @Test public void noneCameToTheFront() {
        assertNull(TopApp.last(new int[] { 2 }, new String[] { "a" }, OWN));
        assertNull(TopApp.last(new int[0], new String[0], OWN));
    }
}
