// The list of test pages shown by index.html. Data only.
//
// Adding a test page: put its entry at the TOP of TESTS. The index shows the
// first NEWEST entries at the top under "Newest", and every entry under its
// group in list order, so new pages come first there too. A new group: add
// it to GROUPS, in the order it should appear.
//
// For "Run" on the index to judge a page, give it <pre id="out"> and end with
// a line like "12 checks, all passed" or "no problems"; a failed check is a
// line starting with "FAIL". Pages without that are shown as "to look at".
//
// file:  the page, in tests/ (path from index.html)
// title: a short name
// group: one of GROUPS below
// about: one line on what it shows or checks
// limit: optional, ms the index's Run waits for the page (default 20000); for
//        long pages that play the app with simulated touches.
// card:  optional picture (in thumbs/, square, about 360 px): the page then
//        also gets a card at the top of the index. For pages you play with,
//        like the plugins. Cards follow list order, so new ones come first.

export const GROUPS = [
  { id: 'plugins', label: 'Plugins', about: 'What drives the face: expressions, webcam, music' },
  { id: 'dots', label: 'Dots', about: 'The dot field: life cycle, physics, actions' },
  { id: 'rig', label: 'Face rig', about: 'Parameters moving the face' },
  { id: 'regions', label: 'Face map', about: 'Where on the face dots go' },
  { id: 'render', label: 'Rendering', about: 'Camera, shaders, drawing' },
  { id: 'core', label: 'Core and housekeeping', about: 'Frame loop, plugins, files' },
];

export const NEWEST = 3; // how many of the first entries are shown under "Newest"

