// Alles vor dem Spiel: Titel, Anmelden und das Lager mit den eigenen Figuren und Welten. Die gewählte Figur steht dahinter gross im Bild, die anderen sitzen am Feuer.
import { FARBEN, UHR } from '../gemeinsam/daten.js';
import { Auswahl, vorschlag } from './auswahl.js';
import { ladePhysik, pruefeServer } from './netz.js';

const $ = (s) => document.querySelector(s), neu = (tag, mehr = {}, ...kinder) => { const n = Object.assign(document.createElement(tag), mehr); n.append(...kinder); return n; }, knopf = (text, tu, className = 'leise') => { const b = neu('button', { type: 'button', textContent: text, className }); b.addEventListener('click', tu); return b; };
const merke = (k, w) => { try { if (w === null) localStorage.removeItem(k); else localStorage.setItem(k, w); } catch { /* geht auch ohne */ } }, gemerkt = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const SEITEN = ['titel', 'anmeldung', 'figur', 'lager'], ICH = 'skarvar-ich', CODE = /^#([a-z]{6})$/i, MARKE = /^#(bestaetigen|kennwort)=([0-9a-f]{64})$/;
/** Was auf dem Anmeldeblatt steht, je nachdem, was man will */
const BLATT = {
  anmelden: { titel: 'Anmelden', knopf: 'Anmelden', felder: ['mail', 'kennwort'], weiter: { anlegen: 'Neu hier? Konto anlegen', vergessen: 'Kennwort vergessen' } },
  anlegen: { titel: 'Konto anlegen', text: 'Damit findest du deine Figuren und Welten auf jedem Gerät wieder. Was du hier schon gespielt hast, kommt mit.', knopf: 'Konto anlegen', felder: ['mail', 'kennwort'], weiter: { anmelden: 'Ich habe schon eines' }, danach: 'Schau in deine Mails: Mit dem Link darin geht es weiter. Bis dahin kannst du als Gast spielen.' },
  vergessen: { titel: 'Kennwort vergessen', text: 'Wir schicken dir einen Link, mit dem du ein neues wählst.', knopf: 'Link schicken', felder: ['mail'], weiter: { anmelden: 'Doch anmelden' }, danach: 'Gibt es zu dieser Adresse ein Konto, ist der Link unterwegs.' },
  kennwort: { titel: 'Neues Kennwort', text: 'Danach bist du überall sonst abgemeldet.', knopf: 'Speichern', felder: ['kennwort'] },
  loeschen: { titel: 'Konto löschen', text: 'Das löscht deine Figuren und Welten, auch für alle, die dort mitspielen. Zurückholen lässt sich nichts.', knopf: 'Alles löschen', felder: ['kennwort'] },
};
const phase = (k) => k.ende ? 'Erste Nacht geschafft' : !k.t ? 'Noch unberührt' : k.uhr < UHR.regen ? 'Am ersten Tag' : k.uhr < UHR.nacht ? 'Im Regen' : k.uhr < UHR.morgen ? 'In der Nacht' : 'Am Morgen', gespielt = (k) => k.t >= 60 && !k.ende ? `, ${Math.round(k.t / 60)} Min. gespielt` : '';

