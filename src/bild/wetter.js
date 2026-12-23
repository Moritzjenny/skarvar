// Was durch die Luft fliegt: Regen, Spritzer am Boden, Staub im Licht, Späne, Funken, Rauch und Atem.
// Alles liegt in einer eigenen Szene, die erst nach dem Glätten über das Bild kommt. Sonst würde das Glätten schnelle, dünne Dinge wegwischen.
import * as THREE from 'three';
import { PUNKTE, WEITE } from '../gemeinsam/gelaende.js';
import { U } from './stoff.js';
const w = (value) => ({ value });
/** Verdeckt von der Welt? 0 dahinter, 1 davor, dazwischen weich */
const DAVOR = `uniform sampler2D tTiefe; uniform vec2 uMass,uNF; float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); } float davor(float weich){ return clamp((lin(texture2D(tTiefe,gl_FragCoord.xy/uMass).r)-lin(gl_FragCoord.z))/weich,0.,1.); }`;
const MISCH = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, side: THREE.DoubleSide };
const REGEN = `attribute vec4 los; uniform float uZeit,uMenge; uniform vec4 uDach; varying float vA; varying vec2 vQ; varying vec3 vO;
void main(){ vec3 g=vec3(20.,12.,20.), wind=vec3(-2.3,0.,1.); float v=10.+3.5*los.w; vec3 q=los.xyz*g+wind*uZeit; q.y-=uZeit*v; q=mod(q-cameraPosition,g)-g*.5+cameraPosition; vec3 d=normalize(vec3(wind.x,-v,wind.z)), zu=q-cameraPosition; float weit=length(zu); vec3 s=normalize(cross(d,zu/weit));
  vec3 p=q+s*position.x*max(.0024,weit*.00085)+d*position.y*(.11+.15*los.w); vQ=position.xy; vO=p; vA=step(fract(los.w*7.31+los.x*3.7),uMenge)*smoothstep(.5,1.4,weit)*smoothstep(10.,6.,length(zu.xz)); if(length(q.xz-uDach.xy)<uDach.w+.1&&q.y<uDach.z+.2) vA=0.; gl_Position=vA>0.?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`;
const REGEN_P = `varying float vA; varying vec2 vQ; varying vec3 vO; uniform vec3 uFarbe; uniform vec4 uFeuer; ${DAVOR} void main(){ float a=vA*(1.-vQ.x*vQ.x)*smoothstep(1.,-.6,vQ.y)*smoothstep(-1.,-.7,vQ.y)*davor(.15); vec3 f=vO-uFeuer.xyz; vec3 c=uFarbe+vec3(1.,.46,.14)*uFeuer.w*3.2/(1.+dot(f,f)*.9); gl_FragColor=vec4(c*a*.46,a*.08); }`;
const SPRITZ = `attribute vec4 los; uniform float uZeit,uMenge; uniform vec4 uDach; uniform sampler2D uHoehen; varying float vA,vT; varying vec2 vQ; varying vec3 vO; float h1(float n){ return fract(sin(n)*43758.5453); }
float hoehe(vec2 p){ vec2 f=clamp((p/${WEITE.toFixed(1)}+.5)*${(PUNKTE - 1).toFixed(1)},0.,${(PUNKTE - 1.001).toFixed(3)}); ivec2 i=ivec2(floor(f)); f-=vec2(i); return mix(mix(texelFetch(uHoehen,i,0).r,texelFetch(uHoehen,i+ivec2(1,0),0).r,f.x),mix(texelFetch(uHoehen,i+ivec2(0,1),0).r,texelFetch(uHoehen,i+ivec2(1,1),0).r,f.x),f.y); }
void main(){ float u=uZeit*(2.6+los.w)+los.x*17.; float n=floor(u)+los.y*311.; vT=fract(u); float a=h1(n)*6.2832, r=.8+9.*sqrt(h1(n+3.3)); vec2 o=cameraPosition.xz+vec2(cos(a),sin(a))*r; vec3 p=vec3(o.x,hoehe(o)+.012,o.y); float g=.012+.034*vT*(.6+los.z); vec3 b=normalize(cameraPosition-p), re=normalize(vec3(b.z,0.,-b.x)); vQ=position.xy; vO=p; p+=re*position.x*g+vec3(0.,1.,0.)*(position.y*.5+.5)*g*.9;
  vA=step(fract(los.w*5.17+los.z),uMenge)*(1.-vT)*smoothstep(10.5,6.,r); if(length(o-uDach.xy)<uDach.w+.1) vA=0.; gl_Position=vA>0.?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`;
