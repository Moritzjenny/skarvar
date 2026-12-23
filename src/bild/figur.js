// Die Leute. Aus den eigenen Augen sieht man nur die Hände (Haende), sie schweben. Von aussen sieht man die ganze Figur (Figur).
// Die Personen kommen aus Meshy: kunst/meshy.py hängt ihr Netz an die Knochen aus kunst/skelett.json. Die eigenen Hände sind einer davon nachgezogen (kunst/hand.py). Alle Bewegungen sind gerechnet, darum passt jede zu jeder Person.
// Wie Haut, Haar und Stoff im Licht aussehen, steht in stoff.js (LEUTE).
// Ein Arm steht in seinem eigenen Raum, modelliert ist der rechte: Handgelenk im Ursprung, Finger nach −z, Handrücken nach +y, Daumen nach −x. Links ist gespiegelt.
import * as THREE from 'three';
import { BALKEN, FARBEN } from '../gemeinsam/daten.js';
import { gemach } from './anwaermen.js';
import { felder } from './felder.js';
import { entpacke, hole } from './kunst.js';
import { HAND_TIEFE, U, schattenstoff, stoff } from './stoff.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = (x = 0, y = 0, z = 0, w = 1) => new THREE.Quaternion(x, y, z, w), RAD = Math.PI / 180;
const klemm = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), glatt = (a, b, x) => { const t = klemm((x - a) / (b - a)); return t * t * (3 - 2 * t); }, misch = (a, b, t) => a + (b - a) * t;
/** Bei diesem Anteil des Hiebs steckt die Axt im Holz: Hier gehören der Schlag und die Späne hin */
export const TREFFER = 0.30;

/** Die Personen: je zwei Dateien person-<name> (kunst/meshy.py), dazu wie sie in der Auswahl heissen. Alle sind gleich gross, verschieden sind Gesicht und Kleidung. Neue kommen hinten an, sonst sehen gemerkte Figuren anders aus */
export const PERSONEN = { mann1: '1', mann2: '2', mann3: '3', mann4: '4' };
/** Die Frisuren: je zwei Dateien haar-<name> (kunst/haar.py). Jede passt auf jeden Kopf */
export const FRISUREN = { kurz: 'Kurz', zerzaust: 'Zerzaust', locken: 'Locken', wild: 'Wild', zopf: 'Zopf', glatze: 'Glatze' };
/** Die Bärte (kunst/bart.py). Jeder ist auf jedes Gesicht eigens angepasst: bart-<name>-<person>. «glatt» und «stoppeln» haben kein Netz */
export const BAERTE = { glatt: 'Keiner', stoppeln: 'Stoppeln', schnauz: 'Schnauz', kinn: 'Kinnbart', kurz: 'Kurz', lang: 'Lang' };
/** Auswahl fürs Aussehen, je eine Nummer in «aussehen» (ZUEGE in src/gemeinsam/figur.js). Ohne Angabe gilt der Vorschlag zur eigenen Farbe. Neues kommt hinten an */
export const AUSWAHL = {
  gesicht: Object.values(PERSONEN), frisur: Object.values(FRISUREN), bart: Object.values(BAERTE),
  haut: ['#dcae8a', '#d49a7c', '#bf8560', '#aa7350', '#946245', '#734730', '#523425'],
  haar: ['#d8c8a4', '#b98a45', '#96602f', '#9c4a20', '#6b2a1a', '#5f3a22', '#412d22', '#221e1c', '#8d877a'],
  kleid: ['#5a1f17', '#333b2e', '#3a4c5c', '#86703e', '#574560', '#2f3840', '#7a3d2a'],
};
/** Vier Vorschläge, einer je Farbe in FARBEN */
const VORSCHLAG = [{ gesicht: 0, haut: 2, haar: 5, frisur: 1, bart: 1, kleid: 2 }, { gesicht: 1, haut: 1, haar: 3, frisur: 0, bart: 4, kleid: 0 }, { gesicht: 2, haut: 0, haar: 1, frisur: 4, bart: 0, kleid: 1 }, { gesicht: 3, haut: 4, haar: 7, frisur: 2, bart: 3, kleid: 3 }];
/** Gültige Nummern, egal was hereinkommt */
export function zuege(farbe = 0, aussehen = null) { const v = VORSCHLAG[farbe % 4] || VORSCHLAG[0], a = {}; for (const k in AUSWAHL) { const n = aussehen ? aussehen[k] ?? v[k] : v[k]; a[k] = Number.isInteger(n) && n >= 0 ? n % AUSWAHL[k].length : 0; } return a; }
const ton = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** Die Farben von Haut, Haar, Tuch (Borte, Hemd oder Schultern, je nach Person) und Kittel. Eine mittlere Stelle steht mit ½ im Bild (male() in kunst/meshy.py) */
function toene(farbe, aussehen) { const a = zuege(farbe, aussehen); return [AUSWAHL.haut[a.haut], AUSWAHL.haar[a.haar], FARBEN[farbe % 4] || FARBEN[0], AUSWAHL.kleid[a.kleid]].map((h) => V(...ton(h).map((x) => (2 * x) ** 2.2))); }

/** Welche Stücke braucht eine Figur, die so aussieht? Ohne Haar oder Bart steht dort null */
function stuecke(farbe, aussehen) { const z = zuege(farbe, aussehen), n = (L, k) => Object.keys(L)[z[k]], person = n(PERSONEN, 'gesicht'), haar = n(FRISUREN, 'frisur'), bart = n(BAERTE, 'bart'); return [`person-${person}`, haar === 'glatze' ? null : `haar-${haar}`, bart === 'glatt' ? null : `bart-${bart}-${person}`]; }
const LADER = { person: (d, m) => ladePerson(d, m), haar: (d, m) => ladeHaar(d, m), bart: (d, m) => ladeBart(d, m) };
/** Die eigenen Hände. Personen und Frisuren kommen erst, wenn jemand sie trägt. wer: { farbe, aussehen }, diese sind gleich dabei. melde(Bytes): bei jedem Stück, das ankommt */
export async function ladeLeute(pfad = 'kunst/', melde = () => {}, wer = []) {
  const da = {}, kommt = {}, hol = (n, m = () => {}) => kommt[n] ||= LADER[n.split('-')[0]](`${pfad}${n}`, m).then((x) => da[n] = x, (e) => { setTimeout(() => delete kommt[n], 3000); throw e; });      // geht es schief, versucht es das Spiel nach drei Sekunden wieder
  const [hand] = await Promise.all([ladePerson(`${pfad}hand`, melde), ...wer.flatMap((f) => stuecke(f.farbe, f.aussehen)).filter(Boolean).map((n) => hol(n, melde))]);
  return { da, hand: { ...hand, netz: beideHaende(hand) },
    /** Ist alles da, was diese Figur braucht? Sonst kommt es jetzt */
    bereit(farbe, aussehen) { const fehlt = stuecke(farbe, aussehen).filter((n) => n && !da[n]); for (const n of fehlt) hol(n).catch(() => {}); return !fehlt.length; },
    /** Alle Personen und Frisuren, eine nach der anderen. Ein Bart kommt erst, wenn ihn jemand wählt */
    async alle() { for (const n of [...Object.keys(PERSONEN).map((p) => `person-${p}`), ...Object.keys(FRISUREN).filter((f) => f !== 'glatze').map((f) => `haar-${f}`)]) await hol(n); },
  };
}
/** Der Kopf einer Datei (JSON), und wo die Daten beginnen */
function lies(puffer, art) { const s = new DataView(puffer), l = s.getUint32(4, true); if (s.getUint32(0, false) !== art) throw new Error('Leute: falsches Format'); return { kopf: JSON.parse(new TextDecoder().decode(new Uint8Array(puffer, 8, l))), ab: 8 + l }; }
const orte = (p, { min, mass }) => Float32Array.from(p, (x, i) => min[i % 3] + x / 65535 * mass[i % 3]);
/** Ein Netz, das an Knochen hängt */
function netz(P, N, uv, uvnorm, ton, art, knochen, gewicht, dreiecke) { const g = new THREE.BufferGeometry(), a = (n, w, k, norm = false) => g.setAttribute(n, new THREE.BufferAttribute(w, k, norm)); a('position', P, 3); a('normal', N, 4, true); a('uv', uv, 2, uvnorm); a('ton', ton, 4, true); a('art', art, 4); a('skinIndex', knochen, 4); a('skinWeight', gewicht, 4, true); g.setIndex(new THREE.BufferAttribute(dreiecke, 1)); return g; }

/** Eine Person aus Meshy (Aufbau der Dateien: kunst/meshy.py), oder nur eine Hand (kunst/hand.py). ruhe: je Knochen die Matrix, die ihr Netz aus der T-Haltung in seinen Raum führt */
async function ladePerson(datei, melde) {
  const [puffer, b] = await Promise.all([hole(`${datei}.bin`, melde).then(entpacke), hole(`${datei}.webp`, melde).then((d) => createImageBitmap(new Blob([d]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))]), { kopf: K, ab } = lies(puffer, 0x534b5031), { e, gross } = K, nimm = felder(puffer, ab, K);
  const P = orte(nimm(Uint16Array, e * 3, 3), K), n = nimm(Int8Array, e * 3, 3), N = new Int8Array(e * 4), uv = nimm(Uint16Array, e * 2, 2), knochen = nimm(Uint8Array, e * 4, 4), gewicht = nimm(Uint8Array, e * 4, 4), dreiecke = nimm(Uint16Array, K.i); for (let i = 0; i < e * 3; i++) N[Math.floor(i / 3) * 4 + i % 3] = n[i];
  const F = K.skelette.figur || [], kopf = F.findIndex((k) => k.n === 'kopf'), oben = []; for (let i = 0; i < e; i++) if ([0, 1, 2, 3].some((k) => knochen[i * 4 + k] === kopf && gewicht[i * 4 + k] > 127)) oben.push(V().fromArray(P, i * 3).multiplyScalar(gross));
  return { ...K, netz: netz(P, N, uv, true, new Uint8Array(e * 4).fill(128), new Uint8Array(e * 4), knochen, gewicht, dreiecke), bilder: await gemach(personbilder(b)), spitzen: F.length ? spitzen(oben, V(...F[kopf].o)) : [], ruhe: K.ruhe.map((m) => new THREE.Matrix4().set(...m, 0, 0, 0, 1)) };
}
/** Aus der rechten Hand werden zwei. Die linke ist ihr Spiegelbild: dieselben Ecken, aber an den Knochen des linken Arms, und jedes Dreieck läuft andersherum */
function beideHaende({ netz: g, ruhe }) {
  const e = g.attributes.position.count, zwei = (n) => { const a = g.attributes[n].array, b = new a.constructor(a.length * 2); b.set(a); b.set(a, a.length); return b; }, K = zwei('skinIndex'), d = g.index.array, I = new Uint16Array(d.length * 2); for (let i = e * 4; i < e * 8; i++) K[i] += ruhe.length;
  I.set(d); for (let i = 0; i < d.length; i += 3) { I[d.length + i] = e + d[i]; I[d.length + i + 1] = e + d[i + 2]; I[d.length + i + 2] = e + d[i + 1]; } return netz(zwei('position'), zwei('normal'), zwei('uv'), true, zwei('ton'), zwei('art'), K, zwei('skinWeight'), I);
}
/** Eine Frisur (Aufbau der Dateien: kunst/haar.py). Ihre Ecken stehen im Raum des Schädels: Mitte im Ursprung, halbe Breite, Höhe und Tiefe je 1 */
async function ladeHaar(datei, melde, bild = datei) {
  const [puffer, b] = await Promise.all([hole(`${datei}.bin`, melde).then(entpacke), hole(`${bild}.webp`, melde).then((d) => createImageBitmap(new Blob([d]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))]), { kopf: K, ab } = lies(puffer, 0x534b4831), { e } = K, nimm = felder(puffer, ab, K);
  const P = orte(nimm(Uint16Array, e * 3, 3), K), n = nimm(Int8Array, e * 3, 3), N = new Int8Array(e * 4), uv = nimm(Uint16Array, e * 2, 2), glied = nimm(Uint8Array, e), dreiecke = nimm(Uint16Array, K.i), knochen = new Uint8Array(e * 4), gewicht = new Uint8Array(e * 4), oben = [];
  for (let i = 0; i < e; i++) { for (let k = 0; k < 3; k++) N[i * 4 + k] = n[i * 3 + k]; oben.push(V().fromArray(P, i * 3)); const s = glied[i] / 85, k = Math.min(2, Math.floor(s)), g = Math.round(255 * (s - k)); knochen[i * 4] = k; knochen[i * 4 + 1] = k + 1; gewicht[i * 4] = 255 - g; gewicht[i * 4 + 1] = g; }
  return { ...K, netz: netz(P, N, uv, true, new Uint8Array(e * 4).fill(128), new Uint8Array(e * 4), knochen, gewicht, dreiecke), bilder: await gemach(personbilder(b)), spitzen: spitzen(oben, V()) };
}
/** Ein Bart, gebaut wie eine Frisur, dazu wo im Bild seiner Person Stoppeln wachsen (stoppelbild() in kunst/bart.py) */
async function ladeBart(datei, melde) {
  const [, vor, art, person] = datei.match(/^(.*)bart-(\w+)-(\w+)$/), [netz_, b] = await Promise.all([art === 'stoppeln' ? {} : ladeHaar(datei, melde, `${vor}bart`), hole(`${vor}bart-${person}.webp`, melde).then((d) => createImageBitmap(new Blob([d]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))]);
  const w = b.width, c = document.createElement('canvas'); c.width = c.height = w; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); b.close(); return { bilder: {}, ...netz_, art, w, wo: x.getImageData(0, 0, w, w).data };
}
/** So viel Haar liegt auf der Haut: voller Bart, Schnauz, Kinn (Rot, Grün, Blau in bart-<person>.webp), und wie körnig es ist. Unter einem Bart ist die Haut dunkel, sonst sieht man zwischen den Strähnen hindurch */
const STOPPELN = { stoppeln: [0.62, 0, 0, 0.75], schnauz: [0, 0.8, 0, 0.3], kinn: [0, 0.8, 0.8, 0.3], kurz: [0.85, 0, 0, 0.25], lang: [0.85, 0, 0, 0.25] };
/** Was am Kinn Haut war, wird zum Teil Haar: eine Kopie der Maske der Person (personbilder), nur im Gesicht verändert */
function mitStoppeln({ image: { data, width: W }, ...alt }, { wo, w, art }) {
  const d = new Uint8Array(data), [r, g, b, korn] = STOPPELN[art], m = W / w; let saat = 7;
  for (let j = 0; j < w - 1; j++) for (let i = 0; i < w - 1; i++) {
    const s = (k) => (r * wo[k] + g * wo[k + 1] + b * wo[k + 2]) / 255, o = (j * w + i) * 4, A = s(o), B = s(o + 4), C = s(o + w * 4), D = s(o + w * 4 + 4); if (A + B + C + D < 0.01) continue;
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const p = ((j * m + y) * W + i * m + x) * 4, u = x / m, v = y / m; saat = Math.imul(saat ^ saat >>> 15, 2246822519) + 40503 | 0; const z = (saat >>> 8 & 255) / 255, a = misch(misch(A, B, u), misch(C, D, u), v) * (1 - korn * z), h = d[p] * a; d[p] -= h; d[p + 1] = Math.min(255, d[p + 1] + h); }
  }
  return maskenbild(d, W);
}
/** Zehn Felder untereinander (male() in kunst/meshy.py) werden drei Texturen: Farbe und Glätte, Relief mit Schatten und Lid, und was Haut, Haar, Tuch und Kittel ist */
function* personbilder(b) {
  const w = b.width, n = w * w * 4, B = [0, 1, 2].map(() => new Uint8Array(n)), c = document.createElement('canvas'); c.width = c.height = w; const x = c.getContext('2d', { willReadFrequently: true });
  for (const [feld, bild, kanal] of [[0, 0, -1], [5, 0, 3], [1, 1, 0], [2, 1, 1], [3, 1, 2], [4, 1, 3], [6, 2, 0], [7, 2, 1], [8, 2, 2], [9, 2, 3]]) { x.drawImage(b, 0, -feld * w); yield; const d = x.getImageData(0, 0, w, w).data, z = B[bild]; yield; if (kanal < 0) z.set(d); else for (let i = 0; i < n; i += 4) z[i + kanal] = d[i]; yield; }
  b.close(); const [pFarbe, pRelief, pMaske] = B.map((d, i) => maskenbild(d, w, i ? THREE.NoColorSpace : THREE.SRGBColorSpace)); return { pFarbe, pRelief, pMaske };
}
function maskenbild(d, w, raum = THREE.NoColorSpace) { const t = new THREE.DataTexture(d, w, w, THREE.RGBAFormat, THREE.UnsignedByteType); t.colorSpace = raum; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 6; t.needsUpdate = true; return t; }

// ------------------------------------------------------------------ Hand: Finger beugen und zugreifen
const FINGER = ['zeige', 'mittel', 'ring', 'klein'], achsdreh = (a, w, q = Q()) => q.setFromAxisAngle(a, w * RAD);
/** Fingerhaltungen: je Finger [Grundgelenk, Mitte, Spitze, Spreizen], Daumen [anlegen, gegenüberstellen, Mitte, Spitze, um sich selbst gedreht]. Grad, 0 ist gestreckt */
const f4 = (g, m, s, spreiz = [0, 0, 0, 0], zu = [0, 0, 0, 0]) => FINGER.map((_, i) => [g + zu[i], m + zu[i] * 0.8, s + zu[i] * 0.5, spreiz[i]]);
const HALTUNG = {
  locker: { f: f4(20, 28, 16, [2, 0, -2, -4], [0, 3, 7, 10]), d: [14, 12, 10, 16] },
  flach: { f: f4(4, 8, 5, [3, 1, -1, -3]), d: [6, 4, 2, 6] },
  warm: { f: f4(6, 14, 9, [-3, -1, 1, 2], [0, 1, 3, 5]), d: [-4, 2, 4, 8] },
  faust: { f: f4(66, 88, 52, [3, 1, -2, -6], [-4, 0, 2, 4]), d: [22, 44, 30, 46] },
  halb: { f: f4(42, 56, 34, [2, 0, -2, -4], [-4, 0, 4, 7]), d: [20, 28, 20, 26] },
  schale: { f: f4(24, 30, 18, [4, 1, -2, -5], [0, 2, 5, 8]), d: [20, 22, 10, 14] },
  spitz: { f: [[50, 48, 22, 3], [52, 52, 26, 0], [54, 60, 34, -3], [56, 66, 38, -6]], d: [26, 46, 22, 22] },
  greift: { f: f4(10, 24, 16, [-3, -1, 1, 4]), d: [-6, 20, 6, 12] },
  platte: { f: f4(22, 26, 14, [2, 0, -2, -4], [0, 0, 3, 6]), d: [6, 34, 4, 12] },
  reibt: { f: f4(8, 14, 8, [2, 0, -1, -3], [0, 1, 3, 5]), d: [8, 6, 6, 12] },
  druck: { f: f4(-10, 14, 10, [-5, -1, 2, 6], [0, 0, 1, 3]), d: [-14, 6, 2, 8] },
  stamm: { f: f4(16, 26, 16, [-2, 0, 1, 3], [0, 1, 3, 5]), d: [-8, 22, 6, 14] },
  rand: { f: f4(74, 14, 8, [3, 1, -1, -3], [0, 0, 1, 2]), d: [-6, 92, 8, 10] },
  tastet: { f: [[24, 30, 14, 2], [30, 38, 18, 0], [42, 48, 24, -2], [50, 54, 28, -4]], d: [14, 26, 10, 14] },
};

/** Ein Arm mit seinen Knochen. seite: 1 rechts, −1 links */
class Arm {
  constructor(skelett, seite) {
    this.seite = seite; this.k = {}; this.knochen = []; this.umkehr = []; this.q = Q(); const s = (v) => V(v[0] * seite, v[1], v[2]);
    for (const n of skelett) {
      const b = new THREE.Bone(), e = n.e ? this.k[n.e] : null, o = s(n.o); b.name = n.n; b.position.copy(o); if (e) { b.position.sub(e.o); e.b.add(b); }
      const k = { b, o, l: n.l, r: n.r, beuge: n.b }; if (n.d) { k.d = s(n.d); k.u = s(n.u); k.a = V().crossVectors(k.u, k.d).normalize(); } this.k[n.n] = k; this.knochen.push(b); this.umkehr.push(heim(o));
    }
    this.L1 = this.k.oberarm.o.distanceTo(this.k.unterarm.o); this.L2 = this.k.unterarm.o.distanceTo(this.k.hand.o);
  }
  beuge(F) {
    const s = this.seite, q = this.q; FINGER.forEach((n, i) => { for (let j = 0; j < 3; j++) { const k = this.k[n + (j + 1)]; achsdreh(k.a, F.f[i][j] - k.beuge, k.b.quaternion); if (!j) k.b.quaternion.premultiply(achsdreh(k.u, -F.f[i][3] * s, q)); } });
    const [ab, gegen, m, e, um = 0] = F.d, D = this.k.daumen1; achsdreh(OBEN_, -ab * s, D.b.quaternion).premultiply(achsdreh(LAENGS, gegen * s, q)).multiply(achsdreh(D.d, um * s, q)); for (const [n, w] of [['daumen2', m], ['daumen3', e]]) { const k = this.k[n]; achsdreh(k.a, w - k.beuge, k.b.quaternion); }
  }
}
const OBEN_ = V(0, 1, 0), LAENGS = V(0, 0, 1), QUER = V(1, 0, 0);
/** Aus dem Raum, in dem ein Netz gebaut ist, in den Raum eines Knochens, der dort bei o sitzt. Die Netze der Arme bleiben so im Raum des Arms, egal wie er am Körper hängt */
const heim = (o) => new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z);

