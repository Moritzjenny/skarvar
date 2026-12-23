// Ein Browser ohne Bild: spricht mit dem Spielserver wie src/spiel/netz.js
import WebSocket from 'ws';
export const warte = (ms) => new Promise((f) => setTimeout(f, ms));
/** erste: die Nachricht beim Anklopfen. bis(f): wartet, bis f etwas Wahres sagt */
export function verbinde(port, erste, kopf = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/welt`, { headers: kopf }), c = { ws, k: 0, e: [], sag: (m) => ws.send(JSON.stringify(m)) }; ws.on('open', () => c.sag(erste)); ws.on('error', () => {});
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'da') c.da = m; if (m.t === 'z') c.z = m.z; if (m.t === 'k') { c.k++; c.kurz = m.k; c.e.push(...(m.e || [])); } if (m.t === 'nein') c.nein = m.text; });
  c.bis = async (f, was) => { for (let i = 0; i < 300; i++) { if (f(c)) return c; await warte(20); } throw new Error('Wartet vergeblich: ' + was); }; return c;
}
