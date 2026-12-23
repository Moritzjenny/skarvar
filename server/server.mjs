// Der Spielserver: Runden mit einem Code aus vier Buchstaben. Er rechnet die Welt, die Browser schicken nur Wünsche und wo die eigene Figur steht.
//   SKARVAR_PORT=9120 NODE_ENV=production node skarvar-server.mjs
// Er lauscht nur auf dem eigenen Rechner (127.0.0.1), davor steht ein Webserver mit Zertifikat. GET /welt/gesund antwortet «ok <Version>».
// Gespeichert wird nichts, auch keine IP-Adressen. Eine Runde lebt nur im Arbeitsspeicher und endet spätestens mit dem Server.
import { createServer } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';
import jolt from 'jolt-physics/wasm-compat';
import { Welt } from '../src/gemeinsam/welt.js';
import { ABDRUCK, MAX_SPIELER, VERSION } from '../src/gemeinsam/daten.js';

const BUCHSTABEN = 'ABCDEFGHJKLMNPRSTUVWXYZ', DT = 1 / 30;
/** Nur diese Seiten dürfen sich live verbinden. Weitere hier ergänzen, zum Beispiel https://www.skarvar.com oder https://dev.skarvar.com */
const HERKUNFT = ['https://skarvar.com'];
/** erlaubt: eine Liste, oder null zum Entwickeln. Dann genügt es, wenn die Seite vom gleichen Rechner kommt (localhost oder die Adresse im eigenen WLAN) */
const darfRein = (q, erlaubt) => { const o = q.headers.origin; if (erlaubt) return erlaubt.includes(o); if (!o) return true; try { const u = new URL(o); return u.host === q.headers.host || ['localhost', '127.0.0.1'].includes(u.hostname); } catch { return false; } };
/** abwesend: so viele Sekunden darf jemand wegbleiben und wiederkommen. stille: so lange darf in einer Runde nichts geschehen. http: ein vorhandener Webserver (npm run dev).
 *  maxRunden: Gemessen auf dem Server brauchen 24 Runden zu zweit 213 MB, erlaubt sind dort 350 */
