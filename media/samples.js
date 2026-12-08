// Sample media for the test pages. Data only. Where each file comes from and
// its license: media/LICENSE.md.
//
// vocals (optional): the singing voice alone, same length as the song. Lip
// sync follows it while the full song plays. Make one on test-lipsync.html:
// Sample song, Split voice, Save voice, then put the file here and name it.

// Paths are resolved here, so they work from pages in any folder.
const here = (name) => new URL(name, import.meta.url).href;

export const SAMPLES = [
  {
    file: here('drunkards-special-coley-jones-1929.mp3'),
    vocals: here('drunkards-special-coley-jones-1929-voice.mp3'),
    title: "Drunkard's Special",
    artist: 'Coley Jones',
    year: 1929,
    about: 'Voice and guitar, recorded in Dallas, 6 December 1929 (Columbia 14489-D)',
  },
];
