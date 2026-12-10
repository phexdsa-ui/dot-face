package com.phex.dotface;

/**
 * Which taught account (GameTools.saveRecipe) a newly taught one replaces:
 * the one with its id (⏩ Add steps), else the first with the same name,
 * ignoring case and spaces round it (teaching "Evilz" again). Plain Java,
 * so a JVM unit test covers it (RecipeMergeTest).
 */
final class RecipeMerge {
    private RecipeMerge() { }

    /** The index to replace, or -1 to add it as a new account. */
    static int replaces(String[] ids, String[] names, String id, String name) {
        if (id != null && !id.isEmpty()) for (int i = 0; i < ids.length; i++) if (id.equals(ids[i])) return i;
        String n = name == null ? "" : name.trim();
        if (n.isEmpty()) return -1;
        for (int i = 0; i < names.length; i++) if (names[i] != null && names[i].trim().equalsIgnoreCase(n)) return i;
        return -1;
    }
}
