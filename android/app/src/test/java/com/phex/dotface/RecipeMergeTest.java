package com.phex.dotface;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** Which taught account a new teaching replaces (RecipeMerge, GameTools.saveRecipe). */
public class RecipeMergeTest {
    private static final String[] IDS = { "r1", "r2", "r3" };
    private static final String[] NAMES = { "Evilz", "FB 1", "iglegion0002" };

    // Phex 2026-12-10: teaching "Evilz" again added a second Evilz button.
    @Test public void theSameNameReplacesIt() {
        assertEquals(0, RecipeMerge.replaces(IDS, NAMES, "r999", "Evilz"));
        assertEquals(0, RecipeMerge.replaces(IDS, NAMES, "", " evilz "));
    }

    @Test public void addStepsKeepsItsId() {
        assertEquals(1, RecipeMerge.replaces(IDS, NAMES, "r2", "FB slot renamed"));
    }

    @Test public void aNewNameIsANewAccount() {
        assertEquals(-1, RecipeMerge.replaces(IDS, NAMES, "r999", "iglegion0001"));
        assertEquals(-1, RecipeMerge.replaces(IDS, NAMES, "r999", "  "));
        assertEquals(-1, RecipeMerge.replaces(new String[0], new String[0], "", "Evilz"));
    }
}
