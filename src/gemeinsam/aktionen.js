// Was jemand gerade tun kann. Der Browser zeigt damit den Hinweis, der Gastgeber prüft damit jeden Wunsch.
import { AXT, BALKEN, BAUM, DACH, FEUER, TASCHE, NAMEN, TEMPO, UHR } from './daten.js';
import { achse } from './physik.js';

export const dachFertig = (z) => z.dach.balken >= DACH.balken && z.dach.aeste >= DACH.aeste;
export const regnet = (z) => z.uhr >= UHR.regen && z.uhr < UHR.morgen - 12;
/** Wie viele gerade da sind. Wer die Verbindung verloren hat, zählt nicht */
export const leute = (z) => Object.values(z.spieler).filter((p) => !p.fort).length;
/** So schnell läuft die Uhr gerade */
export const tempo = (z) => (!z.schnell ? 1 : z.uhr < UHR.nacht ? TEMPO.wartenTag : TEMPO.warten);
/** Kann man einem brennenden Feuer noch Holz geben? */
export const platz = (f) => f.an && f.rest < FEUER.voll - FEUER.jeStock;
/** «2 Stöcke und 1 Büschel Gras», oder leer, wenn nichts fehlt */
const menge = (stock, gras) => [stock > 0 && `${stock} ${stock > 1 ? 'Stöcke' : 'Stock'}`, gras > 0 && `${gras} Büschel Gras`].filter(Boolean).join(' und '), fehltZurAxt = (T) => menge(AXT.stock - T.stock, AXT.gras - T.gras);
export const enden = (s) => { const a = achse(s.q), g = BALKEN.griff / 2; return { a: { x: s.x + a[0] * g, y: s.y + a[1] * g, z: s.z + a[2] * g }, b: { x: s.x - a[0] * g, y: s.y - a[1] * g, z: s.z - a[2] * g } }; };

