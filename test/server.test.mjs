import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { starte } from '../server/server.mjs';
import { VERSION } from '../src/gemeinsam/daten.js';
const warte = (ms) => new Promise((f) => setTimeout(f, ms));
function verbinde(port, erste) { const ws = new WebSocket(`ws://127.0.0.1:${port}/welt`), c = { ws, k: 0, e: [] }; ws.on('open', () => ws.send(JSON.stringify(erste))); ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'da') c.da = m; if (m.t === 'z') c.z = m.z; if (m.t === 'k') { c.k++; c.kurz = m.k; c.e.push(...(m.e || [])); } if (m.t === 'nein') c.nein = m.text; }); c.bis = async (f, was) => { for (let i = 0; i < 200; i++) { if (f(c)) return c; await warte(25); } throw new Error('Wartet vergeblich: ' + was); }; c.sag = (m) => ws.send(JSON.stringify(m)); return c; }

test('Zu zweit mit Code, wiederkommen, aufräumen', async () => {
  const s = await starte({ port: 0, abwesend: 1, log() {} });
  try {
    assert.equal(await (await fetch(`http://127.0.0.1:${s.port}/welt/gesund`)).text(), `ok ${VERSION}`);
    const a = await verbinde(s.port, { t: 'neu', name: 'Ada' }).bis((c) => c.da && c.z, 'neue Runde'); assert.match(a.da.code, /^[A-Z]{4}$/); await a.bis((c) => c.kurz?.uhr > 0.2, 'allein geht es schon los');
    const x = await verbinde(s.port, { t: 'rein', code: 'QQQQ' }).bis((c) => c.nein, 'Absage'); x.ws.close();
    const b = await verbinde(s.port, { t: 'rein', code: a.da.code.toLowerCase(), name: 'Bo' }).bis((c) => c.z && c.kurz?.uhr > 0, 'Beginn'); assert.equal(Object.keys(b.z.spieler).length, 2); await a.bis((c) => c.z.spieler[b.da.id], 'Ada sieht Bo');
    a.sag({ t: 'p', x: 1, y: 0.3, z: 9, w: 1, g: 1 }); await b.bis((c) => c.kurz.sp[a.da.id][0] === 1, 'Ada bewegt sich bei Bo'); const v = b.k; await warte(1000); assert.ok(b.k - v >= 12 && b.k - v <= 18, `${b.k - v} Meldungen pro Sekunde`);
    b.ws.close(); await a.bis((c) => c.z.spieler[b.da.id].fort, 'Bo ist kurz fort'); const c = await verbinde(s.port, { t: 'zurueck', code: a.da.code, id: b.da.id, schluessel: b.da.schluessel }).bis((c) => c.da && c.z, 'Bo kommt wieder'); assert.equal(c.da.id, b.da.id); assert.ok(!c.z.spieler[b.da.id].fort);
    const d = await verbinde(s.port, { t: 'zurueck', code: a.da.code, id: b.da.id, schluessel: 'falsch' }).bis((c) => c.nein, 'fremder Schlüssel'); d.ws.close();
    a.ws.close(); c.ws.close(); for (let i = 0; i < 100 && s.runden.size; i++) await warte(50); assert.equal(s.runden.size, 0, 'leere Runden verschwinden');
  } finally { await s.zu(); }
});
test('Bis zu vier Leute in einer Runde, die fünfte Person bekommt eine Absage', async () => {
  const s = await starte({ port: 0, log() {} }); try { const a = await verbinde(s.port, { t: 'neu', name: 'Ada' }).bis((c) => c.z, 'Runde'), L = await Promise.all(['Bo', 'Cy', 'Di'].map((name) => verbinde(s.port, { t: 'rein', code: a.da.code, name }).bis((c) => c.z, name))); await a.bis((c) => Object.keys(c.z.spieler).length === 4, 'Ada sieht alle'); assert.deepEqual(Object.values(a.z.spieler).map((p) => p.farbe).sort(), [0, 1, 2, 3]); const e = await verbinde(s.port, { t: 'rein', code: a.da.code, name: 'Ed' }).bis((c) => c.nein, 'Absage'); assert.match(e.nein, /kein Platz/); L[0].sag({ t: 'geh' }); await a.bis((c) => Object.keys(c.z.spieler).length === 3, 'eine geht'); const f = await verbinde(s.port, { t: 'rein', code: a.da.code, name: 'Ed' }).bis((c) => c.z, 'jetzt ist Platz'); assert.equal(Object.keys(f.z.spieler).length, 4); } finally { await s.zu(); }
});
test('Mehr als sechs Runden gleichzeitig, und eine Obergrenze', async () => {
  const s = await starte({ port: 0, maxRunden: 9, log() {} }); try { const L = await Promise.all(Array.from({ length: 9 }, () => verbinde(s.port, { t: 'neu', name: 'x' }).bis((c) => c.z, 'Runde'))); assert.equal(new Set(L.map((c) => c.da.code)).size, 9); const v = await verbinde(s.port, { t: 'neu' }).bis((c) => c.nein, 'voll'); assert.match(v.nein, /kein Platz/); } finally { await s.zu(); }
});
test('Live kommen nur Verbindungen von skarvar.com herein, lokal auch localhost und das eigene Netz', async () => {
  const klopf = (port, headers) => new Promise((f) => { const w = new WebSocket(`ws://127.0.0.1:${port}/welt`, { headers }); w.on('open', () => { w.close(); f('offen'); }); w.on('unexpected-response', (_, a) => { f(a.statusCode); w.terminate(); }); w.on('error', () => f('zu')); });
  const live = await starte({ port: 0, herkunft: ['https://skarvar.com'], log() {} }), lokal = await starte({ port: 0, log() {} }); try {
    assert.equal(await klopf(live.port, { Origin: 'https://skarvar.com' }), 'offen'); for (const o of ['https://boese.example', 'http://skarvar.com', 'https://skarvar.com.boese.example', 'null']) assert.equal(await klopf(live.port, { Origin: o }), 403, o); assert.equal(await klopf(live.port, {}), 403, 'ohne Herkunft'); assert.equal(await (await fetch(`http://127.0.0.1:${live.port}/welt/gesund`)).text(), `ok ${VERSION}`, 'gesund geht ohne Herkunft');
    assert.equal(await klopf(lokal.port, { Origin: 'http://localhost:8130' }), 'offen'); assert.equal(await klopf(lokal.port, { Origin: 'http://192.168.1.20:8130', Host: '192.168.1.20:8130' }), 'offen'); assert.equal(await klopf(lokal.port, { Origin: 'https://boese.example' }), 403);
  } finally { await Promise.all([live.zu(), lokal.zu()]); }
});
