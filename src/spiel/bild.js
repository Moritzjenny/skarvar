// Das Bild: Wald, Lager, Leute, Wetter und Licht, gesehen aus den eigenen Augen. Rechnet nichts am Spiel, zeigt nur den Zustand z.
import * as THREE from 'three';
import { UHR } from '../gemeinsam/daten.js';
import { dachFertig, enden } from '../gemeinsam/aktionen.js';
import { niedrig, stufe } from '../gemeinsam/gelaende.js';
import { gemach, waermeAn } from '../bild/anwaermen.js';
import { BALKEN_VOR, balkenlage, Figur, Haende, TREFFER } from '../bild/figur.js';
import { Guete } from '../bild/guete.js';
import { Himmel, fahrplan } from '../bild/himmel.js';
import { Lager } from '../bild/lager.js';
import { Nachbild } from '../bild/nachbild.js';
import { Rohling } from '../bild/rohling.js';
import { Sachen } from '../bild/sachen.js';
import { U } from '../bild/stoff.js';
import { Wald } from '../bild/wald.js';
import { Wetter } from '../bild/wetter.js';
import { unterDach } from './steuerung.js';
/** Nach so vielen Sekunden sitzt die Axt im Holz */
export const HIEB_SITZT = 0.6 * TREFFER;
const weich = (a, b, t) => a + (b - a) * t, V = new THREE.Vector3(), PLAN = fahrplan(UHR), GROESSTES = 3.8e6, HIEB = 0.6, HOCH = new THREE.Vector3(0, 1, 0), BLICK = new THREE.PerspectiveCamera();      // mehr fertige Bildpunkte sieht niemand
/** Rechnet der Prozessor das Bild, weil es keine Grafikkarte gibt? */
const ohneKarte = () => { try { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'), n = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; g.getExtension('WEBGL_lose_context')?.loseContext(); return /swiftshader|llvmpipe|softpipe|basic render|software/i.test(n); } catch { return false; } };

export class Bild {
  constructor(leinwand) {
    this.schlicht = ohneKarte(); const r = this.r = new THREE.WebGLRenderer({ canvas: leinwand, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); { const echt = r.renderBufferDirect; r.renderBufferDirect = (k, s, g, m, d, gr) => { if (!d.isInstancedMesh || d.count) echt(k, s, g, m, d, gr); }; }      // Von einem Schwarm, der gerade leer ist, stellt three sonst trotzdem alles ein
    r.shadowMap.enabled = !this.schlicht; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.szene = new THREE.Scene(); this.kamera = new THREE.PerspectiveCamera(62, 1, 0.08, 900); this.kamera.rotation.order = 'YXZ'; this.szene.add(this.kamera); this.figuren = new Map(); this.ansicht = new Map(); this.zeit = 0; this.weitung = 0; this.greift = 0; this.pupille = 1; this.wo = new THREE.Vector3(); this.da = false;
  }
  /** Sobald alles geladen ist: Kacheln und Modelle (src/bild/kunst.js), Leute (src/bild/figur.js). Richtet ein, baut das erste Gelände und malt verborgen einmal alles, was es je zu sehen gibt.
   *  Alles in kleinen Stücken, die Seite bleibt bedienbar. gel, z: womit die Startseite beginnt. wieweit(0 … 1) */
  async bereite(kunst, leute, gel, z, wieweit = () => {}) {
    await gemach(this.richtetEin(kunst, leute)); wieweit(0.04); await gemach(this.baut(gel)); wieweit(0.12); const probe = probezustand(z, gel); this.haende.zeig('r', 'axt1'); this.haende.zeig('l', 'grasbuendel'); this.stein.forme([{ x: 0, y: 0, da: true, k: true, kruste: false }], [[0, 0], [1, 0], [0, 1], [1, 1]], 1, 1);
    try { this.kalt = await waermeAn(this.r, () => this.maleAlles(probe), { szene: this.szene, kamera: this.kamera, texturen: this.texturen, zugleich: this.schlicht, wieweit: (k) => wieweit(0.12 + 0.88 * k) }); } catch (e) { console.error('Vorwärmen', e); }      // Dann ruckelt es beim ersten Mal, aber gespielt wird trotzdem
    this.leereLeute(); this.haende.gruppe.visible = false; this.feuerKraft = 0; this.pupille = 1; this.wo.set(0, -99, 0); this.da = true;
  }
  /** Zeichnet, was da ist, auch was gerade versteckt oder nicht im Bild ist */
  maleAlles(z) {
    const nach = this.nach, war = []; nach.zeichne = (s, k, himmel, h, o) => { for (const q of [s, this.wetter.szene]) q.traverse((n) => { war.push([n, n.visible, n.frustumCulled]); n.visible = true; n.frustumCulled = false; }); Nachbild.prototype.zeichne.call(nach, s, k, himmel, { ...h, strahlen: 1 }, o); };
    this.feuerKraft = 1; try { this.male(z, { ich: 'ich', augen: 'ich', blick: { tempo: 0, phase: 0, scheibe: 0 }, dt: 0, neu: true }); } finally { delete nach.zeichne; for (const [n, v, f] of war) { n.visible = v; n.frustumCulled = f; } }
  }
  *richtetEin(kunst, leute) {
    this.k = kunst; this.volk = leute; this.texturen = [kunst.farbe, kunst.relief, ...Object.values(leute.da).flatMap((p) => Object.values(p.bilder))]; const s = this.szene; this.wald = new Wald(kunst); s.add(this.wald.gruppe); yield; this.himmel = new Himmel(s); yield; this.wetter = new Wetter(); this.teilchen = this.wetter.teilchen; this.nach = new Nachbild(this.r); yield; this.lager = new Lager(kunst, this.wald, s); yield; this.sachen = new Sachen(kunst, this.wald, s); yield; this.stein = new Rohling(kunst, s); yield;
    if (this.schlicht) { Object.assign(this.nach.an, { strahlen: false, schein: false, glatt: false }); this.wald.fein = 0.12; for (const t of this.texturen) t.anisotropy = 1; } this.haende = new Haende(kunst, leute); this.haende.gruppe.visible = false; this.kamera.add(this.haende.gruppe);
    this.guete = new Guete(innerWidth * innerHeight * this.dichte ** 2); this.groesse();
  }
  dichteste() { return Math.min(2, globalThis.devicePixelRatio || 1, Math.sqrt(GROESSTES / Math.max(1, innerWidth * innerHeight))); }
  get dichte() { return this.schlicht ? 0.5 : this.dichteste() * (this.guete?.ganz ?? 1); }
  get rest() { return this.lager.rest; } get feuer() { return this.lager.feuer.gruppe; } get feuerKraft() { return this.lager.feuer.kraft; } set feuerKraft(k) { this.lager.feuer.kraft = k; } get dach() { return this.lager.dach; } get v() { return this.stand; } set v(v) { this.stand = v; }
  groesse() { const b = innerWidth, h = innerHeight, d = this.dichte; this.r.setPixelRatio(d); this.r.setSize(b, h, false); this.nach?.groesse(Math.round(b * d), Math.round(h * d), this.schlicht ? 1 : this.guete.klein); this.kamera.aspect = b / h; this.fov = b < h ? 74 : 62; this.blickweite(this.fov); }
  /** Bildwinkel in Grad, senkrecht */
  blickweite(f) { this.kamera.fov = f; this.kamera.updateProjectionMatrix(); }
  /** Beugt sich über den Klopfstein. So nah braucht es feine Schatten, dafür reichen sie weniger weit. k 0: Die Kamera bleibt, wo sie ist, 1: ganz darüber. fov: Bildwinkel ohne Beugen */
  ueberStein(k, fov) {
    const S = this.himmel.sonne.shadow; S.camera.far = 58 - 42 * k; S.normalBias = 0.035 - 0.029 * k; this.blickweite(fov + (35 - fov) * k); if (k <= 0) return; const K = this.kamera, s = this.stein.gruppe, w = s.rotation.y, dort = (x, y, z) => V.set(x, y, z).applyAxisAngle(HOCH, w).add(s.position); BLICK.position.copy(dort(0, 0.405, 0.225)); BLICK.lookAt(dort(0, 0.005, 0.018)); K.position.lerp(BLICK.position, k); K.quaternion.slerp(BLICK.quaternion, k); K.updateMatrixWorld();
  }
  /** Beugt sich beim Feuermachen vor, bis man über dem Brett kauert. k 0 … 1, kw: Blickrichtung */
  ueberFeuer(k, kw) { if (k <= 0) return; const o = this.arbeit('bohren'), K = this.kamera; K.position.lerp(V.set(o.x - Math.sin(kw) * 0.56, o.y + 0.60, o.z - Math.cos(kw) * 0.56), k); K.updateMatrixWorld(); }
  /** Wo in der Welt die Hände bei einem Handgriff arbeiten. ziel: Person oder Hälfte des Torsteins */
  arbeit(art, ziel, z) {
    if (art === 'bohren' || art === 'halten') return this.lager.feuer.loch(); if (art === 'hand') return this.lager.tor[ziel === 'a' ? 0 : 1].scheibe.getWorldPosition(new THREE.Vector3()); const p = art === 'wecken' && z.spieler[ziel]; return p ? new THREE.Vector3(p.x, this.gel.hoehe(p.x, p.z) + 0.24, p.z) : null;
  }
  /** Kommt der Rechner nicht nach, bekommt die Szene weniger Bildpunkte, und umgekehrt */
  passeAn(ms) { if (!this.da || this.schlicht) return; const g = this.guete, ganz = g.ganz; if (!g.miss(ms)) return; this.wald.fein = g.fein; this.nach.an.strahlen = g.strahlen; if (g.ganz !== ganz) this.groesse(); else this.nach.groesse(Math.round(innerWidth * this.dichte), Math.round(innerHeight * this.dichte), g.klein); }

  /** Baut den ganzen Ort zu einem Gelände auf */
  baue(gel) { for (const _ of this.baut(gel)); }
  *baut(gel) { this.gel = gel; this.stand = -1; yield* this.wald.baut(gel); yield; this.lager.baue(gel); yield; this.sachen.baue(gel); this.stein.baue(gel); yield; yield* this.himmel.weite.baut(gel, this.k.netze, this.wald); yield; this.wetter.baue(gel); }
  frisch(z) { this.stand = z.v; this.sachen.frisch(z); }
  hieb(id, w) { this.sachen.hieb(id, w); }
  imZelt(x, y, z) { this.lager.zelt.updateMatrixWorld(); return this.lager.zelt.localToWorld(new THREE.Vector3(x, y, z)); }
  leereLeute() { for (const f of this.figuren.values()) { this.szene.remove(f.gruppe); f.raeume?.(); } this.figuren.clear(); this.ansicht.clear(); this.stand = -1; }

  /** o: { ich, dt, augen: aus wessen Augen man schaut, blick: { tempo, rennt, dreh, haelt }, ziel: angeschaute Sache, schlaegt, pustet, lage, versteckt, neu, klar, kalt, dunkel } */
  zeichne(z, o) { if (this.da) this.male(z, o); }
  male(z, o) {
    const dt = o.dt, t = this.zeit += dt, K = this.kamera, L = this.lager; U.uZeit.value = t; if (z.v !== this.stand || o.neu) this.frisch(z); K.updateMatrixWorld(); const auge = V.setFromMatrixPosition(K.matrixWorld).clone();
    const h = this.himmel.stelle(z.uhr, PLAN, o.klar || 0), dicht = dachFertig(z); this.himmel.regen = h.regen; this.gewoehne(h, auge, o.neu ? 1e3 : dt); U.uDach.value.set(L.dach.position.x, L.dach.position.z, dicht ? L.dach.position.y + 2.1 : -99, 2.05);
    L.zeige(z, t, dt); this.fuelle(o.fuelle || 0); const trag = this.balken(z, o, auge); this.sachen.stelle(z, auge, t, dt, o.ziel?.id, trag); this.leute(z, o, h); this.eigeneHaende(z, o, trag);
    if (L.licht > 0.3 && Math.random() < dt * 26 * L.licht) { const T = this.gel.orte.tor, q = Math.random() < 0.5 ? T.a : T.b; this.teilchen.neu({ x: q.x + Math.random() - 0.5, y: this.gel.hoehe(q.x, q.z) + 0.6 + Math.random() * 1.9, z: q.z + 0.5, vy: 0.35, vz: 0.1, d: 2.2, gross: 0.014, weich: 1, hell: 5 * L.licht, farbe: '#ffb45c' }); }
    this.wald.stelle(K); this.wetter.stelle(h, dt, L.feuer.gruppe.position, L.feuer.kraft); this.r.info.reset(); const sprung = this.wo.distanceToSquared(auge) > 2.2; this.wo.copy(auge);      // Springt die Kamera, gilt das alte Bild nicht mehr
    // Sonne und Feuer malen ihre Schatten abwechselnd, jedes in jedem zweiten Bild. Das sieht man nicht, und es spart die halbe Arbeit dafür
    const sonne = this.himmel.sonne.shadow, glut = L.feuer.licht.shadow, beide = o.neu || sprung; this.wechsel = !this.wechsel; sonne.autoUpdate = false; sonne.needsUpdate = beide || this.wechsel; if (!beide && this.wechsel) glut.needsUpdate = false;
    this.nach.zeichne(this.szene, K, this.himmel, h, { neu: o.neu || sprung, wetter: this.wetter, kalt: o.kalt || 0, dunkel: o.dunkel || 0 });
  }
  /** Startseite: Die eigene Figur steht im Gegenlicht. Das Licht des Lagerfeuers, das dort nicht brennt, kommt dann von vorn, ohne Schatten. k 0 … 1 */
  fuelle(k) {
    const l = this.lager.feuer.licht; l.shadow.intensity = k ? 0 : 1; l.color.set(k ? '#ffe0bd' : '#ffb36a'); if (!k) return; const [p] = this.ansicht.values(), K = this.kamera; if (!p) return;
    V.set(-0.95, 0.75, 0).applyQuaternion(K.quaternion).add(K.position); const d = Math.hypot(V.x - p.x, V.z - p.z), n = Math.min(1, 2.5 / d); V.set(p.x + (V.x - p.x) * n, V.y, p.z + (V.z - p.z) * n); l.parent.worldToLocal(l.position.copy(V)); l.intensity = 11 * k;
  }
  /** Die Augen gewöhnen sich ans Dunkel: Weg vom Feuer sieht man nachts nach ein paar Sekunden mehr, am Feuer blendet es wieder */
  gewoehne(h, auge, dt) {
    const F = this.lager.feuer, hell = Math.max(...h.licht) + Math.max(...h.himmel), nacht = Math.min(1, Math.max(0, (1.9 - hell) / 0.9)), soll = 1 + 0.75 * nacht * (1 - Math.min(1, F.kraft * 1.4) * Math.max(0, 1 - auge.distanceTo(F.gruppe.position) / 12));
    this.pupille += (soll - this.pupille) * Math.min(1, dt * (soll < this.pupille ? 2.2 : 0.45)); h.belichtung *= this.pupille;
  }
  /** Der Balken, den man selbst trägt: Das eigene Ende liegt vor einem in den Händen, das andere dort, wo es wirklich ist. ort: wo man ihn fasst, r: Richtung zum andern Ende */
  balken(z, o, auge) {
    const p = z.spieler[o.augen], s = p?.traegt && o.blick && z.stuecke[p.traegt.stueck]; if (!s) { this.packt = 0; return null; } this.packt = Math.min(1, this.packt + o.dt * 4.5); const w = this.kamera.rotation.y - Math.PI, a = Math.sin(w), c = Math.cos(w), B = BALKEN_VOR, meins = p.traegt.ende === 'a', e = enden(s)[meins ? 'b' : 'a'], g = Math.min(1, (o.blick.tempo || 0) / 2.4), f = o.blick.phase || 0, x = B.x + 0.007 * Math.cos(f) * g, y = B.y - 0.013 * Math.abs(Math.sin(f)) * g, vor = 0.010 * Math.sin(2 * f) * g - B.z;      // Beim Gehen schwingt er mit und zerrt bei jedem Schritt
    const ort = new THREE.Vector3(auge.x + a * vor - c * x, auge.y + y, auge.z + c * vor + a * x), r = new THREE.Vector3(e.x, e.y, e.z).sub(ort).normalize(), q = new THREE.Quaternion(...s.q), jetzt = V.copy(HOCH).applyQuaternion(q).multiplyScalar(meins ? -1 : 1);
    return { stueck: p.traegt.stueck, k: this.packt, ort, r, mitte: ort.clone().addScaledVector(r, s.l / 2 - balkenlage(a * r.z - c * r.x, -a * r.x - c * r.z).bis), q: new THREE.Quaternion().setFromUnitVectors(jetzt, r).multiply(q) };
  }
  leute(z, o, h) {
    const dt = o.dt, t = this.zeit, P = this.teilchen, G = this.gel.hoehe, L = niedrig(this.gel, z); for (const [id, f] of this.figuren) if (!z.spieler[id]) { this.szene.remove(f.gruppe); f.raeume?.(); this.figuren.delete(id); this.ansicht.delete(id); }
    for (const [id, p] of Object.entries(z.spieler)) {
      let f = this.figuren.get(id); const selbst = id === o.augen; const kleid = p.farbe + JSON.stringify(p.aussehen); if ((!f || f.kleid !== kleid || f.selbst !== selbst) && this.volk.bereit(p.farbe, p.aussehen)) { if (f) { this.szene.remove(f.gruppe); f.raeume?.(); } f = new Figur(this.k, this.volk, { farbe: p.farbe, aussehen: p.aussehen }); f.kleid = kleid; f.selbst = selbst; if (selbst) nurSchatten(f.gruppe); this.figuren.set(id, f); this.szene.add(f.gruppe); if (!this.ansicht.has(id)) this.ansicht.set(id, { x: p.x, y: p.y, z: p.z, w: p.w }); }
      if (!f) continue;      // ihr Bild ist noch unterwegs
      const a = this.ansicht.get(id), k = id === o.ich ? 1 : Math.min(1, dt * 11), fern = Math.hypot(a.x - p.x, a.z - p.z) > 5; if (fern) Object.assign(a, { x: p.x, y: p.y, z: p.z }); a.x = weich(a.x, p.x, k); a.z = weich(a.z, p.z, k); const am = p.liegt || p.um > z.t, auf = am ? stufe(L, p.x, p.z) : p.y - G(p.x, p.z), oben = auf > 0.04, boden = oben ? (x, q) => G(x, q) + stufe(L, x, q) : G; a.y = weich(a.y, G(a.x, a.z) + (oben ? auf : 0), fern || (oben && id === o.ich) ? 1 : Math.min(1, dt * 18)); a.w = p.w; const lage = o.lage?.[id] || a, s = z.t - p.hieb, art = o.schlaegt && id === o.ich ? 'schlagen' : p.tut?.art;
      f.bewege(lage, { zeit: t + p.farbe * 2, art, ort: this.arbeit(art, p.tut?.ziel, z), hoehe: boden, oben, luft: oben ? a.y - boden(a.x, a.z) : 0, decke: (unterDach(this.gel, z, a)?.hoch ?? 9) - (oben ? auf : 0), blick: selbst ? null : o.schaut?.[id] || this.naechste(z, id, a), hieb: p.hieb > 0 && s < HIEB ? s / HIEB : -1, traegt: !!p.traegt, ...this.last(z, p), liegt: p.liegt || p.um > z.t, axt: p.axt, dreht: z.feuer.glut > 0.01, pustet: o.pustet?.[id] || 0 }, dt); a.mund = f.mund(a.mund); f.gruppe.visible = o.versteckt !== id && !p.fort;
      if (z.uhr > UHR.regen - 30 && z.uhr < UHR.morgen + 40 && !p.liegt && f.gruppe.visible) { f.atem = (f.atem ?? Math.random() * 2) + dt; if (f.atem > 2.7) { f.atem = Math.random() * 0.4; if (selbst) { const d = V.set(0, 0, -1).applyQuaternion(this.kamera.quaternion), q = this.kamera.position; for (let i = 0; i < 6; i++) { const w = 0.34 + i * 0.07, r = () => (Math.random() - 0.5) * 0.16; P.neu({ x: q.x + d.x * 0.34, y: q.y + d.y * 0.34 - 0.21, z: q.z + d.z * 0.34, vx: d.x * w + r(), vy: 0.10 + d.y * 0.3 + r() * 0.5, vz: d.z * w + r(), d: 0.9 + Math.random() * 0.6, gross: 0.05 + i * 0.012, wachs: 0.24, weich: 1, alpha: 0.055, farbe: '#dfe5ee' }); } } else { const m = f.mund(V); for (let i = 0; i < 6; i++) { const w = 0.22 + i * 0.06, r = () => (Math.random() - 0.5) * 0.14; P.neu({ x: m.x, y: m.y, z: m.z, vx: Math.sin(lage.w) * w + r(), vy: 0.10 + r() * 0.5, vz: Math.cos(lage.w) * w + r(), d: 0.8 + Math.random() * 0.6, gross: 0.05, wachs: 0.22, weich: 1, alpha: 0.16, farbe: '#dfe5ee' }); } } } }
    }
  }
  /** Der Balken in den Händen: das eigene Ende und die Richtung zum andern. Fasst sonst niemand an, wird er geschleift */
  last(z, p) {
    const s = p.traegt && z.stuecke[p.traegt.stueck]; if (!s) return null; const E = enden(s), e = E[p.traegt.ende], n = E[p.traegt.ende === 'a' ? 'b' : 'a'], l = Math.hypot(n.x - e.x, n.y - e.y, n.z - e.z) || 1; return { schleift: !(s.griff.a && s.griff.b), last: { ...e, r: { x: (n.x - e.x) / l, y: (n.y - e.y) / l, z: (n.z - e.z) / l } } };
  }
  /** Wer nahe ist, wird angeschaut: Ort der Augen, oder null */
  naechste(z, id, a) { let d = 4.5, n = null; for (const [i, p] of Object.entries(z.spieler)) { const l = i === id || p.fort ? 99 : Math.hypot(p.x - a.x, p.z - a.z); if (l < d) { d = l; n = p; } } return n && { x: n.x, y: this.gel.hoehe(n.x, n.z) + (n.liegt ? 0.3 : n.tut ? 1.0 : 1.55), z: n.z }; }
  eigeneHaende(z, o, trag) {
    const H = this.haende, p = z.spieler[o.augen], an = !!p && !!o.blick && !o.schlaegt; H.gruppe.visible = an; if (!an) return; const b = o.blick, s = z.t - p.hieb, art = b.scheibe > 0 ? 'scheibe' : b.haelt || p.tut?.art, ziel = p.tut?.ziel; if (art === 'bohren') this.lager.feuer.stab.visible = false;      // Der Stab steckt in den eigenen Händen
    this.greift = Math.max(0, this.greift - o.dt / 0.42); const kleid = p.farbe + JSON.stringify(p.aussehen); if (H.kleid !== kleid) { H.kleid = kleid; H.kleide({ farbe: p.farbe, aussehen: p.aussehen }); }
    H.bewege({ zeit: this.zeit, tempo: b.tempo, rennt: b.rennt, phase: b.phase, blickdreh: { x: b.dreh || 0, y: b.fall || 0 }, art, ziel, zeigt: b.scheibe, ort: this.arbeit(art, ziel, z), hieb: p.hieb > 0 && s < HIEB ? s / HIEB : -1, getroffen: p.hieb > 0 && s > HIEB * TREFFER ? Math.max(0, 1 - (s - HIEB * TREFFER) / 0.14) : 0, traegt: !!p.traegt, last: trag && { x: trag.ort.x, y: trag.ort.y, z: trag.ort.z, r: trag.r }, axt: p.axt, haelt: b.inHand, klinge: p.tasche.klinge, dreht: b.seite ? (b.seite === 'a' ? -1 : 1) : z.feuer.glut > 0.01, glut: z.feuer.glut, pustet: o.pustet?.[o.augen] || 0, kalt: Math.max(0, 1 - p.waerme / 45), greift: this.greift, liegt: p.liegt || p.um > z.t }, o.dt);
  }
}
/** Ein Zustand, in dem alles vorkommt: gefällter und angeschlagener Baum, Balken, Dach, Feuer, die drei im Dunkeln, eine zweite Person. Kommt etwas mit neuem Material ins Spiel, gehört es auch hier hinein.
 *  Sonst stockt das Spiel, wenn es zum ersten Mal erscheint. Die Browserprobe merkt es: Im Spiel darf kein Shader dazukommen */
function probezustand(z, gel) {
  const [a, b] = gel.baeume.filter((x) => !x.dick), ich = { ...z.spieler.ich, axt: 2 }, liegt = { x: b.x, y: gel.hoehe(b.x, b.z) + 0.3, z: b.z, q: [Math.SQRT1_2, 0, 0, Math.SQRT1_2], l: 3.2, r: 0.1, los: 0, griff: {}, baum: b.id };
  return { ...z, v: -5, uhr: UHR.regen + 40, spieler: { ich, du: { ...ich, x: ich.x + 1, farbe: 1 } }, kerben: { [a.id]: 0.5 }, gefaellt: { [b.id]: true }, stuecke: { s: { ...liegt, art: 'stamm' }, b: { ...liegt, art: 'balken' } }, dach: { balken: 3, aeste: 6 }, feuer: { ...z.feuer, holz: 3, zunder: 2, glut: 0.7, an: true, rest: 60 }, augen: [[5, 5], [6, 4], [4, 4]].map(([x, z]) => ({ x, z })), ende: 'geschafft' };
}
/** Die eigene Figur sieht man nicht, sie wirft nur Schatten */
function nurSchatten(g) { const m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); g.traverse((n) => { if (n.isMesh) { n.material = m; n.castShadow = true; n.receiveShadow = false; n.renderOrder = -1; } }); }
