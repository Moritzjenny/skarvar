// Prüft die gebauten Pakete so, wie sie später laufen: der Server als eine Datei in einem leeren Ordner, ohne node_modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import WebSocket from 'ws';
import { baueServer, baueWeb } from '../scripts/bau.mjs';
import { VERSION } from '../src/gemeinsam/daten.js';
const HIER = resolve(import.meta.dirname, '..'), ordner = (t) => { const o = mkdtempSync(join(tmpdir(), 'skarvar-bau-')); t.after(() => rmSync(o, { recursive: true, force: true })); return o; };
const freierPort = async () => { const s = createServer().listen(0, '127.0.0.1'); await once(s, 'listening'); const { port } = s.address(); s.close(); await once(s, 'close'); return port; };

test('Der gebaute Server läuft allein in einem leeren Ordner und hört sauber auf', async (t) => {
  const o = ordner(t), datei = await baueServer({ nach: o }), port = await freierPort(), p = spawn(process.execPath, [datei], { cwd: o, env: { PATH: process.env.PATH, SKARVAR_PORT: port, SKARVAR_HOST: '0.0.0.0', NODE_ENV: 'production' } }); t.after(() => p.kill('SIGKILL')); let text = ''; p.stdout.on('data', (d) => { text += d; }); p.stderr.on('data', (d) => { text += d; });
  assert.deepEqual(readdirSync(o), ['skarvar-server.mjs']); for (let i = 0; i < 100 && !text.includes('Port'); i++) await new Promise((f) => setTimeout(f, 50)); assert.match(text, new RegExp(`Skarvar ${VERSION} auf Port ${port}`)); const gesund = await fetch(`http://127.0.0.1:${port}/welt/gesund`); assert.equal(await gesund.text(), `ok ${VERSION}`);
  const aussen = Object.values(networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal); if (aussen) await assert.rejects(fetch(`http://${aussen.address}:${port}/welt/gesund`, { signal: AbortSignal.timeout(1500) }), 'live lauscht er nur auf dem eigenen Rechner');
  const w = new WebSocket(`ws://127.0.0.1:${port}/welt`, { headers: { Origin: 'https://skarvar.com' } }), M = []; w.on('message', (d) => M.push(JSON.parse(d))); await once(w, 'open'); w.send(JSON.stringify({ t: 'neu', name: 'Ada' })); for (let i = 0; i < 100 && !M.some((m) => m.t === 'k'); i++) await new Promise((f) => setTimeout(f, 50));
  const da = M.find((m) => m.t === 'da'); assert.equal(da.version, VERSION); assert.match(da.regeln, /^[0-9a-f]{10}$/); assert.ok(M.find((m) => m.t === 'z').z.spieler[da.id]); p.kill('SIGTERM'); const [code] = await once(p, 'exit'); assert.equal(code, 0, text); assert.match(M.at(-1).text, /wird gerade erneuert/); assert.equal(text.trim().split('\n').length, 1, `Der Server meldet sonst nichts: ${text}`);
});
test('Die gebaute Webseite hat alles, was sie braucht, und kennt denselben Fingerabdruck wie der Server', async (t) => {
  const o = ordner(t), s = ordner(t), [{ haupt }, datei] = await Promise.all([baueWeb({ nach: o }), baueServer({ nach: s })]), da = readdirSync(o), seite = readFileSync(join(o, 'index.html'), 'utf8'), js = da.filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(o, f), 'utf8')).join('\n');
  for (const [, f] of seite.matchAll(/(?:src|href)="\/([^"#]+)"/g)) assert.ok(da.includes(f), `${f} fehlt`); const vorschau = seite.match(/og:image" content="https:\/\/skarvar\.com\/([^"]+)"/)?.[1]; assert.ok(da.includes(vorschau), 'Das Bild für verschickte Links fehlt'); assert.ok(seite.includes(haupt)); for (const [, f] of js.matchAll(/"\/(jolt-[0-9a-f]+\.wasm)"/g)) assert.ok(da.includes(f)); assert.ok(da.some((f) => f.endsWith('.wasm')) && da.includes('.htaccess')); assert.ok(js.includes('wss://play.skarvar.com/welt'));
  const druck = readFileSync(datei, 'utf8').match(/ABDRUCK = (?:false \? "" : )?"([0-9a-f]{10})"/)?.[1]; assert.ok(druck, 'Der Server kennt keinen Fingerabdruck'); assert.ok(js.includes(druck));
});
test('npm run build legt alles ab, auch Ordner in web/. Bricht der Bau, endet der Befehl mit einem Fehler', async (t) => {
  const o = ordner(t); for (const f of ['src', 'web', 'server', 'scripts', 'package.json']) cpSync(join(HIER, f), join(o, f), { recursive: true }); symlinkSync(join(HIER, 'node_modules'), join(o, 'node_modules')); mkdirSync(join(o, 'web/ordner/tiefer'), { recursive: true }); writeFileSync(join(o, 'web/ordner/tiefer/x.txt'), 'x');
  const baue = async () => { const p = spawn(process.execPath, [join(o, 'scripts/bau.mjs')], { cwd: o, stdio: ['ignore', 'ignore', 'pipe'] }); let text = ''; p.stderr.on('data', (d) => { text += d; }); const [code] = await once(p, 'exit'); return [code, text]; }, [gut, text] = await baue(); assert.equal(gut, 0, text); for (const f of ['web/index.html', 'web/ordner/tiefer/x.txt', 'server/skarvar-server.mjs']) assert.ok(existsSync(join(o, 'build', f)), `${f} fehlt`);
  writeFileSync(join(o, 'src/spiel/haupt.js'), "import { gibtesnicht } from './netz.js'; gibtesnicht();"); assert.notEqual((await baue())[0], 0);
});
test('Zur Figur ist alles da: Bilder, Netze für jede Auswahl, dieselbe Grösse', () => {
  const lies = (f) => readFileSync(join(HIER, f)), roh = lies('web/kunst/leute.bin'), kopf = JSON.parse(roh.subarray(8, 8 + roh.readUInt32LE(4)).toString()), seiten = +lies('src/bild/kunst.js').toString().match(/SEITEN = (\d+)/)[1], figur = lies('src/bild/figur.js').toString(), da = readdirSync(join(HIER, 'web/kunst'));
  assert.equal(roh.subarray(0, 4).toString(), 'SKL1'); assert.equal(kopf.stoffe.length, seiten, 'SEITEN in src/bild/kunst.js passt nicht zu leute.bin'); assert.deepEqual(da.filter((f) => f.startsWith('kachel-figur')).sort(), kopf.stoffe.map((n) => `kachel-${n}.webp`).sort()); assert.equal(kopf.gross, +figur.match(/GROSS = ([\d.]+)/)[1]);
  const block = (n) => figur.slice(figur.indexOf(`const ${n} = {`)).match(/^[\s\S]*?\n};/)[0], reihe = (n, k) => block(n).match(new RegExp(`${k}: \\[(.*)\\],`))[1], netze = kopf.netze.map((n) => n.n), genannt = [...block('NETZ').matchAll(/'(\w+)'/g)].map((m) => m[1]); for (const n of [...genannt, 'kopf0', 'kopf1', 'kinn0', 'kinn1', 'leib', 'bein', 'arm', 'hand', 'ohren']) assert.ok(netze.includes(n), `${n} fehlt in leute.bin`);
  for (const k of ['gesicht', 'frisur']) assert.equal(reihe('NETZ', k).split("', '").length, reihe('AUSWAHL', k).split("', '").length, k); assert.equal(reihe('NETZ', 'bart').split('], [').length, reihe('AUSWAHL', 'bart').split("', '").length, 'bart');
});
test('Bei GitHub läuft jeder Teil der Probe', () => { const probe = readFileSync(join(HIER, 'test/browser/probe.mjs'), 'utf8'), teile = [...probe.slice(probe.indexOf('const TEILE = {')).matchAll(/^ {2}async (\w+)\(\)/gm)].map((m) => m[1]).sort(), dort = readFileSync(join(HIER, '.github/workflows/deploy.yml'), 'utf8').match(/teil: \[(.*)\]/)[1].split(/[,\s']+/).filter(Boolean).sort(); assert.ok(teile.length > 8); assert.deepEqual(dort, teile); });
