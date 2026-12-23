// Feuer: gemalte Flammen, Funken, Rauch, Glut und das Licht, das davon ausgeht.
import * as THREE from 'three';
import { U } from './stoff.js';
const w = (value) => ({ value });
const RAUSCH = `float z2(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*43.7); }
float r2(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(z2(i),z2(i+vec2(1,0)),f.x),mix(z2(i+vec2(0,1)),z2(i+vec2(1,1)),f.x),f.y); }`;
/** Dreht sich nur um die Hochachse zur Kamera */
const ZUR_KAMERA = `attribute float nr; varying vec2 vQ; varying float vNr; uniform float uKraft; uniform vec2 uMass;
void main(){ vQ=position.xy; vNr=nr; vec3 m=modelMatrix[3].xyz; vec3 b=cameraPosition-m; b.y=0.; b=normalize(b+vec3(1e-4,0.,0.)); vec3 r=vec3(b.z,0.,-b.x); float k=.55+.45*uKraft;
  vec3 p=m+r*(position.x*uMass.x*k+(nr-1.)*.13)+vec3(0.,position.y*uMass.y*k*(1.-.16*abs(nr-1.)),0.)+b*(.05+.09*(1.-abs(nr-1.))); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FLAMME = `varying vec2 vQ; varying float vNr; uniform float uZeit,uKraft; ${RAUSCH}
float zunge(vec2 q,float s,float breit,float hoch){ q.y/=hoch; float t=uZeit*(1.5+.3*s); q.x+=(r2(vec2(q.y*2.3-t*1.5,s*9.))-.5)*.62*q.y+sin(q.y*5.-t*3.7+s*4.)*.07*q.y; float n=r2(vec2(q.x*4.5+s*7.,q.y*2.6-t*2.3))*.65+r2(vec2(q.x*9.+s,q.y*5.5-t*4.1))*.35;
  float b=breit*pow(max(1.-q.y,0.),.72)*(.42+.95*smoothstep(-.05,.30,q.y)); return (1.-abs(q.x)/max(b,.001))*1.05+(n-.5)*1.25*smoothstep(.02,.5,q.y+.12)-q.y*.42; }
