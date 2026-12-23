// Alles, was über dem Bild steht: Ziel, Wärme, Taschen, Handgriffe, Namen, Zurufe. Bewusst wenig.
import * as THREE from 'three';
import { AXT, FARBEN, FEUER, KLINGE, NAMEN, TASCHE, TOR, UHR, WAERME } from '../gemeinsam/daten.js';
import { leute, platz, ziele } from '../gemeinsam/aktionen.js';
const $ = (s) => document.querySelector(s), schreib = (n, t) => { if (n.textContent !== t) n.textContent = t; }, V = new THREE.Vector3(), svg = (x) => `<svg viewBox="0 0 24 24" aria-hidden="true">${x}</svg>`;
const ICON = {
  stein: svg('<path fill="#5b6b7d" d="M3 17 7 7l10-3 5 9-4 8H8z"/><path fill="#9db1c6" d="m7 7 10-3-3 9-7 1z"/>'), stock: svg('<path fill="#9a6a42" d="M2 19 18 4l3 2L5 22z"/><path fill="#d2a56c" d="m18 4 3 2-2 2-3-2z"/><path fill="#9a6a42" d="m11 11-1-6 2-1 1 5z"/>'),
  gras: svg('<path fill="#d8b866" d="M11 22 3 7l9 11L10 2l5 15 6-12-7 17z"/>'), ast: svg('<path fill="#7d8c3c" d="M2 21 22 3l-2 8-4 1 1 4h-6l-2 4-4-1z"/><path stroke="#8d4b36" stroke-width="1.8" fill="none" d="M2 22 20 5"/>'),
  klinge: svg('<path fill="#9db1c6" d="m12 1 5 10-4 12-5-9z"/><path fill="#5b6b7d" d="m12 1 1 22-5-9z"/>'), axt: svg('<path fill="#9a6a42" d="M4 21 16 5l2 1L7 23z"/><path fill="#9db1c6" d="m11 3 10 2-1 9-8-4z"/><path fill="#5b6b7d" d="m11 3 10 2-9 5z"/>'),
};
const DAUERT = { binden: 'Du bindest die Axt', wecken: 'Halt durch, gleich ist es warm', warten: 'Du sitzt am Feuer. Lauf los, um aufzustehen' }, MEHR = { stein: 'Feuerstein', stock: 'Stöcke', gras: 'Gras', ast: 'Äste' }, EINS = { ...NAMEN, gras: 'Gras' };

export class Anzeige {
  constructor() { this.wann = 0; this.gesehen = new Set(); this.dran = ''; }
  beginne() { this.gesehen.clear(); this.leere(); this.dran = ''; this.haken = 0; $('#ziel').className = ''; }
  leere() { $('#rufe').replaceChildren(); $('#namen').replaceChildren(); this.satz(''); this.wann = 0; }
  /** Kurzer Zuruf in der Bildmitte. einmal: nur beim ersten Mal */
  rufe(text, einmal) { if (einmal) { if (this.gesehen.has(einmal)) return; this.gesehen.add(einmal); } const R = $('#rufe'), p = document.createElement('p'); p.textContent = text; if (R.children.length > 2) R.firstChild.remove(); R.append(p); setTimeout(() => p.remove(), 5000); }
  /** Erzählender Satz in den Szenen */
  satz(text, unten = true) { if (this.text === text) return; this.text = text; const p = $('#text p'); if (text) p.textContent = text; p.className = text ? 'da' : ''; $('#text').className = unten ? 'unten' : ''; }
  wackle() { const h = $('#hinweis'); h.classList.remove('wackelt'); void h.offsetWidth; h.classList.add('wackelt'); }