/** Alles in Reichweite, das Nächstliegende zuerst: { art, ziel, text, halten, geht } */
export function aktionen(z, gel, id) {
  const p = z.spieler[id]; if (!p || z.ende || z.pause || p.liegt || p.um > z.t) return [];
  if (p.traegt) return [{ art: 'ablegen', ziel: p.traegt.stueck, text: 'Loslassen', geht: true }];
  const L = [], T = p.tasche, O = gel.orte, dazu = (o, weite, mehr, bonus = 0) => { const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz) - (o.r || 0); if (d > weite) return; const vor = d > 0.05 ? (dx * Math.sin(p.w) + dz * Math.cos(p.w)) / Math.hypot(dx, dz) : 1; L.push({ geht: true, wert: d - 0.7 * vor - bonus, x: o.x, z: o.z, ...mehr }); };
  for (const [i, a] of Object.entries(z.spieler)) if (i !== id && a.liegt) dazu(a, 1.8, { art: 'wecken', ziel: i, text: `${a.name} aufwärmen`, halten: true }, 3);
  for (const [i, d] of Object.entries(z.dinge)) dazu(d, 1.35, { art: 'nehmen', ziel: i, text: `${NAMEN[d.art]} nehmen`, ...(T[d.art] >= TASCHE[d.art] ? { geht: false, text: `${NAMEN[d.art]}: mehr kannst du nicht tragen` } : {}) }, T[d.art] >= TASCHE[d.art] ? -2 : 0.2);
  for (const b of gel.baeume) { if (z.gefaellt[b.id]) continue; dazu(b, 1.15, b.dick ? { art: 'hacken', ziel: b.id, geht: false, text: 'Zu dick für eine Steinaxt' } : p.axt ? { art: 'hacken', ziel: b.id, text: 'Hacken. Der Baum fällt von dir weg' } : { art: 'hacken', ziel: b.id, geht: false, text: 'Dafür braucht es eine Axt' }, p.axt && !b.dick ? 0 : -1); }
  for (const [i, s] of Object.entries(z.stuecke)) {
    if (s.art === 'stamm') { if (s.faellt) continue; const a = achse(s.q), t = Math.min(s.l / 2, Math.max(-s.l / 2, (p.x - s.x) * a[0] + (p.z - s.z) * a[2])); dazu({ x: s.x + a[0] * t, z: s.z + a[2] * t }, 1.4, p.axt ? { art: 'zerlegen', ziel: i, text: 'Stamm zerlegen' } : { art: 'zerlegen', ziel: i, geht: false, text: 'Ohne Axt geht da nichts' }); continue; }
    const e = enden(s); for (const k of ['a', 'b']) if (!s.griff[k]) dazu(e[k], 1.2, { art: 'greifen', ziel: i, ende: k, text: s.griff.a || s.griff.b ? 'Mit anheben' : leute(z) > 1 ? 'Balken packen. Zu zweit könnt ihr ihn heben' : 'Balken packen und schleifen' }, 0.4);
  }
  dazu(O.klopfstein, 1.2, T.klinge > p.axt ? { art: 'binden', ziel: 'klopfstein', halten: true, ...(T.stock >= AXT.stock && T.gras >= AXT.gras ? { text: p.axt ? 'Eine bessere Axt binden' : 'Axt binden' } : { geht: false, text: `Für die Axt braucht es noch ${fehltZurAxt(T)}` }) } : T.stein ? { art: 'schlagen', ziel: 'klopfstein', text: 'Klinge schlagen' } : { art: 'schlagen', ziel: 'klopfstein', geht: false, text: 'Hier könnte man Feuerstein schlagen' }, p.axt ? -1 : 0.3);
  if (!dachFertig(z)) dazu({ ...O.dach, r: 1.4 }, 1.3, z.dach.balken < DACH.balken ? { art: 'decken', ziel: 'dach', geht: false, text: `Hier passt ein Unterstand hin: noch ${DACH.balken - z.dach.balken} Balken` } : T.ast ? { art: 'decken', ziel: 'dach', text: `Ast aufs Dach legen (${z.dach.aeste}/${DACH.aeste})` } : { art: 'decken', ziel: 'dach', geht: false, text: `Das Dach braucht noch ${DACH.aeste - z.dach.aeste} Tannenäste` }, -0.4);
  const f = z.feuer, macht = (art) => Object.entries(z.spieler).some(([i, a]) => i !== id && a.tut?.art === art), haelt = macht('halten'), bohrt = macht('bohren'), nass = regnet(z) && !dachFertig(z);
  if (f.an) {
    if (T.stock && platz(f)) dazu(O.feuer, 2.2, { art: 'legen', ziel: 'feuer', text: 'Holz nachlegen' }, 0.3);      // auch im Sitzen
    if (z.uhr < UHR.morgen) dazu(O.feuer, 2.2, !dachFertig(z) && z.uhr < UHR.morgen - 12 ? { art: 'warten', ziel: 'feuer', geht: false, text: regnet(z) ? 'Ohne Dach löscht der Regen das Feuer' : 'Es brennt. Aber bald kommt Regen, und hier fehlt ein Dach' } : { art: 'warten', ziel: 'feuer', halten: true, text: leute(z) > 1 ? 'Am Feuer sitzen. Wenn alle sitzen, vergeht die Zeit schneller' : 'Am Feuer sitzen. Die Zeit vergeht dann schneller' }, f.rest < 25 ? -1 : 0);
  } else if (f.holz < FEUER.holz) dazu(O.feuer, 1.6, T.stock ? { art: 'legen', ziel: 'feuer', text: `Holz aufschichten (${f.holz}/${FEUER.holz})` } : { art: 'legen', ziel: 'feuer', geht: false, text: `Feuerstelle: braucht ${FEUER.holz} Stöcke und ${FEUER.zunder} Gras` });
  else if (f.zunder < FEUER.zunder) dazu(O.feuer, 1.6, T.gras ? { art: 'zunder', ziel: 'feuer', text: `Trockenes Gras dazulegen (${f.zunder}/${FEUER.zunder})` } : { art: 'zunder', ziel: 'feuer', geht: false, text: 'Jetzt noch trockenes Gras als Zunder' });
  else if (nass) dazu(O.feuer, 1.6, { art: 'bohren', ziel: 'feuer', geht: false, text: 'Alles ist nass. Zuerst braucht es ein Dach' });
  else dazu(O.feuer, 1.7, bohrt ? { art: 'halten', ziel: 'feuer', halten: true, text: 'Brett festhalten. Dann wird es viel schneller heiss' } : { art: 'bohren', ziel: 'feuer', halten: true, text: haelt ? 'Feuer bohren: gedrückt halten, A und D im Wechsel' : 'Brett mit dem Fuss halten und Feuer bohren: gedrückt halten, A und D im Wechsel' }, 0.3);
  for (const k of ['a', 'b']) if (!z.halb[k]) dazu({ ...O.tor[k], r: 0.7 }, 1.1, z.uhr >= UHR.morgen ? { art: 'hand', ziel: k, halten: true, text: leute(z) > 1 || z.halb.a || z.halb.b ? 'Halbe Scheibe einsetzen' : T.stock ? 'Halbe Scheibe einsetzen und mit einem Stock verkeilen' : 'Halbe Scheibe einsetzen. Ohne Stock zum Verkeilen fällt sie wieder heraus' } : { art: 'hand', ziel: k, geht: false, text: 'Ein geborstener Stein. In der Vertiefung fehlt eine halbe Scheibe. Er ist eiskalt, noch geschieht nichts' });
  return L.sort((a, b) => a.wert - b.wert);
}
export const aktion = (z, gel, id) => { const l = aktionen(z, gel, id); return l.find((a) => a.geht) || l[0] || null; };

