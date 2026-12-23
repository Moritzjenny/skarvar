// Alle Zahlen und Texte der Regeln. Hier wird am Gleichgewicht geschraubt.
export const VERSION = '0.2';
/** Fingerabdruck der Regeln und der Meldungen, beim Packen eingesetzt (scripts/bau.mjs). Browser und Server müssen denselben haben. Ungepackt leer */
export const ABDRUCK = typeof REGELN_ABDRUCK === 'undefined' ? '' : REGELN_ABDRUCK;
export const MAX_SPIELER = 4;

/** Der Ablauf in Sekunden: grauer Nachmittag, Dämmerung mit Regen, Nacht, dann der Morgen */
export const UHR = { regen: 330, nacht: 450, morgen: 600, ende: 640 };
export const TEMPO = { gehen: 3.6, rennen: 5.6, tragen: 3.2, schleifen: 1.8, warten: 6, wartenTag: 10 };      // warten: So viel schneller läuft die Uhr, wenn alle am Feuer sitzen, wartenTag: vor der Nacht
export const SPRUNG = { auf: 4.6, fall: 14 };      // Tempo beim Abspringen und Fall: gut 70 cm hoch, 0,65 Sekunden in der Luft, im Rennen gut drei Meter weit

export const TASCHE = { stein: 3, stock: 5, gras: 10, ast: 3 };      // Fünf Stöcke und ein volles Feuer reichen einer Person nicht bis zum Morgen. Zu zweit reicht es knapp, wenn bei Einbruch der Nacht alles voll ist
export const AXT = { stock: 1, gras: 3, dauer: 2 };
/** Drei Stufen: 1 grob, 2 gut, 3 sauber. Es zählt, wie viele Zellen der Klinge beim Schlagen verloren gehen. hiebe: so viele braucht eine Axt dieser Stufe für einen Baum */
export const KLINGE = { bricht: 4, hiebe: [0, 13, 10, 8], namen: ['', 'grobe', 'gute', 'saubere'], guete: (weg) => (weg <= 0 ? 3 : weg <= 2 ? 2 : 1) };
export const BAUM = { wechsel: 2, pause: 0.6, zerlegen: 4, balken: 2, aeste: 4, stoecke: 3 };      // wechsel: So viel zählt ein Hieb, wenn vorher jemand anderes geschlagen hat
export const BALKEN = { l: 3.2, r: 0.17, griff: 2.7, reisst: 1.5, hand: 0.55 };      // griff: Abstand der beiden Leute; reisst: so weit daneben, dann fällt er; hand: Höhe des Endes beim Schleifen
export const DACH = { balken: 3, aeste: 6 };
/** Ein Feuer brennt «rest» Sekunden. Bis zur Nacht vergehen sie nur «tags» so schnell, damit der Vorrat für die Nacht bleibt, danach «nachts», im Regen ohne Dach «nass». Unter «klein» braucht es Holz, dann läuft auch die Zeit wieder normal.
 * Allein: Brett mit dem Fuss halten, die Glut kühlt schnell, zum Pusten kurz absetzen. Hält jemand das Brett, gelten die Werte mit «Gehalten» */
export const FEUER = { holz: 3, zunder: 2, dreh: 0.055, drehGehalten: 0.09, kuehlt: 0.15, kuehltGehalten: 0.04, rutscht: 0.5, absetzen: 0.35, glut: 0.75, puste: 3, jeStock: 14, voll: 60, klein: 20, tags: 0.25, nachts: 1.2, nass: 3, weite: 4.5 };
export const TOR = { zeit: 2.5, keil: 3.5 };      // zeit: beide Hälften sitzen gleichzeitig; keil: so lange dauert es, eine Hälfte allein mit einem Stock zu verkeilen
/** Je Sekunde. Am Abend kühlt man langsam aus (abend), bei Einbruch der Nacht schneller (nacht), nach «sinkt» Sekunden ist es so kalt wie «tief» */
export const WAERME = { feuer: 5, tag: 1.2, abend: 0.3, nacht: 0.75, tief: 1.75, sinkt: 45, nass: 0.35, augen: 4, wecken: 4, danach: 35 };

export const NAMEN = { stein: 'Feuerstein', stock: 'Stock', gras: 'Trockenes Gras', ast: 'Tannenast' };
export const FARBEN = ['#b23a26', '#d29a2e', '#4f8a86', '#8a6fa8'];              // die Schals