export class Lager {
  /** zeig([figuren]): stellt sie ins Bild, die erste vorn. betritt({ ich, welt }): los geht es. Ohne welt wird nichts gesichert. wald: Neue Welten bekommen diesen Wald (zum Testen).
   *  schlicht: ohne Konto, der Knopf führt gleich ins Spiel (zum Testen) */
  constructor({ konto, zeig, betritt, wald = 0, schlicht = false }) {
    Object.assign(this, { konto, zeig, betritt, wald, schlicht, seite: '', figur: null, welt: null, entwurf: null, code: '' }); this.auswahl = new Auswahl($('#zuege'), () => this.stelle()); this.start = this.erste();
    $('#spielen').addEventListener('click', () => this.spielen()); $('#anmelden').addEventListener('click', () => this.blatt('anmelden')); for (const b of document.querySelectorAll('.zurueck')) b.addEventListener('click', () => this.heim());
    $('#anmeldung').addEventListener('submit', (e) => { e.preventDefault(); this.sende(); }); $('#figur').addEventListener('submit', (e) => { e.preventDefault(); this.fertig(); }); $('#wuerfel').addEventListener('click', () => this.auswahl.wuerfle());
    $('#neuewelt').addEventListener('click', () => this.tu(async () => { this.welt = await konto.neueWelt(wald); this.liste(); })); $('#neuefigur').addEventListener('click', () => this.forme()); $('#beitritt').addEventListener('submit', (e) => { e.preventDefault(); this.tritt($('#code').value.trim().toUpperCase()); }); $('#betreten').addEventListener('click', () => this.hinein());
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && ['anmeldung', 'figur'].includes(this.seite) && !$('#start').hidden) this.heim(); }); addEventListener('hashchange', () => { if (!$('#start').hidden) this.erkunde(); });
  }
  /** Wer noch keine Figur hat, sieht einen Vorschlag, oder was dieser Browser aus der Zeit ohne Konten noch weiss. Wer eine hat, sieht sie sofort, noch bevor der Server geantwortet hat */
  erste() { try { this.ich = JSON.parse(gemerkt(ICH)); if (this.ich) return this.ich; const f = JSON.parse(gemerkt('skarvar-figur')); if (f) return { name: gemerkt('skarvar-name') || '', ...f }; } catch { /* dann halt neu */ } return { name: '', ...vorschlag(this.schlicht ? 0 : undefined) }; }
  melde(text) { $('#meldung').textContent = text; }
  sperre(ja) { $('#start').inert = ja; }
  zeige(seite, text = '') { this.seite = document.body.dataset.seite = seite; for (const s of SEITEN) $(`#${s}`).hidden = s !== seite; this.melde(text); this.stelle(); }
  /** Stellt ins Bild, wer gerade gemeint ist */
  stelle() { const f = this.seite === 'figur' ? { ...this.entwurf, ...this.auswahl.wahl } : this.figur || this.start; this.zeig([f, ...(this.seite === 'titel' ? [] : this.konto.figuren.filter((x) => x.id !== f.id))]); }
  /** Tut etwas, das den Server braucht. Solange ist alles gesperrt, und geht es schief, steht da, warum */
  async tu(f) { if ($('#start').inert) return null; this.sperre(true); this.melde(''); try { return await f(); } catch (e) { if (e.status === 401 && this.seite !== 'anmeldung') { Object.assign(this.konto, { konto: null, figuren: [], welten: [] }); this.heim(e.message); } else this.melde(e.message); return null; } finally { this.sperre(false); } }

  /** Zum ersten Mal: Wer ist da, und steht etwas in der Adresse? Bis die Antwort kommt, steht da, was beim letzten Mal galt */
  async beginne() { if (this.schlicht) return this.zeige('titel'); this.zeige(this.ich ? 'lager' : 'titel'); if (this.ich) { $('#wer').textContent = this.ich.name; this.sperre(true); } this.da = this.hole(); await this.da; this.sperre(false); await this.erkunde(); }
  /** Fragt, was zum Konto gehört. weg: Es kam keine Antwort */
  async hole() { try { await this.konto.lade(); this.weg = false; } catch { this.weg = true; } }
  /** Links aus Mails und Einladungen stehen hinter dem #. Eine Einladung bleibt dort, bis man in der Welt ist: So geht sie beim Neuladen nicht verloren */
  async erkunde() {
    const [, code] = location.hash.match(CODE) || [], [, art, marke] = location.hash.match(MARKE) || []; if (art) this.raeume(); this.code = code?.toUpperCase() || this.code; if (art === 'kennwort') { this.marke = marke; return this.blatt('kennwort'); }
    let text = ''; if (art) try { await this.konto.ruf('POST', 'bestaetigen', { marke }); text = 'Dein Konto ist bereit.'; } catch (e) { text = e.message; } if (this.seite === 'figur' && !this.konto.figuren.length) return; return this.heim(text);      // Wer schon an der ersten Figur ist, bleibt dort
  }
  raeume() { history.replaceState(null, '', location.pathname + location.search); }
  /** Zurück an den Ort, wo man hingehört: ohne Konto zum Titel, sonst ins Lager. laden: zuerst nachsehen, was es Neues gibt */
  async heim(text = '', laden = false) {
    if (laden && !this.schlicht) await this.hole(); const K = this.konto; if (K.konto && !K.konto.gast && !K.figuren.length) return this.forme(null, text); if (!K.figuren.length) { this.figur = this.welt = null; if (!this.weg && !this.schlicht) merke(ICH, null); $('#anmelden').hidden = !K.offen; $('#titeltext').textContent = this.weg ? 'Die Konten antworten gerade nicht. Du kannst trotzdem spielen, aber gesichert wird nichts.' : this.code ? 'Jemand hat dich eingeladen und wartet im Wald auf dich.' : 'Du kannst sofort losspielen, auch ohne Konto. Allein geht alles, zu zweit geht es leichter.'; return this.zeige('titel', text); }
    this.nimm(K.figuren.find((f) => f.id === (this.figur ?? this.ich)?.id) || K.figuren[0]); if (this.code) { const c = this.code; this.code = ''; this.raeume(); try { this.welt = await K.tritt(c); text ||= `Du bist eingeladen: ${this.welt.name}.`; } catch (e) { text = e.message; } } this.welt = K.welten.find((w) => w.id === this.welt?.id) || K.welten[0] || null; this.liste(); this.zeige('lager', text); $('#betreten').focus({ preventScroll: true }); if (!this.welt?.code) ladePhysik().catch(() => {});      // Allein rechnet der Browser selbst, das lädt er schon einmal
  }

  // ---- Titel und Anmelden ----
  spielen() { if (this.schlicht) return this.tu(() => this.betritt({ ich: this.start })); this.forme(); }
  blatt(art) {
    const B = BLATT[art], F = $('#anmeldung'), [mail, wort] = [F.elements.mail, F.elements.kennwort]; this.art = art; F.querySelector('h2').textContent = B.titel; F.querySelector('p').textContent = B.text || ''; for (const x of [mail, wort]) { const da = B.felder.includes(x.name); x.parentNode.hidden = x.disabled = !da; } wort.value = ''; wort.autocomplete = ['anlegen', 'kennwort'].includes(art) ? 'new-password' : 'current-password'; wort.minLength = wort.autocomplete === 'new-password' ? 10 : 0; F.querySelector('small').hidden = !wort.minLength;
    F.querySelector('[type=submit]').textContent = B.knopf; F.querySelector('.weiter').replaceChildren(...Object.entries(B.weiter || {}).filter(([a]) => a !== 'anlegen' || this.konto.offen).map(([a, text]) => knopf(text, () => this.blatt(a)))); this.zeige('anmeldung'); (B.felder[0] === 'mail' && !mail.value ? mail : wort.disabled ? mail : wort).focus({ preventScroll: true });
  }
  sende() { const F = $('#anmeldung').elements, art = this.art, d = { mail: F.mail.value, kennwort: F.kennwort.value, webseite: F.webseite.value }; return this.tu(async () => { await this.konto.ruf('POST', art, art === 'kennwort' ? { kennwort: d.kennwort, marke: this.marke } : d); F.kennwort.value = ''; this.figur = null; await this.heim(art === 'kennwort' ? 'Das neue Kennwort gilt.' : art === 'loeschen' ? 'Dein Konto ist gelöscht.' : BLATT[art].danach || ''); }); }
  abmelden() { return this.tu(async () => { await this.konto.ruf('POST', 'abmelden'); await this.heim('Bis bald.'); }); }

  // ---- Figuren ----
  nimm(f) { this.figur = f; merke(ICH, JSON.stringify({ id: f.id, name: f.name, farbe: f.farbe, aussehen: f.aussehen })); this.stelle(); }
  /** f: anpassen. Ohne f eine neue */
  forme(f = null, text = '') { this.entwurf = f || (this.konto.figuren.length ? { name: '', ...vorschlag() } : this.start); $('#figur h2').textContent = f ? `${f.name} anpassen` : this.konto.figuren.length ? 'Neue Figur' : 'Wer bist du?'; $('#name').value = this.entwurf.name; $('#figur .zurueck').hidden = this.konto.konto?.gast === false && !this.konto.figuren.length; this.auswahl.nimm(this.entwurf); this.zeige('figur', text); $('#name').focus({ preventScroll: true }); }
  /** Die Figur ist fertig. Wer zum ersten Mal hier ist, bekommt jetzt ein Gastkonto und die erste Welt */
  fertig() {
    const d = { name: $('#name').value, ...this.auswahl.wahl }, { id } = this.konto.figuren.includes(this.entwurf) ? this.entwurf : {}, K = this.konto; return this.tu(async () => {
      await this.da; if (this.weg) return this.betritt({ ich: d }); if (!K.konto) await K.ruf('POST', 'gast'); const vorher = new Set(K.figuren.map((f) => f.id)); await K.ruf(id ? 'PUT' : 'POST', id ? `figuren/${id}` : 'figuren', d); this.figur = K.figuren.find((f) => id ? f.id === id : !vorher.has(f.id)); merke('skarvar-figur', null); merke('skarvar-name', null); if (!K.welten.length && !this.code) this.welt = await K.neueWelt(this.wald); await this.heim();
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
    $('#wer').textContent = f.name; $('#wohin').textContent = w ? w.name : 'Eine neue Welt'; const k = K.konto; $('#kontozeile').replaceChildren(neu('span', { textContent: k.gast ? 'Du spielst als Gast, nur in diesem Browser.' : k.mail }), ...(!k.gast ? [knopf('Abmelden', () => this.abmelden()), knopf('Konto löschen', () => this.blatt('loeschen'))] : K.offen ? [knopf('Konto anlegen', () => this.blatt('anlegen')), knopf('Anmelden', () => this.blatt('anmelden'))] : []));
  }
}
