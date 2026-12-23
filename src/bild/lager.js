// Das Lager und der Torstein: stellt die Modelle aus der Werkstatt an ihre Orte und zeigt, was sich verändert.
import * as THREE from 'three';
import { Feuer } from './feuer.js';
import { U, schattenstoff, stoff } from './stoff.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), HOCH = V(0, 1, 0);

/** Schuhabdruck: Ballen und Absatz, weich eingedrückt */
function abdruck() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 128); x.filter = 'blur(3px)'; x.fillStyle = '#b4b4b4'; x.beginPath(); x.ellipse(33, 42, 17, 30, 0.06, 0, 7); x.fill(); x.beginPath(); x.ellipse(31, 100, 13, 16, 0, 0, 7); x.fill(); x.filter = 'blur(1px)'; x.strokeStyle = '#9a9a9a'; x.lineWidth = 3; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(21, 24 + i * 10); x.lineTo(45, 22 + i * 10); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
const BOGEN = { vertexShader: 'varying vec2 vQ; void main(){ vQ=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 vQ; uniform float uAn,uZeit; void main(){ float vorn=smoothstep(uAn*1.15,uAn*1.15-.14,vQ.x)*step(.001,uAn); float q=1.-abs(vQ.y*2.-1.); float a=vorn*smoothstep(0.,.55,q)*(.88+.12*sin(uZeit*2.2+vQ.x*9.)); gl_FragColor=vec4(mix(vec3(1.,.50,.14),vec3(1.,.84,.50),q)*a*4.2,1.); }` };

export class Lager {
  constructor(kunst, wald, szene) {
    this.k = kunst; this.gruppe = new THREE.Group(); szene.add(this.gruppe);
    this.mat = { stein: stoff({ moos: true, glanz: 0.9 }), klopf: stoff({ glanz: 0.9, glas: true }), tuch: stoff({ blatt: true, wind: true, glanz: 0.2 }), holz: stoff({ glanz: 0.6 }), innen: stoff({ blatt: true, glanz: 0.1 }), rinde: stoff({ glanz: 0.6, moos: false }), kraut: stoff({ blatt: true, glanz: 0.3 }), dach: stoff({ blatt: true, glanz: 0.35 }), grau: stoff({ blatt: true, wind: true, glanz: 0.3 }) }; this.mat.grau.color.set('#9ea2a8');
    this.tief = { tuch: schattenstoff({ wind: true }), fest: schattenstoff() }; this.bogenU = { uAn: { value: 0 }, uZeit: U.uZeit }; this.feuer = new Feuer(kunst, this.mat.holz, this.mat.kraut); this.gruppe.add(this.feuer.gruppe); this.fest = new THREE.Group(); this.gruppe.add(this.fest); this.spur = abdruck();
  }
  setz(n, m, x = 0, y = 0, z = 0, w = 0, eltern = this.fest, tiefe = this.tief.fest) { const q = new THREE.Mesh(this.k.netze[n], m); q.position.set(x, y, z); q.rotation.y = w; q.castShadow = q.receiveShadow = true; q.customDepthMaterial = tiefe; eltern.add(q); return q; }
  baue(gel) {
    this.fest.traverse((n) => { if (n.isInstancedMesh) n.dispose(); }); this.fest.clear(); const H = gel.hoehe, O = gel.orte, M = this.mat, ort = (o, w = 0, tiefer = 0) => { const G = new THREE.Group(); G.position.set(o.x, H(o.x, o.z) - tiefer, o.z); G.rotation.y = w; this.fest.add(G); return G; };
    const Z = this.zelt = ort(O.zelt, O.zelt.w, 0.02); this.setz('zelt', M.tuch, 0, 0, 0, 0, Z, this.tief.tuch); this.setz('zeltinnen', M.innen, 0, 0, 0, 0, Z); this.grau = this.setz('schal', M.grau, 0, 1.868, 0.95, Math.PI / 2, Z, this.tief.tuch); this.rest = this.setz('scheibe_b', M.holz, 0.70, 0.185, 0.42, 0, Z); this.rest.rotation.set(-1.5, 0, 0.5);
    this.setz('klopfstein', M.klopf, O.klopfstein.x, H(O.klopfstein.x, O.klopfstein.z), O.klopfstein.z, 0.4);
    { const s = this.setz('sitzstamm', M.stein, O.sitz.x, 0, O.sitz.z, O.sitz.w), a = [-0.7, 0.7].map((t) => H(O.sitz.x + Math.cos(O.sitz.w) * t, O.sitz.z - Math.sin(O.sitz.w) * t)); s.position.y = (a[0] + a[1]) / 2; s.rotation.z = Math.atan2(a[1] - a[0], 1.4); s.rotation.order = 'YXZ'; }
    this.feuer.gruppe.position.set(O.feuer.x, H(O.feuer.x, O.feuer.z), O.feuer.z);
    const D = this.dach = ort(O.dach, O.dach.w); this.setz('gabeln', M.rinde, 0, 0, 0, 0, D);
    this.sparren = [[[-1.6, 1.68, 1], [1.6, 1.68, 1]], [[-1.12, 1.95, 1.25], [-1.12, 0.55, -1.6]], [[1.12, 1.95, 1.25], [1.12, 0.55, -1.6]]].map(([a, b], i) => { const n = this.setz('balken', M.rinde, 0, 0, 0, 0, D), A = V(...a), B = V(...b); n.position.copy(A).add(B).multiplyScalar(0.5); n.quaternion.setFromUnitVectors(HOCH, B.sub(A).normalize()); n.rotateY(i * 2.1); n.scale.set(0.72, 1, 0.72); return n; });
    this.zweige = Array.from({ length: 6 }, (_, i) => { const reihe = i > 2, n = this.setz(`dachast${i % 2}`, M.dach, (i % 3 - 1) * 1.02, reihe ? 2.10 : 1.46, reihe ? 1.42 : -0.05, 0, D, this.tief.tuch); n.rotation.set(-0.46, ((i * 37) % 7 - 3) * 0.02, 0); n.scale.setScalar(1.06); return n; });
    // Torstein: zwei Hälften, die Scheiben sitzen genau auf dem Bruch
    this.tor = [[O.tor.a, -1, 'a'], [O.tor.b, 1, 'b']].map(([o, k, n]) => { const G = ort(o, 0, 0.06); G.rotation.z = k * -0.05; this.setz(`tor_${n}`, M.stein, 0, 0, 0, 0, G); const b = new THREE.Mesh(this.k.netze[`bogen_${n}`], new THREE.ShaderMaterial({ uniforms: this.bogenU, ...BOGEN, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); b.renderOrder = 58; G.add(b);
      const scheibe = this.setz(`scheibe_${n}`, M.holz, -k * 0.62, 1.22, 0.352, 0, G); scheibe.scale.setScalar(1.25); const keil = this.setz('stock', M.holz, 0, 0, 0, 0, G), von = V(-k * 0.60, 0.02, 1.02), nach = V(-k * 0.66, 1.17, 0.40), r = nach.clone().sub(von); keil.position.copy(von).add(nach).multiplyScalar(0.5); keil.quaternion.setFromUnitVectors(V(1, 0, 0), r.clone().normalize()); keil.scale.set(r.length() / 0.78, 1.15, 1.15); scheibe.visible = keil.visible = false; return { gruppe: G, scheibe, keil }; });
    { const x = -7.6, z = -35.6; this.setz('fetzen', M.rinde, x, H(x, z), z); this.wolle = this.setz('wolle', M.grau, x + 0.74, H(x, z) + 1.72, z + 0.12, 0.2, this.fest, this.tief.tuch); }
    // Fussspuren vom Zelt zum Torstein
    { const L = [[-2.4, 11.6], [-0.6, 9.8], ...gel.weg.slice(1, 5)], P = []; let k = 0; for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l; for (let t = 0; t < l; t += 0.74, k++) { if (i > 4 && t > l - 1.4) break; const q = (k % 2 ? 0.12 : -0.12) + Math.sin(t / l * Math.PI) * 0.35; P.push([ax + dx * t - dz * q, az + dz * t + dx * q, Math.atan2(dx, dz) + (k % 2 ? -0.12 : 0.12)]); } }
      const g = new THREE.PlaneGeometry(0.17, 0.36, 2, 3).rotateX(-Math.PI / 2).rotateY(Math.PI), n = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: this.spur, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), P.length), o = new THREE.Object3D(), N = V(0, 0, 0); n.renderOrder = 5;
      P.forEach(([x, z, w], i) => { const e = 0.2; N.set(H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e)).normalize(); o.position.set(x, H(x, z) + 0.016, z); o.quaternion.setFromUnitVectors(HOCH, N).multiply(new THREE.Quaternion().setFromAxisAngle(HOCH, w)); o.updateMatrix(); n.setMatrixAt(i, o.matrix); }); n.computeBoundingSphere(); this.fest.add(n); }
    return this;
  }
  /** Zeigt den Zustand z: Dach, Feuer, Torstein. bohrt: Jemand sitzt am Bohrstab */
  zeige(z, zeit, dt = 1) {
    const f = z.feuer, L = Object.values(z.spieler), am = L.some((p) => ['halten', 'bohren'].includes(p.tut?.art)), bohrt = L.find((p) => p.tut?.art === 'bohren'), F = this.feuer.gruppe.position, fertig = z.ende === 'geschafft';
    this.feuer.stelle(zeit, { kraft: f.an ? Math.min(1, 0.3 + f.rest / 55) : 0, glut: f.an ? 0 : f.glut, holz: f.an ? 3 + (f.rest > 22) + (f.rest > 42) : f.holz, zunder: !f.an && f.zunder > 0, brett: !f.an && am, bohrt: !!bohrt && f.glut > 0.01, von: bohrt && Math.atan2(bohrt.x - F.x, bohrt.z - F.z), rauch: f.an ? 0.16 : f.glut > 0.12 ? 0.5 * f.glut : f.aus ? 0.2 : 0 }, dt);
    this.sparren.forEach((s, i) => { s.visible = i < z.dach.balken; }); this.zweige.forEach((s, i) => { s.visible = i < z.dach.aeste; });
    const sitzt = ['a', 'b'].map((k) => fertig || z.halb[k] || L.some((p) => p.tut?.art === 'hand' && p.tut.ziel === k)); this.tor.forEach((t, i) => { t.scheibe.visible = sitzt[i]; t.keil.visible = !!z.halb['ab'[i]]; });
    this.licht = (this.licht || 0) + ((fertig ? 1 : (sitzt[0] + sitzt[1]) * 0.16 + Math.min(1, z.tor / 2.5) * 0.6) - (this.licht || 0)) * Math.min(1, dt * 3.2); this.bogenU.uAn.value = this.licht < 0.02 ? 0 : this.licht;
  }
}
