package com.phex.dotface;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.Test;

/**
 * The Android side's brand colours (Brand) are the ones in ui/brand.js
 * (docs/brand.md): change both together. Brand's colours are constants, so
 * this needs no Android.
 */
public class BrandTest {
    private static String brandJs() throws Exception {
        for (String p : new String[] { "../../ui/brand.js", "../ui/brand.js", "ui/brand.js" }) {
            File f = new File(p);
            if (f.isFile()) return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
        }
        throw new AssertionError("ui/brand.js not found from " + new File(".").getAbsolutePath());
    }

    private static int colour(String js, String name) {
        Matcher m = Pattern.compile("['\"]?" + Pattern.quote(name) + "['\"]?\\s*:\\s*'#([0-9a-fA-F]{6})'").matcher(js);
        assertTrue(name + " in ui/brand.js", m.find());
        return 0xFF000000 | Integer.parseInt(m.group(1), 16);
    }

    @Test public void theColoursMatchTheWebSide() throws Exception {
        String js = brandJs();
        assertEquals("night-800", colour(js, "night-800"), Brand.NIGHT_800);
        assertEquals("night-700", colour(js, "night-700"), Brand.NIGHT_700);
        assertEquals("night-600", colour(js, "night-600"), Brand.NIGHT_600);
        assertEquals("rim", colour(js, "rim"), Brand.RIM);
        assertEquals("rim-strong", colour(js, "rim-strong"), Brand.RIM_STRONG);
        assertEquals("ink", colour(js, "ink"), Brand.INK);
        assertEquals("ink-muted", colour(js, "ink-muted"), Brand.INK_MUTED);
        assertEquals("dot", colour(js, "dot"), Brand.DOT);
        assertEquals("dot-soft", colour(js, "dot-soft"), Brand.DOT_SOFT);
        assertEquals("on-dot", colour(js, "on-dot"), Brand.ON_DOT);
        assertEquals("mood-amber", colour(js, "mood-amber"), Brand.MOOD_AMBER);
        assertEquals("mood-mint", colour(js, "mood-mint"), Brand.MOOD_MINT);
        assertEquals("mood-sky", colour(js, "mood-sky"), Brand.MOOD_SKY);
        assertEquals("bad", colour(js, "bad"), Brand.BAD);
    }
}
