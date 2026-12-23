// Das gemeinsame Material: Kacheln mit Relief, Schatten in Fugen, Moos, Wind, Nässe, Licht durch Blätter, Nebel.
// Alles im Wald benutzt diese paar Shader, darum wirkt es aus einem Guss.
import * as THREE from 'three';

const w = (value) => ({ value });
/** Gemeinsame Werte. Farben sind lineares Licht. uKarte: Boden von oben (rot Erde, grün Moos, blau Fels, alpha wie offen der Himmel ist) */
export const U = {
  uZeit: w(0), uWind: w(0.6), uAuge: w(new THREE.Vector3()), uSonne: w(new THREE.Vector3(0, 1, 0)), uNebel: w(new THREE.Color()), uNebelSonne: w(new THREE.Color()), uDichte: w(0.02), uSenke: w(0), uTalhoehe: w(0),
  uNass: w(0), uHimmelOben: w(new THREE.Color()), uDach: w(new THREE.Vector4(0, 0, -99, 0)), uKarte: w(null), uWeite: w(110), kFarbe: w(null), kRelief: w(null), uSicht: w(new THREE.Vector2(24, 30)), uBildNr: w(0),
};
/** Weiche Schatten: Von threes Text bleiben die Beschreibungen, gefragt wird sparsamer. Drei Punkte auf einer Scheibe, die in jedem Bildpunkt und jedem Bild anders gedreht ist.
 *  Das Glätten über die Zeit macht daraus einen ruhigen Rand. Zwischen naher und weiter Karte entscheidet das Korn, statt beide zu fragen. FERN: ein Punkt genügt */
const [BESCHREIBUNG, REST] = THREE.ShaderChunk.shadowmap_pars_fragment.split(/#if defined\( SHADOWMAP_TYPE_PCF \)\s*(?:\/\/[^\n]*\s*)?float interleavedGradientNoise/);
if (!REST) console.warn('Schatten: three hat sich geändert, SCHATTEN in stoff.js prüfen');
export const SCHATTEN = /* glsl */`uniform float uBildNr;
${BESCHREIBUNG}
#if defined( SHADOWMAP_TYPE_PCF )
float korn(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy+uBildNr*5.588238,vec2(.06711056,.00583715)))); }
#if NUM_SUN_LIGHT_SHADOWS > 0
float getSunShadow(sampler2DShadow karte,SunLightShadow s,int nr){
  float tief=vSunShadowWorldPosition.w, n=korn(); vec4 nah=sunShadowCascade[0], fern=sunShadowCascade[1]; if(tief>=fern.y) return 1.;
  bool weit=tief>mix(nah.z,nah.y,n); vec4 p=vec4(vSunShadowWorldPosition.xyz+vSunShadowWorldNormal*s.shadowNormalBias,1.); vec3 k=(weit?sunShadowMatrix[1]*p:sunShadowMatrix[0]*p).xyz; k.z+=s.shadowBias;
  if(k.x<0.||k.y<0.||k.x>1.||k.y>1.||k.z>1.) return 1.; float w=n*6.2831853, l; vec2 c=vec2(cos(w),sin(w))*s.shadowRadius/s.shadowMapSize, d=vec2(-c.y,c.x);
  #ifdef FERN
    l=texture(karte,vec3(k.xy+c*.6,k.z));
  #else
    l=(texture(karte,vec3(k.xy+c*.4082,k.z))+texture(karte,vec3(k.xy-c*.5214+d*.4776,k.z))+texture(karte,vec3(k.xy+c*.0799-d*.9095,k.z)))*.33333;
  #endif
  if(weit) l=mix(l,1.,smoothstep(fern.z,fern.y,tief)); return mix(1.,l,s.shadowIntensity); }
#endif
#if NUM_POINT_LIGHT_SHADOWS > 0
// Das Feuer: sechs Bilder rundum. Die Tiefe zählt entlang der Achse jeder Seite, darum das grösste der drei Masse
float getPointShadow(samplerCubeShadow karte,vec2 mass,float staerke,float bias,float radius,vec4 ort,float von,float bis){
  vec3 v=ort.xyz, b=abs(v); float z=max(max(b.x,b.y),b.z); if(z>bis||z<von) return 1.; float d=length(v), A=bis/(bis-von)+bias, B=-von*bis/((bis-von)*d), w=korn()*6.2831853, l; v/=d;
  vec3 t=normalize(cross(v,b.x>b.z?vec3(0.,1.,0.):vec3(1.,0.,0.))), u=cross(v,t), c=(t*cos(w)+u*sin(w))*radius/mass.x, e=(u*cos(w)-t*sin(w))*radius/mass.x, q=v+c*.4082; b=abs(q); l=texture(karte,vec4(q,A+B/max(max(b.x,b.y),b.z)));
  #ifndef FERN
    q=v-c*.5214+e*.4776; b=abs(q); l+=texture(karte,vec4(q,A+B/max(max(b.x,b.y),b.z))); q=v+c*.0799-e*.9095; b=abs(q); l+=texture(karte,vec4(q,A+B/max(max(b.x,b.y),b.z))); l*=.33333;
  #endif
  return mix(1.,l,staerke); }
#endif
#endif
#endif`;
/** Was sich vom Licht abwendet, fragt seinen Schatten gar nicht erst ab. Blätter schon, sie lassen die Sonne durch. Brennt kein Feuer, fällt sein Licht ganz weg */
const LICHT = THREE.ShaderChunk.lights_fragment_begin.replace(/(pointLight = pointLights\[ i \];)([\s\S]*?RE_Direct\([^;]*;)/, '$1 if(pointLight.color.r>.001){ $2 }').replace(/directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getPointShadow)/, 'if(dot(geometryNormal,directLight.direction)<=0.) directLight.color=vec3(0.); else directLight.color *= $1').replace(/directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getSunShadow)/, 'if(durch<=.01&&dot(geometryNormal,directLight.direction)<=0.) directLight.color=vec3(0.); else directLight.color *= $1');
if (LICHT.split('directLight.color=vec3(0.)').length !== 3 || !LICHT.includes('pointLight.color.r>.001')) console.warn('Licht: three hat sich geändert, LICHT in stoff.js prüfen');
/** Dasselbe für die Leute: Bei Haut und Haar läuft das Licht ein Stück um die Rundung herum, und der Rand der Schatten wird rötlich */
const LEUTELICHT = LICHT.replaceAll('dot(geometryNormal,directLight.direction)<=0.', 'dot(lGlatt,directLight.direction)<=-lWeit').replace(/directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? get(?:Point|Sun)Shadow\([^;]*?\) : 1\.0);/g, 'directLight.color *= randrot($1);');
if (LEUTELICHT.split('randrot(').length !== 3) console.warn('Licht: three hat sich geändert, LEUTELICHT in stoff.js prüfen');

