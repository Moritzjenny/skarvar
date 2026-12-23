// Admin-Seite (skarvar.com/admin): wer spielt, wie lange und wie weit. Anmelden wie im Spiel. Hinein kommt nur, wessen Adresse in der config.php auf dem Server steht, das prüft die Schnittstelle bei jeder Abfrage.
import { $, drin, neu, ruf } from '/portal.js';

/** Farben der Halstücher wie FARBEN in src/gemeinsam/daten.js */
const TUCH = ['#b23a26', '#d29a2e', '#4f8a86', '#8a6fa8'];
const SPIELSERVER = location.hostname === 'skarvar.com' ? 'https://play.skarvar.com/welt/gesund' : '/welt/gesund';
let sortiert = 'zuletzt', runter = true, letzter = null, uhr = 0;

const mal = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const dauer = (s) => { const m = Math.round(s / 60), h = Math.floor(m / 60); return h ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };
const FORM = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }), wann = (t) => (t ? FORM.format(t * 1000).replace(',', '') : '–');
const stand = (k) => (k.ende ? 'erste Nacht geschafft' : k.t ? `${dauer(k.t)} gespielt` : 'noch unberührt');

/** spalten: [Titel, Zelle, { z: Zahl, klasse, nach: danach kann man sortieren }] */
function tabelle(id, spalten, zeilen, leer) {
  const kopf = neu('tr', {}, ...spalten.map(([titel, , { z, nach } = {}]) => { const th = neu('th', { className: z ? 'z' : '' }); if (!nach) { th.textContent = titel; return th; } const da = nach === sortiert, b = neu('button', { type: 'button', textContent: `${titel}${da ? (runter ? ' ↓' : ' ↑') : ''}` }); b.addEventListener('click', () => { if (da) runter = !runter; else { sortiert = nach; runter = nach !== 'mail'; } zeichne(); $(`#${id}`).querySelectorAll('th')[spalten.findIndex((s) => s[2]?.nach === nach)].firstChild.focus(); }); th.append(b); if (da) th.ariaSort = runter ? 'descending' : 'ascending'; return th; }));
  $(`#${id}`).replaceChildren(neu('thead', {}, kopf), neu('tbody', {}, ...(zeilen.length ? zeilen.map((r) => neu('tr', {}, ...spalten.map(([, zelle, { z, klasse } = {}]) => { const x = zelle(r); return neu('td', { className: z ? 'z' : klasse || '' }, ...(Array.isArray(x) ? x : [String(x)])); }))) : [neu('tr', {}, neu('td', { className: 'blass', colSpan: spalten.length, textContent: leer }))])));
}
const figur = (f) => { const p = neu('i', { className: 'punkt' }); p.style.background = TUCH[f.farbe] || TUCH[0]; return neu('span', { className: 'figur' }, p, f.name); };

