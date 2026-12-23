// Die Szenen ohne Bedienung: das Lager hinter der Startseite, die drei Anfänge (erwachen, dazukommen, wieder da sein) und der Schluss am Torstein.
import * as THREE from 'three';
import { leute } from '../gemeinsam/aktionen.js';
import { UHR } from '../gemeinsam/daten.js';
import { neueFigur } from '../gemeinsam/figur.js';
import { erzeugeGelaende, glatt } from '../gemeinsam/gelaende.js';
const V = new THREE.Vector3(), WOLLT = new THREE.PerspectiveCamera();

/** Hier steht die gewählte Figur auf der Startseite, und hier sitzen die anderen am Feuer */
const STEHT = { x: 3.35, z: 15.6, w: 0.62 }, SITZT = [[4.55, 6.7], [2.25, 6.75], [3.45, 6.1]];
/** Der Zustand z einer Runde, in der noch nichts geschehen ist. Damit zeichnet die Startseite ihr Bild. setze(figuren, brennt): wer am Feuer sitzt */
export function kulisse() {
  const gel = erzeugeGelaende(7), F = gel.orte.feuer, wer = (f, x, z, w, tut) => ({ ...neueFigur('', f.farbe, f.aussehen), x, z, y: gel.hoehe(x, z), w, g: 0, waerme: 100, traegt: null, tut, liegt: false, fort: false, um: 0, hieb: 0 });
  const z = { runde: 0, v: 1, t: 0, uhr: UHR.ende - 4, spieler: { ich: wer({ farbe: 0 }, STEHT.x, STEHT.z, STEHT.w, null) }, dinge: gel.dinge, gefaellt: {}, kerben: {}, stuecke: {}, dach: { balken: 0, aeste: 0 }, feuer: { holz: 3, zunder: 0, glut: 0, puste: 0, an: false, rest: 0, aus: true }, tor: 0, halb: { a: false, b: false }, augen: [], ende: null };
  return { gel, z, setze(figuren, brennt) { z.spieler = { ich: z.spieler.ich }; figuren.slice(0, 3).forEach((f, i) => { const [x, y] = SITZT[i]; z.spieler['am' + i] = wer(f, x, y, Math.atan2(F.x - x, F.z - y), { art: 'warten', ziel: 'feuer', seit: 0 }); }); Object.assign(z.feuer, { an: brennt, rest: brennt ? 40 : 0 }); } };
}
/** nah: 0 das ganze Lager, 1 die eigene Figur gross im Bild, rechts neben dem Blatt, damit man beim Gestalten das Gesicht sieht. mitte: 1 stellt sie ganz und in die Mitte */
export function kameraStart(kamera, gel, t, nah = 0, mitte = 0) {
  kamera.position.set(4.4 + Math.sin(t * 0.09) * 0.30, gel.hoehe(4.4, 19.2) + 1.95 + Math.sin(t * 0.13) * 0.06, 19.2); kamera.lookAt(innerWidth > 900 ? -4.6 : -2.6, 1.25 + gel.hoehe(-1, 5), 5); if (nah <= 0) return;
  const h = gel.hoehe(STEHT.x, STEHT.z), m = glatt(0, 1, mitte), a = 0.30 + 0.13 * m, schmal = innerWidth <= 900, weit = schmal ? 3.1 : 1.45 + 1.35 * m, breit = Math.tan(kamera.fov * Math.PI / 360) * kamera.aspect * weit, links = schmal ? 0 : breit * Math.min(0.45, 496 / innerWidth) * (1 - m), s = Math.sin(a), c = Math.cos(a), k = glatt(0, 1, nah);
  WOLLT.position.set(STEHT.x + s * weit - c * links, h + (schmal ? 1.42 : 1.56 - 0.14 * m), STEHT.z + c * weit + s * links); WOLLT.lookAt(STEHT.x - c * links, h + (schmal ? 0.35 : 1.27 - 0.51 * m), STEHT.z + s * links); kamera.position.lerp(WOLLT.position, k); kamera.quaternion.slerp(WOLLT.quaternion, k);
}