/** Welche Beugung legt die Finger um einen Stab? Gerechnet für die rechte Hand. c: Punkt auf der Achse, a: Richtung (null: eine Kugel um c), r: Dicke, d: Daumen [anlegen, gegenüber] */
function griffUm(arm, c, a, r, { d = [18, 40], spreiz = [2, 0, -2, -5], locker = 0, hoechst = [86, 104, 66], daumenAuf = null } = {}) {
  const x = V(), y = V(), z = V(), q1 = Q(), q = Q(), abstand = (p) => { x.copy(p).sub(c); return a ? Math.sqrt(Math.max(0, x.lengthSq() - x.dot(a) ** 2)) : x.length(); };
  const kette = (namen, vor) => { const o = arm.k[namen[0]].o.clone(), dreh = vor.clone(), W = []; for (let j = 0; j < namen.length; j++) { const k = arm.k[namen[j]]; let w = -8; const max = hoechst[j + 3 - namen.length]; for (; w < max; w += 1) { q.copy(dreh).multiply(achsdreh(k.a, w - k.beuge, q1)); let zu = false; for (const t of j ? [0.45, 0.75, 1] : [0.5, 0.8, 1]) { y.copy(k.d).applyQuaternion(q).multiplyScalar(k.l * t).add(o); if (abstand(y) < r + misch(k.r[0], k.r[1], t) * 0.92 + locker) zu = true; } if (zu) break; } W.push(w); dreh.multiply(achsdreh(k.a, w - k.beuge, q1)); o.addScaledVector(z.copy(k.d).applyQuaternion(dreh), k.l); } return W; };
  const f = FINGER.map((n, i) => [...kette([1, 2, 3].map((j) => n + j), achsdreh(arm.k[n + 1].u, -spreiz[i], Q())), spreiz[i]]);
  const D = arm.k.daumen1, vor = achsdreh(OBEN_, -d[0], Q()).premultiply(achsdreh(LAENGS, d[1], Q())), o = D.o.clone().addScaledVector(z.copy(D.d).applyQuaternion(vor), D.l); let dreh = vor.clone(); const W = [];
  for (const n of ['daumen2', 'daumen3']) { const k = arm.k[n]; let w = -10; for (; w < (n === 'daumen2' ? 58 : 72); w += 1) { q.copy(dreh).multiply(achsdreh(k.a, w - k.beuge, q1)); let zu = false; for (const t of [0.5, 0.8, 1]) { y.copy(k.d).applyQuaternion(q).multiplyScalar(k.l * t).add(o); if (abstand(y) < (daumenAuf ?? r) + misch(k.r[0], k.r[1], t) * 0.92 + locker) zu = true; } if (zu) break; } W.push(w); dreh.multiply(achsdreh(k.a, w - k.beuge, q1)); o.addScaledVector(z.copy(k.d).applyQuaternion(dreh), k.l); }
  return { f, d: [d[0], d[1], ...W] };
}

/** Den Daumen um einen Stiel legen, den Fingern entgegen: Er kommt vom Handballen, geht unten durch und trifft vorn auf die Spitzen. Gesucht wird in kleinen Schritten, bis er anliegt. c, a, r wie bei griffUm */
function daumenUm(arm, c, a, r) {
  const D = arm.k.daumen1, K = [arm.k.daumen2, arm.k.daumen3], GRENZEN = [[-35, 60], [-30, 110], [0, 62], [0, 78], [-80, 60]], q = Q(), h = Q(), o = V(), p = V(), d = V(), n = V().crossVectors(a, OBEN_).normalize(), unten = V().crossVectors(n, a).normalize().negate(); if (n.z > 0) n.negate();      // n: zu den Fingern hin, unten: von der Handfläche weg
  const miss = (w) => {
    let e = 0; achsdreh(OBEN_, -w[0], q).premultiply(achsdreh(LAENGS, w[1], h)).multiply(achsdreh(D.d, w[4], h)); o.copy(D.o); d.copy(D.d).applyQuaternion(q); const teil = (k, von, liegt) => { for (const t of von) { p.copy(d).multiplyScalar(k.l * t).add(o).sub(c); const l = Math.sqrt(Math.max(0, p.lengthSq() - p.dot(a) ** 2)) - r - misch(k.r[0], k.r[1], t) * 0.94; e += l < 0 ? l * l * 9e4 : liegt * l * l * 6e3; } o.addScaledVector(d, k.l); };
    teil(D, [0.6, 1], 0.05); K.forEach((k, i) => { q.multiply(achsdreh(k.a, w[2 + i] - k.beuge, h)); d.copy(k.d).applyQuaternion(q); teil(k, [0.35, 0.7, 1], 1); }); p.copy(o).sub(c); const l = Math.max(1e-4, Math.hypot(p.dot(n), p.dot(unten))), rund = Math.atan2(p.dot(n), p.dot(unten)) / RAD, quer = p.dot(a);      // rund: 0 steht die Spitze genau unter dem Stiel, darüber geht sie den Fingern entgegen
    return e + ((rund - 18) / 30) ** 2 + (Math.max(0, quer - 0.062) + Math.max(0, 0.018 - quer)) ** 2 * 4e3 + ((w[0] - 15) / 90) ** 2 + ((w[1] - 45) / 110) ** 2 + (w[4] / 70) ** 2 + ((w[2] - w[3]) / 90) ** 2;
  };
  let best = null, gut = Infinity; for (const start of [[17, 52, 25, 30, 0], [0, 20, 30, 40, -30], [30, 80, 20, 30, -40], [-10, 60, 35, 45, -50]]) { const w = [...start]; let e = miss(w); for (let s = 16; s > 0.4; s *= 0.62) for (let k = 0; k < 6; k++) for (let i = 0; i < 5; i++) for (const v of [s, -s]) { const alt = w[i]; w[i] = klemm(alt + v, ...GRENZEN[i]); const f = miss(w); if (f < e) e = f; else w[i] = alt; } if (e < gut) { gut = e; best = w; } } return best;
}

/** Drehung aus zwei Richtungen: vorn wird −z, oben wird +y */
function richte(vorn, oben, q = Q()) { const z = V().copy(vorn).normalize().negate(), x = V().crossVectors(oben, z).normalize(), y = V().crossVectors(z, x); return q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
const HANDMITTE = V(0.001, -0.004, -0.062);
/** So weit unter der Mitte liegt die Handfläche */
const FLAECHE = 0.0195, griffbei = (r) => V(0.002, -(FLAECHE + r), -0.0655);
/** Eine Lage der rechten Hand: Ort der Handmitte, Richtung der Finger, Richtung des Handrückens. mal: Grösse der Hand */
function lage(x, y, z, fx, fy, fz, rx, ry, rz, mal = 1) { const q = richte(V(fx, fy, fz), V(rx, ry, rz)); return { p: V(x, y, z).sub(HANDMITTE.clone().multiplyScalar(mal).applyQuaternion(q)), q }; }
const gespiegelt = (l) => ({ p: V(-l.p.x, l.p.y, l.p.z), q: Q(l.q.x, -l.q.y, -l.q.z, l.q.w) });

// ------------------------------------------------------------------ Die eigenen Hände
/** Dinge in der Hand. c: Punkt auf der Achse des Griffs, a: Richtung der Achse, v: wohin die Vorderseite zeigt (Schneide), r: Dicke; alles im Ding selbst gemessen */
const DING = {
  axt: { c: [0, -0.015, 0.003], a: [0, 1, 0], v: [0, 0, 1], r: 0.0205 }, axtoben: { c: [0, 0.165, 0.003], a: [0, 1, 0], v: [0, 0, 1], r: 0.0195 }, stock: { c: [0.02, 0, 0], a: [-1, 0, 0], v: [0, 1, 0], r: 0.0165 },
  gras: { c: [0, 0.13, 0], a: [0, 1, 0], v: [0, 0, 1], r: 0.019 }, ast: { c: [-0.60, 0.02, 0.03], a: [1, 0, 0], v: [0, 1, 0], r: 0.0165 },
};
const HOLZ = { stein: 'feuerstein', stock: 'stock', gras: 'grasbuendel', ast: 'tannenast' };
const achsen3 = (a, v) => { a = a.clone().normalize(); v = v.clone().addScaledVector(a, -a.dot(v)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(a, v), a, v)); };
/** Ruhelage der Axt: Ort des Griffs, Richtung zum Kopf, Richtung der Schneide */
const AXTRUHE = [V(0.262, -0.205, -0.44), V(-0.31, 0.84, -0.45), V(-0.62, -0.20, -0.76)];
/** So liegt ein Stiel quer durch die rechte Faust, der Kopf auf der Daumenseite */
const FAUST = { a: V(-0.935, -0.03, -0.35).normalize(), v: V(0, 0, -1) };
/** Die Faust um einen Stiel der Dicke r */
function griffStiel(arm, r) { const c = griffbei(r); return { c, f: griffUm(arm, c, FAUST.a, r).f, d: daumenUm(arm, c, FAUST.a, r) }; }
/** Die Hand flach auf einem Balken. rund: die Finger quer darum herum, laengs: ihm entlang. Der Daumen liegt gespreizt an */
const DRUCK = 0.007;      // so tief drückt sich die Hand in die Rinde
function griffStamm(arm) { const um = (a) => ({ f: griffUm(arm, griffbei(BALKEN.r - DRUCK), a, BALKEN.r, { spreiz: [2, 0, -1, -3] }).f, d: [-24, 14, 6, 10, 0] }); const laengs = um(V(0, 0, -1)); return { rund: um(V(-1, 0, 0)), laengs, rand: { ...laengs, d: [-46, 88, 2, 8, 0] } }; }
const zwischen = (a, b, t) => ({ ...a, p: a.p.clone().lerp(b.p, t), q: a.q.clone().slerp(b.q, t) });
const mischF = (a, b, t) => ({ f: a.f.map((x, i) => x.map((w, j) => misch(w, b.f[i][j], t))), d: [0, 1, 2, 3, 4].map((i) => misch(a.d[i] || 0, b.d[i] || 0, t)) });
const beide = (a, b, t) => ({ ...zwischen(a, b, t), f: mischF(a.f, b.f, t) });
const rauschen = (t, s) => Math.sin(t + s) * 0.5 + Math.sin(t * 1.73 + s * 2.1) * 0.3 + Math.sin(t * 2.9 + s * 0.7) * 0.2;
/** Die linke Hand in echten Koordinaten: Mitte, Richtung der Finger, Richtung des Handrückens */
const links = (x, y, z, fx, fy, fz, rx, ry, rz, mal = 1) => gespiegelt(lage(-x, y, z, -fx, fy, fz, -rx, ry, rz, mal));
/** Eine Lage aus dem Raum G = { p, q } in den Raum der Kamera holen */
const imRaum = (G, l) => ({ ...l, p: l.p.clone().applyQuaternion(G.q).add(G.p), q: G.q.clone().multiply(l.q) });

/** Reiben: die rechte Hand liegt schräg auf der linken, beide gleiten gegeneinander */
function reiben(m, zug) {
  const n = V(0.50, 0.82, 0.28).normalize(), b = V(-0.10, 0.42, -0.90), d = FLAECHE + 0.001; b.addScaledVector(n, -b.dot(n)).normalize(); const r = b.clone().applyAxisAngle(n, 0.42), l = b.clone().applyAxisAngle(n, -0.52), R = m.clone().addScaledVector(n, d).addScaledVector(r, zug + 0.012), L = m.clone().addScaledVector(n, -d).addScaledVector(l, -zug + 0.012);
  return { r: { ...lage(R.x, R.y, R.z, r.x, r.y, r.z, n.x, n.y, n.z), f: HALTUNG.reibt }, l: { ...links(L.x, L.y, L.z, l.x, l.y, l.z, -n.x, -n.y, -n.z), f: HALTUNG.reibt } };
}

