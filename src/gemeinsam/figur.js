// Was zu einer Figur gehört und mit ihr mitgeht: Name, Schalfarbe, Aussehen, Tasche, Axt (Klinge und Axt mit ihrer Stufe, 0 heisst keine). Nur hier steht, was man später speichern und laden kann.
// Alles andere an einer Person (Ort, Wärme, was sie gerade tut) gehört zur Runde.
import { MAX_SPIELER, TASCHE } from './daten.js';
/** Was man am Anfang wählt, je eine Nummer. Was es zur Auswahl gibt, steht in AUSWAHL (src/bild/figur.js) */
export const ZUEGE = ['haut', 'gesicht', 'haar', 'frisur', 'bart', 'kleid'];
/** Nur gültige Nummern. Ohne Angabe null: Dann gilt der Vorschlag zur Schalfarbe */
export const aussehen = (o) => o && typeof o === 'object' ? Object.fromEntries(ZUEGE.map((k) => [k, Number.isInteger(o[k]) && o[k] >= 0 && o[k] < 16 ? o[k] : 0])) : null;
export const neueFigur = (name, farbe = 0, aus = null) => ({ name: String(name || 'Namenlos').slice(0, 14), farbe, aussehen: aussehen(aus), tasche: { stein: 0, stock: 0, gras: 0, ast: 0, klinge: 0 }, axt: 0 });
export const sichere = (p) => ({ name: p.name, farbe: p.farbe, aussehen: p.aussehen && { ...p.aussehen }, tasche: { ...p.tasche }, axt: p.axt });
/** Aus Gespeichertem wird wieder eine gültige Figur, auch wenn darin Unsinn steht */
export function lade(o) { const f = neueFigur(o?.name, Number.isInteger(o?.farbe) && o.farbe >= 0 && o.farbe < MAX_SPIELER ? o.farbe : 0, o?.aussehen); for (const k in f.tasche) f.tasche[k] = Math.min(TASCHE[k] ?? 3, Math.max(0, Math.floor(+o?.tasche?.[k]) || 0)); f.axt = [1, 2, 3].includes(o?.axt) ? o.axt : 0; return f; }
