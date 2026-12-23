// Schaustück: der Wald ohne Spiel, zum Beurteilen der Grafik. Aufruf: siehe schau.mjs
import * as THREE from 'three';
import { UHR } from '../../src/gemeinsam/daten.js';
import { erzeugeGelaende } from '../../src/gemeinsam/gelaende.js';
import { Himmel, fahrplan } from '../../src/bild/himmel.js';
import { ladeKunst } from '../../src/bild/kunst.js';
import { Nachbild } from '../../src/bild/nachbild.js';
import { U, stoff } from '../../src/bild/stoff.js';
import { Wetter } from '../../src/bild/wetter.js';
import { Wald } from '../../src/bild/wald.js';

const r = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), antialias: false, powerPreference: 'high-performance' }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
const szene = new THREE.Scene(), kamera = new THREE.PerspectiveCamera(52, 1, 0.1, 900), plan = fahrplan(UHR);
const kunst = await ladeKunst('kunst/'), wald = new Wald(kunst), himmel = new Himmel(szene), wetter = new Wetter(), nach = new Nachbild(r), gel = erzeugeGelaende(7); wald.baue(gel); szene.add(wald.gruppe); himmel.weite.baue(gel, kunst.netze, wald); wetter.baue(gel);
const lager = await import('../../src/bild/lager.js').catch(() => null); const L = lager ? new lager.Lager(kunst, wald, szene) : null; L?.baue(gel);
/** Tut so, als liefe die Nacht nach Plan */
const nacht = (uhr) => ({ spieler: {}, ende: uhr > 635 ? 'geschafft' : null, tor: 0, halb: { a: uhr > 630, b: false }, dach: { balken: Math.max(0, Math.min(3, Math.floor((uhr - 280) / 20))), aeste: Math.max(0, Math.min(6, Math.floor((uhr - 350) / 10))) }, feuer: { an: uhr > 455 && uhr < 610, rest: 55, holz: uhr > 440 ? 3 : 0, zunder: 0, glut: 0, aus: uhr > 610 } });
window.S = { THREE, r, szene, kamera, wald, himmel, nach, gel, U, L, kunst, uhr: 640, zeit: 0, klein: 1,
  groesse(b, h, d = 1) { r.setPixelRatio(d); r.setSize(b, h, false); nach.groesse(Math.round(b * d), Math.round(h * d), S.klein); kamera.aspect = b / h; kamera.updateProjectionMatrix(); },
  blick(von, nach_, fov = 52) { kamera.position.set(von[0], (von[3] ? 0 : gel.hoehe(von[0], von[2])) + von[1], von[2]); kamera.fov = fov; kamera.updateProjectionMatrix(); kamera.lookAt(nach_[0], (nach_[3] ? 0 : gel.hoehe(nach_[0], nach_[2])) + nach_[1], nach_[2]); },
  bild(uhr = S.uhr, zeit = 3) { S.zeit = zeit; U.uZeit.value = zeit; const z = himmel.stelle(uhr, plan, S.klar || 0); L?.zeige(nacht(uhr), zeit); wald.stelle(kamera); wetter.stelle(z, 0.016, { x: 3.6, y: gel.hoehe(3.6, 7.6), z: 7.6 }, L?.feuer.kraft || 0); r.info.reset(); nach.zeichne(szene, kamera, himmel, z, { korn: 1, wetter }); return { dreiecke: r.info.render.triangles, aufrufe: r.info.render.calls }; },
  /** Ein ruhiges Bild: so lange zeichnen, bis die Kanten glatt sind */
  still(uhr = S.uhr, n = 24) { nach.frisch = true; let i; for (let k = 0; k < n; k++) i = S.bild(uhr); return i; },
  /** Musterbogen: jedes Modell einzeln, gleich gross, von vorn und leicht von oben */
  muster(namen, spalten = Math.ceil(Math.sqrt(namen.length * 1.8)), dreh = 0.5, kipp = 0.35, uhr = 20) {
    wald.gruppe.visible = false; if (L) L.gruppe.visible = false; S.m?.removeFromParent(); const G = S.m = new THREE.Group(), zeilen = Math.ceil(namen.length / spalten); szene.add(G); const mat = { x: stoff({ blatt: true, glanz: 0.4, glas: true }), y: stoff({ glanz: 0.4, glas: true }) };
    namen.forEach((n, i) => { const g = kunst.netze[n], r = g.boundingSphere.radius, m = new THREE.Mesh(g, /farn|strauch|gras|kraut|rispen|birke|fichte|zelt|schal|wolle|dachast|tannen|zunder|wesen|bogen|kerbe/.test(n) ? mat.x : mat.y), H = new THREE.Group(), s = 0.47 / r; m.position.copy(g.boundingSphere.center).multiplyScalar(-1); m.castShadow = m.receiveShadow = true; const K = new THREE.Group(); K.add(m); K.rotation.set(kipp, dreh, 0, 'XYZ'); H.add(K); H.scale.setScalar(s); H.position.set((i % spalten - (spalten - 1) / 2) * 1, 60 - Math.floor(i / spalten) + (zeilen - 1) / 2, 0); G.add(H); });
    const hoch = Math.max(zeilen, spalten / kamera.aspect) * 0.5; kamera.fov = 22; kamera.updateProjectionMatrix(); kamera.position.set(0, 60, hoch / Math.tan(11 * Math.PI / 180)); kamera.lookAt(0, 60, 0); kamera.updateMatrixWorld(); U.uAuge.value.copy(kamera.position); U.uZeit.value = 1;
    const z = himmel.stelle(uhr, plan); U.uDichte.value = 0; U.uSenke.value = 0; himmel.sonne.shadow.camera.far = 90; nach.an.strahlen = false; for (let k = 0; k < 20; k++) nach.zeichne(szene, kamera, himmel, { ...z, stich: 0.1 }, { korn: 1, neu: !k }); },
  /** Wie lange braucht die Grafikkarte wirklich? Mit Lesen eines Punkts wird sie zum Fertigwerden gezwungen */
  tempo(n = 30) { const gl = r.getContext(), p = new Uint8Array(4); S.bild(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); const t = performance.now(); for (let i = 0; i < n; i++) S.bild(S.uhr, i * 0.02); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return (performance.now() - t) / n; } };