/** Nebel: dünn in der Weite, dichter in Senken. Zur Sonne hin leuchtet er */
export const NEBEL = /* glsl */`
uniform vec3 uNebel, uNebelSonne, uSonne; uniform float uDichte, uSenke, uTalhoehe;
vec3 dunst(vec3 r){ float s=max(dot(normalize(vec3(r.x,r.y*.55,r.z)),normalize(vec3(uSonne.x,uSonne.y*.55,uSonne.z))),0.); float q=s*s, a=q*q; return mix(uNebel,uNebelSonne,.74*a*a*s+.12*q); }
float truebe(vec3 von,vec3 bis){ float d=distance(von,bis); d=d<62.?d:62.+(d-62.)*.24;      // Weit weg nimmt der Nebel langsamer zu, sonst gäbe es keine Berge
  float a=max(von.y-uTalhoehe,-1.8)*.30,b=max(bis.y-uTalhoehe,-1.8)*.30,t=abs(b-a)<.02?exp(-a):(exp(-a)-exp(-b))/(b-a); d=max(0.,d-3.); float n=d*uDichte; return 1.-exp(-n*sqrt(sqrt(n))-uSenke*d*t); }`;
const WIND = /* glsl */`
uniform float uZeit, uWind; uniform vec3 uAuge; uniform vec2 uSicht;
vec3 windig(vec3 p, vec3 wurzel, float weich){
  float boe=.35+.65*smoothstep(-.3,1.,sin(uZeit*.42+wurzel.x*.07+wurzel.z*.05)*.7+sin(uZeit*.23-wurzel.x*.03)*.4);
  float a=uZeit*1.5+wurzel.x*.5+wurzel.z*.37; vec3 b=vec3(sin(a)*.55+.35,0.,cos(a*.81+1.)*.4);
  float c=uZeit*4.6+p.x*2.1+p.z*1.7+p.y*1.3; b+=vec3(sin(c),sin(c*1.27+2.)*.8,cos(c*.9))*.22;
  float k=weich*boe*uWind; b.y-=k*.25; return b*k*.34; }`;

const VOR_ECKEN = /* glsl */`
attribute vec4 ton; attribute vec4 art; varying vec3 vWelt; varying vec2 vKachel; varying vec4 vTon; varying float vDurch; flat varying float vLage; varying vec4 vDunst;${WIND}${NEBEL}
#ifdef BILD
  flat varying float vArt; varying float vDuenn;
#endif`;
/** Ort in der Welt samt Wind. Derselbe Text steht im Schattenmaterial, sonst passen Ding und Schatten nicht zusammen */
const ORT = /* glsl */`
vec4 welt=vec4(transformed,1.);
#ifdef USE_INSTANCING
  welt=instanceMatrix*welt; vec3 wurzel=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;
#else
  vec3 wurzel=modelMatrix[3].xyz;
#endif
welt=modelMatrix*welt;
#ifdef SCHWINDET
  welt.xyz=mix(welt.xyz,wurzel-vec3(0.,.1,0.),smoothstep(uSicht.x,uSicht.y,distance(wurzel.xz,uAuge.xz)));
#endif
#ifdef WIND_AN
  welt.xyz+=windig(welt.xyz,wurzel,art.z/255.);
#endif
#ifdef WEICHT
  { // Farn, Gras und Sträucher neigen sich als Ganzes vom eigenen Körper weg, wenn man durchgeht
    vec2 d=wurzel.xz-uAuge.xz; float r=length(d), h=uAuge.y-wurzel.y, k=art.z/255.*smoothstep(1.05,.25,r)*smoothstep(-.2,.3,h)*smoothstep(2.6,2.1,h); welt.xz+=d/max(r,.05)*k; welt.y-=k*.45; }
#endif
vec4 mvPosition=viewMatrix*welt; gl_Position=projectionMatrix*mvPosition;`;

