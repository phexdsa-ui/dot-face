package com.phex.dotface;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

/** IgSheet without the network: what is sent, to where, and how answers are read. */
public class IgSheetTest {
    @Test public void theKeyGoesInWithThePagesRequest() throws Exception {
        JSONObject sent = new JSONObject(IgSheet.body("{\"action\":\"orders\",\"id\":\"abc\"}", "s3cret"));
        assertEquals("orders", sent.getString("action"));
        assertEquals("abc", sent.getString("id"));
        assertEquals("s3cret", sent.getString("key"));
        // The page cannot send a key of its own past the saved one.
        assertEquals("s3cret", new JSONObject(IgSheet.body("{\"key\":\"other\"}", "s3cret")).getString("key"));
    }

    @Test public void onlyAnAppsScriptWebAppGetsTheKey() throws Exception {
        assertTrue(IgSheet.scriptUrl("https://script.google.com/macros/s/AKfycbx-1_aZ/exec"));
        assertFalse(IgSheet.scriptUrl("http://script.google.com/macros/s/AKfycbx/exec"));
        assertFalse(IgSheet.scriptUrl("https://script.google.com.evil.example/macros/s/AKfycbx/exec"));
        assertFalse(IgSheet.scriptUrl("https://script.google.com/macros/s/AKfycbx/dev"));
        assertFalse(IgSheet.scriptUrl(null));
        assertFalse(new JSONObject(IgSheet.ask("https://example.com/", "k", "{}")).optBoolean("ok", true));
    }

    @Test public void answersAreCheckedBeforeThePageGetsThem() throws Exception {
        JSONObject ok = new JSONObject(IgSheet.answer(200, "{\"ok\":true,\"active\":[\"a\"]}"));
        assertTrue(ok.getBoolean("ok"));
        assertEquals("a", ok.getJSONArray("active").getString(0));
        JSONObject page = new JSONObject(IgSheet.answer(200, "<!doctype html><title>Sign in</title>"));
        assertFalse(page.getBoolean("ok"));
        assertTrue(page.getString("error").contains("Anyone"));
        assertFalse(new JSONObject(IgSheet.answer(500, "{\"ok\":true}")).getBoolean("ok"));
        assertFalse(new JSONObject(IgSheet.answer(200, "{\"x\":1}")).getBoolean("ok"));
        JSONObject refused = new JSONObject(IgSheet.answer(200, "{\"ok\":false,\"error\":\"Wrong key\"}"));
        assertEquals("Wrong key", refused.getString("error"));
    }
}
