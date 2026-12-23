"""Lässt den Personen aus Meshy Bärte wachsen. Je Bart und Person ein Netz, bart-<art>-<person>.bin, dazu für alle zusammen bart.webp (die Strähnen) und je Person bart-<person>.webp (wo Stoppeln wachsen).

    python -I kunst/bart.py [person …]                Ziel: SKARVAR_ZIEL oder web/kunst

Ein Bart ist ein Haufen kantiger Strähnen, wie die Frisuren. Jede wächst aus der Haut, folgt ihr in Wuchsrichtung und hängt am Kiefer frei. Wo was wächst, sagen ein paar Masse am Gesicht (GESICHT).
Die Dateien haben denselben Aufbau wie die Frisuren (kunst/haar.py): Raum des Schädels. An seiner Spitze hängt ein langer Bart halb an der Brust, darum schwingt er mit und steckt beim Nicken nicht im Hals.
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
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d

import haar
import meshy
from meshy import V, bildschirm, einheit, glatt, rastere

#: Masse am Gesicht in cm, abgelesen von vorn und von der Seite. nase: Höhe unter der Nase und halbe Breite der Flügel; ober, mund, unter: Rand der Oberlippe, Mundspalte, Rand der Unterlippe; breit: halbe Breite des Munds;
#: boden: Unterkante des Kinns; hals: So weit vorn beginnt darunter der Hals; kiefer: Höhe und Tiefe des Winkels; ohr: Höhe des Läppchens und Tiefe davor
GESICHT = {
    'mann1': dict(nase=(151.4, 3.3), ober=150.3, mund=149.2, unter=147.8, breit=4.9, boden=142.0, hals=6.2, kiefer=(145.6, 0.6), ohr=(150.6, 0.3)),
    'mann2': dict(nase=(151.0, 4.1), ober=150.0, mund=149.2, unter=148.0, breit=4.9, boden=141.6, hals=7.0, kiefer=(144.6, 0.6), ohr=(150.0, 0.2)),
    'mann3': dict(nase=(150.4, 2.9), ober=148.8, mund=148.0, unter=146.3, breit=5.0, boden=140.8, hals=7.0, kiefer=(146.4, 1.6), ohr=(149.6, 0.9)),
    'mann4': dict(nase=(151.3, 2.9), ober=150.2, mund=149.2, unter=147.6, breit=4.8, boden=142.7, hals=6.4, kiefer=(147.0, 1.8), ohr=(150.6, 0.0)),
}
ACHSE = 3.0      # Um diese Tiefe (cm) dreht sich der Winkel a: 0 vorn, 90 seitlich
AB, BREITE = 6, 4      # Glieder einer Strähne, und so viele Sorten stehen im Bild nebeneinander


class Gesicht:
    def __init__(self, name):
        self.name, self.m = name, GESICHT[name]
        self.P, T, w, self.schaedel = haar.lies_person(name)
        self.T = T[(w[T] > 0.25).any(1)]
        self.B = BVHTree.FromPolygons([Vector(p) for p in self.P], [tuple(map(int, t)) for t in self.T])
        m = self.m
        x = self.quer(m['ohr'][0] + 3, m['ohr'][1])
        self.ohr = float(np.degrees(np.arctan2(x, m['ohr'][1] - ACHSE)))
        o, n = m['ohr'][0], m['mund']
        # Oberer Rand: unter der Nase, um den Mundwinkel herum, über die Wange und vor dem Ohr hinauf
        self.rand = PchipInterpolator([0, 11, 20, 28, 40, 56, self.ohr - 26, self.ohr - 12, self.ohr - 7, 180], [m['nase'][0] + 0.35, m['nase'][0] + 0.25, n + 1.7, n + 0.5, n + 0.4, n + 0.9, o + 1.0, o + 3.0, o + 5.2, o + 5.6])
        u = m['unter']
        self.oben = PchipInterpolator([0, 12, 22, 31, 38, 56, self.ohr - 26, self.ohr - 12, self.ohr - 7, 180], [u - 0.35, u - 0.35, u - 0.2, n - 0.4, n + 0.4, n + 0.9, o + 1.0, o + 3.0, o + 5.2, o + 5.6])      # wie rand, aber vorn unter dem Mund durch
        b, (ky, kz) = m['boden'], m['kiefer']
        self.vorn = self.strahl((0, b + 2.4, 40), (0, 0, -1))[2]
        self.winkel = float(np.degrees(np.arctan2(self.quer(ky + 1, kz), kz - ACHSE)))
        # Kante des Kiefers: die tiefste Stelle, an der die Haut noch fast so weit vorn ist wie an Kinn und Wange. Darunter kommt der Hals
        W, H, K = np.arange(0, self.winkel, 3.0), np.arange(b - 0.6, n - 0.5, 0.1), []
        for a in W:
            d = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a)))
            r = V([np.linalg.norm(q[[0, 2]] - V(0, ACHSE)) if q is not None else 0 for q in (self.strahl(V(0, y, ACHSE) + d * 40, -d) for y in H)])
            K.append(H[np.argmax(r > r.max() - (1.4 if a < 25 else 1.0))])
        K = np.minimum(gaussian_filter1d(np.array(K), 1.2, mode='nearest') + 0.1, ky)
        self.kante = PchipInterpolator([*W, self.winkel + 3, 180], [*K, max(ky, K[-1]), ky + 2])

    def quer(self, y, z):
        """So breit (cm) ist der Kopf auf dieser Höhe und Tiefe"""
        h = self.B.ray_cast(Vector((0.4, y / 100, z / 100)), Vector((-1, 0, 0)))
        return h[0][0] * 100

    def felder(self, p, n):
        """Wo wächst was? Je Punkt (m) mit Normale: Schnauz, Kinn und Wange, je 0 … 1 mit weichem Rand"""
        m, x, (y, z) = self.m, np.abs(p[:, 0]) * 100, p[:, 1:].T * 100
        a = np.degrees(np.arctan2(x, z - ACHSE))
        ym, hoch = (m['ober'] + m['unter']) / 2, (m['ober'] - m['unter']) / 2
        lippen = np.hypot(x / (m['breit'] + 0.3), (y - ym) / np.where(y > ym, hoch - 0.12, hoch + 0.12))
        frei = np.where((z > 7) & (y < m['nase'][0]), glatt(1.0, 1.22, lippen), 1.0)
        unten = np.where(n[:, 1] < -0.45, glatt(m['hals'] + 0.6, m['hals'] + 1.8, z) * glatt(self.winkel + 6, self.winkel - 6, a), glatt(-0.5, 0.1, y - self.kante(a)))      # auf der Unterseite bis kurz vor den Hals
        hinten = np.where(y > m['ohr'][0], glatt(self.ohr + 1, self.ohr - 2, a), glatt(self.winkel + 5, self.winkel - 3, a))
        voll = glatt(0.35, -0.35, y - self.rand(a)) * frei * unten * hinten
        schnauz = voll * glatt(m['unter'] - 1.2, m['mund'] - 0.6, y) * glatt(m['breit'] + 2.3, m['breit'] + 1.2, x) * (z > 7)
        kinn = voll * glatt(4.4, 3.4, x) * glatt(m['mund'] + 0.2, m['mund'] - 0.8, y) * (z > 7)
        return voll, schnauz, kinn

    def an(self, a, y):
        """Die Haut (cm) in Richtung a auf der Höhe y"""
        d = V(np.sin(np.radians(a)), 0, np.cos(np.radians(a)))
        return self.strahl(V(0, max(y, self.kante(a) + 0.25), ACHSE) + d * 40, -d)

    def lang(self, a):
        """So viele cm hängt der Bart hier unter den Kiefer"""
        l, weit = self.sack[:2]
        return l * np.cos(np.radians(90 * min(abs(a) / weit, 1))) ** 0.9

    def haengt(self, a, d):
        """d cm unter der Kante des Kiefers. Nach unten läuft der Bart zusammen, und die Seiten kommen nach vorn"""
        _l, weit, schmal, vor = self.sack[:4]
        k, s = self.an(a, 0), min(d / max(self.lang(a), 1.2), 1.25)
        ziel = self.vorn - vor - 2.4 * (1 - np.cos(np.radians(a)))
        return V(k[0] - min(k[0] * (schmal - 0.8 * schmal * min(a / weit, 1)) * s ** 1.4, 0.7 * d), k[1] - d, k[2] + np.clip((ziel - k[2]) * s, -0.8 * d, 0.8 * d))

    def ort(self, q):
        """Ein Wegpunkt am Gesicht (cm). (q, h): q von der Mitte vorn (0) bis vor das Ohr (1), h vom oberen Rand des Barts (0) bis zur Kante des Kiefers (1), darüber hinaus hängt er frei, 0.1 sind 1 cm.
        ('m', x, y): am Mund, x in halben Mundbreiten, y 2 unter der Nase, 1 Rand der Oberlippe, 0 Mundspalte, −1 Rand der Unterlippe"""
        m = self.m
        if q[0] == 'm':
            x, y = q[1] * m['breit'], np.interp(q[2], [-1, 0, 1, 2], [m['unter'], m['mund'], m['ober'], m['nase'][0]])
            return self.strahl((x, y, 40), (0, 0, -1))
        a, h = max(q[0], 0) * self.ohr, q[1]
        return self.haengt(a, (h - 1) * 10) if h > 1 else self.an(a, self.oben(a) + (self.kante(a) - self.oben(a)) * h)

    def unten(self, a, r):
        """Auf der Unterseite des Kiefers, r cm von der Kante nach innen"""
        k = self.an(a, 0)
        d = V(k[0], 0, k[2] - ACHSE)
        d *= 1 - r / np.linalg.norm(d)
        q = self.strahl((d[0], k[1] - 2.5, d[2] + ACHSE), (0, 1, 0))
        return q if q is not None and abs(q[1] - k[1]) < 2.4 else V(d[0], k[1] + 0.3, d[2] + ACHSE)      # Wo der Hals schon beginnt, ist nichts zu treffen: einfach im Kiefer drin

    def strahl(self, o, d):
        """Hier (cm) trifft ein Strahl die Haut"""
        h = self.B.ray_cast(Vector(V(o) / 100), Vector(d))
        return V(h[0]) * 100 if h[0] is not None else None

    def dicke(self, a, h):
        """So dick (cm) ist das Polster unter den Strähnen: am Rand nichts, am Kiefer am meisten"""
        d, weit = self.sack[1], self.polster
        return -0.12 + (weit + 0.12) * glatt(0.0, 0.42, h) * glatt(self.ohr + 2, self.ohr - 16, a) * glatt(d + 14, d, a)

    def straehne(self, weg, dick, hebt):
        """Mittellinie einer Strähne (m): eine glatte Kurve durch die Wegpunkte, die nie im Polster oder in der Haut steckt, und je Glied die Richtung nach aussen"""
        P = V([self.ort(q) for q in weg])
        l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        S = PchipInterpolator(l / l[-1], P)(np.linspace(0, 1, AB + 1)) / 100
        N = []
        for i, s in enumerate(S):
            t = i / AB
            o, nn, _i, ab = self.B.find_nearest(Vector(s))
            o, nn = np.array(o), np.array(nn)
            rund = einheit(s - V(0, min(s[1] + 0.012, 1.50), 0.035))      # weg von der Mitte des Kiefers: Das ist ruhiger als die Normalen der Haut
            n = einheit(rund + (nn * 0.8 if ab < 0.012 else 0))
            soll = -0.0025 if i == 0 else self.polster / 100 * 0.6 * min(1, 2 * t) + hebt * t ** 1.4
            tief = (s - o) @ nn
            S[i] = s + (nn * max(soll - tief, 0) if i and ab < 0.012 else nn * (soll - tief) if not i else n * (self.polster / 100 * 0.6 + hebt * t ** 1.4))
            N.append(n)
        return S, V(N)


# ------------------------------------------------------------------ Die Bärte: Strähnen der einen Gesichtshälfte. Wegpunkte, dann Breite, Dicke und wie weit die Spitze absteht (cm). Die andere Hälfte ist ihr Spiegelbild, mit kleinen Abweichungen
WANGE = [
    (((0.985, -0.55), (0.985, -0.05), (0.93, 0.45)), 2.2, 0.55, 0.10),
    (((0.99, 0.02), (0.95, 0.48), (0.82, 0.98)), 3.2, 0.95, 0.25),
    (((0.90, -0.02), (0.80, 0.42), (0.65, 0.90)), 3.2, 0.90, 0.20),
    (((0.76, -0.02), (0.66, 0.38), (0.53, 0.84)), 3.1, 0.90, 0.25),
    (((0.62, 0.00), (0.53, 0.36), (0.43, 0.80)), 2.9, 0.90, 0.25),
    (((0.48, 0.00), (0.42, 0.34), (0.34, 0.76)), 2.5, 0.85, 0.25),
]
#: Der Schnauz: eine grosse Strähne der Lippe entlang bis über den Mundwinkel, eine kürzere darüber
SCHNAUZ = [
    ((('m', 0.46, 1.95), ('m', 0.95, 1.00), ('m', 1.34, -0.70), (0.37, 0.42)), 2.0, 0.85, 0.20),
    ((('m', 0.03, 1.72), ('m', 0.62, 1.15), ('m', 1.18, 0.00)), 1.9, 1.05, 0.30),
]
ARTEN = {
    'schnauz': [
        ((('m', 0.50, 1.95), ('m', 1.02, 1.00), ('m', 1.38, -0.40), (0.40, 0.42)), 2.1, 1.05, 0.45),
        ((('m', 0.03, 1.75), ('m', 0.62, 1.15), ('m', 1.18, 0.10), (0.37, 0.10)), 2.1, 1.25, 0.50),
    ],
    'kinn': SCHNAUZ + [
        (((0.36, 0.06), (0.31, 0.62), (0.22, 1.06)), 2.3, 0.90, 0.20),
        (((0.28, 0.20), (0.23, 0.80), (0.14, 1.26)), 2.6, 1.10, 0.30),
        (((0.16, 0.08), (0.14, 0.72), (0.05, 1.36)), 2.6, 1.20, 0.35),
        (((0.03, 0.02), (0.04, 0.60), (0.01, 1.22)), 2.3, 1.15, 0.30),
    ],
    'kurz': WANGE + SCHNAUZ + [
        (((0.93, 0.55), (0.82, 0.88), (0.69, 0.99)), 3.4, 1.05, 0.10),
        (((0.76, 0.50), (0.64, 0.86), (0.50, 1.01)), 3.5, 1.15, 0.15),
        (((0.58, 0.46), (0.47, 0.86), (0.35, 1.08)), 3.4, 1.25, 0.25),
        (((0.36, 0.28), (0.29, 0.78), (0.19, 1.18)), 3.0, 1.20, 0.35),
        (((0.22, 0.10), (0.19, 0.68), (0.11, 1.23)), 2.8, 1.25, 0.35),
        (((0.05, 0.04), (0.06, 0.60), (0.02, 1.15)), 2.5, 1.20, 0.35),
    ],
    'lang': WANGE + SCHNAUZ + [
        (((0.93, 0.50), (0.84, 0.95), (0.76, 1.14)), 3.3, 1.10, 0.30),
        (((0.79, 0.46), (0.69, 0.97), (0.62, 1.36)), 3.6, 1.25, 0.35),
        (((0.63, 0.42), (0.54, 1.00), (0.50, 1.64)), 3.8, 1.40, 0.40),
        (((0.47, 0.36), (0.40, 1.00), (0.35, 1.84)), 3.9, 1.50, 0.40),
        (((0.34, 0.24), (0.28, 0.98), (0.22, 1.96)), 3.8, 1.55, 0.40),
        (((0.20, 0.12), (0.17, 0.92), (0.10, 2.06)), 3.7, 1.60, 0.40),
        (((0.05, 0.04), (0.06, 0.80), (0.01, 1.80)), 3.2, 1.45, 0.40),
        (((0.60, 0.95), (0.55, 1.28), (0.53, 1.58)), 3.0, 1.00, 0.10),
        (((0.42, 1.00), (0.36, 1.42), (0.30, 1.98)), 3.2, 1.10, 0.10),
        (((0.20, 1.05), (0.17, 1.55), (0.05, 2.14)), 3.2, 1.10, 0.10),
    ],
}
#: Das Polster unter den Strähnen: Dicke (cm). Und wie der Bart hängt: Länge vorn (cm), bis zu welchem Winkel, wie stark er zusammenläuft, so weit hinter dem Kinn (cm) liegt seine Spitze, und so tief ist er
POLSTER = {'schnauz': 0, 'kinn': 0.45, 'kurz': 0.45, 'lang': 0.60}
SACK = {'schnauz': (0.5, 30, 0.5, 1, 1), 'kinn': (2.6, 38, 0.70, 1.6, 1.4), 'kurz': (1.4, 80, 0.30, 1.0, 1), 'lang': (9.0, 92, 0.50, 1.8, 3.4)}
#: So weit (cm) schwingen die Strähnen zur Seite
WELLE = {'schnauz': 0.05, 'kinn': 0.18, 'kurz': 0.18, 'lang': 0.50}
#: Unterhalb dieser Höhe (m) hängt ein langer Bart immer mehr an der Brust
GLIED = {'lang': 1.41}
#: Querschnitt: links, drei Kanten oben, rechts. Quer in halben Breiten, hoch in Dicken, und wo das im Bild steht
QUER, HOCH, BILD = V(-1, -0.52, 0.04, 0.55, 1), V(-0.35, 0.60, 1.0, 0.68, -0.35), V(0.02, 0.26, 0.52, 0.76, 0.98)


def wackle(weg, w):
    """Kleine Abweichungen, damit links und rechts nicht genau gleich sind"""
    aus = []
    for q in weg:
        weit = 0.05 if q[0] == 'm' else 0.012 if q[1] < 1.2 else 0.022
        aus.append(tuple(x if isinstance(x, str) else x + w.normal(0, weit) for x in q))
    return aus


def polster(G):
    """Ein Netz unter den Strähnen, das den Bart füllt: über die Wange zum Kiefer, dann hinunter und hinten wieder hinauf bis an den Hals. Ecken (m), Normalen, Bildorte, Dreiecke"""
    weit = min(G.ohr, G.sack[1] + 14)
    A = np.linspace(-weit, weit, 2 * round(weit / 7.5) + 1)
    reihen = [('h', h) for h in (0, 0.12, 0.3, 0.55, 0.8, 1.0)] + ([('s', s) for s in (0.22, 0.44, 0.64, 0.80)] + [('z', s) for s in (0.6, 0.3)] + [('u', G.sack[4] + 0.4)] if G.sack[0] > 2 else [('s', 0.7), ('u', 1.2), ('u', 2.4)])
    P = np.zeros((len(reihen), len(A), 3))
    for j, (art, x) in enumerate(reihen):
        for i, a in enumerate(np.abs(A)):
            l = G.lang(a)
            if art == 'h':
                k = G.an(a, G.oben(a) + (G.kante(a) - G.oben(a)) * x)
                o, n = (np.array(q) for q in G.B.find_nearest(Vector(k / 100))[:2])
                aus = einheit(k / 100 - V(0, min(k[1] / 100, 1.50), 0.035))
                k = k + einheit(n + aus) * G.dicke(a, x)
            elif art in 'sz':
                k = G.haengt(a, l * x)
                k = k + V(np.sin(np.radians(a)), 0, np.cos(np.radians(a))) * G.dicke(a, 1) * (1 - 0.7 * x)
                if art == 'z':
                    k = k - V(k[0] * 0.15, 0, (G.sack[4] - 0.4) * np.cos(np.radians(a)) * (1 - x) + 0.6)
            else:
                k = G.unten(a, x)
                k = k - V(0, G.dicke(a, 1) * 0.7 if j < len(reihen) - 1 else -0.12, 0)
            P[j, i] = k
        P[j, A < 0, 0] *= -1
    P /= 100
    n, m = len(reihen), len(A)
    N = einheit(np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)) + 1e-12)
    N = np.where((N[5, m // 2] @ V(0, 0, 1)) < 0, -N, N)
    v = np.concatenate([np.linspace(0.42, 0.26, 6), np.full(n - 6, 0.28)])
    U = np.stack(np.broadcast_arrays(np.abs(A)[None] / weit * 0.98 + 0.01, v[:, None]), -1)
    q = (np.arange(n - 1)[:, None] * m + np.arange(m - 1)).ravel()
    return P.reshape(-1, 3), N.reshape(-1, 3), U.reshape(-1, 2), np.concatenate([np.column_stack([q, q + 1, q + m]), np.column_stack([q + 1, q + m + 1, q + m])])


def baue(G, art):
    """Alle Strähnen eines Barts: Ecken (m), Normalen, Bildorte, Dreiecke"""
    w = np.random.default_rng(17 + int(G.name[-1]))
    G.sack, G.polster = SACK[art], POLSTER[art]
    Pn, Nn, Un, Tn, e = [], [], [], [], 0
    if G.polster:
        for L, x in zip((Pn, Nn, Un, Tn), polster(G)):
            L.append(x)
        e = len(Pn[0])
    t = np.linspace(0, 1, AB + 1)
    for (weg, breite, dicke, hebt), seite in [(q, s) for q in ARTEN[art] for s in (1, -1)]:
        breite, dicke, hebt = breite / 100 * w.uniform(0.94, 1.08), dicke / 100 * w.uniform(0.92, 1.08), hebt / 100 * w.uniform(0.7, 1.3)
        S, N = G.straehne(wackle(weg, w), dicke, hebt)
        S, N = S * [seite, 1, 1], N * [seite, 1, 1]
        L = einheit(np.gradient(S, axis=0))
        N = einheit(N - L * (N * L).sum(-1, keepdims=True))
        Q = np.cross(N, L)      # quer
        kipp = w.normal(0, 0.10)
        N, Q = N * np.cos(kipp) + Q * np.sin(kipp), Q * np.cos(kipp) - N * np.sin(kipp)
        S = S + Q * (WELLE[art] / 100 * np.sin(2 * np.pi * (w.uniform(0.8, 1.15) * t + w.uniform(0, 1))) * t)[:, None]
        breit = breite / 2 * (0.50 + 0.54 * np.sin(np.pi * np.minimum(t * 1.0 + 0.06, 1)) ** 0.8) * (1 - t ** 3.2)
        dick = dicke * (0.10 + 0.95 * np.sin(np.pi * np.minimum(t * 0.86 + 0.10, 1)) ** 0.9) * (1 - t ** 3.4)
        hell = 0.0 if weg[0][0] != 'm' and weg[0][1] > 0.2 else 0.22      # Am oberen Rand sieht man die Wurzel, sie ist dort nicht im Schatten
        spiegel = w.choice((-1, 1))
        X = S[:, None] + Q[:, None] * (QUER[None] * spiegel * breit[:, None])[..., None] + N[:, None] * (HOCH[None] * dick[:, None])[..., None]      # Glieder × 5 × 3
        sorte = w.integers(BREITE)
        flach = []
        for j in range(4):
            nn = einheit(np.cross(L, X[:, j + 1] - X[:, j]) + 1e-9 * N)
            nn = np.where(((nn * N).sum(-1) < 0)[:, None], -nn, nn)
            nn[-1] = nn[-2]
            flach.append(einheit(gaussian_filter1d(nn, 0.6, axis=0, mode='nearest')))
        for j in range(4):      # vier Flächen. An den Kanten dazwischen bricht das Licht, aber nicht ganz hart
            a, b = X[:, j], X[:, j + 1]
            Pn += [a, b]
            Nn += [einheit(flach[j] + 0.35 * flach[max(0, j - 1)]), einheit(flach[j] + 0.35 * flach[min(3, j + 1)])]
            Un += [np.column_stack([np.full(AB + 1, (sorte + BILD[j + d]) / BREITE), 0.02 + hell + (0.96 - hell) * t]) for d in (0, 1)]
            i = np.arange(AB)
            r = [np.column_stack([e + i, e + i + 1, e + AB + 1 + i]), np.column_stack([e + i + 1, e + AB + 2 + i, e + AB + 1 + i])]
            r[1] = r[1][:-1]      # An der Spitze laufen beide Seiten zusammen
            Tn += r
            e += 2 * (AB + 1)
        # Unten zu, wo man darunter sieht: was über die Kante hängt
        frei = V([(s - V(G.B.find_nearest(Vector(s))[0])) @ (s - V(G.B.find_nearest(Vector(s))[0])) for s in S]) ** 0.5
        ab = int(np.argmax(frei > 0.007)) if (frei > 0.007).any() else 0
        if ab:
            ab = max(0, ab - 1)
            a, b, i = X[ab:, 4], X[ab:, 0], np.arange(AB - ab)
            k = len(a)
            Pn += [a, b]
            Nn += [-N[ab:], -N[ab:]]
            Un += [np.column_stack([np.full(k, (sorte + u) / BREITE), 0.02 + 0.55 * t[ab:]]) for u in (0.98, 0.02)]
            Tn += [np.column_stack([e + i, e + i + 1, e + k + i]), np.column_stack([e + i + 1, e + k + 1 + i, e + k + i])[:-1]]
            e += 2 * k
    P, N, U, T = (np.concatenate(x) for x in (Pn, Nn, Un, Tn))
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    um = (f * N[T].sum(1)).sum(-1) < 0
    T[um] = T[um][:, ::-1]
    return P, einheit(N), U, T


def straehnenbild(S=128):
    """Das Bild einer Strähne: Wurzel dunkel, die obere Kante hell, feine Linien der Länge nach. Vier Sorten nebeneinander. Aufbau wie male() in kunst/meshy.py"""
    w = np.random.default_rng(4)
    v, u = (np.mgrid[0:S, 0:S] + 0.5) / S
    q = u * BREITE % 1
    linien = gaussian_filter(w.normal(0, 1, (S, S)), (S * 0.16, 0.7), mode='wrap')
    linien /= linien.std()
    grob = gaussian_filter(w.normal(0, 1, (S, S)), (S * 0.22, 2.2), mode='wrap')
    grob /= grob.std()
    grat = np.exp(-((q - BILD[2]) / 0.05) ** 2) + 0.6 * np.exp(-((q - BILD[1]) / 0.04) ** 2) + 0.6 * np.exp(-((q - BILD[3]) / 0.04) ** 2)
    hell = 0.5 * (1 + 0.055 * linien + 0.05 * grob + 0.13 * grat * glatt(0.1, 0.5, v)) * (0.74 + 0.26 * glatt(0.0, 0.35, v)) * (1 + 0.10 * glatt(0.5, 1, v))
    offen = (0.35 + 0.65 * glatt(0.0, 0.45, v)) * (0.72 + 0.28 * np.sin(np.pi * np.clip(q, 0, 1)) ** 0.6)
    nx = -np.gradient(linien * 0.5 + grob, axis=1) * 0.10
    C = np.repeat(np.clip(hell, 0, 1)[..., None], 3, -1)
    eins, null = np.ones((S, S)), np.zeros((S, S))
    felder = [C, np.clip(nx, -0.4, 0.4) + 0.5, eins * 0.5, offen, null, eins * meshy.GLATT['haar'], null, eins, null, null]
    B = np.concatenate([f if f.ndim == 3 else np.repeat(f[..., None], 3, -1) for f in felder])
    return np.round(np.clip(B, 0, 1) * 255).astype(np.uint8)


def stoppelbild(G, S=256):
    """Wo im Bild der Person wachsen Stoppeln? Rot: voller Bart, grün: Schnauz, blau: Kinn"""
    b = open(os.path.join(meshy.HIER, '..', 'web', 'kunst', f'person-{G.name}.bin'), 'rb').read()
    l = struct.unpack('<I', b[4:8])[0]
    e, o = json.loads(b[8:8 + l])['e'], 8 + l
    for n in (6, 3):
        o += e * n + (-(e * n) % 4)
    U = np.frombuffer(b, '<u2', e * 2, o).reshape(-1, 2) / 65535
    nr, bary = rastere(U[G.T], S * 2)
    da = nr >= 0
    t = G.T[np.maximum(nr, 0)]
    p = (G.P[t] * bary[..., None]).sum(-2)
    n = einheit(np.cross(G.P[G.T[:, 1]] - G.P[G.T[:, 0]], G.P[G.T[:, 2]] - G.P[G.T[:, 0]]))[np.maximum(nr, 0)]
    f = np.stack(G.felder(p.reshape(-1, 3), n.reshape(-1, 3)), -1).reshape(*nr.shape, 3) * da[..., None]
    q = distance_transform_edt(~da, return_distances=False, return_indices=True)
    f = np.where((distance_transform_edt(~da) < 6)[..., None], f[tuple(q)], 0)
    f = meshy.klein(gaussian_filter(f, (1.5, 1.5, 0)), S)
    return np.round(np.clip(f, 0, 1) * 255).astype(np.uint8)


def schreibe(G, name):
    P, N, U, T = baue(G, name)
    mitte, mass = G.schaedel[:3], G.schaedel[3:]
    Q = (P - mitte) / mass
    lo, gr = Q.min(0), np.ptp(Q, 0)
    glied = np.round(glatt(GLIED[name], GLIED[name] - 0.09, P[:, 1]) * 60).astype('u1') if name in GLIED else np.zeros(len(P), 'u1')      # 85 hiesse ganz an der Brust
    auf4 = lambda b: b + b'\0' * (-len(b) % 4)
    b = b''.join(auf4(a.tobytes()) for a in (np.round((Q - lo) / gr * 65535).astype('<u2'), np.round(np.clip(einheit(N / mass), -1, 1) * 127).astype('i1'), np.round(np.clip(U, 0, 1) * 65535).astype('<u2'), glied, T.astype('<u2')))
    kopf = json.dumps({'e': len(Q), 'i': int(T.size), 'min': lo.round(6).tolist(), 'mass': gr.round(6).tolist()}, separators=(',', ':')).encode()
    kopf += b' ' * (-len(kopf) % 4)
    ziel = os.path.join(meshy.ZIEL, f'bart-{name}-{G.name}.bin')
    open(ziel, 'wb').write(b'SKH1' + struct.pack('<I', len(kopf)) + kopf + b)
    print(f'{name:8s} {G.name}: {len(T)} Dreiecke, {len(Q)} Ecken, {os.path.getsize(ziel) / 1024:.0f} KB, unten bei {P[:, 1].min():.3f}, vorn bei {P[:, 2].max():.3f}')


if __name__ == '__main__':
    Image.fromarray(straehnenbild()).save(os.path.join(meshy.ZIEL, 'bart.webp'), quality=82, method=6)
    for person in sys.argv[1:] or GESICHT:
        G = Gesicht(person)
        Image.fromarray(stoppelbild(G)).save(os.path.join(meshy.ZIEL, f'bart-{person}.webp'), quality=80, method=6)
        for name in ARTEN:
            schreibe(G, name)