const SPRITZ_P = `varying float vA,vT; varying vec2 vQ; varying vec3 vO; uniform vec3 uFarbe; uniform vec4 uFeuer; ${DAVOR} void main(){ float y=vQ.y*.5+.5, bogen=abs(length(vec2(vQ.x*1.05,y*.7))-.55-.25*vT); float a=(smoothstep(.20,.0,bogen)*(1.-y)*.7+(smoothstep(.13,.0,length(vec2(vQ.x-.25,y-.35-.5*vT)))+smoothstep(.11,.0,length(vec2(vQ.x+.35,y-.25-.4*vT)))+smoothstep(.12,.0,length(vec2(vQ.x+.02,y-.6-.3*vT))))*(1.-vT))*vA; if(a<.02) discard; vec3 f=vO-uFeuer.xyz; gl_FragColor=vec4((uFarbe*1.3+vec3(1.,.46,.14)*uFeuer.w*3./(1.+dot(f,f)*.8))*a*.55,a*.12); }`;
const STAUB = `attribute vec4 los; uniform float uZeit,uHoch,uStaub; varying float vA; void main(){ vec3 g=vec3(13.,5.,13.); vec3 q=los.xyz*g+vec3(sin(uZeit*.21+los.w*40.)*.6+uZeit*.10,sin(uZeit*.17+los.x*30.)*.4-uZeit*.02,cos(uZeit*.19+los.y*20.)*.6); q=mod(q-cameraPosition,g)-g*.5+cameraPosition; vec4 v=viewMatrix*vec4(q,1.); gl_Position=projectionMatrix*v; float weit=-v.z; vA=uStaub*smoothstep(.5,1.6,weit)*smoothstep(6.5,3.5,weit)*(.35+.65*pow(.5+.5*sin(uZeit*(.7+los.w)+los.w*60.),3.)); gl_PointSize=vA>.01?clamp(uHoch*(.0035+.004*los.w)/max(weit,.1),1.2,9.):0.; }`;
const STAUB_P = `varying float vA; uniform vec3 uLichtfarbe; ${DAVOR} void main(){ float a=smoothstep(1.,.1,length(gl_PointCoord-.5)*2.)*vA*davor(.1); gl_FragColor=vec4(uLichtfarbe*a,0.); }`;

export class Wetter {
  constructor() {
    this.szene = new THREE.Scene(); this.u = { uZeit: U.uZeit, uDach: U.uDach, uMenge: w(0), uFarbe: w(new THREE.Color()), uFeuer: w(new THREE.Vector4()), uHoehen: w(null), tTiefe: w(null), uMass: w(new THREE.Vector2(1, 1)), uNF: w(new THREE.Vector2(0.1, 900)), uHoch: w(900), uStaub: w(0), uLichtfarbe: w(new THREE.Color()) };
    const los = (n) => new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => Math.random()), 4), quad = (n) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('los', los(n)); g.instanceCount = n; return g; };
    const dazu = (n) => { n.frustumCulled = false; this.szene.add(n); return n; }, mat = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader, fragmentShader, ...MISCH });
    this.regen = dazu(new THREE.Mesh(quad(2600), mat(REGEN, REGEN_P))); this.spritzer = dazu(new THREE.Mesh(quad(260), mat(SPRITZ, SPRITZ_P)));
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(170 * 3), 3)); sg.setAttribute('los', new THREE.BufferAttribute(los(170).array, 4)); this.staub = dazu(new THREE.Points(sg, mat(STAUB, STAUB_P)));
    this.teilchen = new Teilchen(this.szene, this.u);
  }
  baue(gel) { this.u.uHoehen.value?.dispose(); const t = new THREE.DataTexture(gel.hoehen, PUNKTE, PUNKTE, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; this.u.uHoehen.value = t; }
  /** h: Werte vom Himmel, feuer: Ort und Stärke */
  stelle(h, dt, feuer, kraft) {
    const u = this.u, m = u.uMenge.value = h.regen; this.regen.visible = this.spritzer.visible = m > 0.02; u.uFarbe.value.setRGB(...h.nebel.map((x, i) => x * 1.25 + h.himmel[i] * 0.10 + h.licht[i] * 0.02)); u.uFeuer.value.set(feuer.x, feuer.y + 0.8, feuer.z, kraft);
    const hell = Math.max(...h.licht), staub = u.uStaub.value = Math.max(0, 1 - h.regen * 4) * Math.min(1, hell / 3); this.staub.visible = staub > 0.02; u.uLichtfarbe.value.setRGB(...h.licht).multiplyScalar(0.16); this.teilchen.licht.setRGB(...h.himmel.map((x, i) => x * 0.42 + h.licht[i] * 0.07)); this.teilchen.schritt(dt);
  }
}

