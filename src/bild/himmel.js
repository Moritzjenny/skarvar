// Tageszeit: Himmel, Wolken, Nebel und Licht folgen der Uhr der Runde. Palette: docs/STIL.md.
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { NEBEL, U } from './stoff.js';
import { Weite } from './weite.js';

const F = (h, k = 1) => { const c = new THREE.Color(h); return [c.r * k, c.g * k, c.b * k]; };
/** Stationen. Farben als Bildschirmfarbe und Stärke. sonne: Richtung zum Licht (nachts der Mond). strahlen: Licht im Nebel. stich: Ton der Tiefen und der Lichter beim Fertigmachen */
const STATIONEN = {
  tag: { oben: F('#7f90ad', 0.75), unten: F('#c3c4c2', 0.85), nebel: F('#9aa3a8', 0.62), nebelSonne: F('#e2cfae', 1.0), licht: F('#ffe6c4', 3.4), sonne: [-0.62, 0.62, 0.48], himmel: F('#b4c4d8', 1.75), boden: F('#6d6048', 0.85), dichte: 0.0098, senke: 0.010, wolken: 0.62, wolkeHell: F('#e6e0d6', 0.95), wolkeDunkel: F('#8f98a6', 0.7), regen: 0, nass: 0.05, sterne: 0, nordlicht: 0, scheibe: 0.4, strahlen: 0.55, belichtung: 1.0, tief: F('#163735', 1), stich: 0.35 },
  spaet: { oben: F('#6f7d9a', 0.62), unten: F('#c9b29a', 0.8), nebel: F('#8f918f', 0.5), nebelSonne: F('#f0b878', 1.25), licht: F('#ffc98c', 3.8), sonne: [-0.78, 0.36, 0.1], himmel: F('#a6b3cc', 1.45), boden: F('#6a5840', 0.8), dichte: 0.0115, senke: 0.014, wolken: 0.68, wolkeHell: F('#f0c8a0', 1.0), wolkeDunkel: F('#7c8294', 0.6), regen: 0, nass: 0.05, sterne: 0, nordlicht: 0, scheibe: 0.7, strahlen: 0.9, belichtung: 1.02, tief: F('#192f3c', 1), stich: 0.45 },
  regen: { oben: F('#4f5a70', 0.42), unten: F('#8f8482', 0.5), nebel: F('#5f6876', 0.36), nebelSonne: F('#b98a68', 0.62), licht: F('#ffb27c', 1.7), sonne: [-0.8, 0.30, -0.42], himmel: F('#8c9bb8', 1.35), boden: F('#4c443a', 0.6), dichte: 0.0145, senke: 0.022, wolken: 0.95, wolkeHell: F('#a08c86', 0.6), wolkeDunkel: F('#4a5264', 0.42), regen: 0.55, nass: 0.6, sterne: 0, nordlicht: 0, scheibe: 0, strahlen: 0.45, belichtung: 1.42, tief: F('#192f3c', 1), stich: 0.6 },
  daemmer: { oben: F('#2c3850', 0.30), unten: F('#5a6278', 0.32), nebel: F('#3d485c', 0.24), nebelSonne: F('#80685f', 0.3), licht: F('#c99a86', 0.7), sonne: [-0.8, 0.34, -0.42], himmel: F('#7486ac', 1.0), boden: F('#3a3834', 0.4), dichte: 0.0165, senke: 0.026, wolken: 1, wolkeHell: F('#5c6072', 0.35), wolkeDunkel: F('#2f3849', 0.28), regen: 1, nass: 1, sterne: 0, nordlicht: 0, scheibe: 0, strahlen: 0.25, belichtung: 1.95, tief: F('#192f3c', 1), stich: 0.7 },
  nacht: { oben: F('#0f1a34', 0.22), unten: F('#27385a', 0.20), nebel: F('#1c2a45', 0.13), nebelSonne: F('#31456e', 0.20), licht: F('#8ea6ee', 0.62), sonne: [0.45, 0.62, 0.38], himmel: F('#5f78b8', 0.36), boden: F('#20263a', 0.22), dichte: 0.021, senke: 0.024, wolken: 0.82, wolkeHell: F('#3a4a6c', 0.2), wolkeDunkel: F('#141d33', 0.18), regen: 0.55, nass: 1, sterne: 0.35, nordlicht: 0, scheibe: 0.6, strahlen: 0.55, belichtung: 1.55, tief: F('#101d30', 1), stich: 0.8 },
  klar: { oben: F('#0f1c3a', 0.26), unten: F('#2c4066', 0.24), nebel: F('#21304e', 0.15), nebelSonne: F('#3c5484', 0.24), licht: F('#8ea6ee', 0.72), sonne: [0.45, 0.62, 0.38], himmel: F('#6680c0', 0.40), boden: F('#22283c', 0.24), dichte: 0.017, senke: 0.024, wolken: 0.42, wolkeHell: F('#46587e', 0.24), wolkeDunkel: F('#18233c', 0.2), regen: 0.1, nass: 0.9, sterne: 0.9, nordlicht: 0.5, scheibe: 1, strahlen: 0.6, belichtung: 1.55, tief: F('#101d30', 1), stich: 0.8 },
  grauen: { oben: F('#56668e', 0.45), unten: F('#c79a8c', 0.6), nebel: F('#7a748a', 0.36), nebelSonne: F('#e09a6a', 0.8), licht: F('#ff9a5c', 1.9), sonne: [0.40, 0.20, -0.86], himmel: F('#8c98c0', 0.85), boden: F('#4c4038', 0.5), dichte: 0.014, senke: 0.045, wolken: 0.55, wolkeHell: F('#e8a488', 0.8), wolkeDunkel: F('#6a6a88', 0.45), regen: 0, nass: 0.7, sterne: 0.1, nordlicht: 0, scheibe: 0.6, strahlen: 0.9, belichtung: 1.2, tief: F('#192f3c', 1), stich: 0.6 },
  morgen: { oben: F('#8ea6d8', 0.86), unten: F('#ffcf9c', 1.0), nebel: F('#a9a3bd', 0.56), nebelSonne: F('#ffbd7c', 1.35), licht: F('#ffb068', 8.6), sonne: [0.40, 0.47, -0.80], himmel: F('#b4bfe6', 1.55), boden: F('#8a6a44', 0.95), dichte: 0.0088, senke: 0.013, wolken: 0.50, wolkeHell: F('#ffc49c', 1.25), wolkeDunkel: F('#a69abc', 0.8), regen: 0, nass: 0.35, sterne: 0, nordlicht: 0, scheibe: 1, strahlen: 0.42, belichtung: 1.0, tief: F('#163735', 1), stich: 0.45 },
};
/** Wann welche Station gilt, in Sekunden der Runde */
export function fahrplan(uhr) { return [[0, 'tag'], [200, 'spaet'], [uhr.regen, 'regen'], [400, 'daemmer'], [uhr.nacht + 5, 'nacht'], [uhr.morgen - 60, 'klar'], [uhr.morgen - 22, 'klar'], [uhr.morgen - 6, 'grauen'], [uhr.morgen + 8, 'morgen'], [uhr.ende, 'morgen']]; }

