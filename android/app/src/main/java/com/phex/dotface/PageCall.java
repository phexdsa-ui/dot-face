package com.phex.dotface;

/**
 * A call from the app into the floater's page (OverlayService.js). Phex saw
 * "ERROR ... Script error." over a game: a call that throws inside
 * evaluateJavascript reaches the page's error handler with no details. So
 * each call runs only once the page is there (window.dotface; while it loads
 * or after a reload there is nothing to call yet) and inside try, and what it
 * threw goes to the page's error bubble with the call itself
 * (src/app/oops.js: appCallFailed). Plain Java: PageCallTest.
 */
final class PageCall {
    private PageCall() { }

    static String wrap(String code) {
        return "if(window.dotface){try{" + code + "}catch(e){window.appCallFailed?appCallFailed(e," + quote(code)
                + "):console.error(e)}}";
    }

    /** The code as a JS string literal. */
    static String quote(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case ' ': b.append("\\u2028"); break;
                case ' ': b.append("\\u2029"); break;
                default:
                    if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
                    else b.append(c);
            }
        }
        return b.append('"').toString();
    }
}
