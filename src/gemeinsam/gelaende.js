// Das Gelände aus einem Startwert: Höhen, Bäume, Felsen, das Lager, der Torstein und was am Boden liegt.
// Browser und Server rechnen es selbst und kommen auf dasselbe, darum muss es nie übertragen werden.
export const WEITE = 110, PUNKTE = 128, RAND = 39;
const SCHRITT = WEITE / (PUNKTE - 1);

export const wuerfel = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const glatt = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const misch = (a, b, t) => a + (b - a) * t;
const zumWeg = (x, z, weg) => { let best = 1e9; for (let i = 1; i < weg.length; i++) { const [ax, az] = weg[i - 1], [bx, bz] = weg[i], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return best; };

/** Worauf man springen kann: niedrige Steine, der Klopfstein, der Stamm am Feuer und die Stümpfe gefällter Bäume. r: halbe Dicke, h: Höhe, k: Form, 2 ist rund wie ein Stein, 6 oben flach */
export const niedrig = (gel, z) => [...gel.hart.filter((o) => o.h), ...Object.keys(z.gefaellt).map((id) => gel.baeume[id.slice(1)]).map((b) => ({ x: b.x, z: b.z, r: b.r - 0.12, h: 0.53, k: 6 }))];
const SAUM = 0.2;      // So weit neben dem Rand steht man noch mit einem Fuss darauf
/** Wie hoch über dem Boden man an dieser Stelle steht. L: was niedrig() liefert */
export const stufe = (L, x, z) => L.reduce((h, o) => { const d = Math.hypot(x - o.x, z - o.z) / (o.r + SAUM); return d < 1 ? Math.max(h, o.h * (1 - d ** o.k)) : h; }, 0);
/** Umgekehrt: So nah an die Mitte kommt, wer die Füsse auf der Höhe y hat */
export const sperre = (o, y) => (y < o.h ? (o.r + SAUM) * (1 - Math.max(0, y) / o.h) ** (1 / o.k) : 0);

export function erzeugeGelaende(seed = 7) {
  const w = wuerfel(seed), salz = Math.floor(w() * 1e6);
  const h2 = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + salz; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const rausch = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = glatt(0, 1, x - i), v = glatt(0, 1, z - j); return misch(misch(h2(i, j), h2(i + 1, j), u), misch(h2(i, j + 1), h2(i + 1, j + 1), u), v) * 2 - 1; };

  const lager = { x: 0, z: 10 }, tor = { x: -5, z: -32 };
  const weg = [[0, 8], [5, -4], [-1, -17], [-5, -27], [-5, -32], [-8, -60]];
  const orte = {
    zelt: { x: -4.6, z: 13, w: 2.1, r: 1.7, stoff: true }, klopfstein: { x: 2.4, z: 14.2, r: 0.75 },
    dach: { x: 6.6, z: 8.2, w: -Math.PI / 2, r: 0 }, feuer: { x: 3.6, z: 7.6, r: 0.45 },
    sitz: { x: 2.1, z: 8.75, w: -0.92 },      // der Stamm, auf dem man am Feuer sitzt
    ankunft: { x: 1.7, z: -11.2, w: 0.1 },      // auf dem Weg. Hierher kommt, wer erst dazustösst, wenn die Nacht schon weiter ist, und sieht von hier das Lager
    tor: { ...tor, a: { x: tor.x - 1.7, z: tor.z }, b: { x: tor.x + 1.7, z: tor.z }, r: 0.75 },
  };
  const form = (x, z) => {
    let h = 1.7 * rausch(x * 0.05, z * 0.05) + 0.6 * rausch(x * 0.13 + 9, z * 0.13);
    h = misch(0.25, h, glatt(7, 14, Math.hypot(x - lager.x - 1, z - lager.z)));
    h = misch(1.6, h, glatt(4, 9, Math.hypot(x - tor.x, z - tor.z)));
    const dw = zumWeg(x, z, weg); h -= 0.16 * (1 - glatt(0.5, 1.7, dw));
    const r = Math.hypot(x, z); h += glatt(35, 49, r) * (12 + 4 * rausch(x * 0.09, z * 0.09)) * misch(z < 0 ? -0.42 : 1, 1, glatt(2.5, 12, dw));     // rundum Hang, nur hinter dem Torstein geht es weiter
    // Der Hang ist gestuft: Absätze, auf denen Moos und Bäume Halt finden, dazwischen Felswand. Beginnt erst hinter der Grenze, bis zu der man kommt
    const fels = glatt(39.5, 43.5, r) * glatt(3.0, 6.5, dw); if (fels <= 0) return h;
    const v = h / 3.7 + 0.8 * rausch(x * 0.10 + 5, z * 0.10) + 0.22 * rausch(x * 0.31, z * 0.31 + 8), s = Math.floor(v); return h + fels * ((s + glatt(0.42, 0.88, v - s) - v) * 3.7 + 0.55 * rausch(x * 0.42 + 2, z * 0.42));
  };
  const hoehen = new Float32Array(PUNKTE * PUNKTE);
  for (let j = 0; j < PUNKTE; j++) for (let i = 0; i < PUNKTE; i++) hoehen[j * PUNKTE + i] = form(i * SCHRITT - WEITE / 2, j * SCHRITT - WEITE / 2);
  /** Höhe des Bodens. Gleiche Dreiecke wie in der Physik, damit nichts schwebt oder einsinkt */
  const hoehe = (x, z) => {
    const fx = Math.min(PUNKTE - 1.001, Math.max(0, (x + WEITE / 2) / SCHRITT)), fz = Math.min(PUNKTE - 1.001, Math.max(0, (z + WEITE / 2) / SCHRITT)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = hoehen[j * PUNKTE + i], d = hoehen[(j + 1) * PUNKTE + i + 1];
    if (u > v) { const b = hoehen[j * PUNKTE + i + 1]; return a + (b - a) * u + (d - b) * v; }
    const c = hoehen[(j + 1) * PUNKTE + i]; return a + (c - a) * v + (d - c) * u;
  };

  const frei = (x, z, abstand, liste) => liste.every((o) => Math.hypot(o.x - x, o.z - z) > abstand + (o.r || 0));
  const imLager = (x, z, r) => Math.hypot(x - 1, z - lager.z) < r, amTor = (x, z, r) => Math.hypot(x - tor.x, z - tor.z) < r;
  const felsen = [{ x: 9.4, z: 8.4, r: 1.9, h: 2.3 }, { x: 8.7, z: 11.6, r: 1.2, h: 1.2 }];
  for (let n = 0; n < 900 && felsen.length < 34; n++) { const a = w() * 6.283, d = 6 + w() * 36, x = Math.cos(a) * d, z = Math.sin(a) * d, r = 0.45 + w() * w() * 1.7; if (imLager(x, z, 8.5 + r) || amTor(x, z, 4.5 + r) || zumWeg(x, z, weg) < 1.6 + r || !frei(x, z, r + 1.5, felsen)) continue; felsen.push({ x, z, r, h: r * (0.7 + w() * 0.6) }); }
  const baeume = [];
  for (let n = 0; n < 6000 && baeume.length < 170; n++) {
    const a = w() * 6.283, d = Math.sqrt(w()) * 45, x = Math.cos(a) * d, z = Math.sin(a) * d; if (imLager(x, z, 10.5) || amTor(x, z, 6.5) || zumWeg(x, z, weg) < 2.4 || !frei(x, z, 0.9, felsen) || !frei(x, z, 2.7, baeume)) continue;
    const dick = w() < 0.28; baeume.push({ id: 'b' + baeume.length, x, z, r: dick ? 0.42 + w() * 0.14 : 0.2 + w() * 0.06, h: dick ? 13 + w() * 4 : 7 + w() * 2.5, dick, art: Math.floor(w() * 3), w: w() * 6.283 });
  }
  const hart = [...felsen.map((f) => ({ x: f.x, z: f.z, r: f.r * 0.92, h: f.h > 1 ? 0 : f.h, k: 2 })), { ...orte.zelt }, { ...orte.klopfstein, h: 0.42, k: 6 }, { ...orte.feuer }, { ...orte.tor.a, r: 0.7 }, { ...orte.tor.b, r: 0.7 }, ...[-0.6, 0, 0.6].map((t) => ({ x: orte.sitz.x + Math.cos(orte.sitz.w) * t, z: orte.sitz.z - Math.sin(orte.sitz.w) * t, r: 0.24, h: 0.36, k: 6 }))];
  const pfosten = [-1.6, 1.6].map((t) => ({ x: orte.dach.x + Math.cos(orte.dach.w) * t + Math.sin(orte.dach.w), z: orte.dach.z - Math.sin(orte.dach.w) * t + Math.cos(orte.dach.w), r: 0.1 }));
  // Was man aufheben kann: genug in der Nähe des Lagers, mehr weiter draussen
  const dinge = {}; let nr = 0;
  const streue = (art, zahl, von, bis) => { for (let n = 0, da = 0; n < 4000 && da < zahl; n++) { const a = w() * 6.283, d = von + w() * (bis - von), x = 1 + Math.cos(a) * d, z = lager.z + Math.sin(a) * d; if (Math.hypot(x, z) > RAND - 3 || !frei(x, z, 0.5, hart) || !frei(x, z, 0.5, baeume) || !frei(x, z, 0.7, Object.values(dinge)) || Math.hypot(x - orte.dach.x, z - orte.dach.z) < 2.2) continue; dinge['d' + nr++] = { art, x, z, w: w() * 6.283 }; da++; } };
  streue('stein', 3, 5, 11); streue('stein', 6, 11, 28); streue('stock', 12, 6, 15); streue('stock', 26, 13, 32); streue('gras', 12, 5, 14); streue('gras', 14, 12, 30);
  return { seed, hoehen, hoehe, weg, lager, orte, baeume, felsen, hart, pfosten, dinge, zumWeg: (x, z) => zumWeg(x, z, weg), rausch };
}
