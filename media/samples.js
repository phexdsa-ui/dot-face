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
    page: 'https://www.openmusicarchive.org/',
    licence: 'Public domain (UK and EU; US from 2030, see media/LICENSE.md)',
  },
  {
    file: here('library/anonymous-choir-cantate-domino.mp3'),
    title: 'Cantate Domino',
    artist: 'Anonymous Choir',
    year: 2009,
    about: "Giovanni Croce's motet, sung by a small choir; public domain",
    page: 'https://freemusicarchive.org/music/Anonymous_Choir',
    licence: 'https://creativecommons.org/publicdomain/mark/1.0/',
  },
  {
    file: here('library/frederic-lardon-laura-palmee-dans-la-tristesse.mp3'),
    title: "Dans la tristesse du regard de l'enfant qui a fait tomber sa glace par terre",
    artist: 'Frederic Lardon feat. Laura Palmée',
    year: 2018,
    about: 'From "Jazz à la cool pour les vacances dans le déni de la chaleur de l\'été"; CC0',
    page: 'https://citizen-dj.labs.loc.gov/items/loc-fma/fma-178774/',
    licence: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
];
