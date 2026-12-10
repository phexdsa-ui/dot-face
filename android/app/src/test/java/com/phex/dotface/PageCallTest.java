package com.phex.dotface;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Calls into the floater's page (Phex: "Script error." with no details over a game). */
public class PageCallTest {
    @Test public void onlyOnceThePageIsThere() {
        String js = PageCall.wrap("dotface.walk(1)");
        assertTrue(js, js.startsWith("if(window.dotface){"));
    }

    @Test public void whatItThrowsGoesToTheBubbleWithTheCall() {
        String js = PageCall.wrap("dotface.walk(1)");
        assertTrue(js, js.contains("try{dotface.walk(1)}catch(e){"));
        assertTrue(js, js.contains("appCallFailed(e,\"dotface.walk(1)\")"));
    }

    @Test public void theCallIsQuotedSafely() {
        assertEquals("\"a\\\"b\\\\c\\nd\"", PageCall.quote("a\"b\\c\nd"));
        assertEquals("\"x\\u0001\"", PageCall.quote("x\u0001"));
        String js = PageCall.wrap("dotface.say(\"hi\")");
        assertTrue(js, js.contains("appCallFailed(e,\"dotface.say(\\\"hi\\\")\")"));
    }
}
