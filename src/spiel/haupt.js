// Verbindet alles: das Lager vor dem Spiel, die Welt, Handgriffe, was passiert, Szenen. Hilfen zum Testen in der Adresse:
//   ?zwei      ohne Konto mit zwei Figuren, Tab wechselt      ?allein   ohne Konto mit einer Figur (beide nicht auf skarvar.com, dort muss man sich anmelden)
//   ?wald=12   neue Welten bekommen diesen Wald               ?probe    öffnet globalThis.S für die Browserprobe, ohne Ton
//   ?probe&selten   spielt in vollem Tempo, zeichnet aber nur auf Bestellung (S.male = so viele Bilder) und sonst alle fünf Sekunden: für Rechner ohne Grafikkarte
import { BAUM, UHR } from '../gemeinsam/daten.js';
import { glatt } from '../gemeinsam/gelaende.js';
import { aktionen, dachFertig, enden, leute } from '../gemeinsam/aktionen.js';
import { ladeLeute } from '../bild/figur.js';
import { ladeKunst } from '../bild/kunst.js';
import { Anzeige } from './anzeige.js';
import { Bild, HIEB_SITZT } from './bild.js';
import { Klingenspiel } from './klinge.js';
import { Konto } from './konto.js';
import { Lager } from './lager.js';
import { Fern, Nah, pruefeServer } from './netz.js';
import { Steuerung } from './steuerung.js';
import { ANKUNFT, SCHLUSSKARTE, WACHZEIT, WIEDER, ankunftSatz, erwachen, freieSicht, kameraStart, kulisse, lider, schlussSatz, schlussfahrt, wachSatz } from './szenen.js';
import { Ton } from './ton.js';
const $ = (s) => document.querySelector(s), frage = new URLSearchParams(location.search), PROBE = frage.has('probe'), SCHLICHT = location.hostname !== 'skarvar.com' && (frage.has('zwei') || frage.has('allein')), WALD = +(frage.get('wald') || 0);
/** lage: start | erwachen | ankommen | wieder | spiel | erfroren | schluss. ich: wo die eigene Figur steht. haelt: der Handgriff, der gerade dauert */
const S = { lage: 'start', netz: null, zeit: 0, seit: 0, ich: null, aktion: null, haelt: null, wieder: 0, fest: 0, pause: false, schwarz: 1, schwarzZiel: 0, bekannt: new Set(), bilder: [], selten: PROBE && frage.has('selten'), male: 0, malen: 0, offen: 0, geladen: 0, da: false, ueber: 0, vor: 0, nah: 0, mitte: 0, spaeter: [] };

const bild = S.bild = new Bild($('#bild')), steuer = S.steuer = new Steuerung($('#bild')), konto = S.konto = new Konto(), ton = S.ton = new Ton(PROBE && !frage.has('ton')), anzeige = new Anzeige(), start = kulisse(), rufe = (t, einmal) => anzeige.rufe(t, einmal);
const klinge = S.klinge = new Klingenspiel($('#bild'), bild, { sag: (t) => anzeige.satz(t), splitter: (n) => ton.spiele('stein', 0.4 + n * 0.08), fertig: (guete) => { S.netz.tun({ a: 'klinge', guete }); ton.spiele('warm'); }, bruch: () => { S.netz.tun({ a: 'bruch' }); ton.spiele('bruch'); }, zu: () => { steuer.frei = false; document.body.classList.remove('klinge'); steuer.fange(); } });
addEventListener('resize', () => bild.groesse());
/** Laden und Vorbereiten, während man schon die Figur anpasst. S.geladen: 0 … 1. Zwei Fünftel sind der Weg durchs Netz, der Rest Aufbau und Shader: Beim ersten Besuch dauern die am längsten, danach kennt sie der Rechner */
const wachse = (k) => { S.geladen = Math.max(S.geladen, k); const p = Math.round(S.geladen * 100), L = $('#laden'); L.style.setProperty('--k', S.geladen.toFixed(3)); L.setAttribute('aria-valuenow', p); L.firstElementChild.textContent = `${['figur', 'lager'].includes(S.lager?.seite) ? 'Gleich siehst du deine Figur' : performance.now() > 5000 ? 'Beim ersten Mal wächst der Wald etwas langsamer' : 'Der Wald wächst'} … ${p} %`; };
const ORDNER = typeof KUNST_ORDNER === 'undefined' ? '/kunst/' : KUNST_ORDNER, BYTES = 3.9e6; let geholt = 0; const melde = (n) => { geholt += n; wachse(0.4 * Math.min(1, geholt / BYTES)); };      // BYTES: So gross ist der Ordner ungefähr