const KACHELN = /* glsl */`
uniform highp sampler2DArray kFarbe, kRelief; uniform sampler2D uKarte; uniform float uWeite, uNass; uniform vec3 uHimmelOben, uAuge; uniform vec4 uDach;
vec3 relief(vec2 p,float l){ return texture(kRelief,vec3(p,l)).rgb; }
vec3 farbeK(vec2 p,float l){ return texture(kFarbe,vec3(p,l)).rgb; }
vec3 kippe(vec3 r){ vec2 n=(r.rg*255.-127.5)/127.5; return vec3(n.x,-n.y,sqrt(max(.02,1.-dot(n,n)))); }
mat3 rahmen3(vec3 p,vec3 n,vec2 uv){ vec3 a=dFdx(p),b=dFdy(p); vec2 s=dFdx(uv),t=dFdy(uv); vec3 q=cross(b,n),r=cross(n,a),T=q*s.x+r*t.x,B=q*s.y+r*t.y; float d=max(dot(T,T),dot(B,B)); d=d<1e-18?0.:inversesqrt(d); return mat3(T*d,B*d,n); }`;

/** Nach dem Licht: Schatten der Fugen, dunkler Wald, Licht durch Blätter und Tuch. Bei Haut wird es in den Falten nicht grau, sondern rot */
const NACH_LICHT = /* glsl */`
#ifdef BILD
  vec3 falten=mix(vec3(schattig),pow(vec3(schattig),vec3(.55,.85,1.)),lHaut);
#else
  #define falten schattig
#endif
float offen=texture2D(uKarte,vWelt.xz/uWeite+.5).a; offen=mix(offen,1.,smoothstep(3.,15.,vWelt.y));
reflectedLight.indirectDiffuse*=falten*((.34+.66*offen)*mix(vec3(1.),vec3(1.55,1.04,.52),smoothstep(.86,.94,durch)));      // Zelttuch: Das Himmelslicht kommt durch den Stoff und wird warm
reflectedLight.directDiffuse*=.5+.5*falten;
#ifdef BILD
  reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(1.16,.97,.84),lHaut);      // auch im Schatten bleibt Haut warm
#endif
#if NUM_SUN_LIGHTS > 0
  if(durch>.01){ float hinten=max(0.,-dot(normal,directLight.direction)),gegen=pow(max(0.,dot(-geometryViewDir,directLight.direction)),4.);
    reflectedLight.directDiffuse+=pow(max(material.diffuseColor,0.),vec3(.82))*vec3(1.12,1.,.62)*directLight.color*RECIPROCAL_PI*durch*(.62*hinten+.55*gegen)*(.35+.65*schattig); }
#endif`;
/** Nässe: dunkler und mit Glanz vom Himmel und von der Sonne */
const NASS = /* glsl */`
if(nass>.01){ vec3 v=geometryViewDir, hoch=viewMatrix[1].xyz; float nv=dot(normal,v), f=1.-max(nv,0.); f*=f; f=.03+.6*f*f;      // Vom gespiegelten Blick zählt nur, wie steil er nach oben geht
  outgoingLight+=uHimmelOben*(f*nass*glanz*clamp((2.*nv*dot(normal,hoch)-dot(v,hoch))*.8+.35,0.,1.)*schattig*(.3+.7*offen));
  #if NUM_SUN_LIGHTS > 0
    outgoingLight+=directLight.color*nass*glanz*.35*pow(max(dot(normal,normalize(v+directLight.direction)),0.),60.);
  #endif
}`;
/** Feuerstein (Lage 11) glänzt wie Glas, siehe glas bei stoff(): Himmel zwischen den Wipfeln, Sonne, und nachts das Feuer */
const GLAS = /* glsl */`
if(vLage==11.){ vec3 v=geometryViewDir, r=inverseTransformDirection(reflect(-v,normal),viewMatrix); float f=.045+.55*pow(1.-max(dot(normal,v),0.),5.), himmel=smoothstep(.15,.75,r.y+.12*sin(r.x*11.)*sin(r.z*9.));
  vec3 spiegel=mix(uNebel*.30,uHimmelOben,himmel); outgoingLight+=mix(vec3(dot(spiegel,vec3(.333))),spiegel,.55)*f*1.3*schattig*(.35+.65*offen);
  #if NUM_SUN_LIGHTS > 0
    outgoingLight+=directLight.color*.14*pow(max(dot(normal,normalize(v+directLight.direction)),0.),130.);
  #endif
  #if NUM_POINT_LIGHTS > 0
    for(int i=0;i<NUM_POINT_LIGHTS;i++){ vec3 l=pointLights[i].position-geometryPosition; float d=length(l); outgoingLight+=pointLights[i].color*getDistanceAttenuation(d,pointLights[i].distance,pointLights[i].decay)*.35*pow(max(dot(normal,normalize(v+l/d)),0.),45.); }
  #endif
}`;
/** Die Leute: Haut, Haar, Stoff, Leder und Messing, alles in einem Farbteil. Woraus eine Stelle ist, steht in art.z (ART in kunst/leute.py), wie glatt sie ist, im vierten Wert ihrer Farbe.
 *  Haut: Licht dringt ein und kommt daneben wieder heraus, rotes am weitesten. Darum ist der Übergang zum Schatten weich und warm, kleine Unebenheiten verschwimmen im Roten, und dünne Stellen (Ohren, Nasenflügel, Finger) leuchten im Gegenlicht.
 *  Dazu ein echter Glanzpunkt von Sonne und Feuer (GGX) und der gespiegelte Himmel. Alles nur gerechnet, ohne ein einziges Bild mehr zu lesen */
