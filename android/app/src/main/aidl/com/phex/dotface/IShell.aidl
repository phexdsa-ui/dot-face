package com.phex.dotface;

// Shell commands run by ShellService in Shizuku's process (as the "shell"
// user of ADB), for the floater's Tools (GameTools.java).
interface IShell {
    // Shizuku stops a user service with this transaction number.
    void destroy() = 16777114;

    // Runs the command with sh -c. Gives the exit code, a new line, then
    // what it printed (output and errors), cut at 64 KB.
    String run(String command) = 1;

    // The screen in grey, 1/scale of its size (screencap): 8 bytes width and
    // height (big-endian ints), then one byte of brightness per pixel. Small
    // enough for one binder call (1080x2400 at scale 4: 162 KB). Empty if
    // the screen could not be read.
    byte[] grey(int scale) = 2;

    // A part of the screen in colour as PNG, scaled to size x size (avatars).
    byte[] crop(int x, int y, int w, int h, int size) = 3;
}
