package com.phex.dotface;

/**
 * The app in front from Android's usage events (UsageStatsManager): the last
 * one that came to the front, not this one. Much faster than asking
 * `dumpsys activity` through Shizuku (Phex 2026-12-10: game mode detection
 * "seriously slow"). Plain Java, so a JVM unit test covers it (TopAppTest).
 */
final class TopApp {
    private TopApp() { }

    /** UsageEvents.Event.ACTIVITY_RESUMED (MOVE_TO_FOREGROUND before API 29). */
    static final int RESUMED = 1;

    /** types/pkgs: the events in time order; null when none came to the front. */
    static String last(int[] types, String[] pkgs, String own) {
        for (int i = types.length - 1; i >= 0; i--) {
            if (types[i] == RESUMED && pkgs[i] != null && !pkgs[i].equals(own)) return pkgs[i];
        }
        return null;
    }
}
