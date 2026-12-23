// Packt alles: build/web (Webseite) und build/server/skarvar-server.mjs (Spielserver, eine Datei ohne node_modules).   npm run build
// Geht etwas schief, endet der Befehl mit einem Fehler.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const W = resolve(dirname(fileURLToPath(import.meta.url)), '..'), kurz = (d) => createHash('sha256').update(d).digest('hex').slice(0, 10);
/** Fingerabdruck von Regeln und Server. Steckt in beiden Paketen: So merkt eine alte Seite, dass der Server neuer ist */
const abdruck = () => JSON.stringify(kurz([...readdirSync(join(W, 'src/gemeinsam')).sort().map((f) => join('src/gemeinsam', f)), 'server/server.mjs'].map((f) => readFileSync(join(W, f), 'utf8')).join('\n')));

export async function baueWeb({ schnell = false, nach = join(W, 'build/web') } = {}) {
  const JOLT = readFileSync(join(W, 'node_modules/jolt-physics/dist/jolt-physics.wasm.wasm')), wasm = `jolt-${kurz(JOLT)}.wasm`, css = readFileSync(join(W, 'web/spiel.css')), cssName = `spiel-${kurz(css)}.css`, K = join(W, 'web/kunst'), kunst = readdirSync(K).filter((f) => /\.(webp|bin)$/.test(f)).sort().map((f) => [f, readFileSync(join(K, f))]), ordner = `kunst-${kurz(Buffer.concat(kunst.map(([, d]) => d)))}`;
  // Die Physik steckt in einem eigenen Stück. Der Browser lädt sie nur, wenn er selbst rechnen muss, sonst rechnet der Server
  const e = await build({ entryPoints: { spiel: join(W, 'src/spiel/haupt.js') }, outdir: nach, write: false, bundle: true, splitting: true, format: 'esm', target: 'es2022', minify: !schnell, sourcemap: schnell ? 'inline' : false, entryNames: '[name]-[hash]', chunkNames: 'teil-[hash]', external: ['module', 'fs', 'path', 'url', 'worker_threads', 'node:*'], define: { JOLT_DATEI: JSON.stringify('/' + wasm), KUNST_ORDNER: JSON.stringify(`/${ordner}/`), REGELN_ABDRUCK: schnell ? '""' : abdruck() }, metafile: true, logLevel: 'error', legalComments: 'none' });
  const haupt = Object.entries(e.metafile.outputs).find(([, o]) => o.entryPoint)[0].split('/').pop(), seite = readFileSync(join(W, 'web/index.html'), 'utf8').replace('spiel.css', cssName).replace('spiel.js', haupt); if (!seite.includes(cssName) || !seite.includes(haupt)) throw new Error('web/index.html lädt spiel.css oder spiel.js nicht');
  rmSync(nach, { recursive: true, force: true }); mkdirSync(nach, { recursive: true }); for (const f of e.outputFiles) writeFileSync(f.path, f.contents); writeFileSync(join(nach, wasm), JOLT); writeFileSync(join(nach, cssName), css);
  for (const f of readdirSync(join(W, 'web'))) if (!['index.html', 'spiel.css', 'kunst'].includes(f)) cpSync(join(W, 'web', f), join(nach, f), { recursive: true });
  // Kacheln und Modelle: Der Fingerabdruck steckt im Namen des Ordners, darum darf sie der Browser für immer behalten
  mkdirSync(join(nach, ordner)); for (const [f, d] of kunst) writeFileSync(join(nach, ordner, f), f.endsWith('.bin') ? gzipSync(d, { level: schnell ? 1 : 9 }) : d); writeFileSync(join(nach, ordner, '.htaccess'), '<IfModule mod_headers.c>\n  Header set Cache-Control "public, max-age=31536000, immutable"\n</IfModule>\n'); writeFileSync(join(nach, 'index.html'), seite); return { haupt, wasm };
}
export async function baueServer({ nach = join(W, 'build/server') } = {}) {
  mkdirSync(nach, { recursive: true }); const datei = join(nach, 'skarvar-server.mjs');
  await build({ entryPoints: [join(W, 'server/server.mjs')], outfile: datei, bundle: true, platform: 'node', format: 'esm', target: 'node20', logLevel: 'error', external: ['bufferutil', 'utf-8-validate'], define: { REGELN_ABDRUCK: abdruck() }, banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } }); return datei;
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [{ haupt }] = await Promise.all([baueWeb({ schnell: process.argv.includes('--schnell') }), baueServer()]), AUS = join(W, 'build/web'), KB = (n) => `${(n / 1024).toFixed(0).padStart(6)} KB`, ordner = (f) => statSync(join(AUS, f)).isDirectory(), groesse = (f) => ordner(f) ? readdirSync(join(AUS, f)).reduce((n, x) => n + groesse(join(f, x)), 0) : gzipSync(readFileSync(join(AUS, f))).length;
  for (const f of readdirSync(AUS)) console.log(`${KB(groesse(f))}  ${f}${ordner(f) ? '/' : ''}`); console.log(`${KB(['index.html', haupt, ...readdirSync(AUS).filter((f) => f.endsWith('.css'))].reduce((n, f) => n + groesse(f), 0))}  braucht der Browser zum Spielen über den Server (gzip, dazu kleine gemeinsame Stücke)`);
}
