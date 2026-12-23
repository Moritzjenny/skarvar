// Zum Ausprobieren: «npm run dev», dann http://localhost:8130. Mit --wlan auch für andere Geräte im gleichen WLAN.
// Baut bei jeder Änderung im Browserteil neu. Ändern sich die Regeln, neu starten. Konten, Figuren und Welten liegen in build/konten (dafür braucht es PHP), Mails erscheinen hier im Fenster.
import { createServer, request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { starteApi } from './api.mjs';
import { baueWeb } from './bau.mjs';
import { lagerhaus, starte } from '../server/server.mjs';
const W = resolve(dirname(fileURLToPath(import.meta.url)), '..'), TYP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2' };

/** Liefert die gebaute Webseite aus. Ein Ordner zeigt seine index.html, ohne Schrägstrich am Schluss führt die Adresse dorthin, wie beim Apache */
export const liefere = (web) => async (q, a) => { const w = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (/^\/(\w+)$/.test(w) && existsSync(join(web, w, 'index.html'))) { a.writeHead(301, { Location: `${w}/` }); return a.end(); } const p = normalize(w.replace(/\/$/, '/index.html')).replace(/^([/\\.])+/, ''); try { const d = await readFile(join(web, p)); a.writeHead(200, { 'Content-Type': TYP[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); a.end(d); } catch { a.writeHead(404); a.end('gibt es nicht'); } };
/** Reicht eine Anfrage an die Schnittstelle für Konten weiter */
export const leite = (api) => (q, a) => { const nein = () => { if (!a.headersSent) a.writeHead(503, { 'Content-Type': 'application/json' }); a.end('{"fehler":"Konten gehen hier gerade nicht."}'); }; if (!api) return nein(); q.pipe(request(api.adresse + q.url, { method: q.method, headers: q.headers }, (b) => { a.writeHead(b.statusCode, b.headers); b.pipe(a); }).on('error', nein)); };
/** Webseite, Konten und Spielserver zusammen auf einem Port. api: die laufende Schnittstelle (api.mjs). Ohne sie gibt es keine Konten und keine geteilten Welten */
export async function bediene({ port = 8130, host = '127.0.0.1', web = join(W, 'build/web'), api = null, bereit = () => null, ...rest } = {}) {
  let spiel; const seite = liefere(web), konten = leite(api), http = createServer(async (q, a) => { if (spiel.antworte(q, a)) return; if (/^\/api(\/|$)/.test(q.url)) return konten(q, a); await bereit(); await seite(q, a); });
  spiel = await starte({ http, lager: api && lagerhaus(`${api.adresse}/api`, api.geheim), ...rest }); await new Promise((f, n) => { http.once('error', n); http.listen(port, host, f); }); return { port: http.address().port, spiel, zu: async () => { await spiel.zu(); await new Promise((f) => { http.close(f); http.closeAllConnections(); }); } };
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const wlan = process.argv.includes('--wlan'), port = +(process.env.PORT || 8130); let laeuft = baueWeb({ schnell: true }); await laeuft; const api = await starteApi({ ordner: join(W, 'build/konten'), seite: `http://localhost:${port}` }).catch(() => { console.log('Ohne PHP gibt es hier keine Konten und keine geteilten Welten (auf dem Mac: brew install php).'); return null; });
  const s = await bediene({ port, api, host: wlan ? '0.0.0.0' : '127.0.0.1', bereit: () => laeuft.catch(() => {}) }); console.log(`http://localhost:${s.port}`); for (const x of ['SIGINT', 'SIGTERM']) process.on(x, async () => { await s.zu(); await api?.zu(); process.exit(0); });
  if (wlan) for (const n of Object.values(networkInterfaces()).flat()) if (n.family === 'IPv4' && !n.internal) console.log(`http://${n.address}:${s.port}   (im gleichen WLAN)`);
  const mails = () => { try { return readFileSync(api.mails, 'utf8').trim().split('\n').map((z) => JSON.parse(z)); } catch { return []; } }; let post = mails().length; if (api) setInterval(() => { const L = mails(); for (const m of L.slice(post)) console.log(`\nMail an ${m.an}: ${m.betreff}\n${m.text}`); post = L.length; }, 1000);
  const stand = (...D) => D.flatMap((d) => readdirSync(join(W, d), { recursive: true }).map((f) => { try { return statSync(join(W, d, f)).mtimeMs; } catch { return 0; } })).reduce((a, b) => Math.max(a, b), 0); let zuletzt = stand('src', 'web'), regeln = stand('src/gemeinsam', 'server');
  setInterval(() => { const r = stand('src/gemeinsam', 'server'); if (r !== regeln) { regeln = r; console.log('Regeln oder Server geändert. Der laufende Server kennt noch die alten: mit Strg C beenden und «npm run dev» neu starten.'); } const n = stand('src', 'web'); if (n === zuletzt) return; zuletzt = n; laeuft = baueWeb({ schnell: true }).then(() => console.log(new Date().toLocaleTimeString('de-CH'), 'neu gebaut'), (e) => console.error(e.message)); }, 1000);
}