export const TESTS = [
  // ---- newest first: add new pages here ----
  { file: 'tests/test-ring-close.html', title: 'Ring Close', group: 'core', about: 'The floater\'s ✕ Close as in the app: a tap closes the menu, held 1 s quits, slid off nothing; every group\'s ring and game mode\'s ring keep one', limit: 60000 },
  { file: 'tests/test-ig-event.html', title: 'IG event helper', group: 'core', about: 'Infinite Galaxy events: thread names, signup posts as players write them, the review list (2nd account, leave out, later post wins), Copy and fill and Post orders through a fake app, the sheet script with fake Google services, More › Event only for IG', limit: 60000 },
  { file: 'tests/test-catch-flick.html', title: 'Face catch flick', group: 'plugins', about: 'Face catch\'s flick up to kick: a short quick flick counts, also after resting or steering in the same touch, and fires before the finger lifts; slow drags and sideways swipes do not; a flick too early says when the kick is ready', limit: 30000 },
  { file: 'tests/test-singer-ring.html', title: 'Singer ring', group: 'core', about: 'The singer over apps, big: halo, six discs on one ring, the face live inside (tap, Mood), Full, Small, Music, Mic, Close (tap folds, held quits, also in Mood); the song card plays, skips and jumps; the small face takes taps and throws', limit: 60000 },
  { file: 'tests/test-watchdog.html', title: 'Crash watchdog', group: 'core', about: 'The floater\'s heartbeat to the app (a stuck page goes quiet), Settings › Report saves the crash log, a crash from the last run told in the red bubble; the app\'s side is WatchdogTest and CrashLogTest', limit: 40000 },
  { file: 'tests/test-page-errors.html', title: 'Error bubble', group: 'core', about: 'Errors on the floater as Pointella\'s red speech bubble with details; a slow page loses the red box once loaded; errors go to the app; calls from the app before the page is there do nothing', limit: 40000 },
  { file: 'tests/test-spot.html', title: 'Game mode spot', group: 'core', about: 'Game mode\'s fixed spot: the face looks back to it after a drag, lifted when held, locked in with a squeeze and a nod; random colours on the dots; the see-through marker at the spot (ghost.html)', limit: 40000 },
  { file: 'tests/test-brand.html', title: 'Brand design', group: 'core', about: 'ui/brand.css and ui/brand.js agree; text contrast on every night surface; Fredoka and Bungee load; discs, pills, switch, toast, teach pill, bubble, panel and Setup row come out as docs/brand.md says; the start page, speech bubble and floater wear it', limit: 40000 },
  { file: 'tests/test-gamemode.html', title: 'Game mode', group: 'core', about: 'Game mode\'s quick list with a fake app: the face stays put, rows beside it, taps cycle Switch, Say, Discord, More with colour and circle; auto game mode on and off (not during a switch); taught accounts with avatars, Teach and Forget', limit: 200000 },
  { file: 'tests/test-update.html', title: 'Update bubble', group: 'core', about: 'A newer build: the floater says so in a speech bubble; a tap updates (fake app), × skips that build, the menu holds it back', limit: 40000 },
  { file: 'tests/test-switcher.html', title: 'Game switcher', group: 'core', about: 'The floater\'s Switcher with a fake app: accounts and game list read once (Read again), no reads on menu open with a game picked, account pages, long press, slide off, kept game; Setup\'s feature switches', limit: 150000 },
  { file: 'tests/test-sculpt.html', title: 'Sculpt editing', group: 'plugins', about: 'Dot sculpt: ↶ undo one step at a time, group select (neighbours follow softly), the dark surface grows with a point pulled out', limit: 60000 },
  { file: 'tests/test-pool.html', title: 'Pool', group: 'plugins', about: 'Pool turning with the phone: rack along the long side, a turn keeps every ball in place, back and forth; the two players\' turn tag and name; no power bar', limit: 40000 },
  { file: 'tests/test-runner.html', title: 'Test runner', group: 'core', about: 'How Run judges a page: a slow load is not an error once the page has its summary' },
  { file: 'tests/test-profiler.html', title: 'Monitor', group: 'core', about: 'Frame profiler and the on-screen monitor: fps, time per plugin, memory, the app\'s CPU; the report it saves' },
  { file: 'tests/test-floater.html', title: 'Floater menu', group: 'core', about: 'The floater\'s ring menu tapped through, in a browser and with a fake Android app', limit: 120000 },
  { file: 'tests/test-games.html', title: 'Mini-games', group: 'plugins', about: 'Every mini-game started, played with simulated touches and left; leaderboards', limit: 120000 },
  { file: 'tests/test-faces.html', title: 'Built-in faces', group: 'plugins', about: 'Switch the face between neutral, male, female and elder; your own face goes over any of them' },
  { file: 'tests/test-listen.html', title: 'Listen along', group: 'plugins', about: 'The mouth follows what other apps play, with the voice split off live; try it on a browser tab' },
  { file: 'tests/test-library.html', title: 'Music library', group: 'plugins', about: 'Free music, a cappella vocals, archive and phone songs for the singer; credits in a speech bubble' },
  { file: 'tests/test-impact.html', title: 'Throw the face', group: 'plugins', about: 'A fast drag throws the head: it spins, dents, sparks, wobbles and reacts, then springs back', card: 'thumbs/impact.jpg' },
  { file: 'tests/test-menu.html', title: 'Live menu', group: 'core', about: 'The icon menu of the live pages: switches, sheets, bars' },
  { file: 'tests/test-person.html', title: 'Person face', group: 'plugins', about: 'The dots take a person\'s colours and shape from one camera picture' },
  { file: 'tests/test-sing.html', title: 'Sing along', group: 'plugins', about: 'Webcam and music together: your face drives the head, the song drives the mouth', card: 'thumbs/sing.jpg' },
  { file: 'tests/test-lipsync.html', title: 'Lip sync', group: 'plugins', about: 'The mouth sings along with music; demo singer and music file picker', card: 'thumbs/lipsync.jpg' },
  { file: 'tests/test-facetrack.html', title: 'Face tracking', group: 'plugins', about: 'Your webcam drives the face (MediaPipe); calibrate and mirror', card: 'thumbs/facetrack.jpg' },

  // ---- earlier pages ----
  { file: 'tests/test-expression.html', title: 'Expressions', group: 'plugins', about: 'Blends between presets, mixes and the mood pad', card: 'thumbs/expression.jpg' },
  { file: 'tests/test-presets.html', title: 'Presets', group: 'plugins', about: 'Each expression preset on the face', card: 'thumbs/presets.jpg' },

  { file: 'tests/test-field.html', title: 'Dot field', group: 'dots', about: 'The whole field live, with sliders' },
  { file: 'tests/test-lifecycle.html', title: 'Life cycle', group: 'dots', about: 'Dots assemble, hold, leave and come back' },
  { file: 'tests/test-physics.html', title: 'Physics', group: 'dots', about: 'Springs, damping and free flight' },
  { file: 'tests/test-actions.html', title: 'Actions', group: 'dots', about: 'Kick, release and the other dot actions' },

  { file: 'tests/test-rig.html', title: 'Rig', group: 'rig', about: 'Every parameter on the bound face' },
  { file: 'tests/test-pose.html', title: 'Pose rules', group: 'rig', about: 'How conflicting parameters give way to each other' },
  { file: 'tests/test-params.html', title: 'Parameters', group: 'rig', about: 'The parameter schema and layers' },
  { file: 'tests/test-jaw.html', title: 'Jaw', group: 'rig', about: 'Jaw opening and what follows it' },
  { file: 'tests/test-mouth.html', title: 'Mouth', group: 'rig', about: 'Smile, wide, round, press, upper lip' },
  { file: 'tests/test-eyes.html', title: 'Eyes', group: 'rig', about: 'Close, widen, squint and gaze' },
  { file: 'tests/test-brows.html', title: 'Brows', group: 'rig', about: 'Raise, inner up and furrow' },
  { file: 'tests/test-midface.html', title: 'Nose and cheeks', group: 'rig', about: 'Nose wrinkle and cheek raise' },
  { file: 'tests/test-head.html', title: 'Head', group: 'rig', about: 'Head shape and its landmarks' },
  { file: 'tests/test-surface.html', title: 'Surface', group: 'rig', about: 'The head surface and its relief' },

  { file: 'tests/test-sampler.html', title: 'Sampler', group: 'regions', about: 'Where new dots are placed' },
  { file: 'tests/test-density.html', title: 'Density', group: 'regions', about: 'How densely each part of the map is filled' },
  { file: 'tests/test-masks.html', title: 'Masks', group: 'regions', about: 'Region masks on the face map' },
  { file: 'tests/test-curves.html', title: 'Curves', group: 'regions', about: 'Feature curves: lips, lids, brows, jawline' },
  { file: 'tests/test-layout.html', title: 'Layout', group: 'regions', about: 'Where the features sit on the map' },
  { file: 'tests/test-shapes.html', title: 'Shapes', group: 'regions', about: 'The shape helpers the map is built from' },

  { file: 'tests/test-renderer.html', title: 'Renderer', group: 'render', about: 'Dots drawn with WebGL2' },
  { file: 'tests/test-shaders.html', title: 'Shaders', group: 'render', about: 'Shader compile and point sizes on this device' },
  { file: 'tests/test-camera.html', title: 'Camera', group: 'render', about: 'Orbit, zoom and fit' },

  { file: 'tests/test-core.html', title: 'Core', group: 'core', about: 'Frame loop, plugins, events and layers' },
  { file: 'tests/test-files.html', title: 'Files', group: 'core', about: 'Every source file loads' },
];
