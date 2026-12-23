// Der Wald: Boden, Bäume mit Detailstufen, Felsen und alles, was wächst. Steht einmal, danach wird nur noch ausgewählt, was man sieht.
import * as THREE from 'three';
import { PUNKTE, WEITE, glatt, wuerfel } from '../gemeinsam/gelaende.js';
import { U, bodenstoff, schattenstoff, stoff } from './stoff.js';
const O = new THREE.Object3D(), KUGEL = new THREE.Sphere(), FARBE = new THREE.Color();
const matrix = (o) => { O.position.set(o.x, o.y, o.z); O.rotation.set(o.kx || 0, o.w || 0, o.kz || 0, 'YXZ'); if (Array.isArray(o.s)) O.scale.set(...o.s); else O.scale.setScalar(o.s ?? 1); O.updateMatrix(); return O.matrix; };
const viele = (g, m, zahl) => { const n = new THREE.InstancedMesh(g, m, Math.max(1, zahl)); n.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, zahl) * 3).fill(1), 3); n.instanceMatrix.setUsage(THREE.DynamicDrawUsage); n.instanceColor.setUsage(THREE.DynamicDrawUsage); n.count = 0; n.frustumCulled = false; n.receiveShadow = true; return n; };
const melde = (n) => { for (const [a, k] of [[n.instanceMatrix, 16], [n.instanceColor, 3], [n.geometry.attributes.anteil, 1]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, n.count * k); a.needsUpdate = true; } };

