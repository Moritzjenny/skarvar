// Klingenspiel: aus einem Feuerstein Splitter schlagen, bis nur die Klinge bleibt. Kurz drücken gibt einen kleinen Splitter, lang drücken einen grossen.
// Wer zu viel von der Klinge wegschlägt, zerbricht sie. Gemeldet wird, wie viele Stücke der Klinge fehlen. Gezeichnet wird in src/bild/rohling.js.
import { KLINGE } from '../gemeinsam/daten.js';
import { wuerfel } from '../gemeinsam/gelaende.js';
/** So viele Stücke ist der Stein breit und hoch. REST: So wenige ausserhalb der Linie fallen am Schluss von selbst ab. LETZTE: Ab hier leuchtet, was noch weg muss */
const B = 13, H = 16, REST = 3, LETZTE = 14;
/** Abstand zur gezeichneten Linie in Stücken, innen negativ: oben die breite Schneide, unten der schmale Nacken. Dieselbe Form haben form() in src/bild/rohling.js und klingenform in kunst/lager.py */
const form = (x, y) => { const u = Math.abs(x - 6.5), t = Math.min(1, Math.max(0, (y - 2.5) / 11)); return Math.max(u - 1.75 - 1.55 * Math.pow(1 - t, 1.3), 1.8 + 0.16 * u * u - y, y - 14); };
/** Die vier Ecken dieser Form */
const SPITZEN = [[4.75, 14], [8.25, 14], [3.36, 3.38], [9.64, 3.38]];
const NEBENAN = [[1, 0], [-1, 0], [0, 1], [0, -1]], RINGSUM = [...NEBENAN, [-1, -1], [1, -1], [-1, 1], [1, 1]];
/** Auf dem kürzesten Weg zur Linie: sechs Schritte gegen die Steigung des Abstands */
const zurLinie = (x, y) => { for (let i = 0; i < 6; i++) { const f = form(x, y), a = (form(x + 0.01, y) - f) / 0.01, b = (form(x, y + 0.01) - f) / 0.01, g = a * a + b * b || 1; x -= f * a / g; y -= f * b / g; } return [x, y, 1]; };

/** Ein neuer Stein: Ecken P und Stücke G. Jede Ecke zwischen Klinge und Abfall liegt genau auf der gezeichneten Linie (dritte Zahl 1). So bricht der Stein dort, wo man es sieht, und was darüber hinausragt, muss weg */
export function neuerStein(z) {
  const R = B + 1, G = Array.from({ length: B * H }, (_, i) => { const x = i % B, y = Math.floor(i / B), k = form(x + 0.5, y + 0.5) <= 0; return { x, y, k, da: k || Math.hypot((x - 6) / 6.4, (y - 7.5) / 8) + (z() - 0.5) * 0.1 < 1, kruste: false }; }), stueck = (x, y) => (x < 0 || y < 0 || x >= B || y >= H ? null : G[y * B + x]);
  for (const o of G) o.kruste = o.da && !o.k && RINGSUM.some(([a, b]) => !stueck(o.x + a, o.y + b)?.da);
  const linie = new Map(), kante = (i, j) => { for (const [a, b] of [[i, j], [j, i]]) linie.set(a, [...(linie.get(a) || []), b]); };      // je Ecke auf der Linie ihre zwei Nachbarn
  for (const { x, y, k } of G) if (k) for (const [a, b, i, j] of [[0, -1, 0, 1], [1, 0, 1, R + 1], [0, 1, R, R + 1], [-1, 0, 0, R]]) if (!stueck(x + a, y + b)?.k) kante(y * R + x + i, y * R + x + j);
  const P = Array.from({ length: R * (H + 1) }, (_, i) => { const x = i % R, y = Math.floor(i / R), w = RINGSUM.some(([a, b]) => linie.has(i + b * R + a)) ? 0.3 : 0.62, p = [x + (z() - 0.5) * w, y + (z() - 0.5) * w]; return linie.has(i) ? zurLinie(x, y) : p; });
  const fest = SPITZEN.map((s) => { const [i] = [...linie.keys()].sort((a, b) => Math.hypot(P[a][0] - s[0], P[a][1] - s[1]) - Math.hypot(P[b][0] - s[0], P[b][1] - s[1])); P[i] = [...s, 1]; return i; });
  for (let n = 0; n < 12; n++) for (const [i, [a, b]] of linie) if (!fest.includes(i)) P[i] = zurLinie((2 * P[i][0] + P[a][0] + P[b][0]) / 4, (2 * P[i][1] + P[a][1] + P[b][1]) / 4);      // gleichmässig der Linie entlang verteilen
  return { P, G };
}

