# Switcher: a game's Play Games account (Android app)

Switch the Google Play Games account of a game without closing it by hand.
Hold the face, tap 🔀 Switcher. (Setup › In the menu can switch it off.)

| Button | What it does |
| --- | --- |
| 🎮 (the game) | The game it works on: the one you picked (kept, also after a restart; pick it again to unpick), else the app under the floater. |
| One per Google account (first letter, name) | One tap: closes the game, starts it again and taps that account in Play Games' list (scrolling to it). ⏭️ More pages through many accounts. |
| 🔄 Restart | Closes the game and starts it again; you pick the account. |
| 🔑 Shizuku | Shows whether Shizuku is ready, and takes the next setup step. |

The account buttons need Play Games set to *Ask each time* (see below), so the
list comes up on every start. The app reads the list with `uiautomator`, as
ADB can, and taps the account; if it can't find it within 60 s it says why and leaves what it read in Download/pointella-ui.txt. Hold an account button to move it between page 1 and the later pages.

Closing a game loses what it had not saved yet. No app can switch the account
silently: you still pick it, the app only does the closing, opening and
restarting.

## One-time setup on the phone

The app closes other apps through [Shizuku](https://shizuku.rikka.app/), which
gives it the rights of a USB debugging cable without a computer and without root.

1. Install **Shizuku** from the Play Store (🔑 *Get Shizuku* opens it).
2. Turn on developer options: Settings › About phone › Software information,
   tap *Build number* seven times.
3. Connect to Wi-Fi (wireless debugging needs it).
4. Open Shizuku, tap *Start via Wireless debugging* › *Pairing*, and follow it:
   in Settings › Developer options › Wireless debugging, tap *Pair device with
   pairing code* and type the code into Shizuku's notification. Then tap *Start*.
5. In the floater: Tools › 🔑 *Allow Shizuku*, and allow Pointella.

After a phone restart Shizuku stops: open it and tap *Start* again (Wireless
debugging must be on). Pairing is only once.

Optional, for 🔄 Restart: in Settings › Google › All services › Play Games ›
*Sign in account*, set the default to *Ask each time*. Then every start of a
game asks for the account.

## If Switch account opens the wrong screen

Google gives Play Games' account screen no public address, so the app looks
for it inside Play services (and remembers the one that opened). If it can't
find it, Android's Settings opens: go Google › All services › Play Games ›
Sign in account › *Change the account by game*. Logcat tag `PointellaTools`
lists the screens it found.
