// Lädt Kacheln und Modelle aus web/kunst (gebaut in kunst/) und macht daraus Texturen und Netze.
import * as THREE from 'three';
import { gemach } from './anwaermen.js';
/** Zuerst die Kacheln, Reihenfolge wie STOFF in kunst/netz.py, danach die gemalten Bilder der Figuren (kunst/leute.py), so viele wie SEITEN. GESAMT: so viele Bytes sind es ungefähr, nur für die Anzeige */
export const SEITEN = 16, STOFFE = ['pfad', 'moos', 'waldboden', 'fels', 'rinde', 'nadeln', 'tuch', 'holz', 'schnitt', 'blatt', 'fell', 'flint', ...Array.from({ length: SEITEN }, (_, i) => `figur${i}`)];
const N = 512, GESAMT = 5.5e6;

/** Alle Kacheln liegen übereinander in zwei Texturen: Farbe, und Relief (Normale x, y, Höhe). So braucht der ganze Wald nur diese zwei.
 *  Bei den Figuren steht statt der Höhe, wie offen eine Stelle ist, und im vierten Wert, wie viel sie von ihrer gemalten Farbe behält, egal was man für Holz und Haare wählt */
async function kacheln(pfad, stoffe, melde) {
  const f = new Uint8Array(N * N * 4 * stoffe.length), r = new Uint8Array(N * N * 4 * stoffe.length);
  await Promise.all(stoffe.map(async (name, lage) => {
    const b = await createImageBitmap(new Blob([await hole(`${pfad}kachel-${name}.webp`, melde)]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const figur = name.startsWith('figur'), felder = figur ? 5 : 4, c = document.createElement('canvas'); c.width = N; c.height = N * felder;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); b.close();
    const d = x.getImageData(0, 0, N, N * felder).data, o = N * N * 4 * lage, n = N * N * 4;
    f.set(d.subarray(0, n), o);
    for (let i = 0; i < n; i += 4) { r[o + i] = d[n + i]; r[o + i + 1] = d[2 * n + i]; r[o + i + 2] = d[3 * n + i]; r[o + i + 3] = figur ? d[4 * n + i] : 0; }
  }));
  const textur = (d, farbe) => {
    const t = new THREE.DataArrayTexture(d, N, N, stoffe.length);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = farbe ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 6; t.needsUpdate = true; return t;
  };
  return { farbe: textur(f, true), relief: textur(r, false) };
}
/** Holt eine Datei und meldet unterwegs jedes Stück */
async function hole(url, melde) { const a = await fetch(url); if (!a.ok) throw new Error(`${url}: ${a.status}`); const L = a.body.getReader(), T = []; let n = 0; for (;;) { const { done, value } = await L.read(); if (done) break; T.push(value); n += value.length; melde(value.length); } const d = new Uint8Array(n); let o = 0; for (const t of T) { d.set(t, o); o += t.length; } return d; }

/** Beim Bauen wird modelle.bin gepackt (scripts/bau.mjs), in der Werkstatt liegt sie offen da */
async function entpacke(d) { return d[0] === 0x1f && d[1] === 0x8b ? new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : d.buffer; }
/** Aufbau der Datei: siehe kunst/netz.py */
function* modelle(puffer) {
  const s = new DataView(puffer); if (s.getUint32(0, false) !== 0x534b4d31) throw new Error('modelle.bin: falsches Format');
  const l = s.getUint32(4, true), kopf = JSON.parse(new TextDecoder().decode(new Uint8Array(puffer, 8, l))), netze = {};
  for (const m of kopf.netze) {
    yield; let o = 8 + l + m.o; const e = m.e, nimm = (Art, zahl) => { const a = new Art(puffer, o, zahl); o += Math.ceil(a.byteLength / 4) * 4; return a; };
    const p = nimm(Uint16Array, e * 3), n = nimm(Int8Array, e * 3), ao = nimm(Uint8Array, e), uv = nimm(Int16Array, e * 2), ton = nimm(Uint8Array, e * 3), kachel = nimm(Uint8Array, e), wind = nimm(Uint8Array, e), dreiecke = nimm(Uint16Array, m.i);
    const P = new Float32Array(e * 3), UV = new Float32Array(e * 2), T = new Uint8Array(e * 4), A = new Uint8Array(e * 4), NN = new Int8Array(e * 4);
    for (let i = 0; i < e; i++) {
      for (let k = 0; k < 3; k++) { P[i * 3 + k] = m.min[k] + p[i * 3 + k] / 65535 * m.mass[k]; T[i * 4 + k] = ton[i * 3 + k]; NN[i * 4 + k] = n[i * 3 + k]; }
      T[i * 4 + 3] = ao[i]; UV[i * 2] = uv[i * 2] / 1024; UV[i * 2 + 1] = uv[i * 2 + 1] / 1024; A[i * 4] = kachel[i] & 31; A[i * 4 + 1] = (kachel[i] >> 5) * 36; A[i * 4 + 2] = wind[i];
    }
    const g = new THREE.BufferGeometry(); g.name = m.n;
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(NN, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    g.setAttribute('ton', new THREE.BufferAttribute(T, 4, true)); g.setAttribute('art', new THREE.BufferAttribute(A, 4, false)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(dreiecke), 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); netze[m.n] = g;
  }
  return { netze, stoffe: kopf.stoffe };
}

/** pfad: Ordner mit Schrägstrich. wieweit(0 … 1): wird beim Laden immer wieder gerufen */
export async function ladeKunst(pfad = 'kunst/', wieweit = () => {}) {
  let da = 0; const melde = (n) => { da += n; wieweit(Math.min(1, da / GESAMT)); }, stoffe = STOFFE.map((s) => s); const [m, k] = await Promise.all([hole(`${pfad}modelle.bin`, melde).then(entpacke).then((p) => gemach(modelle(p))), kacheln(pfad, stoffe, melde)]);
  if (m.stoffe.some((s, i) => s !== stoffe[i])) throw new Error('Kacheln und Modelle passen nicht zusammen'); return { netze: m.netze, stoffe, ...k };
}