const LEUTE = /* glsl */`
varying vec3 vViewPosition; struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
vec3 lGlatt=vec3(0.,0.,1.), lGrund=vec3(.04), lGlanz=vec3(0.); float lHaut=0., lWeit=0., lDuenn=0., lRau=.9;
vec3 randrot(float s){ return mix(vec3(s),vec3(sqrt(s),s,s*(.6+.4*s)),lHaut*.7); }
void RE_Direct_Leute(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in LambertMaterial material,inout ReflectedLight reflectedLight){
  vec3 l=directLight.direction, c=directLight.color*RECIPROCAL_PI; float n=dot(geometryNormal,l), g=dot(lGlatt,l);
  vec3 w=vec3(1.,.40,.22)*lWeit, d=mix(vec3(n),mix(vec3(n),vec3(g),vec3(.75,.40,.15)),lHaut), hell=max(d+w,0.)/(1.+w); hell+=vec3(1.,.26,.10)*(lDuenn*(.34*max(0.,.25-g)+.36*pow(max(0.,-dot(geometryViewDir,l)),3.)));
  reflectedLight.directDiffuse+=c*hell*material.diffuseColor;
  if(n>0.){ vec3 h=normalize(l+geometryViewDir); float nh=max(dot(geometryNormal,h),0.), lh=max(dot(l,h),0.), a=lRau*lRau*lRau*lRau, q=nh*nh*(a-1.)+1.; lGlanz+=c*lGrund*(n*a/(q*q*max(.1,lh*lh)*(lRau*4.+2.))); } }
void RE_IndirectDiffuse_Lambert(const in vec3 irradiance,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in LambertMaterial material,inout ReflectedLight reflectedLight){ reflectedLight.indirectDiffuse+=irradiance*BRDF_Lambert(material.diffuseColor); }
#define RE_Direct RE_Direct_Leute
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;
/** Vor dem Licht: Aus Art und Glätte werden die Werte für LEUTE. Haut bleibt matt, sonst sieht sie eingeölt aus. Augen (kb.a ist 1) sind nass und lassen kein Licht durch */
const LEUTE_VOR = /* glsl */`
#ifdef PERSON
  float haut=km.x, strang=km.y, blank=0., stoffig=max(0.,1.-km.x-km.y)*step(glatt,.24);
#else
  float haut=step(.5,vArt)*step(vArt,1.5)*(1.-kb.a), strang=step(1.5,vArt)*step(vArt,2.5), blank=step(3.5,vArt), stoffig=step(vArt,.5);
