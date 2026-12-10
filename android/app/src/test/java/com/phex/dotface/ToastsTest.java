package com.phex.dotface;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** Which mood dot the app's toast pill gets (Toasts.mood, docs/brand.md: Toast). */
public class ToastsTest {
    @Test public void errorsGetTheBadDot() {
        assertEquals(Brand.BAD, Toasts.mood("Not saved: disk full"));
        assertEquals(Brand.BAD, Toasts.mood("The singer did not open: no memory"));
        assertEquals(Brand.BAD, Toasts.mood("Update not installed: blocked"));
        assertEquals(Brand.BAD, Toasts.mood("No browser to open example.com"));
        assertEquals(Brand.BAD, Toasts.mood("Pointella was refused: in Shizuku, switch Pointella on"));
        assertEquals(Brand.BAD, Toasts.mood("The singer ran out of memory and closed"));
    }

    @Test public void requestsAndWarningsGetAmber() {
        assertEquals(Brand.MOOD_AMBER, Toasts.mood("Allow the camera, then hold the face and tap Me again"));
        assertEquals(Brand.MOOD_AMBER, Toasts.mood("Install Shizuku, start it with Wireless debugging, then tap Shizuku here again"));
        assertEquals(Brand.MOOD_AMBER, Toasts.mood("This Shizuku is too old: update it"));
        assertEquals(Brand.MOOD_AMBER, Toasts.mood("No picture taken: try again closer".replace("No picture", "Picture missing")));
    }

    @Test public void newsGetsMint() {
        assertEquals(Brand.MOOD_MINT, Toasts.mood("Saved: Downloads/pointella-report.txt"));
        assertEquals(Brand.MOOD_MINT, Toasts.mood("Shizuku is ready"));
        assertEquals(Brand.MOOD_MINT, Toasts.mood("Posted"));
        assertEquals(Brand.MOOD_MINT, Toasts.mood("Sent: hello"));
    }

    @Test public void nothingIsNews() {
        assertEquals(Brand.MOOD_MINT, Toasts.mood(null));
        assertEquals(Brand.MOOD_MINT, Toasts.mood("  "));
    }
}
