package com.phex.dotface;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The crash watchdog's notebook: what a crash looks like in the log and the bubble, crash loops. */
public class CrashLogTest {
    private static Throwable thrownHere() {
        try {
            Object o = null;
            o.toString();
            return null;
        } catch (NullPointerException e) {
            return e;
        }
    }

    @Test public void summaryNamesTheErrorAndOurLine() {
        Throwable e = new IllegalStateException("window gone");
        e.setStackTrace(new StackTraceElement[] {
                new StackTraceElement("android.view.WindowManagerImpl", "removeView", "WindowManagerImpl.java", 120),
                new StackTraceElement("com.phex.dotface.OverlayService", "onDestroy", "OverlayService.java", 1251),
        });
        assertEquals("IllegalStateException: window gone (OverlayService.java:1251)", CrashLog.summary(e));
    }

    @Test public void summaryGoesToTheDeepestCause() {
        Throwable cause = new ArithmeticException("/ by zero");
        cause.setStackTrace(new StackTraceElement[] {
                new StackTraceElement("com.phex.dotface.Watchdog", "x", "Watchdog.java", 7) });
        Throwable e = new RuntimeException("wrapped", cause);
        assertEquals("ArithmeticException: / by zero (Watchdog.java:7)", CrashLog.summary(e));
    }

    @Test public void summaryWithoutMessageOrOwnLine() {
        Throwable e = new OutOfMemoryError();
        e.setStackTrace(new StackTraceElement[0]);
        assertEquals("OutOfMemoryError", CrashLog.summary(e));
        assertNull(CrashLog.ownLine(e));
    }

    @Test public void longMessagesAreCut() {
        Throwable e = new RuntimeException(new String(new char[300]).replace('\0', 'x'));
        e.setStackTrace(new StackTraceElement[0]);
        String s = CrashLog.summary(e);
        assertTrue(s, s.length() < 130 && s.endsWith("…"));
    }

    @Test public void theEntryHasTimeBuildWhatAndStack() {
        Throwable e = thrownHere();
        String entry = CrashLog.entry(0, "build 80", "App crash on main", e);
        assertTrue(entry, entry.startsWith("== " + CrashLog.time(0) + " · build 80 · App crash on main\n"));
        assertTrue(entry, entry.contains("NullPointerException"));
        assertTrue(entry, entry.contains("at com.phex.dotface.CrashLogTest.thrownHere"));
        assertTrue("ends with a blank line between entries", entry.endsWith("\n\n"));
    }

    @Test public void deepStacksAreShortened() {
        Throwable e = new StackOverflowError("deep");
        StackTraceElement[] frames = new StackTraceElement[200];
        for (int i = 0; i < frames.length; i++) frames[i] = new StackTraceElement("com.phex.dotface.Loop", "go", "Loop.java", i + 1);
        e.setStackTrace(frames);
        String entry = CrashLog.entry(0, "build 1", "App crash on main", e);
        assertTrue(entry, entry.contains("(175 more lines)"));
        assertTrue(entry.split("\n").length < 40);
    }

    @Test public void theBubbleSaysWhenAndWhere() {
        long at = 1_000_000_000L;
        assertEquals("I crashed just now and started again. NPE (X.java:1). Settings › Report saves the details.",
                CrashLog.bubble("NPE (X.java:1)", at, at + 20_000));
        assertTrue(CrashLog.bubble("E", at, at + 5 * 60_000).startsWith("I crashed 5 min ago"));
        assertTrue(CrashLog.bubble("E", at, at + 3 * 3_600_000).startsWith("I crashed 3 h ago"));
        assertTrue(CrashLog.bubble("E", at, at + 4 * 86_400_000L).startsWith("I crashed 4 days ago"));
        assertTrue(CrashLog.bubble("E", 0, at).startsWith("I crashed and started again"));
    }

    @Test public void theLogKeepsTheNewestWholeEntries() {
        String a = "== new\nline\n\n", b = "== old\nline\n\n", c = "== oldest\nline\n\n";
        String log = a + b + c;
        assertEquals(log, CrashLog.trim(log, 1000));
        assertEquals(a + b, CrashLog.trim(log, (a + b).length() + 3));
        assertEquals(a, CrashLog.trim(log, a.length() + 2));
    }

    @Test public void crashTimesKeepTheLastFew() {
        String t = "";
        for (int i = 1; i <= 8; i++) t = CrashLog.addTime(t, i);
        assertEquals("4,5,6,7,8", t);
        assertEquals("9", CrashLog.addTime(null, 9));
    }

    @Test public void threeCrashesInTwoMinutesIsALoop() {
        long now = 10_000_000L;
        assertFalse(CrashLog.loop("", now));
        assertFalse(CrashLog.loop(null, now));
        assertFalse("two is not yet", CrashLog.loop((now - 1000) + "," + now, now));
        assertTrue(CrashLog.loop((now - 90_000) + "," + (now - 1000) + "," + now, now));
        assertFalse("spread out over an hour", CrashLog.loop((now - 3_600_000) + "," + (now - 1_800_000) + "," + now, now));
        assertFalse("junk is ignored", CrashLog.loop("x,,y," + now, now));
    }
}
