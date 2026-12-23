// Zum Ausprobieren: «npm run dev», dann http://localhost:8130. Mit --wlan auch für andere Geräte im gleichen WLAN.
// Baut bei jeder Änderung im Browserteil neu. Ändern sich die Regeln, neu starten (die laufenden Runden enden dabei).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readdirSync, realpathSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baueWeb } from './bau.mjs';
import { starte } from '../server/server.mjs';
const W = resolve(dirname(fileURLToPath(import.meta.url)), '..'), TYP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2' };

/** Liefert die gebaute Webseite aus */
export const liefere = (web) => async (q, a) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^([/\\.])+/, '') || 'index.html'; try { const d = await readFile(join(web, p)); a.writeHead(200, { 'Content-Type': TYP[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); a.end(d); } catch { a.writeHead(404); a.end('gibt es nicht'); } };
/** Webseite und Spielserver zusammen auf einem Port */
export async function bediene({ port = 8130, host = '127.0.0.1', web = join(W, 'build/web'), bereit = () => null, ...rest } = {}) {
  let spiel; const seite = liefere(web), http = createServer(async (q, a) => { if (spiel.antworte(q, a)) return; await bereit(); await seite(q, a); });
  spiel = await starte({ http, ...rest }); await new Promise((f, n) => { http.once('error', n); http.listen(port, host, f); }); return { port: http.address().port, spiel, zu: async () => { await spiel.zu(); await new Promise((f) => { http.close(f); http.closeAllConnections(); }); } };
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const wlan = process.argv.includes('--wlan'); let laeuft = baueWeb({ schnell: true }); await laeuft;
  const s = await bediene({ port: +(process.env.PORT || 8130), host: wlan ? '0.0.0.0' : '127.0.0.1', bereit: () => laeuft.catch(() => {}) }); console.log(`http://localhost:${s.port}`);
  if (wlan) for (const n of Object.values(networkInterfaces()).flat()) if (n.family === 'IPv4' && !n.internal) console.log(`http://${n.address}:${s.port}   (im gleichen WLAN)`);
  const stand = (...D) => D.flatMap((d) => readdirSync(join(W, d), { recursive: true }).map((f) => { try { return statSync(join(W, d, f)).mtimeMs; } catch { return 0; } })).reduce((a, b) => Math.max(a, b), 0); let zuletzt = stand('src', 'web'), regeln = stand('src/gemeinsam', 'server');
  setInterval(() => { const r = stand('src/gemeinsam', 'server'); if (r !== regeln) { regeln = r; console.log('Regeln oder Server geändert. Der laufende Server kennt noch die alten: mit Strg C beenden und «npm run dev» neu starten.'); } const n = stand('src', 'web'); if (n === zuletzt) return; zuletzt = n; laeuft = baueWeb({ schnell: true }).then(() => console.log(new Date().toLocaleTimeString('de-CH'), 'neu gebaut'), (e) => console.error(e.message)); }, 1000);
}