/** Jede Haltung gibt für beide Hände Ort, Drehung und Finger (f) zurück. Ohne G gemessen im Raum der Kamera; mit G in einem aufrechten Raum: beim Körper oder dort, wo man arbeitet */
const POSEN = {
  frei({ t, s, c, g, re, kalt, axt, o }) {
    const eine = (sch) => { const a = lage(0.262, -0.205, -0.44, -0.30, 0.20, -0.93, 0.30, 0.94, 0.12), geh = lage(0.262, -0.205 + 0.026 * sch, -0.42 - 0.060 * sch, -0.32, 0.30 + 0.16 * sch, -0.90, 0.74, 0.66, 0.05), lauf = lage(0.222 - 0.02 * sch, -0.190 + 0.070 * sch, -0.385 - 0.090 * sch, -0.38, 0.42 + 0.24 * sch, -0.82, 0.86, 0.36, 0.30); return { ...zwischen(zwischen(a, geh, g), lauf, re), f: mischF(HALTUNG.locker, HALTUNG.faust, 0.30 + 0.10 * g * (1 - re) + 0.62 * re) }; };
    let r = eine(-s), l = eine(s); l = { ...gespiegelt(l), f: l.f }; const G = HOLZ[o.haelt];
    if (axt) { this.fass('r', `axt${axt}`, 'axt'); const [p, a, v] = AXTRUHE; r = this.stiel(V(p.x + 0.006 * c * g, p.y - 0.012 * Math.abs(s) * g + 0.02 * re, p.z + 0.022 * s * g), V(a.x - 0.10 * re, a.y, a.z + 0.05 * s * g), v); }
    else if (o.haelt === 'stein') { r = { ...lage(0.175, -0.200 - 0.010 * Math.abs(s) * g, -0.43 + 0.02 * s * g, -0.62, 0.34, -0.70, 0.62, -0.60, 0.42), f: this.griff.stein }; this.zeig('r', G, STEIN.p, STEIN.q, 0.60); }
    else if (G) { const [x, y, a, mal] = { stock: [0.20, -0.215, V(-0.62, 0.42, -0.66), 1], gras: [0.215, -0.195, V(-0.42, 0.74, -0.52), 0.55], ast: [0.215, -0.215, V(-0.66, 0.34, -0.66), 0.62] }[o.haelt]; this.fass('r', G, o.haelt, 0, mal); r = this.stiel(V(x, y - 0.010 * Math.abs(s) * g, -0.43 + 0.02 * s * g), a, V(0.1, 0.4, -0.9), o.haelt); }
    if (kalt > 0.45 && !axt && !G && g < 0.4) { const an = glatt(-0.45, 0, Math.sin(t * 0.55 + 1)) * glatt(0.45, 0.62, kalt), h = reiben(V(0.01, -0.180, -0.44), Math.sin(t * 15) * 0.024); r = beide(r, h.r, an); l = beide(l, h.l, an); }
    return { r, l, rate: 11 + 5 * g };
  },
  /** Schräg von rechts oben: ausholen, durchziehen, stecken bleiben, herausziehen */
  hieb({ axt, o }) {
    this.fass('r', `axt${axt}`, 'axt'); const h = o.hieb, K = [[0, ...AXTRUHE], [0.17, V(0.345, 0.02, -0.33), V(0.42, 0.72, 0.55), V(-0.62, 0.55, -0.56)], [TREFFER, V(0.225, -0.175, -0.545), V(-0.26, 0.30, -0.92), V(-0.85, -0.50, -0.10)], [0.50, V(0.228, -0.182, -0.545), V(-0.265, 0.285, -0.92), V(-0.85, -0.52, -0.10)], [0.66, V(0.27, -0.19, -0.46), V(-0.20, 0.55, -0.80), V(-0.70, -0.45, -0.50)], [1, ...AXTRUHE]];
    let i = 0; while (i < K.length - 2 && h > K[i + 1][0]) i++; const [a, b] = [K[i], K[i + 1]], x = klemm((h - a[0]) / (b[0] - a[0])), e = i === 1 ? x ** 2.4 : i === 0 ? 1 - (1 - x) ** 2 : x * x * (3 - 2 * x), r = { ...zwischen(this.stiel(a[1], a[2], a[3]), this.stiel(b[1], b[2], b[3]), e), f: this.griff.axt, rate: 60, fest: true };
    if (i === 1) r.p.add(V(0.05, 0.05, 0.02).multiplyScalar(Math.sin(Math.PI * e))); const w = Math.sin(Math.PI * glatt(0, 0.6, h)), l = lage(0.25 + 0.04 * w, -0.33 + 0.11 * w, -0.38 + 0.10 * w, -0.30, 0.25, -0.90, 0.85, 0.50, 0.15); return { r, l: { ...gespiegelt(l), f: HALTUNG.halb }, rate: 14 };
  },
  /** Am Feuer: Hände zur Wärme, ab und zu reiben */
  warten({ t }) {
    const a = lage(0.170, -0.165 + 0.006 * Math.sin(t * 0.9), -0.50, -0.16, 0.66, -0.74, 0.16, 0.72, 0.66), w = { r: { ...a, f: HALTUNG.warm }, l: { ...gespiegelt(a), f: HALTUNG.warm } }, an = glatt(0.55, 0.85, Math.sin(t * 0.33)), h = reiben(V(0.01, -0.175, -0.47), Math.sin(t * 11) * 0.024); return { r: beide(w.r, h.r, an), l: beide(w.l, h.l, an), rate: 6 };
  },
  /** Der Stab steht am Ort der Arbeit zwischen den Handflächen. Beim Reiben wandern die Hände nach unten und setzen oben neu an. dreht: −1…1 führt die Bewegung selbst, true bohrt von allein */
  bohren({ t, dt, o, ort }) {
    const G = ort(V(0, -0.70, -0.52), 0.70), an = o.dreht ? 1 : 0, w = this.bohrt = (this.bohrt || 0) + an * dt, takt = (w % 3.2) / 3.2, tief = takt < 0.86 ? takt / 0.86 : 1 - glatt(0.86, 1, takt), dreh = typeof o.dreht === 'number' ? klemm(o.dreht, -1, 1) : an ? Math.sin(t * 13) : 0, k = 0.56, y = 0.255 - 0.125 * tief, zug = dreh * 0.030, f = V(-0.06, 0.42, -0.90).normalize();
    const eine = (h, z, m) => ({ ...h(m * (FLAECHE + 0.007), y + f.y * z, f.z * z + 0.010, f.x * m, f.y, f.z, m, 0.02, -0.06 * m), f: HALTUNG.flach, fest: true, rate: 24 }), pu = glatt(0.05, 0.4, o.pustet || 0), cup = (h, m) => ({ ...h(m * 0.084, 0.030, 0.050, -0.26 * m, 0.04, -0.96, 0.92 * m, 0.36, -0.20), f: HALTUNG.schale, fest: true });
    if (o.stab !== false) { this.gelegt = misch(this.gelegt || 0, pu, 1 - Math.exp(-7 * dt)); const e = this.gelegt; this.zeig('frei', 'bohrstab', V(0.10 * e, 0.004 + 0.012 * e, 0.02 * e).applyQuaternion(G.q).add(G.p), G.q.clone().multiply(achsdreh(LAENGS, -84 * e, Q())).multiply(achsdreh(QUER, 20 * e, Q())).multiply(achsdreh(OBEN_, zug * 4200, Q())), k); } return { r: beide(eine(lage, zug, 1), cup(lage, 1), pu), l: beide(eine(links, -zug, -1), cup(links, -1), pu), G, rate: 12 };
  },
  /** Das Brett auf dem Boden festdrücken */
  halten({ t, o, ort }) { const G = ort(V(0, -0.74, -0.52), 0.64), pu = glatt(0.05, 0.4, o.pustet || 0), y = 0.043 + 0.003 * Math.sin(t * 1.3), eine = (h, m) => beide({ ...h(m * 0.128, y, 0.045, -0.34 * m, 0.16, -0.93, 0.10 * m, 0.96, 0.22), f: HALTUNG.platte, fest: true }, { ...h(m * 0.088, 0.032, 0.052, -0.26 * m, 0.04, -0.96, 0.92 * m, 0.36, -0.20), f: HALTUNG.schale }, pu); return { r: eine(lage, 1), l: eine(links, -1), G, rate: 10 }; },
  /** Beide Hände am Stamm, je nachdem wohin er zeigt. Vom Blick weg: Sie packen sein Ende links und rechts am Rand, die Daumen auf der Schnittfläche. Quer: beide von oben darüber. Hinter einen: von beiden Seiten darum herum, die Finger obenauf.
   *  Gerechnet als Ort rund um den Stamm (hoch: Winkel über der eigenen Seite), dem Stamm entlang (vor) und als Richtung der Finger (quer: 0 nach unten um die eigene Seite, 90 dem Stamm entlang, 180 nach oben auf die andere). So liegt die Hand immer auf dem Holz */
  stamm({ stamm }) {
    const { p, u, auf, w, t, weg, bis } = stamm(), G = this.griff.stamm, eine = (h, m) => {
      const S = V().crossVectors(u, auf).normalize().multiplyScalar(m), O = V().crossVectors(S, u).multiplyScalar(m), her = w * m > 0, hoch = misch(weg ? 14 : 50, her ? 70 : 110, t) * RAD, quer = misch(weg ? 82 : 155, her ? 180 : 0, t) * RAD, vor = weg && !her ? misch(0.022, 0.075, glatt(0, 0.3, t)) - bis : misch(weg ? 0.022 - bis : 0, her ? 0.15 : -0.15, t);
      const n = S.clone().multiplyScalar(Math.cos(hoch)).addScaledVector(O, Math.sin(hoch)), f = S.multiplyScalar(Math.sin(hoch)).addScaledVector(O, -Math.cos(hoch)).multiplyScalar(Math.cos(quer)).addScaledVector(u, Math.sin(quer)), c = p.clone().addScaledVector(u, vor).addScaledVector(n, BALKEN.r + FLAECHE - DRUCK); return { ...h(...c, ...f, ...n), f: mischF(weg ? G.rand : G.laengs, G.rund, weg ? glatt(0, 0.6, t) : Math.abs(Math.cos(quer))), klebt: true };
    }; return { r: eine(lage, 1), l: eine(links, -1), rate: 12 + 400 * glatt(0.1, 0.5, this.seit) };
  },
  /** Grashalme um Stiel und Klinge wickeln: links festhalten, rechts im Kreis herum */
  binden({ t, axt, o }) {
    const a = V(0.80, 0.34, -0.50).normalize(), l = this.stiel(V(0.125, -0.215, -0.42), V(-a.x, a.y, a.z), V(0.10, -0.42, -0.90), 'axtoben'), kopf = V(-0.125, -0.215, -0.42).addScaledVector(a, 0.175); this.fass('l', `axt${axt || o.klinge || 1}`, 'axtoben', -1.75);
    const w = t * 4.6, u = V(0, 1, 0).addScaledVector(a, -a.y).normalize(), q = V().crossVectors(a, u), m = kopf.clone().addScaledVector(u, 0.050 * Math.cos(w) + 0.016).addScaledVector(q, 0.040 * Math.sin(w)).addScaledVector(a, 0.012 * Math.sin(t * 0.9)), f = V(-0.62, -0.30, -0.72).normalize(), h = m.clone().addScaledVector(f, -0.082); return { r: { ...lage(h.x, h.y + 0.030, h.z, f.x, f.y, f.z, 0.45, 0.82, 0.35), f: HALTUNG.spitz, rate: 18 }, l: { ...gespiegelt(l), f: l.f, fest: true }, rate: 10 };
  },
  /** Klinge schlagen: links der Rohling, rechts der Schlagstein */
  schlagen({ t }) {
    const k = (t * 1.25) % 1, auf = k < 0.62 ? glatt(0, 0.62, k) : Math.max(0, 1 - ((k - 0.62) / 0.12) ** 2) * (k < 0.74 ? 1 : 0), stoss = k > 0.74 ? Math.exp(-(k - 0.74) * 22) : 0; this.zeig('r', 'feuerstein', STEIN.p, STEIN.q, 0.60); this.zeig('l', 'klinge1', V(0.004, -0.053, -0.082), Q().setFromEuler(new THREE.Euler(0.15, 1.25, 1.35)), 0.95);
    return { r: { ...lage(0.085 + 0.03 * auf, -0.150 + 0.090 * auf, -0.47 + 0.02 * auf, -0.70, -0.10 + 0.25 * auf, -0.68, 0.42, 0.86, 0.24), f: this.griff.stein, rate: 34 }, l: { ...links(-0.070, -0.265 - 0.012 * stoss, -0.47, 0.62, 0.22, -0.74, -0.42, -0.84, -0.32), f: HALTUNG.schale, fest: true, rate: 30 }, rate: 12 };
  },
  wecken({ t, ort }) { const G = ort(V(0, -0.52, -0.62), 0.66), s = Math.sin(t * 7.5) * 0.016 * glatt(-0.3, 0.3, Math.sin(t * 1.4)), eine = (h, m, vor) => ({ ...h(m * 0.100 + s, 0.052, vor - s, -0.20 * m, 0.18, -0.95, 0.14 * m, 0.95, 0.24), f: HALTUNG.platte }); return { r: eine(lage, 1, -0.02), l: eine(links, -1, 0.05), G, rate: 14 }; },
  /** Eine Hand drückt am Torstein auf die halbe Scheibe. ziel 'a' ist die linke Hälfte */
  hand({ t, o, ort }) { const G = ort(V(0, -0.30, -0.60), 0.60), m = o.ziel === 'a' ? -1 : 1, h = m > 0 ? lage : links, a = { ...h(0.016 * m, 0.004 + 0.002 * Math.sin(t * 1.5), 0.029, -0.14 * m, 0.86, -0.50, 0.10 * m, 0.50, 0.86), f: HALTUNG.druck, fest: true }, b = lage(0.262, -0.250, -0.43, -0.34, 0.30, -0.89, 0.52, 0.84, 0.10), c = { ...imRaum({ p: V(), q: G.q }, m > 0 ? gespiegelt(b) : b), f: HALTUNG.halb }, z = { p: G.q.clone().invert(), q: G.p.clone().negate() }, d = { ...c, p: c.p.clone().add(z.q).applyQuaternion(z.p), q: z.p.clone().multiply(c.q) }; return { r: m > 0 ? a : d, l: m > 0 ? d : a, G, rate: 9 }; },
  /** Die halbe Scheibe in der linken Hand betrachten. zeigt: 0 unten, 1 vor den Augen */
  scheibe({ t, o }) {
    const z = glatt(0, 1, o.zeigt ?? 1), G = { p: V(0.055, -0.46 + 0.345 * z, -0.47), q: Q().setFromEuler(new THREE.Euler(-0.42 + 0.10 * Math.sin(t * 0.8), 0.34 + 0.16 * Math.sin(t * 0.55), 0.10)) }; this.zeig('frei', 'scheibe_a', G.p, G.q);
    const l = { ...links(-0.152, -0.050, 0.010, 0.10, 0.16, -0.98, -0.98, 0.10, -0.08), f: HALTUNG.rand, fest: true, rate: 20 }, streicht = 0.055 * Math.sin(t * 1.1), r = { ...lage(0.075, 0.010 + streicht, 0.062, -0.84, 0.30, -0.45, 0.36, 0.55, 0.75), f: HALTUNG.tastet, rate: 9 }; return { r, l, G, rate: 12 };
  },
  liegt({ t }) { const r = lage(0.10, -0.17, -0.46, -0.75, 0.25, -0.61, 0.35, 0.10, 0.93), l = lage(0.26, -0.34, -0.40, -0.40, 0.10, -0.90, 0.70, 0.60, 0.20); return { r: { ...r, f: HALTUNG.halb }, l: { ...gespiegelt(l), f: HALTUNG.halb }, rate: 3 }; },
};
/** Der eigene Balken: Hier fasst man ihn an, vom Auge aus so weit rechts, unten und vorn, damit man ihn und beide Hände sieht */
export const BALKEN_VOR = { x: 0.04, y: -0.37, z: -0.57 };
/** Wie er dabei liegt. x, z: Richtung zu seinem andern Ende, vom Körper aus (x rechts, −z vorn). t: 1 heisst quer, 0 der Länge nach. weg: Er zeigt nach vorn. bis: so weit ist es von den Händen zum eigenen Ende */
export function balkenlage(x, z) { const t = glatt(0.15, 0.95, Math.abs(x) / (Math.hypot(x, z) || 1)), weg = z < 0; return { t, weg, bis: misch(weg ? 0 : 0.2, 0.22, t) }; }
const STEIN = { p: V(-0.006, -0.063, -0.084), q: Q().setFromEuler(new THREE.Euler(2.7, 0.5, 0.3)) };

/** Die eigenen Hände und was darin liegt, beim Feuer: Der Boden wirft etwas Licht zurück, und durch Gras scheint es rot. Sonst wären sie vor den Flammen schwarz.
 *  glut: { value: Vector4 }, Ort im Raum der Kamera und Stärke der Glut, über die man sich beugt */
function nahstoff(glut, o) {
  const m = stoff({ hand: true, ...o }), alt = m.onBeforeCompile, kenn = m.customProgramCacheKey; m.customProgramCacheKey = () => `${kenn()},nah`;
  m.onBeforeCompile = (s) => {
    alt(s); s.uniforms.uGlutNah = glut;
    // Der eigene Körper ist unsichtbar, wirft aber Schatten, und seine Arme stehen nie genau dort, wo man die Hände sieht. Darum fragen die Hände den Schatten ein Stück weiter vorn beim Licht ab, ausserhalb des Körpers
    s.vertexShader = s.vertexShader.replace('#include <shadowmap_vertex>', `worldPosition.xyz+=uSonne*.95;
#include <shadowmap_vertex>
#if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 0
  for(int i=0;i<NUM_POINT_LIGHT_SHADOWS;i++){ vec4 q=pointShadowMatrix[i]*vec4(welt.xyz,1.); float l=max(length(q.xyz),.01); q.xyz*=max(l-.55,min(l,.40))/l; vPointShadowCoord[i]=q; }
#endif`);
    s.fragmentShader = `uniform vec4 uGlutNah;\n#ifdef PERSON\n#define HELLER .034\n#else\n#define HELLER .075\n#endif\n${s.fragmentShader}`.replace('#include <lights_fragment_maps>', `if(uGlutNah.w>.001){ vec3 zl=uGlutNah.xyz-geometryPosition; float ld=max(length(zl),.004); zl/=ld; vec3 lc=vec3(1.,.36,.08)*uGlutNah.w/(ld*ld*55.+.22); float an=max(0.,dot(normal,zl));
    reflectedLight.directDiffuse+=lc*(material.diffuseColor*schattig*(.07+an)+vec3(1.,.20,.05)*durch*schattig*.35*(1.-an)); }
#if NUM_POINT_LIGHTS > 0
  for(int i=0;i<NUM_POINT_LIGHTS;i++){ vec3 zl=pointLights[i].position-geometryPosition; float ld=max(length(zl),.05); zl/=ld; vec3 lc=pointLights[i].color*getDistanceAttenuation(ld,pointLights[i].distance,pointLights[i].decay)*RECIPROCAL_PI;
    float rand=1.-abs(dot(normal,geometryViewDir)), gegen=max(0.,dot(-geometryViewDir,zl)), unten=.5-.5*dot(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz);
    reflectedLight.directDiffuse+=lc*material.diffuseColor*schattig*(HELLER+.13*unten*HELLER/.075)+lc*vec3(1.,.20,.05)*durch*schattig*(.10+1.1*rand*rand*rand*gegen); }
#endif
#include <lights_fragment_maps>`); }; return m;
}

