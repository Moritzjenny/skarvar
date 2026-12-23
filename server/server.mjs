// Der Spielserver: geteilte Welten, jede mit einem Code aus sechs Buchstaben. Er rechnet die Welt, die Browser schicken nur Wünsche und wo die eigene Figur steht.
//   SKARVAR_PORT=9120 SKARVAR_API=https://skarvar.com/api SKARVAR_GEHEIM=… NODE_ENV=production node skarvar-server.mjs
// Er lauscht nur auf dem eigenen Rechner (127.0.0.1), davor steht ein Webserver mit Zertifikat. GET /welt/gesund antwortet «ok <Version>».
// Die Welten liegen in der Datenbank der Webseite. Kommt jemand, holt er die Welt dort, und legt sie alle halbe Minute und am Schluss zurück. Selber behält er nichts.
// Eine IP-Adresse merkt er sich nur nach einem falschen Code, nur im Arbeitsspeicher und höchstens eine Minute lang.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { WebSocketServer } from 'ws';
import jolt from 'jolt-physics/wasm-compat';
import { Welt } from '../src/gemeinsam/welt.js';
import { kurzform } from '../src/gemeinsam/stand.js';
import { ABDRUCK, MAX_SPIELER, VERSION } from '../src/gemeinsam/daten.js';

const DT = 1 / 30, RATEN = 20;
/** Nur diese Seiten dürfen sich live verbinden. Weitere hier ergänzen, zum Beispiel https://www.skarvar.com oder https://dev.skarvar.com */
const HERKUNFT = ['https://skarvar.com'];
/** erlaubt: eine Liste, oder null zum Entwickeln. Dann genügt es, wenn die Seite vom gleichen Rechner kommt (localhost oder die Adresse im eigenen WLAN) */
const darfRein = (q, erlaubt) => { const o = q.headers.origin; if (erlaubt) return erlaubt.includes(o); if (!o) return true; try { const u = new URL(o); return u.host === q.headers.host || ['localhost', '127.0.0.1'].includes(u.hostname); } catch { return false; } };
/** So heisst eine Figur in der Welt, für alle sichtbar. Der Ausweis selbst bleibt zwischen dem Browser und den Servern (gleich gerechnet in api/src/Welten.php) */
export const kennung = (ausweis) => 'f' + createHash('sha256').update(ausweis).digest('hex').slice(0, 12);
/** Woher eine Verbindung kommt. Davor steht unser eigener Webserver, der die Adresse hinten anhängt. Bei IPv6 zählt das ganze Netz eines Anschlusses */
const woher = (q) => { const a = String(q.headers['x-forwarded-for'] || q.socket.remoteAddress || '').split(',').pop().trim(); return a.includes(':') ? a.split(':').slice(0, 4).join(':') : a; };
/** Etwas, das man der Person sagt und das kein Fehler ist */
class Absage extends Error {}

/** Das Lager mit den geteilten Welten (api/). Nur der Spielserver darf hinein, mit dem gemeinsamen Geheimnis. null: Diese Welt gibt es nicht */
export function lagerhaus(api, geheim) {
  const ruf = async (art, code, d) => { const a = await fetch(`${api}/spiel/${code}`, { method: art, headers: { 'X-Skarvar-Spiel': geheim, 'Content-Type': 'application/json' }, body: d && JSON.stringify(d), signal: AbortSignal.timeout(9000) }); if (a.status === 404) return null; if (!a.ok) throw new Error(`Das Lager antwortet mit ${a.status}`); return a.json(); };
  return { hole: (code) => ruf('GET', code), lege: (code, d) => ruf('PUT', code, d) };
}

/** lager: { hole(code) → { name, stand } oder null, lege(code, { stand, kurz }) }. http: ein vorhandener Webserver (npm run dev). Alles Weitere in Sekunden:
 *  abwesend: so lange darf jemand wegbleiben und findet die eigene Figur noch stehend. leer: so lange bleibt eine leere Welt offen. sichern: so oft wird gesichert. stille: so lange darf in einer Welt nichts geschehen.
 *  maxRunden: Gemessen auf dem Server brauchen 24 Welten zu zweit 213 MB, erlaubt sind dort 350 */