function zeichne() {
  const d = letzter, G = d.gesamt; $('#online').hidden = !d.online.length; tabelle('online', [['Figur', (r) => r.figur || '–'], ['Welt', (r) => r.welt || '–'], ['', (r) => (r.geteilt ? 'geteilt' : 'allein')], ['Konto', (r) => r.mail]], d.online, '');
  $('#zahlen').replaceChildren(...[[G.konten, 'Konten'], [G.neu, 'neu in 7 Tagen'], [G.heute, 'da in 24 Stunden'], [G.woche, 'da in 7 Tagen'], [dauer(G.sekunden), 'gespielt'], [G.besuche, 'Besuche'], [G.figuren, 'Figuren'], [G.welten, 'Welten'], [G.geteilt, 'davon geteilt'], [G.geschafft, 'Mal die erste Nacht geschafft'], ...(G.warten ? [[G.warten, 'warten auf die Bestätigung']] : [])].map(([n, was]) => neu('div', {}, neu('b', { textContent: n }), neu('span', { textContent: was }))));
  const wert = (s) => (sortiert === 'figuren' ? s.figurenzahl : s[sortiert]), L = d.spieler.slice().sort((a, b) => (wert(a) < wert(b) ? -1 : wert(a) > wert(b) ? 1 : 0) * (runter ? -1 : 1));
  tabelle('spieler', [['Konto', (s) => [s.mail, ...(s.stand === 'aktiv' ? [] : [neu('small', { textContent: s.stand === 'wartet' ? ' noch nicht bestätigt' : ' gesperrt' })])], { nach: 'mail' }], ['Figuren', (s) => (s.figuren.length ? s.figuren.map(figur) : '–'), { nach: 'figuren' }], ['Spielzeit', (s) => dauer(s.sekunden), { z: 1, nach: 'sekunden' }], ['Besuche', (s) => s.besuche, { z: 1, nach: 'besuche' }], ['Welten', (s) => s.welten, { z: 1, nach: 'welten' }], ['geteilt', (s) => s.geteilt, { z: 1, nach: 'geteilt' }], ['Nächte geschafft', (s) => s.geschafft, { z: 1, nach: 'geschafft' }], ['dabei seit', (s) => wann(s.angelegt), { z: 1, nach: 'angelegt' }], ['zuletzt da', (s) => wann(s.zuletzt), { z: 1, nach: 'zuletzt' }]], L, 'Noch hat sich niemand registriert.');
  tabelle('tage', [['Tag', (t) => t.tag.split('-').reverse().join('.'), { klasse: 'zeit' }], ['Spieler', (t) => t.spieler, { z: 1 }], ['Besuche', (t) => t.besuche, { z: 1 }], ['Spielzeit', (t) => dauer(t.sekunden), { z: 1 }]], d.tage, 'Noch hat niemand gespielt.');
  tabelle('welten', [['Welt', (w) => w.name], ['Konto', (w) => w.mail], ['Stand', (w) => stand(w.kurz)], ['', (w) => (w.geteilt ? `geteilt${w.gaeste ? `, ${mal(w.gaeste, 'Gast', 'Gäste')}` : ''}` : 'allein')], ['zuletzt', (w) => wann(w.zuletzt), { z: 1 }]], d.welten, 'Noch gibt es keine Welten.');
}

async function hole() {
  letzter = await ruf('GET', 'admin'); zeichne(); zeige(true);
  let server = ''; try { const a = await fetch(SPIELSERVER, { cache: 'no-store', signal: AbortSignal.timeout(6000) }), t = await a.text(); if (a.ok && t.startsWith('ok ')) server = t.slice(3); } catch { /* antwortet nicht */ }
  const n = letzter.online.length; $('#lage').replaceChildren(neu('i', { className: `punkt ${server ? 'an' : 'aus'}` }), `${server ? `Spielserver läuft, Version ${server}` : 'Der Spielserver antwortet nicht. Allein spielen geht trotzdem.'} · ${n ? `${mal(n, 'Person spielt', 'Personen spielen')}` : 'Gerade spielt niemand.'}`);
}
function zeige(ja, text = '') { $('#tafel').hidden = $('#ab').hidden = !ja; $('#anmelden').hidden = ja; $('.meldung').textContent = text; clearInterval(uhr); if (ja) uhr = setInterval(() => { if (!document.hidden) hole().catch(raus); }, 30000); else $('#anmelden').elements[$('#anmelden').elements.mail.value ? 'kennwort' : 'mail'].focus({ preventScroll: true }); }
/** Ging etwas schief: Ohne Antwort bleibt stehen, was da ist. Sonst zurück zum Anmelden */
function raus(e) { if (e.status === 0 && letzter) { $('#lage').textContent = e.message; return; } letzter = null; zeige(false, e.status === 401 ? '' : e.message); }

$('#anmelden').addEventListener('submit', async (e) => { e.preventDefault(); const F = e.target.elements, b = e.target.querySelector('button'); if (b.disabled) return; b.disabled = true; $('.meldung').textContent = ''; try { await ruf('POST', 'anmelden', { mail: F.mail.value, kennwort: F.kennwort.value }); drin(true); await hole(); } catch (x) { letzter = null; zeige(false, x.message); } finally { F.kennwort.value = ''; b.disabled = false; } });
$('#abmelden').addEventListener('click', async () => { try { await ruf('POST', 'abmelden'); drin(false); letzter = null; zeige(false); } catch (x) { raus(x); } });
hole().catch(raus);