/** Späne, Funken, Rauch, Atem. hell: leuchtet von selbst (Funken), sonst gilt das Licht der Tageszeit */
export class Teilchen {
  constructor(szene, u, n = 360) {
    this.n = n; this.i = 0; this.L = Array.from({ length: n }, () => ({ t: 1, d: 1 })); this.licht = new THREE.Color(1, 1, 1); this.c = new THREE.Color(); const g = this.g = new THREE.BufferGeometry(); this.p = new Float32Array(n * 3); this.f = new Float32Array(n * 4); this.a = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('f', new THREE.BufferAttribute(this.f, 4)); g.setAttribute('a', new THREE.BufferAttribute(this.a, 3)); for (const k of ['position', 'f', 'a']) g.attributes[k].setUsage(THREE.DynamicDrawUsage);
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, ...MISCH, vertexShader: 'attribute vec4 f; attribute vec3 a; varying vec4 q; varying vec2 w; uniform float uHoch; void main(){ q=f; w=a.yz; vec4 p=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=f.a<=0.?0.:min(a.x*uHoch/max(.25,-p.z),420.); }',
      fragmentShader: `varying vec4 q; varying vec2 w; ${DAVOR} void main(){ vec2 z=gl_PointCoord-.5; float c=cos(w.y),s=sin(w.y); z=vec2(c*z.x-s*z.y,s*z.x+c*z.y); float r=dot(z,z),n=.5+.5*sin(z.x*9.+w.y*5.+1.7*sin(z.y*7.+w.y*3.))*sin(z.y*10.-w.y*4.+1.5*sin(z.x*8.-w.y)); /* Weiches läuft wie eine Glockenkurve aus, sonst sähe man den Rand der Scheibe. n zerfasert Rauch und Atem, Funken nicht */ float a=w.x>.5?max(0.,exp(-r*15.)-.0235)*mix(.3+n,1.,step(1.5,w.x)):step(abs(z.x)+abs(z.y)*2.4,.42); a*=q.a*davor(w.x>.5?.5:.04); if(a<.004) discard; gl_FragColor=vec4(q.rgb*a,w.x>1.5?0.:a); }` })); m.frustumCulled = false; m.renderOrder = 5; szene.add(m);
  }
  neu(o) { this.L[this.i] = { t: 0, d: 1, vx: 0, vy: 0, vz: 0, fall: 0, gross: 0.05, wachs: 0, weich: 0, alpha: 1, farbe: '#fff', boden: -99, hell: 0, dreh: Math.random() * 6.28, wirbel: (Math.random() - 0.5) * 16, ...o }; this.i = (this.i + 1) % this.n; }
  stoss(n, o, streu = 1) { for (let i = 0; i < n; i++) this.neu({ ...o, vx: (o.vx || 0) + (Math.random() - 0.5) * 2 * streu, vy: (o.vy || 0) + Math.random() * streu, vz: (o.vz || 0) + (Math.random() - 0.5) * 2 * streu, d: (o.d || 1) * (0.6 + Math.random() * 0.7), gross: (o.gross || 0.05) * (0.6 + Math.random() * 0.8) }); }
  schritt(dt) {
    for (let i = 0; i < this.n; i++) {
      const l = this.L[i]; l.t += dt; if (l.t >= l.d) { this.f[i * 4 + 3] = 0; continue; } l.vy -= l.fall * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.z += l.vz * dt; if (l.y < l.boden) { l.y = l.boden; l.vx = l.vy = l.vz = l.wirbel = 0; } if (!l.weich) l.dreh += l.wirbel * dt; else l.dreh += dt * 0.2;
      const k = l.t / l.d, c = this.c.set(l.farbe); if (l.hell) c.multiplyScalar(l.hell); else c.multiply(this.licht); this.p[i * 3] = l.x; this.p[i * 3 + 1] = l.y; this.p[i * 3 + 2] = l.z; this.f[i * 4] = c.r; this.f[i * 4 + 1] = c.g; this.f[i * 4 + 2] = c.b; this.f[i * 4 + 3] = l.alpha * (l.weich ? Math.min(1, k * 5) : 1) * (1 - k * k); this.a[i * 3] = l.gross + l.wachs * l.t; this.a[i * 3 + 1] = l.hell ? 2 : l.weich ? 1 : 0; this.a[i * 3 + 2] = l.dreh;
    }
    for (const k of ['position', 'f', 'a']) this.g.attributes[k].needsUpdate = true;
  }
}