/** Die Gruppe hängt an der Kamera: Ursprung ist das Auge, Blick nach −z */
export class Haende {
  constructor(kunst, leute, { farbe = 0, aussehen = null } = {}) {
    this.kunst = kunst; this.leute = leute; this.gruppe = new THREE.Group(); const glut = this.glut = { value: new THREE.Vector4() }; const { skelette, ruhe, netz, bilder } = leute.hand; this.haut = nahstoff(glut, { glanz: 0.22, person: { ...bilder, uTon: toene(farbe, aussehen), uLid: 0 } }); this.ding = nahstoff(glut, { glanz: 0.5, glas: true }); this.kraut = nahstoff(glut, { blatt: true, glanz: 0.3 });
    const S = skelette.arm, um = new THREE.Matrix4().makeScale(-1, 1, 1); this.r = new Arm(S, 1); this.l = new Arm(S, -1); this.gruppe.add(this.r.k.hand.b, this.l.k.hand.b); this.skelett = new THREE.Skeleton([...this.r.knochen, ...this.l.knochen], [...ruhe, ...ruhe.map((m) => um.clone().multiply(m))]);      // Ober- und Unterarm sind nur der Nummern wegen dabei
    this.netz = new THREE.SkinnedMesh(netz, this.haut); this.netz.frustumCulled = false; this.netz.receiveShadow = true; this.gruppe.add(this.netz); this.netz.bind(this.skelett, new THREE.Matrix4());
    // Griffe: einmal ausrechnen, wie sich die Finger um etwas legen
    this.griff = { ...Object.fromEntries(Object.entries(DING).map(([n, { r }]) => [n, griffStiel(this.r, r)])), stein: griffUm(this.r, STEIN.p, null, 0.043, { d: [10, 46], spreiz: [8, 2, -4, -10] }), stamm: griffStamm(this.r) };
    this.dinge = {}; this.halter = { r: new THREE.Group(), l: new THREE.Group(), frei: new THREE.Group() }; this.r.k.hand.b.add(this.halter.r); this.l.k.hand.b.add(this.halter.l); this.gruppe.add(this.halter.frei);
    const leer = () => ({ p: V(0.3, -0.6, -0.3), q: Q(), f: mischF(HALTUNG.locker, HALTUNG.locker, 0) }); this.ist = { r: leer(), l: leer() }; this.phase = 0; this.tempo = this.renn = this.tief = 0; this.nach = { x: 0, y: 0 }; this.klinge = V(0, 0.365, 0.12); this.neu = true; this.hat = ''; this.seit = 0;
  }
  /** Die Farbe der Haut wechseln */
  kleide({ farbe = 0, aussehen = null } = {}) { this.haut.userData.eigen.uTon.value = toene(farbe, aussehen); }

  /** Zeigt ein Ding in einer Hand (r, l) oder frei. p, q: Ort und Drehung im Raum des Halters */
  zeig(wo, name, p = null, q = null, mal = 1) {
    const s = `${wo}:${name}`; let m = this.dinge[s]; if (!m) { m = this.dinge[s] = new THREE.Mesh(this.kunst.netze[name], /gras|tannen|zunder/.test(name) ? this.kraut : this.ding); m.receiveShadow = true; m.frustumCulled = false; this.halter[wo].add(m); } m.userData.da = true; if (p) m.position.copy(p); if (q) m.quaternion.copy(q); m.scale.setScalar(mal); return m;
  }
  /** Ein Ding mit Stiel in die Faust legen. rolle: um den Stiel gedreht */
  fass(wo, name, art, rolle = 0, mal = 1) { const d = DING[art], m = wo === 'l' ? -1 : 1, q = achsen3(FAUST.a.clone().setX(FAUST.a.x * m), FAUST.v).multiply(Q().setFromAxisAngle(OBEN_, rolle)).multiply(achsen3(V(...d.a), V(...d.v)).invert()), c = this.griff[art].c; return this.zeig(wo, name, V(c.x * m, c.y, c.z).sub(V(...d.c).multiplyScalar(mal).applyQuaternion(q)), q, mal); }
  /** Wo muss die rechte Hand hin, damit ihr Griff bei p liegt, der Kopf des Stiels nach a zeigt und die Schneide nach v? */
  stiel(p, a, v, art = 'axt') { const q = achsen3(a, v).multiply(achsen3(FAUST.a, FAUST.v).invert()); return { p: p.clone().sub(this.griff[art].c.clone().applyQuaternion(q)), q, f: this.griff[art] }; }

  /** o: { zeit, tempo, rennt, phase, art, hieb, getroffen, traegt, last, axt, haelt, dreht, glut, pustet, kalt, greift, blickdreh, liegt, ort }.
   *  ort: { x, y, z } in der Welt, wo man gerade arbeitet (Loch im Brett, Schläfer, Scheibe): Dann liegen die Hände auf dem Bild genau dort */
  bewege(o, dt) {
    const t = o.zeit, k = (r) => 1 - Math.exp(-r * dt), v = o.tempo || 0; this.tempo += (v - this.tempo) * k(9); this.renn += ((typeof o.rennt === 'number' ? o.rennt : o.rennt ? 1 : 0) - this.renn) * k(7); const g = klemm(this.tempo / 3.6), re = this.renn * g;
    this.phase = o.phase ?? this.phase + dt * (v > 0.2 ? 3 + v * 1.65 : 0); const ph = this.phase, kalt = o.kalt || 0, axt = o.axt || 0, art = o.liegt ? 'liegt' : POSEN[o.art] ? o.art : o.traegt ? 'stamm' : o.hieb >= 0 && axt ? 'hieb' : 'frei';
    if (art !== this.art) { this.art = art; this.seit = 0; } else this.seit += dt; U.uHand.value = art === 'stamm' ? 1 : HAND_TIEFE;
    // Der Körper steht aufrecht, auch wenn der Kopf nach unten schaut: Drehung vom Körper in den Raum der Kamera
    this.gruppe.updateWorldMatrix(true, false); const kq = this.gruppe.getWorldQuaternion(Q()), vorn = V(0, 0, -1).applyQuaternion(kq), auf = Q().setFromAxisAngle(OBEN_, Math.atan2(-vorn.x, -vorn.z)).premultiply(kq.clone().invert()), hinein = (p) => this.gruppe.worldToLocal(V(p.x, p.y, p.z));
    const ort = (sonst, weit) => { let p; if (o.ort) { p = hinein(o.ort); const l = p.length(); if (l > weit) p.multiplyScalar(weit / l); } else p = sonst.clone().applyQuaternion(auf); return { p, q: auf }; };
    const stamm = () => { const l = o.last && typeof o.last === 'object' ? o.last : null, B = BALKEN_VOR, im = (x, y, z) => V(x, y, z).applyQuaternion(auf), u = l?.r ? V(l.r.x, l.r.y, l.r.z).applyQuaternion(kq.clone().invert()).normalize() : im(0, 0, -1); const L = balkenlage(u.dot(im(1, 0, 0)), u.dot(im(0, 0, 1))); if (!L.weg) u.negate(); return { ...L, p: l ? hinein(l) : im(B.x, B.y, B.z), u, auf: im(0, 1, 0), w: u.dot(im(1, 0, 0)) }; };      // u: dem Balken entlang, vom Blick weg
    for (const m of Object.values(this.dinge)) m.userData.da = false; let { r: R, l: L, G, rate = 11 } = POSEN[art].call(this, { t, dt, s: Math.sin(ph), c: Math.cos(ph), g, re, kalt, axt, o, ort, stamm }); if (G) { R = imRaum(G, R); L = imRaum(G, L); }
    const hell = (art === 'bohren' || art === 'halten') && o.glut ? 4.4 * o.glut * (1 + 0.7 * (o.pustet || 0)) * (0.86 + 0.14 * rauschen(t * 9, 2)) : 0, W = this.glut.value; W.w += (hell - W.w) * k(9); if (G && hell) { W.x = G.p.x; W.y = G.p.y; W.z = G.p.z; }      // Glut im Raum der Kamera
    // Aufheben: kurz nach vorn greifen, mit der freien Hand
    const u = o.greift || 0; if (u > 0.01 && (art === 'frei' || art === 'hieb')) { const e = Math.sin(Math.PI * klemm(1 - u)) ** 0.8, h = { ...lage(0.085, -0.120, -0.54, -0.50, 0.42, -0.76, 0.36, 0.80, 0.42), f: mischF(HALTUNG.greift, HALTUNG.halb, glatt(0.62, 0.35, u)) }; if (axt) L = beide(L, { ...gespiegelt(h), f: h.f }, e); else R = beide(R, h, e); rate = 26; }
    // Hat man plötzlich etwas anderes in der Hand, gehen die Hände kurz nach unten aus dem Bild
    const hat = Object.keys(this.dinge).filter((n) => this.dinge[n].userData.da).join(); if (this.neu) this.hat = hat; if (hat !== this.hat) { this.tief += dt / 0.13; if (this.tief >= 1) { this.tief = 1; this.hat = hat; this.springt = true; } else if (this.vorher) { ({ R, L } = this.vorher); for (const n in this.dinge) this.dinge[n].userData.da = this.vorher.da.has(n); } } else this.tief = Math.max(0, this.tief - dt / 0.24);
    if (hat === this.hat) this.vorher = { R, L, da: new Set(Object.keys(this.dinge).filter((n) => this.dinge[n].userData.da)) }; const weg = -0.34 * glatt(0, 1, this.tief); this.halter.frei.position.y = weg;
    const dr = typeof o.blickdreh === 'number' ? { x: o.blickdreh, y: 0 } : o.blickdreh || { x: 0, y: 0 }; this.nach.x += (klemm(dr.x * 0.012, -0.05, 0.05) - this.nach.x) * k(8); this.nach.y += (klemm((dr.y || 0) * 0.012, -0.04, 0.04) - this.nach.y) * k(8);
    const zitter = kalt * kalt * 0.0024, stoss = (o.getroffen || 0) * 0.012; let i = 0;
    for (const [arm, Z, ist] of [[this.r, R, this.ist.r], [this.l, L, this.ist.l]]) {
      const sofort = this.neu || this.springt, kk = sofort ? 1 : k(Z.rate || rate), ruhig = Z.klebt ? 0 : Z.fest ? 0.25 : 1; ist.p.lerp(Z.p, kk); ist.q.slerp(Z.q, kk); ist.f = mischF(ist.f, Z.f, sofort ? 1 : k(Math.min(24, (Z.rate || rate) * 1.4))); const q = ist.q.clone(), p = ist.p.clone();
      p.x += rauschen(t * 1.1, i * 5 + 1) * 0.0034 * ruhig + Math.sin(t * 61 + i * 2) * zitter + this.nach.x * ruhig; p.y += rauschen(t * 1.3, i * 5 + 3) * 0.0042 * ruhig + Math.sin(t * 1.55) * 0.0028 * ruhig + Math.sin(t * 53 + i) * zitter + this.nach.y * ruhig + Math.sin(t * 90) * stoss + weg; p.z += rauschen(t * 0.9, i * 5 + 4) * 0.003 * ruhig + stoss * 1.4;
      q.premultiply(achsdreh(LAENGS, (rauschen(t * 0.8, i + 7) * 1.1 + Math.sin(t * 57 + i) * kalt * kalt * 1.1) * ruhig, Q())).premultiply(achsdreh(QUER, rauschen(t * 0.9, i + 2) * ruhig, Q()));
      const H = arm.k.hand.b; H.position.copy(p); H.quaternion.copy(q); arm.beuge(ist.f); i++;
    }
    for (const m of Object.values(this.dinge)) m.visible = !!m.userData.da; this.neu = this.springt = false;
  }
  /** Ort der Schneide in der Welt, für die Späne */
  spitze(v = V()) { const m = Object.entries(this.dinge).find(([n, d]) => n.startsWith('r:axt') && d.visible)?.[1] || this.halter.r; m.updateWorldMatrix(true, false); return m.localToWorld(m === this.halter.r ? v.set(0, -0.03, -0.1) : v.copy(this.klinge)); }
  raeume() { for (const m of [this.haut, this.ding, this.kraut, this.skelett]) m.dispose(); this.gruppe.removeFromParent(); }
}
const EINS = Q();

// ------------------------------------------------------------------ Die ganze Figur
// Raum der Figur: Ursprung zwischen den Füssen, y nach oben, Blick nach +z, die linke Körperseite liegt bei +x. Winkel in Grad: nicken (+ nach vorn), drehen (+ nach links), neigen (+ nach rechts).
// Jede Haltung ist eine Liste von Zielen: Hüfte, Rücken, Kopf, zwei Hände, zwei Füsse. Arme und Beine rechnen sich daraus selbst aus.
// Die Hüftgelenke liegen bei allen auf 0,79 m, danach richtet kunst/meshy.py die Grösse. Alle sind so 1,71 m gross, die Schultern liegen auf 1,26 m und je 0,19 m neben der Mitte. Der Kittel reicht unten 0,25 m zur Seite und 0,16 m nach vorn, die Hände müssen darum herum.
const EUL = new THREE.Euler(), HALBUM = Q(0, 1, 0, 0), AUF = V(0, 1, 0);
const grad = (n = 0, d = 0, s = 0, q = Q()) => q.setFromEuler(EUL.set(n * RAD, d * RAD, s * RAD, 'YXZ')), winkel = (w) => w - Math.PI * 2 * Math.round(w / (Math.PI * 2));
const stufe = (x, T) => { let i = 0; while (i < T.length - 2 && x > T[i + 1][0]) i++; const [a, b] = [T[i], T[i + 1]]; return misch(a[1], b[1], klemm((x - a[0]) / (b[0] - a[0]))); };
/** Eine Hand im Raum der Figur: Ort der Handmitte, Richtung der Finger, Richtung des Handrückens, Fingerhaltung, wohin der Ellbogen zeigt */
const umdrehen = (l) => ({ p: V(-l.p.x, l.p.y, -l.p.z), q: HALBUM.clone().multiply(l.q) });
const rechts = (o, f, r, F = HALTUNG.locker, e = null) => ({ ...umdrehen(lage(-o[0], o[1], -o[2], -f[0], f[1], -f[2], -r[0], r[1], -r[2])), f: F, e: e || [-0.45, -0.30, -0.9] });
const linke = (o, f, r, F = HALTUNG.locker, e = null) => ({ ...umdrehen(links(-o[0], o[1], -o[2], -f[0], f[1], -f[2], -r[0], r[1], -r[2])), f: F, e: e || [0.45, -0.30, -0.9] });
/** Dieselbe Lage auf der andern Seite */
const drueben = (h) => ({ ...gespiegelt(h), f: h.f, e: [-h.e[0], h.e[1], h.e[2]] });
const handMisch = (a, b, t) => ({ p: a.p.clone().lerp(b.p, t), q: a.q.clone().slerp(b.q, t), f: a.f === b.f ? a.f : mischF(a.f, b.f, t), e: a.e.map((x, i) => misch(x, b.e[i], t)) });
/** Fuss: Ort des Knöchels, nicken (+ Ferse hoch), drehen, Zehen, wohin das Knie zeigt */
const fuss = (x, y, z, n = 0, d = 0, t = 0, k = [x * 1.2, 0, 1], s = 0) => ({ p: V(x, y, z), q: grad(n, d, s), t, k });
const KNOECHEL = 0.1125, SCHENKEL = 0.35, SCHIENE = 0.327, KNIEND = 0.10, HOCKE = 0.32;      // Höhe des Knöchels, Länge von Ober- und Unterschenkel, Höhe des Knies am Boden, tiefste Hüfte
/** Knien, die Zehen aufgestellt. z: Ort der Knie, a: so viele Grad sitzt man nach hinten, n: Hüfte nach vorn geneigt */
function knien(z, a, n, breit = 0.14) {
  const h = KNIEND + SCHENKEL * Math.cos(a * RAD), hz = z - SCHENKEL * Math.sin(a * RAD), q = grad(n), o = V(0, -0.0375, 0.006).applyQuaternion(q), f = (s) => fuss(s * (breit - 0.01), 0.125, z - 0.322, 108, -s * 4, -70, [s * 0.10, -0.35, 1]); return { h: [0, h - o.y, hz - o.z], hr: [n, 0, 0], fr: f(-1), fl: f(1) };
}
/** Auf einem Knie, das andere Bein steht vorn */
function halbknien(n, links = true) { const s = links ? 1 : -1, vorn = fuss(s * 0.145, KNOECHEL, 0.300, 0, s * 4), unten = fuss(-s * 0.13, 0.125, -0.376, 108, 0, -70, [-s * 0.12, -0.35, 1]); return { h: [0, 0.485, -0.06], hr: [n, 0, 0], fr: links ? unten : vorn, fl: links ? vorn : unten }; }

