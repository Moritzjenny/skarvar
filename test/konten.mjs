// Startet die Schnittstelle für Konten (api/) auf dem eigenen Rechner, mit einer frischen Datenbank. Auch «npm run dev» und die Browserprobe brauchen das
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { starteApi } from '../scripts/api.mjs';
export const GEHEIM = 'nur-zum-testen-nur-zum-testen-nur-zum-testen';

export async function starteKonten(t, mehr = {}) {
  const api = await starteApi({ geheim: GEHEIM, ...mehr }); t?.after(() => api.zu());
  const mails = () => { try { return readFileSync(api.mails, 'utf8').trim().split('\n').filter(Boolean).map((z) => JSON.parse(z)); } catch { return []; } }, marke = (zweck) => mails().map((m) => m.text.match(new RegExp(`#${zweck}=([0-9a-f]{64})`))?.[1]).filter(Boolean).at(-1);
  /** Ein Browser mit eigenem Cookie. ruf erwartet, dass es klappt, roh gibt Status und Antwort */
  const browser = () => { let keks = ''; const roh = async (art, weg, d = null, kopf = {}) => { const a = await fetch(`${api.adresse}/api/${weg}`, { method: art, headers: { 'X-Skarvar': '1', ...(keks ? { Cookie: keks } : {}), ...kopf }, ...(art === 'GET' ? {} : { body: JSON.stringify(d ?? {}) }) }); for (const c of a.headers.getSetCookie()) keks = c.split(';')[0]; return { status: a.status, d: await a.json() }; }; return { roh, ruf: async (...x) => { const r = await roh(...x); assert.equal(r.status, 200, `${x[0]} ${x[1]}: ${JSON.stringify(r.d)}`); return r.d; } }; };
  const angemeldet = async (mail) => { const b = browser(); await b.ruf('POST', 'anlegen', { mail, kennwort: 'langesKennwort' }); await b.ruf('POST', 'bestaetigen', { marke: marke('bestaetigen') }); return b; };
  return { ...api, mails, marke, browser, angemeldet };
}