/** Was noch zu tun ist, das Nächste zuerst: { id, was, wie }. «wie» sagt, wo und wozu. Ist man allein, spricht das Spiel eine Person an, sonst alle. dran: das Ziel, das gerade dasteht, damit es nicht hin und her springt */
export function ziele(z, dran = '') {
  const S = Object.values(z.spieler).filter((p) => !p.fort), ich = S.length < 2, du = (eine, alle) => (ich ? eine : alle), summe = (k) => S.reduce((n, p) => n + (p.tasche[k] || 0), 0), T = Object.values(z.stuecke), f = z.feuer;
  const axt = S.some((p) => p.axt), hatKlinge = S.find((p) => p.tasche.klinge), fehlt = hatKlinge && fehltZurAxt(hatKlinge.tasche), stamm = T.some((s) => s.art === 'stamm' && !s.faellt), balken = Math.min(DACH.balken, z.dach.balken + T.filter((s) => s.art === 'balken').length), dicht = dachFertig(z);
  const vorRegen = z.uhr < UHR.regen, nacht = z.uhr >= UHR.nacht, hell = z.uhr >= UHR.morgen, stock = summe('stock'), voll = TASCHE.stock * S.length, sitzt = S.length > 0 && S.every((p) => p.tut?.art === 'warten'), reicht = f.rest + stock * FEUER.jeStock >= (UHR.morgen - z.uhr) * FEUER.nachts, teil = (z.uhr - UHR.nacht) / (UHR.morgen - UHR.nacht);
  const holz = menge(FEUER.holz - f.holz, FEUER.zunder - f.zunder), braucht = (was, S, G) => `Es braucht noch ${was}. ${[S > 0 && 'Stöcke liegen unter den Bäumen', G > 0 && 'trockenes Gras ist hellgelb'].filter(Boolean).join(', ').replace(/^t/, 'T')}.`.replace(/ \.$/, '');
  return [
    [axt || hatKlinge || summe('stein') > 0, 'stein', du('Such einen Feuerstein', 'Sucht einen Feuerstein'), f.an && !dicht ? `Er schimmert blaugrau im Moos. ${du('Du brauchst', 'Ihr braucht')} eine Axt und dann ein Dach, sonst löscht der Regen das Feuer.` : 'Er schimmert blaugrau im Moos, ein paar Schritte vom Zelt. Daraus wird eine Axt.'],
    [axt || hatKlinge, 'klinge', du('Schlag eine Klinge', 'Schlagt eine Klinge'), 'Auf dem flachen Stein beim Zelt.'],
    [axt, 'axt', du('Binde eine Axt', 'Bindet eine Axt'), fehlt ? braucht(fehlt, AXT.stock - hatKlinge.tasche.stock, AXT.gras - hatKlinge.tasche.gras) : 'Auf dem flachen Stein beim Zelt.'],
    [balken >= DACH.balken, ...(stamm ? ['zerlegen', du('Zerleg den Stamm', 'Zerlegt den Stamm'), 'Mit der Axt. Er gibt zwei Balken, dazu Tannenäste und Stöcke.'] : ['balken', `${du('Fälle', 'Fällt')} dünne Bäume (${balken}/${DACH.balken} Balken)`, `Für ein Dach${vorRegen ? ', bevor der Regen kommt' : ': Im Regen brennt sonst nichts'}. Dicke Bäume schafft eine Steinaxt nicht.`])],
    [z.dach.balken >= DACH.balken, 'tragen', `${du('Bring', 'Bringt')} die Balken zum Unterstand (${z.dach.balken}/${DACH.balken})`, `Das sind die Pfosten bei der Feuerstelle. ${du('Pack einen Balken an einem Ende und schleif ihn hin.', 'Packt je ein Ende, dann tragt ihr ihn zusammen.')}`],
    [dicht, 'dach', `${du('Deck', 'Deckt')} das Dach (${z.dach.aeste}/${DACH.aeste} Tannenäste)`, `Sie liegen dort, wo ${du('du Bäume zerlegt hast', 'ihr Bäume zerlegt habt')}. Ohne Dach löscht der Regen jedes Feuer.`],
    [f.an || hell || !holz, 'holz', `${du('Leg', 'Legt')} Holz und Gras auf die Feuerstelle`, braucht(holz, FEUER.holz - f.holz - stock, FEUER.zunder - f.zunder - summe('gras'))],
    [f.an || hell, 'feuer', du('Mach Feuer', 'Macht Feuer'), du('Halt E gedrückt und dreh mit A und D im Wechsel, bis es glüht. Dann hör auf und puste mit der Leertaste.', 'Eine Person bohrt mit A und D im Wechsel, die andere hält das Brett und pustet mit der Leertaste.')],
    [nacht || sitzt || stock >= (dran === 'warten' ? 3 * S.length : voll), 'vorrat', `${du('Sammle', 'Sammelt')} Stöcke für die Nacht (${stock}/${voll})`, `Jeder hält das Feuer ein Stück länger am Leben. ${du('Nachts willst du', 'Nachts wollt ihr')} nicht weit hinaus.`],
    [nacht, 'warten', sitzt ? du('Ruh dich aus, bis es dunkel wird', 'Ruht euch aus, bis es dunkel wird') : du('Setz dich ans Feuer', 'Setzt euch ans Feuer'), !sitzt ? 'Dann vergeht die Zeit schneller, bis die Nacht kommt.' : stock ? du('Braucht das Feuer Holz, legst du es im Sitzen nach.', 'Braucht das Feuer Holz, legt ihr es im Sitzen nach.') : `${du('Dein', 'Euer')} Holz ist alle. ${du('Hol', 'Holt')} noch welches, bevor es dunkel wird.`],
    [hell, 'nacht', `${du('Bring', 'Bringt')} das Feuer durch die Nacht`, !stock && !reicht ? `${du('Du hast', 'Ihr habt')} kein Holz mehr. ${du('Hol', 'Holt')} Stöcke, bevor es ausgeht, und ${du('bleib', 'bleibt')} nicht lange im Dunkeln.` : f.rest < FEUER.klein && stock ? `Es wird klein. ${du('Leg', 'Legt')} Holz nach!` : !sitzt ? `${du('Setz dich', 'Setzt euch')} dazu, dann vergeht die Nacht schneller.` : teil < 0.34 ? 'Die Nacht ist noch lang.' : teil < 0.68 ? 'Es ist mitten in der Nacht.' : 'Bald wird es hell.'],
    [z.ende === 'geschafft', 'tor', du('Folg den Spuren zum Stein', 'Folgt den Spuren zum Stein'), du(z.halb.a || z.halb.b ? 'Die erste Hälfte sitzt. Jetzt die zweite.' : stock ? 'Sie führen vom Lager in den Wald. Setz dort beide halben Scheiben ein, die erste verkeilst du mit einem Stock.' : 'Nimm einen Stock mit: Damit verkeilst du dort die erste halbe Scheibe.', 'Sie führen vom Lager in den Wald. Setzt dort eure halben Scheiben gleichzeitig ein.')],
  ].filter(([ok]) => !ok).map(([, id, was, wie]) => ({ id, was, wie }));
}
