// Der Spielstand einer Welt: was davon gespeichert wird, und wie daraus wieder eine Welt wird.
// Ein Stand kann aus einem fremden Browser kommen und nachher auf dem Spielserver laufen. Darum prüft lies() jeden Wert und übernimmt nur, was es im Spiel gibt.
import { BALKEN, BAUM, DACH, FEUER, NAMEN, UHR } from './daten.js';
import { RAND } from './gelaende.js';
import { lade, sichere } from './figur.js';

/** Ändert sich der Aufbau, bekommt er eine neue Nummer, und lies() versteht beide. Von so vielen Leuten, die weg sind, merkt sich eine Welt die Sachen */
const FASSUNG = 1, MERKT = 24, KENNUNG = /^(f[0-9a-f]{12}|[ab])$/;
const rund = (x, n = 100) => Math.round(x * n) / n, zahl = (x, von, bis, sonst = von) => (Number.isFinite(x) ? Math.min(bis, Math.max(von, x)) : sonst), ganz = (x, bis) => Math.floor(zahl(x, 0, bis)), nur = (o, gut, wird) => Object.fromEntries((o && typeof o === 'object' ? Object.entries(o) : []).filter(([id, x]) => gut(id, x)).map(([id, x]) => [id, wird(x, id)]));

/** Ein frischer Stand: Hier ist noch niemand erwacht */
export const frisch = (seed = 1 + Math.floor(Math.random() * 1e6)) => ({ fassung: FASSUNG, seed });
/** Was von jemandem in der Welt bleibt, wenn man geht: Tasche, Axt, Wärme und der Ort. Beim nächsten Mal geht es genau dort weiter */
export const merke = (p) => ({ ...sichere(p), x: rund(p.x), z: rund(p.z), w: rund(p.w), waerme: rund(p.waerme, 10) });
export const vergisszuviele = (L) => { for (const id of Object.keys(L).slice(0, -MERKT)) delete L[id]; };

export function schreibe({ z, gel, nr }) {
  const alle = (o, f) => Object.fromEntries(Object.entries(o).map(([id, x]) => [id, f(x)]));
  return {
    fassung: FASSUNG, seed: gel.seed, nr, t: rund(z.t), uhr: rund(z.uhr), ende: z.ende, dach: { ...z.dach }, halb: { ...z.halb }, feuer: { ...z.feuer, glut: rund(z.feuer.glut), rest: rund(z.feuer.rest, 10) },
    dinge: alle(z.dinge, (d) => ({ art: d.art, x: rund(d.x), z: rund(d.z), w: rund(d.w) })), gefaellt: Object.keys(z.gefaellt), kerben: alle(z.kerben, (k) => rund(k)),
    stuecke: alle(z.stuecke, (s) => ({ art: s.art, ...(s.art === 'stamm' && { baum: s.baum, hiebe: s.hiebe }), x: rund(s.x), y: rund(s.y), z: rund(s.z), q: s.q.map((x) => rund(x, 10000)) })), leute: { ...z.abwesend, ...alle(z.spieler, merke) },
  };
}
/** Was im Menü bei einer Welt steht */
export const kurzform = (z) => ({ t: Math.round(z.t), uhr: Math.round(z.uhr), leute: Object.keys({ ...z.abwesend, ...z.spieler }).length, ende: z.ende === 'geschafft' ? z.ende : null });

/** Gibt { nr, z }, oder null, wenn die Welt von vorn beginnt: weil sie frisch ist oder weil die letzte Nacht zu Ende war */
export function lies(o, gel) {
  if (o?.fassung !== FASSUNG || !(o.t > 0) || o.ende) return null; const R = RAND + 2, t = zahl(o.t, 0, 1e7), ort = (d) => ({ x: zahl(d.x, -R, R, 0), z: zahl(d.z, -R, R, 0) }), baeume = new Map(gel.baeume.map((b) => [b.id, b])), da = (x) => x && typeof x === 'object';
  const gefaellt = Object.fromEntries((Array.isArray(o.gefaellt) ? o.gefaellt : []).filter((id) => baeume.has(id) && !baeume.get(id).dick).map((id) => [id, true])), f = da(o.feuer) ? o.feuer : {}, an = f.an === true;
  const dinge = nur(o.dinge, (id, d) => /^[dx]\d{1,6}$/.test(id) && da(d) && Object.hasOwn(NAMEN, d.art), (d) => ({ art: d.art, ...ort(d), w: zahl(d.w, -7, 7, 0) }));
  const stuecke = nur(o.stuecke, (id, s) => /^s\d{1,6}$/.test(id) && da(s) && (s.art === 'balken' || (s.art === 'stamm' && Object.hasOwn(gefaellt, s.baum))), (s) => {
    const b = baeume.get(s.baum), q = Array.isArray(s.q) && s.q.length === 4 && s.q.every(Number.isFinite) ? s.q : [0, 0, 0, 0], n = Math.hypot(...q), stamm = s.art === 'stamm', wo = ort(s);
    return { art: s.art, ...(stamm && { baum: s.baum, hiebe: ganz(s.hiebe, BAUM.zerlegen) }), l: stamm ? b.h - 0.5 : BALKEN.l, r: stamm ? b.r : BALKEN.r, ...wo, y: zahl(s.y, gel.hoehe(wo.x, wo.z), gel.hoehe(wo.x, wo.z) + 12), q: n > 0.5 ? q.map((x) => x / n) : [Math.SQRT1_2, 0, 0, Math.SQRT1_2], los: t, griff: {} };
  });
  const kappe = (L, n) => Object.fromEntries(Object.entries(L).slice(0, n)), S = kappe(stuecke, 80), D = kappe(dinge, 500), abwesend = nur(o.leute, (id, p) => KENNUNG.test(id) && da(p), (p) => ({ ...lade(p), ...ort(p), w: zahl(p.w, -7, 7, 0), waerme: zahl(p.waerme, 0, 100, 100) })); vergisszuviele(abwesend);
  return {
    nr: Math.max(ganz(o.nr, 1e6), ...[...Object.keys(S), ...Object.keys(D).filter((id) => id[0] === 'x')].map((id) => +id.slice(1) + 1)),
    z: {
      t, uhr: zahl(o.uhr, 0, UHR.ende), dinge: D, gefaellt, stuecke: S, abwesend, kerben: nur(o.kerben, (id, k) => baeume.has(id) && Number.isFinite(k), (k) => zahl(k, 0, 1)), dach: { balken: ganz(o.dach?.balken, DACH.balken), aeste: ganz(o.dach?.aeste, DACH.aeste) }, halb: { a: o.halb?.a === true, b: o.halb?.b === true },
      feuer: { holz: ganz(f.holz, FEUER.holz), zunder: ganz(f.zunder, FEUER.zunder), glut: an ? 1 : 0, puste: 0, an, rest: an ? zahl(f.rest, 1, FEUER.voll) : 0 },
    },
  };
}
