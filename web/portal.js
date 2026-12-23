// Gemeinsam für Login und Admin: spricht mit der Schnittstelle (api/). Kommt so zum Browser, wie es hier steht, ohne Bau.
export const $ = (s) => document.querySelector(s);
export const neu = (tag, mehr = {}, ...kinder) => { const n = Object.assign(document.createElement(tag), mehr); n.append(...kinder); return n; };
/** Dieser Browser ist angemeldet. Die Startseite schaut nur darauf, ob es stimmt, prüft das Spiel danach beim Server */
const DRIN = 'skarvar-drin';
export const merke = (k, w) => { try { if (w === null) localStorage.removeItem(k); else localStorage.setItem(k, w); } catch { /* geht auch ohne */ } };
export const gemerkt = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const drin = (ja) => merke(DRIN, ja ? '1' : null);

/** Gibt die Antwort. Ein Fehler hat einen Text, den man zeigen kann, und einen status (0: keine Antwort) */
export async function ruf(art, weg, d) {
  let a = null, x = null; try { a = await fetch(`/api/${weg}`, { method: art, headers: { 'X-Skarvar': '1', ...(d && { 'Content-Type': 'application/json' }) }, body: d && JSON.stringify(d), cache: 'no-store', signal: AbortSignal.timeout(15000) }); x = await a.json(); } catch { /* keine Antwort, oder eine, die nicht von uns ist */ }
  if (!a || !x || typeof x !== 'object') throw Object.assign(new Error('Der Server antwortet gerade nicht. Bitte versuch es gleich nochmals.'), { status: 0 });
  if (!a.ok) throw Object.assign(new Error(x.fehler || 'Da ist etwas schiefgegangen.'), { status: a.status }); return x;
}
