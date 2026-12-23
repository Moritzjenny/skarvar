// Alles vor dem Spiel: das Lager mit den eigenen Figuren und Welten. Wer nicht angemeldet ist, kommt auf die Login-Seite (web/login/). Die gewählte Figur steht dahinter gross im Bild, die anderen sitzen am Feuer.
import { FARBEN, UHR } from '../gemeinsam/daten.js';
import { Auswahl, vorschlag } from './auswahl.js';
import { ladePhysik, pruefeServer } from './netz.js';

const $ = (s) => document.querySelector(s), neu = (tag, mehr = {}, ...kinder) => { const n = Object.assign(document.createElement(tag), mehr); n.append(...kinder); return n; }, knopf = (text, tu, className = 'leise') => { const b = neu('button', { type: 'button', textContent: text, className }); b.addEventListener('click', tu); return b; };
const merke = (k, w) => { try { if (w === null) localStorage.removeItem(k); else localStorage.setItem(k, w); } catch { /* geht auch ohne */ } }, gemerkt = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const SEITEN = ['titel', 'loeschen', 'figur', 'lager'], ICH = 'skarvar-ich', DRIN = 'skarvar-drin', CODE = /^#([a-z]{6})$/i;
const phase = (k) => k.ende ? 'Erste Nacht geschafft' : !k.t ? 'Noch unberührt' : k.uhr < UHR.regen ? 'Am ersten Tag' : k.uhr < UHR.nacht ? 'Im Regen' : k.uhr < UHR.morgen ? 'In der Nacht' : 'Am Morgen', gespielt = (k) => k.t >= 60 && !k.ende ? `, ${Math.round(k.t / 60)} Min. gespielt` : '';

