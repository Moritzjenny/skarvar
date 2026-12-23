// Woher der Zustand einer Welt kommt.
//   Fern: vom Spielserver, für geteilte Welten. Er sichert sie auch.
//   Nah:  gerechnet hier im Browser, für alles, was man allein spielt, und zum Testen mit zwei Figuren (?zwei). Gehört die Welt ins Konto, sichert sie sich laufend selbst.
// Beide lassen sich gleich bedienen: z, gel, id, name, code, ereignisse, schritt, pose, tun, zu.
import { ABDRUCK, BALKEN, FEUER, VERSION } from '../gemeinsam/daten.js';
import { tempo } from '../gemeinsam/aktionen.js';
import { erzeugeGelaende } from '../gemeinsam/gelaende.js';
import { kurzform } from '../gemeinsam/stand.js';
import { Welt, trageEin } from '../gemeinsam/welt.js';

const WELT = /(^|\.)skarvar\.com$/.test(location.hostname) ? 'wss://play.skarvar.com/welt' : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/welt`;
/** So lange klopft der Browser nach einem Abbruch wieder an (ms), so lange wartet er beim ersten Mal, und so oft wird gesichert (Sekunden) */
const GEDULD = 180000, FRIST = /[?&]probe/.test(location.search) ? 40000 : 8000, SICHERT = 20, fehler = (text) => Object.assign(new Error(text), { status: 0 }), rund = (x) => Math.round(x * 1000) / 1000;
const STUMM = 'Der Spielserver antwortet gerade nicht. Versuch es in einer Minute nochmals.', ANDERS = 'Das Spiel wurde erneuert. Bitte lade die Seite neu.';

/** Wirft einen Fehler, wenn der Spielserver nicht da ist oder eine andere Version spricht. Das prüft man, bevor man eine Welt teilt: Danach geht es nur noch mit ihm */
export async function pruefeServer() { let t; try { t = (await (await fetch(WELT.replace(/^ws/, 'http') + '/gesund', { cache: 'no-store', signal: AbortSignal.timeout(FRIST) })).text()).trim(); } catch { t = ''; } if (!t.startsWith('ok ')) throw fehler(STUMM); if (t !== `ok ${VERSION}`) throw fehler(ANDERS); }

export class Fern {
  /** stand(text): kurze Meldung zur Verbindung. vorbei(text): Hier geht es nicht weiter, zurück ins Lager. gel: das Gelände, wenn man schon in diesem Wald steht */
  constructor({ stand, vorbei, gel = null }) { Object.assign(this, { stand, vorbei, gel, z: null, id: null, code: '', name: '', ereignisse: [], getrennt: 0, neuDa: false, zuletzt: 0, voll: 0, alt: '', aus: false, erst: null }); }
  /** ich: { ausweis, name, farbe, aussehen }. Gelingt, sobald der erste Zustand da ist */
  beginne({ ausweis, name, farbe, aussehen }, code) {
    this.gruss = { t: 'rein', code, ausweis, name, farbe, aussehen };
    return new Promise((ja, nein) => {
      const fertig = (f) => { clearTimeout(frist); this.erst = null; f(); }, frist = setTimeout(() => this.erst?.nein(STUMM), FRIST);
      this.erst = { ja: () => fertig(() => ja(this)), nein: (text) => fertig(() => { this.aus = true; this.ws?.close(); nein(fehler(text)); }) }; this.oeffne();
    });
  }
  oeffne() { let ws; try { ws = this.ws = new WebSocket(WELT); } catch { return this.erst?.nein(STUMM); } ws.onopen = () => ws.send(JSON.stringify(this.gruss)); ws.onmessage = (e) => { if (this.ws === ws && !this.aus) this.nimm(JSON.parse(e.data)); }; ws.onclose = () => { if (this.ws === ws && !this.aus) this.verloren(); }; }
  verloren() {
    if (this.erst) return this.erst.nein(STUMM); if (!this.getrennt) { this.getrennt = Date.now(); this.stand('Verbindung verloren. Ich versuche es weiter …'); }
    if (Date.now() - this.getrennt > GEDULD) return this.schluss('Die Verbindung ist abgerissen. Deine Welt ist gesichert.'); setTimeout(() => { if (!this.aus) this.oeffne(); }, 1000);
  }
  schluss(text) { this.zu(); this.vorbei(text); }
  nimm(m) {
    if (m.t === 'da') {
      if (m.version !== VERSION || (ABDRUCK && m.regeln && m.regeln !== ABDRUCK)) return this.erst ? this.erst.nein(ANDERS) : this.schluss(ANDERS); Object.assign(this, { id: m.id, code: m.code, name: m.name }); if (this.getrennt) { this.getrennt = 0; this.neuDa = true; this.stand('Wieder da.'); }
    } else if (m.t === 'z') { if (this.gel?.seed !== m.z.seed) this.gel = erzeugeGelaende(m.z.seed); this.z = m.z; this.erst?.ja(); }
    else if (m.t === 'k' && this.z) { trageEin(this.z, m.k); if (m.e) this.ereignisse.push(...m.e); }
    else if (m.t === 'nein') { if (this.erst) this.erst.nein(m.text); else this.schluss(m.text); }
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
  /** Wer selbst geht, sagt es. Sonst stünde die Figur noch eine Minute da */
  zu() { this.sende({ t: 'geh' }); this.aus = true; this.ws?.close(); }
}

let physik = null;
/** Jolt sind rund 600 KB, darum erst laden, wenn wirklich hier gerechnet wird */
export const ladePhysik = () => (physik ||= import('jolt-physics/wasm').then(({ default: jolt }) => jolt({ locateFile: () => JOLT_DATEI })).catch((e) => { physik = null; throw e; }));

export class Nah {
  /** lege({ stand, kurz }, eilig): legt den Spielstand ins Konto. Ohne das spielt man nur für den Augenblick */
  constructor({ name = '', lege = null, stand = () => {}, vorbei = () => {}, zwei = false } = {}) { Object.assign(this, { name, lege, stand, vorbei, zwei, nah: true, id: 'a', code: '', ereignisse: [], rest: 0, getrennt: 0, seither: 0, liegt: '', kette: Promise.resolve() }); }
  /** alt: ein gespeicherter Stand, dort geht es weiter. Sonst ein frischer Wald */
  async beginne(ich, seed, alt = null) { const J = await ladePhysik(); this.id = ich.kennung || 'a'; this.welt = new Welt(J, seed, alt); this.welt.dazu(this.id, ich.name, ich); if (this.zwei) this.welt.dazu('b', 'Bo'); this.gel = this.welt.gel; return this; }
  /** Sichert jetzt, immer eins nach dem andern. eilig: Die Seite geht vielleicht gerade zu, dann muss es sofort hinaus */
  sichere(eilig = false) {
    this.seither = 0; const lege = async () => {
      const z = this.welt?.z, marke = z && `${z.runde} ${z.t.toFixed(1)} ${z.v} ${z.ende}`; if (!this.lege || !z || marke === this.liegt) return;
      try { await this.lege({ stand: JSON.stringify(this.welt.sichere()), kurz: kurzform(z) }, eilig); this.liegt = marke; if (this.stockt) { this.stockt = false; this.stand('Jetzt ist wieder alles gesichert.'); } }
      catch (e) { if ([401, 404, 409].includes(e.status)) { this.lege = null; this.vorbei(e.message); } else if (!this.stockt) { this.stockt = true; this.stand('Gerade kann ich nicht sichern. Ich versuche es weiter.'); } }
    }; return eilig ? lege() : (this.kette = this.kette.then(lege));
  }
  get z() { return this.welt.z; } get t() { return this.welt.z.t + (this.z.ende || this.z.pause ? 0 : this.rest); }
  pose(o) { this.welt.pose(this.id, o); } tun(b) { this.welt.tun(this.id, b); }
  schritt(dt) { if ((this.seither += dt) > SICHERT) this.sichere(); if (this.zwei) this.andere(dt); this.rest = Math.min(0.25, this.rest + dt); while (this.rest >= 1 / 30) { this.rest -= 1 / 30; this.welt.schritt(1 / 30); } this.ereignisse.push(...this.welt.ereignisse.splice(0)); }
  wechsle() { this.id = this.id === 'a' ? 'b' : 'a'; }
  /** Nur mit ?zwei: Die andere Figur bleibt bei ihrer Aufgabe, trägt mit, dreht weiter und pustet im richtigen Moment */
  andere(dt) {
    const z = this.z, id = this.id === 'a' ? 'b' : 'a', p = z.spieler[id], ich = z.spieler[this.id], f = z.feuer, s = p?.traegt && z.stuecke[p.traegt.stueck]; if (!p || p.liegt) return;
    if (s?.griff.a && s.griff.b) { const dx = p.x - ich.x, dz = p.z - ich.z, d = Math.hypot(dx, dz) || 1, zx = ich.x + dx / d * BALKEN.griff, zz = ich.z + dz / d * BALKEN.griff, l = Math.hypot(zx - p.x, zz - p.z), k = l ? Math.min(1, 4 * dt / l) : 0, x = p.x + (zx - p.x) * k, q = p.z + (zz - p.z) * k; this.welt.pose(id, { x, z: q, y: this.gel.hoehe(x, q), w: l > 0.02 ? Math.atan2(zx - p.x, zz - p.z) : p.w, g: l > 0.02 ? 1 : 0 }); }
    if (p.tut?.art === 'bohren' && ich.tut?.art === 'halten' && z.t > (this.dreh || 0) + 0.16) { this.dreh = z.t; this.welt.tun(id, { a: 'dreh' }); } if (p.tut?.art === 'halten' && f.glut > FEUER.glut - 0.04) this.welt.tun(id, { a: 'puste' });
  }
  async zu() { await this.sichere(); this.welt.ende(); this.welt = null; }
}