const RUHIG = {}, ruhig = () => { if (!RUHIG.steht) Object.assign(RUHIG, {
  steht: rechts([-0.292, 0.705, 0.045], [0.10, -0.97, 0.18], [-0.93, -0.03, 0.36]), stehtlinks: linke([0.300, 0.710, 0.070], [-0.08, -0.96, 0.24], [0.93, -0.03, 0.36]),
  gehtvor: rechts([-0.280, 0.770, 0.254], [0.16, -0.78, 0.60], [-0.95, 0.05, 0.30]), gehtzurueck: rechts([-0.302, 0.762, -0.165], [0.02, -0.97, -0.16], [-0.95, 0, 0.28]),
  trabtvor: rechts([-0.200, 1.015, 0.360], [0.42, 0.34, 0.84], [-0.88, 0.25, 0.38], HALTUNG.halb, [-0.75, -0.75, -0.35]), trabtzurueck: rechts([-0.315, 0.912, 0.020], [0.16, -0.24, 0.96], [-0.96, 0.10, 0.20], HALTUNG.halb, [-0.50, -0.25, -1]),
  renntvor: rechts([-0.175, 1.105, 0.365], [0.36, 0.66, 0.66], [-0.86, 0.30, 0.36], HALTUNG.faust, [-0.75, -0.75, -0.25]), renntzurueck: rechts([-0.318, 0.922, -0.085], [0.12, -0.36, 0.92], [-0.96, 0.05, 0.16], HALTUNG.faust, [-0.45, 0.05, -1]),
}); return RUHIG; };

/** Gang bei einem Tempo: Schrittlänge für beide Füsse, Anteil am Boden, Hub, Winkel beim Abstossen, Höhe der Hüfte */
const GANG = { lang: [[0.4, 0.56], [1.4, 1.22], [1.8, 1.42], [2.6, 1.80], [3.6, 2.25], [5.6, 3.02]], boden: [[0.4, 0.66], [1.4, 0.56], [1.8, 0.50], [2.6, 0.39], [3.6, 0.305], [5.6, 0.245]], hub: [[0.4, 0.03], [1.4, 0.045], [2.6, 0.085], [3.6, 0.13], [5.6, 0.21]], stoss: [[0.4, 22], [1.4, 34], [3.6, 42], [5.6, 46]], beugt: [[0.4, 28], [1.4, 46], [3.6, 64], [5.6, 84]], huefte: [[0, 0.814], [1.4, 0.800], [2.6, 0.786], [3.6, 0.774], [5.6, 0.766]] };
/** schwer: 1, wenn man einen Balken trägt. Dann sind die Schritte kurz und schnell und bleiben länger am Boden */
const lang = (v, schwer) => stufe(v, GANG.lang) * (1 - 0.25 * schwer), boden = (v, schwer) => misch(stufe(v, GANG.boden), 0.52, 0.75 * schwer);
/** Fuss auf dem Ballen (n > 0) oder auf der Ferse (n < 0): Wie weit sich der Knöchel nach vorn verschiebt und wie hoch er liegt */
const abrollen = (n) => n > 0 ? [0.114 - 0.114 * Math.cos(n * RAD) + 0.0775 * Math.sin(n * RAD), 0.035 + 0.0775 * Math.cos(n * RAD) + 0.114 * Math.sin(n * RAD)] : [-0.100 + 0.100 * Math.cos(n * RAD) + 0.1125 * Math.sin(n * RAD), 0.1125 * Math.cos(n * RAD) - 0.100 * Math.sin(n * RAD)];
/** Ein Fuss in seiner Phase: Weg nach vorn, Höhe des Knöchels, nicken, Zehen. rolle: 1 rollt ab, 0 bleibt flach (rückwärts) */
function tritt(ph, v, rolle, schwer = 0) {
  const b = boden(v, schwer), L = b * lang(v, schwer), vorn = L * 0.42, ab = stufe(v, GANG.stoss) * rolle * (1 - 0.25 * schwer), auf = misch(17, 3, glatt(1.6, 3.4, v)) * rolle, ueber = abrollen;
  if (ph < b) { const u = ph / b, n = u < 0.2 ? -auf * (1 - u / 0.2) : ab * Math.max(0, (u - 0.50) / 0.50) ** 1.7, [z, y] = ueber(n); return [vorn - L * u + z, y, n, -Math.max(0, n)]; }
  const w = (ph - b) / (1 - b), [z0, y0] = ueber(ab), [z1, y1] = ueber(-auf), a = vorn - L + z0, e = vorn + z1, m = -L / b * (1 - b) * 0.42, w2 = w * w, w3 = w2 * w, hoch = stufe(v, GANG.beugt) * misch(0.4, 1, rolle) * (1 - 0.35 * schwer), n = w < 0.28 ? misch(ab, hoch, glatt(0, 0.28, w)) : misch(hoch, -auf - 5 * rolle, glatt(0.24, 0.88, w));
  return [(2 * w3 - 3 * w2 + 1) * a + (w3 - 2 * w2 + w) * m + (-2 * w3 + 3 * w2) * e + (w3 - w2) * m, misch(y0, y1, glatt(0, 1, w)) + stufe(v, GANG.hub) * (1 - 0.55 * schwer) * Math.sin(Math.PI * w ** 0.72) ** 1.25, n, -ab * (1 - glatt(0, 0.25, w))];
}

/** Haltungen der ganzen Figur. t: { zeit, o, ort: Ziel im Raum der Figur oder null, … }. an: 'brust' heisst, die Hände gehen mit dem Oberkörper mit; kb: Kopf gegenüber der Brust statt gegenüber dem Boden */
const FIGUR = {
  /** Stehen, gehen, rennen, je nach Tempo */
  gang(t) {
    const { v, ph, zeit, dir, wendet } = this, axt = this.o.axt, R = ruhig(), g = glatt(0.08, 0.9, v), schwer = this.kurz, hocke = glatt(0.35, 0.95, this.tief), lauf = glatt(1.7, 3.2, v) * (1 - 0.6 * schwer), renn = glatt(3.9, 5.4, v) * (1 - schwer), rolle = klemm(0.35 + 0.65 * dir.z), b = boden(v, schwer), c = (x) => Math.cos(Math.PI * 2 * x), wiegt = misch(-1, 1, glatt(-0.45, 0.45, Math.sin(zeit * 0.31 + this.eigen * 5))), atmet = Math.sin(zeit * 1.55 + this.eigen);
    const s = c(ph - 0.03), hin = (dir.x > 0 ? 1 : -1) * Math.acos(klemm(Math.abs(dir.z), 0, 1)) / RAD * Math.sign(dir.z || 1) * g, quer = klemm(hin, -50, 50) * 0.55, mitte = c(ph - b / 2), doppelt = c(2 * (ph - b / 2)), dy = misch(0.012, -0.030, lauf) * doppelt * g, neigt = (2 + 7 * lauf + 6 * renn) * g * misch(-0.4, 1, klemm(0.5 + 0.5 * dir.z)), dreht = misch(7, 10, lauf);
    const F = [0, 1].map((i) => { const m = i ? 1 : -1, [z, y, n, zeh] = tritt((ph + i * 0.5) % 1, Math.max(0.4, v), rolle, schwer), frei = Math.max(0, -m * wiegt), n0 = m < 0 ? 30 * hocke : 0, [z0, y0] = abrollen(n0), steht = V(m * (0.142 + 0.014 * frei + 0.045 * hocke), y0, -0.012 + 0.055 * frei * (1 - hocke) + m * 0.07 * hocke + z0), spur = m * misch(0.126, 0.106, lauf), auf = wendet * Math.max(0, Math.sin(Math.PI * 2 * (ph + i * 0.5))) * 0.05 * (1 - g); return { p: steht.lerp(V(spur + dir.x * z, y, -0.012 + dir.z * z), g).add(V(0, auf, 0)), q: grad(misch(n0, n, g), m * (10 * frei * (1 - g) + 10 * hocke - 6 * g) + quer * 0.6), t: misch(-n0, zeh, g), k: [m * (0.16 + 0.75 * hocke) + Math.sin(quer * RAD), 0.9 * hocke, Math.cos(quer * RAD)] }; });
    const arm = (u, m) => { const vor = handMisch(handMisch(R.gehtzurueck, R.gehtvor, u), handMisch(R.trabtzurueck, R.trabtvor, u), lauf), h = renn > 0 ? handMisch(vor, handMisch(R.renntzurueck, R.renntvor, u), renn) : vor; h.p.y -= 0.045 * Math.sin(Math.PI * u) * g; return handMisch(m > 0 ? R.steht : drueben(R.stehtlinks), h, g); };
    let r = arm(0.5 - 0.5 * s, 1); const l = drueben(arm(0.5 + 0.5 * s, -1)); r.p.y += 0.003 * atmet; l.p.y += 0.003 * atmet;
    if (axt) { const w = 0.05 * s * g, a = V(0.06 + 0.10 * lauf, 0.12 + 0.30 * lauf + 0.18 * g * s, 0.97), st = this.stiel([-0.315 + 0.01 * lauf, 0.725 + 0.13 * lauf - 0.02 * g * Math.abs(s), 0.090 - w * 2.2 + 0.09 * lauf], [a.x, a.y, a.z], [0.10, -1, 0.15]); r = { ...st, e: [-0.60, -0.25, -0.9] }; }
    return { h: [(-0.036 * mitte * (1 - 0.6 * lauf)) * g + 0.027 * wiegt * (1 - g), stufe(v, GANG.huefte) + dy - 0.005 * Math.abs(wiegt) * (1 - g) - wendet * 0.012, -0.004 + 0.012 * lauf * g], hr: [neigt * 0.40, dreht * s * g + quer - 4 * wiegt * (1 - g), (-4.6 * mitte) * g + 2.0 * wiegt * (1 - g)], r: [neigt * 0.40 + 0.7 * atmet, -dreht * 0.9 * s * g - quer * 0.45, 3.6 * mitte * g - 1.8 * wiegt * (1 - g)], b: [neigt * 0.30 + 1 + 0.9 * atmet, -dreht * 0.95 * s * g - quer * 0.45 + this.kopfdreh * 0.28 * (1 - g), 1.4 * mitte * g - 1.0 * wiegt * (1 - g)], k: [2 * lauf, 0, 0.6 * wiegt * (1 - g)], an: 'brust', R: r, L: l, fr: F[0], fl: F[1] };
  },
  /** Mit beiden Händen und dem ganzen Körper: ausholen, durchziehen, stecken bleiben, herausziehen */
  hieb() {
    const h = this.o.hieb < 0 ? 1 : this.o.hieb, K = FIGUR.schlag || (FIGUR.schlag = [
      { h: 0, p: [-0.290, 1.130, 0.250], a: [-0.22, 0.88, -0.42], v: [0.30, 0.45, 0.84], hr: [2, -20, 0], r: [2, -14, 2], b: [2, -16, 3], z: -0.045, y: 0.680 },
      { h: 0.14, p: [-0.320, 1.250, 0.160], a: [-0.28, 0.64, -0.72], v: [0.20, 0.72, 0.66], hr: [-3, -26, 0], r: [-3, -18, 3], b: [-4, -20, 4], z: -0.070, y: 0.795 },
      { h: TREFFER, p: [0.010, 0.840, 0.640], a: [0.05, -0.08, 1.0], v: [0.80, -0.60, 0.0], hr: [13, 14, 0], r: [11, 12, -2], b: [9, 14, -3], z: 0.060, y: 0.740 },
      { h: 0.48, p: [0.012, 0.835, 0.635], a: [0.05, -0.09, 1.0], v: [0.80, -0.60, 0.0], hr: [13, 15, 0], r: [11, 13, -2], b: [9, 15, -3], z: 0.060, y: 0.738 },
      { h: 0.66, p: [-0.100, 0.930, 0.480], a: [-0.05, 0.35, 0.93], v: [0.75, -0.40, 0.2], hr: [8, 2, 0], r: [7, 0, 0], b: [6, 2, 0], z: 0.0, y: 0.770 },
      { h: 1, p: [-0.290, 1.130, 0.250], a: [-0.22, 0.88, -0.42], v: [0.30, 0.45, 0.84], hr: [2, -20, 0], r: [2, -14, 2], b: [2, -16, 3], z: -0.045, y: 0.680 }]);
    let i = 0; while (i < K.length - 2 && h > K[i + 1].h) i++; const A = K[i], B = K[i + 1], x = klemm((h - A.h) / (B.h - A.h)), e = i === 1 ? x ** 2.2 : x * x * (3 - 2 * x), m = (k) => A[k].map((w, j) => misch(w, B[k][j], e)), z = misch(A.z, B.z, e), a = V(...A.a).normalize().lerp(V(...B.a).normalize(), e).normalize(), v = V(...A.v).normalize().lerp(V(...B.v).normalize(), e).normalize(), p = V(...m('p')); if (i === 1) p.add(V(-0.05, 0.12, 0.12).multiplyScalar(Math.sin(Math.PI * e)));
    const r = { ...this.stiel(p.toArray(), a.toArray(), v.toArray()), e: [-0.8, -0.45, -0.4] }, l = { ...this.stiel(p.clone().addScaledVector(a, -0.175).toArray(), a.toArray(), v.toArray(), 'axt', -1), e: [0.8, -0.6, -0.3] };
    return { h: [-0.02 + z * 0.3, misch(A.y, B.y, e), z], hr: m('hr'), r: m('r'), b: m('b'), k: [12, 0, 0], R: r, L: l, fr: fuss(-0.165, KNOECHEL + 0.03 * glatt(0.02, 0.06, z), -0.190, 14 * glatt(0.02, 0.06, z), -22, -10 * glatt(0.02, 0.06, z), [-0.35, 0, 1]), fl: fuss(0.155, KNOECHEL, 0.170, 0, 0) };
  },
  /** Etwas vom Boden aufheben */
  greifen() { return { h: [-0.01, 0.480, -0.170], hr: [40, -6, 0], r: [26, -8, 0], b: [20, -10, -6], k: [42, 0, 0], R: rechts([-0.150, 0.150, 0.500], [0.18, -0.72, 0.62], [-0.55, 0.42, 0.60], HALTUNG.greift, [-0.8, 0.3, -0.5]), L: linke([0.250, 0.430, 0.260], [-0.25, -0.75, 0.60], [0.60, 0.50, 0.60], HALTUNG.halb, [0.9, 0.1, -0.5]), fr: fuss(-0.150, KNOECHEL + 0.03, -0.180, 18, -4, -16), fl: fuss(0.150, KNOECHEL, 0.120, 0, 4) }; },
  /** Am Feuer sitzen, die Hände zur Wärme */
  warten() {
    const t = this.zeit, a = Math.sin(t * 1.4 + this.eigen), w = 0.010 * Math.sin(t * 0.8), an = glatt(0.55, 0.85, Math.sin(t * 0.33 + this.eigen * 3)), z = Math.sin(t * 11) * 0.022, r = rechts([-0.150, 0.500 + w, 0.330], [0.10, 0.40, 0.91], [0.05, 0.88, -0.46], HALTUNG.warm, [-0.9, -0.6, -0.2]), l = linke([0.160, 0.485 - w, 0.320], [-0.10, 0.36, 0.93], [-0.05, 0.90, -0.42], HALTUNG.warm, [0.9, -0.6, -0.2]);
    const rr = rechts([-FLAECHE, 0.505 + z * 0.3, 0.290 + z], [0.25, 0.35, 0.90], [-0.92, 0.38, 0.10], HALTUNG.reibt, [-0.9, -0.6, -0.1]), rl = linke([FLAECHE, 0.500 - z * 0.3, 0.290 - z], [-0.25, 0.35, 0.90], [0.92, 0.38, 0.10], HALTUNG.reibt, [0.9, -0.6, -0.1]);
    return { h: [0, 0.180, -0.290], hr: [4, 0, 0], r: [9 + 0.8 * a, 0, 0], b: [9 + 0.8 * a, 0, 0], k: [10, 0, 0], R: handMisch(r, rr, an), L: handMisch(l, rl, an), fr: fuss(-0.170, KNOECHEL, 0.170, 0, -8, 0, [-0.35, 1, 0.3]), fl: fuss(0.180, KNOECHEL, 0.210, 0, 8, 0, [0.38, 1, 0.3]) };
  },
  /** Der Stab dreht sich zwischen den Handflächen, die Hände wandern hinunter und setzen oben neu an */
  bohren() {
    const t = this.zeit, o = this.o, an = o.dreht ? 1 : 0; this.bohrt = (this.bohrt || 0) + an * this.dt; const takt = (this.bohrt % 3.2) / 3.2, tief = takt < 0.86 ? takt / 0.86 : 1 - glatt(0.86, 1, takt), z = an * Math.sin(t * 13) * 0.028, O = this.ort || V(0, 0.10, 0.56), y = O.y + 0.41 - 0.12 * tief, pu = glatt(0.05, 0.9, this.pustet), d = FLAECHE + 0.006;
    const A = { ...knien(0.13, 34, 16), r: [15, 2 * Math.sin(t * 6.5) * an, 0], b: [13, 0, 0], k: [42, 0, 0], R: rechts([O.x - d, y, O.z - 0.040 + z], [0.05, 0.42, 0.90], [-1, 0.02, 0.06], HALTUNG.flach, [-1, -0.35, -0.15]), L: linke([O.x + d, y, O.z - 0.040 - z], [-0.05, 0.42, 0.90], [1, 0.02, 0.06], HALTUNG.flach, [1, -0.35, -0.15]) }; return pu > 0 ? { A, B: FIGUR.pusten.call(this, O), k: pu } : A;
  },
  /** Das Brett festhalten */
  halten() { const O = this.ort || V(0, 0.10, 0.56), pu = glatt(0.05, 0.9, this.pustet), y = O.y + 0.055, A = { ...knien(0.10, 30, 26), r: [22, 0, 0], b: [18 + Math.sin(this.zeit * 1.5), 0, 0], k: [48, 0, 0], R: rechts([O.x - 0.170, y, O.z - 0.03], [0.30, -0.10, 0.95], [-0.15, 0.97, 0.10], HALTUNG.platte, [-1, 0.1, -0.35]), L: linke([O.x + 0.170, y, O.z - 0.03], [-0.30, -0.10, 0.95], [0.15, 0.97, 0.10], HALTUNG.platte, [1, 0.1, -0.35]) }; return pu > 0 ? { A, B: FIGUR.pusten.call(this, O), k: pu } : A; },
  pusten(O) { return { ...knien(0.02, 26, 44), r: [22, 0, 0], b: [16, 0, 0], k: [52, 0, 0], R: rechts([O.x - 0.125, O.y + 0.05, O.z - 0.04], [0.55, -0.05, 0.84], [-0.80, 0.50, 0.30], HALTUNG.schale, [-1, 0.25, -0.3]), L: linke([O.x + 0.125, O.y + 0.05, O.z - 0.04], [-0.55, -0.05, 0.84], [0.80, 0.50, 0.30], HALTUNG.schale, [1, 0.25, -0.3]) }; },
  /** Klinge schlagen: links der Rohling, rechts der Schlagstein */
  schlagen() {
    const k = (this.zeit * 1.25) % 1, auf = k < 0.62 ? glatt(0, 0.62, k) : Math.max(0, 1 - ((k - 0.62) / 0.12) ** 2) * (k < 0.74 ? 1 : 0), st = k > 0.74 ? Math.exp(-(k - 0.74) * 22) : 0, O = this.ort || V(0, 0.36, 0.48); this.zeig('stein', true); this.zeig('klinge', true);
    return { ...knien(0.11, 40, 10), r: [13, -5 * auf, 0], b: [13 + 2 * st, -8 * auf, 0], k: [40, 6, 0], R: { ...rechts([O.x - 0.085 - 0.090 * auf, O.y + 0.130 + 0.235 * auf, O.z - 0.030 - 0.050 * auf], [0.72, -0.15 + 0.35 * auf, 0.62], [-0.42, 0.88, 0.10], HALTUNG.schale, [-1, -0.2 + 0.3 * auf, -0.4]), f: this.griff.stein }, L: linke([O.x + 0.090, O.y - 0.012 - 0.012 * st, O.z - 0.020], [-0.70, 0.12, 0.70], [0.30, -0.93, 0.15], HALTUNG.schale, [1, -0.5, -0.3]) };
  },
  /** Gras um Stiel und Klinge wickeln, der Stiel liegt auf dem Knie */
  binden() {
    const w = this.zeit * 4.6, a = V(-0.72, 0.42, 0.52).normalize(), p = V(0.170, 0.550, 0.360), u = V(0, 1, 0).addScaledVector(a, -a.y).normalize(), q = V().crossVectors(a, u), m = p.clone().addScaledVector(a, 0.330).addScaledVector(u, 0.044 * Math.cos(w) + 0.015).addScaledVector(q, 0.044 * Math.sin(w)); this.zeig('bindet', true);
    return { ...halbknien(6), r: [10, 0, 0], b: [10, -2, 0], k: [30, -14, 0], R: rechts([m.x - 0.060, m.y + 0.022, m.z - 0.080], [0.55, -0.15, 0.80], [-0.55, 0.80, 0.10], HALTUNG.spitz, [-1, -0.4, -0.3]), L: { ...this.stiel(p.toArray(), a.toArray(), [0.2, 0.75, 0.6], 'axtoben', -1), e: [0.9, -0.6, -0.4] } };
  },
  /** Jemanden wachrütteln */
  wecken() { const t = this.zeit, O = this.ort || V(0, 0.30, 0.62), s = Math.sin(t * 7.5) * 0.018 * glatt(-0.3, 0.3, Math.sin(t * 1.4)), h = (m) => [O.x + m * 0.125 + s, O.y + 0.045, O.z - 0.03 - m * 0.03 - s]; return { ...knien(0.12, 18, 28), r: [16, s * 90, 0], b: [14, s * 120, 0], k: [42, 0, 0], R: rechts(h(-1), [0.24, -0.30, 0.92], [-0.12, 0.94, 0.30], HALTUNG.platte, [-1, 0.0, -0.4]), L: linke(h(1), [-0.24, -0.30, 0.92], [0.12, 0.94, 0.30], HALTUNG.platte, [1, 0.0, -0.4]) }; },
  /** Am Torstein: eine Hand drückt auf die halbe Scheibe. ziel 'a' ist die linke Hälfte */
  hand() {
    const O = this.ort || V(0, 1.22, 0.55), m = this.o.ziel === 'a' ? 1 : -1, d = 0.003 * Math.sin(this.zeit * 1.5), druck = (m < 0 ? rechts : linke)([O.x, O.y + d, O.z - FLAECHE - 0.012], [-m * 0.10, 0.97, 0.10], [0, 0.12, -1], HALTUNG.druck, [m * 0.75, -0.75, -0.1]), R = ruhig(), frei = m < 0 ? drueben(R.steht) : R.steht, h = m < 0 ? { R: druck, L: { ...frei, p: frei.p.clone() } } : { R: { ...frei, p: frei.p.clone() }, L: druck };
    return { h: [0, 0.798, 0.02], hr: [4, -m * 9, 0], r: [3, -m * 6, 0], b: [3, -m * 8, 0], k: [-2, 0, 0], ...h, fr: fuss(-0.145, KNOECHEL, m > 0 ? 0.110 : -0.140, m > 0 ? 0 : 6, -4), fl: fuss(0.145, KNOECHEL, m > 0 ? -0.140 : 0.110, m > 0 ? 6 : 0, 4) };
  },
  /** Der Balken liegt an der Hüfte, beide Arme darum. ort: sein Ende, rb: Richtung zum andern Ende */
  tragen() { return this.balken(0); },
  schleifen() { return this.balken(1); },
  /** Zusammengebrochen: auf der rechten Seite, zusammengerollt */
  liegt() {
    const a = Math.sin(this.zeit * 1.1); return { h: [0.180, 0.215, -0.090], hq: grad(0, 12, 0).multiply(grad(0, 0, 82)), r: [10, 0, 2], b: [14 + 1.4 * a, 0, 3], k: [20, 0, 12], kb: true, R: rechts([-0.330, 0.070, 0.420], [-0.62, 0.10, 0.78], [0.10, -0.98, 0.10], HALTUNG.halb, [1, 0.35, 0.5]), L: linke([-0.120, 0.075, 0.470], [-0.75, -0.22, 0.60], [0.10, 0.96, 0.25], HALTUNG.halb, [0.7, 0.6, 0.6]), fr: { p: V(0.620, 0.110, 0.120), q: grad(0, 0, 84).premultiply(grad(0, -50, 0)), t: 0, k: [0.2, 0, 1] }, fl: { p: V(0.560, 0.300, 0.190), q: grad(0, 0, 80).premultiply(grad(0, -38, 0)), t: 0, k: [0.2, 0.15, 1] }, zu: true };
  },
  /** Schlafen im Zelt: auf dem Rücken, die Füsse beim Ursprung */
  schlafen() {
    const a = Math.sin(this.zeit * 1.15); return { h: [0, 0.170, -0.830], hq: grad(-90, 0, 0), r: [2, 0, 0], b: [2 + 1.6 * a, 0, 0], k: [10, 12, 4], kb: true, R: rechts([-0.085, 0.365 + 0.006 * a, -0.985], [0.80, -0.05, 0.60], [-0.10, 0.98, 0.15], HALTUNG.halb, [-0.9, -0.6, 0]), L: linke([0.100, 0.355 + 0.005 * a, -0.915], [-0.82, -0.05, 0.56], [0.10, 0.98, 0.15], HALTUNG.halb, [0.9, -0.6, 0]), fr: fuss(-0.150, 0.105, -0.125, -74, -12, 0, [-0.15, 1, 0]), fl: fuss(0.145, 0.105, -0.120, -78, 10, 0, [0.15, 1, 0]), zu: true };
  },
};
/** So weit weg von der Arbeit kniet oder steht man */
const ABSTAND = { bohren: 0.56, halten: 0.55, wecken: 0.62, hand: 0.55, schlagen: 0.48 }, WEILE = { hieb: 0.10, liegt: 0.55, schlafen: 0.01, warten: 0.75, gang: 0.42 };
const AUFGELEGT = ['bohren', 'halten', 'schlagen', 'binden', 'wecken', 'hand', 'tragen', 'schleifen', 'warten', 'liegt', 'schlafen'];      // hier hängt die Axt am Gurt