export async function starte({ port = 9120, host = '127.0.0.1', http = null, lager = null, abwesend = 60, leer = 20, sichern = 30, stille = 1800, maxRunden = 24, herkunft = process.env.NODE_ENV === 'production' ? HERKUNFT : null, log = console.log } = {}) {
  const runden = new Map(), falsch = new Map(), pfad = (q) => new URL(q.url, 'http://x').pathname; let verbindungen = 0, endet = false;
  const antworte = (q, a) => { if (pfad(q) !== '/welt/gesund') return false; a.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); a.end(`ok ${VERSION}`); return true; };
  const S = http || createServer((q, a) => { if (!antworte(q, a)) { a.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); a.end('Hier ist nur Wald. Der Weg beginnt auf https://skarvar.com'); } });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 }); S.on('upgrade', (q, s, kopf) => { if (pfad(q) !== '/welt' || verbindungen >= 250 || endet) return s.destroy(); if (!darfRein(q, herkunft)) return s.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); wss.handleUpgrade(q, s, kopf, (ws) => wss.emit('connection', ws, q)); });
  const sende = (ws, m) => { if (ws?.readyState !== 1 || ws.bufferedAmount > 400000) return false; ws.send(typeof m === 'string' ? m : JSON.stringify(m)); return true; };

  /** Die offene Welt zu einem Code. Ist sie noch zu, kommt sie aus dem Lager, auch wenn mehrere gleichzeitig klopfen nur einmal */
  function oeffne(code, von) {
    const da = runden.get(code); if (da) return da.bereit; if (runden.size >= maxRunden) throw new Absage('Auf dem Spielserver ist gerade kein Platz.'); if (falsch.get(von) >= RATEN) throw new Absage('Das waren viele falsche Codes. Bitte warte eine Minute.');
    const jetzt = Date.now(), r = { code, name: '', leute: new Map(), welt: null, regung: jetzt, leer: jetzt, gesichert: jetzt, sichert: Promise.resolve(), schliesst: false }; runden.set(code, r);
    const hole = async () => { const d = await lager?.hole(code); if (!d) { falsch.set(von, (falsch.get(von) || 0) + 1); throw new Absage(lager ? 'Diesen Code gibt es nicht (mehr).' : 'Geteilte Welten gehen hier gerade nicht.'); } r.name = d.name; r.welt = new Welt(await jolt(), 7, JSON.parse(d.stand)); return r; };      // jede Welt ihr eigenes Jolt: Ein gemeinsames reicht nur für sechs
    return (r.bereit = hole().catch((e) => { runden.delete(code); throw e; }));
  }
  /** Legt die Welt ins Lager, immer eine Sicherung nach der andern. Gibt es sie dort nicht mehr, ist sie auch hier zu Ende. Sagt, ob es gelungen ist */
  const sichere = (r) => (r.sichert = r.sichert.then(async () => { if (!r.welt) return true; r.gesichert = Date.now(); try { if (await lager.lege(r.code, { stand: JSON.stringify(r.welt.sichere()), kurz: kurzform(r.welt.z) }) === null) beende(r, 'Diese Welt wurde gelöscht.'); return true; } catch (e) { log('Sichern ging nicht:', e.message); return false; } }));
  /** Zuerst sichern, dann schliessen. Geht das Sichern nicht, bleibt sie offen, und es kommt bald ein neuer Versuch. Ohne Text bleibt sie auch offen, wenn inzwischen jemand gekommen ist */
  async function schliesse(r, text) { if (r.schliesst || Date.now() - r.gesichert < 1000) return; r.schliesst = true; const ok = await sichere(r); r.schliesst = false; if (!ok) r.leer = r.regung = Date.now(); else if (r.welt && (text || !r.leute.size)) beende(r, text); }
  function beende(r, text) { for (const m of r.leute.values()) if (m.ws) { if (text) sende(m.ws, { t: 'nein', text }); m.ws.close(); m.ws = null; } r.leute.clear(); r.welt?.ende(); r.welt = null; runden.delete(r.code); }
  /** Wer schon hier steht, übernimmt die eigene Figur: nach einem Abbruch, nach dem Neuladen oder aus einem anderen Fenster */
  function herein(r, ws, o) {
    const id = kennung(o.ausweis); let m = r.leute.get(id); if (!m && r.leute.size >= MAX_SPIELER) throw new Absage('In dieser Welt ist gerade kein Platz mehr.');
    if (m) { const alt = m.ws; m.ws = ws; m.weg = m.v = 0; sende(alt, { t: 'nein', text: 'Diese Figur spielt jetzt in einem anderen Fenster.' }); alt?.close(); r.welt.fort(id, false); r.welt.z.spieler[id].kam = 'wieder'; } else { r.welt.dazu(id, o.name, { farbe: o.farbe, aussehen: o.aussehen }); m = { id, ws, weg: 0, v: 0 }; r.leute.set(id, m); }
    r.regung = Date.now(); sende(ws, { t: 'da', id, code: r.code, name: r.name, version: VERSION, regeln: ABDRUCK }); if (sende(ws, { t: 'z', z: r.welt.alles() })) m.v = r.welt.z.v; return m;
  }

  wss.on('connection', (ws, q) => {
    verbindungen++; const von = woher(q); let r = null, m = null, zahl = 0, fenster = Date.now(), fragt = false;
    ws.on('message', async (roh) => {
      const jetzt = Date.now(); if (jetzt - fenster > 1000) { fenster = jetzt; zahl = 0; } if (++zahl > 120) return; let o; try { o = JSON.parse(roh); } catch { return; } if (!o || typeof o !== 'object') return;
      try {
        if (m) { if (m.ws !== ws || !r.welt) return; if (o.t === 'geh') { r.leute.delete(m.id); r.welt.weg(m.id); m.ws = null; return; } if (o.t === 'p') { const p = r.welt.z.spieler[m.id], x = p?.x, z = p?.z; r.welt.pose(m.id, o); if (p && (p.x !== x || p.z !== z)) r.regung = jetzt; } else if (o.t === 'b' && o.b && typeof o.b === 'object') { r.regung = jetzt; r.welt.tun(m.id, o.b); } return; }
        if (o.t !== 'rein' || fragt) return; fragt = true; const code = String(o.code || '').toUpperCase(); if (!/^[A-Z]{6}$/.test(code)) throw new Absage('Diesen Code gibt es nicht (mehr).'); if (typeof o.ausweis !== 'string' || !/^[\w-]{22}$/.test(o.ausweis)) throw new Absage('Bitte lade die Seite neu.');
        const x = await oeffne(code, von); if (ws.readyState === 1 && x.welt) { r = x; m = herein(x, ws, o); }
      } catch (e) { fragt = false; if (!(e instanceof Absage)) log('Fehler:', e.message); sende(ws, { t: 'nein', text: e instanceof Absage ? e.message : 'Da ist etwas schiefgegangen. Bitte versuch es nochmals.' }); }
    });
    ws.on('close', () => { verbindungen--; if (m && m.ws === ws) { m.ws = null; m.weg = Date.now(); r.welt?.fort(m.id, true); } }); ws.on('error', () => {});
  });

  let vorher = performance.now(), rest = 0, takt = 0;
  const uhr = setInterval(() => {
    const jetzt = performance.now(); rest = Math.min(0.25, rest + (jetzt - vorher) / 1000); vorher = jetzt;
    while (rest >= DT) { rest -= DT; if (++takt % (60 / DT) === 0) falsch.clear(); for (const r of [...runden.values()]) if (r.welt) try { rechne(r); } catch (e) { log('Welt geschlossen:', e.stack || e.message); beende(r, 'Diese Welt ist abgestürzt. Betritt sie nochmals, es geht beim letzten gesicherten Stand weiter.'); } }
  }, 10);
  function rechne(r) {
    const jetzt = Date.now(); for (const m of [...r.leute.values()]) if (m.weg && jetzt - m.weg > abwesend * 1000) { r.leute.delete(m.id); r.welt.weg(m.id); } if (r.leute.size) r.leer = jetzt;
    if (jetzt - r.leer > leer * 1000) return void schliesse(r); if (jetzt - r.regung > stille * 1000) return void schliesse(r, 'Hier hat sich lange nichts bewegt. Alles ist gesichert, komm einfach wieder.'); if (![...r.leute.values()].some((m) => m.ws)) return;      // Ist niemand da, steht die Zeit still
    if (jetzt - r.gesichert > sichern * 1000) sichere(r); r.welt.schritt(DT); if (takt % 2) return; const z = r.welt.z, e = r.welt.ereignisse.splice(0), k = JSON.stringify({ t: 'k', k: r.welt.kurz(), ...(e.length ? { e } : {}) }); let alles = '';
    for (const m of r.leute.values()) { if (!m.ws) continue; if (m.v !== z.v) { alles ||= JSON.stringify({ t: 'z', z: r.welt.alles() }); if (sende(m.ws, alles)) m.v = z.v; } sende(m.ws, k); }
  }
  if (!http) await new Promise((f, n) => { S.once('error', n); S.listen(port, host, f); });
  /** Alles sichern, Tor zu. Niemand bekommt eine Absage: Die Browser klopfen von selbst wieder an und spielen auf dem neuen Server weiter */
  const zu = async () => { endet = true; clearInterval(uhr); await Promise.all([...runden.values()].map((r) => r.bereit.then(sichere, () => {}))); for (const r of [...runden.values()]) beende(r); for (const c of wss.clients) c.terminate(); wss.close(); if (!http) await new Promise((f) => { S.close(f); S.closeAllConnections?.(); }); };
  return { port: S.address()?.port, runden, sichere, zu, antworte };
}
if (process.env.SKARVAR_PORT) {
  const { SKARVAR_PORT, SKARVAR_HOST, SKARVAR_API, SKARVAR_GEHEIM, NODE_ENV } = process.env, lager = SKARVAR_API && SKARVAR_GEHEIM ? lagerhaus(SKARVAR_API, SKARVAR_GEHEIM) : null; if (!lager) console.log('Ohne SKARVAR_API und SKARVAR_GEHEIM kommt niemand in eine geteilte Welt');
  const s = await starte({ port: +SKARVAR_PORT, host: NODE_ENV === 'production' ? '127.0.0.1' : SKARVAR_HOST || '127.0.0.1', lager }); console.log(`Skarvar ${VERSION} auf Port ${s.port}`); process.on('unhandledRejection', (e) => console.error(e)); let endet = false;
  for (const x of ['SIGTERM', 'SIGINT']) process.on(x, () => { if (endet) return; endet = true; setTimeout(() => process.exit(0), 10000).unref(); s.zu().then(() => process.exit(0)); });
}
