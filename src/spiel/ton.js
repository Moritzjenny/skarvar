// Aller Ton ist gerechnet: Rauschen für Wind, Regen und Schritte, kurze Schläge für Holz und Stein, ein paar warme Töne für die guten Momente.
const LAUT = 0.7;
export class Ton {
  /** stumm: rechnet gar keinen Ton, für die Browserprobe */
  constructor(stumm = false) { this.a = null; this.an = true; this.stumm = stumm; this.naechste = 0; }
  /** Browser erlauben Ton erst nach einem Klick */
  start() {
    if (this.stumm) return; if (this.a) { this.a.resume?.(); return; } const A = globalThis.AudioContext || globalThis.webkitAudioContext; if (!A) return; const a = this.a = new A(), n = this.rausch = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const k = a.createDynamicsCompressor(); this.alles = a.createGain(); this.alles.gain.value = this.an ? LAUT : 0; this.alles.connect(k); k.connect(a.destination);
    this.wind = this.schleife('lowpass', 320, 0.7); this.regen = this.schleife('highpass', 1900, 0.3); this.tropfen = this.schleife('bandpass', 700, 0.6); this.feuer = this.schleife('lowpass', 210, 0.8);
    this.dunkel = a.createGain(); this.dunkel.gain.value = 0; this.dunkel.connect(this.alles); for (const f of [46, 46.7, 69.3]) { const o = a.createOscillator(); o.frequency.value = f; o.connect(this.dunkel); o.start(); }
  }
  schleife(art, f, q) { const a = this.a, s = a.createBufferSource(), x = a.createBiquadFilter(), g = a.createGain(); s.buffer = this.rausch; s.loop = true; x.type = art; x.frequency.value = f; x.Q.value = q; g.gain.value = 0; s.connect(x); x.connect(g); g.connect(this.alles); s.start(0, Math.random()); return { laut: g.gain, f: x.frequency }; }
  setze(an) { this.an = an; if (this.a) this.alles.gain.setTargetAtTime(an ? LAUT : 0, this.a.currentTime, 0.05); }
  /** Rauschstoss durch einen Filter */
  stoss(art, f, l, v, wann = 0, ziel = f) { const a = this.a, t = a.currentTime + wann, s = a.createBufferSource(), x = a.createBiquadFilter(), g = a.createGain(); s.buffer = this.rausch; x.type = art; x.frequency.setValueAtTime(f, t); x.frequency.exponentialRampToValueAtTime(Math.max(30, ziel), t + l); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + l); s.connect(x); x.connect(g); g.connect(this.alles); s.start(t, Math.random()); s.stop(t + l); }
  klang(f, l, v, wann = 0, art = 'triangle', ziel = f, an = 0.004) { const a = this.a, t = a.currentTime + wann, o = a.createOscillator(), g = a.createGain(); o.type = art; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(ziel, t + l); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + an); g.gain.exponentialRampToValueAtTime(0.0008, t + l); o.connect(g); g.connect(this.alles); o.start(t); o.stop(t + l + 0.05); }
  akkord(L, v = 0.07) { L.forEach((f, i) => { this.klang(f, 4.5, v, i * 0.22, 'triangle', f, 0.35); this.klang(f * 2, 3, v * 0.25, i * 0.22 + 0.05, 'sine', f * 2, 0.5); }); }
  /** nah: 0 (weit weg) bis 1 */
  spiele(art, nah = 1) { const v = Math.min(1, nah); if (this.a && this.an && v > 0.02) this[`_${art}`](v, 0.92 + Math.random() * 0.16); }
  _schritt(v, r) { this.stoss('lowpass', 520 * r, 0.09, 0.16 * v, 0, 180); }
  _landen(v, r) { this.stoss('lowpass', 400 * r, 0.15, 0.3 * v, 0, 120); this.klang(84 * r, 0.12, 0.16 * v, 0, 'sine', 48); }
  _nehmen(v, r) { this.klang(420 * r, 0.09, 0.12 * v, 0, 'triangle', 300); this.stoss('bandpass', 1600, 0.05, 0.08 * v); }
  _hieb(v, r) { this.klang(150 * r, 0.16, 0.5 * v, 0, 'triangle', 70); this.stoss('bandpass', 1300 * r, 0.07, 0.5 * v); }
  _stein(v, r) { this.klang(2100 * r, 0.07, 0.12 * v, 0, 'square', 1500); this.stoss('highpass', 2600, 0.06, 0.3 * v); }
  _bruch(v) { this.stoss('highpass', 1500, 0.3, 0.5 * v); this.klang(700, 0.25, 0.16 * v, 0, 'square', 180); }
  _knarren(v, r) { for (let i = 0; i < 9; i++) this.klang((90 + i * 9) * r, 0.1, 0.11 * v, i * 0.12 * (1 - i * 0.035), 'sawtooth', 70 + i * 6); }
  _wumms(v) { this.klang(74, 0.5, 0.8 * v, 0, 'sine', 32); this.stoss('lowpass', 700, 0.5, 0.5 * v, 0, 90); }
  _holz(v, r) { this.klang(210 * r, 0.12, 0.35 * v, 0, 'triangle', 120); this.stoss('bandpass', 800, 0.06, 0.2 * v); }
  _schleifen(v, r) { this.stoss('lowpass', 420 * r, 0.3, 0.14 * v, 0, 260); }
  _aechzen(v, r) { this.klang(120 * r, 0.22, 0.12 * v, 0, 'sawtooth', 92); }
  _laub(v, r) { this.stoss('bandpass', 2600 * r, 0.22, 0.22 * v, 0, 1400); }
  _puste(v) { this.stoss('bandpass', 900, 0.45, 0.32 * v, 0, 400); }
  _reiben(v, r) { this.stoss('bandpass', 1100 * r, 0.07, 0.12 * v); }
  _zischen(v) { this.stoss('highpass', 3000, 1.1, 0.3 * v); }
  _flamme(v) { this.stoss('lowpass', 300, 1.3, 0.7 * v, 0, 1200); this.akkord([146.8, 220, 293.7, 370]); }
  _warm() { this.akkord([146.8, 220, 293.7], 0.05); }
  _nacht() { this.klang(73.4, 5, 0.22, 0, 'sine', 69, 1); this.klang(110, 5, 0.06, 0.4, 'triangle', 103, 1.5); }
  _morgen() { this.akkord([146.8, 185, 220, 293.7, 440], 0.06); }
  _schluss() { this.akkord([146.8, 220, 293.7, 370, 440], 0.06); this.klang(587, 5, 0.03, 2, 'sine', 587, 1); }
  _nein(v) { this.klang(130, 0.08, 0.1 * v, 0, 'triangle', 90); }
  _kalt() { this.klang(98, 3, 0.2, 0, 'sine', 62, 0.6); }
  /** Was dauernd klingt: Wind, Regen (dumpfer unter dem Dach), das Feuer in der Nähe, und wie nah etwas im Dunkeln ist */
  stimmung({ regen, feuer, dach, dunkel, zeit }) {
    if (!this.a || !this.an) return; const t = this.a.currentTime; if (feuer > 0.1 && Math.random() < 0.09) this.stoss('bandpass', 1200 + Math.random() * 2600, 0.03 + Math.random() * 0.04, Math.max(0.001, feuer * 0.22 * Math.random())); if (t < this.naechste) return; this.naechste = t + 0.12; const s = (g, v) => g.setTargetAtTime(v, t, 0.4);
    s(this.wind.laut, 0.05 + 0.03 * Math.sin(zeit * 0.31) + 0.02 * Math.sin(zeit * 0.83) + regen * 0.03); s(this.wind.f, 300 + 110 * Math.sin(zeit * 0.23)); s(this.regen.laut, regen * (dach ? 0.028 : 0.055)); s(this.tropfen.laut, regen * (dach ? 0.05 : 0.02)); s(this.feuer.laut, feuer * 0.16); s(this.dunkel.gain, dunkel * 0.16);
  }
}
