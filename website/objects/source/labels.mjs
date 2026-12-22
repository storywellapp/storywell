// Draws the labels, tape, tickets and signs in labels.html as pictures for the 3D objects.
// Needs playwright. Run it from this folder, with the fonts in work/hand and the photographs in work/big.
import fs from 'node:fs';
import qg from 'qrcode-generator';
import { chromium } from 'playwright';
fs.mkdirSync('work/tex', { recursive: true });
const q = qg(0, 'M'); q.addData('https://demo.storywell.app/m/millgate'); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; const svg = `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path d="${d}" fill="#16193b"/></svg>`; fs.writeFileSync('work/tex/qr.svg', svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'));
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1200 } }); await p.goto('file://' + process.cwd() + '/labels.html'); await p.evaluate(s => { document.querySelector('.q').innerHTML = s; }, svg); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
for (const id of await p.$$eval('.t', e => e.map(x => x.id))) await (await p.$('#' + id)).screenshot({ path: `work/tex/${id}.png`, omitBackground: true }); await b.close();