export async function starte({ port = 9120, host = '127.0.0.1', http = null, abwesend = 60, stille = 1800, maxRunden = 24, herkunft = process.env.NODE_ENV === 'production' ? HERKUNFT : null, log = console.log, seed = null } = {}) {
  const runden = new Map(), pfad = (q) => new URL(q.url, 'http://x').pathname; let verbindungen = 0;
  const antworte = (q, a) => { if (pfad(q) !== '/welt/gesund') return false; a.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); a.end(`ok ${VERSION}`); return true; };
  const S = http || createServer((q, a) => { if (!antworte(q, a)) { a.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); a.end('Hier ist nur Wald. Der Weg beginnt auf https://skarvar.com'); } });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 }); S.on('upgrade', (q, s, kopf) => { if (pfad(q) !== '/welt' || verbindungen >= 250) return s.destroy(); if (!darfRein(q, herkunft)) return s.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); wss.handleUpgrade(q, s, kopf, (ws) => wss.emit('connection', ws)); });

  const sende = (ws, m) => { if (ws?.readyState !== 1 || ws.bufferedAmount > 400000) return false; ws.send(typeof m === 'string' ? m : JSON.stringify(m)); return true; };
  async function neueRunde() {
    let code; do code = Array.from({ length: 4 }, () => BUCHSTABEN[randomInt(BUCHSTABEN.length)]).join(''); while (runden.has(code));
    const r = { code, leute: new Map(), nr: 0, welt: null, regung: Date.now() }; runden.set(code, r);
    try { r.welt = new Welt(await jolt(), seed ?? randomInt(1, 1e6)); } catch (e) { runden.delete(code); throw e; }       // jede Runde ihr eigenes Jolt: Ein gemeinsames reicht nur für sechs
    return r;
  }
  function beende(r, text) { for (const m of r.leute.values()) if (m.ws) { if (text) sende(m.ws, { t: 'nein', text }); m.ws.close(); m.ws = null; } r.welt?.ende(); r.welt = null; runden.delete(r.code); }
  function herein(r, ws, o) { const id = 'p' + ++r.nr; if (!r.welt.dazu(id, o.name, { farbe: o.farbe, aussehen: o.aussehen })) return null; const m = { id, ws, schluessel: randomBytes(9).toString('base64url'), weg: 0, v: 0 }; r.leute.set(id, m); r.regung = Date.now(); begruesse(r, m); return m; }
  function begruesse(r, m) { sende(m.ws, { t: 'da', id: m.id, code: r.code, schluessel: m.schluessel, version: VERSION, regeln: ABDRUCK }); if (sende(m.ws, { t: 'z', z: r.welt.alles() })) m.v = r.welt.z.v; }

  wss.on('connection', (ws) => {
    verbindungen++; let r = null, m = null, zahl = 0, fenster = Date.now(), fragt = false; const nein = (text) => { sende(ws, { t: 'nein', text }); };
    ws.on('message', async (roh) => {
      const jetzt = Date.now(); if (jetzt - fenster > 1000) { fenster = jetzt; zahl = 0; } if (++zahl > 120) return; let o; try { o = JSON.parse(roh); } catch { return; } if (!o || typeof o !== 'object') return;
      try {
        if (m) { if (m.ws !== ws || !r.welt) return; if (o.t === 'geh') { r.leute.delete(m.id); r.welt.weg(m.id); m.ws = null; return; } if (o.t === 'p') { const p = r.welt.z.spieler[m.id], x = p?.x, z = p?.z; r.welt.pose(m.id, o); if (p && (p.x !== x || p.z !== z)) r.regung = jetzt; } else if (o.t === 'b' && o.b && typeof o.b === 'object') { r.regung = jetzt; r.welt.tun(m.id, o.b); } return; }
        const x = runden.get(String(o.code || '').toUpperCase());
        if (o.t === 'neu' && !fragt) { if (runden.size >= maxRunden) return nein('Auf dem Spielserver ist gerade kein Platz.'); fragt = true; r = await neueRunde(); if (ws.readyState !== 1) return beende(r); m = herein(r, ws, o); }
        else if (o.t === 'rein' && !fragt) { if (!x?.welt) return nein('Diesen Code gibt es nicht (mehr).'); if (x.leute.size >= MAX_SPIELER) return nein('In dieser Runde ist kein Platz mehr.'); r = x; m = herein(x, ws, o); }
        else if (o.t === 'zurueck' && !fragt) { const y = x?.leute.get(o.id); if (!x?.welt || !y || y.schluessel !== o.schluessel) return nein('Diese Runde gibt es nicht mehr.'); const alt = y.ws; r = x; m = y; m.ws = ws; m.weg = 0; if (alt && alt !== ws) alt.close(); r.welt.fort(m.id, false); begruesse(r, m); }
      } catch (e) { log('Fehler:', e.message); nein('Da ist etwas schiefgegangen. Bitte versuch es nochmals.'); }
    });
    ws.on('close', () => { verbindungen--; if (m && m.ws === ws) { m.ws = null; m.weg = Date.now(); r.welt?.fort(m.id, true); } }); ws.on('error', () => {});
  });

  let vorher = performance.now(), rest = 0, takt = 0;
  const uhr = setInterval(() => {
    const jetzt = performance.now(); rest = Math.min(0.25, rest + (jetzt - vorher) / 1000); vorher = jetzt;
    while (rest >= DT) { rest -= DT; takt++; for (const r of [...runden.values()]) if (r.welt) try { rechne(r); } catch (e) { log('Runde beendet:', e.stack || e.message); beende(r, 'Die Runde ist abgestürzt. Bitte beginn eine neue.'); } }
  }, 10);
  function rechne(r) {
    const jetzt = Date.now(), L = [...r.leute.values()]; for (const m of L) if (m.weg && jetzt - m.weg > abwesend * 1000) { r.leute.delete(m.id); r.welt.weg(m.id); }
    if (!r.leute.size) return beende(r); if (jetzt - r.regung > stille * 1000) return beende(r, 'Hier hat sich lange nichts bewegt. Die Runde ist zu Ende.'); if (!L.some((m) => m.ws)) return;      // Ist niemand da, steht die Zeit still
    r.welt.schritt(DT); if (takt % 2) return; const z = r.welt.z, e = r.welt.ereignisse.splice(0), k = JSON.stringify({ t: 'k', k: r.welt.kurz(), ...(e.length ? { e } : {}) }); let alles = '';
    for (const m of r.leute.values()) { if (!m.ws) continue; if (m.v !== z.v) { alles ||= JSON.stringify({ t: 'z', z: r.welt.alles() }); if (sende(m.ws, alles)) m.v = z.v; } sende(m.ws, k); }
  }
  if (!http) await new Promise((f, n) => { S.once('error', n); S.listen(port, host, f); });
  /** Allen Bescheid geben, Verbindungen schliessen, Tor zu */
  const zu = async (text) => { clearInterval(uhr); for (const r of [...runden.values()]) beende(r, text); await new Promise((f) => setTimeout(f, text ? 150 : 0)); for (const c of wss.clients) c.terminate(); wss.close(); if (!http) await new Promise((f) => { S.close(f); S.closeAllConnections?.(); }); };
  return { port: S.address()?.port, runden, zu, antworte };
}
if (process.env.SKARVAR_PORT) {
  const s = await starte({ port: +process.env.SKARVAR_PORT, host: process.env.NODE_ENV === 'production' ? '127.0.0.1' : process.env.SKARVAR_HOST || '127.0.0.1' }); console.log(`Skarvar ${VERSION} auf Port ${s.port}`); process.on('unhandledRejection', (e) => console.error(e)); let endet = false;
  for (const x of ['SIGTERM', 'SIGINT']) process.on(x, () => { if (endet) return; endet = true; setTimeout(() => process.exit(0), 3000).unref(); s.zu('Der Spielserver wird gerade erneuert. In einer Minute geht es wieder.').then(() => process.exit(0)); });
}
