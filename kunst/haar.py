"""Macht aus einem Haarmodell von Meshy (GLB ohne Skelett, innen hohl wie eine Perücke) eine Frisur fürs Spiel: haar-<name>.bin und haar-<name>.webp.

    python -I kunst/meshy_licht.py <datei.glb> <licht.npy> 1024 32                 Schatten zwischen den Strähnen rechnen (Blender)
    OFFEN=<licht.npy> python -I kunst/haar.py <datei.glb> <name>                   Ziel: SKARVAR_ZIEL oder web/kunst

Der Hohlraum der Frisur wird auf den Schädel einer Person gelegt (person-mann1, kahl). Gespeichert ist sie im Raum des Schädels: Mitte im Ursprung, halbe Breite, Höhe und Tiefe je 1.
Jede kahle Person bringt ihren Schädel mit (schaedel() in kunst/meshy.py), darum passt jede Frisur auf jeden Kopf. Was innen auf der Kopfhaut liegt, sieht niemand und fällt weg.
Ein Zopf liegt auf dem Rücken und hat Gelenke. Wie er schwingt, rechnet das Spiel (Zopf in src/bild/figur.js).
"""
import json
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy      # noqa: F401  bringt mathutils mit
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.interpolate import CubicSpline
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.optimize import least_squares

import meshy
from meshy import Glb, V, einheit, glatt, klein, male, rastere

meshy.SEITE = SEITE = 512      # so fein wie der Kopf auf dem Bild der Person
#: Was man von Hand einstellt. mitte: ein Punkt im Hohlraum; neigung: nach hinten gekippt (Grad), hoch, vor: verschoben (mm); band: Höhe des Bands um den Zopf im Modell;
#: zopf: Im Modell hängt er gerade nach unten und steckte so im Rücken. Hier steht, wie er auf dem Rücken liegt (Höhe und Tiefe seiner Mitte in Metern); gelenke: auf diesen Höhen hat er Gelenke
FRISUREN = {
    'kurz': {},
    'zerzaust': {},
    'locken': {},
    'wild': {'mitte': (0, 0.28, 0.1)},
    'zopf': {'mitte': (0, 0.60, 0.05), 'neigung': 4, 'band': (-0.748, -0.648), 'gelenke': (1.45, 1.365, 1.28),
             'zopf': ((1.56, None), (1.52, -0.084), (1.48, -0.105), (1.44, -0.140), (1.40, -0.172), (1.37, -0.190), (1.34, -0.202), (1.30, -0.211), (1.26, -0.215), (1.20, -0.217), (1.10, -0.217))},
}
NT, NP = 48, 96
TH, PH = (np.arange(NT) + 0.5) / NT * np.pi, (np.arange(NP) + 0.5) / NP * 2 * np.pi - np.pi      # Richtungen: TH von oben, PH 0 vorn, + links
RICHTUNG = np.stack([np.sin(TH)[:, None] * np.sin(PH)[None], np.cos(TH)[:, None] * np.ones(NP)[None], np.sin(TH)[:, None] * np.cos(PH)[None]], -1)


