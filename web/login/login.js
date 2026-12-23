// Das Tor zum Spiel (skarvar.com/login): anmelden, registrieren, neues Kennwort, und die Links aus den Mails. Wer drin ist, kommt auf die Startseite und damit ins Spiel.
import { $, drin, gemerkt, merke, neu, ruf } from '/portal.js';

const CODE = /^#([a-z]{6})$/i, MARKE = /^#(bestaetigen|kennwort)=([0-9a-f]{64})$/, EINLADUNG = 'skarvar-code', TEXT = 'skarvar-text';
/** Was auf dem Blatt steht, je nachdem, was man will */
const BLATT = {
  anmelden: { titel: 'Anmelden', knopf: 'Eintreten', felder: ['mail', 'kennwort'], weiter: { anlegen: 'Neu hier? Registrieren', vergessen: 'Kennwort vergessen' } },
  anlegen: { titel: 'Registrieren', dazu: 'Mit deinem Konto findest du deine Figur und deine Welten auf jedem Gerät wieder.', knopf: 'Konto anlegen', felder: ['mail', 'kennwort'], weiter: { anmelden: 'Ich habe schon ein Konto' } },
  vergessen: { titel: 'Kennwort vergessen', dazu: 'Wir schicken dir einen Link, mit dem du ein neues wählst.', knopf: 'Link schicken', felder: ['mail'], weiter: { anmelden: 'Zurück' } },
  kennwort: { titel: 'Neues Kennwort', dazu: 'Danach bist du überall sonst abgemeldet.', knopf: 'Speichern', felder: ['kennwort'] },
  post: { titel: 'Schau in deine Mails', knopf: '', felder: [], weiter: { anmelden: 'Zum Anmelden' } },
};
const F = $('#blatt'), { mail, kennwort, webseite } = F.elements, los = F.querySelector('[type=submit]'), melde = (text, gut = false) => { const m = $('.meldung'); m.textContent = text; m.classList.toggle('gut', gut); };
let art = '', offen = false, marke = '', gast = null;

function blatt(neuArt, dazu = '') {
  art = neuArt; const B = BLATT[art]; F.hidden = false; F.querySelector('h2').textContent = B.titel; $('#dazu').textContent = dazu || (art === 'anlegen' && gast ? `${gast} ist noch hier. Leg ein Konto an, dann kommen deine Figuren und Welten mit.` : B.dazu || ''); $('#dazu').hidden = !$('#dazu').textContent;
  for (const x of [mail, kennwort]) { const da = B.felder.includes(x.name); x.closest('label').hidden = x.disabled = !da; } kennwort.value = ''; const frisch = ['anlegen', 'kennwort'].includes(art); kennwort.autocomplete = frisch ? 'new-password' : 'current-password'; kennwort.minLength = frisch ? 10 : 0; F.querySelector('small').hidden = !frisch;
  los.textContent = B.knopf; los.hidden = !B.knopf; F.querySelector('.weiter').replaceChildren(...Object.entries(B.weiter || {}).filter(([a]) => a !== 'anlegen' || offen).map(([a, text]) => { const b = neu('button', { type: 'button', className: 'leise', textContent: text }); b.addEventListener('click', () => { melde(''); blatt(a); }); return b; }));
  (B.felder[0] === 'mail' && !mail.value ? mail : B.felder.includes('kennwort') ? kennwort : mail).focus({ preventScroll: true });
}
/** Angemeldet: weiter ins Spiel, mit einer Einladung gleich in diese Welt */
function hinein() { const code = gemerkt(EINLADUNG); merke(EINLADUNG, null); drin(true); location.replace(`/${code ? `#${code}` : ''}`); }

F.addEventListener('submit', async (e) => {
  e.preventDefault(); if (los.disabled) return; los.disabled = true; melde('');
  try {
    await ruf('POST', art, art === 'kennwort' ? { kennwort: kennwort.value, marke } : { mail: mail.value, kennwort: kennwort.value, webseite: webseite.value }); if (art === 'anlegen') blatt('post', `Wir haben ${mail.value.trim()} geschrieben. Mit dem Link in der Mail geht es gleich weiter. Er gilt 48 Stunden.`); else if (art === 'vergessen') blatt('post', 'Gibt es zu dieser Adresse ein Konto, ist der Link unterwegs. Er gilt eine Stunde.'); else hinein();
  } catch (x) { melde(x.message); if (art === 'anmelden') { kennwort.value = ''; kennwort.focus(); } } finally { los.disabled = false; }
});

/** Zuerst, was in der Adresse steht: der Link aus einer Mail oder eine Einladung. Dann, ob man schon angemeldet ist */
async function beginne() {
  const [, code] = location.hash.match(CODE) || [], [, zweck, m] = location.hash.match(MARKE) || []; if (location.hash) history.replaceState(null, '', location.pathname); if (code) merke(EINLADUNG, code.toUpperCase()); $('#satz').hidden = !gemerkt(EINLADUNG);
  let text = ''; try { text = sessionStorage.getItem(TEXT) || ''; sessionStorage.removeItem(TEXT); } catch { /* geht auch ohne */ }
  if (zweck === 'kennwort') { marke = m; return blatt('kennwort'); }
  if (zweck) try { await ruf('POST', 'bestaetigen', { marke: m }); return hinein(); } catch (x) { text = x.message; }
  try { const d = await ruf('GET', 'ich'); offen = d.offen; if (d.konto && !d.konto.gast) return hinein(); gast = d.figuren?.[0]?.name || null; } catch (x) { text = x.message; }
  drin(false); blatt(gast && offen ? 'anlegen' : 'anmelden'); melde(text, text === 'Bis bald.');
}
addEventListener('hashchange', beginne); beginne();
