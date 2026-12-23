// Was herumliegt und was aus den Bäumen wird: Sammelsachen, Kerben, Stümpfe, Stämme, Balken. Und die drei, die nachts zwischen den Stämmen stehen.
import * as THREE from 'three';
import { schattenstoff, stoff } from './stoff.js';
const O = new THREE.Object3D(), Q = new THREE.Quaternion(), F = new THREE.Color(), weich = (a, b, t) => a + (b - a) * t;
const NETZ = { stein: ['feuerstein', 'stein', 1.25], stock: ['stock', 'holz', 1.1], gras: ['grasbuendel', 'kraut', 1.05], ast: ['tannenast', 'kraut', 0.95] }, PLATZ = 100, WEIT = 34, SCHNITT = 8;

/** Aus dem stehenden Baum wird der gefällte: unter 0.5 m abgeschnitten, unten eine frische Schnittfläche */
/** Mitte und Dicke des Stamms auf der Höhe y, gemessen am Netz: Kein Stamm steht genau senkrecht. rinde: Lage der Rinde */
function schnitt(g, y, rinde) {
  const p = g.attributes.position, a = g.attributes.art, i = g.index, X = [], Z = [], mitte = (L) => L.sort((u, v) => u - v)[L.length >> 1];
  for (let k = 0; k < i.count; k++) { const u = i.getX(k), v = i.getX(k % 3 === 2 ? k - 2 : k + 1), yu = p.getY(u) - y, yv = p.getY(v) - y; if (a.getX(u) !== rinde || yu * yv >= 0) continue; const t = yu / (yu - yv); X.push(p.getX(u) + (p.getX(v) - p.getX(u)) * t); Z.push(p.getZ(u) + (p.getZ(v) - p.getZ(u)) * t); }
  if (X.length < 6) return null; let x = mitte([...X]), z = mitte([...Z]), r = mitte(X.map((q, k) => Math.hypot(q - x, Z[k] - z)));
  for (let n = 0; n < 3; n++) { const L = X.map((q, k) => [q, Z[k]]).filter(([a, b]) => Math.abs(Math.hypot(a - x, b - z) / r - 1) < 0.35), kante = (k, f) => f(...L.map((q) => q[k])); if (L.length < 6) break; x = (kante(0, Math.min) + kante(0, Math.max)) / 2; z = (kante(1, Math.min) + kante(1, Math.max)) / 2; r = mitte(L.map(([a, b]) => Math.hypot(a - x, b - z))); }      // dürre Zweige zählen nicht
  return { x, z, r };
}
function gefaellt(g) {
  const p = g.attributes.position, i = g.index, bei = 0.5, T = []; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k), b = i.getX(k + 1), c = i.getX(k + 2); if (p.getY(a) > bei || p.getY(b) > bei || p.getY(c) > bei) T.push(a, b, c); }
  let r = 0.05; for (const k of T) if (p.getY(k) <= bei) r = Math.max(r, Math.min(0.4, Math.hypot(p.getX(k), p.getZ(k)))); const n = p.count, m = 15, neu = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) { const f = a.itemSize, d = new a.array.constructor((n + m) * f); d.set(a.array.subarray(0, n * f)); neu.setAttribute(name, new THREE.BufferAttribute(d, f, a.normalized)); }
  const P = neu.attributes.position; for (let k = 0; k < n; k++) if (P.getY(k) < bei) P.setY(k, bei);
  for (let k = 0; k < m; k++) { const a = k / (m - 1) * 6.2832, q = k === m - 1 ? 0 : r * 1.01, x = Math.cos(a) * q, z = Math.sin(a) * q, j = (n + k); P.setXYZ(j, x, bei - (q ? 0 : 0.03), z); neu.attributes.normal.array.set([0, -127, 0, 0], j * 4); neu.attributes.uv.setXY(j, 0.5 + x / r * 0.45, 0.5 + z / r * 0.45); neu.attributes.ton.array.set([125, 113, 92, 255], j * 4); neu.attributes.art.array.set([SCHNITT, 0, 0, 0], j * 4); if (q) T.push(n + k, n + (k + 1) % (m - 1), n + m - 1); }
  neu.setIndex(T); neu.computeBoundingSphere(); return neu;
}

