// Der Feuerstein beim Klingenschlagen. Er liegt wirklich auf dem flachen Stein beim Zelt. Jeder Schlag hinterlässt eine muschelige Bruchfläche,
// was abspringt, fliegt als Splitter weg und bleibt liegen. Die Regeln stehen in src/spiel/klinge.js, hier wird nur gezeichnet.
import * as THREE from 'three';
import { U, stoff } from './stoff.js';

/** Eine Zelle in Metern, Dicke des Steins in Zellen, so viele Splitter und Bruchflächen gibt es höchstens */
const ZELLE = 0.0108, DICK = 2.5, SPLITTER = 140, NARBEN = 64;
const F = (h) => new THREE.Color(h), KREIDE = F('#d8cfbd'), FLINT = F('#5f7082'), HELL = F('#86a5c4');
const C = new THREE.Color(), O = new THREE.Object3D(), V = new THREE.Vector3(), W = new THREE.Vector3(), OBEN = new THREE.Vector3(0, 1, 0), STRAHL = new THREE.Raycaster(), EBENE = new THREE.Plane();

/** Glas aus Stein. uNarben: Schlagpunkt (Zellen), Halbmesser, Zufall. Die jüngste Narbe liegt oben.
 *  merk: ob Klinge, wie sehr Kruste, ob der nächste Schlag die Stelle wegnimmt, ob Seitenwand. uHilfe: wie stark leuchtet, was noch weg muss */
