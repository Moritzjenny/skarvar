// Die Gegenseite zu dichte() in scripts/bau.mjs. Eine eigene Datei, damit auch der Test sie ohne Browser lesen kann.
/** Liest die Felder des Netzes m der Reihe nach, o ist der Anfang. m.f: In diesen Feldern stehen Unterschiede statt Werte, weil gzip das dichter packt (dichte() in scripts/bau.mjs) */
export function felder(puffer, o, m) {
  let k = 0; return (Art, zahl, spalten = 1) => {
    const b = Art.BYTES_PER_ELEMENT, roh = (m.f >> k++) & 1 ? new Uint8Array(puffer, o, zahl * b) : null, a = roh ? new Art(zahl) : new Art(puffer, o, zahl); o += Math.ceil(zahl * b / 4) * 4;
    if (roh) for (let s = 0, q = 0; s < spalten; s++) for (let i = s, v = 0; i < zahl; i += spalten, q++) { const z = b > 1 ? roh[q] | (roh[zahl + q] << 8) : roh[q]; a[i] = v += (z >>> 1) ^ -(z & 1); }
    return a;
  };
}
