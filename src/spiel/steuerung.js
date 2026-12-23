// Tasten, Maus, Gehen und der Blick aus den eigenen Augen.
import { BALKEN, SPRUNG, TEMPO } from '../gemeinsam/daten.js';
import { RAND, niedrig, sperre, stufe } from '../gemeinsam/gelaende.js';
const GEHT = { KeyW: 'vor', ArrowUp: 'vor', KeyS: 'rueck', ArrowDown: 'rueck', KeyA: 'links', ArrowLeft: 'links', KeyD: 'rechts', ArrowRight: 'rechts', ShiftLeft: 'rennt', ShiftRight: 'rennt' };
/** Augenhöhe in Metern */
export const AUGE = { steht: 1.62, kniet: 1.08, sitzt: 1.0, liegt: 0.28 };
const HOCH = 1.35, TIEF = -1.35, winkel = (w) => ((w + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

/** Das schräge Dach: lx quer, lz nach vorn, hoch: Unterkante über dem Boden. Ohne Balken gibt es keins */
export function unterDach(gel, z, p) { const D = gel.orte.dach, c = Math.cos(D.w), s = Math.sin(D.w), dx = p.x - D.x, dz = p.z - D.z, lx = dx * c - dz * s, lz = dx * s + dz * c; return z.dach.balken < 2 || Math.abs(lx) > 1.75 || lz < -1.8 || lz > 1.5 ? null : { lx, lz, c, s, hoch: 0.43 + (lz + 1.6) * 0.491 + gel.hoehe(D.x, D.z) - gel.hoehe(p.x, p.z) }; }

export class Steuerung {
  constructor(leinwand) {
    this.leinwand = leinwand; document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) this.absicht = false; else { if (!this.absicht) this.verloren(); this.absicht = false; } });      // Escape gibt die Maus frei: Dann macht das Spiel Pause
    this.an = new Set(); this.kw = 2.4; this.kp = -0.06; this.aktiv = this.frei = false; this.taste = this.los = this.verloren = () => {}; this.empfindlich = 0.0023; this.v = this.phase = this.wipp = this.dreh = this.renn = 0; this.schritt = this.gelandet = 0; this.auge = AUGE.steht; this.steh(); const zieht = { an: false };
    addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName) || e.metaKey || e.ctrlKey) return; if (this.aktiv && ['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (GEHT[e.code]) this.an.add(GEHT[e.code]); if (!e.repeat) this.taste(e.code); });
    addEventListener('keyup', (e) => { if (GEHT[e.code]) this.an.delete(GEHT[e.code]); this.los(e.code); }); addEventListener('blur', () => { this.an.clear(); this.los('KeyE'); });
    leinwand.addEventListener('mousedown', () => { if (!this.aktiv) return; zieht.an = true; if (!this.frei) this.fange(); }); addEventListener('mouseup', () => { zieht.an = false; });
    addEventListener('mousemove', (e) => { if (!this.aktiv || this.frei || !(document.pointerLockElement === leinwand || zieht.an)) return; this.kw -= Math.max(-200, Math.min(200, e.movementX)) * this.empfindlich; this.kp = Math.max(TIEF, Math.min(HOCH, this.kp - Math.max(-200, Math.min(200, e.movementY)) * this.empfindlich)); this.hin = null; });
  }
  /** Neue Runde: Blickrichtung kw, Hände frei */
  beginne(kw) { this.aktiv = true; this.frei = false; this.an.clear(); this.kw = this.altkw = kw; this.kp = -0.06; this.hy = undefined; this.v = 0; this.hin = null; this.auge = AUGE.steht; this.steh(); }
  /** Fest auf dem Boden. vy: Tempo nach oben, knie: so weit federn die Knie nach der Landung ein */
  steh() { this.fliegt = this.flog = false; this.vy = this.wunsch = this.knie = this.knieV = 0; }
  /** Leertaste. Der Wunsch gilt einen Augenblick: Wer kurz vor der Landung drückt, springt gleich wieder ab */
  springe() { this.wunsch = 0.15; }
  fange() { this.leinwand.requestPointerLock?.()?.catch?.(() => {}); }
  loslassen() { this.absicht = true; document.exitPointerLock?.(); }
  /** Den Blick sanft auf etwas lenken (Meter, Welt). Bewegt man die Maus, ist sofort Schluss damit. y null: Die Neigung bleibt */
  schau(x, y, z, sek = 0.7) { this.hin = { x, y, z, sek }; }
  /** Bewegt die eigene Figur. fest: Sie bleibt stehen, weil sie etwas tut */
  geh(p, z, gel, dt, fest, traegt) {
    const A = this.an, vor = (A.has('vor') ? 1 : 0) - (A.has('rueck') ? 1 : 0), quer = (A.has('rechts') ? 1 : 0) - (A.has('links') ? 1 : 0), will = !fest && (vor || quer), s = Math.sin(this.kw), c = Math.cos(this.kw); let dx = s * vor - c * quer, dz = c * vor + s * quer; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const stueck = traegt && z.stuecke[traegt.stueck], andere = stueck && z.spieler[stueck.griff[traegt.ende === 'a' ? 'b' : 'a']]; let hoechst = stueck ? (andere ? TEMPO.tragen : TEMPO.schleifen) : A.has('rennt') && vor > 0 ? TEMPO.rennen : TEMPO.gehen * (vor < 0 ? 0.8 : 1); this.zug = 0; this.schleift = !!stueck && !andere;
    if (andere) { const ax = andere.x - p.x, az = andere.z - p.z, d = Math.hypot(ax, az) || 1, zuviel = d - BALKEN.griff, richtung = (dx * ax + dz * az) / d; this.zug = Math.min(1, Math.max(0, (Math.abs(zuviel) - 0.25) / 1.2)); if (will && richtung * zuviel < 0) hoechst *= 1 - 0.7 * this.zug; if (Math.abs(zuviel) > 0.12) { const k = Math.sign(zuviel) * Math.min(Math.abs(zuviel) * 1.6, will ? 0.5 : 1.3) * dt; p.x += ax / d * k; p.z += az / d * k; } }
    const y = p.y - gel.hoehe(p.x, p.z); if (this.wunsch > 0 && !this.fliegt && !fest && !stueck && !(this.decke < 2.3)) { this.fliegt = true; this.vy = SPRUNG.auf; this.wunsch = 0; this.schritt = 1; } this.wunsch -= dt; const L = niedrig(gel, z), frei = this.fliegt || y > 0.05;      // frei: Wer springt oder schon oben steht, kommt über niedrige Dinge. Vom Boden aus sind sie eine Wand
    this.v += ((will ? hoechst : 0) - this.v) * Math.min(1, dt * (this.fliegt ? 3.5 : will ? 9 : 14)); if (will) { const k = Math.min(1, this.fliegt && this.v > 0.6 ? dt * 3 : dt * 14); this.rx = (this.rx ?? dx) + (dx - (this.rx ?? dx)) * k; this.rz = (this.rz ?? dz) + (dz - (this.rz ?? dz)) * k; } const v = fest && !this.fliegt ? 0 : this.v; if (v > 0.05) { p.x += this.rx * v * dt; p.z += this.rz * v * dt; } p.w = this.kw;
    for (let n = 0; n < 2; n++) { const weg = (x, zz, r) => { const ax = p.x - x, az = p.z - zz, d = Math.hypot(ax, az); if (d < r && d > 1e-4) { p.x = x + ax / d * r; p.z = zz + az / d * r; } }; for (const o of gel.hart) if (!o.h) weg(o.x, o.z, o.r + 0.28); for (const o of L) weg(o.x, o.z, frei ? sperre(o, y + 0.15) : o.r + 0.28); for (const o of gel.pfosten) weg(o.x, o.z, o.r + 0.24); for (const b of gel.baeume) if (!z.gefaellt[b.id] && Math.abs(b.x - p.x) < 1.5 && Math.abs(b.z - p.z) < 1.5) weg(b.x, b.z, b.r + 0.27); }
    let dach = unterDach(gel, z, p); if (dach && dach.lz < -0.45) { const { lx, lz, c, s } = dach, vorn = -0.45 - lz, hinten = lz + 1.8, seite = 1.75 - Math.abs(lx), m = Math.min(vorn, hinten, seite), a = m === seite ? Math.sign(lx) * seite : 0, b = m === seite ? 0 : m === vorn ? vorn : -hinten; p.x += a * c + b * s; p.z += b * c - a * s; dach = unterDach(gel, z, p); }
    const r = Math.hypot(p.x, p.z); if (r > RAND) { p.x *= RAND / r; p.z *= RAND / r; } p.g = Math.min(2, v / TEMPO.gehen);
    const grund = gel.hoehe(p.x, p.z), boden = grund + stufe(L, p.x, p.z); if (this.fliegt) { p.y += this.vy * dt - SPRUNG.fall / 2 * dt * dt; this.vy -= SPRUNG.fall * dt; if (p.y <= boden && this.vy <= 0) { this.fliegt = false; this.gelandet = Math.min(1, -this.vy / SPRUNG.auf); this.knieV = this.vy * 0.5; this.vy = 0; } } p.y = this.fliegt ? Math.max(p.y, boden) : boden; this.decke = dach ? dach.hoch - p.y + grund : 9;
    const alt = this.phase, g = this.fliegt ? 0 : Math.min(1, v / TEMPO.gehen); if (v > 0.2 && !this.fliegt) this.phase += dt * (3 + v * 1.65); if (g > 0.2 && Math.floor(alt / Math.PI) !== Math.floor(this.phase / Math.PI)) this.schritt = 1; this.wipp += (g - this.wipp) * Math.min(1, dt * 8); this.renn += ((v > TEMPO.gehen * 1.2 ? 1 : 0) - this.renn) * Math.min(1, dt * 5); return !!will;
  }
  /** Die Kamera sitzt in den Augen. haltung: steht, kniet, sitzt oder liegt. Beim Gehen wippt sie leicht */
  blick(kamera, p, gel, dt, haltung = 'steht') {
    const H = this.hin; if (H) { const x = H.x - kamera.position.x, y = H.y - kamera.position.y, z = H.z - kamera.position.z, k = Math.min(1, dt * 7), d = Math.hypot(x, z); if (d > 0.15) this.kw += winkel(Math.atan2(x, z) - this.kw) * k; if (H.y !== null) this.kp += (Math.max(TIEF, Math.min(HOCH, Math.atan2(y, Math.max(0.3, d)))) - this.kp) * k; H.sek -= dt; if (H.sek <= 0) this.hin = null; }
    if (this.hy === undefined || Math.abs(this.hy - p.y) > 3) this.hy = p.y; else { if (this.fliegt || this.flog) this.hy += p.y - this.vorhin; this.hy += (p.y - this.hy) * Math.min(1, dt * 11); } this.vorhin = p.y; this.flog = this.fliegt;      // Unebenen Boden gleicht der Blick aus, einen Sprung macht er ganz mit
    { const d = Math.min(dt, 1 / 30); this.knieV -= (169 * this.knie + 26 * this.knieV) * d; this.knie += this.knieV * d; }
    this.auge += (Math.min(AUGE[haltung], Math.max(0.75, (this.decke ?? 9) - 0.3)) - this.auge) * Math.min(1, dt * (haltung === 'liegt' ? 3.2 : 6.5)); const w = this.wipp * (1 + 0.45 * this.renn), auf = -Math.abs(Math.sin(this.phase)) * 0.042 * w, quer = Math.cos(this.phase) * 0.017 * w, s = Math.sin(this.kw), c = Math.cos(this.kw);
    kamera.position.set(p.x - c * quer, Math.min(this.hy + this.auge + auf + 0.02 * w + this.knie, p.y + (this.decke ?? 9) - 0.14), p.z + s * quer); this.rolle = (this.rolle || 0) + ((haltung === 'liegt' ? 0.9 : 0) - (this.rolle || 0)) * Math.min(1, dt * 3.2); kamera.rotation.set(this.kp, this.kw + Math.PI, this.rolle + quer * 0.09, 'YXZ'); this.dreh += (winkel(this.kw - (this.altkw ?? this.kw)) / Math.max(dt, 0.004) - this.dreh) * Math.min(1, dt * 12); this.altkw = this.kw; kamera.updateMatrixWorld();
  }
}
