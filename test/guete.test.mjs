// Die Schärferegelung, mit erfundenen Rechnern: Findet sie die beste Stufe, und lässt sie das Bild dabei in Ruhe?
import test from 'node:test';
import assert from 'node:assert/strict';
import { Guete, STUFEN } from '../src/bild/guete.js';

/** Spielt sekunden lang. kosten(stufe, zeit): Millisekunden, die der Rechner für ein Bild braucht. takt: Bildschirm. Zählt, wie lange es ruckelt */
function spiele(g, sekunden, kosten, takt = 1000 / 60) {
  let t = 0, langsam = 0, wechsel = 0; while (t < sekunden) { const ms = Math.max(1, Math.ceil(kosten(g.stufe, t) / takt - 1e-6)) * takt; t += ms / 1000; if (ms > takt * 1.5 && ms > 17) langsam += ms / 1000; if (g.miss(ms)) wechsel++; }
  return { langsam, wechsel };
}
const punkte = 2.07e6, last = (mal, fest = 3) => (i) => { const [klein, fein, strahlen, ganz] = STUFEN[i]; return fest + (mal * klein ** 2 + mal * 0.25) * ganz ** 2 + fein * 1.5 + (strahlen ? 1 : 0); };

test('ein schneller Rechner bekommt die volle Schärfe und bleibt dort', () => { const g = new Guete(3.8e6), { langsam } = spiele(g, 60, last(8)); assert.equal(g.stufe, STUFEN.length - 1); assert.equal(langsam, 0); assert.equal(spiele(g, 300, last(8)).wechsel, 0); });
test('ein langsamer Rechner landet auf der besten Stufe, die er schafft', () => {
  const k = last(22), beste = STUFEN.findLastIndex((_, i) => k(i) <= 16.6), g = new Guete(punkte); spiele(g, 60, k); assert.ok(g.stufe >= beste - 1 && g.stufe <= beste, `Stufe ${g.stufe}, möglich wäre ${beste}`);
  const { langsam } = spiele(g, 600, k); assert.ok(langsam < 6, `ruckelt ${langsam.toFixed(1)} s in zehn Minuten`);
});
test('nach einer Lastspitze wird das Bild wieder scharf', () => { const g = new Guete(punkte), voll = STUFEN.length - 1; spiele(g, 40, last(8)); assert.equal(g.stufe, voll); spiele(g, 20, (i) => last(8)(i) * 2.6); assert.ok(g.stufe < voll - 1, `Stufe ${g.stufe}`); spiele(g, 70, last(8)); assert.equal(g.stufe, voll); });
test('bremst etwas anderes als das Bild, bleibt es schön', () => { const g = new Guete(punkte), voll = STUFEN.length - 1; spiele(g, 40, last(8)); spiele(g, 20, () => 40); assert.equal(g.stufe, voll); });
test('hält der Browser selbst nur 30 Bilder, bleibt es schön', () => { const g = new Guete(punkte), vorher = g.stufe; let schoen = 0, n = 0; for (let k = 0; k < 600; k++) { spiele(g, 1, () => 5, 1000 / 30); n++; if (g.stufe >= vorher) schoen++; } assert.ok(schoen / n > 0.8, `nur ${Math.round(schoen / n * 100)} % der Zeit`); });
test('auf einem Bildschirm mit 120 Bildern reichen 60', () => { const g = new Guete(punkte), { langsam } = spiele(g, 120, last(8), 1000 / 120); assert.equal(g.stufe, STUFEN.length - 1); assert.equal(langsam, 0); });
test('auch ein sehr schwacher Laptop kommt auf 60 Bilder', () => { const g = new Guete(punkte), k = last(34); spiele(g, 30, k); assert.ok(k(g.stufe) < 16.7, `Stufe ${g.stufe} braucht ${k(g.stufe).toFixed(1)} ms`); assert.ok(STUFEN[g.stufe][3] < 1); });
