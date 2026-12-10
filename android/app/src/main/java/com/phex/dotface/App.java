package com.phex.dotface;

import android.app.Application;

/** The app itself: the crash watchdog's catcher goes in before anything else runs (CrashLog). */
public class App extends Application {
    @Override public void onCreate() {
        super.onCreate();
        CrashLog.install(this);
    }
}
