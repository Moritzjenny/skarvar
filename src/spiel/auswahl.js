// Die eigene Figur auf der Startseite: leicht anpassen und in diesem Browser merken (später im Konto). Was es gibt, steht in AUSWAHL (src/bild/figur.js).
import { AUSWAHL, zuege } from '../bild/figur.js';
import { FARBEN } from '../gemeinsam/daten.js';
import { aussehen } from '../gemeinsam/figur.js';

const MERK = 'skarvar-figur', TITEL = { haut: 'Holz', gesicht: 'Gesicht', frisur: 'Frisur', haar: 'Haare', bart: 'Bart', kleid: 'Weste', farbe: 'Halstuch' }, LISTE = { ...AUSWAHL, farbe: FARBEN }, ZEILEN = Object.keys(TITEL).filter((k) => LISTE[k]);
const zufall = (n) => Math.floor(Math.random() * n), neu = (tag, mehr) => Object.assign(document.createElement(tag), mehr), knopf = (text, sagt, tu) => { const b = neu('button', { type: 'button', textContent: text }); b.setAttribute('aria-label', sagt); b.addEventListener('click', tu); return b; };

export class Auswahl {
  /** kasten: Hier kommen die Zeilen hinein. geaendert(wahl) nach jeder Änderung. wahl: { farbe, aussehen }, so geht sie auch zum Server */
  constructor(kasten, geaendert, { fest = false } = {}) {
    this.geaendert = geaendert; this.wahl = { farbe: 0, aussehen: aussehen(zuege(0)) }; let da = null; try { da = JSON.parse(localStorage.getItem(MERK)); } catch { /* dann halt neu */ }
    this.zeichen = ZEILEN.map((k) => { const z = neu('div', { className: 'zug' }); z.append(neu('span', { textContent: TITEL[k] })); kasten.append(z); return LISTE[k][0].startsWith('#') ? this.farben(z, k) : this.formen(z, k); });
    if (da && Number.isInteger(da.farbe)) { this.wahl = { farbe: da.farbe % FARBEN.length, aussehen: aussehen(da.aussehen) || aussehen({}) }; this.zeige(); } else { if (!fest) { this.wahl.farbe = zufall(FARBEN.length); this.wahl.aussehen = aussehen(zuege(this.wahl.farbe)); } this.zeige(); }      // Wer zum ersten Mal kommt, bekommt einen der vier Vorschläge, damit nicht alle gleich aussehen
  }
  ist(k) { return (k === 'farbe' ? this.wahl.farbe : this.wahl.aussehen[k]) % LISTE[k].length; }
  setze(k, i) { if (k === 'farbe') this.wahl.farbe = i; else this.wahl.aussehen[k] = i; this.zeige(); }
  /** Irgendeine Figur, alles gewürfelt. Bärte kommen bei den zwei feineren Gesichtern seltener vor */
  wuerfle() { const A = this.wahl.aussehen; for (const k of ZEILEN) { const i = zufall(LISTE[k].length); if (k === 'farbe') this.wahl.farbe = i; else A[k] = i; } if (A.gesicht > 1 && Math.random() < 0.75) A.bart = 0; this.zeige(); }
  zeige() { for (const z of this.zeichen) z(); try { localStorage.setItem(MERK, JSON.stringify(this.wahl)); } catch { /* geht auch ohne */ } this.geaendert(this.wahl); }
  farben(z, k) { const B = LISTE[k].map((f, i) => { const b = knopf('', `${TITEL[k]} ${i + 1}`, () => this.setze(k, i)); b.style.background = f; z.append(b); return b; }); return () => B.forEach((b, i) => b.setAttribute('aria-pressed', i === this.ist(k))); }
  formen(z, k) { const L = LISTE[k], n = neu('b'), geh = (d) => () => this.setze(k, (this.ist(k) + d + L.length) % L.length); z.append(knopf('‹', `${TITEL[k]}: vorige`, geh(-1)), n, knopf('›', `${TITEL[k]}: nächste`, geh(1))); return () => { n.textContent = L[this.ist(k)]; }; }
}
