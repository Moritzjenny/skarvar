// Hält das Bild flüssig: Kommt der Rechner nicht nach, bekommt die Szene weniger Bildpunkte. Das fertige Bild behält seine Grösse, das Glätten füllt die Lücken. Erst ganz unten wird auch das fertige Bild kleiner.
// Ob noch Luft nach oben ist, verrät kein Browser zuverlässig. Darum probiert sie ab und zu eine Stufe mehr und merkt sich, welche zu viel war.
const LANGSAM = 18.2, FRISCH = 1.9e6, KURZ = 8, LANG = 240;      // Millisekunden je Bild im Mittel, Bildpunkte der Szene am Anfang, Sekunden bis zum nächsten Versuch
/** Von ganz einfach bis ganz scharf. klein: Anteil der Szene am fertigen Bild, in jeder Richtung. fein: wie weit die schönen Fassungen von Bäumen und Kraut reichen. strahlen: Licht im Nebel. ganz: Grösse des fertigen Bilds */
export const STUFEN = [[0.5, 0.5, false, 0.65], [0.5, 0.5, false, 0.8], [0.5, 0.5, false, 1], [0.5, 0.5, true, 1], [0.5, 0.75, true, 1], ...[0.5, 0.55, 0.6, 0.66, 0.73, 0.8, 0.89, 1].map((k) => [k, 1, true, 1])], ANFANG = 5;

export class Guete {
  /** punkte: Grösse des fertigen Bilds */
  constructor(punkte) { const k = Math.sqrt(FRISCH / punkte); let i = ANFANG; while (i < STUFEN.length - 1 && STUFEN[i + 1][0] <= k) i++; this.setze(i); this.bild = 16; this.warte = 1.5; this.ruhig = 0; this.zuviel = 99; this.sperre = KURZ; this.anfang = null; }
  setze(i) { const alt = this.stufe; this.stufe = Math.max(0, Math.min(STUFEN.length - 1, i)); [this.klein, this.fein, this.strahlen, this.ganz] = STUFEN[this.stufe]; return this.stufe !== alt; }
  /** ms: Zeit seit dem letzten Bild. Gibt true zurück, wenn sich etwas geändert hat */
  miss(ms) {
    if (ms > 250) return false; const s = ms / 1000; this.bild += (ms - this.bild) * 0.05; this.warte -= s; this.ruhig += s; if (this.warte > 0) return false;
    if (this.bild > LANGSAM) {
      this.ruhig = 0; this.warte = 1.4; this.anfang ||= { stufe: this.stufe, bild: this.bild };
      if (this.stufe) { if (this.stufe >= this.zuviel) this.sperre = Math.min(LANG, this.sperre * 2); this.zuviel = this.stufe; return this.setze(this.stufe - (this.bild > 30 ? 3 : this.bild > 22 ? 2 : 1)); }
      // Ganz unten und kaum schneller: Dann liegt es nicht am Bild, sondern etwa am Stromsparen des Rechners. Also lieber wieder schön
      this.warte = 45; if (this.bild < this.anfang.bild * 0.85) return false; const { stufe } = this.anfang; this.anfang = null; return this.setze(stufe);
    }
    if (this.ruhig < (this.stufe + 1 >= this.zuviel ? this.sperre : 4)) return false;
    if (this.stufe >= this.zuviel) { this.zuviel = 99; this.sperre = KURZ; } this.anfang = null; this.ruhig = 0; this.warte = 1.4; return this.setze(this.stufe + (this.stufe + 2 < this.zuviel ? 2 : 1));
  }
}