const mischStand = (a, b, t) => t >= 1 ? b : { h: a.h.clone().lerp(b.h, t), hq: a.hq.clone().slerp(b.hq, t), rq: a.rq.clone().slerp(b.rq, t), bq: a.bq.clone().slerp(b.bq, t), kq: a.kq.clone().slerp(b.kq, t), R: handMisch(a.R, b.R, t), L: handMisch(a.L, b.L, t), fr: fussMisch(a.fr, b.fr, t), fl: fussMisch(a.fl, b.fl, t), zu: t > 0.6 ? b.zu : a.zu };
/** Die höchsten Punkte von Kopf und Frisur, vom Kopfgelenk o aus, für jede Neigung des Kopfs */
const spitzen = (L, o) => [-50, -25, 0, 25, 50].flatMap((n) => [-20, 0, 20].map((s) => { const d = V(0, 1, 0).applyQuaternion(grad(n, 0, s)); return L.reduce((a, b) => (b.dot(d) > a.dot(d) ? b : a)).clone().sub(o); }));
const fussMisch = (a, b, t) => { const p = a.p.clone().lerp(b.p, t); p.y += Math.sin(Math.PI * t) * Math.min(0.07, a.p.distanceTo(b.p) * 0.25); return { p, q: a.q.clone().slerp(b.q, t), t: misch(a.t, b.t, t), k: a.k.map((x, i) => misch(x, b.k[i], t)) }; };

/** Ein Zopf aus drei Gliedern: Das oberste Gelenk sitzt am Kopf, der Rest hängt daran, schwingt nach und liegt auf dem Rücken. Gerechnet wird in der Welt, darum bleibt er beim Losrennen und Drehen von selbst zurück */
class Zopf {
  /** ruhe: die drei Gelenke und die Spitze, wenn man still und gerade steht (Raum der Figur) */
  constructor(ruhe, { person, k }) {
    this.ruhe = ruhe; this.kopf = k.kopf.o; this.brust = k.brust.o; this.umriss = person.ruecken; this.lang = [0, 1, 2].map((i) => ruhe[i].distanceTo(ruhe[i + 1])); this.richtung = [0, 1, 2].map((i) => V().copy(ruhe[i + 1]).sub(ruhe[i]).normalize());
    this.knochen = [0, 1, 2].map(() => new THREE.Bone()); this.p = ruhe.map(() => V()); this.v = ruhe.map(() => V()); this.wurzel = V();
  }
  /** So weit hinten (z) muss die Mitte des Zopfs auf der Höhe y mindestens sein */
  rand(y) { const [oben, schritt, z] = this.umriss, i = klemm((y - oben) / schritt, 0, z.length - 1.001), k = Math.floor(i); return misch(z[k], z[k + 1], i - k) - 0.030; }
  /** G: die Gruppe der Figur, R: wo Brust und Kopf gerade sind (rumpf) */
  schwinge(G, R, dt, neu) {
    G.updateMatrix(); const { p, v } = this, dreh = G.quaternion, im = (q) => q.applyMatrix4(G.matrix), amKopf = (i) => im(V().copy(this.ruhe[i]).sub(this.kopf).applyQuaternion(R.q).add(R.p)), anBrust = (i) => im(V().copy(this.ruhe[i]).sub(this.brust).applyQuaternion(R.b).add(R.br)), soll = [amKopf(0), amKopf(1).lerp(anBrust(1), 0.5), anBrust(2), anBrust(3)];
    if (neu || soll[0].distanceTo(p[0]) > 1) { for (let i = 0; i < 4; i++) { p[i].copy(soll[i]); v[i].set(0, 0, 0); } this.wurzel.copy(p[0]); }
    const n = Math.max(1, Math.ceil(dt * 90)), h = dt / n, b = dreh.clone().multiply(R.b), zurueck = b.clone().invert(), brust = im(R.br.clone()), alt = V(), q = V(), d = V();
    for (let s = 1; s <= n; s++) {
      p[0].lerpVectors(this.wurzel, soll[0], s / n);
      for (let i = 1; i < 4; i++) {
        alt.copy(p[i]); v[i].y -= 9.8 * h; p[i].addScaledVector(v[i], h).lerp(soll[i], 1 - Math.exp(-3 * h)); let liegt = false;
        for (let mal = 0; mal < 2; mal++) {      // Das Glied behält seine Länge, und wo der Rücken ist, kann es nicht hin
          d.copy(p[i]).sub(p[i - 1]); p[i].copy(p[i - 1]).addScaledVector(d, this.lang[i - 1] / Math.max(1e-6, d.length())); q.copy(p[i]).sub(brust).applyQuaternion(zurueck).add(this.brust); const z = this.rand(q.y); if (q.z > z) { q.z = z; p[i].copy(q.sub(this.brust).applyQuaternion(b).add(brust)); liegt = true; }
        }
        v[i].copy(p[i]).sub(alt).divideScalar(h).multiplyScalar(Math.exp(-(liegt ? 9 : 2.4) * h)).clampLength(0, 7);
      }
    }
    // Die Knochen: jeder dreht sich vom Kopf (oben) oder von der Brust (unten) aus so, dass er zum nächsten Gelenk zeigt
    this.wurzel.copy(soll[0]); const hin = dreh.clone().invert(); for (let i = 0; i < 3; i++) { const K = this.knochen[i], g = R.q.clone().slerp(R.b, [0.35, 0.8, 1][i]); K.position.copy(p[i]).sub(G.position).applyQuaternion(hin); d.copy(p[i + 1]).sub(p[i]).applyQuaternion(hin).normalize(); K.quaternion.setFromUnitVectors(q.copy(this.richtung[i]).applyQuaternion(g), d).multiply(g); }
  }
}