// ---- Erwachen: Zeit, Ort und Blick im Zelt. Drei Lager nebeneinander: links das eigene (x = -0.76), rechts das leere (0.78), +z ist der Eingang, dort liegt auch der Kopf ----
const WACH = [[0, [-0.70, 0.30, 0.62], [-0.30, 1.75, 0.86]], [2.9, [-0.70, 0.33, 0.62], [0.02, 1.60, 0.98]], [4.5, [-0.68, 0.52, 0.52], [0.72, 0.14, 0.40]], [6.1, [-0.60, 0.76, 0.42], [-0.28, 0.42, 1.10]], [7.7, [-0.26, 0.84, 0.86], [0.02, 0.90, 2.7]], [8.9, [-0.03, 0.98, 1.95], [0.1, 1.10, 5]]];
export const WACHZEIT = { liegt: 6.6, draussen: 8.9, stehtDa: 9.6, fertig: 10.8 };
/** Lider: wie dunkel es zur Zeit t sein soll */
export const lider = (t) => t < 1.1 ? 1 : t < 1.7 ? 0.35 : t < 2.0 ? 0.85 : 0;
/** Stellt die Kamera. Vorher steht sie schon dort, wo sie im Spiel steht: Gegen Ende gleitet sie dorthin zurück. Gibt zurück, wie weit man die Scheibe vor die Augen hebt */
export function erwachen(bild, t, allein) {
  const k = bild.kamera, im = (p) => bild.imZelt(...p); let i = 0; while (i < WACH.length - 2 && t > WACH[i + 1][0]) i++; const a = WACH[i], b = WACH[i + 1], u = glatt(a[0], b[0], t);
  if (t < WACHZEIT.draussen) { k.position.copy(im(a[1]).lerp(im(b[1]), u)); k.position.y += Math.sin(t * 1.4) * 0.008; k.lookAt(im(a[2]).lerp(im(b[2]), u)); }
  else { const v = glatt(WACHZEIT.draussen, WACHZEIT.fertig, t); WOLLT.position.copy(im(b[1])); WOLLT.lookAt(im(b[2])); k.position.lerpVectors(WOLLT.position, V.copy(k.position), v); k.quaternion.copy(WOLLT.quaternion.slerp(k.quaternion, v)); }
  k.updateMatrixWorld(); bild.rest.visible = allein; return glatt(4.7, 5.7, t) * (1 - glatt(7.0, 7.7, t));
}
export const wachSatz = (t, allein) => t > 2.4 && t < 4.5 ? `Gelber Stoff. Graues Licht. Da hängt ein Schal, der ${allein ? 'nicht dir' : 'niemandem von euch'} gehört.` : t > 4.8 && t < 7.2 ? (allein ? 'In deiner Hand liegt eine halbe Holzscheibe. Die andere Hälfte liegt auf dem leeren Schlafplatz.' : 'In deiner Hand liegt eine halbe Holzscheibe. Mehr hast du nicht.') : '';

// ---- Dazukommen: die letzten Schritte auf dem Weg, von selbst gegangen. weit: so viele Meter weiter hinten fängt es an, w: Richtung des Wegs ----
export const ANKUNFT = { weit: 7, w: 0.43, tempo: 0.6, hell: 1.5, steht: 4.9, fertig: 5.8 };
export const ankunftSatz = (t, z) => t < 2.9 ? (t > 0.3 ? 'Du bist den Spuren im Moos gefolgt.' : '') : t < 5.6 ? (z.feuer.an ? 'Da vorne brennt ein Feuer.' : `Zwischen den Stämmen steht ein gelbes Zelt.${leute(z) > 1 ? ' Du bist nicht allein.' : ''}`) : '';
/** Wie viele Meter weiter vorn oder hinten der Gang enden soll, damit am Schluss kein Stamm vor dem Feuer steht */
export function freieSicht({ orte, baeume }, p, gefaellt) {
  const s = Math.sin(ANKUNFT.w), c = Math.cos(ANKUNFT.w); let best = 0, wert = -1; for (const k of [0, 0.6, -0.6, 1.2, -1.2, 1.8, 2.4, 3, 3.6]) { const x = p.x + s * k, z = p.z + c * k, dx = orte.feuer.x - x, dz = orte.feuer.z - z, l = Math.hypot(dx, dz); let frei = 9; for (const b of baeume) { const t = ((b.x - x) * dx + (b.z - z) * dz) / l; if (t > 0 && t < l && !gefaellt[b.id]) frei = Math.min(frei, Math.abs((b.x - x) * dz - (b.z - z) * dx) / l - b.r); } if (frei > wert) { wert = frei; best = k; } if (frei > 0.7) break; } return best;
}
// ---- Wieder da: kurz schwarz mit dem Namen der Welt ----
export const WIEDER = { hell: 1.5, fertig: 2.4 };

// ---- Schluss: einen Schritt zurück, der Bogen leuchtet auf, dann hindurch, bis man ins Tal sieht. von: wo die Kamera zuletzt stand ----
/** Gibt zurück, wie weit sich der Nebel im Tal gehoben hat */
export function schlussfahrt(bild, gel, t, von) {
  const kamera = bild.kamera, T = gel.orte.tor, h = gel.hoehe(T.x, T.z), W = [[2.8, [T.x + 0.25, h + 1.62, T.z + 4.6], [T.x, h + 1.55, T.z]], [6.6, [T.x - 0.15, h + 1.66, T.z + 0.2], [T.x - 1.0, h + 0.9, T.z - 14]], [9.4, [T.x - 0.5, h + 2.0, T.z - 1.9], [-12.5, -5, -146]], [15.4, [T.x - 0.4, h + 2.0, T.z - 1.8], [-14.5, -1.5, -146]]]; kamera.position.copy(von.p); kamera.quaternion.copy(von.q); let ab = 0;
  for (const [bis, ort, ziel] of W) { const u = glatt(ab, bis, t); if (u <= 0) break; WOLLT.position.set(...ort); WOLLT.lookAt(...ziel); kamera.position.lerp(WOLLT.position, u); kamera.quaternion.slerp(WOLLT.quaternion, u); ab = bis; }
  kamera.position.y += Math.sin(t * 7.2) * 0.022 * glatt(2.9, 3.6, t) * (1 - glatt(7.6, 9.2, t)); const nah = glatt(8.2, 11.4, t) * (1 - glatt(12.4, 15.2, t)); bild.blickweite(bild.fov + (43 - bild.fov) * nah); return glatt(4.2, 10, t);
}
export const SCHLUSSKARTE = 17.5, schlussSatz = (t) => t < 8.6 ? '' : t < 12.6 ? 'Weit unten im Tal brennen zwei Fenster.' : t < SCHLUSSKARTE ? 'Und am Ast hängt ein Fetzen grauer Wolle.' : '';
