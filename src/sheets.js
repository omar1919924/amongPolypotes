// K3: the printable sheets (badges, mission QR codes) as one self-contained HTML page each.
// Used by the host page ("Print badges", "Print mission codes") and by the npm scripts
// (`npm run badges`, `npm run missions-qr`), so both print exactly the same thing.
// The QR codes hold the secret tokens: only hand these pages to someone who typed the host code.

import { getBadges } from './badges.js';
import { getMissionCodes } from './missionCodes.js';
import { findMission } from './missionCatalog.js';
import { makeQrSvg } from './qr.js';

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// The token is only inside the QR, never printed as text, so nobody can copy it without scanning the badge.
export async function badgeSheetHtml() {
  const badges = getBadges();
  const cards = await Promise.all(
    badges.map(
      async ({ number, token }) => `
    <div class="card">
      <div class="info">
        <div class="game">amongPolypotes</div>
        <div class="label">Badge</div>
        <div class="number">#${number}</div>
      </div>
      <div class="qr">${await makeQrSvg(token)}</div>
    </div>`,
    ),
  );
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>amongPolypotes — badges</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
  .sheet { display: grid; grid-template-columns: repeat(2, 90mm); gap: 6mm; justify-content: center; }
  .card {
    width: 90mm; height: 62mm; box-sizing: border-box;
    border: 1px dashed #888; /* cutting guide */
    display: flex; align-items: center; justify-content: space-between;
    padding: 4mm; break-inside: avoid;
  }
  .info { display: flex; flex-direction: column; justify-content: center; }
  .game { font-size: 9pt; letter-spacing: 0.5pt; }
  .label { font-size: 11pt; margin-top: 4mm; }
  .number { font-size: 44pt; font-weight: bold; line-height: 1; }
  .qr svg { width: 50mm; height: 50mm; display: block; }
  @media screen { body { padding: 10mm; background: #eee; } .card { background: #fff; } }
</style>
</head>
<body>
<div class="sheet">${cards.join('')}
</div>
</body>
</html>
`;
  return { html, count: badges.length };
}

// One card per mission that still exists in missions/list.js: major, title, room, QR.
export async function missionSheetHtml() {
  const cards = await Promise.all(
    getMissionCodes()
      .map((c) => ({ ...c, mission: findMission(c.id) }))
      .filter((c) => c.mission)
      .map(
        async ({ token, mission, location }) => `
    <div class="card">
      <div class="major">${escape(mission.major)}</div>
      <div class="title">${escape(mission.title)}</div>
      <div class="where">Location: ${escape(location)}</div>
      <div class="qr">${await makeQrSvg(token)}</div>
      <div class="footer">amongPolypotes · scan with the game</div>
    </div>`,
      ),
  );
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>amongPolypotes — mission QR codes</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
  .sheet { display: grid; grid-template-columns: repeat(2, 90mm); gap: 6mm; justify-content: center; }
  .card {
    width: 90mm; height: 125mm; box-sizing: border-box;
    border: 1px dashed #888; /* cutting guide */
    display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    padding: 5mm; text-align: center; break-inside: avoid;
  }
  .major { font-size: 11pt; text-transform: uppercase; letter-spacing: 1pt; }
  .title { font-size: 17pt; font-weight: bold; line-height: 1.15; }
  .where { font-size: 12pt; border: 1px solid #000; padding: 1mm 3mm; }
  .qr svg { width: 70mm; height: 70mm; display: block; }
  .footer { font-size: 8pt; color: #444; }
  @media screen { body { padding: 10mm; background: #eee; } .card { background: #fff; } }
</style>
</head>
<body>
<div class="sheet">${cards.join('')}
</div>
</body>
</html>
`;
  return { html, count: cards.length };
}
