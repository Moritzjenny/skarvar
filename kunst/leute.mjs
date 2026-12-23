// Bilder von Händen und Figuren machen, ohne Fenster.
//   node kunst/leute.mjs <Ordner für Bilder> [Namen …]      Bilder aus AUFNAHMEN in kunst/schau/leute.js; ohne Namen alle
//   node kunst/leute.mjs --offen                             Server auf http://localhost:8141/ zum Ansehen (Taste N: nächste Haltung)
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const W = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const e = await build({ entryPoints: [join(W, 'kunst/schau/leute.js')], bundle: true, write: false, format: 'esm', target: 'es2022', logLevel: 'error' });
const JS = e.outputFiles[0].text, ART = { '.webp': 'image/webp', '.json': 'application/json', '.bin': 'application/octet-stream' };
const server = createServer((q, a) => { const p = decodeURIComponent(q.url.split(/[?#]/)[0]); if (p === '/') { a.setHeader('content-type', 'text/html'); return a.end('<!doctype html><meta charset=utf-8><title>Leute</title><style>html,body{margin:0;height:100%;background:#111;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas><script type=module src=/schau.js></script>'); } if (p === '/schau.js') { a.setHeader('content-type', 'text/javascript'); return a.end(JS); }
  const d = normalize(join(W, 'web', p)); if (!d.startsWith(join(W, 'web')) || !existsSync(d)) { a.statusCode = 404; return a.end(); } a.setHeader('content-type', ART[extname(d)] || 'text/plain'); a.end(readFileSync(d)); });
const offen = process.argv.includes('--offen'); await new Promise((f) => server.listen(offen ? 8141 : 0, '127.0.0.1', f));
if (offen) console.log('http://localhost:8141/#offen'); else {
  const { chromium } = await import('playwright-core'), O = join(homedir(), 'Library/Caches/ms-playwright'), C = readdirSync(O).filter((x) => /^chromium-\d+$/.test(x)).sort().pop(), kern = [join(O, C, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'), join(O, C, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium')].find(existsSync);
  const b = await chromium.launch({ executablePath: kern, headless: true, args: ['--use-angle=metal', '--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist'] }), s = await b.newPage({ viewport: { width: 1440, height: 810 } }), ziel = process.argv[2], namen = process.argv.slice(3); mkdirSync(ziel, { recursive: true });
  s.on('console', (m) => { if (['error', 'warning', 'log'].includes(m.type())) console.log(m.type(), m.text().slice(0, 1500)); }); s.on('pageerror', (x) => console.log('FEHLER', x.message, (x.stack || '').split('\n')[1] || ''));
  const t = Date.now(); await s.goto(`http://127.0.0.1:${server.address().port}/`); await s.waitForFunction(() => window.fertig, null, { timeout: 40000 }).catch((x) => console.log(x.message)); console.log(`geladen in ${Date.now() - t} ms`);
  const alle = await s.evaluate(() => Object.keys(S.AUFNAHMEN)); for (const n of namen.length ? alle.filter((x) => namen.some((y) => x === y || (y.endsWith('*') && x.startsWith(y.slice(0, -1))))) : alle) { const i = await s.evaluate((n) => S.nimm(n), n); await s.screenshot({ path: join(ziel, `${n}.png`) }); console.log(n, JSON.stringify(i ?? '')); }
  await b.close(); server.close();
}
