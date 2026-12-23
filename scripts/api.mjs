// Startet die Schnittstelle für Konten (api/, PHP) auf dem eigenen Rechner, mit einer Datenbank in einer Datei. Mails verschickt sie nicht, sie schreibt sie in mails.txt.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const W = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const freierPort = async () => { const s = createServer().listen(0, '127.0.0.1'); await once(s, 'listening'); const { port } = s.address(); s.close(); await once(s, 'close'); return port; };

/** ordner: hier liegen Datenbank und Mails. Ohne Angabe ein Wegwerfordner. seite: so beginnen die Links in den Mails. geheim: für den Spielserver. offen: Kann man ein Konto anlegen? admins: Adressen, die auf die Admin-Seite dürfen */
export async function starteApi({ ordner = null, seite = 'http://localhost:8130', geheim = randomBytes(24).toString('hex'), offen = true, admins = ['admin@example.org'] } = {}) {
  const O = ordner || mkdtempSync(join(tmpdir(), 'skarvar-konten-')), port = await freierPort(), mails = join(O, 'mails.txt'), s = (x) => `'${String(x).replace(/[\\']/g, '\\$&')}'`; mkdirSync(O, { recursive: true });
  writeFileSync(join(O, 'config.php'), `<?php return ['seite' => ${s(seite)}, 'db' => ['dsn' => ${s(`sqlite:${join(O, 'konten.sqlite')}`)}], 'mail' => ['art' => 'datei', 'datei' => ${s(mails)}, 'von' => 'test@skarvar.com'], 'geheim' => ${s(geheim)}, 'offen' => ${offen}, 'admins' => [${admins.map(s).join(', ')}], 'kosten' => 4];`);
  const p = spawn('php', ['-d', 'log_errors=1', '-S', `127.0.0.1:${port}`, join(W, 'scripts/api.php')], { env: { ...process.env, SKARVAR_CONFIG: join(O, 'config.php') }, stdio: ['ignore', 'ignore', 'pipe'] }); let text = '', weg = null; p.on('error', (e) => { weg = e; }); p.stderr.on('data', (d) => { text = (text + d).slice(-20000); });
  const adresse = `http://127.0.0.1:${port}`; for (let i = 0; ; i++) { if (weg || i > 100) { p.kill(); throw weg || new Error(`Die Schnittstelle startet nicht: ${text}`); } try { if ((await fetch(`${adresse}/api/gesund`)).ok) break; } catch { /* gleich nochmals */ } await new Promise((f) => setTimeout(f, 50)); }
  return { adresse, geheim, mails, ordner: O, protokoll: () => text, zu: async () => { if (p.exitCode === null) { p.kill(); await once(p, 'exit'); } if (!ordner) rmSync(O, { recursive: true, force: true }); } };
}