export class Figur {
  constructor(kunst, leute, { farbe = 0, aussehen = null } = {}) {
    const [P, F, Bart] = stuecke(farbe, aussehen).map((n) => leute.da[n]), alle = []; this.person = P; this.gruppe = new THREE.Group(); this.k = {};
    for (const n of P.skelette.figur) { const b = new THREE.Bone(), o = V(...n.o), e = n.e && this.k[n.e]; b.name = n.n; b.position.copy(o); if (e) { b.position.sub(e.o); e.b.add(b); } else this.gruppe.add(b); this.k[n.n] = { b, o }; alle.push(b); }
    // Die Arme mit allen Fingern hängen an den Schultern
    const arm = (seite) => { const A = new Arm(P.skelette.arm, seite), K = this.k[seite > 0 ? 'schulterR' : 'schulterL'], [x, y, z] = P.orte.gelenk; A.gelenk = V(-x * seite, y, z).sub(K.o); A.schluessel = K; A.k.oberarm.b.position.copy(A.gelenk); K.b.add(A.k.oberarm.b); A.rolle = 0; alle.push(...A.knochen); return A; };
    this.r = arm(1); this.l = arm(-1); this.skelett = new THREE.Skeleton(alle, P.ruhe); this.spitzen = P.spitzen; this.hoch = this.k.kopf.o.y + Math.max(...P.spitzen.map((s) => s.y));
    this.stoppeln = Bart && mitStoppeln(P.bilder.pMaske, Bart); this.stoff = stoff({ glanz: 0.22, person: { ...P.bilder, ...(Bart && { pMaske: this.stoppeln }), uTon: toene(farbe, aussehen), uLid: 0 } }); this.schatten = schattenstoff();
    const N = this.netz = new THREE.SkinnedMesh(P.netz, this.stoff); N.customDepthMaterial = this.schatten; N.castShadow = N.receiveShadow = true; N.boundingSphere = new THREE.Sphere(V(0, 0.85, 0), 1.7); this.gruppe.add(N); N.bind(this.skelett, new THREE.Matrix4()); if (F) this.setzeAuf(F); if (Bart?.netz) this.setzeBart(Bart);
    // Grundrichtungen der Beine
    const ri = (von, nach) => { const d = V().copy(this.k[nach].o).sub(this.k[von].o).normalize(); return this.rahmen(d, V(0, 0, 1)).invert(); }; this.bein = {}; for (const n of 'RL') this.bein[n] = { o: ri(`bein${n}`, `knie${n}`), u: ri(`knie${n}`, `fuss${n}`), l1: this.k[`bein${n}`].o.distanceTo(this.k[`knie${n}`].o), l2: this.k[`knie${n}`].o.distanceTo(this.k[`fuss${n}`].o) };
    // Dinge in den Händen und am Gurt. Alle sind von Anfang an da und werden nur ein- und ausgeblendet
    this.griff = griffe(P, this.r); this.ding = stoff({ glanz: 0.5, glas: true }); this.dinge = {}; const dazu = (name, netz, an, p, q, mal = 1) => { const g = kunst.netze[netz]; if (!g) return; const m = new THREE.Mesh(g, this.ding), H = [this.r, this.l].find((A) => A.k.hand.b === an); if (H) p = p.clone().sub(H.k.hand.o); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = this.schatten; m.visible = false; m.position.copy(p); m.quaternion.copy(q); m.scale.setScalar(mal); an.add(m); this.dinge[name] = m; };
    for (const i of [1, 2, 3]) { const h = this.imGriff('axt', 'axt', 1), b = this.imGriff('axtoben', 'axtoben', -1, -1.75); dazu(`axt${i}`, `axt${i}`, this.r.k.hand.b, h.p, h.q); dazu(`gurt${i}`, `axt${i}`, this.k.huefte.b, V(-0.205, 0.105, -0.030), grad(-10, 90, 0).multiply(grad(0, 0, 8)).multiply(grad(180, 0, 0))); dazu(`bindet${i}`, `axt${i}`, this.l.k.hand.b, b.p, b.q); }
    dazu('stein', 'feuerstein', this.r.k.hand.b, STEIN.p, STEIN.q, 0.60); dazu('klinge', 'klinge1', this.l.k.hand.b, V(0.004, -0.053, -0.082), Q().setFromEuler(new THREE.Euler(0.15, 1.25, 1.35)));
    this.eigen = (farbe * 1.7 + 0.6) % 6.28; this.schritt = 0; this.v = 0; this.ph = 0; this.dir = V(0, 0, 1); this.vw = V(); this.wendet = 0; this.kopfdreh = 0; this.greift = 0; this.zeit = 0; this.versatz = V(); this.art = null; this.blend = 1; this.schwer = this.kurz = this.pustet = this.tief = this.deckv = this.flug = this.federt = 0; this.decke = this.frei = 9; this.lid = 0; this.blinz = 1.5; this.schaut = { d: 0, n: 0, bis: 0, zd: 0, zn: 0, auge: false }; this.seite = 1; this.axtda = 0;
  }
  /** Eine Frisur aufsetzen. Sie bekommt dieselben Farben wie die Figur und hängt am Kopf */
  setzeAuf(F) {
    const { schaedel: [x, y, z, , b, c] } = this.person, o = this.k.kopf.o, auf = this.vomSchaedel(o);
    this.haarstoff = stoff({ glanz: 0.22, person: { ...F.bilder, uTon: this.stoff.userData.eigen.uTon.value, uLid: 0 } }); const N = this.haar = new THREE.SkinnedMesh(F.netz, this.haarstoff); N.customDepthMaterial = this.schatten; N.castShadow = N.receiveShadow = true; N.boundingSphere = this.netz.boundingSphere; this.gruppe.add(N);
    const Z = this.zopf = F.gelenke && new Zopf(F.gelenke.map(([v, w]) => V(x, y + v * b, z + w * c)), this), aufsFeld = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).multiply(auf); if (Z) this.gruppe.add(...Z.knochen);
    this.haarskelett = new THREE.Skeleton([this.k.kopf.b, ...(Z ? Z.knochen : [])], [auf, ...(Z ? Z.ruhe.slice(0, 3).map((r) => new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z).multiply(aufsFeld)) : [])]); N.bind(this.haarskelett, new THREE.Matrix4()); this.spitzen = [...this.spitzen, ...F.spitzen.map((s) => s.clone().applyMatrix4(auf))]; this.hoch = o.y + Math.max(...this.spitzen.map((s) => s.y));
  }
  /** Vom Raum des Schädels in den eines Knochens */
  vomSchaedel(o) { const [x, y, z, a, b, c] = this.person.schaedel; return new THREE.Matrix4().set(a, 0, 0, x - o.x, 0, b, 0, y - o.y, 0, 0, c, z - o.z, 0, 0, 0, 1); }
  /** Ein Bart hängt am Kopf, die Spitze eines langen auch an der Brust */
  setzeBart(F) {
    this.bartstoff = stoff({ glanz: 0.22, person: { ...F.bilder, uTon: this.stoff.userData.eigen.uTon.value, uLid: 0 } }); const N = this.bart = new THREE.SkinnedMesh(F.netz, this.bartstoff), K = [this.k.kopf, this.k.brust]; N.customDepthMaterial = this.schatten; N.castShadow = N.receiveShadow = true; N.boundingSphere = this.netz.boundingSphere; this.gruppe.add(N);
    this.bartskelett = new THREE.Skeleton(K.map((k) => k.b), K.map((k) => this.vomSchaedel(k.o))); N.bind(this.bartskelett, new THREE.Matrix4());
  }
  /** Drehung aus der Richtung eines Glieds (von oben nach unten) und der Richtung, in die sein Gelenk nach vorn zeigt */
  rahmen(d, vorn, q = Q()) { const y = V().copy(d).negate(), x = V().crossVectors(y, vorn).normalize(), z = V().crossVectors(x, y); return q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
  /** Ein Ding im Griff: Ort und Drehung an der Hand. m: 1 rechts, −1 links */
  imGriff(griff, art, m, rolle = 0) { const d = DING[art], q = achsen3(FAUST.a.clone().setX(FAUST.a.x * m), FAUST.v).multiply(Q().setFromAxisAngle(AUF, rolle)).multiply(achsen3(V(...d.a), V(...d.v)).invert()), c = this.griff[griff].c; return { p: V(c.x * m, c.y, c.z).sub(V(...d.c).applyQuaternion(q)), q }; }
  /** Wo muss die Hand hin, damit ihr Griff bei p liegt, der Kopf des Stiels nach a zeigt und die Schneide nach v? */
  stiel(p, a, v, art = 'axt', m = 1) { const g = this.griff[art], q = achsen3(V(...a), V(...v)).multiply(achsen3(FAUST.a.clone().setX(FAUST.a.x * m), FAUST.v).invert()); return { p: V(...p).sub(V(g.c.x * m, g.c.y, g.c.z).applyQuaternion(q)), q, f: g }; }
  zeig(was, an) { this.gezeigt[was] = an; }
  /** Etwas vom Boden aufheben (dauert 0,6 s) */
  greife() { this.greift = 1; }

  /** Balken: ort ist sein Ende im Raum der Figur, rb die Richtung zum andern Ende, zieht: 1 wenn man ihn allein über den Boden schleift. Man steht daneben, liegt er quer, dann davor */
  balken(zieht) {
    const G = FIGUR.gang.call(this), rb = this.rb || V(0, zieht ? -0.16 : 0, 1), [g, q, laengs] = this.lagebalken(rb.x, rb.z), E = this.ort || V(-0.42, zieht ? 0.55 : 0.82, 0).addScaledVector(rb, -laengs), auf = V(0, 1, 0).addScaledVector(rb, -rb.y).normalize(), aussen = V().crossVectors(auf, rb).normalize(), c0 = E.clone().addScaledVector(rb, laengs); if (aussen.x * c0.x + aussen.z * c0.z < 0) aussen.negate(); const m = aussen.x < 0 ? -1 : 1;
    // ab: Winkel um den Stamm, 0 ist aussen, 90 oben. Die Hand auf der Seite des Balkens greift aussen herum, die andere von innen darüber
    const s = Math.sin(Math.PI * 4 * this.ph) * 0.008 * klemm(this.v), H = (seite) => { const nah = seite === m, weit = misch(nah ? misch(0.46, 0.12, g) : misch(0.12, zieht ? 0.34 : 0.46, g), seite * rb.x > 0 ? 0.62 : 0.10, q), ab = misch(nah ? 40 : 128, 56, q) * RAD, n = V().addScaledVector(auf, Math.sin(ab)).addScaledVector(aussen, Math.cos(ab)).normalize(), p = E.clone().addScaledVector(rb, weit).addScaledVector(n, BALKEN.r + FLAECHE), f = V().addScaledVector(aussen, Math.sin(ab)).addScaledVector(auf, -Math.cos(ab)).addScaledVector(rb, 0.25 * (rb.z >= 0 ? 1 : -1)).normalize(); p.y += s; return (seite < 0 ? rechts : linke)(p.toArray(), f.toArray(), n.toArray(), HALTUNG.stamm, nah ? [seite * 0.9, -0.15, -0.45] : [seite * 0.7, -0.6, 0.1]); };
    const neigt = zieht ? misch(30, 16, g) : 6 + 8 * q, dreht = m * 40 * (1 - q), schief = -m * (zieht ? 12 : 10) * (1 - q);
    return { ...G, h: [G.h[0], G.h[1] - (zieht ? 0.095 : 0.025), G.h[2] - (zieht ? 0.03 : 0)], hr: [G.hr[0] * 0.4 + neigt * 0.45, G.hr[1] * 0.4 + dreht * 0.25, G.hr[2] * 0.6 + schief * 0.2], r: [neigt * 0.40, G.r[1] * 0.3 + dreht * 0.35, schief * 0.4], b: [neigt * 0.35, G.b[1] * 0.3 + dreht * 0.40, schief * 0.4], k: [6, 0, 0], an: null, R: H(-1), L: H(1) };
  }
  /** Wie der Balken zur Figur liegt: g 1 nach vorn, 0 nach hinten, q 1 quer, und wie weit hinter seinem Ende man steht */
  lagebalken(x, z) { const l = Math.hypot(x, z) || 1, g = glatt(-0.5, 0.4, z / l), q = glatt(0.45, 0.85, Math.abs(x) / l); return [g, q, misch(misch(0.34, 0, g), 0.36, q)]; }

  /** Wo Brust und Kopf in einem Stand sitzen: b, br Drehung und Ort der Brust, hals und kopf ihre Drehung gegenüber dem Glied darunter (der Hals kann nicht mehr als 78 Grad), p, q Ort und Drehung des Kopfs */
  rumpf(S) {
    const K = this.k, r = S.hq.clone().multiply(S.rq), b = r.clone().multiply(S.bq), br = V().copy(K.ruecken.o).sub(K.huefte.o).applyQuaternion(S.hq).add(S.h).add(V().copy(K.brust.o).sub(K.ruecken.o).applyQuaternion(r)), kopf = b.clone().invert().multiply(S.kq), w = 2 * Math.acos(klemm(Math.abs(kopf.w), 0, 1)) / RAD; if (w > 78) kopf.slerp(EINS, 1 - 78 / w);
    const hals = Q().slerp(kopf, 0.45), p = V().copy(K.hals.o).sub(K.brust.o).applyQuaternion(b).add(br).add(V().copy(K.kopf.o).sub(K.hals.o).applyQuaternion(b.clone().multiply(hals))); return { b, br, hals, kopf: hals.clone().invert().multiply(kopf), p, q: b.clone().multiply(kopf) };
  }
  /** Höchster Punkt des Kopfs samt Haar */
  scheitel(S) { const { p, q } = this.rumpf(S), v = V(); let y = 0; for (const s of this.spitzen) y = Math.max(y, v.copy(s).applyQuaternion(q).y); return p.y + y; }
  /** Unter einem niedrigen Dach: Der Scheitel bleibt unter this.decke. Zuerst geht der Rücken vor und die Knie geben nach, dann geht es in die Hocke. frei: Die Hände hängen an den Schultern und gehen mit, sonst halten sie etwas */
  ducke(S, frei) {
    const decke = this.decke - (this.senk || 0), D = this.scheitel(S) - decke; if (D <= 0) return S;
    const A = this.rumpf(S), steil = Math.acos(klemm(V(0, 1, 0).applyQuaternion(A.b).y, -1, 1)) / RAD, hocke = glatt(0.26, 0.74, D), vor = (n) => { const Z = { ...S, h: S.h.clone(), hq: S.hq.clone().multiply(grad(n * 0.46)), rq: S.rq.clone().multiply(grad(n * 0.30)), bq: S.bq.clone().multiply(grad(n * 0.24)) }; Z.h.z -= 0.14 * glatt(0, 0.34, D) + 0.04 * hocke; Z.h.y -= Math.max(0, this.scheitel(Z) - decke); return Z; };
    let n = 56 * Math.sin(Math.PI / 2 * klemm(D / 0.34)) * klemm((88 - steil) / 84), Z = vor(n);
    // Tiefer als HOCKE sitzt niemand, sonst steckt der Hintern im Boden. Reicht das nicht, beugt sich der Rücken weiter
    if (Z.h.y < HOCKE) { let hoch = Math.max(n, 96 - steil); for (let i = 0; i < 6; i++) { const m = (n + hoch) / 2; if (vor(m).h.y < HOCKE) n = m; else hoch = m; } Z = vor(hoch); } if (!frei) return Z;
    const B = this.rumpf(Z), o = V(0, 0.140, 0), s = o.clone().applyQuaternion(B.b).add(B.br), weg = s.clone().sub(o.applyQuaternion(A.b).add(A.br)), mit = (h) => ({ ...h, p: h.p.clone().add(weg) }), y = Math.max(0.24, s.y - 0.36), R = mit(S.R), L = mit(S.L);
    // In der Hocke liegen die Unterarme auf den Knien. Die Axt bleibt aussen neben dem Knie
    Z.L = handMisch(L, linke([0.160, y, s.z + 0.270], [-0.30, -0.78, 0.55], [0.38, 0.42, 0.82], HALTUNG.locker, [0.9, -0.45, -0.2]), hocke); Z.R = handMisch(R, this.o.axt ? { ...R, p: V(-0.38, Math.max(0.32, s.y - 0.36), s.z + 0.10) } : rechts([-0.165, y - 0.012, s.z + 0.255], [0.30, -0.78, 0.55], [-0.38, 0.42, 0.82], HALTUNG.locker, [-0.9, -0.45, -0.2]), hocke); return Z;
  }

  /** Aus den Zielen einer Haltung wird ein Stand im Raum der Figur */
  stand(P) {
    if (P.A) return mischStand(this.stand(P.A), this.stand(P.B), P.k); const { huefte: H, ruecken: R, brust: B } = this.k, h = V(...P.h), hq = P.hq || grad(...P.hr), rq = grad(...P.r), bq = grad(...P.b), r = hq.clone().multiply(rq), b = r.clone().multiply(bq), kq = grad(...P.k);
    const S = { h, hq, rq, bq, kq: P.kb ? b.clone().multiply(kq) : kq, R: P.R, L: P.L, fr: P.fr, fl: P.fl, zu: P.zu };
    if (P.an === 'brust') { const o = V().copy(R.o).sub(H.o).applyQuaternion(hq).add(h).add(V().copy(B.o).sub(R.o).applyQuaternion(r)), mit = (x) => ({ ...x, p: x.p.clone().sub(B.o).applyQuaternion(b).add(o), q: b.clone().multiply(x.q), e: V(...x.e).applyQuaternion(b).toArray() }); S.R = mit(P.R); S.L = mit(P.L); } return S;
  }

  /** p: { x, y, z, w }, o: { zeit, art, hieb, traegt, schleift, liegt, axt, dreht, pustet, ziel, tempo, ort, last: { x, y, z, r }, hoehe: (x, z) → Boden, oben: steht oder springt über dem Boden, luft: so viel Luft ist unter den Füssen, decke: freie Höhe über den Füssen (ohne Angabe frei), blick: { x, y, z } } */
  bewege(p, o, dt) {
    dt = Math.min(0.1, Math.max(1e-4, dt)); this.dt = dt; this.o = o; this.zeit = o.zeit ?? this.zeit + dt; const k = (r) => 1 - Math.exp(-r * dt), neu = !this.vor || Math.hypot(p.x - this.vor.x, p.z - this.vor.z) > 1.5; if (neu) { this.vor = { x: p.x, z: p.z }; this.wk = p.w; this.vw.set(0, 0, 0); this.r.pol = this.l.pol = null; }
    const axt = o.axt || 0, art = p.liegt ? 'schlafen' : o.liegt ? 'liegt' : o.traegt ? (o.schleift ? 'schleifen' : 'tragen') : o.art && FIGUR[o.art] && o.art !== 'gang' ? o.art : (o.hieb >= 0 || this.holt > 0) && axt ? 'hieb' : 'gang'; this.holt = o.hieb >= 0 && axt ? 0.9 : Math.max(0, (this.holt || 0) - dt * (this.v > 1 ? 6 : 1)); this.gezeigt = {};
    // Tempo und Richtung aus der Bewegung
    const vx = (p.x - this.vor.x) / dt, vz = (p.z - this.vor.z) / dt; this.vor.x = p.x; this.vor.z = p.z; this.vw.x += (vx - this.vw.x) * k(14); this.vw.z += (vz - this.vw.z) * k(14); const roh = Math.hypot(this.vw.x, this.vw.z), v = o.tempo ?? roh; this.v += (Math.min(6.5, v) - this.v) * k(11); if (this.v < 0.02) this.v = 0;
    // Der Körper folgt dem Blick: beim Gehen sofort, im Stehen dreht zuerst der Kopf und dann, mit kleinen Schritten, der Rest. Bei der Arbeit schaut er zur Arbeit
    const fest = art !== 'gang' && art !== 'hieb' && art !== 'tragen' && art !== 'schleifen', W = o.ort && fest ? Math.atan2(o.ort.x - p.x, o.ort.z - p.z) : p.w; let d = winkel(p.w - this.wk); if (fest && o.ort) d = winkel(W - this.wk);
    if (neu || art === 'schlafen') this.wk = p.w; else if (art === 'liegt') { /* bleibt liegen */ } else if (this.v > 0.35 || (fest && o.ort) || art === 'hieb' || !fest && art !== 'gang') { this.wk += d * k(10); this.dreh_ = false; } else { if (Math.abs(d) > (art === 'warten' ? 1.25 : 0.85)) this.dreh_ = true; if (Math.abs(d) < 0.08) this.dreh_ = false; if (this.dreh_) this.wk += Math.sign(d) * Math.min(Math.abs(d), dt * (art === 'warten' ? 1.6 : 4.2)); }
    const kd = klemm(winkel(p.w - this.wk), -1.25, 1.25) / RAD; this.kopfdreh += (kd - this.kopfdreh) * k(9); this.wendet += ((this.dreh_ && art === 'gang' ? 1 : 0) - this.wendet) * k(10);
    if (roh > 0.25) { const s = Math.sin(this.wk), c = Math.cos(this.wk), x = (this.vw.x * c - this.vw.z * s) / roh, z = (this.vw.x * s + this.vw.z * c) / roh; this.dir.x += (x - this.dir.x) * k(9); this.dir.z += (z - this.dir.z) * k(9); const l = Math.hypot(this.dir.x, this.dir.z) || 1; this.dir.x /= l; this.dir.z /= l; }
    // Unter dem Dach zieht man den Kopf ein. this.decke, so hoch darf der Scheitel sein, folgt in etwa 0,25 s, und beim Hineingehen ein wenig voraus
    const frei = klemm((o.decke ?? 9) - 0.05, 0.85, this.hoch + 0.02), hin = frei + (Math.abs(frei - this.frei) > 0.2 ? 0 : klemm((frei - this.frei) / dt, -1.6, 0) * 0.1), c1 = this.decke - hin, c2 = this.deckv + 17 * c1, ab = Math.exp(-17 * dt); this.frei = frei; if (neu) { this.decke = frei; this.deckv = 0; } else { this.decke = hin + (c1 + c2 * dt) * ab; this.deckv = (c2 - 17 * (c1 + c2 * dt)) * ab; } this.tief = klemm((this.hoch - this.decke) / 0.8); this.kurz = Math.max(this.schwer, 0.9 * glatt(0.1, 0.6, this.tief));
    const luft = o.luft || 0; this.flug += (glatt(0.05, 0.20, luft) - this.flug) * k(20); if (luft > 0.2) this.sprang = true; else if (this.sprang && luft < 0.05) { this.sprang = false; this.federt = 1; } this.federt = Math.max(0, this.federt - dt / 0.32); if (this.flug < 0.05) this.fuehrt = this.ph < 0.5 ? 'fl' : 'fr';
    const alt = this.ph; this.ph = (this.ph + dt * (1 - this.flug) * Math.max(this.v > 0.1 ? Math.max(0.5, this.v) / lang(Math.max(0.4, this.v), this.kurz) : 0, this.wendet * 1.5)) % 1; if (this.v > 0.4 && (this.ph < alt || (alt < 0.5 && this.ph >= 0.5))) this.schritt = 1;
    this.pustet += ((o.pustet > 0.1 ? 1 : 0) - this.pustet) * k(6); this.schwer += ((art === 'tragen' || art === 'schleifen' ? 1 : 0) - this.schwer) * k(5);
    // Zur Arbeit hinrücken: Man steht oft einen Meter daneben, die Hände gehören aber genau dorthin
    const zu = V(), last = o.last && typeof o.last === 'object' ? o.last : null; if (last && (art === 'tragen' || art === 'schleifen')) {      // neben dem Balken gehen, auf der Seite, auf der er schon liegt
      const r = last.r || { x: Math.sin(p.w), y: 0, z: Math.cos(p.w) }, l = Math.hypot(r.x, r.z) || 1, nx = r.z / l, nz = -r.x / l, sinn = nx * Math.sin(this.wk) + nz * Math.cos(this.wk), breit = 0.42, vx = r.x / l * Math.cos(this.wk) - r.z / l * Math.sin(this.wk), vz = r.x / l * Math.sin(this.wk) + r.z / l * Math.cos(this.wk), laengs = this.lagebalken(vx, vz)[2]; if (Math.abs(sinn) > 0.35) this.seite = Math.sign(sinn); else if (this.artalt !== art) this.seite = Math.cos(Math.atan2(r.x, r.z) - this.wk) >= 0 ? -1 : 1; zu.set(last.x - p.x + r.x / l * laengs - nx * this.seite * breit, 0, last.z - p.z + r.z / l * laengs - nz * this.seite * breit);
    } else if (o.ort && ABSTAND[art]) { zu.set(o.ort.x - p.x, 0, o.ort.z - p.z); const l = zu.length(); zu.multiplyScalar(l > 1e-3 ? klemm(l - ABSTAND[art], -0.4, 1.3) / l : 0); }
    this.artalt = art; if (neu) this.versatz.copy(zu); else this.versatz.lerp(zu, k(last ? 12 : 7)); const G = this.gruppe; G.position.set(p.x + this.versatz.x, p.y, p.z + this.versatz.z); if (o.oben && ABSTAND[art]) G.position.y += o.hoehe(G.position.x, G.position.z) - o.hoehe(p.x, p.z); G.rotation.y = this.wk; const cw = Math.cos(this.wk), sw = Math.sin(this.wk), hinein = (q, richtung) => { const x = richtung ? q.x : q.x - G.position.x, y = richtung ? q.y : q.y - G.position.y, z = richtung ? q.z : q.z - G.position.z; return V(x * cw - z * sw, y, x * sw + z * cw); };
    this.ort = null; this.rb = null; if (last && (art === 'tragen' || art === 'schleifen')) { this.ort = hinein(last); if (last.r) this.rb = hinein(last.r, true).normalize(); } else if (o.ort && ABSTAND[art]) { this.ort = hinein(o.ort); const l = Math.hypot(this.ort.x, this.ort.z); if (l > ABSTAND[art] + 0.12) this.ort.set(this.ort.x / l * (ABSTAND[art] + 0.12), this.ort.y, this.ort.z / l * (ABSTAND[art] + 0.12)); this.ort.y = klemm(this.ort.y, art === 'hand' ? 0.8 : 0.04, art === 'hand' ? 1.5 : 0.5); }

    // Haltung rechnen und vom letzten Stand her einblenden
    let S = this.stand(FIGUR[art].call(this)); if (art === 'gang' || art === 'tragen' || art === 'schleifen') S = this.ducke(S, art === 'gang'); if (art !== this.art) { this.von = this.letzter; this.blend = neu || !this.von ? 1 : 0; this.weile = art === 'gang' && this.art === 'hieb' ? 0.35 : WEILE[art] ?? 0.55; if (this.art === 'liegt' || this.art === 'schlafen') this.weile = 1.1; this.art = art; }
    if (this.blend < 1) { this.blend = Math.min(1, this.blend + dt / this.weile); const b = this.blend; S = mischStand(this.von, S, art === 'liegt' ? b * b * (2 - b) : b * b * (3 - 2 * b)); }
    if (this.greift > 0) { this.greift = Math.max(0, this.greift - dt / 0.62); if (art === 'gang') S = mischStand(S, this.ducke(this.stand(FIGUR.greifen.call(this)), false), Math.min(0.999, Math.sin(Math.PI * (1 - this.greift)) ** 0.8 * (1 - 0.5 * klemm(this.v / 4)))); }
    if ((this.flug > 0.01 || this.federt > 0) && art === 'gang') S = this.sprung(S);
    this.letzter = S; const Z = { ...this.boden(S, o.hoehe, p, art) }; this.blicke(Z, o, art, dt, hinein); this.setze(Z); this.zopf?.schwinge(this.gruppe, this.rumpf(Z), dt, neu);
    // Die Axt: in der Hand, bei der Arbeit am Gurt
    const amGurt = AUFGELEGT.includes(art) && !(this.blend < 0.35 && this.axtda) || !axt; this.axtda = axt && !amGurt; for (const i of [1, 2, 3]) { const D = this.dinge; if (D[`axt${i}`]) { D[`axt${i}`].visible = axt === i && !amGurt; D[`gurt${i}`].visible = axt === i && amGurt && art !== 'liegt' && art !== 'schlafen' && !this.gezeigt.bindet; D[`bindet${i}`].visible = !!this.gezeigt.bindet && i === (axt || o.klinge || 1); } } for (const n of ['stein', 'klinge']) if (this.dinge[n]) this.dinge[n].visible = !!this.gezeigt[n];
  }
  /** In der Luft: ein Knie vorn hoch, das andere Bein hinten angewinkelt, die Arme etwas weiter weg vom Körper. Nach der Landung federn die Knie */
  sprung(S) {
    const f = this.flug, vorn = this.fuehrt, s = (n) => (n === 'fl' ? 1 : -1), Z = { ...S, h: S.h.clone(), R: { ...S.R, p: S.R.p.clone().add(V(-0.05 * f, 0.09 * f, 0)) }, L: { ...S.L, p: S.L.p.clone().add(V(0.08 * f, 0.13 * f, 0.02 * f)) } }; Z.h.y -= 0.075 * Math.sin(Math.PI * (1 - this.federt) ** 0.6);
    for (const n of ['fr', 'fl']) Z[n] = fussMisch(S[n], n === vorn ? fuss(s(n) * 0.13, 0.33, 0.17, 10, 0) : fuss(s(n) * 0.12, 0.29, -0.22, 52, 0, -18), f); return Z;
  }
  /** Am Hang stehen: Jeder Fuss sucht seinen Boden, die Hüfte geht mit dem tieferen mit. In der Luft sucht er nichts */
  boden(S, hoehe, p, art) {
    if (!hoehe || art === 'liegt' || art === 'schlafen') return S; const G = this.gruppe.position, c = Math.cos(this.wk), s = Math.sin(this.wk), da = (x, z) => klemm(hoehe(G.x + x * c + z * s, G.z - x * s + z * c) - G.y, -0.4, 0.4) * (1 - this.flug), F = [S.fr, S.fl].map((f) => { const y = da(f.p.x, f.p.z), v = da(f.p.x, f.p.z + 0.18) - da(f.p.x, f.p.z - 0.10); return { ...f, p: f.p.clone().setY(f.p.y + y), q: grad(-Math.atan2(v, 0.28) / RAD * glatt(0.30, 0.14, f.p.y), 0, 0).multiply(f.q), y }; }), t = Math.min(F[0].y, F[1].y), m = (F[0].y + F[1].y) / 2, y = misch(t, m, 0.35); this.senk = (this.senk ?? y) + (y - (this.senk ?? y)) * (1 - Math.exp(-10 * this.dt)); return { ...S, h: S.h.clone().setY(S.h.y + this.senk), fr: F[0], fl: F[1] };
  }
  /** Kopf und Lider: dem Blick nach, dazwischen umherschauen und ab und zu die ansehen, die einem ins Gesicht schauen */
  blicke(S, o, art, dt, hinein) {
    const B = this.schaut, t = this.zeit, ruhig = art === 'gang' || art === 'warten', k = (r) => 1 - Math.exp(-r * dt); let zd = this.kopfdreh, zn = 0, ziel = o.blick || null; B.bis -= dt; const auge = U.uAuge.value, mich = Math.hypot(auge.x - this.gruppe.position.x, auge.z - this.gruppe.position.z);
    if (B.bis <= 0) { B.bis = 1.2 + 3.6 * Math.abs(Math.sin(t * 7.3 + this.eigen)); const w = Math.sin(t * 3.1 + this.eigen * 9); B.zd = w * (Math.abs(w) > 0.45 ? 34 : 12); B.zn = 7 * Math.sin(t * 5.7 + this.eigen * 4); B.auge = mich < 6 && mich > 0.7 && Math.sin(t * 4.3 + this.eigen * 2) > -0.35; }
    const ruhe = ruhig ? 1 - 0.75 * glatt(0.5, 2.5, this.v) : 0; if (!ziel && B.auge && ruhe > 0.5) ziel = auge; if (ziel) { const q = hinein(ziel).sub(this.rumpf(S).p), y = q.y - (this.person.orte.auge[1] - this.k.kopf.o.y), w = Math.hypot(q.x, q.z), dd = Math.atan2(q.x, q.z) / RAD; if (Math.abs(dd) < 85) { zd = dd; zn = -Math.atan2(y, w) / RAD; } } else { zd += B.zd * ruhe; zn += B.zn * ruhe; }
    const wd = ruhig || o.blick ? klemm(zd, -72, 72) : klemm(this.kopfdreh, -60, 60), wn = klemm(zn, -28, 34); B.d += (wd - B.d) * k(ziel ? 6 : 4.2); B.n += (wn - B.n) * k(5); S.kq = S.zu ? S.kq : grad(B.n * (ruhig || o.blick ? 1 : 0), B.d, 0).multiply(S.kq);
    this.blinz -= dt; if (this.blinz < 0) this.blinz = 2.2 + 3.1 * Math.abs(Math.sin(t * 9.1)); const zu = S.zu ? 1 : this.blinz < 0.15 ? Math.sin(Math.PI * this.blinz / 0.15) : 0; this.lid += (zu - this.lid) * (S.zu ? k(5) : k(40));
  }

  /** Rechnet Arme und Beine aus und setzt alle Knochen */
  setze(S) {
    const K = this.k, { b, br, hals, kopf } = this.rumpf(S), H = K.huefte.b; H.position.copy(S.h); H.quaternion.copy(S.hq); K.ruecken.b.quaternion.copy(S.rq); K.brust.b.quaternion.copy(S.bq); K.hals.b.quaternion.copy(hals); K.kopf.b.quaternion.copy(kopf);
    this.stoff.userData.eigen.uLid.value = this.lid;      // Lider sind keine Knochen, der Shader malt sie
    this.arm(this.r, S.R, br, b); this.arm(this.l, S.L, br, b); this.beine('R', S.fr, S); this.beine('L', S.fl, S);
  }
  beine(n, f, S) {
    const K = this.k, B = this.bein[n], H = V().copy(K[`bein${n}`].o).sub(K.huefte.o).applyQuaternion(S.hq).add(S.h), d = V().copy(f.p).sub(H), L = Math.min(d.length(), (B.l1 + B.l2) * 0.9985); d.normalize(); const a = (B.l1 ** 2 - B.l2 ** 2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, B.l1 ** 2 - a * a)), k = V(...f.k); k.addScaledVector(d, -k.dot(d)).normalize();
    const o = V().copy(d).multiplyScalar(a).addScaledVector(k, h).normalize(), u = V().copy(d).multiplyScalar(L - a).addScaledVector(k, -h).normalize(), qo = this.rahmen(o, k).multiply(B.o), qu = this.rahmen(u, k).multiply(B.u); K[`bein${n}`].b.quaternion.copy(S.hq).invert().multiply(qo); K[`knie${n}`].b.quaternion.copy(qo).invert().multiply(qu); K[`fuss${n}`].b.quaternion.copy(qu).invert().multiply(f.q); K[`zehen${n}`].b.quaternion.setFromAxisAngle(QUER, f.t * RAD);
  }
  arm(A, z, br, b) {
    if (A.k.hand.o.lengthSq() > 0) z = { ...z, p: V().copy(A.k.hand.o).applyQuaternion(z.q).add(z.p) };
    const m = A.seite, C = V().copy(A.schluessel.o).sub(this.k.brust.o).applyQuaternion(b).add(br), G = V().copy(A.gelenk).applyQuaternion(b), S = G.clone().add(C), d = V().copy(z.p).sub(S), weit = glatt(0.42, 0.55, d.length()), hoch = glatt(0.0, 0.35, d.y), S2 = S.clone().addScaledVector(d.clone().normalize(), 0.045 * weit + klemm(d.length() - 0.955 * (A.L1 + A.L2), 0, 0.075)).add(V(0, 0.030 * hoch, 0)).sub(C).normalize(), qs = Q().setFromUnitVectors(G.clone().normalize(), S2).multiply(b); S.copy(A.gelenk).applyQuaternion(qs).add(C); A.schluessel.b.quaternion.copy(b).invert().multiply(qs);
    d.copy(z.p).sub(S); const l1 = A.L1, l2 = A.L2, L = klemm(d.length(), 0.12, (l1 + l2) * 0.998); d.normalize(); const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), e = V(...z.e); e.addScaledVector(d, -e.dot(d)).normalize();
    // Der Ellbogen dreht sich nie schneller als 14 rad/s um den Arm, sonst klappt er beim Hinfallen und Aufstehen in einem Bild auf die andere Seite
    if (A.pol) { const v = A.pol.addScaledVector(d, -A.pol.dot(d)); if (v.lengthSq() > 1e-4 && v.normalize().angleTo(e) > 14 * this.dt) { const m = 14 * this.dt * (V().crossVectors(v, e).dot(d) < 0 ? -1 : 1); e.copy(v.applyAxisAngle(d, m)); } } A.pol = e.clone();
    const o = V().copy(d).multiplyScalar(a).addScaledVector(e, h).normalize(), u = V().copy(d).multiplyScalar(L - a).addScaledVector(e, -h).normalize(), M = new THREE.Matrix4(), rahmen = (r) => { const zz = r.clone().negate(), x = e.clone().addScaledVector(r, -e.dot(r)).normalize().multiplyScalar(m), y = V().crossVectors(zz, x); return Q().setFromRotationMatrix(M.makeBasis(x, y, zz)); }, qo = rahmen(o), qu = rahmen(u);
    // Der Unterarm macht die Hälfte der Drehung der Hand mit
    const hx = V(1, 0, 0).applyQuaternion(z.q), ux = V(1, 0, 0).applyQuaternion(qu), uy = V(0, 1, 0).applyQuaternion(qu); let ro = Math.atan2(hx.dot(uy), hx.dot(ux)); ro += Math.PI * 2 * Math.round((A.rolle - ro) / (Math.PI * 2)); if (Math.abs(ro) > 4) ro = winkel(ro); A.rolle = ro; qu.multiply(achsdreh(LAENGS, ro * 0.55 / RAD, Q())); qo.multiply(achsdreh(LAENGS, ro * 0.16 / RAD, Q()));
    const { oberarm: O, unterarm: U_, hand: H } = A.k; O.b.quaternion.copy(qs).invert().multiply(qo); U_.b.quaternion.copy(qo).invert().multiply(qu); H.b.quaternion.copy(qu).invert().multiply(z.q); A.beuge(z.f);
  }

  /** Ort des Mundes in der Welt, für den Atem */
  mund(v = V()) { const b = this.k.kopf.b; b.updateWorldMatrix(true, false); return b.localToWorld(v.set(...this.person.orte.mund).sub(this.k.kopf.o)); }
  /** Netz und Bilder gehören der Person, die bleiben */
  raeume() { for (const m of [this.stoff, this.stoppeln, this.haarstoff, this.bartstoff, this.schatten, this.ding, this.skelett, this.haarskelett, this.bartskelett]) m?.dispose(); this.gruppe.removeFromParent(); }
}
/** Wie sich die Finger einer Person um Axt und Stein legen, wird nur einmal gerechnet */
function griffe(P, arm) { return P.griffe ||= { axt: griffStiel(arm, DING.axt.r), axtoben: griffStiel(arm, DING.axtoben.r), stein: griffUm(arm, STEIN.p, null, 0.043, { d: [10, 46], spreiz: [8, 2, -4, -10] }) }; }