#endif
lHaut=haut; lWeit=.40*haut+.16*strang; lDuenn=vDuenn*haut; lGlatt=glatteNormale; lRau=max(.2,.95-mix(.78,.34,haut)*glatt); lGrund=mix(vec3(.034-.012*haut),diffuseColor.rgb*.95,blank); diffuseColor.rgb*=1.-.75*blank;
`;
/** Nach dem Licht: der Glanz, der gespiegelte Himmel und auf Stoff ein feiner heller Flaum am Rand. Unten spiegelt sich der dunkle Wald */
const LEUTE_NACH = /* glsl */`
{ vec3 v=geometryViewDir, r=inverseTransformDirection(reflect(-v,normal),viewMatrix); float nv=clamp(dot(normal,v),0.,1.), b=.12+.75*lRau; vec4 k=lRau*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(k.x*k.x,exp2(-9.28*nv))*k.x+k.y;
  vec3 spiegel=mix(uNebel*.30,uHimmelOben,smoothstep(-b,b,r.y-.12))*(schattig*(.30+.70*offen)); outgoingLight+=lGlanz*(.35+.65*schattig)+spiegel*(lGrund*(k.z-1.04*a)+max(0.,k.w+1.04*a))+spiegel*material.diffuseColor*(stoffig*.8*pow(1.-nv,3.)); }`;
/** Alles, was aus der Werkstatt kommt.
 *  wind: biegt sich. weicht: macht Platz, wenn man durchgeht. schwindet: verschwindet in der Ferne. loest: Nadeln direkt vor dem Auge werden durchscheinend. moos: Moos wächst obenauf. hand: gehört zu den eigenen Händen und liegt immer vor der Welt (Tiefe unter HAND_TIEFE, daran erkennt sie das Glätten).
 *  Je weniger verschiedene Farbteile daraus entstehen, desto kürzer lädt der erste Besuch: Der Treiber übersetzt jeden einzeln, gleiche nur einmal. Darum ist alles, was geht, ein Wert statt Text.
 *  vor: um so viele Meter näher zur Kamera sortiert, für Kerben im Stamm. blatt: von beiden Seiten gleich hell. gross: Stein und Moos behalten ihre Körnung, wenn das Ding grösser skaliert ist. glanz: Nässe. fern: für Dinge, die nie nah sind, ohne Relief. glas: für alles mit Feuerstein daran. Nur dort, denn schon der Text im Shader macht jeden Bildpunkt teurer.
 *  bild: fertig gemalte Bilder statt Kacheln, für die Figuren (Aufbau siehe kacheln() in kunst.js) */
export const HAND_TIEFE = 0.3;
export function stoff({ wind = false, weicht = false, schwindet = false, loest = false, moos = false, hand = false, vor = 0, blatt = false, gross = false, glanz = 0.5, leuchtet = null, fern = false, glas = false, bild = false, person = null } = {}) {
  const m = new THREE.MeshLambertMaterial({ side: blatt ? THREE.DoubleSide : THREE.FrontSide }); m.fog = false;
  m.defines = { ...(wind && { WIND_AN: 1 }), ...(weicht && { WEICHT: 1 }), ...(schwindet && { SCHWINDET: 1 }), ...(loest && { LOEST: 1 }), ...(moos && { MOOS: 1 }), ...(hand && { HAND: 1 }), ...(vor && { VOR: vor.toFixed(3) }), ...(blatt && { BLATT: 1 }), ...(gross && { GROSS: 1 }), ...(fern && { FERN: 1 }), ...(bild && { BILD: 1 }), ...(person && { PERSON: 1 }) };
  m.userData.eigen = { uLeuchtet: w(leuchtet || new THREE.Color(0, 0, 0)), uGlanz: w(glanz), ...(person && Object.fromEntries(Object.entries(person).map(([k, x]) => [k, w(x)]))) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, m.userData.eigen);
    s.vertexShader = s.vertexShader.replace('#include <color_pars_vertex>', '').replace('#include <color_vertex>', '').replace('#include <common>', `#include <common>\n${VOR_ECKEN}`).replace('#include <project_vertex>', `${ORT}
      vWelt=welt.xyz; vLage=art.x; vDurch=art.y/252.; vTon=vec4(pow(ton.rgb*2.,vec3(2.2)),ton.a); vKachel=uv; vDunst=vec4(dunst(normalize(vWelt-uAuge)),truebe(uAuge,vWelt));      // Der Nebel ändert sich so sanft, dass er je Ecke genügt
      #ifdef BILD
        vArt=floor(art.z/32.); vDuenn=art.z/31.-vArt*32./31.;
      #endif
      #ifdef USE_INSTANCING_COLOR
        vTon.rgb*=instanceColor;      // Die Farbe des einzelnen Stücks. Hier statt je Bildpunkt, dann haben Schwärme und Einzelnes denselben Farbteil
      #endif
      #if defined(GROSS) && defined(USE_INSTANCING)
        if(art.x==1.||art.x==3.) vKachel*=length(instanceMatrix[0].xyz);
      #endif
      #ifdef HAND
        gl_Position.z=gl_Position.w*(-1.+(gl_Position.z/gl_Position.w+1.)*${HAND_TIEFE.toFixed(2)});
      #endif
      #ifdef VOR
        { vec4 v=projectionMatrix*vec4(mvPosition.xy,mvPosition.z+float(VOR),1.); gl_Position.z=v.z/v.w*gl_Position.w; }
      #endif`).replace('#include <worldpos_vertex>', `vec4 worldPosition=welt;
      #ifdef VOR
        worldPosition.xyz+=mat3(modelMatrix)*vec3(0.,0.,1.25);      // Eine Kerbe liegt im Stamm und wäre immer im Schatten: Ob Licht hineinfällt, entscheidet sich aussen vor der Rinde
      #endif
      #ifdef BILD
        worldPosition.xyz+=uSonne*(.03*vDuenn);      // Ein Ohr steht sich selbst im Licht. Es soll aber durchscheinen
      #endif`);
    if (bild) s.vertexShader = s.vertexShader.replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>
