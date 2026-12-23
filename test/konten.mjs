// Startet die Schnittstelle für Konten (api/) auf dem eigenen Rechner, mit einer frischen Datenbank. Auch «npm run dev» und die Browserprobe brauchen das
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { starteApi } from '../scripts/api.mjs';
export const GEHEIM = 'nur-zum-testen-nur-zum-testen-nur-zum-testen';

/** Greift direkt in die Datenbank, für das, was über die Schnittstelle nicht oder nur langsam geht. sitzung: legt ein Konto an und meldet es an, marke gehört ins Cookie */
export function direkt(api) {
  const db = (sql) => { const r = spawnSync('php', ['-r', '$d = new PDO($argv[1]); $d->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION); $d->exec("PRAGMA busy_timeout = 5000"); $d->exec($argv[2]); echo $d->lastInsertId();', `sqlite:${join(api.ordner, 'konten.sqlite')}`, sql], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); return +r.stdout; };
  const sitzung = (mail, stand = 'aktiv') => { const marke = randomBytes(32).toString('hex'), id = db(`INSERT INTO konten (mail, stand, angelegt, zuletzt) VALUES (${mail ? `'${mail}'` : 'NULL'}, '${stand}', datetime('now'), datetime('now'))`); db(`INSERT INTO sitzungen (konto_id, marke, zuletzt, bis) VALUES (${id}, '${createHash('sha256').update(marke).digest('hex')}', datetime('now'), datetime('now', '+9 days'))`); return { id, marke }; };
  return { db, sitzung };
}

export async function starteKonten(t, mehr = {}) {
  const api = await starteApi({ geheim: GEHEIM, ...mehr }); t?.after(() => api.zu());
  const mails = () => { try { return readFileSync(api.mails, 'utf8').trim().split('\n').filter(Boolean).map((z) => JSON.parse(z)); } catch { return []; } }, marke = (zweck) => mails().map((m) => m.text.match(new RegExp(`#${zweck}=([0-9a-f]{64})`))?.[1]).filter(Boolean).at(-1);
  /** Ein Browser mit eigenem Cookie. ruf erwartet, dass es klappt, roh gibt Status und Antwort */
  const browser = (keks = '') => { const roh = async (art, weg, d = null, kopf = {}) => { const a = await fetch(`${api.adresse}/api/${weg}`, { method: art, headers: { 'X-Skarvar': '1', ...(keks ? { Cookie: keks } : {}), ...kopf }, ...(art === 'GET' ? {} : { body: JSON.stringify(d ?? {}) }) }); for (const c of a.headers.getSetCookie()) keks = c.split(';')[0]; return { status: a.status, d: await a.json() }; }; return { roh, ruf: async (...x) => { const r = await roh(...x); assert.equal(r.status, 200, `${x[0]} ${x[1]}: ${JSON.stringify(r.d)}`); return r.d; } }; };
  const angemeldet = async (mail) => { const b = browser(); await b.ruf('POST', 'anlegen', { mail, kennwort: 'langesKennwort' }); await b.ruf('POST', 'bestaetigen', { marke: marke('bestaetigen') }); return b; };
  const { db, sitzung } = direkt(api);
  /** Ein Browser mit einem Gastkonto, wie es sie vor der Login-Seite gab */
  const frueherGast = ({ figur = '', welt = '', stand = '{}', zuGast = 0 }) => {
    const { id, marke: m } = sitzung(null, 'gast'); if (figur) db(`INSERT INTO figuren (konto_id, name, farbe, aussehen, ausweis, zuletzt) VALUES (${id}, '${figur}', 0, '{}', '${randomBytes(11).toString('hex')}', datetime('now'))`); if (welt) db(`INSERT INTO welten (konto_id, name, stand, zuletzt) VALUES (${id}, '${welt}', '${stand}', datetime('now'))`); if (zuGast) db(`INSERT INTO gaeste (welt_id, konto_id) VALUES (${zuGast}, ${id})`); return browser(`skarvar_konto=${m}`);
  };
  return { ...api, mails, marke, browser, angemeldet, db, frueherGast };
}
