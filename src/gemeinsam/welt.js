// Die Regeln der ersten Nacht. Es gibt nur einen Satz: Alles geht allein, zu zweit geht es leichter. Leute kommen und gehen, die Runde läuft weiter.
// Läuft auf dem Server und, beim Ausprobieren allein, im Browser.
import { AXT, BALKEN, BAUM, DACH, FEUER, KLINGE, MAX_SPIELER, TOR, UHR, WAERME } from './daten.js';
import { erzeugeGelaende, wuerfel, RAND } from './gelaende.js';
import { aktionen, dachFertig, enden, leute, regnet, tempo } from './aktionen.js';
import { Physik, richte, achse } from './physik.js';
import { neueFigur } from './figur.js';
import { lies, merke, schreibe, vergisszuviele } from './stand.js';
const runde = (x, n = 1000) => Math.round(x * n) / n, abstand = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Welt {
  /** stand: ein gespeicherter Spielstand (stand.js), dort geht es weiter */
  constructor(J, seed = 7, stand = null) { this.J = J; this.gel = erzeugeGelaende(Number.isInteger(stand?.seed) && stand.seed > 0 && stand.seed < 1e9 ? stand.seed : seed); this.ereignisse = []; this.z = null; this.neuStart(stand && lies(stand, this.gel)); }
  neuStart(stand = null) {
    const alt = this.z?.spieler || {}; this.ph?.ende(); this.ph = new Physik(this.J, this.gel); this.nr = stand?.nr || 0; this.w = wuerfel(this.gel.seed + 99 + this.nr);
    this.z = { runde: (this.z?.runde || 0) + 1, t: 0, uhr: 0, v: 1, spieler: {}, abwesend: {}, dinge: structuredClone(this.gel.dinge), gefaellt: {}, kerben: {}, stuecke: {}, dach: { balken: 0, aeste: 0 }, feuer: { holz: 0, zunder: 0, glut: 0, puste: 0, an: false, rest: 0 }, tor: 0, halb: { a: false, b: false }, augen: [], schnell: false, pause: false, ende: null, seitEnde: 0, ...stand?.z };
    for (const id in this.z.gefaellt) this.ph.weg(id); for (const [id, s] of Object.entries(this.z.stuecke)) this.ph.stamm(id, s.l, s.r, [s.x, s.y + 0.02, s.z], s.q);
    for (const [id, p] of Object.entries(alt)) this.dazu(id, p.name, p);
  }
  melde(art, mehr = {}) { this.ereignisse.push({ art, ...mehr }); }
  neu() { this.z.v++; }
  sichere() { return schreibe(this); }
  /** wunsch: { farbe, aussehen }. Hat schon jemand diese Schalfarbe, gibt es die nächste freie.
   *  kam: danach richtet sich die Szene am Anfang. «zelt»: Man erwacht. «weg»: Die Nacht ist schon weiter, man kommt den Weg entlang. «wieder»: Man war schon hier und hat noch alles */
  dazu(id, name, wunsch = {}) {
    const S = this.z.spieler, n = Object.keys(S).length; if (S[id] || n >= MAX_SPIELER) return !!S[id];
    const farbe = [wunsch?.farbe, 0, 1, 2, 3].find((f) => [0, 1, 2, 3].includes(f) && !Object.values(S).some((p) => p.farbe === f)), alt = this.z.abwesend[id], kam = alt ? 'wieder' : this.z.uhr < UHR.regen ? 'zelt' : 'weg', Z = kam === 'zelt' ? this.gel.orte.zelt : this.gel.orte.ankunft, vor = (kam === 'zelt' ? 2.9 : 0) + (farbe >> 1) * 1.1, quer = (farbe % 2 ? 1 : -1) * 0.6;      // vor dem Zelteingang oder auf dem Weg, nebeneinander
    const x = alt ? alt.x : Z.x + Math.sin(Z.w) * vor + Math.cos(Z.w) * quer, z = alt ? alt.z : Z.z + Math.cos(Z.w) * vor - Math.sin(Z.w) * quer; delete this.z.abwesend[id];
    S[id] = { ...neueFigur(name, farbe, wunsch?.aussehen), ...(alt && { tasche: alt.tasche, axt: alt.axt }), kam, x, y: this.gel.hoehe(x, z), z, w: alt ? alt.w : Z.w, g: 0, waerme: alt ? Math.max(alt.waerme, WAERME.danach) : 100, traegt: null, tut: null, liegt: false, fort: false, um: 0, hieb: 0 };
    this.neu(); return true;
  }
  /** Verbindung weg: Die Figur bleibt eine Weile stehen, zählt aber nicht mehr mit */
  fort(id, ja) { const p = this.z.spieler[id]; if (!p || p.fort === ja) return; p.fort = ja; if (ja) { this.lasse(id); p.tut = null; } this.melde(ja ? 'fort' : 'wieder', { wer: id }); this.neu(); }
  weg(id) { const p = this.z.spieler[id], A = this.z.abwesend; if (!p) return; this.lasse(id); delete this.z.spieler[id]; A[id] = merke(p); vergisszuviele(A); this.neu(); }

  /** Jeder Browser bewegt die eigene Figur selbst und meldet, wo sie ist */
  pose(id, o) {
    const p = this.z.spieler[id]; if (!p || p.liegt || (o.r !== undefined && o.r !== this.z.runde) || ![o.x, o.y, o.z, o.w].every(Number.isFinite)) return; const r = Math.hypot(o.x, o.z), k = r > RAND + 1 ? (RAND + 1) / r : 1;
    p.x = o.x * k; p.z = o.z * k; p.y = Math.max(this.gel.hoehe(p.x, p.z) - 0.2, Math.min(o.y, this.gel.hoehe(p.x, p.z) + 4)); p.w = o.w; p.g = Math.min(2, Math.max(0, +o.g || 0));
  }

  tun(id, b) {
    const z = this.z, p = z.spieler[id]; if (!p || !b) return false;
    if (b.a === 'nochmal') { if (z.ende) { this.neuStart(); this.melde('neu'); } return true; }
    if (b.a === 'pause') { const ja = !!b.an && !z.ende && leute(z) === 1; if (z.pause !== ja) { z.pause = ja; this.neu(); } return true; }      // Nur wer allein ist, kann die Zeit anhalten
    if (b.a === 'los') { p.tut = null; return true; }
    if (b.a === 'dreh') return this.dreh(p); if (b.a === 'puste') return this.puste(p);
    if (b.a === 'bruch' || b.a === 'klinge') { if (z.pause || p.tasche.stein < 1 || abstand(p, this.gel.orte.klopfstein) > 3.5) return false; p.tasche.stein--; const g = b.a === 'bruch' ? 0 : [1, 2, 3].includes(b.guete) ? b.guete : 2; p.tasche.klinge = Math.max(p.tasche.klinge, g); this.melde(b.a, { wer: id, guete: g }); this.neu(); return true; }
    const e = aktionen(z, this.gel, id).find((x) => x.geht && x.art === b.a && x.ziel === b.ziel && (!b.ende || x.ende === b.ende)); if (!e) return false;
    if (e.halten) { p.tut = { art: e.art, ziel: e.ziel, seit: z.t, x: p.x, z: p.z }; return true; }
    const T = p.tasche, wo = { x: runde(p.x), z: runde(p.z), wer: id };
    switch (e.art) {
      case 'nehmen': { const d = z.dinge[e.ziel]; T[d.art]++; delete z.dinge[e.ziel]; this.melde('nehmen', { ...wo, was: d.art }); break; }
      case 'hacken': case 'zerlegen': if (z.t < p.hieb + BAUM.pause - 0.08) return false; p.hieb = z.t; this.melde('hieb', wo); e.art === 'hacken' ? this.hacke(p, e.ziel) : this.zerlege(p, e.ziel); break;
      case 'greifen': { const s = z.stuecke[e.ziel]; s.griff[e.ende] = id; p.traegt = { stueck: e.ziel, ende: e.ende }; const beide = s.griff.a && s.griff.b; if (beide) s.seit = z.t; else this.ph.getragen(e.ziel, true); this.melde(beide ? 'hoch' : 'packt', wo); break; }
      case 'ablegen': this.lasse(id); break;
      case 'decken': T.ast--; z.dach.aeste++; this.melde(dachFertig(z) ? 'dach' : 'ast', wo); break;
      case 'legen': T.stock--; if (z.feuer.an) z.feuer.rest = Math.min(FEUER.voll, z.feuer.rest + FEUER.jeStock); else z.feuer.holz++; this.melde('legen', wo); break;
      case 'zunder': T.gras--; z.feuer.zunder++; this.melde('legen', wo); break;
    }
    this.neu(); return true;
  }

  hacke(p, id) {
    const z = this.z, b = this.gel.baeume.find((x) => x.id === id); z.kerben[id] = Math.min(1, (z.kerben[id] || 0) + this.wucht(p, id) / KLINGE.hiebe[p.axt]); if (z.kerben[id] < 0.999) return;
    z.gefaellt[id] = true; this.ph.weg(id); const l = b.h - 0.5, y = this.gel.hoehe(b.x, b.z) + 0.5; let dx = b.x - p.x, dz = b.z - p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const s = 's' + this.nr++, w = 0.42; this.ph.stamm(s, l, b.r, [b.x, y + l / 2 + 0.02, b.z], null); this.ph.schwung(s, [dx * w * l / 2, 0, dz * w * l / 2], [dz * w, 0, -dx * w]);
    z.stuecke[s] = { art: 'stamm', baum: id, l, r: b.r, x: b.x, y: y + l / 2, z: b.z, q: [0, 0, 0, 1], faellt: true, seit: z.t, los: z.t, von: Object.keys(z.spieler).find((i) => z.spieler[i] === p), hiebe: 0, griff: {} }; this.melde('faellt', { x: b.x, z: b.z });
  }
  /** Schlagen zwei im Wechsel, bringt jeder Hieb mehr */
  wucht(p, id) { const a = this.axtschlag, n = a && a.id === id && a.p !== p && this.z.t - a.t < 1.3 ? BAUM.wechsel : 1; this.axtschlag = { id, p, t: this.z.t }; return n; }
  zerlege(p, id) {
    const z = this.z, s = z.stuecke[id]; s.hiebe += this.wucht(p, id); if (s.hiebe < BAUM.zerlegen) return; const a = achse(s.q), q = richte(a); this.ph.weg(id); delete z.stuecke[id];
    for (let i = 0; i < BAUM.balken; i++) { const n = 's' + this.nr++, t = (i - (BAUM.balken - 1) / 2) * (BALKEN.l + 0.25) - s.l * 0.1, o = [s.x + a[0] * t, 0, s.z + a[2] * t]; o[1] = Math.max(s.y + a[1] * t, this.gel.hoehe(o[0], o[2]) + BALKEN.r) + 0.12; this.ph.stamm(n, BALKEN.l, BALKEN.r, o, q); z.stuecke[n] = { art: 'balken', l: BALKEN.l, r: BALKEN.r, x: o[0], y: o[1], z: o[2], q, los: z.t, griff: {} }; }
    const streue = (art, zahl) => { for (let i = 0; i < zahl; i++) { const t = (this.w() - 0.3) * s.l * 0.7, k = (this.w() < 0.5 ? -1 : 1) * (0.9 + this.w() * 0.9), l = Math.hypot(a[0], a[2]) || 1; z.dinge['x' + this.nr++] = { art, x: s.x + a[0] * t - a[2] / l * k, z: s.z + a[2] * t + a[0] / l * k, w: this.w() * 6.28 }; } }; streue('ast', BAUM.aeste); streue('stock', BAUM.stoecke);
    this.melde('zerlegt', { x: s.x, z: s.z });
  }
  /** Lässt den Balken los. Hält ihn noch jemand, schleift diese Person ihn weiter */
  lasse(id) { const p = this.z.spieler[id]; if (!p?.traegt) return; const { stueck, ende } = p.traegt, s = this.z.stuecke[stueck]; p.traegt = null; if (s) { if (s.griff[ende] === id) delete s.griff[ende]; if (!s.griff.a && !s.griff.b) { this.ph.getragen(stueck, false); this.ph.bremse(stueck, 0.4); s.los = this.z.t; s.ruht = false; this.melde('ab', { x: s.x, z: s.z }); } } this.neu(); }

  dreh(p) { const z = this.z, f = z.feuer; if (p.tut?.art !== 'bohren' || f.an || z.t < (p.letzter || 0) + 0.08) return false; p.letzter = z.t; f.glut = Math.min(FEUER.glut, f.glut + (this.tut('halten') ? FEUER.drehGehalten : FEUER.dreh)); return true; }
  puste(p) { const z = this.z, f = z.feuer; const allein = p.tut?.art === 'bohren' && z.t > (p.letzter || 0) + FEUER.absetzen; if (!(allein || p.tut?.art === 'halten') || f.an || f.glut < FEUER.glut - 0.12 || z.t < (p.puste || 0) + 0.5) return false; p.puste = z.t; f.puste++; f.glut = Math.min(FEUER.glut, f.glut + 0.05); this.melde('puste'); if (f.puste >= FEUER.puste) { Object.assign(f, { an: true, rest: f.holz * FEUER.jeStock + 20, glut: 1 }); for (const s of Object.values(z.spieler)) if (['halten', 'bohren'].includes(s.tut?.art)) s.tut = null; this.melde('feuer'); this.neu(); } return true; }
  tut(art) { return Object.values(this.z.spieler).some((p) => p.tut?.art === art); }

  schritt(dt) {
    const z = this.z, S = Object.entries(z.spieler).filter(([, p]) => !p.fort);
    if (z.ende) { z.seitEnde += dt; if (z.ende === 'erfroren' && z.seitEnde > 8) { this.neuStart(); this.melde('neu'); } return; }        // Wer erfriert, erwacht wieder im Zelt
    if (z.pause && S.length > 1) { z.pause = false; this.neu(); } if (!S.length || z.pause) return; z.t += dt;
    const wach = S.filter(([, p]) => !p.liegt), vor = z.uhr; z.schnell = z.feuer.an && z.feuer.rest > FEUER.klein && wach.length > 0 && wach.every(([, p]) => p.tut?.art === 'warten'); const du = dt * tempo(z); z.uhr = Math.min(UHR.ende, z.uhr + du);
    for (const [name, wann] of [['regen', UHR.regen], ['nacht', UHR.nacht], ['morgen', UHR.morgen]]) if (vor < wann && z.uhr >= wann) { this.melde(name); this.neu(); }
    this.traeger(dt); this.ph.schritt(dt); this.lagen(S);
    this.feuer(du); this.augen(dt); this.taten(S, dt); this.kaelte(S, du, dt);
    if (S.every(([, p]) => p.liegt)) { z.ende = 'erfroren'; this.melde('ende'); this.neu(); }
  }
  /** Packt eine Person, schleift das andere Ende am Boden hinterher. Packen zwei, heben sie ihn hoch */
  traeger(dt) {
    const z = this.z; for (const [id, s] of Object.entries(z.stuecke)) {
      const a = z.spieler[s.griff.a], b = z.spieler[s.griff.b]; if (!a && !b) continue; let A, B;
      if (a && b) { if (Math.abs(abstand(a, b) - BALKEN.griff) > BALKEN.reisst + (z.t < s.seit + 1.5 ? 1.5 : 0)) { this.lasse(s.griff.a); this.lasse(s.griff.b); this.melde('entglitten', { x: s.x, z: s.z }); continue; } A = [a.x, a.y + 0.82, a.z]; B = [b.x, b.y + 0.82, b.z]; }      // gleich nach dem Anheben darf man sich noch zurechtstellen
      else { const p = a || b, e = enden(s), hier = a ? e.a : e.b, t = a ? e.b : e.a; if (abstand(p, hier) > BALKEN.reisst) { this.lasse(s.griff.a || s.griff.b); this.melde('entglitten', { x: s.x, z: s.z }); continue; } const d = abstand(p, t) || 1, x = p.x + (t.x - p.x) / d * BALKEN.griff, zz = p.z + (t.z - p.z) / d * BALKEN.griff, H = [p.x, p.y + BALKEN.hand, p.z], T = [x, Math.max(this.gel.hoehe(x, zz) + BALKEN.r, t.y - 3 * dt), zz]; [A, B] = a ? [H, T] : [T, H]; }
      const m = A.map((q, i) => (q + B[i]) / 2); this.ph.fuehre(id, m, richte(A.map((q, i) => q - B[i])), dt); this.ansDach(id, s, m);
    }
  }
  ansDach(id, s, m) { const z = this.z; if (z.dach.balken >= DACH.balken || abstand({ x: m[0], z: m[2] }, this.gel.orte.dach) > 2.4) return; for (const i of [s.griff.a, s.griff.b]) if (i) z.spieler[i].traegt = null; this.ph.weg(id); delete z.stuecke[id]; z.dach.balken++; this.melde('balken', { x: m[0], z: m[2] }); this.neu(); }
  lagen(S) {
    const z = this.z; for (const [id, s] of Object.entries(z.stuecke)) {
      if (!this.ph.wach(id) && !s.faellt) continue; if (!s.ruht && !s.griff.a && !s.griff.b && z.t > (s.los || 0) + (s.faellt ? 3 : 1.4)) { s.ruht = true; this.ph.bremse(id, 30); }      // sonst kriecht Holz am Hang minutenlang davon
      const l = this.ph.lage(id); s.x = l[0]; s.y = l[1]; s.z = l[2]; s.q = l.slice(3);
      if (!s.faellt) continue; const a = achse(s.q), v = this.ph.tempo(id);
      if (v > 1) for (const [wer, p] of S) { if (p.liegt || p.um > z.t || wer === s.von) continue; const kx = p.x - s.x, ky = p.y + 0.9 - s.y, kz = p.z - s.z, t = Math.min(s.l / 2, Math.max(-s.l / 2, kx * a[0] + ky * a[1] + kz * a[2])); if (t < -s.l * 0.38) continue; if (Math.hypot(kx - a[0] * t, ky - a[1] * t, kz - a[2] * t) < s.r + 1) { p.um = z.t + 2.2; p.tut = null; p.waerme = Math.max(5, p.waerme - 20); this.lasse(wer); this.melde('getroffen', { wer }); this.neu(); } }
      if (z.t > s.seit + 1.5 && (v < 0.3 || z.t > s.seit + 7)) { s.faellt = false; this.melde('gefallen', { x: s.x, z: s.z }); this.neu(); }
    }
  }
  feuer(du) { const z = this.z, f = z.feuer; if (f.an) { f.rest -= du * (regnet(z) && !dachFertig(z) ? FEUER.nass : z.uhr < UHR.nacht ? FEUER.tags : FEUER.nachts); if (f.rest <= 0) { Object.assign(f, { an: false, rest: 0, glut: 0, holz: 0, zunder: 0, puste: 0 }); this.melde('aus'); this.neu(); } return; } const v = f.glut; f.glut = Math.max(0, f.glut - du * (this.tut('halten') ? FEUER.kuehltGehalten : this.tut('bohren') ? FEUER.kuehlt : FEUER.rutscht)); if (v > 0 && f.glut === 0) f.puste = 0; }
  /** Nachts schaut etwas zu. Vom Feuer hält es Abstand, im Dunkeln kommt es näher */
  augen(dt) {
    const z = this.z, F = this.gel.orte.feuer, nacht = z.uhr >= UHR.nacht && z.uhr < UHR.morgen - 6; if (!nacht) { if (z.augen.length) z.augen = []; return; }
    if (!z.augen.length) z.augen = [0, 1, 2].map((i) => ({ x: Math.cos(i * 2.1 + 1) * 30, z: Math.sin(i * 2.1 + 1) * 30 }));
    const ziele = Object.values(z.spieler).filter((p) => !p.liegt && !p.fort); for (const [i, a] of z.augen.entries()) { const p = ziele.slice().sort((m, n) => abstand(m, a) - abstand(n, a))[0]; if (!p) continue; const hell = z.feuer.an, dF = abstand(a, F), min = hell ? 13 + i * 2 : 0; let dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz) || 1, v = d > 2.5 ? 1.7 : 0; if (hell && dF < min) { dx = a.x - F.x; dz = a.z - F.z; d = dF || 1; v = 5; } else if (hell && dF < min + 1.5) { const kx = -(a.z - F.z), kz = a.x - F.x; dx = kx * (i % 2 ? 1 : -1); dz = kz * (i % 2 ? 1 : -1); d = dF || 1; v = 0.5; } a.x += dx / d * v * dt; a.z += dz / d * v * dt; }
  }
  taten(S, dt) {
    const z = this.z, haende = {}; for (const [id, p] of S) {
      const t = p.tut; if (!t) continue; if (p.liegt || Math.hypot(p.x - t.x, p.z - t.z) > 0.9) { p.tut = null; continue; } const lange = z.t - t.seit;
      if (t.art === 'binden' && lange >= AXT.dauer) { p.tut = null; const T = p.tasche; if (T.klinge <= p.axt || T.stock < AXT.stock || T.gras < AXT.gras) continue; p.axt = T.klinge; T.klinge = 0; T.stock -= AXT.stock; T.gras -= AXT.gras; this.melde('axt', { wer: id, guete: p.axt }); this.neu(); }
      else if (t.art === 'wecken') { const a = z.spieler[t.ziel]; if (!a?.liegt) p.tut = null; else if (lange >= WAERME.wecken) { a.liegt = false; a.waerme = WAERME.danach; p.tut = null; this.melde('geweckt', { wer: t.ziel }); this.neu(); } }
      else if (t.art === 'hand') haende[t.ziel] = id; else if (t.art === 'warten' && (!z.feuer.an || z.uhr >= UHR.morgen)) p.tut = null; else if ((t.art === 'bohren' || t.art === 'halten') && regnet(z) && !dachFertig(z)) p.tut = null;
    }
    // Zu zweit sitzen beide Hälften gleichzeitig. Allein verkeilt man die erste mit einem Stock und setzt dann die zweite ein
    for (const [k, id] of Object.entries(haende)) { const p = z.spieler[id], o = k === 'a' ? 'b' : 'a'; if (!haende[o] && !z.halb[o] && !z.halb[k] && p.tasche.stock > 0 && z.t - p.tut.seit >= TOR.keil) { p.tasche.stock--; z.halb[k] = true; p.tut = null; this.melde('keil', { wer: id }); this.neu(); } }
    z.tor = (haende.a || z.halb.a) && (haende.b || z.halb.b) ? z.tor + dt : Math.max(0, z.tor - dt * 2); if (z.tor >= TOR.zeit) { z.ende = 'geschafft'; this.melde('ende'); this.neu(); }
  }
  kaelte(S, du, dt) {
    const z = this.z, F = this.gel.orte.feuer, kalt = z.uhr >= UHR.regen + 40 && z.uhr < UHR.morgen, tiefe = Math.min(1, (z.uhr - UHR.nacht) / WAERME.sinkt), frost = tiefe < 0 ? WAERME.abend : WAERME.nacht + (WAERME.tief - WAERME.nacht) * tiefe; for (const [id, p] of S) {
      if (p.liegt) continue; let d = kalt ? -frost : WAERME.tag; const amDach = dachFertig(z) && abstand(p, this.gel.orte.dach) < 2.6; if (regnet(z) && !amDach) d -= WAERME.nass; if (z.feuer.an && abstand(p, F) < FEUER.weite) d = WAERME.feuer;
      p.waerme += d * du; for (const a of z.augen) if (abstand(a, p) < 4) p.waerme -= WAERME.augen * dt; p.waerme = Math.min(100, p.waerme); if (p.waerme <= 0) { p.waerme = 0; p.liegt = true; p.tut = null; this.lasse(id); this.melde('liegt', { wer: id }); this.neu(); }
    }
  }

  /** Was sich dauernd ändert, kurz gefasst. Der Rest (alles()) geht nur hinaus, wenn sich z.v ändert */
  kurz() {
    const z = this.z, sp = {}, st = {}; for (const [id, p] of Object.entries(z.spieler)) sp[id] = [runde(p.x), runde(p.y), runde(p.z), runde(p.w), runde(p.g, 100), runde(p.waerme, 10), p.tut ? { art: p.tut.art, ziel: p.tut.ziel, seit: runde(p.tut.seit, 100) } : 0, runde(p.um, 100), runde(p.hieb, 100)];
    for (const [id, s] of Object.entries(z.stuecke)) if (s.faellt || s.griff.a || s.griff.b || this.ph.wach(id)) st[id] = [runde(s.x), runde(s.y), runde(s.z), ...s.q.map((x) => runde(x, 10000))];
    return { t: runde(z.t, 100), uhr: runde(z.uhr, 100), schnell: z.schnell, sp, st, f: { ...z.feuer, glut: runde(z.feuer.glut), rest: runde(z.feuer.rest, 10) }, tor: runde(z.tor, 100), au: z.augen.map((a) => [runde(a.x, 100), runde(a.z, 100)]) };
  }
  alles() { const { abwesend, ...z } = this.z; return { ...structuredClone(z), seed: this.gel.seed }; }
  ende() { this.ph.ende(); }
}
/** Trägt eine kurze Meldung in den Zustand beim Empfänger ein */
export function trageEin(z, k) {
  z.t = k.t; z.uhr = k.uhr; z.schnell = k.schnell; z.feuer = k.f; z.tor = k.tor; z.augen = k.au.map(([x, zz]) => ({ x, z: zz }));
  for (const [id, a] of Object.entries(k.sp)) { const p = z.spieler[id]; if (p) [p.x, p.y, p.z, p.w, p.g, p.waerme, p.tut, p.um, p.hieb] = a; }
  for (const [id, a] of Object.entries(k.st)) { const s = z.stuecke[id]; if (s) { s.x = a[0]; s.y = a[1]; s.z = a[2]; s.q = a.slice(3); } }
}
