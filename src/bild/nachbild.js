// Fertigmachen: Lichtstrahlen im Nebel, Schein um Helles, Farbstimmung. Gerechnet wird in linearem Licht, erst ganz am Schluss entsteht das Bild.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HAND_TIEFE, U } from './stoff.js';
const HALTON = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
/** Jedes Bild wird um einen Bruchteil eines Bildpunkts verschoben, damit die Kanten über die Zeit glatt werden */
const VERSATZ = Array.from({ length: 16 }, (_, i) => [HALTON(i + 1, 2) - 0.5, HALTON(i + 1, 3) - 0.5]);
const AM_BALKEN = 1.1;      // Hält man den Balken, geht alles, was näher ist (Meter), mit dem Bild mit
const VOLL = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const pass = (uniforms, punkte) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VOLL, fragmentShader: `varying vec2 vUv;\n${punkte}`, depthTest: false, depthWrite: false }));

export class Nachbild {
  constructor(r) {
    this.r = r; this.an = { strahlen: true, schein: true, glatt: true }; const T = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.bild = T({ depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.bild.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.st = T(); this.st2 = T(); this.davor = T(); this.sch = [T(), T(), T(), T()]; this.sch2 = [T(), T(), T()]; this.alt = [T(), T()]; this.nr = 0; this.frisch = true; this.vor = new THREE.Matrix4();
    const w = (value) => ({ value });
    // Durch den Nebel laufen und an jedem Punkt nachsehen, ob die Sonne hinkommt
    this.strahl = pass({ tTiefe: w(null), uSchatten: w(null), uM0: w(new THREE.Matrix4()), uM1: w(new THREE.Matrix4()), uKaskade: w(new THREE.Vector4()), uInv: w(new THREE.Matrix4()), uBlick: w(new THREE.Vector3()), uAuge: U.uAuge, uSonne: U.uSonne, uFarbe: w(new THREE.Color()), uZeit: U.uZeit, uSenke: U.uSenke, uTalhoehe: U.uTalhoehe, uKorn: w(0) }, /* glsl */`
      uniform sampler2D tTiefe; uniform highp sampler2DShadow uSchatten; uniform mat4 uM0,uM1,uInv; uniform vec4 uKaskade; uniform vec3 uBlick,uAuge,uSonne,uFarbe; uniform float uZeit,uSenke,uTalhoehe,uKorn;
      float w3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float r3(vec3 x){ vec3 i=floor(x),f=x-i; f=f*f*(3.-2.*f); return mix(mix(mix(w3(i),w3(i+vec3(1,0,0)),f.x),mix(w3(i+vec3(0,1,0)),w3(i+vec3(1,1,0)),f.x),f.y),mix(mix(w3(i+vec3(0,0,1)),w3(i+vec3(1,0,1)),f.x),mix(w3(i+vec3(0,1,1)),w3(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){ float t=texture2D(tTiefe,vUv).r; vec4 q=uInv*vec4(vUv*2.-1.,t*2.-1.,1.); vec3 ziel=q.xyz/q.w, r=ziel-uAuge; float weit=min(length(r),uKaskade.y*.98); r=normalize(r);
        float n=fract(52.9829189*fract(dot(gl_FragCoord.xy+uKorn*5.588,vec2(.06711056,.00583715)))), s=0.; const int S=16;
        for(int i=0;i<S;i++){ float a=(float(i)+n)/float(S); a=a*a*.55+a*.45; vec3 p=uAuge+r*weit*a; float tief=dot(p-uAuge,uBlick); vec4 k=(tief<uKaskade.x?uM0:uM1)*vec4(p,1.); float l=texture(uSchatten,vec3(k.xy,k.z-.0006));
          float d=.35+1.1*exp(-max(p.y-uTalhoehe,-1.)*.24)*(.35+1.3*smoothstep(.25,.8,r3(p*vec3(.16,.30,.16)+vec3(uZeit*.05,-uZeit*.02,uZeit*.03)))); s+=l*d*(.55+.9*a); }
        float c=dot(r,uSonne), g=.72, phase=.14+(1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.115; gl_FragColor=vec4(uFarbe*s/float(S)*phase*weit*.022,1.); }`);
    this.weich = pass({ t: w(null), tTiefe: w(null), uP: w(new THREE.Vector2()), uNF: w(new THREE.Vector2(0.1, 400)) }, `uniform sampler2D t,tTiefe; uniform vec2 uP,uNF; float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
      void main(){ float d=lin(texture2D(tTiefe,vUv).r); vec3 s=vec3(0.); float g=0.; for(int i=-3;i<=3;i++){ vec2 u=vUv+uP*float(i); float e=lin(texture2D(tTiefe,u).r), k=exp(-float(i*i)*.12)/(1.+abs(e-d)*1.6/(1.+d*.12)); s+=texture2D(t,u).rgb*k; g+=k; } gl_FragColor=vec4(s/g,1.); }`);
    this.runter = pass({ t: w(null), uP: w(new THREE.Vector2()), uAb: w(0) }, `uniform sampler2D t; uniform vec2 uP; uniform float uAb; vec3 h(vec2 u){ vec3 c=min(texture2D(t,u).rgb,vec3(40.)); if(uAb>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uAb*.55,uAb*2.2,l); c/=1.+.12*l; } return c; }
      void main(){ gl_FragColor=vec4(h(vUv)*.25+(h(vUv+uP*vec2(1.,1.))+h(vUv+uP*vec2(-1.,1.))+h(vUv+uP*vec2(1.,-1.))+h(vUv+uP*vec2(-1.,-1.)))*.1875,1.); }`);
    this.rauf = pass({ t: w(null), tDazu: w(null), uP: w(new THREE.Vector2()) }, `uniform sampler2D t,tDazu; uniform vec2 uP; void main(){ vec3 c=vec3(0.); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++) c+=texture2D(t,vUv+uP*vec2(x,y)).rgb*(x==0?2.:1.)*(y==0?2.:1.)/16.; gl_FragColor=vec4(c*.72+texture2D(tDazu,vUv).rgb,1.); }`);
    // Glätten über die Zeit: Wo war dieser Punkt der Welt im letzten Bild? Das Alte gilt nur, soweit es zu den Nachbarn im neuen Bild passt.
    // Das Bild der Szene darf kleiner sein als das fertige: Die verschobenen Bildpunkte füllen die Lücken.
    this.glatt = pass({ tBild: w(null), tTiefe: w(null), tStrahl: w(null), tAlt: w(null), uInv: w(new THREE.Matrix4()), uVor: w(new THREE.Matrix4()), uKlein: w(new THREE.Vector2()), uGross: w(new THREE.Vector2()), uVersatz: w(new THREE.Vector2()), uFrisch: w(1), uFest: w(HAND_TIEFE) }, /* glsl */`
      uniform sampler2D tBild,tTiefe,tStrahl,tAlt; uniform mat4 uInv,uVor; uniform vec2 uKlein,uGross,uVersatz; uniform float uFrisch,uFest;
      vec3 eng(vec3 c){ c=max(c,0.); return c/(1.+max(c.r,max(c.g,c.b))); } vec3 weit(vec3 c){ return c/max(.004,1.-max(c.r,max(c.g,c.b))); }
      vec3 alt(vec2 uv){ vec2 p=uv*uGross, m=floor(p-.5)+.5, f=p-m, a=f*(-.5+f*(1.-.5*f)), b=1.+f*f*(-2.5+1.5*f), c=f*(.5+f*(2.-1.5*f)), d=f*f*(-.5+.5*f), bc=b+c; vec2 t0=(m-1.)/uGross, t3=(m+2.)/uGross, t=(m+c/bc)/uGross;
        vec4 s=vec4(texture2D(tAlt,vec2(t.x,t0.y)).rgb,1.)*(bc.x*a.y)+vec4(texture2D(tAlt,vec2(t0.x,t.y)).rgb,1.)*(a.x*bc.y)+vec4(texture2D(tAlt,t).rgb,1.)*(bc.x*bc.y)+vec4(texture2D(tAlt,vec2(t3.x,t.y)).rgb,1.)*(d.x*bc.y)+vec4(texture2D(tAlt,vec2(t.x,t3.y)).rgb,1.)*(bc.x*d.y); return max(s.rgb/s.a,0.); }
      void main(){ vec2 g=vUv*uKlein+uVersatz; ivec2 i=ivec2(floor(g)), ende=ivec2(uKlein)-1; vec2 ab=g-(vec2(i)+.5); vec3 m1=vec3(0.),m2=vec3(0.),neu=vec3(0.); float sg=0.,nah=1.; ivec2 wo=i; vec3 st=texture2D(tStrahl,vUv).rgb;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(i+ivec2(x,y),ivec2(0),ende); vec3 c=eng(texelFetch(tBild,q,0).rgb+st); vec2 o=ab-vec2(x,y); float k=exp(-dot(o,o)*2.2); neu+=c*k; sg+=k; m1+=c; m2+=c*c; if((x+y&1)==0){ float t=texelFetch(tTiefe,q,0).r; if(t<nah){ nah=t; wo=q; } } }      // Tiefe: Mitte und Ecken genügen
        neu/=sg; m1/=9.; vec3 s=sqrt(max(m2/9.-m1*m1,0.))*1.2+.002; vec2 hier=(vec2(wo)+.5-uVersatz)/uKlein; vec4 w=uInv*vec4(hier*2.-1.,nah*2.-1.,1.), v=uVor*vec4(w.xyz/w.w,1.); vec2 weg=v.xy/v.w*.5+.5-hier; if(nah<uFest) weg=vec2(0.); vec2 uv=vUv+weg;      // Die eigenen Hände gehen mit dem Bild mit
        float a=uFrisch>.5||v.w<=0.||uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.?1.:mix(.085,.20,smoothstep(.5,24.,length(weg*uGross))); if(a<1.){ vec3 h=eng(alt(uv)), d=h-m1, e=abs(d/s); float k=max(e.x,max(e.y,e.z)); if(k>1.) h=m1+d/k; neu=mix(h,neu,a*(uGross.x>uKlein.x*1.05?exp(-dot(ab,ab)*1.6)*1.3:1.)); }
        gl_FragColor=vec4(weit(neu),1.); }`);
    this.fertig = pass({ tBild: w(null), tDavor: w(null), uP: w(new THREE.Vector2()), uScharf: w(0.35), tSchein: w(null), uBelichtung: w(1), uSchein: w(0.5), uTief: w(new THREE.Color()), uStich: w(0.4), uKalt: w(0), uDunkel: w(0), uKorn: w(0), uSeite: w(1.6) }, /* glsl */`
      uniform sampler2D tBild,tSchein,tDavor; uniform vec2 uP; uniform float uScharf,uBelichtung,uSchein,uStich,uKalt,uDunkel,uKorn,uSeite; uniform vec3 uTief;
      vec3 kl(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); }
      void main(){ vec3 c=texture2D(tBild,vUv).rgb; { vec3 q=kl(c), a=kl(texture2D(tBild,vUv+vec2(uP.x,0.)).rgb), b=kl(texture2D(tBild,vUv-vec2(uP.x,0.)).rgb), d=kl(texture2D(tBild,vUv+vec2(0.,uP.y)).rgb), e=kl(texture2D(tBild,vUv-vec2(0.,uP.y)).rgb); vec3 lo=min(q,min(min(a,b),min(d,e))), hi=max(q,max(max(a,b),max(d,e))); q=clamp(q+(q-(a+b+d+e)*.25)*uScharf,lo,hi); c=q/max(.004,1.-max(q.r,max(q.g,q.b))); }
        vec4 vo=texture2D(tDavor,vUv); c=c*(1.-min(vo.a,1.))+vo.rgb; c+=texture2D(tSchein,vUv).rgb*uSchein; vec2 m=(vUv-.5)*vec2(min(uSeite,1.9)/1.6,1.); float rand=dot(m,m); c*=uBelichtung*(1.-.55*smoothstep(.12,.75,rand));
        // Weiche Schulter: Helles bleibt farbig, statt weiss auszubrennen
        float l=dot(c,vec3(.2126,.7152,.0722)); vec3 a=c*(1.+c/9.)/(1.+c), b=c*(1.+l/9.)/(1.+l); c=mix(b,a,.62); c=pow(clamp(c,0.,1.),vec3(1./2.2));      // Über 1 würde die Kontrastkurve unten kippen: eine blaue Sonne
        l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.10); c=mix(c,c*c*(3.-2.*c),.34);
        vec3 tief=pow(uTief,vec3(1./2.2)); float s=1.-smoothstep(0.,.42,l); c=mix(c,tief*(.35+l*2.1),uStich*s*.55); c+=tief*.10*uStich*(1.-l)*(1.-l); c=mix(c,c*vec3(1.035,1.,.955),smoothstep(.45,.95,l));
        c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(.78,.92,1.12),uKalt*(.35+.55*smoothstep(.05,.6,rand))); c=mix(c,vec3(.86,.93,1.),uKalt*uKalt*.55*smoothstep(.22,.62,rand)); c*=1.-uDunkel;
        float n=fract(sin(dot(gl_FragCoord.xy+uKorn,vec2(12.9898,78.233)))*43758.5453)-.5; gl_FragColor=vec4(c+n/170.,1.); }`);
  }
  /** b, h: fertiges Bild in Gerätepunkten. klein: wie viel davon die Szene selbst bekommt (0.5 … 1) */
  groesse(b, h, klein = 1) { if (b !== this.vb || h !== this.vh) this.frisch = true; this.alt.forEach((t) => t.setSize(b, h));      // Ändert sich nur klein, bleiben die alten Bilder gültig, dann sieht man den Wechsel nicht
    this.vb = b; this.vh = h; b = Math.max(2, Math.round(b * klein)); h = Math.max(2, Math.round(h * klein)); const g = (t, k) => t.setSize(Math.max(1, Math.round(b / k)), Math.max(1, Math.round(h / k))); this.bild.setSize(b, h); this.davor.setSize(b, h); g(this.st, 2); g(this.st2, 2); this.sch.forEach((t, i) => g(t, 2 << i)); this.sch2.forEach((t, i) => g(t, 2 << i)); this.b = b; this.h = h; }
  /** z: Werte vom Himmel. o: { kalt, dunkel, schein } */
  zeichne(szene, kamera, himmel, z, o = {}) {
    const r = this.r, q = (p, ziel) => { r.setRenderTarget(ziel); p.render(r); }, s = himmel.sonne.shadow, f = this.fertig.material.uniforms, gl = this.glatt.material.uniforms, [vx, vy] = VERSATZ[this.nr++ % 16], P = kamera.projectionMatrix.elements, p8 = P[8], p9 = P[9];
    if (o.neu) this.frisch = true; kamera.updateMatrixWorld(); const PV = new THREE.Matrix4().multiplyMatrices(kamera.projectionMatrix, kamera.matrixWorldInverse); U.uBildNr.value = this.nr % 64;
    if (this.an.glatt) { P[8] -= vx * 2 / this.b; P[9] -= vy * 2 / this.h; } r.setRenderTarget(this.bild); r.render(szene, kamera); P[8] = p8; P[9] = p9;
    if (this.an.strahlen && s.map && z.strahlen > 0.01) {
      const u = this.strahl.material.uniforms; u.tTiefe.value = this.bild.depthTexture; u.uSchatten.value = s.map.depthTexture; u.uM0.value.copy(s.getMatrix(0)); u.uM1.value.copy(s.getMatrix(1)); u.uKaskade.value.set(s._cascadeData[0].y, s._cascadeData[1].y, 0, 0); u.uInv.value.copy(kamera.matrixWorld).multiply(kamera.projectionMatrixInverse); kamera.getWorldDirection(u.uBlick.value);
      u.uKorn.value = this.nr % 8; u.uFarbe.value.setRGB(...z.licht).multiplyScalar(z.strahlen); q(this.strahl, this.st); const w = this.weich.material.uniforms; w.tTiefe.value = this.bild.depthTexture; w.uNF.value.set(kamera.near, kamera.far); w.t.value = this.st.texture; w.uP.value.set(2.2 / this.b * 1.3, 0); q(this.weich, this.st2); w.t.value = this.st2.texture; w.uP.value.set(0, 2.2 / this.h * 1.3); q(this.weich, this.st); 
    } else { r.setRenderTarget(this.st); r.clear(); }
    if (this.an.glatt) { this.alt.reverse(); gl.tBild.value = this.bild.texture; gl.tTiefe.value = this.bild.depthTexture; gl.tStrahl.value = this.st.texture; gl.tAlt.value = this.alt[1].texture; gl.uInv.value.copy(PV).invert(); gl.uVor.value.copy(this.vor); gl.uKlein.value.set(this.b, this.h); gl.uGross.value.set(this.vb, this.vh); gl.uVersatz.value.set(vx, vy); gl.uFrisch.value = this.frisch ? 1 : 0; gl.uFest.value = U.uHand.value < 1 ? HAND_TIEFE : 1 - kamera.near / AM_BALKEN; q(this.glatt, this.alt[0]); this.vor.copy(PV); this.frisch = false; }
    { const d = r.getClearAlpha(), alt = r.autoClear; r.setRenderTarget(this.davor); r.setClearColor(0x000000, 0); r.clear(); if (o.wetter) { const u = o.wetter.u; u.tTiefe.value = this.bild.depthTexture; u.uMass.value.set(this.b, this.h); u.uNF.value.set(kamera.near, kamera.far); u.uHoch.value = this.h / Math.tan(kamera.fov * Math.PI / 360) / 2; r.autoClear = false; r.render(o.wetter.szene, kamera); r.autoClear = alt; } r.setClearColor(0x000000, d); f.tDavor.value = this.davor.texture; }
    const klar = this.an.glatt ? this.alt[0] : this.bild; let von = klar; if (this.an.schein) this.sch.forEach((t, i) => { const u = this.runter.material.uniforms; u.t.value = von.texture; u.uP.value.set(0.5 / t.width, 0.5 / t.height); u.uAb.value = i ? 0 : 1.1; q(this.runter, t); von = t; });
    if (this.an.schein) for (let i = 2; i >= 0; i--) { const u = this.rauf.material.uniforms; u.t.value = von.texture; u.tDazu.value = this.sch[i].texture; u.uP.value.set(1 / von.width, 1 / von.height); q(this.rauf, this.sch2[i]); von = this.sch2[i]; }
    f.tBild.value = klar.texture; f.uP.value.set(1 / this.vb, 1 / this.vh); f.tSchein.value = von.texture; f.uBelichtung.value = z.belichtung; f.uSchein.value = this.an.schein ? o.schein ?? 0.16 : 0; f.uTief.value.setRGB(...z.tief); f.uStich.value = z.stich; f.uKalt.value = o.kalt || 0; f.uDunkel.value = o.dunkel || 0; f.uKorn.value = o.korn ?? (performance.now() % 1000); f.uSeite.value = this.b / this.h; q(this.fertig, null);
  }
}