void main(){ vec2 q=vQ; float s=vNr*3.1; float h=max(zunge(q,s,.44,.98),max(zunge(q-vec2(.27,0.),s+1.7,.27,.62+.1*sin(uZeit*2.1+s)),zunge(q+vec2(.29,0.),s+2.9,.25,.56+.1*sin(uZeit*1.7+s*2.))));
  h*=smoothstep(1.,.86,abs(q.x))*smoothstep(-.02,.05,q.y); float a=smoothstep(.05,.13,h); if(a<.01||uKraft<.01) discard;
  float w=h*(1.18-.62*q.y); vec3 c=mix(vec3(.62,.045,.006),vec3(1.,.165,.012),smoothstep(.06,.24,w)); c=mix(c,vec3(1.,.36,.035),smoothstep(.27,.44,w)); c=mix(c,vec3(1.,.62,.15),smoothstep(.52,.72,w)); c=mix(c,vec3(1.,.80,.36),smoothstep(.84,1.02,w));      // nach oben kühler, darum röter
  float hell=mix(1.1,3.7,smoothstep(.08,.95,w)); a*=mix(.35,1.,smoothstep(0.,.22,q.y+.12))*mix(1.,.72,smoothstep(.5,1.,q.y)); gl_FragColor=vec4(c*hell*a*(.35+.65*uKraft),a*.70); }`;
const FUNKEN = { ecken: `attribute vec4 los; uniform float uZeit,uKraft,uHoch; varying float vA; void main(){ float t=fract(uZeit*(.16+.20*los.x)+los.y); float an=step(los.z,uKraft*1.1); vec3 p=modelMatrix[3].xyz; float a=los.w*6.283+t*(2.+3.*los.x); p+=vec3(cos(a)*(.10+.42*t)+sin(uZeit*.7+los.y*9.)*.35*t*t,.25+t*(1.6+2.2*los.x),sin(a)*(.10+.42*t)+cos(uZeit*.6+los.y*7.)*.3*t*t);
  vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; vA=an*smoothstep(0.,.05,t)*pow(1.-t,1.4)*(.55+.45*sin(uZeit*18.+los.y*40.)); gl_PointSize=clamp(uHoch*.0125*(.6+.8*los.z)/max(-v.z,.2),1.5,14.); }`,
  punkte: `varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.25,d)*vA; if(a<.01) discard; gl_FragColor=vec4(mix(vec3(1.,.24,.03),vec3(1.,.68,.26),vA)*6.*a,0.); }` };
const RAUCH = { ecken: `attribute vec4 los; uniform float uZeit,uRauch; varying vec2 vQ; varying float vA,vL; void main(){ float t=fract(uZeit*.075+los.x); vQ=position.xy; vL=los.y*30.; vec3 m=modelMatrix[3].xyz+vec3(sin(uZeit*.35+los.y*6.)*.12+t*t*1.5+los.z*.2,.45+t*4.6,cos(uZeit*.3+los.z*6.)*.12*t+t*t*.5); float g=.24+1.25*t; vec4 v=viewMatrix*vec4(m,1.); float a=los.w*6.28+uZeit*.12; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy; v.xy+=q*g; gl_Position=projectionMatrix*v; vA=uRauch*smoothstep(0.,.14,t)*pow(1.-t,1.5); }`,
  punkte: `varying vec2 vQ; varying float vA,vL; uniform vec3 uNebel,uGlut; ${RAUSCH} void main(){ float d=length(vQ); float n=r2(vQ*2.6+vL)*.6+r2(vQ*5.3+vL*2.)*.4; float a=smoothstep(1.,.15,d+(n-.5)*.75)*vA; if(a<.004) discard; gl_FragColor=vec4((uNebel*1.12+uGlut)*a,a); }` };

/** Die Glut im Bohrloch: ein kleiner Kern, der von Dunkelrot nach Gelb geht, und ein weicher Schein. Etwas zur Kamera gerückt, damit sie nicht im Brett steckt */
const GLUT = { ecken: `varying vec2 vQ; uniform float uGlut; void main(){ vQ=position.xy; vec4 v=viewMatrix*vec4(modelMatrix[3].xyz,1.); v.xyz-=normalize(v.xyz)*.03; v.xy+=position.xy*(.045+.075*uGlut); gl_Position=projectionMatrix*v; }`,
  punkte: `varying vec2 vQ; uniform float uZeit,uGlut; ${RAUSCH} void main(){ float d=length(vQ*vec2(1.,1.25)), n=r2(vQ*7.+vec2(uZeit*.7,uZeit*1.1)), g=uGlut*(.86+.14*sin(uZeit*7.)); float kern=smoothstep(.34,.10,d+(n-.5)*.22), schein=pow(max(0.,1.-d),2.6);
  vec3 c=mix(vec3(1.,.075,.008),vec3(1.,.42,.09),g)*kern*(.5+5.5*g*g)*(.6+.8*n)+vec3(1.,.55,.20)*smoothstep(.20,.04,d)*g*g*5.+vec3(1.,.20,.03)*schein*(.10+.85*g*g); gl_FragColor=vec4(c,1.); }` };

export class Feuer {
  constructor(kunst, holz, kraut) {
    const G = this.gruppe = new THREE.Group(), N = kunst.netze; this.u = { uZeit: U.uZeit, uKraft: w(0), uMass: w(new THREE.Vector2(0.62, 1.55)), uHoch: w(900), uRauch: w(0), uNebel: U.uNebel, uGlut: w(new THREE.Color()) };
    const misch = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, side: THREE.DoubleSide };
    const quad = (zahl) => { const P = [], I = [], NR = []; for (let i = 0; i < zahl; i++) { P.push(-1, -0.06, 0, 1, -0.06, 0, 1, 1, 0, -1, 1, 0); NR.push(i, i, i, i); const o = i * 4; I.push(o, o + 1, o + 2, o, o + 2, o + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('nr', new THREE.Float32BufferAttribute(NR, 1)); g.setIndex(I); return g; };
    const dazu = (n, y = 0, folge = 60) => { n.position.y = y; n.frustumCulled = false; n.renderOrder = folge; G.add(n); return n; };
    this.flammen = dazu(new THREE.Mesh(quad(3), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: ZUR_KAMERA, fragmentShader: FLAMME, ...misch })), 0.07, 62);
    const los = (n) => new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (Math.sin(i * 127.1 + 311.7) * 43758.5453 % 1 + 1) % 1), 4);
    const fg = new THREE.BufferGeometry(), F = los(46); fg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(46 * 3), 3)); fg.setAttribute('los', new THREE.BufferAttribute(F.array, 4)); this.funken = dazu(new THREE.Points(fg, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: FUNKEN.ecken, fragmentShader: FUNKEN.punkte, ...misch })), 0.1, 63);
    const rg = new THREE.InstancedBufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); rg.setIndex([0, 1, 2, 0, 2, 3]); rg.setAttribute('los', los(9)); rg.instanceCount = 9; this.rauch = dazu(new THREE.Mesh(rg, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: RAUCH.ecken, fragmentShader: RAUCH.punkte, ...misch })), 0.1, 61);
    const teil = (n, mat, wo = G) => { const m = new THREE.Mesh(N[n], mat); m.castShadow = m.receiveShadow = true; wo.add(m); return m; };
    this.ring = teil('feuerstelle', holz); this.haufen = new THREE.Group(); this.werk = new THREE.Group(); G.add(this.haufen, this.werk); this.scheite = [60, 180, 300, 120, 240].map((g, i) => { const m = teil(`scheit${i % 3}`, holz, this.haufen), a = g * Math.PI / 180, von = new THREE.Vector3(Math.sin(a) * 0.44, 0.03, Math.cos(a) * 0.44), nach = new THREE.Vector3(-Math.sin(a) * 0.10, 0.52, -Math.cos(a) * 0.10); m.position.copy(von); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nach.sub(von).normalize()); return m; });
    this.zunder = teil('zunder', kraut); this.zunder.position.y = 0.05; this.brett = teil('feuerbrett', holz, this.werk); this.brett.position.set(-0.05, 0.06, 0.13); this.stab = teil('bohrstab', holz, this.werk); this.stab.position.set(0, 0.095, 0.16);
    this.glut = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vQ; void main(){ vQ=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 vQ; uniform float uZeit,uKraft; ${RAUSCH} void main(){ float n=r2(vQ*22.)*.6+r2(vQ*47.+uZeit*.25)*.4; float a=smoothstep(.34,.10,length(vQ))*smoothstep(.42,.72,n+.14*sin(uZeit*1.9+n*9.)); gl_FragColor=vec4(vec3(1.,.20,.025)*a*5.*uKraft,1.); }` })); this.glut.position.y = 0.105; this.glut.renderOrder = 59; G.add(this.glut);
    // Der rote Punkt beim Bohren
    this.funke = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { uZeit: U.uZeit, uGlut: w(0) }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: GLUT.ecken, fragmentShader: GLUT.punkte })); this.funke.frustumCulled = false; this.funke.renderOrder = 64; this.funke.position.set(0, 0.108, 0.168); this.werk.add(this.funke);
    const l = this.licht = new THREE.PointLight('#ffb36a', 0, 26, 1.7); l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.camera.near = 0.35; l.shadow.camera.far = 16; l.shadow.bias = -0.004; l.shadow.normalBias = 0.05; l.shadow.radius = 3; l.shadow.autoUpdate = false; G.add(l); this.kraft = 0;
  }
  /** Das Loch im Brett, dort wird gebohrt */
  loch(v = new THREE.Vector3()) { this.werk.updateWorldMatrix(true, false); return this.werk.localToWorld(v.set(0, 0.10, 0.165)); }
  /** Dreht Brett und Holz so, dass die Person in Richtung w freie Sicht auf das Loch hat. Die ersten drei Scheite stehen im Dreieck, darum genügt höchstens eine Sechsteldrehung */
  dreheZu(w, dt) { const W = this.werk.rotation, H = this.haufen.rotation, k = 1 - Math.exp(-7 * dt), kurz = (a, voll) => ((a % voll) + voll * 1.5) % voll - voll / 2; W.y = this.brett.visible ? W.y + kurz(w - W.y, 2 * Math.PI) * k : w; H.y += kurz(w - H.y, 2 * Math.PI / 3) * k; }
  /** o: { kraft 0…1, glut 0…1 (beim Bohren), holz 0…5, zunder, brett, bohrt, rauch, von: Richtung zur Person am Bohrstab } */
  stelle(zeit, o, dt = 1) {
    const k = this.kraft += ((o.kraft || 0) - this.kraft) * Math.min(1, dt * 1.6), u = this.u, f = 1 + 0.10 * Math.sin(zeit * 9.1) + 0.07 * Math.sin(zeit * 15.7 + 1) + 0.05 * Math.sin(zeit * 23.3 + 2); u.uKraft.value = k; u.uRauch.value = o.rauch ?? (k > 0.02 ? 0.16 : 0); u.uGlut.value.setRGB(0.30, 0.11, 0.03).multiplyScalar(k); if (o.von !== undefined) this.dreheZu(o.von, dt);
    this.licht.intensity = 27 * k * k * f + 0.4 * (o.glut || 0); this.licht.position.set(Math.sin(zeit * 7.3) * 0.035, 0.62 + 0.10 * k + Math.sin(zeit * 11) * 0.02, Math.cos(zeit * 6.1) * 0.035); this.licht.shadow.needsUpdate = k > 0.01; this.flammen.visible = this.funken.visible = k > 0.01; this.rauch.visible = u.uRauch.value > 0.005;
    this.scheite.forEach((s, i) => { s.visible = i < (o.holz ?? 0); }); this.zunder.visible = !!o.zunder; this.brett.visible = this.stab.visible = !!o.brett; const g = o.glut || 0; this.funke.visible = g > 0.02; this.funke.material.uniforms.uGlut.value = g; if (o.bohrt) this.stab.rotation.y = Math.sin(zeit * 20) * 2; return this.licht.intensity;
  }
}
