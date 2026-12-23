// Woher der Zustand der Runde kommt.
//   Fern: vom Spielserver. So kann jemand mit dem Code dazukommen.
//   Nah:  dieselbe Welt hier im Browser. Wenn der Spielserver nicht erreichbar ist (eine Figur), oder zum Testen mit zwei Figuren (?zwei).
import { ABDRUCK, BALKEN, FEUER, VERSION } from '../gemeinsam/daten.js';
import { tempo } from '../gemeinsam/aktionen.js';
import { erzeugeGelaende } from '../gemeinsam/gelaende.js';
import { Welt, trageEin } from '../gemeinsam/welt.js';

const WELT = /(^|\.)skarvar\.com$/.test(location.hostname) ? 'wss://play.skarvar.com/welt' : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/welt`;
const MERK = 'skarvar.runde', GEDULD = 58, FRIST = /[?&]probe/.test(location.search) ? 40000 : 6000, fehler = (art, text) => Object.assign(new Error(text), { art }), rund = (x) => Math.round(x * 1000) / 1000;
/** Die Runde, in der man vor dem Neuladen war (gilt nur für diesen Browser-Tab) */
export const letzteRunde = () => { try { return JSON.parse(sessionStorage.getItem(MERK)); } catch { return null; } };
export const vergiss = () => { try { sessionStorage.removeItem(MERK); } catch { /* ohne Speicher geht es auch */ } };

/** Ist der Spielserver da, und spricht er dieselbe Version? «da», «anders» oder «weg». Antwortet er nicht innert FRIST (ms), spielt man allein im Browser; die Probe wartet länger */
export async function pruefeServer() {
  try { const a = await fetch(WELT.replace(/^ws/, 'http') + '/gesund', { cache: 'no-store', signal: AbortSignal.timeout(FRIST - 2000) }), t = (await a.text()).trim(); return !a.ok || !t.startsWith('ok ') ? 'weg' : t === `ok ${VERSION}` ? 'da' : 'anders'; } catch { return 'weg'; }
}

export class Fern {
  /** stand(text): kurze Meldung zur Verbindung. vorbei(text): die Runde ist zu Ende, zurück zur Startseite */
  constructor({ stand, vorbei }) { Object.assign(this, { stand, vorbei, z: null, gel: null, id: null, code: '', ereignisse: [], getrennt: 0, zuletzt: 0, voll: 0, alt: '', aus: false, erst: null }); }
  /** erste: { t: 'neu' | 'rein' | 'zurueck', … }. Gelingt, sobald der erste Zustand da ist */
  beginne(erste) {
    return new Promise((ja, nein) => {
      const fertig = (f) => { clearTimeout(frist); this.erst = null; f(); }, frist = setTimeout(() => this.erst?.nein('weg', 'Der Spielserver antwortet nicht.'), FRIST);
      this.erst = { ja: () => fertig(() => ja(this)), nein: (art, text) => fertig(() => { this.aus = true; this.ws?.close(); nein(fehler(art, text)); }) }; this.oeffne(erste);
    });
  }
  oeffne(erste) { let ws; try { ws = this.ws = new WebSocket(WELT); } catch { return this.erst?.nein('weg', 'Der Spielserver antwortet nicht.'); } ws.onopen = () => ws.send(JSON.stringify(erste)); ws.onmessage = (e) => { if (this.ws === ws && !this.aus) this.nimm(JSON.parse(e.data)); }; ws.onclose = () => { if (this.ws === ws && !this.aus) this.verloren(); }; }
  verloren() {
    if (this.erst) return this.erst.nein('weg', 'Der Spielserver antwortet nicht.'); if (!this.getrennt) { this.getrennt = Date.now(); this.stand('Verbindung verloren. Ich versuche es weiter …'); }
    if (Date.now() - this.getrennt > GEDULD * 1000) return this.schluss('Die Verbindung ist abgerissen.'); setTimeout(() => { if (!this.aus) this.oeffne({ t: 'zurueck', code: this.code, id: this.id, schluessel: this.schluessel }); }, 1000);
  }
  schluss(text) { this.zu(); this.vorbei(text); }
  nimm(m) {
    if (m.t === 'da') {
      if (m.version !== VERSION || (ABDRUCK && m.regeln && m.regeln !== ABDRUCK)) return this.erst ? this.erst.nein('anders', 'Der Spielserver hat eine andere Version.') : this.schluss('Das Spiel wurde erneuert. Bitte lade die Seite neu.');
      this.id = m.id; this.code = m.code; this.schluessel = m.schluessel; if (this.getrennt) { this.getrennt = 0; this.stand('Wieder da.'); } try { sessionStorage.setItem(MERK, JSON.stringify({ code: m.code, id: m.id, schluessel: m.schluessel })); } catch { /* dann halt nicht */ }
    } else if (m.t === 'z') { if (this.gel?.seed !== m.z.seed) this.gel = erzeugeGelaende(m.z.seed); this.z = m.z; this.erst?.ja(); }
    else if (m.t === 'k' && this.z) { trageEin(this.z, m.k); if (m.e) this.ereignisse.push(...m.e); }
    else if (m.t === 'nein') { if (this.erst) this.erst.nein('nein', m.text); else this.schluss(m.text); }
  }
  sende(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  get t() { return this.z.t; }
  /** Zwischen zwei Meldungen laufen die Uhren hier weiter, sonst rucken Bewegungen */
  schritt(dt) { const z = this.z; if (z.ende || z.pause || this.getrennt) return; z.t += dt; z.uhr += dt * tempo(z); }
  /** sofort: vor einem Handgriff, damit der Server mit dem Ort prüft, an dem man wirklich steht */
  pose(o, sofort) {
    const p = this.z.spieler[this.id], jetzt = performance.now(); if (p) Object.assign(p, { x: o.x, y: o.y, z: o.z, w: o.w, g: o.g }); if (!sofort && jetzt - this.zuletzt < 64) return; this.zuletzt = jetzt;
    const m = { t: 'p', x: rund(o.x), y: rund(o.y), z: rund(o.z), w: rund(o.w), g: rund(o.g), r: this.z.runde }, t = JSON.stringify(m); if (t === this.alt && jetzt - this.voll < 1000) return; this.alt = t; this.voll = jetzt; this.sende(m);
  }
  tun(b) { this.sende({ t: 'b', b }); }
  /** Wer selbst geht, sagt es, damit niemand eine Minute auf ihn wartet */
  zu() { this.sende({ t: 'geh' }); this.aus = true; vergiss(); this.ws?.close(); }
}

let physik = null;
/** Jolt sind rund 600 KB, darum erst laden, wenn wirklich hier gerechnet wird */
export const ladePhysik = () => (physik ||= import('jolt-physics/wasm').then(({ default: jolt }) => jolt({ locateFile: () => JOLT_DATEI })).catch((e) => { physik = null; throw e; }));

export class Nah {
  constructor({ zwei = false } = {}) { this.zwei = zwei; this.nah = true; this.id = 'a'; this.code = ''; this.ereignisse = []; this.rest = 0; this.getrennt = 0; }
  async beginne(ich, seed) { const J = await ladePhysik(); this.welt = new Welt(J, seed); this.welt.dazu('a', ich.name, ich); if (this.zwei) this.welt.dazu('b', 'Bo'); this.gel = this.welt.gel; return this; }
  get z() { return this.welt.z; } get t() { return this.welt.z.t + (this.z.ende || this.z.pause ? 0 : this.rest); }
  pose(o) { this.welt.pose(this.id, o); } tun(b) { this.welt.tun(this.id, b); }
  schritt(dt) { if (this.zwei) this.andere(dt); this.rest = Math.min(0.25, this.rest + dt); while (this.rest >= 1 / 30) { this.rest -= 1 / 30; this.welt.schritt(1 / 30); } this.ereignisse.push(...this.welt.ereignisse.splice(0)); }
  wechsle() { this.id = this.id === 'a' ? 'b' : 'a'; }
  /** Nur mit ?zwei: Die andere Figur bleibt bei ihrer Aufgabe, trägt mit, dreht weiter und pustet im richtigen Moment */
  andere(dt) {
    const z = this.z, id = this.id === 'a' ? 'b' : 'a', p = z.spieler[id], ich = z.spieler[this.id], f = z.feuer, s = p?.traegt && z.stuecke[p.traegt.stueck]; if (!p || p.liegt) return;
    if (s?.griff.a && s.griff.b) { const dx = p.x - ich.x, dz = p.z - ich.z, d = Math.hypot(dx, dz) || 1, zx = ich.x + dx / d * BALKEN.griff, zz = ich.z + dz / d * BALKEN.griff, l = Math.hypot(zx - p.x, zz - p.z), k = l ? Math.min(1, 4 * dt / l) : 0, x = p.x + (zx - p.x) * k, q = p.z + (zz - p.z) * k; this.welt.pose(id, { x, z: q, y: this.gel.hoehe(x, q), w: l > 0.02 ? Math.atan2(zx - p.x, zz - p.z) : p.w, g: l > 0.02 ? 1 : 0 }); }
    if (p.tut?.art === 'bohren' && ich.tut?.art === 'halten' && z.t > (this.dreh || 0) + 0.16) { this.dreh = z.t; this.welt.tun(id, { a: 'dreh' }); } if (p.tut?.art === 'halten' && f.glut > FEUER.glut - 0.04) this.welt.tun(id, { a: 'puste' });
  }
  zu() { this.welt.ende(); }
}
