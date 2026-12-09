// How the start page's Run reads a test page's error box (test-errors.js).
// Checked by tests/test-runner.html.
//
//   realErrors(boxText, outText) -> the box's text, or '' when the box only
//     says the page loaded slowly (the stall watch, no real error in it) and
//     the page has written its own summary to #out since: then the summary
//     decides, not the slow load.

const STALL_ONLY = /^(The page is still loading after \d+ s\. Checking its files\.\.\.|\.\.\.it has finished loading since, so it was only slow\.)$/;
const SUMMARY = /\d+ checks?, (all passed|\d+ FAILED)|of \d+ checks FAILED|no problems|load on the first try/i;

export function realErrors(box, out) {
  const said = box.split('\n').slice(1).map((l) => l.trim()).filter(Boolean);
  if (said.length && said.every((l) => STALL_ONLY.test(l)) && SUMMARY.test(out)) return '';
  return box;
}
