package com.phex.dotface;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** The update check: the newest build read from the "app" release, and the page's message. */
public class UpdaterTest {
    @Test public void readsTheVersionFromTheNotes() {
        String json = "{\"tag_name\":\"app\",\"body\":\"Pointella from main 3a47846, versionCode 10071\\nInstall it.\"}";
        assertEquals(10071L, Updater.parseLatest(json));
    }

    @Test public void theFirstVersionCodeCounts() {
        assertEquals(10005L, Updater.parseLatest("versionCode 10005 then versionCode 9"));
    }

    @Test public void noVersionIsMinusOne() {
        assertEquals(-1L, Updater.parseLatest("{\"body\":\"no build here\"}"));
        assertEquals(-1L, Updater.parseLatest(""));
        assertEquals(-1L, Updater.parseLatest(null));
        assertEquals("too long for a long", -1L, Updater.parseLatest("versionCode 99999999999999999999999"));
    }

    @Test public void theMessageIsJsonForThePage() {
        assertEquals("{\"latest\":10072,\"mine\":10070}", Updater.message(10072, 10070));
    }

    @Test public void setupShowsTheBuildWithoutTheOffset() {
        assertEquals(156L, Updater.build(10156));
        assertEquals("Build 156", Updater.buildLine(10156, -1));
        assertEquals("Build 156 · the newest", Updater.buildLine(10156, 10156));
        assertEquals("Build 154 · build 156 is out, tap to update", Updater.buildLine(10154, 10156));
        assertEquals("an older release on GitHub is no news", "Build 156 · the newest", Updater.buildLine(10156, 10154));
        assertEquals("Build unknown", Updater.buildLine(-1, 10156));
    }
}