// ---- Vor dem Spiel: das Lager. Von dort betritt man eine Welt, und dorthin kommt man zurück ----
/** Hinten am Feuer sitzen die eigenen anderen Figuren */
const zeig = ([f, ...andere]) => { Object.assign(start.z.spieler.ich, { farbe: f.farbe, aussehen: { ...f.aussehen } }); start.setze(andere, lager?.seite === 'lager'); vorrat(); };
/** Wer eine Figur gestaltet, soll beim Durchblättern nicht warten: Dann kommen alle Gesichter und Frisuren im Hintergrund */
const vorrat = () => { if (S.da && lager?.seite === 'figur') bild.volk.alle().catch(() => {}); };
let lager = null; lager = S.lager = new Lager({ konto, zeig, betritt, wald: WALD, schlicht: SCHLICHT }); lager.beginne(); $('#bild').addEventListener('pointermove', (e) => { if (S.lage === 'start' && e.buttons) start.z.spieler.ich.w += e.movementX * 0.011; });
// Erst jetzt ist bekannt, wer zuerst im Bild steht. Von den Leuten kommt nur, was man gleich sieht
const kunstDa = Promise.all([ladeKunst(ORDNER, melde), ladeLeute(ORDNER, melde, Object.values(start.z.spieler))]).then(([kunst, leute]) => bild.bereite(kunst, leute, start.gel, start.z, (k) => wachse(0.4 + 0.6 * k))).then(() => { S.da = true; wachse(1); $('#laden').classList.add('da'); vorrat(); });
kunstDa.catch((e) => { console.error(e); $('#laden').classList.add('da'); lager.melde('Der Wald konnte nicht geladen werden. Bitte lade die Seite neu.'); });

