// Der erste Besuch: Der Grafiktreiber kennt noch keinen Shader und braucht für jeden einzelnen bis zu einer Sekunde. Von selbst übersetzt three sie erst,
// wenn etwas zum ersten Mal gezeichnet wird, einen nach dem anderen, und so lange steht die Seite still: kein Name, kein Klick, kein Ladebalken.
// Darum läuft hier ein Bild, in dem alles vorkommt, zuerst trocken durch. Danach ist bekannt, was womit gemalt wird, und der Treiber übersetzt alles gleichzeitig und nebenher.
// Wirklich gemalt wird erst, wenn alles bereit ist, und auch das in kleinen Portionen.

const kanal = new MessageChannel(), wartet = []; kanal.port1.onmessage = () => wartet.shift()?.();
/** Lässt kurz alles andere an die Reihe: Tasten, Maus, den Ladebalken */
export const pause = () => new Promise((f) => { wartet.push(f); kanal.port2.postMessage(0); });
/** Arbeitet einen Generator ab und macht spätestens alle paar Millisekunden Pause */
export async function gemach(stuecke, ms = 8) { let t = performance.now(), r; while (!(r = stuecke.next()).done) if (performance.now() - t > ms) { await pause(); t = performance.now(); } return r.value; }
const warte = (ms) => new Promise((f) => setTimeout(f, ms));
/** Bis die Grafikkarte alles bisherige erledigt hat. Der Bildtakt verrät das nicht: Aufträge stauen sich unbemerkt, und Sekunden später steht das Spiel. Schaut niemand zu, wartet auch niemand: Im Hintergrund weckt der Browser die Seite nur einmal pro Sekunde */
async function erledigt(gl) { if (document.hidden) return pause(); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); do await warte(4); while (!gl.isContextLost() && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED); gl.deleteSync(f); }

/** Was gleich ist, braucht denselben Shader und dieselbe Einstellung der Grafikkarte */
const kennung = (m, d, ziel) => [m.id, m.side, +!!d.isInstancedMesh, +!!d.isSkinnedMesh, +!!d.instanceColor, +!!d.geometry.attributes.normal, ziel ? ziel.texture.type : 'schirm'].join();

/** male(): zeichnet ein Bild, in dem alles vorkommt, was es je zu sehen gibt. szene: von ihr kommen die Lichter. zugleich: auf einmal malen, für Rechner ohne Grafikkarte. wieweit(0 … 1). Gibt zurück, wie viel es war und wie lange es dauerte (ms) */
export async function waermeAn(r, male, { szene, kamera, texturen = [], zugleich = false, wieweit = () => {} }) {
  const gl = r.getContext(), ab = performance.now(), seit = () => Math.round(performance.now() - ab);
  const echt = r.renderBufferDirect, mit = (statt) => { r.renderBufferDirect = statt; try { male(); } finally { r.renderBufferDirect = echt; } }, alles = new Map();
  // 1. Trocken: nur notieren. Was ein Licht absichtlich auslässt (Zahl 0 im Schatten des Feuers), braucht auch nichts
  mit((k, s, g, m, d) => { if (!s && d.isInstancedMesh && !d.count && k.isPerspectiveCamera) return; const ziel = r.getRenderTarget(), n = kennung(m, d, ziel); if (!alles.has(n)) alles.set(n, { s, m, d, ziel, seite: m.side }); }); await pause();
  // 2. Alle Programme anstossen. compile() fragt nie nach dem Ergebnis, darum wartet hier niemand. Das Ding selbst bleibt, wie es ist, nur sein Material ist das notierte (im Schatten ein anderes)
  let t = performance.now(); for (const { s, m, d, ziel, seite } of alles.values()) {
    const ding = Object.create(d, { material: { value: m } }), war = m.side; m.side = seite; r.setRenderTarget(ziel); try { r.compile({ traverse: (f) => f(ding), traverseVisible() {} }, kamera, s || szene); } finally { m.side = war; r.setRenderTarget(null); }
    if (performance.now() - t > 8) { await pause(); t = performance.now(); }
  }
  // 3. Warten, bis der Treiber fertig ist. Kann der Browser das nicht nebenher, übersetzt er erst beim Nachfragen: dann eben einen nach dem anderen, mit Pausen
  const P = [...r.info.programs]; for (let n = 0; n < P.length; await warte(30)) wieweit((n = P.filter((p) => p.isReady()).length) / P.length * 0.45);
  for (const [i, p] of P.entries()) { p.usedTimes++; p.getUniforms(); p.getAttributes(); wieweit(0.45 + 0.05 * (i + 1) / P.length); if (performance.now() - t > 8) { await pause(); t = performance.now(); } }      // usedTimes: three soll sie nie mehr wegwerfen, auch wenn sie gerade niemand braucht
  const uebersetzt = seit(); for (const x of texturen) { r.initTexture(x); await erledigt(gl); }
  // 4. Malen: immer nur ein paar neue Dinge, sonst stockt die Grafikkarte und mit ihr der ganze Browser. Geht es schnell, werden es mehr.
  // Jede Portion kostet einen ganzen Durchgang (grund), auf einem beschäftigten Rechner bis zu einer Viertelsekunde. Darum zählt nur, was die neuen Dinge dazu kosten, und je teurer der Durchgang, desto grösser darf die Portion sein
  const warm = new Set(); for (let offen = 1, portion = 3, grund = 1e3; offen;) {
    offen = 0; let frei = zugleich || document.hidden ? 1e9 : portion; const t0 = performance.now(); mit((k, s, g, m, d, gr) => { const n = kennung(m, d, r.getRenderTarget()); if (warm.has(n) || !alles.has(n)) return; if (frei < 1) { offen++; return; } frei--; warm.add(n); const leer = d.isInstancedMesh && !d.count; if (leer) d.count = 1; echt(k, s, g, m, d, gr); if (leer) d.count = 0; }); wieweit(0.5 + 0.5 * warm.size / alles.size);
    grund = Math.min(grund * 1.3, performance.now() - t0); await erledigt(gl); const darf = Math.min(400, Math.max(100, 2 * grund)); let neu = performance.now() - t0 - grund;
    if (neu > darf) { const t1 = performance.now(); await erledigt(gl); neu -= performance.now() - t1; }      // Dauert schon das Warten allein so lange, ist die Karte mit etwas anderem beschäftigt. Kleinere Portionen helfen dann nicht
    if (neu < darf / 2) portion = Math.min(portion * 2, 1e6); else if (neu > darf) portion = Math.max(1, portion >> 1);
  }
  return { programme: P.length, dinge: alles.size, uebersetzt, gemalt: seit() - uebersetzt };
}