export class Sachen {
  constructor(kunst, wald, szene) {
    const N = this.k = kunst.netze; this.wald = wald; this.gruppe = new THREE.Group(); szene.add(this.gruppe); this.fest = new THREE.Group(); this.gruppe.add(this.fest);
    this.mat = { holz: stoff({ glanz: 0.6 }), stein: stoff({ glanz: 1, glas: true }), kraut: stoff({ blatt: true, glanz: 0.3 }), rinde: stoff({ glanz: 0.6 }), kerbe: stoff({ vor: 0.3, glanz: 0.3, blatt: true }), wesen: stoff({ wind: true, blatt: true, glanz: 0.25 }) }; this.tief = { fest: schattenstoff(), wind: schattenstoff({ wind: true }) };
    // Kleines wirft keinen Schatten ins Feuerlicht: sechs Durchgänge für etwas, das man kaum sieht
    const viele = (netz, m, zahl) => { const n = new THREE.InstancedMesh(netz, m, zahl); n.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(zahl * 3).fill(1), 3); n.count = 0; n.frustumCulled = false; n.castShadow = n.receiveShadow = true; n.customDepthMaterial = this.tief.fest; n.onBeforeShadow = (_r, _o, _k, s) => { if (s.isPerspectiveCamera) { n.userData.zahl = n.count; n.count = 0; } }; n.onAfterShadow = (_r, _o, _k, s) => { if (s.isPerspectiveCamera) n.count = n.userData.zahl; }; this.gruppe.add(n); return n; };
    this.dinge = Object.fromEntries(Object.entries(NETZ).map(([a, [n, m]]) => [a, viele(N[n], this.mat[m], PLATZ)])); this.stumpf = viele(N.stumpf_frisch, this.mat.rinde, 60); this.liegend = [0, 1, 2].map((a) => gefaellt(N[`fichtek${a}_0`]));
    const auge = new THREE.SphereGeometry(0.0135, 8, 6), schein = new THREE.PlaneGeometry(0.16, 0.16), am = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.7, 1.3) }), sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 q; void main(){ q=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 q; void main(){ gl_FragColor=vec4(vec3(.55,.45,.18)*pow(max(0.,1.-length(q)),2.5),1.); }' });
    /** Kopf der drei Wesen im Modell, siehe kunst/lager.py */
    const KOPF = [[-0.076, 1.971, 0.423], [-0.096, 1.713, 0.563], [-0.028, 2.186, 0.343]];
    this.wesen = [0, 1, 2].map((i) => { const G = new THREE.Group(), A = new THREE.Group(), m = new THREE.Mesh(N[`wesen${i}`], this.mat.wesen); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = this.tief.wind; for (const s of [-1, 1]) { const a = new THREE.Mesh(auge, am), b = new THREE.Mesh(schein, sm); a.position.set(s * 0.043, 0, 0); a.scale.set(1.2, 0.75, 0.6); b.position.set(s * 0.043, 0, 0.01); A.add(a, b); } A.position.set(KOPF[i][0], KOPF[i][1] + 0.02, KOPF[i][2] + 0.135); G.add(m, A); G.userData.augen = A; G.visible = false; this.gruppe.add(G); return G; });
    this.stuecke = new Map(); this.kerben = new Map(); this.wackel = []; this.ab = {}; this.seite = {};
  }
  baue(gel) { this.gel = gel; for (const m of this.stuecke.values()) this.fest.remove(m); for (const m of this.kerben.values()) this.fest.remove(m); this.stuecke.clear(); this.kerben.clear(); this.wackel = []; this.ab = {}; this.seite = {}; this.B = Object.fromEntries(gel.baeume.map((b) => [b.id, b])); this.wo = null; for (const w of this.wesen) w.visible = false; }
  /** Was sich selten ändert: was am Boden liegt, gefällte Bäume, Stämme und Balken */
  frisch(z) {
    const H = this.gel.hoehe; this.wo = null; this.liegt = Object.entries(z.dinge); let i = 0;
    for (const id in this.B) { const b = this.B[id], ab = !!z.gefaellt[id]; if (ab !== !!this.ab[id]) { this.ab[id] = ab; this.wald.stelleBaum(id, 0, 0, ab); } if (ab && i < 60) { O.position.set(b.x, H(b.x, b.z), b.z); O.rotation.set(0, b.w, 0); O.scale.set(b.r * 1.02, 1, b.r * 1.02); O.updateMatrix(); this.stumpf.setMatrixAt(i++, O.matrix); } }
    this.stumpf.count = i; this.stumpf.instanceMatrix.needsUpdate = true;
    for (const [id, m] of this.kerben) if (!z.kerben[id] || z.gefaellt[id]) { this.fest.remove(m); this.kerben.delete(id); }
    for (const [id, t] of Object.entries(z.kerben)) { if (z.gefaellt[id] || !this.B[id]) continue; const b = this.B[id], stufe = t < 0.34 ? 1 : t < 0.67 ? 2 : 3; let m = this.kerben.get(id); if (!m) { m = new THREE.Mesh(this.k.kerbe1, this.mat.kerbe); m.receiveShadow = true; const s = this.wald.stamm(id), q = schnitt(s.netz, 0.78 / s.hoch, s.rinde) || { x: 0, z: 0, r: b.r / s.breit }; m.position.set(q.x, 0.78 / s.hoch, q.z).applyMatrix4(s.lage); m.scale.setScalar(q.r * s.breit * 1.02); this.fest.add(m); this.kerben.set(id, m); } m.geometry = this.k[`kerbe${stufe}`]; m.rotation.y = this.seite[id] ?? b.w; }
    for (const [id, m] of this.stuecke) if (!z.stuecke[id]) { this.fest.remove(m); this.stuecke.delete(id); }
    for (const [id, s] of Object.entries(z.stuecke)) if (!this.stuecke.has(id)) {
      let m; const netz = (g, mat, tief) => { const n = new THREE.Mesh(g, mat); n.castShadow = n.receiveShadow = true; n.customDepthMaterial = tief; return n; }; if (s.art === 'balken') m = netz(this.k.balken, this.mat.rinde, this.tief.fest); else { const b = this.B[s.baum], k = b.h / 8.2, n = netz(this.liegend[b.art], this.wald.mat.baum, this.wald.tief.baum); m = new THREE.Group(); n.position.y = -(s.l / 2 + 0.5 * k); n.rotation.y = b.w; n.scale.setScalar(k); m.add(n); } m.position.set(s.x, s.y, s.z); m.quaternion.set(...s.q); this.fest.add(m); this.stuecke.set(id, m);
    }
  }
  /** Der Baum zittert beim Hieb. w: von wo geschlagen wird */
  hieb(id, w) { if (!this.B[id] || this.ab[id]) return; this.seite[id] = w; const m = this.kerben.get(id); if (m) m.rotation.y = w; this.wackel = this.wackel.filter((x) => x.id !== id); this.wackel.push({ id, w, t: 0 }); }
  /** ziel: Kennung dessen, was man gerade anschaut. trag: { stueck, dx, dy, dz }: Der eigene Balken liegt in den Händen statt in den Füssen */
  stelle(z, auge, zeit, dt, ziel, trag) {
    const H = this.gel.hoehe, D = this.dinge;
    if (!this.wo || Math.hypot(auge.x - this.wo.x, auge.z - this.wo.z) > 3 || ziel !== this.ziel) {
      this.wo = { x: auge.x, z: auge.z }; this.ziel = ziel; this.heb = null; for (const a in D) D[a].count = 0;
      for (const [id, d] of this.liegt) { const n = D[d.art]; if (!n || n.count >= PLATZ || Math.hypot(d.x - auge.x, d.z - auge.z) > WEIT) continue; const e = 0.3, sx = (H(d.x + e, d.z) - H(d.x - e, d.z)) / (2 * e), sz = (H(d.x, d.z + e) - H(d.x, d.z - e)) / (2 * e), c = Math.cos(d.w), s = Math.sin(d.w), flach = d.art === 'gras' ? 0 : 1; O.position.set(d.x, H(d.x, d.z) + (d.art === 'ast' ? 0.03 : 0), d.z); O.rotation.set(-Math.atan(sz * c + sx * s) * flach, d.w, Math.atan(sx * c - sz * s) * flach, 'YXZ'); O.scale.setScalar(NETZ[d.art][2]); O.updateMatrix(); n.setMatrixAt(n.count, O.matrix); n.setColorAt(n.count, F.setScalar(1)); if (id === ziel) this.heb = [n, n.count]; n.count++; }
      O.rotation.order = 'XYZ'; for (const a in D) D[a].instanceMatrix.needsUpdate = D[a].instanceColor.needsUpdate = true;
    }
    if (this.heb) { const [n, i] = this.heb; n.setColorAt(i, F.setScalar(1.75 + 0.45 * Math.sin(zeit * 5))); n.instanceColor.needsUpdate = true; }
    for (const w of this.wackel) { w.t += dt; const a = Math.sin(w.t * 38) * 0.016 * Math.max(0, 1 - w.t / 0.45); if (!this.ab[w.id]) this.wald.stelleBaum(w.id, -Math.cos(w.w) * a, Math.sin(w.w) * a); } this.wackel = this.wackel.filter((w) => w.t < 0.5);
    for (const [id, m] of this.stuecke) { const s = z.stuecke[id]; if (!s) continue; const k = Math.min(1, dt * (s.faellt ? 22 : 16)), v = trag?.stueck === id ? trag : null; if (v) { m.position.lerp(v.mitte, v.k); m.quaternion.slerp(v.q, v.k); continue; } m.position.set(weich(m.position.x, s.x, k), weich(m.position.y, s.y, k), weich(m.position.z, s.z, k)); m.quaternion.slerp(Q.set(...s.q), k); }
    this.wesen.forEach((n, i) => { const a = z.augen[i]; n.visible = !!a; if (!a) return; const k = Math.min(1, dt * 6), p = n.position, A = n.userData.augen; if (Math.hypot(p.x - a.x, p.z - a.z) > 8) p.set(a.x, 0, a.z); p.x = weich(p.x, a.x, k); p.z = weich(p.z, a.z, k); p.y = H(p.x, p.z) - 0.05; n.rotation.y = Math.atan2(auge.x - p.x, auge.z - p.z); A.visible = (zeit * 0.5 + i * 0.37) % 2.2 > 0.09; A.scale.setScalar(Math.max(1, Math.hypot(auge.x - p.x, auge.z - p.z) * 0.11)); });
  }
}
