// Renders the five heads for the launcher icon from tests/test-faces.html (serve the repo on :8767 first).
// Then: python3 android/tools/launcher-icon/compose.py (writes /tmp/ic/icon1024.png; resize into res/mipmap-*/ic_launcher.png).
const { chromium } = require('playwright');
const shots = {
  tl: 'face=female&mood=joy&yaw=0.55&set=headPitch:0.35,gazeX:0.8,gazeY:-0.6',
  tr: 'face=male&mood=joy&yaw=-0.55&set=headPitch:0.35,gazeX:-0.8,gazeY:-0.6',
  bl: 'face=elder&mood=joy&yaw=0.55&set=headPitch:-0.3,gazeX:0.8,gazeY:0.6',
  br: 'face=neutral&mood=surprise&yaw=-0.55&set=headPitch:-0.3,gazeX:-0.8,gazeY:0.6',
  c:  'face=neutral&mood=joy',
};
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  for (const [name, q] of Object.entries(shots)) {
    const p = await b.newPage({ viewport: { width: 720, height: 720 } });
    await p.goto(`http://localhost:8767/tests/test-faces.html?${q}&dots=250000`); await p.waitForTimeout(7000);
    await p.addStyleTag({content:'body > *:not(canvas){display:none !important}'}); await p.waitForTimeout(300);
    await p.screenshot({ path: `/tmp/ic/${name}.png` }); await p.close();
  }
  await b.close(); })();
