package com.phex.dotface;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The small singer face, flicked: Flight slows down and bounces off the screen's edges. */
public class FlightTest {
    private static final int SW = 1080, SH = 2400, W = 450, H = 450;

    @Test public void slowsDownByFriction() {
        Flight f = new Flight(300, 1000, 1000, 0);
        assertNull(f.step(0.1f, SW, SH, W, H));
        assertTrue("slower than thrown", f.vx < 1000 && f.vx > 800);
        assertTrue("moved right", f.x > 300 && f.x < 400);
    }

    @Test public void bouncesOffTheRightEdge() {
        Flight f = new Flight(SW - W - 5, 1000, 3000, 0);
        assertEquals("right", f.step(0.05f, SW, SH, W, H));
        assertEquals("stays on the screen", SW - W, f.x, 0.01f);
        assertTrue("comes back", f.vx < 0);
        assertEquals("keeps part of its speed", f.hit * Flight.BOUNCE, -f.vx, 0.01f);
    }

    @Test public void bouncesOffTheTopAndBottom() {
        Flight up = new Flight(100, 3, 0, -2000);
        assertEquals("top", up.step(0.05f, SW, SH, W, H));
        assertEquals(0, up.y, 0.01f);
        assertTrue(up.vy > 0);
        Flight down = new Flight(100, SH - H - 2, 0, 2000);
        assertEquals("bottom", down.step(0.05f, SW, SH, W, H));
        assertEquals(SH - H, down.y, 0.01f);
    }

    @Test public void stopsInTheEnd() {
        Flight f = new Flight(300, 1000, 2500, 1800);
        int steps = 0;
        while (!f.slow(30) && steps++ < 2000) {
            f.step(1 / 60f, SW, SH, W, H);
            assertTrue("inside left/right", f.x >= 0 && f.x <= SW - W);
            assertTrue("inside top/bottom", f.y >= 0 && f.y <= SH - H);
        }
        assertTrue("comes to rest within a few seconds", steps < 60 * 5);
    }
}