def lies_person(name):
    """Ecken in Metern, Dreiecke und Gewichte am Kopf aus person-<name>.bin"""
    b = open(os.path.join(meshy.HIER, '..', 'web', 'kunst', f'person-{name}.bin'), 'rb').read()
    l = struct.unpack('<I', b[4:8])[0]
    k, ab, o = json.loads(b[8:8 + l]), 8 + l, 0
    e = k['e']

    def nimm(t, n, j):
        nonlocal o
        a = np.frombuffer(b, t, n * j, ab + o).reshape(-1, j)
        o += a.nbytes + (-a.nbytes % 4)
        return a
    P = (np.array(k['min']) + nimm('<u2', e, 3) / 65535 * np.array(k['mass'])) * k['gross']
    nimm('i1', e, 3), nimm('<u2', e, 2)
    kn, g = nimm('u1', e, 4), nimm('u1', e, 4)
    T = nimm('<u2', k['i'] // 3, 3).astype(int)
    kopf = next(i for i, x in enumerate(k['skelette']['figur']) if x['n'] == 'kopf')
    return P, T, ((kn == kopf) * g).sum(1) / 255, np.array(k['schaedel'])


def karte(P, T, c, aussen):
    """Je Richtung: So weit weg von c liegt das Netz, von aussen oder von innen gesehen"""
    b, K = BVHTree.FromPolygons([Vector(p) for p in P], [tuple(map(int, t)) for t in T]), np.full((NT, NP), np.nan)
    c = Vector(c)
    for i in range(NT):
        for j in range(NP):
            r = Vector(RICHTUNG[i, j])
            h = b.ray_cast(c + r * 4, -r) if aussen else b.ray_cast(c, r)
            if h[0] is not None:
                K[i, j] = (h[0] - c).length
    return K


def aus(K, d):
    """Liest eine Karte in den Richtungen d. Dazu ihre Längen"""
    l = np.linalg.norm(d, axis=-1)
    t, p = np.arccos(np.clip(d[..., 1] / np.maximum(l, 1e-9), -1, 1)) / np.pi * NT - 0.5, (np.arctan2(d[..., 0], d[..., 2]) + np.pi) / (2 * np.pi) * NP - 0.5
    return map_coordinates(np.pad(K, ((0, 0), (2, 2)), mode='wrap'), [np.clip(t, 0, NT - 1), p + 2], order=1, mode='nearest'), l


def passe(G, ein, KOPF, mitte):
    """Legt den Hohlraum auf den Schädel: Grösse, Ort, ein wenig Neigung und Streckung. Gibt die Funktion vom Modell in Meter zurück"""
    c = V(ein.get('mitte', (0, 0, 0)))
    Kh = karte(G.P, G.T, c, False)
    da = np.isfinite(Kh) & (TH[:, None] < np.radians(100))
    innen = c + RICHTUNG[da] * Kh[da][:, None]
    kipp = np.radians(-ein.get('neigung', 0))

    def leg(v, q):
        s, sy, sz, ty, tz = v
        x, y, z = (q * [s, s * sy, s * sz]).T
        return np.stack([x, y * np.cos(kipp) - z * np.sin(kipp) + ty, y * np.sin(kipp) + z * np.cos(kipp) + tz], -1)

    def rest(v):
        p = leg(v, innen) - mitte
        r, l = aus(KOPF, p)
        d = l - np.nan_to_num(r, nan=0.12) - 0.003
        w = np.where((p[:, 1] > -0.03) | (p[:, 2] < -0.03), 1, 0.2) * np.sqrt(np.sin(np.arccos(np.clip(p[:, 1] / l, -1, 1))) + 0.05)      # vorn unten ist das Gesicht
        return np.concatenate([w * np.where(d < 0, 2 * d, d) / np.sqrt(len(d)) * 100, [(v[1] - 1) * 1.5, (v[2] - 1) * 1.5]])

    s0 = 0.105 / np.nanmedian(np.abs(innen[np.abs(innen[:, 1] - c[1]) < 0.12, 0]).max())
    v = least_squares(rest, [s0, 1, 1, mitte[1] - c[1] * s0, mitte[2] - c[2] * s0], loss='soft_l1', f_scale=0.3).x
    v[3:] += V(ein.get('hoch', 0), ein.get('vor', 0)) / 1000
    p = leg(v, innen) - mitte
    r, l = aus(KOPF, p)
    print('  Grösse %.4f, hoch ×%.3f, tief ×%.3f, Ort %.3f %.3f, Abstand innen (mm)' % tuple(v), np.nanquantile((l - r) * 1000, [0.02, 0.1, 0.5, 0.9, 0.98]).round(1))
    return lambda q: leg(v, q)


def glied(y, g, weich=0.03):
    """An welchem Glied hängt eine Ecke auf der Höhe y? 0 ist der Kopf, 1 das erste Glied, dazwischen hängt sie an beiden. In der Datei stehen 85 Stufen je Glied"""
    return np.round(sum((glatt(weich, -weich, y - x) for x in g), np.zeros(len(y))) * 85).astype('u1')


def lege(G, ein):
    """Legt den Zopf über den Rücken: Jede Höhe rückt als Ganzes nach hinten. Gibt die Funktion von der Höhe zur Tiefe seiner Mitte zurück"""
    (y0, _), P = ein['zopf'][0], G.P
    h = np.arange(1.23, 1.41, 0.02)
    b, a = np.polyfit(h, [np.ptp(P[np.abs(P[:, 1] - y) < 0.012, 2]) / 2 + P[np.abs(P[:, 1] - y) < 0.012, 2].min() for y in h], 1)      # so hängt er im Modell: z = a + b y
    q = V([(y, a + b * y if z is None else z) for y, z in ein['zopf']])
    K = CubicSpline(-q[:, 0], q[:, 1], bc_type=((1, -b), (2, 0)))
    m = P[:, 1] < y0
    y = P[m, 1]
    P[m, 2] += K(-y) - (a + b * y)
    G.N[m, 1] += (K(-y, 1) + b) * G.N[m, 2]
    G.N = einheit(G.N)
    return lambda y: K(-y)


if __name__ == '__main__':
    pfad, name = sys.argv[1:3]
    ein = FRISUREN[name]
    G = Glb(pfad)
    P, T, w, sch = lies_person('mann1')
    mitte, mass = sch[:3], sch[3:]
    KOPF = karte(P, T[(w[T] > 0.3).all(1)], mitte, True)
    leg = passe(G, ein, KOPF, mitte)
    roh, G.P = G.P, leg(G.P)
    # Neue Normalen: Das Modell ist jetzt etwas gestreckt
    d = 1e-3
    J = np.stack([(leg(np.eye(3)[i][None] * d) - leg(np.zeros((1, 3))))[0] / d for i in range(3)], 1)
    G.N = einheit(G.N @ np.linalg.inv(J))
    linie = lege(G, ein) if 'zopf' in ein else None
    # Was innen auf der Kopfhaut liegt, fällt weg
    m = G.P[G.T].mean(1) - mitte
    r, l = aus(np.nan_to_num(KOPF, nan=0.12), m)
    n = np.cross(G.P[G.T[:, 1]] - G.P[G.T[:, 0]], G.P[G.T[:, 2]] - G.P[G.T[:, 0]])
    weg = (l < r + 0.009) & ((einheit(n) * m).sum(1) / l < -0.3)
    print('  %d von %d Dreiecken liegen innen und fallen weg' % (weg.sum(), len(G.T)))
    G.T = G.T[~weg]
    da, G.T = np.unique(G.T, return_inverse=True)
    G.T = G.T.reshape(-1, 3)
    G.P, G.N, G.U, roh = G.P[da], G.N[da], G.U[da], roh[da]
    # Das Bild: alles ist Haar, ausser dem Band um den Zopf
    nr, bary = rastere(G.U[G.T], G.farbe.shape[0])
    k = np.where(nr >= 0, 1, -1)
    if 'band' in ein:
        y = (roh[G.T[np.maximum(nr, 0)], 1] * bary).sum(-1)
        k[(nr >= 0) & (y > ein['band'][0]) & (y < ein['band'][1])] = meshy.KLASSEN.index('leder')
    G.verirrt = G.falsch = G.luecke = G.lidrand = np.zeros(nr.shape, bool)
    G.lid = np.zeros(nr.shape)
    offen = klein(np.load(os.environ['OFFEN']).astype(float), SEITE)[..., 0] if os.environ.get('OFFEN') else np.ones((SEITE, SEITE))
    innen = klein((nr >= 0).astype(float), SEITE)[..., 0] > 0.5
    offen = offen[tuple(distance_transform_edt(~innen, return_distances=False, return_indices=True))]
    offen = 0.12 + 0.88 * gaussian_filter(offen, 0.6) ** 0.85
    B, farben = male(G, nr, k, offen)
    ziel = os.path.join(meshy.ZIEL, f'haar-{name}')
    Image.fromarray(B).save(ziel + '.webp', quality=80, method=6)
    Q = (G.P - mitte) / mass      # Der Schädel im Spiel streckt auch die Normalen, darum stehen sie gestaucht da
    lo, gr = Q.min(0), np.ptp(Q, 0)
    auf4 = lambda b: b + b'\0' * (-len(b) % 4)
    b = b''.join(auf4(a.tobytes()) for a in (np.round((Q - lo) / gr * 65535).astype('<u2'), np.round(np.clip(einheit(G.N / mass), -1, 1) * 127).astype('i1'), np.round(np.clip(G.U, 0, 1) * 65535).astype('<u2'), glied(G.P[:, 1], ein.get('gelenke', ())), G.T.astype('<u2')))
    kopf = {'e': len(Q), 'i': int(G.T.size), 'min': lo.round(6).tolist(), 'mass': gr.round(6).tolist(), 'farbe': farben['haar'], **({'gelenke': [((V(y, linie(y)) - mitte[1:]) / mass[1:]).round(5).tolist() for y in (*ein['gelenke'], G.P[:, 1].min())]} if linie else {}), 'quelle': 'Erzeugt mit Meshy (https://www.meshy.ai), fuer Skarvar angepasst. Im freien Tarif von Meshy: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/'}
    kopf = json.dumps(kopf, separators=(',', ':')).encode()
    kopf += b' ' * (-len(kopf) % 4)
    open(ziel + '.bin', 'wb').write(b'SKH1' + struct.pack('<I', len(kopf)) + kopf + b)
    vorn = G.P[(np.abs(G.P[:, 0]) < 0.06) & (G.P[:, 2] > 0.06)]
    print(name, '%d Dreiecke, %d Ecken' % (len(G.T), len(Q)), farben['haar'], 'reicht vorn bis %.3f, hinten bis %.3f, oben %.3f' % (vorn[:, 1].min(), G.P[:, 1].min(), G.P[:, 1].max()), *[f'{os.path.getsize(ziel + e) / 1024:.0f} KB {e}' for e in ('.bin', '.webp')])
