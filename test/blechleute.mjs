// Blechleute, zu zweit oder allein, die die ganze Nacht durchspielen. Sie haben nur die Mittel, die auch ein Browser hat: Lage melden, Wünsche schicken.
// ruhe: So viele Sekunden steht jemand nach jedem Handgriff herum, wie ein Mensch, der sich zuerst umschaut.
import { aktionen, dachFertig, enden } from '../src/gemeinsam/aktionen.js';
import { DACH, FEUER, TASCHE, TEMPO, UHR } from '../src/gemeinsam/daten.js';
import { achse } from '../src/gemeinsam/physik.js';
const weit = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Blechleute {
  constructor(gel, pose, tun, ids = ['a', 'b'], { ruhe = 0, tempo = 3.4, takt = 0.18, klinge = 25 } = {}) { Object.assign(this, { gel, pose, tun, ids, ruhe, tempo, takt, klinge, sucht: {}, pause: {} }); }
  geh(z, id, ziel, dt, nah = 0.9, v = this.tempo) {
    const p = z.spieler[id], d = weit(p, ziel), w = Math.atan2(ziel.x - p.x, ziel.z - p.z); if (d <= nah) { this.pose(id, { x: p.x, y: p.y, z: p.z, w, g: 0 }); return true; }
    if (z.t < (this.pause[id] || 0)) return false; const s = Math.min(v * dt, d - nah * 0.8), x = p.x + Math.sin(w) * s, zz = p.z + Math.cos(w) * s; this.pose(id, { x, y: this.gel.hoehe(x, zz), z: zz, w, g: 1 }); return false;
  }
  mach(z, id, art, ziel) { if (z.t < (this.pause[id] || 0)) return false; const a = aktionen(z, this.gel, id).find((x) => x.art === art && x.geht && (ziel === undefined || x.ziel === ziel)); if (!a || this.tun(id, { a: art, ziel: a.ziel, ende: a.ende }) === false) return false; if (art !== 'hacken' && art !== 'zerlegen') this.pause[id] = z.t + this.ruhe; return true; }
  haelt(z, id, art, ziel) { if (z.spieler[id].tut?.art === art) return true; this.mach(z, id, art, ziel); return false; }
  hole(z, id, art, dt) { const p = z.spieler[id], d = Object.entries(z.dinge).filter(([i, d]) => d.art === art && !this.ids.some((k) => k !== id && this.sucht[k] === i)).sort((a, b) => weit(a[1], p) - weit(b[1], p))[0]; if (!d) return false; this.sucht[id] = d[0]; if (this.geh(z, id, d[1], dt, 0.6)) this.mach(z, id, 'nehmen', d[0]); return true; }
  zuFeuer(z, id, dt) { const F = this.gel.orte.feuer, k = this.ids.indexOf(id) ? 1.2 : -1.2; if (!this.geh(z, id, { x: F.x + k, z: F.z }, dt, 0.25)) return false; const p = z.spieler[id]; this.pose(id, { ...p, r: undefined, w: Math.atan2(F.x - p.x, F.z - p.z), g: 0 }); return true; }

  schritt(z, dt) {
    if (z.ende) return; const [a, b] = this.ids, P = z.spieler, A = P[a], B = b && P[b], O = this.gel.orte, f = z.feuer;
    if (b) for (const [x, y] of [[a, b], [b, a]]) if (P[y].liegt && !P[x].liegt) { if (this.geh(z, x, P[y], dt, 1)) this.haelt(z, x, 'wecken', y); return; } if (A.liegt) return;
    if (z.uhr >= UHR.morgen) { for (const [i, id] of this.ids.entries()) { const k = b ? 'ab'[i] : z.halb.a ? 'b' : 'a'; if (!b && !z.halb.a && !A.tasche.stock) { this.hole(z, id, 'stock', dt); continue; } if (this.geh(z, id, { x: O.tor[k].x, z: O.tor[k].z + 1.2 }, dt, 0.3)) { this.pose(id, { ...P[id], w: Math.PI, g: 0 }); this.haelt(z, id, 'hand', k); } } return; }
    const teil = Object.entries(z.stuecke), balken = teil.filter(([, s]) => s.art === 'balken'), stamm = teil.find(([, s]) => s.art === 'stamm'), sammeln = (id) => { if (!id) return; const T = P[id].tasche; for (const [k, n] of [['stock', TASCHE.stock], ['gras', 5]]) if (T[k] < n && this.hole(z, id, k, dt)) return; this.geh(z, id, O.klopfstein, dt, 3); };
    if (A.tut?.art === 'halten' && !b) this.tun(a, { a: 'los' });
    if (!A.axt && balken.length + z.dach.balken < DACH.balken) { sammeln(b); const T = A.tasche; if (!T.klinge && !T.stein) return this.hole(z, a, 'stein', dt); if (!T.klinge) { if (this.geh(z, a, O.klopfstein, dt, 1.6)) { this.schlaegt = (this.schlaegt || 0) + dt; if (this.schlaegt > this.klinge) this.tun(a, { a: 'klinge' }); } return; } if (T.stock < 2) return this.hole(z, a, 'stock', dt); if (T.gras < 4) return this.hole(z, a, 'gras', dt); if (this.geh(z, a, O.klopfstein, dt, 1.6)) this.haelt(z, a, 'binden'); return; }
    if (balken.length + z.dach.balken < DACH.balken) {
      sammeln(b && !stamm?.[1].faellt ? b : null); if (stamm) { const s = stamm[1]; if (s.faellt) return; const x = achse(s.q), t = Math.min(s.l / 2, Math.max(-s.l / 2, (A.x - s.x) * x[0] + (A.z - s.z) * x[2])); if (this.geh(z, a, { x: s.x + x[0] * t, z: s.z + x[2] * t }, dt, 1.1)) this.mach(z, a, 'zerlegen', stamm[0]); return; }
      const ort = this.gel.baeume.filter((x) => !x.dick && !z.gefaellt[x.id] && Math.hypot(x.x, x.z) < 30).sort((x, y) => weit(x, O.dach) - weit(y, O.dach))[0]; if (this.geh(z, a, ort, dt, 0.95)) this.mach(z, a, 'hacken', ort.id); return;
    }
    if (z.dach.balken < DACH.balken) {
      const frei = balken.filter(([, s]) => ['a', 'b'].every((k) => !s.griff[k] || this.ids.includes(s.griff[k]))); if (!frei.length) { for (const id of this.ids) sammeln(id); return; }      // Was andere schon tragen, ist vergeben
      const s = frei.find(([i]) => i === this.wahl) || frei.sort((x, y) => (y[1].griff.a || y[1].griff.b ? 99 : 0) - (x[1].griff.a || x[1].griff.b ? 99 : 0) + weit(x[1], O.dach) - weit(y[1], O.dach))[0], e = enden(s[1]); this.wahl = s[0];
      if (!b) { if (A.traegt) return void this.geh(z, a, O.dach, dt, 0.1, TEMPO.schleifen); const k = weit(e.a, O.dach) < weit(e.b, O.dach) ? 'a' : 'b'; if (this.geh(z, a, e[k], dt, 0.4)) this.mach(z, a, 'greifen', s[0]); return; }
      if (A.traegt && B.traegt) { const t = z.stuecke[A.traegt.stueck], w = Math.atan2(O.dach.x - t.x, O.dach.z - t.z), v = 2.8 * dt, q = [A, B].map((p) => ({ x: p.x + Math.sin(w) * v, z: p.z + Math.cos(w) * v })); for (const [i, id] of [a, b].entries()) this.pose(id, { ...q[i], y: this.gel.hoehe(q[i].x, q[i].z), w, g: 1 }); return; }
      if (!A.traegt && this.geh(z, a, e.a, dt, 0.5)) this.mach(z, a, 'greifen', s[0]); if (!B.traegt && this.geh(z, b, e.b, dt, 0.5)) this.mach(z, b, 'greifen', s[0]); return;
    }
    if (!dachFertig(z)) { const alle = this.ids.reduce((n, id) => n + P[id].tasche.ast, z.dach.aeste); for (const id of this.ids) { const T = P[id].tasche, da = Object.values(z.dinge).some((d) => d.art === 'ast'); if (T.ast && (T.ast >= 3 || !da || alle >= DACH.aeste)) { if (this.geh(z, id, O.dach, dt, 1.9)) this.mach(z, id, 'decken'); } else if (!da || !this.hole(z, id, 'ast', dt)) sammeln(id); } return; }
    if (!f.an) {
      if (f.holz < FEUER.holz || f.zunder < FEUER.zunder) { const was = f.holz < FEUER.holz ? 'stock' : 'gras'; for (const id of this.ids) if (!P[id].tasche[was]) this.hole(z, id, was, dt); else if (this.zuFeuer(z, id, dt)) this.mach(z, id, was === 'stock' ? 'legen' : 'zunder'); return; }
      const bohrt = b || a; if (!this.ids.map((id) => this.zuFeuer(z, id, dt)).every(Boolean)) return; if (!this.haelt(z, bohrt, 'bohren')) return; if (b && !this.haelt(z, a, 'halten')) return;
      const heiss = f.glut > (this.blaest ? FEUER.glut - 0.12 : FEUER.glut - 0.02); this.blaest = heiss; if (b || !heiss) { if (z.t > (this.dreh || 0) + this.takt) { this.dreh = z.t; this.tun(bohrt, { a: 'dreh' }); } } if (heiss && z.t > (this.puste || 0) + 0.52) { if (this.tun(a, { a: 'puste' }) !== false) this.puste = z.t; } return;
    }
    const vorrat = this.ids.reduce((n, id) => n + P[id].tasche.stock, 0), nachts = z.uhr >= UHR.nacht, platz = f.rest < FEUER.voll - FEUER.jeStock, bis = (UHR.morgen - z.uhr) * FEUER.nachts, holt = nachts && !vorrat && f.rest < bis && !Object.values(this.gang || {}).some(Boolean) && this.ids.reduce((x, y) => (P[y].waerme > P[x].waerme ? y : x));      // Zu zweit holt, wer wärmer ist, und eine Person bleibt am Feuer
    for (const id of this.ids) {
      const p = P[id], T = p.tasche, unterwegs = this.gang?.[id]; if (unterwegs && (T.stock >= 3 || p.waerme < 30 || f.rest < 8)) this.gang[id] = false;
      if (!nachts) (this.voll ||= {})[id] = T.stock >= (this.voll?.[id] ? 3 : TASCHE.stock); if ((nachts ? this.gang?.[id] || (id === holt && p.waerme > 55 && f.rest > 14) : !this.voll[id]) && this.hole(z, id, 'stock', dt)) { if (nachts) (this.gang ||= {})[id] = true; if (p.tut) this.tun(id, { a: 'los' }); continue; }
      if (p.tut?.art === 'warten') { if (T.stock && platz && f.rest < 30) this.mach(z, id, 'legen'); continue; } if (!this.zuFeuer(z, id, dt)) continue; if (p.tut) { this.tun(id, { a: 'los' }); continue; } if (T.stock && platz) this.mach(z, id, 'legen'); else this.haelt(z, id, 'warten');
    }
  }
}