const HIMMEL = {
  ecken: `varying vec3 vR; void main(){ vR=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`,
  punkte: /* glsl */`varying vec3 vR; uniform vec3 uOben,uUnten,uWolkeHell,uWolkeDunkel,uScheibe; uniform float uWolken,uSterne,uNordlicht,uZeit;
  ${NEBEL}
  float z2(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*43.7); }
  float r2(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(z2(i),z2(i+vec2(1,0)),f.x),mix(z2(i+vec2(0,1)),z2(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*r2(p); p=mat2(1.6,1.1,-1.1,1.6)*p+7.3; a*=.5; } return s; }
  void main(){ vec3 r=normalize(vR); float h=max(r.y,0.); vec3 c=mix(uUnten,uOben,smoothstep(0.,.62,pow(h,.8))); float s=max(dot(r,uSonne),0.);
    if(uSterne>.01){ vec2 q=r.xz/(abs(r.y)+.35)*38.; vec2 i=floor(q); float n=z2(i); vec2 o=vec2(z2(i+3.7),z2(i+9.1))*.7+.15; float d=length(q-i-o); c+=uSterne*step(.86,n)*smoothstep(.09*(n-.5)*2.,.0,d)*vec3(.7,.8,1.)*(.35+.65*sin(uZeit*(1.+n*3.)+n*50.)*.5+.5)*.55; }
    if(uNordlicht>.01){ float a=atan(r.x,-r.z), y=r.y; float b=.30+.06*sin(a*3.+uZeit*.05)+.03*sin(a*7.-uZeit*.08); float v=smoothstep(b-.02,b+.02,y)*exp(-(y-b)*7.)*(.4+.6*r2(vec2(a*22.+uZeit*.1,uZeit*.06)))*smoothstep(1.5,.3,abs(a+.35)); c+=uNordlicht*v*vec3(.10,.42,.26); }
    c+=uScheibe*(smoothstep(.99972,.99985,s)*9.+pow(s,1800.)*2.2+pow(s,140.)*.16+pow(s,14.)*.055);
    if(r.y>.012){ vec2 q=(r.xz/(r.y+.16)); q=vec2(q.x*.42+q.y*.10,q.y*.95-q.x*.12)*.85+vec2(uZeit*.004,0.); float n=fbm(q+vec2(fbm(q*1.3+4.),0.)*.55), von=mix(.74,.26,uWolken); float d=smoothstep(von,von+.17,n); float rand=smoothstep(von+.02,von+.30,n);
      float hell=clamp(pow(s,3.)*.8+.55-rand*.55+.25*(fbm(q*2.1+vec2(.25,.1))-n),0.,1.); vec3 w=mix(uWolkeDunkel,uWolkeHell,hell); w+=uScheibe*pow(s,20.)*.10*(1.-rand); c=mix(c,w,d*smoothstep(.012,.13,r.y)*mix(.86,1.,uWolken)); }
    c=mix(c,dunst(r),exp(-h*7.5)); gl_FragColor=vec4(c,1.); }`,
};

