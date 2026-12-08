package com.phex.dotface;

// Shell commands run by ShellService in Shizuku's process (as the "shell"
// user of ADB), for the floater's Tools (GameTools.java).
interface IShell {
    // Shizuku stops a user service with this transaction number.
    void destroy() = 16777114;

    // Runs the command with sh -c. Gives the exit code, a new line, then
    // what it printed (output and errors), cut at 64 KB.
    String run(String command) = 1;
}
