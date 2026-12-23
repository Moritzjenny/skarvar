// Zwei Bilder für die Seite, beide aus dem Spiel selbst. Neu rechnen nach jeder grösseren Änderung am Lager, am Morgenlicht oder an den Leuten:
//   node kunst/startbild.mjs [Ordner]      ohne Ordner nach web/
// start.webp     steht sofort hinter der Startseite, während Wald und Modelle laden. Danach blendet das lebende Bild darüber, erst dort steht die eigene Figur
// vorschau.jpg   erscheint, wenn jemand den Link verschickt: Zwei tragen im Morgenlicht einen Balken
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { baueWeb } from '../scripts/bau.mjs';
import { bediene } from '../scripts/dev.mjs';

const AUS = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../web/', import.meta.url)), WEB = mkdtempSync(join(tmpdir(), 'skarvar-start-'));
await baueWeb({ nach: WEB });
const server = await bediene({ port: 0, web: WEB, log: () => {} });
const b = await chromium.launch({ channel: 'chromium', headless: true, args: ['--mute-audio', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-gpu'] });
const oeffne = async (width, height, wie) => {
  const s = await b.newPage({ viewport: { width, height } }); await s.goto(`http://127.0.0.1:${server.port}/${wie}`); await s.waitForFunction(() => globalThis.S?.da && document.querySelector('#bild.da'), null, { timeout: 60000 });
  await s.evaluate(() => { const B = S.bild; B.passeAn = () => {}; B.guete.klein = B.guete.fein = B.wald.fein = 1; B.nach.an.strahlen = true; B.groesse(); }); return s;      // immer in voller Schärfe, auch wenn der Rechner gerade viel zu tun hat
};

/** Der Browser packt das Bild gleich selbst */
async function speichere(s, name, typ, guete) {
  const png = (await s.screenshot()).toString('base64');
  const fertig = await s.evaluate(async ([p, typ, guete]) => {
    const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${p}`)).blob()), c = document.createElement('canvas');
    c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0);
    return c.toDataURL(typ, guete).split(',')[1];
  }, [png, typ, guete]);
  const d = Buffer.from(fertig, 'base64'); writeFileSync(join(AUS, name), d); console.log(`${name}: ${Math.round(d.length / 1024)} KB`);
}

const start = await oeffne(1600, 900, '?probe&allein');      // allein und zwei gehen auf dem eigenen Rechner ohne Anmelden
await start.addStyleTag({ content: '#start{display:none} #bild{transition:none}' });
await start.evaluate(() => { const B = S.bild, alt = B.zeichne; B.zeichne = (z, o) => alt.call(B, z, { ...o, versteckt: 'ich' }); });      // sonst sähe man beim Laden zuerst eine fremde Figur
await start.waitForTimeout(1500);
await speichere(start, 'start.webp', 'image/webp', 0.74); await start.close();

const spiel = await oeffne(1200, 630, '?probe&zwei&wald=7');
await spiel.click('#spielen'); await spiel.waitForFunction(() => S.lage === 'erwachen' && S.seit > 1.7, null, { timeout: 60000 }); await spiel.keyboard.press('KeyE'); await spiel.waitForFunction(() => S.lage === 'spiel' && S.schwarz < 0.02, null, { timeout: 60000 });
await spiel.evaluate(() => {
  const titel = document.querySelector('#start h1 svg').cloneNode(true); titel.style.cssText = 'position: fixed; left: 56px; top: 52px; width: 440px; z-index: 9; fill: none; stroke: #f6ead4; stroke-width: 2.5; stroke-linecap: square; filter: drop-shadow(0 2px 12px rgba(20, 10, 5, .55))'; document.body.append(titel);
  const W = S.netz.welt, z = W.z, hoch = W.gel.hoehe, Q = Math.SQRT1_2, w = 1.75, x = -1.5, y = 8.4, weit = 1.3, wo = (id, x, y, w) => W.pose(id, { x, z: y, y: hoch(x, y), w, g: 1 }), an = (id, k) => wo(id, x + Math.sin(w) * k, y + Math.cos(w) * k, w);
  z.uhr = 612; Object.assign(z.dach, { balken: 3, aeste: 6 }); Object.assign(z.feuer, { an: true, rest: 60, holz: 3 });
  Object.assign(z.spieler.b, { farbe: 0, aussehen: null }); W.dazu('c', '', { farbe: 1 });      // zwei der vier Vorschläge aus src/bild/figur.js
  const q = [Q * Math.cos(w / 2), Q * Math.sin(w / 2), -Q * Math.sin(w / 2), Q * Math.cos(w / 2)], hier = { x, y: hoch(x, y) + 0.35, z: y }; W.ph.stamm('vorschau', 3.2, 0.17, [hier.x, hier.y, hier.z], q); z.stuecke.vorschau = { art: 'balken', l: 3.2, r: 0.17, ...hier, q, los: z.t, griff: {} }; W.neu();
  an('b', weit); an('c', -weit); setTimeout(() => { for (const [vorn, hinten] of [['a', 'b'], ['b', 'a']]) { W.tun('b', { a: 'greifen', ziel: 'vorschau', ende: vorn }); W.tun('c', { a: 'greifen', ziel: 'vorschau', ende: hinten }); } let k = 0; setInterval(() => { k += 0.024; an('b', weit + k); an('c', k - weit); }, 16); }, 700);      // zuerst drehen, dann packen: So stehen beide auf derselben Seite
  const d = 5, kw = 2.9, p = { x: x + Math.sin(w) * 1.9 - Math.sin(kw) * d, z: y + Math.cos(w) * 1.9 - Math.cos(kw) * d }; wo('a', p.x, p.z, kw); Object.assign(S.ich, p, { y: hoch(p.x, p.z), w: kw }); Object.assign(S.steuer, { kw, kp: -0.11, hin: null });
});
await spiel.addStyleTag({ content: '#hud, #text { display: none !important; }' });
await spiel.waitForTimeout(2400);
await speichere(spiel, 'vorschau.jpg', 'image/jpeg', 0.84);
await b.close(); rmSync(WEB, { recursive: true, force: true }); process.exit(0);