/** ich: die Figur. welt: aus dem Konto. Ohne sie spielt man nur für den Augenblick */
async function betritt({ ich, welt = null }) {
  ton.start(); if (!S.da) { lager.melde('Gleich geht es los.'); await kunstDa; } lager.melde('Der Wald wächst …');      // Erst der Wald, dann die Welt: Sonst verginge der Tag, während man noch auf den Balken schaut
  const mehr = { stand: (text) => rufe(text), vorbei: verlasse }, o = welt && (await konto.oeffne(welt)), netz = o?.code ? await new Fern(mehr).beginne(ich, o.code) : await new Nah({ ...mehr, name: welt?.name, lege: welt && ((d, eilig) => konto.sichere(welt, o.lauf, d, eilig)), zwei: frage.has('zwei') }).beginne(ich, WALD || 7, o && JSON.parse(o.stand));
  Object.assign(S, { netz, ichBin: ich, welt, schwarz: 1 }); merkeCode(netz.code); $('#schwarz').style.opacity = 1; $('#start').hidden = true; await new Promise((f) => setTimeout(f, 30));      // erst schwarz, dann bauen: Das dauert einen Augenblick
  if (bild.gel !== netz.gel) bild.baue(netz.gel); bild.leereLeute(); S.bekannt = new Set(Object.keys(netz.z.spieler)); anzeige.beginne(); S.hinweis = welt || SCHLICHT ? '' : 'Die Konten antworten gerade nicht. Gesichert wird nichts.'; zaehle(); anfang();
}
/** Wer spielt, wird gezählt. In der Pause und in einem versteckten Fenster nicht */
const zaehle = () => { if (S.netz && S.welt && !S.pause && !document.hidden) konto.puls(S.ichBin, S.welt); }; setInterval(zaehle, 60000);
/** Mit dem Code in der Adresse findet man nach dem Neuladen gleich wieder zu den anderen */
const merkeCode = (code) => history.replaceState(null, '', `${location.pathname}${location.search}${code ? `#${code}` : ''}`);
async function verlasse(text = '') {
  const n = S.netz; if (!n) return; S.netz = null; S.lage = 'start'; S.haelt = null; S.pause = false; steuer.aktiv = false; steuer.loslassen(); klinge.schliesse(true); anzeige.leere(); $('#hud').hidden = $('#ende').hidden = $('#pause').hidden = true; S.schwarz = 1; S.schwarzZiel = 0; bild.blickweite(bild.fov); if (bild.gel !== start.gel) bild.baue(start.gel); bild.leereLeute(); merkeCode('');
  $('#start').hidden = false; lager.zeige(lager.seite, text || 'Einen Augenblick …'); lager.sperre(true); await n.zu(); await lager.heim(text, true); lager.sperre(false);
}

// ---- Pause: Allein steht die Zeit still, zu zweit läuft sie weiter ----
function pausiere(ja) {
  if (S.pause === ja || (ja && S.lage !== 'spiel')) return; S.pause = ja; $('#pause').hidden = !ja; steuer.frei = ja; steuer.an.clear(); if (!S.netz) return; const allein = leute(S.netz.z) < 2; if (allein || !ja) S.netz.tun({ a: 'pause', an: ja }); if (!ja) return; lasseLos(); steuer.loslassen();
  S.netz.sichere?.(); $('#pausentext').textContent = !allein ? 'Die Nacht wartet nicht: Für die anderen läuft sie weiter.' : S.netz.code ? `Die Zeit steht still. Mit dem Code ${S.netz.code} kann jederzeit jemand dazukommen.` : S.netz.lege ? 'Die Zeit steht still, und alles ist gesichert.' : 'Die Zeit steht still.'; $('#einladen').hidden = !S.welt; $('#einladen').textContent = S.netz.code ? 'Link kopieren' : 'Andere einladen'; $('#tonknopf').textContent = ton.an ? 'Ton aus' : 'Ton an';
}
$('#weiter').addEventListener('click', () => { pausiere(false); steuer.fange(); }); $('#raus').addEventListener('click', () => verlasse()); $('#einladen').addEventListener('click', () => ladeEin()); $('#tonknopf').addEventListener('click', () => { schalteTon(); $('#tonknopf').textContent = ton.an ? 'Ton aus' : 'Ton an'; });
const schalteTon = () => { ton.setze(!ton.an); if (!S.pause) rufe(ton.an ? 'Ton an' : 'Ton aus'); }; steuer.verloren = () => { if (!klinge.offen) pausiere(true); }; document.addEventListener('visibilitychange', () => { if (!document.hidden || !S.netz) return; if (leute(S.netz.z) < 2) pausiere(true); S.netz.sichere?.(true); }); addEventListener('pagehide', () => S.netz?.sichere?.(true));
$('#nochmal').addEventListener('click', () => S.netz.tun({ a: 'nochmal' })); $('#heim').addEventListener('click', () => verlasse()); $('#teilen').addEventListener('click', () => kopiere());
async function kopiere() { const link = `${location.origin}/#${S.netz.code}`; try { await navigator.clipboard.writeText(link); rufe('Link kopiert. Schick ihn weiter, dazukommen kann man jederzeit.'); } catch { rufe(link); } }
/** Macht aus der Welt, in der man gerade allein spielt, eine geteilte. Ab jetzt rechnet und sichert der Spielserver, und man steht noch genau dort, wo man stand */
async function ladeEin() {
  const n = S.netz, k = $('#einladen'); if (n.code) return kopiere(); k.disabled = true; try { await pruefeServer(); await n.sichere(); const code = await konto.teile(S.welt), f = await new Fern({ stand: n.stand, vorbei: verlasse, gel: n.gel }).beginne(S.ichBin, code); if (S.netz !== n) return f.zu(); n.lege = null; S.netz = f; n.zu(); merkeCode(code); S.runde = f.z.runde; S.bekannt = new Set(Object.keys(f.z.spieler)); if (S.pause) { S.pause = false; pausiere(true); } await kopiere(); }
  catch (e) { if (S.welt.code) verlasse(e.message); else rufe(e.message); } finally { k.disabled = false; }
}

// ---- Der Anfang: Früh in der ersten Nacht erwacht man im Zelt. Ist sie schon weiter, kommt man den Weg entlang. Wer schon hier war, steht dort, wo er war ----
function anfang() { const { kam } = S.netz.z.spieler[S.netz.id]; erwache(); if (kam === 'zelt') return; S.lage = kam === 'weg' ? 'ankommen' : 'wieder'; steuer.beginne(S.ich.w); if (kam !== 'weg') return; const { w } = ANKUNFT, weit = ANKUNFT.weit - freieSicht(S.netz.gel, S.ich, S.netz.z.gefaellt); S.ich.x -= Math.sin(w) * weit; S.ich.z -= Math.cos(w) * weit; S.ich.y = S.netz.gel.hoehe(S.ich.x, S.ich.z); steuer.beginne(w); }
function erwache() { S.lage = 'erwachen'; S.seit = 0; S.schwarz = S.schwarzZiel = 1; S.haelt = null; S.allein = leute(S.netz.z) < 2; S.pause = false; $('#pause').hidden = true; steuer.beginne(3.02); $('#hud').hidden = $('#ende').hidden = true; klinge.schliesse(true); anzeige.leere(); eigenerOrt(); }
function eigenerOrt() { const n = S.netz, p = n.z.spieler[n.id]; S.ich = { x: p.x, y: p.y, z: p.z, w: p.w, g: 0 }; S.runde = n.z.runde; }
function spiele() { S.lage = 'spiel'; S.schwarzZiel = 0; anzeige.satz(''); bild.rest.visible = false; bild.blickweite(bild.fov); $('#hud').hidden = false; S.tastenBis ??= S.zeit + 28; $('#tasten').style.opacity = S.zeit < S.tastenBis ? 1 : 0; if (S.hinweis) { rufe(S.hinweis); S.hinweis = ''; } }

// ---- Handgriffe ----
const GEHT = /^(Key[WASD]|Arrow)/, WIEDERHOLT = ['nehmen', 'hacken', 'zerlegen', 'legen', 'zunder', 'decken'], AXTHIEB = ['hacken', 'zerlegen'];
/** Wo man hinschaut, um etwas zu tun (Höhe über dem Boden, halbe Breite), und in welcher Haltung man es tut */
const HOCH = { bohren: 0.42, halten: 0.42, nehmen: 0.05, hacken: 0.95, zerlegen: 0.2, greifen: 0.35, decken: 1.5, hand: 1.2, wecken: 0.3, schlagen: 0.42, binden: 0.42 }, BREIT = { decken: 1.3, hacken: 0.24, hand: 0.6, schlagen: 0.6, binden: 0.6, legen: 0.5, zunder: 0.5, bohren: 0.5, halten: 0.5, warten: 0.5 }, HALTUNG = { warten: 'sitzt', bohren: 'kniet', halten: 'kniet', binden: 'kniet', wecken: 'kniet', schlagen: 'kniet' };
const winkel = (w) => ((w + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
/** Von allem, was in Reichweite ist, das, was man anschaut. Quer muss es stimmen, in der Höhe ist es nachsichtig: Für einen Stein vor den Füssen muss man nicht zu Boden starren */
function angeschaut(z, n) {
  const L = aktionen(z, n.gel, n.id), k = bild.kamera.position; S.rundum = L; if (L[0]?.x === undefined) return L[0] || null; let bestes = null, wert = 1e9;
  for (const a of L) { const dx = a.x - k.x, dz = a.z - k.z, d = Math.hypot(dx, dz), y = n.gel.hoehe(a.x, a.z) + (HOCH[a.art] ?? 0.2) - k.y, quer = d < 0.4 ? 0 : Math.max(0, Math.abs(winkel(Math.atan2(dx, dz) - steuer.kw)) - Math.atan2(BREIT[a.art] || 0.1, d)); if (quer > 0.75) continue; const w = quer + 0.3 * Math.abs(Math.atan2(y, Math.max(d, 0.25)) - steuer.kp) + 0.2 * a.wert + (a.geht ? 0 : 0.5); if (w < wert) { wert = w; bestes = a; } } return bestes;
}
steuer.taste = (code) => {
  const n = S.netz; if (!n) return; const weiter = { erwachen: 9.1, ankommen: ANKUNFT.steht, wieder: WIEDER.hell }[S.lage]; if (weiter) { if (S.seit > 1.5 && ['KeyE', 'Space', 'Enter', 'Escape', 'KeyW'].includes(code)) S.seit = Math.max(S.seit, weiter); return; } if (S.lage !== 'spiel') return; if (code === 'KeyM') return schalteTon();
  if (klinge.offen) { if (code === 'Escape' || code === 'KeyE') klinge.schliesse(); return; } if (code === 'Escape') return pausiere(!S.pause); if (S.pause) return;
  if (code === 'Tab' && n.zwei) { S.haelt = null; S.wieder = 0; n.wechsle(); eigenerOrt(); steuer.beginne(S.ich.w); return; } if (code === 'KeyE') { S.e = true; return handle(true); } if (code === 'Space' && ['halten', 'bohren'].includes(S.haelt)) { n.tun({ a: 'puste' }); S.pustet = 1; return; }
  if (code === 'Space') return S.haelt === 'warten' ? lasseLos() : steuer.springe();
  if (S.haelt === 'bohren' && ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(code)) { const seite = code === 'KeyA' || code === 'ArrowLeft' ? 'a' : 'd'; if (seite !== S.seite) { S.seite = seite; n.tun({ a: 'dreh' }); ton.spiele('reiben'); } return; } if (S.haelt === 'warten' && GEHT.test(code)) lasseLos();
};
steuer.los = (code) => { if (code !== 'KeyE') return; S.e = false; if (S.haelt && S.haelt !== 'warten') lasseLos(); };
function lasseLos() { if (!S.haelt) return; S.haelt = null; S.netz?.tun({ a: 'los' }); const p = S.netz?.z.spieler[S.netz.id]; if (p) p.tut = null; }
/** Schickt den Standort und dann den Wunsch */
function wuensche(a) {
  const n = S.netz; n.pose({ ...S.ich }, true); n.tun({ a: a.art, ziel: a.ziel, ende: a.ende }); if (a.art === 'greifen' && n.z.stuecke[a.ziel]) { const e = enden(n.z.stuecke[a.ziel])[a.ende === 'a' ? 'b' : 'a']; steuer.schau(e.x, n.gel.hoehe(e.x, e.z) + 0.55, e.z, 0.6); }      // wer zupackt, schaut den Balken entlang
  if (!a.halten) return; if (S.haelt !== a.art) S.seite = ''; S.haelt = a.art; S.haeltZiel = a.ziel; S.haeltSeit = S.zeit; steuer.schau(a.x, n.gel.hoehe(a.x, a.z) + (HOCH[a.art] ?? 0.25), a.z); if (!n.nah) n.z.spieler[n.id].tut = { art: a.art, ziel: a.ziel, seit: n.z.t }; }
/** Der Gastgeber weiss nichts von dem, was man gerade hält: Entweder ist es fertig oder nicht angekommen. Geht es noch, fragt man nochmals */
function haeltNoch(z, n) { const a = (S.e || S.haelt === 'warten') && aktionen(z, n.gel, n.id).find((x) => x.geht && x.art === S.haelt && x.ziel === S.haeltZiel); if (a) wuensche(a); else S.haelt = null; }
/** neu: E wurde eben gedrückt. Bleibt E gedrückt, wiederholt sich, was man oft hintereinander tut */
function handle(neu) {
  const n = S.netz, a = S.aktion; if (S.haelt === 'warten') { const h = neu && aktionen(n.z, n.gel, n.id).find((x) => x.art === 'legen' && x.geht); if (h) wuensche(h); else if (neu) { ton.spiele('nein'); anzeige.wackle(); } return; } if (!a || klinge.offen || S.haelt) return; if (!a.geht) { if (neu) { ton.spiele('nein'); anzeige.wackle(); } return; } if (!neu && !WIEDERHOLT.includes(a.art)) return;
  if (a.art === 'schlagen') { klinge.oeffne(Math.atan2(a.x - S.ich.x, a.z - S.ich.z)); document.body.classList.add('klinge'); steuer.frei = true; steuer.loslassen(); steuer.an.clear(); return; }
  const hieb = AXTHIEB.includes(a.art); if (hieb) steuer.schau(a.x, n.gel.hoehe(a.x, a.z) + HOCH[a.art], a.z, 0.3); wuensche(a); S.wieder = S.zeit + (hieb ? BAUM.pause + 0.03 : 0.36); S.fest = S.zeit + (hieb ? 0.42 : 0.12);
}

// ---- Was passiert ist: Ton, Teilchen und manchmal ein Zuruf ----
const feuerOrt = (h) => ({ x: bild.feuer.position.x, y: bild.feuer.position.y + h, z: bild.feuer.position.z }), span = (o, mehr) => ({ x: o.x, y: o.y + 0.4, z: o.z, fall: 8, d: 1.2, gross: 0.08, farbe: '#e0ab6c', boden: o.y + 0.03, ...mehr });
/** e: das Ereignis. o: wo. nah: 0 bis 1. ich: Betrifft es mich? wer: die Figur. viele: Ist man nicht allein? */
const ERLEBT = {
  nehmen: ({ e, nah, ich }) => { ton.spiele('nehmen', nah); bild.figuren.get(e.wer)?.greife(); if (ich) { bild.greift = 1; S.inHand = e.was; } }, hieb: (x) => spaeter(HIEB_SITZT, () => sitzt(x)),
  faellt: ({ nah }) => ton.spiele('knarren', nah), gefallen: ({ o, nah }) => { ton.spiele('wumms', nah); ton.spiele('laub', nah); bild.teilchen.stoss(26, { x: o.x, y: o.y + 0.3, z: o.z, vy: 0.8, d: 1.8, gross: 0.4, wachs: 0.4, weich: 1, alpha: 0.25, farbe: '#a08a70' }, 2.2); S.ruck = 0.35 * nah; }, zerlegt: ({ o, nah }) => { ton.spiele('holz', nah); ton.spiele('laub', nah); bild.teilchen.stoss(20, span(o, { vy: 1.5 }), 2.4); },
  getroffen: ({ ich, wer }) => { ton.spiele('wumms'); if (ich) { S.ruck = 0.6; S.haelt = null; } rufe(ich ? 'Der Baum hat dich erwischt.' : `Der Baum hat ${wer?.name} erwischt.`); }, packt: ({ nah, ich, viele }) => { ton.spiele('aechzen', nah); if (ich) rufe(viele ? 'Allein kannst du ihn nur schleifen. Zu zweit hebt ihr ihn hoch.' : 'Schwer. Du kannst ihn nur schleifen.', 'packt'); }, hoch: ({ nah }) => { ton.spiele('holz', nah); rufe('Hoch damit. Geht im gleichen Tempo.', 'hoch'); },
  ab: ({ nah }) => ton.spiele('wumms', nah * 0.4), entglitten: ({ viele }) => { ton.spiele('wumms', 0.4); rufe(viele ? 'Zu schnell. Der Balken ist euch entglitten.' : 'Der Balken ist dir entglitten.'); }, balken: ({ nah }) => { ton.spiele('holz', nah); ton.spiele('wumms', nah * 0.4); }, ast: ({ nah }) => ton.spiele('laub', nah), dach: ({ nah }) => { ton.spiele('laub', nah); ton.spiele('warm'); rufe('Das Dach ist dicht. Darunter bleibt es trocken.'); }, legen: ({ nah }) => ton.spiele('holz', nah),
  puste: ({ nah }) => { ton.spiele('puste', nah); bild.teilchen.stoss(8, { ...feuerOrt(0.16), vy: 0.8, d: 0.7, gross: 0.012, weich: 1, hell: 7, farbe: '#ff8a34' }, 0.8); }, feuer: ({ z }) => { ton.spiele('flamme'); S.haelt = null; bild.teilchen.stoss(34, { ...feuerOrt(0.4), vy: 1.6, d: 1.7, gross: 0.014, weich: 1, hell: 8, farbe: '#ff9a3c' }, 1.4); rufe(dachFertig(z) ? 'Feuer!' : z.uhr < UHR.regen ? 'Feuer! Aber bald kommt Regen: Jetzt braucht es ein Dach.' : 'Feuer! Ohne Dach löscht es der Regen.'); }, aus: () => { ton.spiele('zischen'); rufe('Das Feuer ist erloschen.'); },
  regen: ({ z }) => rufe(dachFertig(z) ? 'Es beginnt zu regnen.' : 'Es beginnt zu regnen. Ohne Dach brennt hier nichts mehr.'), nacht: ({ viele }) => { ton.spiele('nacht'); rufe(viele ? 'Es ist dunkel. Bleibt nah am Feuer.' : 'Es ist dunkel. Bleib nah am Feuer.'); }, morgen: () => { ton.spiele('morgen'); rufe('Es wird hell.'); }, axt: ({ e, ich, wer }) => { ton.spiele('warm'); rufe(!ich ? `${wer?.name} hat eine Axt.` : ['', 'Eine grobe Axt. Sie braucht viele Hiebe.', 'Eine gute Axt. Dünne Bäume schaffst du damit.', 'Eine saubere Axt. Sie beisst tief ins Holz.'][e.guete || 2]); },
  liegt: ({ ich, wer, viele }) => { ton.spiele('kalt'); if (ich) S.haelt = null; rufe(!ich ? `${wer?.name} ist zusammengebrochen. Wärm ${wer?.name} auf!` : viele ? 'Du kannst nicht mehr. Jemand muss dich aufwärmen.' : 'Du kannst nicht mehr.'); }, geweckt: () => ton.spiele('warm'), keil: () => { ton.spiele('holz'); S.haelt = null; rufe('Verkeilt. Jetzt die zweite Hälfte.'); }, fort: ({ ich, wer }) => { if (!ich) rufe(`${wer?.name} ist gerade weg.`); }, wieder: ({ ich, wer }) => { if (!ich) rufe(`${wer?.name} ist wieder da.`); },
  ende: ({ z, n }) => { S.haelt = null; klinge.schliesse(); pausiere(false); S.seit = 0; S.lage = z.ende === 'erfroren' ? 'erfroren' : 'schluss'; $('#hud').hidden = true; n.sichere?.(); if (S.lage === 'erfroren') return; S.von = { p: bild.kamera.position.clone(), q: bild.kamera.quaternion.clone() }; ton.spiele('schluss'); }, neu: () => erwache(),
};
/** Die Axt sitzt: Ton, Späne, und der Baum zittert */
function sitzt({ e, o, nah, ich, wer, z, G }) {
  const b = G.baeume.find((b) => !z.gefaellt[b.id] && Math.hypot(b.x - e.x, b.z - e.z) < 1.8), w = b ? Math.atan2(b.x - e.x, b.z - e.z) : wer?.w ?? 0, s = Math.sin(w), c = Math.cos(w); ton.spiele('hieb', nah); if (b) bild.hieb(b.id, w + Math.PI); if (ich) S.ruck = 0.10;
  const wo = b ? { x: b.x - s * b.r, y: G.hoehe(b.x, b.z) + 0.84, z: b.z - c * b.r } : { x: o.x + s * 0.8, y: o.y + 0.32, z: o.z + c * 0.8 }; for (const [n, farbe, gross] of [[8, '#e0ab6c', 0.05], [5, '#6a4030', 0.045]]) bild.teilchen.stoss(n, span(o, { ...wo, vx: -s * 1.3, vy: 1.1, vz: -c * 1.3, gross, farbe }), 1.5);
}
/** Tut etwas erst nach so vielen Sekunden Spielzeit */
function spaeter(sek, tu) { S.spaeter.push([S.zeit + sek, tu]); }
function erlebe(e) { const n = S.netz, z = n.z, o = e.x === undefined ? null : { x: e.x, y: n.gel.hoehe(e.x, e.z), z: e.z }; ERLEBT[e.art]?.({ e, z, o, n, G: n.gel, ich: e.wer === n.id, wer: z.spieler[e.wer], viele: leute(z) > 1, nah: o ? Math.max(0, 1 - Math.hypot(o.x - S.ich.x, o.z - S.ich.z) / 34) : 1 }); }

// ---- Jedes Bild ----
/** Was jede Lage tut. Gibt zurück, was das Bild zusätzlich wissen muss */
const LAGE = {
  erwachen(dt, z, p, n) {
    const t = S.seit, o = { augen: n.id }; steuer.blick(bild.kamera, S.ich, n.gel, dt); const scheibe = erwachen(bild, t, S.allein); if (scheibe > 0) o.blick = { tempo: 0, phase: 0, scheibe }; S.schwarzZiel = lider(t); anzeige.satz(wachSatz(t, S.allein)); if (t < WACHZEIT.stehtDa) o.versteckt = n.id;
    if (t < WACHZEIT.liegt && z.t < 14) { const A = bild.imZelt(0.02, 0.14, -0.80), andere = Object.keys(z.spieler).find((i) => i !== n.id); if (andere) o.lage = { [andere]: { x: A.x, y: A.y, z: A.z, w: n.gel.orte.zelt.w + Math.PI, liegt: true } }; } n.pose({ ...S.ich }); if (t > WACHZEIT.fertig) spiele(); return o;
  },
  /** Wer später dazukommt, geht die letzten Schritte von selbst: aus dem Nebel den Weg entlang ins Lager */
  ankommen(dt, z, p, n) {
    const t = S.seit; S.schwarzZiel = t < ANKUNFT.hell ? 1 : 0; anzeige.satz(ankunftSatz(t, z)); steuer.an.clear(); if (t > ANKUNFT.hell - 0.4 && t < ANKUNFT.steht) steuer.an.add('vor'); if (t > ANKUNFT.steht - 1.4) { const f = n.gel.orte.feuer; steuer.schau(f.x, n.gel.hoehe(f.x, f.z) + 0.9, f.z, 0.1); } steuer.geh(S.ich, z, n.gel, dt * ANKUNFT.tempo, false, null); if (steuer.schritt) { steuer.schritt = 0; ton.spiele('schritt', 0.8); } n.pose({ ...S.ich });
    steuer.blick(bild.kamera, S.ich, n.gel, dt); if (t > ANKUNFT.fertig) { steuer.an.clear(); spiele(); } return { augen: n.id, blick: { tempo: steuer.v, phase: steuer.phase } };
  },
  /** Wer schon hier war: der Name der Welt, dann steht man wieder dort, wo man war */
  wieder(dt, z, p, n) { const t = S.seit; S.schwarzZiel = t < WIEDER.hell ? 1 : 0; anzeige.satz(t > 0.3 && t < WIEDER.hell + 0.9 ? n.name : '', false); steuer.blick(bild.kamera, S.ich, n.gel, dt); if (t > WIEDER.fertig) spiele(); return { augen: n.id, blick: { tempo: 0, phase: 0 } }; },
  spiel(dt, z, p, n) {
    const o = { schlaegt: klinge.offen, augen: n.id }, fest = !!S.haelt || klinge.offen || S.pause || z.pause || p.liegt || p.um > z.t || S.zeit < S.fest; for (let r = dt; r > 1e-4; r -= 0.034) steuer.geh(S.ich, z, n.gel, Math.min(0.034, r), fest, p.traegt); n.pose({ ...S.ich });
    if (steuer.gelandet) { ton.spiele('landen', 0.3 + 0.7 * steuer.gelandet); steuer.gelandet = 0; } if (steuer.schritt) { steuer.schritt = 0; ton.spiele('schritt', 0.8); if (p.traegt && steuer.schleift) ton.spiele('schleifen'); } if (S.haelt && S.zeit > S.haeltSeit + 0.6 && !p.tut) haeltNoch(z, n); S.aktion = klinge.offen || S.pause ? null : angeschaut(z, n); if (S.e && !S.haelt && S.wieder && S.zeit > S.wieder) handle(false); if (!S.e) S.wieder = 0;
    S.pustet = Math.max(0, (S.pustet || 0) - dt * 2); o.pustet = { [n.id]: S.pustet }; const A = klinge.offen ? !klinge.vorbei && { art: 'weglegen', text: 'Weglegen', geht: true } : S.haelt ? null : S.aktion; if (A?.art === 'nehmen' && A.geht) o.ziel = { id: A.ziel }; o.kalt = Math.max(0, 1 - p.waerme / 45) * 0.9; o.blick = { tempo: S.pause ? 0 : steuer.v * (fest ? 0 : 1), rennt: steuer.renn, phase: steuer.phase, dreh: steuer.dreh, fall: -steuer.vy, haelt: S.haelt, schleift: steuer.schleift, inHand: p.tasche[S.inHand] > 0 ? S.inHand : null, seite: S.haelt === 'bohren' ? S.seite : '' };
    steuer.blick(bild.kamera, S.ich, n.gel, dt, p.liegt || p.um > z.t ? 'liegt' : HALTUNG[klinge.offen ? 'schlagen' : S.haelt] || 'steht'); bild.weitung += (steuer.renn * 5 - bild.weitung) * Math.min(1, dt * 5); S.ueber += Math.sign((klinge.offen ? 1 : 0) - S.ueber) * Math.min(Math.abs((klinge.offen ? 1 : 0) - S.ueber), dt * 1.9); bild.ueberStein(glatt(0, 1, S.ueber), bild.fov + bild.weitung); const macht = ['bohren', 'halten'].includes(S.haelt) ? 1 : 0; if (macht && S.zeit - S.haeltSeit < 1) { const l = bild.arbeit('bohren'); steuer.schau(l.x, l.y + 0.12, l.z, 0.15); } if (S.kauert !== macht) document.body.classList.toggle('kauert', !!(S.kauert = macht)); S.vor += Math.sign(macht - S.vor) * Math.min(Math.abs(macht - S.vor), dt * 1.8); bild.ueberFeuer(glatt(0, 1, S.vor), steuer.kw); if (S.ruck > 0.01) { S.ruck *= Math.exp(-dt * 7); bild.kamera.position.y += Math.sin(S.zeit * 60) * S.ruck * 0.12; } bild.kamera.updateMatrixWorld();
    anzeige.zeichne({ z, id: n.id, ich: S.ich, aktion: A, haelt: S.haelt, seite: S.seite, zug: p.traegt ? steuer.zug : 0, kamera: bild.kamera, ansicht: bild.ansicht, dt, code: n.code, name: n.name, getrennt: n.getrennt }); if (S.tastenBis && S.zeit > S.tastenBis) { S.tastenBis = 0; $('#tasten').style.opacity = 0; }
    if (z.augen.some((q) => Math.hypot(q.x - S.ich.x, q.z - S.ich.z) < 17)) { if (!anzeige.gesehen.has('augen')) ton.spiele('kalt'); rufe('Zwischen den Stämmen schaut etwas.', 'augen'); } if (p.waerme < 30 && !p.liegt) rufe('Dir wird kalt. Geh ans Feuer.', 'kalt' + Math.floor(z.uhr / 60)); S.schwarzZiel = p.liegt ? 0.55 : 0; return o;
  },
  erfroren() { const t = S.seit; S.schwarzZiel = t > 0.5 ? 1 : 0.4; anzeige.satz(t > 2.2 && t < 6.8 ? 'Es wird still. Und dann: gelber Stoff, graues Licht.' : '', false); return {}; },
  schluss(dt, z, p, n) { const t = S.seit; S.schwarzZiel = 0; const klar = schlussfahrt(bild, n.gel, t, S.von); anzeige.satz(schlussSatz(t)); if (t > SCHLUSSKARTE && $('#ende').hidden) { $('#ende').hidden = false; steuer.aktiv = false; steuer.loslassen(); $('#ende p').textContent = `${Math.floor(z.t / 60)} Minuten und ${Math.floor(z.t % 60)} Sekunden. Jemand war vor ${leute(z) > 1 ? 'euch' : 'dir'} hier. Wer?`; } return { klar, augen: n.id }; },
};
/** Zeichnet das Bild. Mit ?selten nur auf Bestellung, die ausgelassene Zeit kommt dann auf einmal */
function male(z, o) { S.offen += o.dt; if (S.selten && !S.male && S.zeit < S.malen) return; bild.zeichne(z, { ...o, dt: Math.min(0.25, S.offen) }); S.offen = 0; S.malen = S.zeit + 5; if (S.male) S.male--; }
function schritt(dt) {
  S.zeit += dt; S.seit += dt; const ab = performance.now(), n = S.netz; S.schwarz += Math.sign(S.schwarzZiel - S.schwarz) * Math.min(Math.abs(S.schwarzZiel - S.schwarz), dt * 1.5); $('#schwarz').style.opacity = S.schwarz;
  if (!n || S.lage === 'start') { start.z.t += dt; const zu = (k, ja) => Math.max(0, Math.min(1, k + dt * (ja ? 1.6 : -1.6))); S.mitte = zu(S.mitte, lager.seite === 'lager'); S.nah = zu(S.nah, ['figur', 'lager'].includes(lager.seite)); kameraStart(bild.kamera, start.gel, S.zeit, S.nah, S.mitte); male(start.z, { dt, schaut: S.nah > 0.2 ? { ich: bild.kamera.position } : null, fuelle: 0.35 + 0.65 * S.nah }); if (S.da) $('#bild').classList.add('da'); S.rechnen = performance.now() - ab; return; }
  n.schritt(dt); for (const e of n.ereignisse.splice(0)) erlebe(e); if (!S.netz) return; if (S.spaeter.length) { const jetzt = S.spaeter.filter((q) => q[0] <= S.zeit); S.spaeter = S.spaeter.filter((q) => q[0] > S.zeit); for (const q of jetzt) q[1](); } const z = n.z, p = z.spieler[n.id]; if (!p) return; if (bild.gel !== n.gel) bild.baue(n.gel); if (n.neuDa) { n.neuDa = false; S.runde = z.runde; if (Math.hypot(p.x - S.ich.x, p.z - S.ich.z) > 4) eigenerOrt(); } if (S.runde !== z.runde) erwache(); for (const i in z.spieler) if (!S.bekannt.has(i)) { S.bekannt.add(i); rufe(`${z.spieler[i].name} ist da.`); }
  const o = LAGE[S.lage](dt, z, p, n); klinge.zeichne(dt); male(z, { ...o, ich: n.id, dt });
  const weit = (q) => Math.hypot(q.x - S.ich.x, q.z - S.ich.z); ton.stimmung({ zeit: S.zeit, regen: bild.himmel.regen, feuer: bild.feuerKraft * Math.max(0, 1 - weit(bild.feuer.position) / 16), dunkel: Math.max(0, 1 - Math.min(99, ...z.augen.map(weit)) / 13), dach: dachFertig(z) && weit(bild.dach.position) < 2.6 }); S.rechnen = performance.now() - ab;
}
let vorher = performance.now();
function lauf(jetzt) {
  requestAnimationFrame(lauf); const roh = (jetzt - vorher) / 1000; vorher = jetzt; if (S.halt) return; if (PROBE) S.bilder.push(roh * 1000);
  if (document.hasFocus() || PROBE) bild.passeAn(roh * 1000);      // Kommt der Rechner nicht nach, bekommt die Szene weniger Bildpunkte statt zu ruckeln. Immer vor dem Zeichnen: Eine neue Grösse leert die Leinwand
  schritt(Math.min(0.25, Math.max(0.001, roh)));
}
if (PROBE) { globalThis.S = S; S.schritt = schritt; S.lasseLos = lasseLos; }
requestAnimationFrame(lauf);