const GLAS = {
  ecken: 'attribute vec2 zelle; attribute vec4 merk; varying vec2 vZ; varying vec4 vMerk; varying float vDicke; varying vec3 vRechts,vVorn;',
  punkte: /* glsl */`
varying vec2 vZ; varying vec4 vMerk; varying float vDicke; varying vec3 vRechts,vVorn; uniform vec4 uNarben[${NARBEN}]; uniform int uZahl; uniform float uKreide,uHilfe; uniform vec3 uHimmelOben; uniform highp sampler2DArray kRelief;
/** Neigung der Bruchfläche: eine flache Schale mit feinen Wellen um den Schlagpunkt, wie bei gesprungenem Glas. z: wie nah am Grat */
vec3 bruch(vec2 p){ for(int i=uZahl-1;i>=0;i--){ vec4 s=uNarben[i]; vec2 d=p-s.xy; float r=length(d)/s.z*(1.+.09*sin(d.x*1.6+s.w*9.)*sin(d.y*1.8+s.w*5.));
    if(r<1.) return vec3(-d/s.z*(.62*r+.10)+normalize(d+1e-4)*.045*sin(r*r*30.)*(1.-r), smoothstep(.86,1.,r)); } return vec3(0.); }
/** Abstand zur Linie, innen negativ. Dieselbe Form wie form() in src/spiel/klinge.js: Genau an dieser Linie bricht der Stein */
float form(vec2 p){ float u=abs(p.x-6.5), t=clamp((p.y-2.5)/11.,0.,1.); return max(max(u-1.75-1.55*pow(1.-t,1.3),1.8+.16*u*u-p.y),p.y-14.); }`,
};
function glas(narben, zahl, kreide, hilfe) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0 }); m.fog = false;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNarben: narben, uZahl: zahl, uKreide: kreide, uHilfe: hilfe, uHimmelOben: U.uHimmelOben, kRelief: U.kRelief });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${GLAS.ecken}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ=zelle; vMerk=merk; vDicke=position.y; vRechts=normalize(modelMatrix[0].xyz); vVorn=normalize(modelMatrix[2].xyz);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLAS.punkte}`)
      .replace('#include <map_fragment>', `
        vec3 korn=texture(kRelief,vec3(vZ*.085,3.)).rgb, fein=texture(kRelief,vec3(vZ*.31,3.)).rgb; vec3 narbe=bruch(vZ); float duenn=smoothstep(.016,.003,vDicke)*(1.-vMerk.w);
        float kern=vMerk.x, kruste=smoothstep(.34,.52,vMerk.y+(korn.b-.5)*.9);
        diffuseColor.rgb=mix(vec3(.088,.072,.054),vec3(.135,.175,.225),kern)*(.72+.56*korn.b); diffuseColor.rgb+=vec3(.070,.055,.036)*duenn+vec3(.05,.065,.08)*narbe.z;      // dünn am Rand scheint Licht durch, Grate sind heller
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.45,.36)*(.62+.7*fein.b),kruste); diffuseColor.rgb*=1.-.45*vMerk.w;
        float f=form(vZ), strich=(1.-smoothstep(1.1,2.4,abs(f)/max(fwidth(f),1e-5)))*smoothstep(.30,.55,fein.b+.12)*uKreide*(1.-vMerk.w); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.77,.68),strich*.85);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(mix(.62,.27,kern),.95,kruste),.95,strich);      // was weg muss, ist stumpf und erdig, die Klinge klar und blau')
      .replace('#include <normal_fragment_maps>', `
        { vec3 nw=inverseTransformDirection(normal,viewMatrix); vec2 k=narbe.xy*(1.-.8*kruste)*(1.-vMerk.w)+(fein.rg-.5)*mix(.10,.55,kruste); normal=normalize(mat3(viewMatrix)*normalize(nw+vRechts*k.x+vVorn*k.y)); }`)
      .replace('#include <opaque_fragment>', `
        { vec3 v=normalize(vViewPosition), r=inverseTransformDirection(reflect(-v,normal),viewMatrix); float fr=.045+.75*pow(1.-max(dot(normal,v),0.),4.), himmel=smoothstep(.25,.8,r.y+.13*sin(r.x*11.)*sin(r.z*9.));      // spiegelt den Himmel zwischen den Wipfeln
          outgoingLight+=uHimmelOben*(.16+.84*himmel)*fr*mix(.8,2.2,kern)*(1.-kruste)*(1.-strich); outgoingLight+=vec3(.95,.44,.12)*.30*uHilfe*(1.-kern)*(1.-strich); outgoingLight=mix(outgoingLight,outgoingLight*.5+(kern>.5?vec3(1.05,.16,.05):vec3(1.05,.52,.14))*.62,vMerk.z*.8); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'feuerstein'; return m;
}

export class Rohling {
  constructor(kunst, szene) {
    this.gruppe = new THREE.Group(); this.gruppe.visible = false; szene.add(this.gruppe); this.unterlage = kunst.netze.klopfstein;
    this.narben = { value: Array.from({ length: NARBEN }, () => new THREE.Vector4()) }; this.zahl = { value: 0 }; this.kreide = { value: 1 }; this.hilfe = { value: 0 };
    this.netz = new THREE.Mesh(new THREE.BufferGeometry(), glas(this.narben, this.zahl, this.kreide, this.hilfe)); this.netz.castShadow = this.netz.receiveShadow = true; this.netz.frustumCulled = false;
    const schatten = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.25).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, vertexShader: 'varying vec2 q; void main(){ q=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 q; void main(){ gl_FragColor=vec4(0.,0.,0.,.5*smoothstep(1.,.3,length(q))); }' })); schatten.position.y = 0.002; schatten.renderOrder = 4;
    this.hammer = new THREE.Mesh(kunst.netze.kiesel1, stoff({ glanz: 0.6 })); this.hammer.scale.set(0.030, 0.040, 0.027); this.hammer.castShadow = true; this.gruppe.add(this.netz, schatten, this.hammer);
    const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute([-0.9, 0, -0.5, 1, 0, -0.2, 0.1, 0, 0.9, 0.05, 0.24, 0.05], 3)); s.setIndex([0, 3, 1, 1, 3, 2, 2, 3, 0, 0, 1, 2]);
    this.splitter = new THREE.InstancedMesh(s, new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.32, side: THREE.DoubleSide }), SPLITTER); this.splitter.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SPLITTER * 3).fill(1), 3); this.splitter.frustumCulled = false; this.splitter.castShadow = this.splitter.receiveShadow = true; this.splitter.visible = false; szene.add(this.splitter);
    this.F = Array.from({ length: SPLITTER }, () => ({ p: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3(), a: 0, b: 0, da: 0, g: 0 })); this.nr = 0; this.wach = 0; this.hub = 0; this.schlagT = 9; this.marke = '';
  }
  /** Neues Gelände: Wo liegt die Oberfläche des Klopfsteins? */
  baue(gel) {
    const o = gel.orte.klopfstein, m = new THREE.Mesh(this.unterlage, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); STRAHL.set(V.set(0.05, 2, 0), W.set(0, -1, 0)); const t = STRAHL.intersectObject(m)[0]; this.gruppe.position.set(o.x, gel.hoehe(o.x, o.z) + (t?.point.y ?? 0.4) + 0.004, o.z); this.gruppe.visible = false; this.boden = gel.hoehe(o.x, o.z);
    for (const f of this.F) f.p.y = -99; this.wach = 1; this.splitter.visible = false;
  }
  /** Den Stein so hinlegen, dass er für jemanden, der in Richtung w schaut, gerade liegt. Mit wurf ist es ein neuer: Ringsum ist er schon einmal behauen worden */
  leg(w, wurf) {
    this.gruppe.rotation.y = w + Math.PI; this.gruppe.visible = true; this.marke = ''; this.kreide.value = 1; this.hilfe.value = 0; this.gruppe.updateMatrixWorld(); if (!wurf) return;
    this.zahl.value = 0; const L = Array.from({ length: 26 }, (_, i) => ({ a: (i * 0.618 + wurf() * 0.05) * Math.PI * 2, tief: i < 9 ? 0.45 : 0.95 })); for (const { a, tief } of L) this.narbe(6.5 + Math.cos(a) * 6.4 * tief, 8 + Math.sin(a) * 8 * tief, tief < 0.5 ? 5 + wurf() * 2 : 2.6 + wurf() * 2.6, wurf());
  }
  narbe(x, y, r, zufall = Math.random()) { const N = this.narben.value; if (this.zahl.value === NARBEN) N.push(N.shift()); else this.zahl.value++; N[this.zahl.value - 1].set(x, y, r, zufall); }
  weg() { this.gruppe.visible = false; }

  /** G: Zellen (B breit, H hoch) mit da, k (Klinge), kruste. P: Ecken. ziel: Zellen, die der nächste Schlag wegnimmt */
  forme(G, P, B, H, ziel) {
    const marke = `${G.reduce((n, o) => n + (o.da ? 1 : 0), 0)}|${ziel ? ziel.map((o) => o.y * B + o.x).join() : ''}`; if (marke === this.marke) return; this.marke = marke; const zelle = (x, y) => x >= 0 && y >= 0 && x < B && y < H && G[y * B + x].da ? G[y * B + x] : null, wird = new Set(ziel || []), R = B + 1;
    // Je Ecke: Wie weit ist sie vom Rand weg? Daraus wird die Dicke, so entsteht von selbst eine Linse. Einzelne Ecken am Rand rücken nach innen, sonst sähe man die Zellen als Treppe. Ecken auf der Linie (q[2]) bleiben dort
    const E = P.map((q, i) => {
      const cx = i % R, cy = Math.floor(i / R), um = [[-1, -1], [0, -1], [-1, 0], [0, 0]].map(([a, b]) => [a + 0.5, b + 0.5, zelle(cx + a, cy + b)]), voll = um.filter((u) => u[2]), leer = um.filter((u) => !u[2]); let d = 9, x = q[0], y = q[1];
      if (!leer.length) for (let v = cy - 4; v <= cy + 3; v++) for (let u = cx - 4; u <= cx + 3; u++) { if (!zelle(u, v)) d = Math.min(d, Math.hypot(Math.max(0, cx - u - 1, u - cx), Math.max(0, cy - v - 1, v - cy))); } else d = 0;
      const zieh = q[2] ? null : voll.length === 1 ? [voll[0], 0.42] : leer.length === 1 ? [leer[0], 0.34] : null; if (zieh) { x += zieh[0][0] * 2 * zieh[1]; y += zieh[0][1] * 2 * zieh[1]; }
      return { x, y, h: (d ? DICK * (1 - Math.exp(-(d + 0.2) / 1.7)) : 0.24) * ZELLE, kruste: voll.length ? voll.filter((u) => u[2].kruste).length / voll.length : 0 };
    });
    E.forEach((e, i) => { const cx = i % R, cy = Math.floor(i / R), h = (a, b) => E[Math.min(H, Math.max(0, cy + b)) * R + Math.min(B, Math.max(0, cx + a))].h; e.n = V.set((h(-1, 0) - h(1, 0)) / (2 * ZELLE), 1, (h(0, -1) - h(0, 1)) / (2 * ZELLE)).normalize().toArray(); });
    let kern = 0; const kreuz = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x), L = [], N = [], Z = [], M = [], ecke = (e, z, wand, n, y) => { const eng = y === undefined ? 1 : 0.955; L.push((e.x - B / 2) * ZELLE * eng, y ?? e.h, (e.y - H / 2) * ZELLE * eng); N.push(...(n || e.n)); Z.push(e.x, e.y); M.push(kern, e.kruste, z, wand); };
    for (const o of G) {
      if (!o.da) continue; kern = o.k ? 1 : 0; const { x, y } = o, i = y * R + x, a = E[i], b = E[i + 1], c = E[i + R + 1], d = E[i + R], z = wird.has(o) ? 1 : 0, ac = Math.min(kreuz(a, b, c), kreuz(a, c, d)), bd = Math.min(kreuz(a, b, d), kreuz(b, c, d));
      for (const e of (Math.min(ac, bd) > 0.05 ? (x + y) % 2 : ac > bd) ? [a, d, c, a, c, b] : [a, d, b, b, d, c]) ecke(e, z, 0);      // abwechselnd geteilt. An der Linie sind manche Stücke schief, dort nur so, dass kein Dreieck umklappt
      for (const [ax, ay, p, q] of [[0, -1, b, a], [1, 0, c, b], [0, 1, d, c], [-1, 0, a, d]]) if (!zelle(x + ax, y + ay)) { const n = [ax * 0.9, 0.4, ay * 0.9]; for (const [e, tief] of [[p], [q], [q, 1], [p], [q, 1], [p, 1]]) ecke(e, z, 1, n, tief ? -0.004 : undefined); }
    }
    this.netz.geometry.dispose(); const g = new THREE.BufferGeometry(); for (const [n, l, k] of [['position', L, 3], ['normal', N, 3], ['zelle', Z, 2], ['merk', M, 4]]) g.setAttribute(n, new THREE.Float32BufferAttribute(l, k)); this.netz.geometry = g;
  }
  /** Mauszeiger (−1 … 1) zu Zellen: wohin zeigt man auf dem Stein? */
  zeigt(kamera, x, y, B, H) { STRAHL.setFromCamera(V.set(x, y, 0), kamera); EBENE.setFromNormalAndCoplanarPoint(W.set(0, 1, 0), V.copy(this.gruppe.position).setY(this.gruppe.position.y + 0.014)); const p = STRAHL.ray.intersectPlane(EBENE, W); if (!p) return null; this.gruppe.worldToLocal(p); return { x: p.x / ZELLE + B / 2, y: p.z / ZELLE + H / 2 }; }
  /** Umgekehrt: Wo auf dem Schirm (0 … 1) liegt eine Zelle? */
  schirm(kamera, x, y, B, H) { V.set((x + 0.5 - B / 2) * ZELLE, 0.014, (y + 0.5 - H / 2) * ZELLE); this.gruppe.localToWorld(V); V.project(kamera); return { x: V.x * 0.5 + 0.5, y: 0.5 - V.y * 0.5 }; }

  /** Ein Splitter fliegt davon. o: Zelle */
  wirf(o, B, H, kraft = 1) {
    const f = this.F[this.nr++ % SPLITTER], x = (o.x + 0.5 - B / 2) * ZELLE, z = (o.y + 0.5 - H / 2) * ZELLE; f.p.set(x, 0.018, z); this.gruppe.localToWorld(f.p); f.v.set(x * 9 + (Math.random() - 0.5) * 0.35, 0, z * 9 + (Math.random() - 0.5) * 0.35).applyAxisAngle(OBEN, this.gruppe.rotation.y).multiplyScalar(kraft); f.v.y = 0.45 + Math.random() * 0.6; f.a = Math.random() * 6; f.b = Math.random() * 6; f.da = (Math.random() - 0.5) * 26; f.g = ZELLE * (0.35 + Math.random() ** 2 * 0.95); f.ruht = false;
    C.copy(o.k ? HELL : o.kruste ? KREIDE : FLINT).multiplyScalar(0.55 + Math.random() * 0.5); this.splitter.setColorAt((this.nr - 1) % SPLITTER, C); this.splitter.instanceColor.needsUpdate = true; this.wach = 2; this.splitter.visible = true;
  }
  /** Jedes Bild. zeiger: Stelle in Zellen, druck 0 … 1: wie weit der Schlagstein ausholt. Er kommt von aussen, so sieht man, was er trifft */
  stelle(dt, zeiger, druck, B, H) {
    const h = this.hammer; h.visible = !!zeiger;
    if (zeiger) {
      this.schlagT += dt; const unten = this.schlagT < 0.09; this.hub += ((unten ? 0 : 0.35 + 0.65 * druck) - this.hub) * Math.min(1, dt * (unten ? 60 : 13)); const x = zeiger.x - B / 2, z = zeiger.y - H / 2, l = Math.hypot(x, z * 0.8) || 1, a = x / l, b = z * 0.8 / l, aus = (2.3 + this.hub * 1.9) * ZELLE;
      h.position.set(x * ZELLE + a * aus, 0.024 + this.hub * 0.055, z * ZELLE + b * aus); h.rotation.set(b * (0.5 + this.hub * 0.5), Math.atan2(a, b), -a * (0.5 + this.hub * 0.5));
    }
    if (this.wach <= 0) return; this.wach -= dt; const oben = this.gruppe.position; for (const [i, f] of this.F.entries()) {
      if (f.p.y > -50 && !f.ruht) { f.v.y -= 9.8 * dt; f.p.addScaledVector(f.v, dt); f.a += f.da * dt; f.b += f.da * 0.7 * dt; const drauf = Math.hypot(f.p.x - oben.x, f.p.z - oben.z) < 0.62 ? oben.y : this.boden + 0.01; if (f.p.y < drauf + 0.002) { f.p.y = drauf + 0.001 + Math.random() * 0.002; if (f.v.y < -0.8) { f.v.y *= -0.25; f.v.x *= 0.45; f.v.z *= 0.45; } else { f.ruht = true; f.a = (Math.random() - 0.5) * 0.3; } } }
      O.position.copy(f.p); O.rotation.set(f.a, f.b, 0); O.scale.setScalar(f.p.y > -50 ? f.g : 0); O.updateMatrix(); this.splitter.setMatrixAt(i, O.matrix);
    } this.splitter.instanceMatrix.needsUpdate = true;
  }
  /** Der Schlag geht herunter und hinterlässt eine Narbe. o: Zelle, r: wie weit er reicht */
  schlage(o, r) { this.schlagT = 0; this.narbe(o.x + 0.5, o.y + 0.5, r + 2.3 + Math.random() * 0.9); }
}