S.groesse(innerWidth, innerHeight, Math.min(2, devicePixelRatio)); S.blick([2.5, 1.9, 18.5], [-1, 1.3, 2]); S.bild(); window.fertig = true;
if (location.hash === '#frei') { let w = 0, p = 0, x = 2.5, z = 18, t0 = performance.now(); const an = new Set(); onkeydown = (e) => an.add(e.code); onkeyup = (e) => an.delete(e.code); onmousemove = (e) => { if (e.buttons) { w -= e.movementX * 0.004; p = Math.max(-1.2, Math.min(1.2, p - e.movementY * 0.004)); } }; onresize = () => S.groesse(innerWidth, innerHeight, Math.min(2, devicePixelRatio));
  const lauf = (t) => { const dt = Math.min(0.05, (t - t0) / 1000); t0 = t; const v = (an.has('ShiftLeft') ? 9 : 3.4) * dt, a = an.has('KeyW') - an.has('KeyS'), b = an.has('KeyD') - an.has('KeyA'); x += (-Math.sin(w) * a + Math.cos(w) * b) * v; z += (-Math.cos(w) * a - Math.sin(w) * b) * v; if (an.has('KeyE')) S.uhr = Math.min(640, S.uhr + dt * 30); if (an.has('KeyQ')) S.uhr = Math.max(0, S.uhr - dt * 30); kamera.position.set(x, gel.hoehe(x, z) + 1.75, z); kamera.rotation.set(p, w, 0, 'YXZ'); S.bild(S.uhr, t / 1000); requestAnimationFrame(lauf); }; requestAnimationFrame(lauf); }