export class Klingenspiel {
  /** bild: zeigt den Stein. sag: zeigt einen Satz. splitter, fertig, bruch, zu: was dann geschieht */
  constructor(leinwand, bild, { sag, splitter, fertig, bruch, zu }) {
    Object.assign(this, { bild, sag, splitter, fertig, bruch, beimSchliessen: zu, offen: false, druck: 0, maus: null, zahl: 0, seit: 0, still: 0, weg: 0, vorbei: 0, G: null });
    const wo = (e) => { this.maus = { x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 }; };
    addEventListener('pointermove', (e) => { if (this.offen) wo(e); }); leinwand.addEventListener('pointerdown', (e) => { if (!this.offen) return; wo(e); this.druck = e.timeStamp || performance.now(); e.preventDefault(); });      // Zeit der Maus, nicht des Bildes: Ruckelt es, bleibt ein kurzer Schlag kurz
    addEventListener('pointerup', (e) => { if (this.offen && this.druck) this.schlag(((e.timeStamp || performance.now()) - this.druck) / 1000); this.druck = 0; });
  }
  /** So viele Stücke ragen noch über die Linie hinaus */
  get rest() { return this.G ? this.G.reduce((n, o) => n + (o.da && !o.k ? 1 : 0), 0) : 0; }
  /** w: Blickrichtung der Person vor dem Stein. Einen angefangenen Stein schlägt man weiter */
  oeffne(w) {
    const halb = this.G && !this.vorbei; Object.assign(this, { offen: true, druck: 0, seit: 0, still: 0 }); if (halb) this.bild.stein.leg(w);
    else { this.zahl++; this.vorbei = this.weg = 0; const z = wuerfel(this.zahl * 77 + 5); Object.assign(this, neuerStein(z)); this.bild.stein.leg(w, z); }
    this.sage();
  }
  /** vergiss: Auch ein angefangener Stein ist weg, für eine neue Nacht */
  schliesse(vergiss) { if (vergiss) this.G = null; if (!this.offen) return; this.offen = false; this.bild.stein.weg(); this.sag(''); this.beimSchliessen(); }
  zelle(x, y) { return x < 0 || y < 0 || x >= B || y >= H ? null : this.G[y * B + x]; }
  amRand(o) { return NEBENAN.some(([a, b]) => !this.zelle(o.x + a, o.y + b)?.da); }
  zeiger() { return this.maus && this.bild.stein.zeigt(this.bild.kamera, this.maus.x, this.maus.y, B, H); }
  /** Schlagen kann man nur am Rand: das nächste Randstück beim Mauszeiger. An der Linie gilt im Zweifel das Stück aussen */
  ziel(q = this.zeiger()) { if (!q) return null; let best = null, d = 2.4; for (const z of this.G) { if (!z.da || !this.amRand(z)) continue; const e = Math.hypot(z.x + 0.5 - q.x, z.y + 0.5 - q.y) + (z.k ? 0.45 : 0); if (e < d) { d = e; best = z; } } return best; }
  weite(t) { return t < 0.2 ? 0.4 : t < 0.55 ? 1.45 : 2.35; }
  trifft(z, r) { return this.G.filter((o) => o.da && Math.hypot(o.x - z.x, o.y - z.y) <= r); }
  schlag(t) {
    const z = !this.vorbei && this.ziel(); if (!z) return; const L = this.trifft(z, this.weite(t)); this.bild.stein.schlage(z, this.weite(t)); for (const o of L) { this.wirf(o); if (o.k) this.weg++; } this.splitter(L.length); this.still = 0;
    if (this.weg > KLINGE.bricht) this.ende(false); else if (this.rest <= REST) this.ende(true); else this.sage();
  }
  /** Wie viel noch weg muss, und eine Warnung, wenn die Klinge leidet */
  sage() {
    const n = this.rest, au = this.weg > KLINGE.bricht - 2 ? 'Vorsicht, noch so ein Schlag und sie bricht. ' : this.weg ? 'Die Klinge hat eine Scharte. ' : '';
    this.sag(au || n <= LETZTE ? `${au}Noch ${n} Stücke ausserhalb der Linie.` : this.zahl === 1 ? `Schlag alles weg, was über die helle Linie ragt: noch ${n} Stücke. Kurz klicken: kleiner Splitter. Lang drücken: grosser, aber riskant.` : `Weit weg von der Linie gross, nah daran klein. Noch ${n} Stücke.`);
  }
  wirf(o, kraft) { o.da = false; this.bild.stein.wirf(o, B, H, kraft); }
  ende(gut) {
    this.vorbei = performance.now(); this.bild.stein.kreide.value = 0; for (const o of this.G) if (o.da && (!gut || !o.k)) this.wirf(o, 1.5); const g = gut ? KLINGE.guete(this.weg) : 0;
    this.sag(['Zu gierig. Der Stein ist zerbrochen.', 'Eine grobe Klinge. Sie schneidet, aber nur mit Mühe.', 'Eine gute Klinge.', 'Eine saubere Klinge. Schärfer geht es nicht.'][g]); if (gut) this.fertig(g); else this.bruch();
  }
  /** Ein Stück auf dem Schirm, in Punkten der Seite */
  schirm(o) { const p = this.bild.stein.schirm(this.bild.kamera, o.x, o.y, B, H); return { x: p.x * innerWidth, y: p.y * innerHeight }; }
  /** Jedes Bild. Sind nur noch wenige Stücke übrig oder zögert man, leuchten sie sanft auf */
  zeichne(dt) {
    const s = this.bild.stein; if (!s) return; if (!this.offen) { s.stelle(dt, null, 0, B, H); return; } this.seit += dt; this.still += dt; const q = this.zeiger(), t = this.druck ? (performance.now() - this.druck) / 1000 : 0, z = !this.vorbei && this.ziel(q);
    const hilfe = !this.vorbei && (this.rest <= LETZTE || this.still > 6) ? 0.55 - 0.45 * Math.cos(this.seit * 3) : 0; s.hilfe.value += (hilfe - s.hilfe.value) * Math.min(1, dt * 6);
    s.forme(this.G, this.P, B, H, z ? this.trifft(z, this.weite(t)) : null); s.stelle(dt, this.vorbei ? null : q, Math.min(1, t / 0.6), B, H); if (this.vorbei && performance.now() - this.vorbei > 1900) this.schliesse();
  }
}