#if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 0
  for(int i=0;i<NUM_POINT_LIGHT_SHADOWS;i++) vPointShadowCoord[i].xyz*=1.-min(.5,.03*vDuenn/max(.05,length(vPointShadowCoord[i].xyz)));
#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', SCHATTEN).replace('#include <common>', `#include <common>\nvarying vec3 vWelt; varying vec2 vKachel; varying vec4 vTon; varying float vDurch; flat varying float vLage; varying vec4 vDunst; uniform vec3 uLeuchtet, uNebel; uniform float uGlanz;\n${bild ? 'flat varying float vArt; varying float vDuenn;\n' : ''}${person ? 'uniform sampler2D pFarbe, pRelief, pMaske; uniform vec3 uTon[4]; uniform float uLid;\n' : ''}${KACHELN}`).replace('#include <color_pars_fragment>', '').replace('#include <color_fragment>', '')
      .replace('#include <map_fragment>', `
        #ifdef PERSON
          vec4 kb=texture2D(pRelief,vKachel), kc=texture2D(pFarbe,vKachel), km=texture2D(pMaske,vKachel); vec3 kr=kb.rgb; float schattig=kb.b, glatt=kc.a;      // Was Haut, Haar, Tuch und Kittel ist, steht im Bild
          diffuseColor.rgb*=kc.rgb*(max(0.,1.-dot(km,vec4(1.)))+km.x*uTon[0]+km.y*uTon[1]+km.z*uTon[2]+km.w*uTon[3]);
          if(uLid>.02&&kb.a>.1){ float p=(1.-kb.a)*1.25, wo=smoothstep(.66,.84,glatt), zu=wo*smoothstep(uLid+.03,uLid-.05,p); diffuseColor.rgb=mix(diffuseColor.rgb,uTon[0]*mix(.15,.215,smoothstep(.0,.35,p)),zu)*(1.-.8*wo*smoothstep(.17,.03,abs(p-uLid+.03))); km=mix(km,vec4(1.,0.,0.,0.),zu); kr.rg=mix(kr.rg,vec2(.5),zu); glatt=mix(glatt,.42,zu); }      // Das Lid kommt herunter: In kb.a steht, ab wann es eine Stelle deckt. Augen und Wimpern erkennt man daran, wie glatt sie sind
        #elif defined(BILD)
          vec4 kb=texture(kRelief,vec3(vKachel,vLage)), kc=texture(kFarbe,vec3(vKachel,vLage)); vec3 kr=kb.rgb; float schattig=kb.b, glatt=kc.a; diffuseColor.rgb*=kc.rgb*mix(max(vTon.rgb,0.),vec3(1.),kb.a);
        #else
          #ifndef FERN
            vec3 kr=relief(vKachel,vLage);
          #endif
          float schattig=clamp(vTon.a,0.,1.); diffuseColor.rgb*=farbeK(vKachel,vLage)*max(vTon.rgb,0.);
        #endif
        float durch=clamp(vDurch,0.,1.), glanz=uGlanz; vec3 kd=vec3(.5);
        #if !defined(HAND) && !defined(FERN) && !defined(BILD)
          // Aus der Nähe kommt dieselbe Kachel nochmals fein darüber, sonst wäre sie dort verschwommen. Stoff, Fell und Schnittflächen (6, 8, 10) sind schon fein genug
          float abstand=distance(vWelt,uAuge);
          #ifdef LOEST
            if(vLage==5.&&fract(52.9829189*fract(dot(gl_FragCoord.xy+uBildNr*5.588238,vec2(.06711056,.00583715))))>smoothstep(.40,1.30,abstand)) discard;      // Das Korn wechselt mit jedem Bild, das Glätten macht daraus einen weichen Schleier
          #endif
          float nah=smoothstep(2.8,.7,abstand)*((vLage==6.||vLage==8.||vLage==10.)?0.:1.), ganz=smoothstep(1.,.4,abstand)*nah; vec2 kx=dFdx(vKachel)*4.7, ky=dFdy(vKachel)*4.7;
          if(nah>.01){ kd=mix(kd,textureGrad(kRelief,vec3(vKachel*4.7+.31,vLage),kx,ky).rgb,nah); diffuseColor.rgb*=1.+(kd.b-.5)*.62; }
          if(ganz>.01){ vec3 q=textureGrad(kRelief,vec3(vKachel*19.7+.77,vLage),kx*4.19,ky*4.19).rgb; kd.rg+=(q.rg-.5)*1.1*ganz; diffuseColor.rgb*=1.+(q.b-.5)*.85*ganz; }
        #endif`)
      .replace('#include <normal_fragment_begin>', `
        #ifdef BLATT
          vec3 normal=normalize(vNormal); float faceDirection=1.;
        #else
          #include <normal_fragment_begin>
        #endif`)
      .replace('#include <normal_fragment_maps>', `
        vec3 glatteNormale=normal;
        #ifndef FERN
          { vec3 k=kippe(kr); k.xy+=(kd.rg-.5)*vec2(1.3,-1.3); normal=normalize(rahmen3(-vViewPosition,normal,vKachel)*k); }
        #endif
        #ifdef MOOS
          { vec3 nw=inverseTransformDirection(glatteNormale,viewMatrix); vec2 p=vWelt.xz*.667; vec3 rm=relief(p,1.); float fleck=relief(vWelt.xz*.13+vWelt.y*.07,1.).b;
            float a=smoothstep(.02,.16,nw.y-.74+(rm.b-.5)*.34+(fleck-.5)*.5); if(a>.01){ diffuseColor.rgb=mix(diffuseColor.rgb,farbeK(p,1.)*(.72+.35*a),a); vec3 q=kippe(rm); normal=normalize(mix(normal,normalize(glatteNormale+mat3(viewMatrix)*vec3(q.x,0.,q.y)*.9),a)); glanz*=1.-.7*a; } }
        #endif
        float nass=uNass*(1.-smoothstep(uDach.w+.3,uDach.w-.3,length(vWelt.xz-uDach.xy))*step(vWelt.y,uDach.z)); diffuseColor.rgb*=1.-.42*nass*glanz; totalEmissiveRadiance+=uLeuchtet*vTon.rgb;${bild ? LEUTE_VOR : ''}`)
      .replace('#include <lights_lambert_pars_fragment>', bild ? LEUTE : '#include <lights_lambert_pars_fragment>').replace('#include <lights_fragment_begin>', bild ? LEUTELICHT : LICHT).replace('#include <aomap_fragment>', NACH_LICHT)
      .replace('#include <opaque_fragment>', `${NASS}\n${glas ? GLAS : ''}${bild ? LEUTE_NACH : ''}\n#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb=mix(gl_FragColor.rgb,vDunst.rgb,vDunst.a);');
  };
  m.customProgramCacheKey = () => ['stoff', JSON.stringify(m.defines), glas].join();
  return m;
}
/** Material für den Schattenwurf: biegt und verschwindet genauso */
export function schattenstoff({ wind = false, weicht = false, schwindet = false } = {}) {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); m.defines = { ...(m.defines || {}), ...(wind && { WIND_AN: 1 }), ...(weicht && { WEICHT: 1 }), ...(schwindet && { SCHWINDET: 1 }) };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 art;${WIND}`).replace('#include <project_vertex>', ORT); };
  m.customProgramCacheKey = () => ['schatten', wind, weicht, schwindet].join(); return m;
}

