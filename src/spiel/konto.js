// Konto, Figuren und Welten: spricht mit der Schnittstelle auf dem Webserver (api/). Auch wer sich nie anmeldet, hat eines: als Gast, es hängt nur an diesem Browser.
import { frisch } from '../gemeinsam/stand.js';
const VORN = ['Nebel', 'Krähen', 'Fuchs', 'Moos', 'Raben', 'Birken', 'Wolfs', 'Eulen', 'Harz', 'Frost', 'Luchs', 'Farn', 'Torf', 'Dachs', 'Erlen', 'Hirsch', 'Sturm', 'Elster', 'Grau'], HINTEN = ['grund', 'holz', 'moor', 'tal', 'hang', 'wald', 'furt', 'heide', 'stein', 'kamm', 'bach'];
/** Der Name einer Welt gehört zu ihrem Wald */
export const weltname = (seed) => VORN[seed % VORN.length] + HINTEN[Math.floor(seed / VORN.length) % HINTEN.length];

export class Konto {
  /** konto: { mail, gast }, oder null, wenn hier noch niemand war. offen: Kann man ein Konto anlegen? */
  constructor() { Object.assign(this, { konto: null, offen: false, figuren: [], welten: [] }); }
  /** Was die Antwort an Konto, Figuren und Welten enthält, gilt sofort. Ein Fehler hat einen Text, den man zeigen kann, und einen status (0: keine Antwort) */
  async ruf(art, weg, d, mehr = {}) {
    let a = null, x = null; try { a = await fetch(`/api/${weg}`, { method: art, headers: { 'X-Skarvar': '1', ...(d && { 'Content-Type': 'application/json' }) }, body: d && JSON.stringify(d), cache: 'no-store', signal: AbortSignal.timeout(15000), ...mehr }); x = await a.json(); } catch { /* keine Antwort, oder eine, die nicht von uns ist */ }
    if (!a || !x || typeof x !== 'object') throw Object.assign(new Error('Der Server antwortet gerade nicht. Bitte versuch es gleich nochmals.'), { status: 0 }); if (!a.ok) throw Object.assign(new Error(x.fehler || 'Da ist etwas schiefgegangen.'), { status: a.status });
    for (const k of ['konto', 'offen', 'figuren', 'welten']) if (k in x) this[k] = x[k]; if (!this.konto) this.figuren = this.welten = []; return x;
  }
  lade() { return this.ruf('GET', 'ich'); }
  /** Eine frische Welt. Sie steht danach zuoberst in der Liste. seed: ein bestimmter Wald, nur zum Testen */
  async neueWelt(seed = 0) { let s = seed; for (let i = 0; !s || (!seed && i < 40 && this.welten.some((w) => w.name === weltname(s))); i++) s = 1 + Math.floor(Math.random() * 1e6); await this.ruf('POST', 'welten', { name: weltname(s), stand: JSON.stringify(frisch(s)), kurz: {} }); return this.welten.find((w) => w.mein && !w.code && w.name === weltname(s)); }
  /** Zum Alleinspielen: { lauf, stand }. Ist die Welt geteilt: { code } */
  async oeffne(w) { return w.code ? { code: w.code } : this.ruf('POST', `welten/${w.id}/oeffnen`); }
  /** eilig: Die Seite geht vielleicht gerade zu. Der Browser schickt es dann trotzdem noch ab */
  sichere(w, lauf, d, eilig) { return this.ruf('PUT', `welten/${w.id}`, { lauf, ...d }, eilig ? { keepalive: true } : {}); }
  /** Ab jetzt kann man mit dem Code dazukommen */
  async teile(w) { w.code ||= (await this.ruf('POST', `welten/${w.id}/teilen`)).code; return w.code; }
  async tritt(code) { await this.ruf('POST', 'beitreten', { code }); return this.welten.find((w) => w.code === code); }
}
