// Hände für die Browserprobe: echte Tasten und eine echte Maus. Abgelesen wird nur, was auch ein Mensch sieht: wo man steht und was der Hinweis anbietet.
// Was aufs Bild genau stimmen muss, macht die Seite selbst: Kurs halten, loslassen, den Takt beim Bohren. Auf einem überlasteten Rechner braucht ein Befehl eine halbe Sekunde, und aus einem Tippen würde ein harter Schlag.
export const warte = (ms) => new Promise((f) => setTimeout(f, ms));
const winkel = (w) => ((w + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI, EMPFINDLICH = 0.0023, GEHT = { KeyW: 'vor', KeyS: 'rueck', KeyA: 'links', KeyD: 'rechts' };

export class Hand {
  /** So viel länger als sonst darf alles dauern, wenn der Rechner langsam ist */
  static geduld = 1;
  constructor(seite) { this.s = seite; this.an = new Set(); }
  lies(f, x) { return this.s.evaluate(f, x); }
  bis(f, x, was, ms = 15000) { ms *= Hand.geduld; return this.s.waitForFunction(f, x, { timeout: ms, polling: 50 }).catch(async (e) => { throw new Error(`${was} (${ms / 1000} s gewartet). Lage: ${JSON.stringify(await this.lies(() => ({ lage: S.lage, haelt: S.haelt, aktion: S.aktion && [S.aktion.art, S.aktion.geht, S.aktion.text], ich: S.ich, tasche: S.netz?.z.spieler[S.netz.id]?.tasche, uhr: S.netz?.z.uhr, feuer: S.netz?.z.feuer })).catch(() => e.message))}`); }); }
  wo() { return this.lies(() => ({ x: S.ich.x, z: S.ich.z, kw: S.steuer.kw })); }
  async runter(k) { if (this.an.has(k)) return; this.an.add(k); await this.s.keyboard.down(k); }
  async hoch(k) { if (this.an.delete(k)) await this.s.keyboard.up(k); }
  async drueck(k, ms = 60) {
    if (!GEHT[k]) { await this.runter(k); await warte(ms); return this.hoch(k); }
    const los = this.lies(([n, s]) => new Promise((f) => { let s0 = 0; const w = () => { if (!s0 && S.steuer.an.has(n)) s0 = S.zeit; if (!s0 || S.zeit - s0 < s) return requestAnimationFrame(w); S.steuer.an.delete(n); f(); }; w(); }), [GEHT[k], ms / 1000]); await this.runter(k); await los; await this.hoch(k);      // zuerst aufpassen, dann drücken
  }
  /** Springt mit der Leertaste. hoch: So weit waren die Füsse über dem Boden, danach: so weit sind sie es nach der Landung */
  async spring() {
    const flug = this.lies((ms) => new Promise((f) => { const G = S.steuer, fertig = (danach) => { delete G.geh; f({ hoch, danach }); }; let hoch = 0, flog = false; G.geh = function (p, z, gel, ...r) { const k = Object.getPrototypeOf(this).geh.call(this, p, z, gel, ...r), y = p.y - gel.hoehe(p.x, p.z); hoch = Math.max(hoch, y); if (this.fliegt) flog = true; else if (flog) fertig(y); return k; }; setTimeout(() => fertig(9), ms); }), 6000 * Hand.geduld); await this.drueck('Space', 40); return flug;
  }
  /** Wartet, bis die Seite Maus und Tasten verarbeitet und zwei Bilder gerechnet hat. Auf einem überlasteten Rechner dauert das länger als jede feste Zeit */
  takt() { return this.lies(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)))); }
  /** Dreht den Blick mit gedrückter Maustaste, bis die Kamera nach w schaut, und nach oben oder unten bis kp */
  async schau(w, kp = null) {
    const { width: b, height: h } = this.s.viewportSize(); for (let i = 0; i < 14; i++) { const o = await this.lies(() => [S.steuer.kw, S.steuer.kp]), d = winkel(w - o[0]), e = kp === null ? 0 : kp - o[1]; if (Math.abs(d) < 0.06 && Math.abs(e) < 0.06) return; const k = (x, m) => Math.max(-m, Math.min(m, -x / EMPFINDLICH)), px = k(d, b * 0.7), py = k(e, h * 0.4); await this.s.mouse.move(b / 2 - px / 2, h / 2 - py / 2); await this.s.mouse.down(); await this.s.mouse.move(b / 2 + px / 2, h / 2 + py / 2, { steps: Math.max(3, Math.ceil(Math.max(Math.abs(px), Math.abs(py)) / 150)) }); await this.s.mouse.up(); await this.takt(); }
    throw new Error('Die Maus dreht den Blick nicht');
  }
  /** Sucht den Weg zu einem Ort um Felsen und Bäume herum, wie ein Mensch, der hinschaut. Gibt die Ecken des Wegs zurück */
  plan(x, z, nah) {
    return this.lies(([x, z, nah]) => {
      const o = S.ich, G = S.netz.gel, da = S.netz.z.gefaellt, M = 0.4, N = 204, zu = new Uint8Array(N * N), I = (u) => Math.max(0, Math.min(N - 1, Math.round(u / M) + N / 2)), ort = (k) => ({ x: (k % N - N / 2) * M, z: (Math.floor(k / N) - N / 2) * M });
      for (const c of [...G.hart, ...G.pfosten, ...G.baeume.filter((b) => !da[b.id])]) { const R = c.r + 0.46; for (let j = I(c.z - R); j <= I(c.z + R); j++) for (let i = I(c.x - R); i <= I(c.x + R); i++) { const p = ort(j * N + i); if (Math.hypot(p.x - c.x, p.z - c.z) < R) zu[j * N + i] = 1; } }
      const von = I(o.z) * N + I(o.x), kosten = new Float32Array(N * N).fill(1e9), her = new Int32Array(N * N).fill(-1), offen = [[0, von]]; kosten[von] = 0; let ziel = -1;
      while (offen.length) { let m = 0; for (let i = 1; i < offen.length; i++) if (offen[i][0] < offen[m][0]) m = i; const [, k] = offen[m]; offen[m] = offen[offen.length - 1]; offen.pop(); const p = ort(k); if (Math.hypot(p.x - x, p.z - z) <= Math.max(0.3, nah - 0.2)) { ziel = k; break; } for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const n = k + j * N + i; if (n < 0 || n >= N * N) continue; const c = kosten[k] + Math.hypot(i, j) * M * (zu[n] ? 40 : 1); if (c < kosten[n] - 1e-6) { kosten[n] = c; her[n] = k; const q = ort(n); offen.push([c + Math.hypot(q.x - x, q.z - z), n]); } } }
      if (ziel < 0) return [{ x, z }]; const L = []; for (let k = ziel; k >= 0 && k !== von; k = her[k]) L.unshift(ort(k)); const frei = (a, b) => { const l = Math.hypot(b.x - a.x, b.z - a.z); for (let t = 0; t < l; t += 0.2) if (zu[I(a.z + (b.z - a.z) * t / l) * N + I(a.x + (b.x - a.x) * t / l)]) return false; return true; }, W = []; let a = { x: o.x, z: o.z };
      for (let i = 0; i < L.length;) { let j = L.length - 1; while (j > i && !frei(a, L[j])) j--; W.push(a = L[j]); i = j + 1; } W[W.length - 1] = { x, z }; return W;
    }, [x, z, nah]);
  }
  /** Geht mit W zu einem Ort, um alles herum, was im Weg steht. Den ersten Blick und W macht die Hand. Unterwegs hält die Seite den Kurs, bleibt vor scharfen Ecken kurz stehen und lässt am Ziel los:
   *  So stimmt der Weg auch, wenn ein Befehl auf einem überlasteten Rechner Sekunden braucht */
  async geh(x, z, nah = 0.9, { rennt = false, versuche = 15 } = {}) {
    if (rennt) await this.runter('ShiftLeft');
    try {
      for (let n = 0; n < versuche; n++) {
        const o = await this.wo(); if (Math.hypot(x - o.x, z - o.z) <= nah) return;
        const W = await this.plan(x, z, nah); await this.schau(Math.atan2(W[0].x - o.x, W[0].z - o.z));
        const los = this.lies(([W, x, z, nah]) => new Promise((f) => {
          const G = S.steuer, halt = (wie) => { G.an.delete('vor'); f(wie); }; let i = 0, seit = 0, sx = 0, sz = 0, vorher = 0;
          const w = () => {
            const p = S.ich; if (!seit) { if (G.an.has('vor')) { seit = vorher = S.zeit; sx = p.x; sz = p.z; } return requestAnimationFrame(w); }
            const dt = S.zeit - vorher; vorher = S.zeit; if (Math.hypot(x - p.x, z - p.z) < nah - 0.05) return halt('da'); while (i < W.length - 1 && Math.hypot(W[i].x - p.x, W[i].z - p.z) < 0.5) i++;
            const dx = W[i].x - p.x, dz = W[i].z - p.z, q = Math.atan2(dx, dz) - G.kw, d = Math.hypot(dx, dz) < 0.15 ? 0 : Math.atan2(Math.sin(q), Math.cos(q)); G.kw += Math.max(-5 * dt, Math.min(5 * dt, d)); G.hin = null;
            if (Math.abs(d) > 0.6) { G.an.delete('vor'); seit = S.zeit; } else G.an.add('vor'); if (Math.hypot(p.x - sx, p.z - sz) > 0.12) { sx = p.x; sz = p.z; seit = S.zeit; } if (S.zeit - seit > 0.7) return halt('steht'); requestAnimationFrame(w);
          }; w();
        }), [W, x, z, nah]); await this.runter('KeyW'); const kam = await los; await this.hoch('KeyW');      // zuerst aufpassen, dann losgehen
        if (kam === 'steht') await this.drueck(n % 2 ? 'KeyA' : 'KeyD', 400);
      }
      const o = await this.wo(); throw new Error(`Kommt nicht an bei ${x.toFixed(1)}, ${z.toFixed(1)}: steht nach ${versuche} Versuchen bei ${o.x.toFixed(1)}, ${o.z.toFixed(1)}`);
    } finally { await this.hoch('KeyW'); await this.hoch('ShiftLeft'); }
  }
  /** Schaut etwas in Reichweite an */
  async hinschauen(art, ziel) { const o = await this.lies(([art, ziel]) => { const a = S.rundum?.find((a) => a.art === art && a.x !== undefined && (ziel === null || a.ziel === ziel)), k = S.bild.kamera.position; return a && { d: Math.hypot(a.x - k.x, a.z - k.z), w: Math.atan2(a.x - k.x, a.z - k.z), tief: k.y - S.ich.y }; }, [art, ziel ?? null]); if (o) await this.schau(o.d < 0.3 ? await this.lies(() => S.steuer.kw) : o.w, -Math.atan2(o.tief * 0.7, Math.max(0.5, o.d))); }
  /** Schaut hin und wartet, bis der Hinweis das Richtige anbietet. Liegt noch etwas davor, hebt man es zuerst auf. Vor dem Hinsitzen legt man das Holz nach, das man noch hat */
  async biete(art, ziel, ms = 8000) { const ende = Date.now() + ms * Hand.geduld; while (Date.now() < ende) { await this.hinschauen(art, ziel); const a = await this.lies(() => S.aktion && { art: S.aktion.art, ziel: S.aktion.ziel, geht: S.aktion.geht }); if (a?.art === art && a.geht && (ziel === undefined || a.ziel === ziel)) return; if (a?.geht && (a.art === 'nehmen' || (art === 'warten' && a.art === 'legen'))) await this.drueck('KeyE', 60); await warte(70); } await this.bis(([a, z]) => S.aktion?.art === a && S.aktion.geht && (z === null || S.aktion.ziel === z), [art, ziel ?? null], `Der Hinweis bietet «${art}» nicht an`, 100); }
  async greif(art, ms = 70, ziel = undefined) { await this.biete(art, ziel); await this.drueck('KeyE', ms); }
  /** Hält E gedrückt, bis etwas eintritt */
  async halte(art, f, x, was, ms) { await this.biete(art); await this.runter('KeyE'); try { await this.bis(f, x, was, ms); } finally { await this.hoch('KeyE'); } }
  tasche() { return this.lies(() => ({ ...S.netz.z.spieler[S.netz.id].tasche, axt: S.netz.z.spieler[S.netz.id].axt })); }
  /** Sammelt, bis so viele in der Tasche sind */
  async hole(art, zahl) {
    for (let n = 0; n < zahl + 6; n++) { const da = (await this.tasche())[art]; if (da >= zahl) return; const d = await this.lies((a) => Object.values(S.netz.z.dinge).filter((d) => d.art === a).sort((p, q) => Math.hypot(p.x - S.ich.x, p.z - S.ich.z) - Math.hypot(q.x - S.ich.x, q.z - S.ich.z))[0], art); await this.geh(d.x, d.z, 0.75); await this.greif('nehmen'); await this.bis(([a, m]) => S.netz.z.spieler[S.netz.id].tasche[a] !== m, [art, da], `${art} kommt nicht in die Tasche`, 2500).catch(() => {}); }
    throw new Error(`Zu wenig ${art} gefunden`);
  }
  /** Schlägt eine Klinge wie ein sorgfältiger Mensch: gross, wo Platz ist, klein nahe an der Klinge */
  async klinge() {
    await this.greif('schlagen'); await this.bis(() => S.klinge.offen && S.ueber > 0.99, null, 'Das Klingenspiel geht nicht auf', 4000); let schlaege = 0;
    for (; schlaege < 160; schlaege++) {
      const z = await this.lies(() => { const K = S.klinge; if (K.vorbei || !K.offen) return null; const klingen = K.G.filter((o) => o.k), rand = K.G.filter((o) => o.da && !o.k && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !K.zelle(o.x + a, o.y + b)?.da)).map((o) => ({ o, weit: Math.min(...klingen.map((q) => Math.hypot(q.x - o.x, q.y - o.y))) })).sort((a, b) => b.weit - a.weit)[0]; if (!rand) return null; const { o, weit } = rand; return { ...K.schirm(o), ms: weit > 2.4 ? 640 : weit > 1.5 ? 300 : 40 }; });
      if (!z) break; await this.s.mouse.move(z.x, z.y); await this.s.mouse.down();
      await this.lies((ms) => new Promise((f) => { const K = S.klinge, w = () => { if (!K.offen || K.vorbei) return f(); if (!K.druck || performance.now() - K.druck < ms) return requestAnimationFrame(w); const e = new PointerEvent('pointerup', { bubbles: true }); Object.defineProperty(e, 'timeStamp', { value: K.druck + ms }); K.bild.r.domElement.dispatchEvent(e); f(); }; w(); }), z.ms); await this.s.mouse.up();
    }
    await this.bis(() => !S.klinge.offen, null, 'Das Klingenspiel geht nicht zu', 6000); return schlaege;
  }
  /** Bohrt allein: A und D im Wechsel bis heiss, absetzen, pusten. Den Takt schlägt die Seite, sonst wäre er auf einem überlasteten Rechner zu langsam */
  async feuer(sek = 60) {
    await this.biete('bohren'); await this.runter('KeyE');
    const an = await this.lies((sek) => new Promise((fertig) => {
      const taste = (code) => { for (const art of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(art, { code })); }, ende = S.zeit + sek; let dann = 0, n = 0, ruht = false;
      const w = () => {
        const f = S.netz.z.feuer; if (f.an || S.zeit > ende) return fertig(f.an); requestAnimationFrame(w); if (S.zeit < dann) return;
        if (ruht) { taste('Space'); ruht = false; dann = S.zeit + 0.16; } else if (f.glut >= 0.735 || (f.puste && f.glut > 0.66)) { ruht = true; dann = S.zeit + 0.38; } else { taste(n++ % 2 ? 'KeyA' : 'KeyD'); dann = S.zeit + 0.06; }
      }; w();
    }), sek); await this.hoch('KeyE'); if (!an) throw new Error(`Das Feuer geht nicht an. Lage: ${JSON.stringify(await this.lies(() => ({ feuer: S.netz.z.feuer, haelt: S.haelt })))}`);
  }
}