  /** o: { z, id, ich, aktion, haelt, seite, zug, kamera, ansicht, dt, code, getrennt } */
  zeichne(o) { const p = o.z.spieler[o.id]; this.handgriff(o, p); this.feuer(o); this.namen(o); this.ziel(o.z, o.dt); this.wann -= o.dt; if (this.wann > 0) return; this.wann = 0.12; this.stand(o, p); }
  /** Oben links steht, was jetzt dran ist und wie es geht. Geschafftes bekommt einen Haken, dann leuchtet das Nächste auf, und wenn man lange daran ist, nochmals */
  ziel(z, dt) {
    const X = $('#ziel'), [was, wie] = X.children; this.seit += dt; if (this.haken > 0 && (this.haken -= dt) > 0) return; const L = ziele(z, this.dran), n = L[0] || { id: '', was: '', wie: '' }, leuchte = (k) => { X.className = ''; void X.offsetWidth; X.className = k; };
    if (n.id !== this.dran) { if (this.dran && !['', 'vorrat', 'warten'].includes(this.dran) && !L.some((x) => x.id === this.dran)) { this.dran = ''; this.haken = 1.3; was.textContent = was.textContent.replace(/ \(.*\)$/, ''); wie.textContent = ''; return leuchte('fertig'); } this.dran = n.id; this.seit = 0; leuchte('neu'); }
    else if (this.seit > 75) { this.seit = 0; leuchte('neu'); } else if (was.textContent !== n.was) { this.seit = 0; leuchte('weiter'); }
    schreib(was, n.was); schreib(wie, n.wie);
  }
  handgriff({ z, aktion: a, haelt }, p) {
    const h = $('#hinweis'), [, T, B] = h.children, legt = haelt === 'warten' && p.tasche.stock > 0 && platz(z.feuer), lange = haelt in DAUERT || haelt === 'hand'; $('#mitte').className = a && !['ablegen', 'weglegen'].includes(a.art) ? (a.geht ? 'da' : 'nein') : ''; h.classList.toggle('da', !!a || lange); h.classList.toggle('nein', !!a && !a.geht); h.classList.toggle('dauert', lange && !legt); if (a) { schreib(T, a.text); B.style.width = 0; } if (!lange) return;
    const zuZweit = leute(z) > 1, gleich = z.tor > 0, soll = haelt === 'binden' ? AXT.dauer : haelt === 'wecken' ? WAERME.wecken : haelt === 'hand' ? (gleich ? TOR.zeit : zuZweit ? 0 : TOR.keil) : 0, ist = gleich && haelt === 'hand' ? z.tor : p.tut ? z.t - p.tut.seit : 0;
    schreib(T, legt ? 'Holz nachlegen. Lauf los, um aufzustehen' : DAUERT[haelt] || (gleich ? 'Halt fest!' : zuZweit ? 'Halt fest, bis die andere Hälfte sitzt' : 'Halt fest, der Stock muss sitzen')); B.style.width = soll ? `${Math.min(1, ist / soll) * 100}%` : 0;
  }
  /** Beim Feuerbohren: wie heiss es ist, was jetzt zu tun ist und wie oft schon gepustet wurde */
  feuer({ z, haelt, seite, zug }) {
    const X = $('#extra'), f = z.feuer, bohrt = haelt === 'bohren', heiss = f.glut >= FEUER.glut - 0.1, gehalten = Object.values(z.spieler).some((q) => q.tut?.art === 'halten' && !q.fort); X.classList.toggle('da', bohrt || haelt === 'halten' || zug > 0.3); if (!bohrt && haelt !== 'halten') { if (zug > 0.3) this.extra(X, 'Zu weit! Wartet aufeinander'); return; }
    const A = (k, t) => `<kbd class="${seite === k ? '' : 'jetzt'}">${t}</kbd>`; this.extra(X, `${haelt === 'halten' ? (heiss ? 'Jetzt! <kbd>Leertaste</kbd> pusten' : 'Du hältst das Brett. Warte auf die Glut') : heiss && !gehalten ? 'Heiss! Hör auf zu drehen und puste: <kbd>Leertaste</kbd>' : heiss ? 'Heiss! Dreh weiter, die andere Person pustet' : `${A('a', 'A')} ${A('d', 'D')} im Wechsel drehen`}<div class="balken"><i></i><em></em></div><small>${'●'.repeat(f.puste)}${'○'.repeat(Math.max(0, FEUER.puste - f.puste))}</small>`);
    const i = X.querySelector('i'); if (i) i.style.width = `${Math.min(1, f.glut / FEUER.glut) * 100}%`;
  }
  extra(X, t) { if (this.x !== t) { this.x = t; X.innerHTML = t; } }
  /** Namen über dem Kopf der anderen, auch wenn sie sitzen oder sich ducken. Nur wenn sie nah sind oder Hilfe brauchen */
  namen({ z, id, ich, kamera, ansicht }) {
    const N = $('#namen'), ruft = $('#rufe').childElementCount > 0, L = Object.entries(z.spieler).filter(([i, q]) => i !== id && !q.fort && ansicht.has(i)); while (N.children.length > L.length) N.lastChild.remove(); while (N.children.length < L.length) N.append(document.createElement('span'));
    L.forEach(([i, q], k) => { const s = N.children[k], A = ansicht.get(i), d = Math.hypot(A.x - ich.x, A.z - ich.z); V.copy(A.mund || A); V.y += q.liegt ? 0.75 : 0.37; V.project(kamera); s.hidden = V.z > 1 || (d > 13 && !q.liegt); if (s.hidden) return; s.style.left = `${Math.max(4, Math.min(96, (V.x + 1) * 50))}%`; s.style.top = `${Math.max(8, Math.min(92, (1 - V.y) * 50))}%`; s.className = q.liegt ? 'hilfe' : ruft && Math.abs(V.x) < 0.42 && V.y > 0.25 && V.y < 0.68 ? 'weicht' : ''; schreib(s, q.liegt ? `${q.name} braucht Wärme (${Math.round(d)} m)` : q.name); });
  }
  stand({ z, id, code, getrennt, nah }, p) {
    const w = p.waerme / 100, f = z.feuer; schreib($('#uhrzeit'), getrennt ? 'Verbindung weg, ich versuche es weiter …' : f.an && f.rest < FEUER.klein && z.uhr < UHR.morgen ? 'Das Feuer braucht Holz' : z.schnell ? 'Die Zeit vergeht schneller' : ''); $('#waerme .glut').style.clipPath = `inset(${(1 - w) * 100}% 0 0 0)`; $('#waerme').classList.toggle('kalt', w < 0.3);
    const T = Object.entries({ ...p.tasche, axt: p.axt }).filter(([, n]) => n > 0), t = T.map(([k, n]) => { const stufe = k === 'axt' || k === 'klinge'; return `<li>${ICON[k]}${stufe ? '' : `<b>${n}</b>`}<span>${stufe ? `${KLINGE.namen[n]} ${k === 'axt' ? 'Axt' : 'Klinge'}` : n === 1 ? EINS[k] : MEHR[k]}${n >= TASCHE[k] ? ', voll' : ''}</span></li>`; }).join(''), U = $('#tasche'); if (this.t !== t) { this.t = t; U.innerHTML = t; }
    const r = Object.entries(z.spieler).filter(([i]) => i !== id).map(([, q]) => [q.name + (q.fort ? ' (weg)' : ''), FARBEN[q.farbe], q.fort]), s = JSON.stringify(r), R = $('#leute'); if (this.r !== s) { this.r = s; R.replaceChildren(...r.map(([name, farbe, weg]) => { const l = document.createElement('li'), i = document.createElement('i'); l.textContent = name; i.style.background = farbe; l.append(i); if (weg) l.className = 'weg'; return l; })); }
    schreib($('#teilen'), code ? `Runde ${code}` : nah ? 'Ohne Spielserver' : ''); $('#teilen').disabled = !code;
  }
}