export class Lager {
  /** zeig([figuren]): stellt sie ins Bild, die erste vorn. betritt({ ich, welt }): los geht es. Ohne welt wird nichts gesichert. wald: Neue Welten bekommen diesen Wald (zum Testen).
   *  schlicht: ohne Konto, der Knopf führt gleich ins Spiel (zum Testen) */
  constructor({ konto, zeig, betritt, wald = 0, schlicht = false }) {
    Object.assign(this, { konto, zeig, betritt, wald, schlicht, seite: '', figur: null, welt: null, entwurf: null, code: '' }); this.auswahl = new Auswahl($('#zuege'), () => this.stelle()); this.start = this.erste();
    $('#spielen').addEventListener('click', () => this.spielen()); for (const b of document.querySelectorAll('.zurueck')) b.addEventListener('click', () => this.heim());
    $('#loeschen').addEventListener('submit', (e) => { e.preventDefault(); this.loesche(); }); $('#figur').addEventListener('submit', (e) => { e.preventDefault(); this.fertig(); }); $('#wuerfel').addEventListener('click', () => this.auswahl.wuerfle());
    $('#neuewelt').addEventListener('click', () => this.tu(async () => { this.welt = await konto.neueWelt(wald); this.liste(); })); $('#neuefigur').addEventListener('click', () => this.forme()); $('#beitritt').addEventListener('submit', (e) => { e.preventDefault(); this.tritt($('#code').value.trim().toUpperCase()); }); $('#betreten').addEventListener('click', () => this.hinein());
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && ['loeschen', 'figur'].includes(this.seite) && !$('#start').hidden) this.heim(); }); addEventListener('hashchange', () => { if (!$('#start').hidden) this.erkunde(); });
  }
  /** Wer noch keine Figur hat, sieht einen Vorschlag, oder was dieser Browser aus der Zeit ohne Konten noch weiss. Wer eine hat, sieht sie sofort, noch bevor der Server geantwortet hat */
  erste() { try { this.ich = JSON.parse(gemerkt(ICH)); if (this.ich) return this.ich; const f = JSON.parse(gemerkt('skarvar-figur')); if (f) return { name: gemerkt('skarvar-name') || '', ...f }; } catch { /* dann halt neu */ } return { name: '', ...vorschlag(this.schlicht ? 0 : undefined) }; }
  melde(text) { $('#meldung').textContent = text; }
  sperre(ja) { $('#start').inert = ja; }
  zeige(seite, text = '') { this.seite = document.body.dataset.seite = seite; for (const s of SEITEN) $(`#${s}`).hidden = s !== seite; this.melde(text); this.stelle(); }
  /** Stellt ins Bild, wer gerade gemeint ist */
  stelle() { const f = this.seite === 'figur' ? { ...this.entwurf, ...this.auswahl.wahl } : this.figur || this.start; this.zeig([f, ...(this.seite === 'titel' ? [] : this.konto.figuren.filter((x) => x.id !== f.id))]); }
  /** Tut etwas, das den Server braucht. Solange ist alles gesperrt, und geht es schief, steht da, warum */
  async tu(f) { if ($('#start').inert) return null; this.sperre(true); this.melde(''); try { return await f(); } catch (e) { if (e.status === 401) this.zumLogin(e.message); else this.melde(e.message); return null; } finally { this.sperre(false); } }

  /** Zum ersten Mal: Wer ist da, und steht etwas in der Adresse? Bis die Antwort kommt, steht da, was beim letzten Mal galt, sonst noch kein Knopf */
  async beginne() { if (this.schlicht) return this.zeige('titel'); if (!this.ich) this.stelle(); else { this.zeige('lager'); $('#wer').textContent = this.ich.name; this.sperre(true); } this.da = this.hole(); await this.da; this.sperre(false); await this.erkunde(); }
  /** Fragt, was zum Konto gehört. weg: Es kam keine Antwort */
  async hole() { try { await this.konto.lade(); this.weg = false; } catch { this.weg = true; } }
  /** Eine Einladung steht hinter dem #. Sie bleibt dort, bis man in der Welt ist: So geht sie beim Neuladen nicht verloren */
  async erkunde() { this.code = location.hash.match(CODE)?.[1].toUpperCase() || this.code; if (this.seite === 'figur' && !this.konto.figuren.length) return; return this.heim(); }      // Wer schon an der ersten Figur ist, bleibt dort
  /** Hinaus auf die Login-Seite. text steht dort einmal, eine Einladung geht mit */
  zumLogin(text = '') { merke(DRIN, null); merke(ICH, null); try { sessionStorage.setItem('skarvar-text', text); } catch { /* geht auch ohne */ } location.replace(`/login/${this.code ? `#${this.code}` : ''}`); }
  raeume() { history.replaceState(null, '', location.pathname + location.search); }
  /** Zurück an den Ort, wo man hingehört: ins Lager, oder zuerst zur ersten Figur. Der Titel kommt nur noch, wenn die Konten nicht antworten. laden: zuerst nachsehen, was es Neues gibt */
  async heim(text = '', laden = false) {
    if (laden && !this.schlicht) await this.hole(); const K = this.konto; if (!this.schlicht && !this.weg && !K.da) return this.zumLogin(text); if (K.da && !K.figuren.length) return this.forme(null, text || (this.code ? 'Jemand hat dich eingeladen und wartet im Wald auf dich.' : '')); if (!K.figuren.length) { this.figur = this.welt = null; if (this.weg) $('#titeltext').textContent = 'Die Konten antworten gerade nicht. Du kannst trotzdem spielen, aber gesichert wird nichts.'; return this.zeige('titel', text); }
    this.nimm(K.figuren.find((f) => f.id === (this.figur ?? this.ich)?.id) || K.figuren[0]); if (this.code) { const c = this.code; this.code = ''; this.raeume(); try { this.welt = await K.tritt(c); text ||= `Du bist eingeladen: ${this.welt.name}.`; } catch (e) { text = e.message; } } this.welt = K.welten.find((w) => w.id === this.welt?.id) || K.welten[0] || null; this.liste(); this.zeige('lager', text); $('#betreten').focus({ preventScroll: true }); if (!this.welt?.code) ladePhysik().catch(() => {});      // Allein rechnet der Browser selbst, das lädt er schon einmal
  }

  // ---- Titel und Konto ----
  spielen() { if (this.schlicht) return this.tu(() => this.betritt({ ich: this.start })); this.forme(); }
  loesche() { const F = $('#loeschen').elements; return this.tu(async () => { await this.konto.ruf('POST', 'loeschen', { kennwort: F.kennwort.value }); F.kennwort.value = ''; this.zumLogin('Dein Konto ist gelöscht.'); }); }
  abmelden() { return this.tu(async () => { await this.konto.ruf('POST', 'abmelden'); this.zumLogin('Bis bald.'); }); }

  // ---- Figuren ----
  nimm(f) { this.figur = f; merke(ICH, JSON.stringify({ id: f.id, name: f.name, farbe: f.farbe, aussehen: f.aussehen })); this.stelle(); }
  /** f: anpassen. Ohne f eine neue */
  forme(f = null, text = '') { this.entwurf = f || (this.konto.figuren.length ? { name: '', ...vorschlag() } : this.start); $('#figur h2').textContent = f ? `${f.name} anpassen` : this.konto.figuren.length ? 'Neue Figur' : 'Wer bist du?'; $('#name').value = this.entwurf.name; $('#figur .zurueck').hidden = this.konto.da && !this.konto.figuren.length; this.auswahl.nimm(this.entwurf); this.zeige('figur', text); $('#name').focus({ preventScroll: true }); }
  /** Die Figur ist fertig. Zur ersten gibt es gleich eine Welt */
  fertig() {
    const d = { name: $('#name').value, ...this.auswahl.wahl }, { id } = this.konto.figuren.includes(this.entwurf) ? this.entwurf : {}, K = this.konto; return this.tu(async () => {
      await this.da; if (this.weg) return this.betritt({ ich: d }); const vorher = new Set(K.figuren.map((f) => f.id)); await K.ruf(id ? 'PUT' : 'POST', id ? `figuren/${id}` : 'figuren', d); this.figur = K.figuren.find((f) => id ? f.id === id : !vorher.has(f.id)); merke('skarvar-figur', null); merke('skarvar-name', null); if (!K.welten.length && !this.code) this.welt = await K.neueWelt(this.wald); await this.heim();
    });
  }

  // ---- Welten ----
  tritt(code) { if (!/^[A-Z]{6}$/.test(code)) { this.melde('Ein Code hat sechs Buchstaben.'); return $('#code').focus(); } return this.tu(async () => { this.welt = await this.konto.tritt(code); $('#code').value = ''; this.liste(); this.melde(`${this.welt.name} steht jetzt in deiner Liste.`); }); }
  /** Macht aus einer Welt eine geteilte und kopiert den Link dazu */
  ladeEin(w) { return this.tu(async () => { if (!w.code) { await pruefeServer(); await this.konto.teile(w); this.liste(); } await this.kopiere(w.code); }); }
  async kopiere(code) { const link = `${location.origin}/#${code}`; try { await navigator.clipboard.writeText(link); this.melde('Der Link ist kopiert. Schick ihn weiter, dazukommen kann man jederzeit.'); } catch { this.melde(`Schick diesen Link weiter: ${link}`); } }
  hinein() { return this.tu(async () => { this.welt ||= await this.konto.neueWelt(this.wald); await this.betritt({ ich: this.figur, welt: this.welt }); }); }

  // ---- Was auf dem Bildschirm steht ----
  /** Löschen braucht einen zweiten Klick */
  sicher(text, frage, tu) { const b = knopf(text, () => { if (b.dataset.sicher) return this.tu(tu); b.dataset.sicher = 1; b.textContent = frage; setTimeout(() => { delete b.dataset.sicher; b.textContent = text; }, 4000); }); return b; }
  liste() {
    const K = this.konto, w = this.welt, f = this.figur, zeile = (da, waehle, kopf, unten, griffe) => { const b = neu('button', { type: 'button' }, neu('b', {}, ...kopf), ...(unten ? [neu('span', { textContent: unten })] : [])); b.setAttribute('aria-pressed', da); b.addEventListener('click', waehle); return neu('li', {}, b, ...(da ? [neu('div', { className: 'griffe' }, ...griffe)] : [])); };
    $('#welten ul').replaceChildren(...K.welten.map((x) => zeile(x === w, () => { this.welt = x; this.liste(); }, [x.name], `${phase(x.kurz)}${gespielt(x.kurz)}${x.code ? `, ${x.mein ? 'geteilt' : 'zu Gast'}` : ''}`, [...(x.code ? [neu('span', { className: 'code', textContent: x.code }), knopf('Link kopieren', () => this.ladeEin(x))] : [knopf('Andere einladen', () => this.ladeEin(x))]), this.sicher(x.mein ? 'Löschen' : 'Entfernen', x.mein && x.code ? 'Für alle löschen?' : 'Wirklich?', async () => { await K.ruf('DELETE', `welten/${x.id}`); this.welt = K.welten[0] || null; this.liste(); })])));
    $('#figuren ul').replaceChildren(...K.figuren.map((x) => { const farbe = neu('i'); farbe.style.background = FARBEN[x.farbe]; return zeile(x === f, () => { this.nimm(x); this.liste(); }, [farbe, x.name], '', [knopf('Anpassen', () => this.forme(x)), ...(K.figuren.length > 1 ? [this.sicher('Löschen', 'Wirklich?', async () => { await K.ruf('DELETE', `figuren/${x.id}`); this.nimm(K.figuren[0]); this.liste(); })] : [])]); })); $('#neuefigur').hidden = K.figuren.length > 3;
    $('#wer').textContent = f.name; $('#wohin').textContent = w ? w.name : 'Eine neue Welt'; const k = K.konto; $('#kontozeile').replaceChildren(neu('span', { textContent: k.mail }), ...(k.admin ? [neu('a', { href: '/admin/', textContent: 'Admin' })] : []), knopf('Abmelden', () => this.abmelden()), knopf('Konto löschen', () => { this.zeige('loeschen'); $('#loeschen').elements.kennwort.focus({ preventScroll: true }); }), neu('a', { href: '/datenschutz/', textContent: 'Datenschutz' }));
  }
}
