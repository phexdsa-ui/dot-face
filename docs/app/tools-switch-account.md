# Tools › Switch account (Android app)

Switch the Google Play Games account of a game without closing it by hand.
Hold the face, tap 🧰 Tools.

| Button | What it does |
| --- | --- |
| 🎮 (the game) | The game it works on: the app under the floater, or tap to pick one. |
| 🔄 Restart (hold 1 s) | Closes the game and starts it again. With Play Games set to *Ask each time*, it asks which account. |
| 👤 Switch account (hold 1 s) | Closes the game and opens Play Games' *Sign in account* screen. Change the account for the game, go back, and the game starts again by itself. |
| 🔑 Shizuku | Shows whether Shizuku is ready, and takes the next setup step. |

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