/** Der Boden: Waldboden, Moos, Erde und Fels gehen nach ihrer Höhe ineinander über, wie in echt: Das Moos wächst in die Fugen der Erde */
export function bodenstoff() {
  const m = new THREE.MeshLambertMaterial(); m.fog = false;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWelt;').replace('#include <project_vertex>', 'vec4 welt=modelMatrix*vec4(transformed,1.); vWelt=welt.xyz; vec4 mvPosition=viewMatrix*welt; gl_Position=projectionMatrix*mvPosition;').replace('#include <worldpos_vertex>', 'vec4 worldPosition=welt;');
    s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', SCHATTEN).replace('#include <common>', `#include <common>\nvarying vec3 vWelt;\n${KACHELN}\n${NEBEL}`)
      .replace('#include <map_fragment>', `
        vec2 p=vWelt.xz; vec4 k=texture2D(uKarte,p/uWeite+.5); float weit=smoothstep(10.,45.,distance(vWelt,uAuge));
        vec3 gr=relief(p*.045,2.), gm=relief(p*.071+.3,1.); float gross=gr.b*.6+gm.b*.4;      // grosse Flecken, damit man die Wiederholung nicht sieht
        vec3 an=abs(inverseTransformDirection(normalize(vNormal),viewMatrix)); float wahl=fract(52.98*fract(dot(floor(gl_FragCoord.xy)+uBildNr*5.6,vec2(.06711,.00584)))); bool quer=an.x+(wahl-.5)*.35>an.z;      // Fels wird von der Seite aufgelegt, sonst zieht er sich an steilen Stellen
        float mass=fract(wahl*7.31)<smoothstep(7.,24.,distance(vWelt,uAuge))?.29:1.; vec3 wx=dFdx(vWelt)*.3571*mass, wy=dFdy(vWelt)*.3571*mass;      // In der Weite dieselbe Kachel viel grösser, sonst sieht man die Wiederholung. Der Übergang ist gewürfelt, das Glätten macht ihn weich
        vec2 p0=p*.5, p1=p*.6667, p2=p*.3846, p3=(quer?vWelt.zy:vWelt.xy)*vec2(1.,-1.)*.3571*mass, dx3=(quer?wx.zy:wx.xy)*vec2(1.,-1.), dy3=(quer?wy.zy:wy.xy)*vec2(1.,-1.);
        // Moos, Erde und Fels liest er nur, wo sie überhaupt oben liegen können: Der Waldboden ist mindestens .34 hoch, wer nicht über .23 kommt, bleibt darunter
        float g1=k.g+(gross-.5)*.55, g2=k.r+(gross-.5)*.22, g3=k.b; vec2 px=dFdx(p), py=dFdy(p); vec3 r0=relief(p0,2.), r1=vec3(.5,.5,0.), r2=r1, r3=r1;
        if(g1>.005) r1=textureGrad(kRelief,vec3(p1,1.),px*.6667,py*.6667).rgb; if(g2>.065) r2=textureGrad(kRelief,vec3(p2,0.),px*.3846,py*.3846).rgb; if(g3>.055) r3=textureGrad(kRelief,vec3(p3,3.),dx3,dy3).rgb;
        vec4 h=vec4(.34+r0.b*.30, g1*1.05+r1.b*.34-.12, g2*1.25+r2.b*.26-.12, g3*1.3+r3.b*.3-.15);
        float oben=max(max(h.x,h.y),max(h.z,h.w))-.11; vec4 g=max(h-oben,0.); g/=g.x+g.y+g.z+g.w;
        vec3 farbe=vec3(0.); if(g.x>.004) farbe=textureGrad(kFarbe,vec3(p0,2.),px*.5,py*.5).rgb*g.x; if(g.z>.004) farbe+=textureGrad(kFarbe,vec3(p2,0.),px*.3846,py*.3846).rgb*g.z; if(g.w>.004) farbe+=textureGrad(kFarbe,vec3(p3,3.),dx3,dy3).rgb*g.w;
        if(g.y>.004){ vec3 c=textureGrad(kFarbe,vec3(p1,1.),px*.6667,py*.6667).rgb; farbe+=mix(c,c*vec3(1.16,1.02,.80),smoothstep(.35,.75,gm.b)*.7)*g.y; } diffuseColor.rgb=farbe*(.80+.40*gross);
        // Vor den Füssen kommt die Lage, die überwiegt, nochmals fein darüber
        float nah=smoothstep(4.2,1.2,distance(vWelt,uAuge)); vec3 kd=vec3(.5); if(nah>.01){ bool a=g.x>max(g.y,max(g.z,g.w)), b=!a&&g.y>max(g.z,g.w), c=!a&&!b&&g.z>g.w; float l=a?2.:b?1.:c?0.:3., s=a?.5:b?.6667:.3846; vec2 q=l==3.?p3:p*s, qx=l==3.?dx3:px*s, qy=l==3.?dy3:py*s;
          kd=mix(kd,textureGrad(kRelief,vec3(q*4.3+.37,l),qx*4.3,qy*4.3).rgb,nah); diffuseColor.rgb*=1.+(kd.b-.5)*.55; }
        vec3 kn=kippe(r0)*g.x+kippe(r1)*g.y+kippe(r2)*g.z, k3=kippe(r3)*g.w; float hoehe=dot(g,vec4(r0.b,r1.b,r2.b,r3.b));
        float schattig=mix(.62+.38*smoothstep(.05,.6,hoehe),.9,weit), durch=0., glanz=.35*g.x+.12*g.y+1.*g.z+.8*g.w;`)
      .replace('#include <normal_fragment_maps>', `
        kn.xy=kn.xy*mix(1.,.35,weit)+(kd.rg-.5)*vec2(1.1,-1.1); { vec3 nw=inverseTransformDirection(normal,viewMatrix); normal=normalize(mat3(viewMatrix)*normalize(nw*(kn.z+k3.z)+vec3(kn.x,0.,kn.y)+(quer?vec3(0.,-k3.y,k3.x):vec3(k3.x,-k3.y,0.)))); }
        float nass=uNass*(1.-smoothstep(uDach.w+.35,uDach.w-.35,length(vWelt.xz-uDach.xy)+(gross-.5)*1.6+(hoehe-.5)*.5)*step(-50.,uDach.z)); float pfuetze=nass*g.z*smoothstep(.42,.22,r2.b+(gross-.5)*.5); normal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,0.),pfuetze*.9)); diffuseColor.rgb*=1.-(.45*nass*glanz+.25*pfuetze); glanz+=pfuetze*2.2;`)
      .replace('#include <lights_fragment_begin>', LICHT).replace('#include <aomap_fragment>', NACH_LICHT).replace('#include <opaque_fragment>', `${NASS}\n#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb=mix(gl_FragColor.rgb,dunst(normalize(vWelt-uAuge)),truebe(uAuge,vWelt));');
  };
  m.customProgramCacheKey = () => 'boden'; return m;
}
