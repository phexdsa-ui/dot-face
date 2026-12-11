# IG event helper (Android app, Infinite Galaxy)

Runs an alliance event's signups and orders for you: the four group chats in
the game, the event sheet, and the orders posted back. Open it from game mode
while Infinite Galaxy is the game: tap the face until **More**, then 📋 **Event**.

| Step | What happens |
| --- | --- |
| 1 When | Pick the event's date and time. The four thread names follow from it: `SS_Active_1300_03Sep`, `SS_Passive_1300_03Sep`, `SS_Active_Assignment_1300_03Sep`, `SS_Passive_Assignment_1300_03Sep`. |
| 2 Create threads | In the game: Alliance, the group icon at the bottom left of the Alliance Wall, the topic typed in, all members ticked, Confirm Create. Four times. |
| 3 Read signups | Opens the two signup threads (Mail › Commander), scrolls through them, and copies every name and post with the game's own long-press Copy, so names in any script come out exact. Back on the event page you check them. |
| 4 Copy and fill | Copies the newest event sheet in the events folder under the new date and time, clears its signups, and fills Player Base: E = active name, F = the post as written, H = passive names in pulled-number order. |
| 5 Post orders | Once the sheet has placed everyone: reads the Orders tab (column A active, B passive, one cell per post) and posts each cell into the matching Assignment thread. |

Every step that touches the game or the sheet asks first. While the app works
in the game, the face hides and a small pill at the top left says what it is
doing: **tap the pill to stop**. Don't touch the game until it is done.

## The review list

Players write what they like, so each post is checked against the format:

- `92!`, `97m`, `124м!`, `55,5!`, `210m! (2x)`, `67`: fine as they are.
  `!` = reliable, `(2x)` = two accounts.
- Anything else is yellow (**needs you**). It still goes to the sheet as
  written, so edit it or leave it out (✕, and ↩ to bring it back).
- **2 accounts**: ＋ 2nd account adds a row under it; type the second name.
- **twice**: the same player posted again. The later post counts, the earlier
  one is greyed.
- **same number** (passive) and **check value** (far from everyone else's
  power): look at them, they are often typos.

## One-time setup: the sheet script

The page talks to a small Google Apps Script in **your** Drive (the one that
keeps the event sheets). It works on sheets other officers own too, as long as
they are in the folder and shared with you.

1. Put all event sheets in one Drive folder (for example *IG events*). Open the
   folder; its id is the last part of the address
   (`drive.google.com/drive/folders/<id>`).
2. Go to [script.google.com](https://script.google.com), **New project**.
   Replace the code with the contents of
   [ig/sheet-script.gs](../../ig/sheet-script.gs) and save.
3. Project Settings (⚙️) › **Script properties** › add:
   - `FOLDER` = the folder id from step 1
   - `KEY` = a long random password you make up (the app sends it with every call)
4. **Deploy › New deployment** › type *Web app*: Execute as **Me**, Who has
   access **Anyone**. Allow the Drive and Sheets access it asks for. Copy the
   web app address (`https://script.google.com/macros/s/…/exec`).
5. In the event page, under 🛠️ Sheet script, paste the address and the key,
   tap Save.

"Anyone" means anyone with the address *and* the key; without the key the
script does nothing. After changing the code, use Deploy › Manage deployments
› Edit › New version, so the address stays the same.

## Also needed

- **Shizuku** running, as for the Switcher (see
  [tools-switch-account.md](tools-switch-account.md)): the app taps, swipes and
  reads the screen through it.
- The game in **English**: the app finds buttons (Mail, Alliance, Commander,
  Confirm Create, Send) by their words on screen, so any phone size works.
- Text reading is Google's on-device ML Kit; the first use may download its
  small model through Play services.

## What only the phone shows

These parts were written from screenshots and need a real run to confirm:
finding the group icon on the Alliance Wall, the long-press Copy pop-up,
reading the copied text back (the app briefly takes focus for that), pasting
and sending in the chat box, and how long a single post may be.
