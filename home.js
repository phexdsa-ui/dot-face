// What the start page (index.html) shows above the tests. Data only.
//
// FEATURED: the big cards at the top. kind 'apk' is a download, kind 'page'
//   opens a page inside the start page, fullscreen, kind 'video' plays a
//   video in the card (muted, looping; a tap opens it with sound controls).
// NEWS: recent changes, newest first. Add new entries at the TOP. The start
//   page shows the first NEWS_SHOWN and folds the rest away.
//   date: 'YYYY-MM-DD', text: one line, page: optional page it is about,
//   pr: optional pull request number.
//
// The test pages and the visual cards come from tests.js.

export const REPO = 'https://github.com/phexdsa-ui/pointella';

export const FEATURED = [
  {
    kind: 'video',
    title: 'See it on a phone',
    about: 'A minute with the singer and the floating face: the ring menu, moods, colours, the music library.',
    video: 'media/demo/dot-face-demo.mp4',
    poster: 'media/demo/dot-face-demo.jpg',
  },
  {
    kind: 'apk',
    title: 'Floating face for Android',
    about: 'The dot face floats over your other apps. Tap, flick and hold it for the menu.',
    // GitHub release with the build from main (tag "app"; branch builds are
    // "preview-<branch>"). The card links the first that exists.
    releases: ['app'],
    asset: 'pointella.apk',
    note: 'Android 8 or newer. Allow installing from your browser when the phone asks.',
  },
  {
    kind: 'page',
    title: 'Mini games',
    about: 'Catch, Memory, Sculpt, Copy me, Sing-off, Pool and Herd Guard, each with its own page and leaderboard.',
    file: 'games/index.html',
    card: 'thumbs/games.jpg',
  },
  {
    kind: 'page',
    title: 'Sing along',
    about: 'Your face drives the head, the song drives the mouth. Throw it around too.',
    file: 'tests/test-sing.html',
    card: 'thumbs/sing.jpg',
  },
];

export const NEWS_SHOWN = 6;

export const NEWS = [
  // ---- newest first: add new entries here ----
  { date: '2026-12-09', text: 'Game mode: the floater\'s menu focuses on one game, with its own accounts, Discord channel and texts to say in the game\'s chat.' },
  { date: '2026-12-09', text: 'Discord in the floater: mute or leave voice, see and answer new messages, and post a call to arms to your server without leaving the game.' },
  { date: '2026-12-09', text: 'Mini games in the browser: a games hub with every game on its own page, and its best score.', page: 'games/index.html' },
  { date: '2026-12-08', text: 'More faces: pick Neutral, Male, Female, Elder or your own face in the floater\'s You ring and the singer\'s You sheet.', page: 'tests/test-faces.html' },
  { date: '2026-12-08', text: 'A demo video on the start page: the singer and the floating face on a phone.' },
  { date: '2026-12-08', text: 'Listen along: the floating face sings with what other apps play, like Spotify. Pick a light filter, an AI filter or both to take the voice out of the song.' },
  { date: '2026-12-08', text: 'New start page: a menu on top, featured cards, news, visuals and tests. Pages open fullscreen inside it.' },
  { date: '2026-12-08', text: 'Floating face app for Android: the face over your other apps, with a ring menu, your own face and singing.', pr: 32 },
  { date: '2026-12-08', text: 'Throw the face: longer, easier throws, and an upset face follows your finger.', page: 'tests/test-impact.html', pr: 33 },
  { date: '2026-12-08', text: 'Throw the face: parts wobble, dent and spark, and the face shows how it feels.', page: 'tests/test-impact.html', pr: 28 },
  { date: '2026-12-07', text: 'Sing along: a dark view with your own picture or video behind the face.', page: 'tests/test-sing.html', pr: 23 },
  { date: '2026-12-07', text: 'Sing along: the new icon menu with hot switches, sheets and sliders.', page: 'tests/test-sing.html', pr: 21 },
  { date: '2026-12-07', text: 'Person face: the dots take a person\'s colours and shape from one camera picture.', page: 'tests/test-person.html', pr: 18 },
  { date: '2026-12-07', text: 'A fullscreen button and a background picture or video on every live page.', pr: 17 },
  { date: '2026-12-07', text: 'Sample song with a pre-split voice track, so the mouth follows the singer, not the band.', page: 'tests/test-lipsync.html', pr: 14 },
  { date: '2026-12-07', text: 'Camera view: small, mask over your real face, or face only.', page: 'tests/test-sing.html', pr: 9 },
  { date: '2026-12-07', text: 'Lip sync to music, and the webcam driving the face with MediaPipe.', page: 'tests/test-facetrack.html', pr: 1 },
];