export class Himmel {
  constructor(szene) {
    this.u = { ...U, uOben: { value: new THREE.Color() }, uUnten: { value: new THREE.Color() }, uWolkeHell: { value: new THREE.Color() }, uWolkeDunkel: { value: new THREE.Color() }, uScheibe: { value: new THREE.Color() }, uWolken: { value: 0.5 }, uSterne: { value: 0 }, uNordlicht: { value: 0 }, uLicht: { value: new THREE.Color() }, uHimmel: { value: new THREE.Color() } };
    const k = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: HIMMEL.ecken, fragmentShader: HIMMEL.punkte, side: THREE.BackSide, depthWrite: false })); k.frustumCulled = false; k.renderOrder = 50; szene.add(k);
    this.weite = new Weite(this.u); szene.add(this.weite.gruppe);
    this.sonne = new SunLight('#ffffff', 1); this.sonne.castShadow = true; this.sonne.shadow.mapSize.set(2048, 2048); this.sonne.shadow.camera.far = 58; this.sonne.shadow.bias = -0.00035; this.sonne.shadow.normalBias = 0.035; this.sonne.shadow.radius = 2.2; szene.add(this.sonne);
    this.rund = new THREE.HemisphereLight('#ffffff', '#ffffff', 1); szene.add(this.rund); this.ist = {};
  }
  /** Mischt zwei Stationen und stellt alles ein. klar: So weit hebt sich der Nebel (Schlussbild). Gibt die Werte fürs Fertigmachen zurück */
  stelle(zeit, plan, klar = 0) {
    let i = 0; while (i < plan.length - 2 && zeit > plan[i + 1][0]) i++;
    const [ta, na] = plan[i], [tb, nb] = plan[i + 1], t = Math.min(1, Math.max(0, (zeit - ta) / Math.max(1e-3, tb - ta))), A = STATIONEN[na], B = STATIONEN[nb], z = this.ist;
    for (const k in A) z[k] = Array.isArray(A[k]) ? A[k].map((a, j) => a + (B[k][j] - a) * t) : A[k] + (B[k] - A[k]) * t;
    const u = this.u; u.uOben.value.setRGB(...z.oben); u.uUnten.value.setRGB(...z.unten); u.uWolkeHell.value.setRGB(...z.wolkeHell); u.uWolkeDunkel.value.setRGB(...z.wolkeDunkel); u.uWolken.value = z.wolken; u.uSterne.value = z.sterne; u.uNordlicht.value = z.nordlicht; u.uLicht.value.setRGB(...z.licht); u.uHimmel.value.setRGB(...z.himmel); u.uScheibe.value.setRGB(...z.licht).multiplyScalar(z.scheibe / Math.max(1, Math.hypot(...z.licht) * 0.28));
    U.uNebel.value.setRGB(...z.nebel); U.uNebelSonne.value.setRGB(...z.nebelSonne); U.uDichte.value = z.dichte * (1 - 0.52 * klar); U.uSenke.value = z.senke * (1 - 0.93 * klar); z.strahlen *= 1 - 0.55 * klar; U.uNass.value = z.nass; U.uSonne.value.set(...z.sonne).normalize(); U.uHimmelOben.value.setRGB(...z.unten).lerp(new THREE.Color().setRGB(...z.oben), 0.5);
    const l = Math.max(...z.licht, 1e-4); this.sonne.color.setRGB(...z.licht.map((a) => a / l)); this.sonne.intensity = l; this.sonne.position.copy(U.uSonne.value);
    this.rund.color.setRGB(...z.himmel); this.rund.groundColor.setRGB(...z.boden); this.rund.intensity = 1; return z;
  }
}