/** Übergänge: So lange (s) gehen zwei Stufen ineinander über, und erst so viel hinter der Grenze (Anteil) wechselt ein Ding, damit es dort nicht hin und her springt. HAUTNAH: So weit (m) sieht man durch die Nadeln vor den Augen hindurch */
const WECHSEL = 0.8, SPIEL = 0.04, HAUTNAH = 4.5;
/** Welche Stufe gilt für ein Ding, d Meter weit weg, mit den Grenzen G? z merkt sich: k die Stufe (−1: war zuletzt nicht im Bild), von: woher sie kommt, p: wie weit der Übergang ist. Gibt zurück, wie viel man vom Neuen schon sieht. dt 0: ohne Übergang */
const wechsle = (z, d, G, dt) => {
  const alt = z.k; if (alt < 0 || !dt) { z.p = 1; for (z.k = 0; z.k < G.length && d > G[z.k];) z.k++; }
  else { z.p = Math.min(1, z.p + dt / WECHSEL); if (z.p === 1) { if (d > G[alt] * (1 + SPIEL)) z.k++; else if (d < G[alt - 1] * (1 - SPIEL)) z.k--; if (z.k !== alt) { z.p = 0; z.von = alt; } } }
  return glatt(0, 1, z.p);
};
const neueStufe = () => ({ k: -1, von: 0, p: 1 });
/** Dinge im Übergang, höchstens so viele: dasselbe Netz, dazu je Ding ein Anteil, siehe LOEST in stoff.js */
const weiche = (g, material, zahl) => { const n = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) n.setAttribute(k, a); n.setIndex(g.index); n.setAttribute('anteil', new THREE.InstancedBufferAttribute(new Float32Array(zahl), 1).setUsage(THREE.DynamicDrawUsage)); const m = viele(n, material, zahl); m.userData.platz = zahl; return m; };
/** Bäume einer Sorte. Je näher, desto feiner. Alle Stufen haben dieselben Zweige (kunst/natur.py), und wechselt ein Baum im Bild die Stufe, gehen beide weich ineinander über. Den Schatten wirft in jeder Entfernung dasselbe einfache Netz, auch wenn der Baum selbst nicht im Bild ist */
export class Schar {
  constructor(gruppe, L, { netze, weiten, material, fern = material, weich, tiefe, schattenWeit = 0, hoch = 1 }) {
    this.L = L; this.weiten = weiten; this.schattenWeit = schattenWeit; this.hoch = hoch; this.m = new Float32Array(L.length * 16); this.f = new Float32Array(L.length * 3); this.weg = new Uint8Array(L.length);
    this.stufe = L.map(neueStufe);
    L.forEach((o, i) => { this.setze(i, o); const t = 1 + (o.ton || 0); this.f.set([t * (1 + (o.rot || 0)), t, t * (1 - (o.rot || 0))], i * 3); });
    this.stufen = netze.map((g, i) => { const n = viele(g, i > 1 ? fern : material, L.length); gruppe.add(n); return n; });
    this.weich = netze.map((g) => { const n = weiche(g, weich, 24); gruppe.add(n); return n; });      // im Übergang, und ganz nah: Wer unter dem Baum steht, sieht durch die Nadeln vor den Augen hindurch
    const n = this.schatten = viele(netze.at(-1), material, L.length); n.castShadow = true; n.customDepthMaterial = tiefe; n.userData.zahl = 0; n.onBeforeShadow = (_r, _o, _k, s) => { n.count = s.isPerspectiveCamera ? 0 : n.userData.zahl; }; n.onBeforeRender = () => { n.count = 0; }; gruppe.add(n);
  }
  setze(i, o) { matrix(o).toArray(this.m, i * 16); }
  /** dt: Sekunden seit dem letzten Bild. 0: ohne Übergang */
  stelle(auge, sicht, fein, dt) {
    const S = this.schatten, G = this.weiten.map((w) => w * fein), male = (n, i, anteil) => { n.instanceMatrix.array.set(this.m.subarray(i * 16, i * 16 + 16), n.count * 16); n.instanceColor.array.set(this.f.subarray(i * 3, i * 3 + 3), n.count * 3); if (anteil !== undefined) n.geometry.attributes.anteil.array[n.count] = anteil; n.count++; }; for (const n of [...this.stufen, ...this.weich, S]) n.count = 0;
    const D = this.weit ||= new Float32Array(this.L.length), R = this.reihe ||= this.L.map((_, i) => i); for (let i = 0; i < D.length; i++) D[i] = Math.hypot(this.L[i].x - auge.x, this.L[i].z - auge.z); R.sort((a, b) => D[a] - D[b]);      // das Nahe zuerst: Was dahinter verschwindet, wird nicht gemalt
    for (const i of R) {
      if (this.weg[i]) continue; const o = this.L[i], d = D[i], h = this.hoch * (Array.isArray(o.s) ? o.s[1] : o.s ?? 1); if (d < this.schattenWeit) male(S, i);
      const z = this.stufe[i]; KUGEL.center.set(o.x, o.y + h * 0.5, o.z); KUGEL.radius = h * 0.62; if (!sicht.intersectsSphere(KUGEL)) { z.k = -1; continue; }
      const w = wechsle(z, d, G, dt), neu = this.weich[z.k], von = this.weich[z.von], platz = neu.count < neu.userData.platz;
      if (w < 1 && platz && von.count < von.userData.platz) { male(neu, i, w - 1); male(von, i, w); } else if (d < HAUTNAH && platz) male(neu, i, 0); else male(this.stufen[z.k], i);
    }
    for (const n of [...this.stufen, ...this.weich]) melde(n); S.userData.zahl = S.count; melde(S); S.count = 0;
  }
}
/** Kraut und Steine: in Feldern sortiert, gezeichnet werden nur die Felder in der Nähe und im Bild. Weiter weg als «nah» und im Schatten gilt das einfache Netz. weich: Damit gehen beide ineinander über, Feld für Feld. rundum: Auch was nicht im Bild ist, wirft Schatten hinein */
export class Beet {
  constructor(gruppe, [g, fern], material, L, { weit = 30, tiefe = null, feld = 9, nah = 9, weich = null, rundum = false } = {}) {
    const F = new Map(); for (const o of L) { const k = `${Math.floor(o.x / feld)},${Math.floor(o.z / feld)}`; if (!F.has(k)) F.set(k, []); F.get(k).push(o); }
    this.weit = weit; this.feld = feld; this.rundum = rundum; this.nah = fern ? nah : -1; this.m = new Float32Array(L.length * 16); this.f = new Float32Array(L.length * 3); this.felder = []; let i = 0;
    for (const Q of F.values()) { const f = { x: Q.reduce((s, o) => s + o.x, 0) / Q.length, y: Q.reduce((s, o) => s + o.y, 0) / Q.length, z: Q.reduce((s, o) => s + o.z, 0) / Q.length, von: i, bis: i + Q.length, stufe: neueStufe() }; for (const o of Q) { matrix(o).toArray(this.m, i * 16); const t = 1 + (o.ton || 0); this.f.set([t * (1 + (o.rot || 0)), t, t * (1 - (o.rot || 0))], i * 3); i++; } this.felder.push(f); }
    if (fern) { this.v = viele(g, material, L.length); gruppe.add(this.v); } this.weich = fern && weich ? [g, fern].map((q) => { const n = weiche(q, weich, Math.min(L.length, 300)); gruppe.add(n); return n; }) : [];
    this.n = viele(fern || g, material, L.length); if (tiefe) { const n = this.n; n.castShadow = true; n.customDepthMaterial = tiefe; n.onBeforeShadow = (_r, _o, _k, s) => { n.count = s.isPerspectiveCamera ? 0 : n.userData.alle; }; n.onAfterShadow = () => { n.count = n.userData.zahl; }; } gruppe.add(this.n);
  }
  stelle(auge, sicht, fein = 1, dt = 0) {
    const n = this.n, v = this.v, [a, b] = this.weich, G = [this.nah * fein], dazu = (m, f, anteil) => { if (anteil !== undefined) m.geometry.attributes.anteil.array.fill(anteil, m.count, m.count + f.bis - f.von); m.instanceMatrix.array.set(this.m.subarray(f.von * 16, f.bis * 16), m.count * 16); m.instanceColor.array.set(this.f.subarray(f.von * 3, f.bis * 3), m.count * 3); m.count += f.bis - f.von; }, N = []; for (const m of [n, v, a, b]) if (m) m.count = 0;
    for (const f of this.felder) f.d = Math.hypot(f.x - auge.x, f.z - auge.z); this.felder.sort((a, b) => a.d - b.d);
    for (const f of this.felder) {
      const d = f.d, z = f.stufe; KUGEL.center.set(f.x, f.y + 0.5, f.z); KUGEL.radius = this.feld * 0.9; if (d > this.weit * (this.weit < 40 ? 0.4 + 0.6 * fein : 1) + this.feld * 0.7 || !sicht.intersectsSphere(KUGEL)) { z.k = -1; if (this.rundum) N.push(f); continue; }
      const w = v ? wechsle(z, d, G, a ? dt : 0) : 1; if (w < 1 && Math.max(a.count, b.count) + f.bis - f.von <= a.userData.platz) { dazu(z.k ? b : a, f, w - 1); dazu(z.k ? a : b, f, w); N.push(f); } else if (v && !z.k) { dazu(v, f); N.push(f); } else dazu(n, f);
    } const zahl = n.count; if (n.castShadow) for (const f of N) dazu(n, f); n.userData.alle = n.count; melde(n); n.count = n.userData.zahl = zahl; for (const m of [v, a, b]) if (m) melde(m);
  }
}

