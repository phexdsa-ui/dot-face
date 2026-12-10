package com.phex.dotface;

/**
 * A thrown window (the small singer face, flicked): it slows down by
 * friction and bounces off the screen's edges, keeping part of its speed,
 * as the floater does (OverlayService). Plain maths, no Android: FlightTest.
 */
final class Flight {
    static final float FRICTION = 1.6f; // per second
    static final float BOUNCE = 0.65f;  // share of speed kept by a bounce

    float x, y, vx, vy; // px, px a second
    float hit;          // the speed into the edge last hit (step)

    Flight(float x, float y, float vx, float vy) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
    }

    /**
     * Moves dt seconds in a screen sw x sh for a window w x h. Returns the
     * edge hit ("left", "right", "top", "bottom") or null; hit is its speed.
     */
    String step(float dt, int sw, int sh, int w, int h) {
        float k = (float) Math.exp(-FRICTION * dt);
        vx *= k;
        vy *= k;
        x += vx * dt;
        y += vy * dt;
        String edge = null;
        if (x < 0) { x = 0; hit = Math.abs(vx); vx = -vx * BOUNCE; edge = "left"; }
        if (x > sw - w) { x = sw - w; hit = Math.abs(vx); vx = -vx * BOUNCE; edge = "right"; }
        if (y < 0) { y = 0; hit = Math.abs(vy); vy = -vy * BOUNCE; edge = "top"; }
        if (y > sh - h) { y = sh - h; hit = Math.abs(vy); vy = -vy * BOUNCE; edge = "bottom"; }
        return edge;
    }

    /** Slow enough to stop (px a second). */
    boolean slow(float min) { return Math.hypot(vx, vy) < min; }
}
