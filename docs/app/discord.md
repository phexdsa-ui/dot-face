# Discord in the floater

Hold the face, then tap 💬 **Discord**. It works from Discord's own
notifications, because Discord has no remote control for its Android app.

## What it does

- **Voice buttons**: the buttons on Discord's "connected to voice" notification
  (for example Mute and Disconnect) appear in the ring. An incoming call's
  Answer and Decline appear too. A small badge on the face shows 🎧 when you
  are in voice and 🔇 when you are muted.
- **Messages**: a new message peeks at the bottom of the face for a few
  seconds. 📨 Messages lists the latest ones. Tap one to send a quick reply,
  type an answer (✍️ Type), open it in Discord (👀) or clear it (🗑️).
- **Posts**: 📣 sends a fixed message, such as "@everyone call to arms", to one
  channel through its webhook. ✍️ Write sends a typed one.

## Setup (💬 Discord › Setup)

1. **Notification access**: tap *Allow notification access* and switch
   Pointella on. If Android greys it out or says "Restricted setting" (it does
   that for apps installed outside the Play Store), tap *App info*, then ⋮ at the
   top right › *Allow restricted settings*, and try again.
2. **Channel webhook**: in Discord, open the channel's *Edit channel* ›
   *Integrations* › *Webhooks* › *New webhook* › *Copy webhook URL*, and paste it.
   *Send a test post* checks it. Posts show under the webhook's name and picture.
3. **Quick posts**: one per line, `button name | message`. `@everyone` and
   `@here` ping.
4. **Quick replies**: one per line.

## Not working?

*Save what Discord shows now* writes `Download/pointella-discord.txt`: every
Discord notification and its buttons. Send it over so the buttons can be matched
to what your Discord version shows.

Not possible this way: push-to-talk, and seeing who is talking. Those need a
Discord bot in your server (later).

# Game mode

Switcher › 🎯 **Game mode** makes the menu focus on one game: the one you picked
with 🎮, or else the one under the floater. From then on, holding the face opens
that game's ring:

- **The game**: tap it to pick another game.
- **👤 Accounts**: only the accounts this game uses. In there, ✏️ **Which**
  marks them: tap an account to take it out of this game or add it back.
- **🔄 Restart**, as in the Switcher.
- **💬 Discord**: as above, but the posts go to this game's own channel if it
  has a webhook of its own (Setup). Otherwise they go to the main channel.
- **⌨️ Say**: tap the game's chat box first, then a text. Pointella pastes it
  in through Shizuku and presses Enter (switch Enter off in Setup if your game
  sends on its own button).
- **🛠️ Setup**: this game's Say texts, its webhook and posts, and Discord access.
- **☰ Full menu**: every group, until the menu closes. 🎯 goes back.
- **⏏️ Leave**: game mode off.