/** Inseln aus Moos und Nadeln auf der festgetretenen Erde des Lagerplatzes, 0 … 1. Um Feuer und Klopfstein bleibt sie blank */
const insel = (gel, x, z) => { const O = gel.orte, blank = Math.min(Math.hypot(x - O.feuer.x, z - O.feuer.z) - 1.3, Math.hypot(x - O.klopfstein.x, z - O.klopfstein.z) - 1.0, gel.zumWeg(x, z) - 0.7); return glatt(0.10, 0.42, gel.rausch(x * 0.55 + 21, z * 0.55 + 4)) * glatt(0, 0.7, blank); };
/** Der Boden von oben: wo Erde, Moos und Fels liegen und wie dunkel es unter den Bäumen ist */
function* karte(gel, saum) {
  const N = 512, d = new Uint8Array(N * N * 4), OR = gel.orte, offen = new Float32Array(N * N).fill(1), ort = (i) => (i + 0.5) / N * WEITE - WEITE / 2;
  const dunkel = (x, z, r, k) => { const a = Math.max(0, Math.floor((x - r + WEITE / 2) / WEITE * N)), b = Math.min(N - 1, Math.ceil((x + r + WEITE / 2) / WEITE * N)), c = Math.max(0, Math.floor((z - r + WEITE / 2) / WEITE * N)), e = Math.min(N - 1, Math.ceil((z + r + WEITE / 2) / WEITE * N)); for (let j = c; j <= e; j++) for (let i = a; i <= b; i++) { const q = Math.hypot(ort(i) - x, ort(j) - z) / r; if (q < 1) offen[j * N + i] *= 1 - k * (1 - q) * (1 - q) * (1 + 2 * q); } };
  for (const b of gel.baeume) { dunkel(b.x, b.z, b.dick ? 5.2 : 2.9, b.dick ? 0.42 : 0.36); dunkel(b.x, b.z, b.r * 3, 0.5); } for (const b of saum) dunkel(b.x, b.z, 4, 0.4); for (const f of gel.felsen) dunkel(f.x, f.z, f.r * 1.45, 0.62);
  for (let j = 0; j < N; j++, yield) for (let i = 0; i < N; i++) {
    const x = ort(i), z = ort(j), n = gel.rausch(x * 0.55, z * 0.55), n2 = gel.rausch(x * 1.9 + 7, z * 1.9), g = gel.rausch(x * 0.12 + 40, z * 0.12), dw = gel.zumWeg(x, z) + n * 0.45 + n2 * 0.16, dl = Math.hypot(x - 1.6, z - 9.6) + n * 1.3 + n2 * 0.4, dt = Math.hypot(x - OR.tor.x, z - OR.tor.z) + n * 1.1 + n2 * 0.3;
    const e = 0.45, steil = Math.hypot(gel.hoehe(x + e, z) - gel.hoehe(x - e, z), gel.hoehe(x, z + e) - gel.hoehe(x, z - e)) / (2 * e), erde = Math.max(1 - glatt(0.55, 1.45, dw), (1 - glatt(4.2, 5.9, dl)) * (1 - 0.9 * insel(gel, x, z)), 1 - glatt(2.2, 3.7, dt)), o = (j * N + i) * 4, off = offen[j * N + i];
    const wald = 1 - off, rand = Math.max(glatt(2.6, 1.2, dw), glatt(7.4, 5.6, dl)) * (1 - erde); d[o] = erde * 255; d[o + 1] = Math.max(0, Math.min(1, 0.50 + g * 0.55 + n * 0.25 + rand * 0.45 - wald * 0.55)) * (1 - erde * 0.8) * 255; d[o + 2] = glatt(0.62, 1.05, steil + n * 0.15) * 255; d[o + 3] = Math.max(0.16, off) * 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
function bodennetz(gel) {
  const st = WEITE / (PUNKTE - 1), P = new Float32Array(PUNKTE * PUNKTE * 3), I = [], g = new THREE.BufferGeometry();
  for (let j = 0; j < PUNKTE; j++) for (let i = 0; i < PUNKTE; i++) P.set([i * st - WEITE / 2, gel.hoehen[j * PUNKTE + i], j * st - WEITE / 2], (j * PUNKTE + i) * 3);
  for (let j = 0; j < PUNKTE - 1; j++) for (let i = 0; i < PUNKTE - 1; i++) { const a = j * PUNKTE + i, b = a + 1, c = a + PUNKTE + 1, e = a + PUNKTE; I.push(a, c, b, a, e, c); }      // dieselben Dreiecke wie in der Physik
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

export class Wald {
  constructor(kunst) {
    this.k = kunst; U.kFarbe.value = kunst.farbe; U.kRelief.value = kunst.relief; U.uWeite.value = WEITE;
    this.mat = { boden: bodenstoff(), fels: stoff({ moos: true, gross: true, glanz: 0.9 }), moos: stoff({ gross: true, blatt: true, glanz: 0.2 }), kraut: stoff({ wind: true, weicht: true, schwindet: true, blatt: true, glanz: 0.35 }), krautweich: stoff({ wind: true, weicht: true, schwindet: true, blatt: true, loest: true, glanz: 0.35 }), kiesel: stoff({ schwindet: true, glanz: 0.9 }), baum: stoff({ wind: true, blatt: true, glanz: 0.35 }), baumnah: stoff({ wind: true, blatt: true, loest: true, glanz: 0.35 }), baumfern: stoff({ wind: true, blatt: true, fern: true, glanz: 0.35 }), holz: stoff({ moos: true, glanz: 0.7 }) };
    this.tief = { baum: schattenstoff({ wind: true }), kraut: schattenstoff({ wind: true, weicht: true, schwindet: true }), fest: schattenstoff() };
    this.gruppe = new THREE.Group(); this.frustum = new THREE.Frustum(); this.pv = new THREE.Matrix4(); this.scharen = []; this.beete = []; this.fein = 1;      // fein: 1 voll, darunter wechseln die Dinge früher auf die einfache Fassung
  }
  baue(gel) { for (const _ of this.baut(gel)); return this; }
  /** Dasselbe Stück für Stück: Bei jedem yield darf kurz etwas anderes laufen (gemach in anwaermen.js) */
  *baut(gel) {
    this.raeume(); this.gel = gel; const w = wuerfel(gel.seed + 5), H = gel.hoehe, OR = gel.orte, G = this.gruppe, N = this.k.netze, m = this.mat, u = (a, b) => a + w() * (b - a);
    // Bäume: die, die zählen, und ein Saum am Hang, der nur zum Bild gehört
    const saum = []; for (let k = 0; k < 1400 && saum.length < 230; k++) { const a = w() * 6.283, d = 43 + w() * 13, x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x) > 54 || Math.abs(z) > 54 || (z < -30 && Math.abs(x - OR.tor.x + 1.5) < 7.5) || saum.some((o) => Math.hypot(o.x - x, o.z - z) < 2.2) || gel.baeume.some((o) => Math.hypot(o.x - x, o.z - z) < 2)) continue; saum.push({ x, z }); } this.saum = saum;
    this.baum = {}; const sorten = {}; const dazu = (dick, art, o, id) => { const k = (dick ? 'g' : 'k') + art; (sorten[k] ||= []).push(o); if (id) this.baum[id] = [k, sorten[k].length - 1]; };
    for (const b of gel.baeume) dazu(b.dick, b.art, { x: b.x, y: H(b.x, b.z) - 0.05, z: b.z, w: b.w, s: b.dick ? [b.r / 0.5, b.h / 15, b.r / 0.5] : [b.h / 8.2, b.h / 8.2, b.h / 8.2], ton: u(-0.12, 0.1), rot: u(-0.05, 0.05) }, b.id);
    for (const b of saum) { const dick = w() < 0.55, s = u(0.75, 1.15); dazu(dick, Math.floor(w() * 3), { x: b.x, y: H(b.x, b.z) - 0.15, z: b.z, w: w() * 6.28, s: [s, s * u(0.9, 1.1), s], ton: u(-0.16, 0.02), rot: u(-0.05, 0.05) }); }
    for (const [k, L] of Object.entries(sorten)) { this[k] = new Schar(G, L, { netze: [0, 1, 2, 3].map((s) => N[`fichte${k}_${s}`]), weiten: k[0] === 'g' ? [12, 30, 50] : [9, 24, 40], material: m.baum, fern: m.baumfern, weich: m.baumnah, tiefe: this.tief.baum, schattenWeit: 46, hoch: k[0] === 'g' ? 15 : 8.2 }); this.scharen.push(this[k]); }
    yield; U.uKarte.value = yield* karte(gel, saum); this.boden = new THREE.Mesh(bodennetz(gel), m.boden); this.boden.receiveShadow = true; this.boden.renderOrder = 40; G.add(this.boden);      // Der Boden kommt zuletzt: Unter Kraut und Stämmen muss man ihn dann nicht malen
    const einzeln = (n, mat, o, tiefe) => { const q = new THREE.Mesh(N[n], mat); matrix(o); q.position.copy(O.position); q.quaternion.copy(O.quaternion); q.scale.copy(O.scale); q.castShadow = q.receiveShadow = true; if (tiefe) q.customDepthMaterial = tiefe; G.add(q); return q; };
    for (let art = 0; art < 5; art++) { const L = gel.felsen.filter((_, i) => i % 5 === art).map((f) => ({ x: f.x, y: H(f.x, f.z) - f.h * 0.10, z: f.z, w: w() * 6.28, s: [f.r * 1.1, f.h * 1.12, f.r * 1.08], ton: u(-0.07, 0.07) })); if (L.length) this.beete.push(new Beet(G, [N[`fels${art}`], N[`fels${art}_1`]], m.fels, L, { weit: 200, tiefe: this.tief.fest, feld: 12, nah: 1e9, rundum: true })); }
    // Was wächst. Büschelweise, dicht am Wegrand und um Felsen und Stämme, damit der Weg eine Kante hat
    const dinge = Object.values(gel.dinge), frei = (x, z, r) => gel.hart.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r) && dinge.every((o) => Math.hypot(o.x - x, o.z - z) > 0.22 + r * 0.6) && Math.hypot(OR.dach.x - x, OR.dach.z - z) > 2.4, felsnah = (x, z) => gel.felsen.reduce((s, f) => Math.min(s, Math.hypot(f.x - x, f.z - z) - f.r), 9), baumnah = (x, z) => gel.baeume.reduce((s, b) => Math.min(s, Math.hypot(b.x - x, b.z - z) - b.r), 9);
    const streu = function* (zahl, r, dicht, f, weit = 44) { const L = []; for (let k = 0; k < zahl * 40 && L.length < zahl; k++) { if (!(k % 200)) yield; const a = w() * 6.283, d = Math.sqrt(w()) * weit, x = Math.cos(a) * d, z = Math.sin(a) * d, dw = gel.zumWeg(x, z), dl = Math.hypot(x - 1.6, z - 9.6), dt = Math.hypot(x - OR.tor.x, z - OR.tor.z); if (!frei(x, z, r) || dt < 3.3 || w() > dicht(dw, dl, x, z)) continue; L.push({ x, z, y: H(x, z), w: w() * 6.283, ton: u(-0.12, 0.12), rot: u(-0.05, 0.05), ...f(dw, dl) }); } return L; };
    const teile = (L, namen, mat, o) => namen.forEach((n, i) => { const Q = L.filter((_, k) => k % namen.length === i); if (Q.length) this.beete.push(new Beet(G, [N[n], N[`${n}_1`]], mat, Q, { weich: mat === m.kraut ? m.krautweich : null, ...o })); });
    const nest = (x, z, s, k) => gel.rausch(x * s + k, z * s - k) * 0.5 + 0.5, weg = (dw, dl, a, b) => dw > a && dl > b, kante = (dw, dl) => Math.max(glatt(4.2, 1.7, dw), glatt(9.5, 6.4, dl));
    teile((yield* streu(430, 0.35, (dw, dl, x, z) => (weg(dw, dl, 1.55, 6.3) ? 0.12 + 0.7 * kante(dw, dl) + 0.6 * glatt(1.2, 0.1, felsnah(x, z)) : 0), () => { const s = 0.35 + w() * w() * 1.15; return { y: 0, s: [s, 0.55 + s * 0.65, s], rot: u(-0.02, 0.08), ton: u(-0.1, 0.08) }; })).map((o) => { const e = 0.5, sx = (H(o.x + e, o.z) - H(o.x - e, o.z)) / (2 * e), sz = (H(o.x, o.z + e) - H(o.x, o.z - e)) / (2 * e), c = Math.cos(o.w), s = Math.sin(o.w); return { ...o, y: H(o.x, o.z) - 0.035 - Math.hypot(sx, sz) * 0.05 * o.s[0], kx: -Math.atan(sz * c + sx * s), kz: Math.atan(sx * c - sz * s) }; }), ['polster0', 'polster1', 'polster2'], m.moos, { weit: 60, tiefe: this.tief.fest, feld: 12, nah: 15 });
    teile(yield* streu(760, 0.15, (dw, dl, x, z) => (weg(dw, dl, 1.5, 6.4) ? glatt(0.45, 0.72, nest(x, z, 0.21, 11)) * 0.5 + 0.5 * glatt(1.1, 0.2, felsnah(x, z)) + 0.9 * kante(dw, dl) * glatt(0.35, 0.7, nest(x, z, 0.4, 3)) : 0), () => ({ s: u(0.65, 1.3), kx: u(-0.1, 0.1) })), ['farn0', 'farn1'], m.kraut, { weit: 32, tiefe: this.tief.kraut });
    teile(yield* streu(520, 0.15, (dw, dl, x, z) => (weg(dw, dl, 1.6, 6.5) ? glatt(0.45, 0.75, nest(x, z, 0.26, 29)) * (0.25 + 1.1 * kante(dw, dl)) : 0), () => ({ s: u(0.7, 1.3) })), ['strauchrot0', 'strauchrot1'], m.kraut, { weit: 34, tiefe: this.tief.kraut });
    teile(yield* streu(380, 0.15, (dw, dl, x, z) => (weg(dw, dl, 1.6, 6.5) ? glatt(0.5, 0.8, nest(x, z, 0.24, 47)) : 0), () => ({ s: u(0.7, 1.3) })), ['strauchgruen'], m.kraut, { weit: 32, tiefe: this.tief.kraut });
    teile(yield* streu(900, 0.05, (dw, dl, x, z) => (weg(dw, dl, 1.2, 5.6) ? 0.15 + 0.6 * nest(x, z, 0.35, 5) * (0.4 + kante(dw, dl)) : 0), () => ({ s: u(0.6, 1.5) })), ['kraut'], m.kraut, { weit: 24 });
    teile(yield* streu(3800, 0.05, (dw, dl, x, z) => (dl < 5.0 ? 0.9 * glatt(0.35, 0.8, insel(gel, x, z)) : weg(dw, dl, 1.05, 5.0) ? 0.08 + glatt(0.35, 0.8, nest(x, z, 0.16, 40)) * 0.7 + 0.45 * kante(dw, dl) : 0) * (1 - 0.7 * glatt(1.2, 0.2, baumnah(x, z))), () => ({ s: u(0.6, 1.35) })), ['gras0', 'gras1', 'gras0'], m.kraut, { weit: 27 });
    teile(yield* streu(46, 0.2, (dw, dl, x, z) => (weg(dw, dl, 1.9, 7) && baumnah(x, z) > 1.6 ? 0.2 + kante(dw, dl) : 0), () => ({ s: u(0.8, 1.2) })), ['rispen'], m.kraut, { weit: 36, tiefe: this.tief.kraut });
    teile(yield* streu(34, 0.3, (dw, dl, x, z) => (weg(dw, dl, 2.3, 7.6) && baumnah(x, z) > 1.3 ? 0.25 + kante(dw, dl) : 0), () => ({ s: u(0.8, 1.35) })), ['birke0', 'birke1'], m.kraut, { weit: 60, tiefe: this.tief.kraut });
    teile(yield* streu(420, 0, (dw, dl) => (dl < 6.6 || dw < 1.9 ? (dw < 0.7 || dl < 4 ? 0.22 : 1) : 0.04), () => { const s = 0.03 + w() ** 3 * 0.15; return { s: [s * 1.25, s, s * 1.1], ton: u(-0.1, 0.15) }; }), ['kiesel0', 'kiesel1', 'kiesel2'], m.kiesel, { weit: 28 });
    teile(yield* streu(44, 0.3, (dw, dl) => (weg(dw, dl, 1.8, 6.8) ? 1 : 0), () => ({ s: u(0.55, 1.15) })), ['ast0', 'ast1'], m.holz, { weit: 60, tiefe: this.tief.fest, feld: 20 });
    for (const [n, zahl, r] of [['stumpf', 6, 0.7], ['liegend', 8, 1.6]]) teile(yield* streu(zahl, r, (dw, dl, x, z) => (weg(dw, dl, 3.6, 9.5) && baumnah(x, z) > r * 0.8 ? 1 : 0), () => ({ s: u(0.85, 1.2) })), [n], m.holz, { weit: 90, tiefe: this.tief.fest, feld: 30 });
    this.einzeln = einzeln; U.uTalhoehe.value = 0.2;
  }
  /** Baum neu stellen (zittert, fällt) oder wegnehmen */
  /** Netz und Lage eines Baums, für die Kerbe */
  stamm(id) { const [k, i] = this.baum[id], o = this[k].L[i]; const s = Array.isArray(o.s) ? o.s : [o.s ?? 1, o.s ?? 1]; return { netz: this.k.netze[`fichte${k}_0`], breit: s[0], hoch: s[1], lage: matrix(o).clone(), rinde: this.k.stoffe.indexOf('rinde') }; }
  stelleBaum(id, kx, kz, weg) { const [k, i] = this.baum[id], s = this[k]; s.weg[i] = weg ? 1 : 0; s.setze(i, { ...s.L[i], kx, kz }); }
  /** Vor jedem Bild: Was ist zu sehen, und wie fein? */
  stelle(kamera) { kamera.updateMatrixWorld(); this.pv.multiplyMatrices(kamera.projectionMatrix, kamera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pv); const A = U.uAuge.value, t = U.uZeit.value, war = this.war ||= { x: 0, z: 0, t: 0 }; A.setFromMatrixPosition(kamera.matrixWorld); const dt = Math.hypot(A.x - war.x, A.z - war.z) > 3 ? 0 : Math.max(0, t - war.t); Object.assign(war, { x: A.x, z: A.z, t });      // Springt die Kamera, wechselt alles sofort
    for (const s of this.scharen) s.stelle(A, this.frustum, this.fein, dt); for (const b of this.beete) b.stelle(A, this.frustum, this.fein, dt); }
  raeume() { this.gruppe.traverse((n) => { if (n.isInstancedMesh) n.dispose(); }); this.gruppe.clear(); this.boden?.geometry.dispose(); U.uKarte.value?.dispose(); this.scharen = []; this.beete = []; }
}
