# Rechnet die Kacheln von Skarvar: Boden, Moos, Fels, Rinde, Nadeln, Tuch, Holz … Ergebnis: web/kunst/kachel-<name>.webp
#
#   python kunst/kacheln.py                 alle
#   python kunst/kacheln.py moos fels       nur diese
#   python kunst/kacheln.py --schau bild.png   dazu ein Bild zum Ansehen
#
# Reihenfolge und Masse stehen in KACHELN; das Spiel liest sie aus web/kunst/kacheln.json.
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blatt import TAU, Blatt, ansicht, bogen, farbe, glatt, misch, rampe  # noqa: E402

ZIEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'kunst')
drehe = lambda x, y, w: (x * np.cos(w) + y * np.sin(w), -x * np.sin(w) + y * np.cos(w))


def ton(b, zahl, streu, waerme=0.03):
    """Je Fläche ein eigener Ton: Helligkeit und ein Hauch wärmer oder kühler"""
    h, k = 1 + b.w.normal(0, streu, zahl), b.w.normal(0, waerme, zahl)
    return np.stack([h * (1 + k), h, h * (1 - k * 1.4)], -1)


def stein(b, x, y, r, f, hoch=0.55, unten=0.35):
    """Ein Kiesel mit ein paar Schnittflächen, halb im Boden"""
    w, q = b.w.random() * TAU, 0.65 + b.w.random() * 0.3
    ecken = [(b.w.random() * TAU, 0.72 + b.w.random() * 0.25) for _ in range(6)]
    neig = [(np.cos(a), np.sin(a), 0.5 + b.w.random() * 0.5) for a in b.w.random(4) * TAU]
    toene = 0.86 + b.w.random(4) * 0.3
    h0 = b.hoehe(x, y)

    def form(dx, dy, alt):
        u, v = drehe(dx, dy, w)
        v = v / q
        d = np.max([(u * np.cos(a) + v * np.sin(a)) / (r * l) for a, l in ecken], 0)
        rund = np.hypot(u, v) / r
        d = 0.7 * d + 0.3 * rund
        E = np.stack([hoch - 0.9 * np.clip((u * c + v * s) / r - 0.12, 0, None) * k for c, s, k in neig])
        k = E.argmin(0)
        h = r * np.minimum(E.min(0), (1 - d) * 2.4) - r * unten * 0.3
        return h0 + h, f * toene[k][..., None], glatt(1.02, 0.94, d)
    b.praege(x, y, r * 1.35, form)


def stiel(b, x, y, l, d, w, f, krumm=0.0, hoch=1.0, spitz=0.3, h0=None):
    """Nadel, Zweig, Halm: länglich, rund, nach vorn schmaler"""
    h0 = b.hoehe(x, y) if h0 is None else h0

    def form(dx, dy, alt):
        u, v = drehe(dx, dy, w)
        t = u / l + 0.5
        v = v - krumm * l * (t - 0.5) ** 2 * 4
        dd = d / 2 * (1 - (1 - spitz) * np.clip(t, 0, 1))
        q = np.abs(v) / dd
        a = glatt(1.05, 0.7, q) * glatt(-0.01, 0.03, t) * glatt(1.01, 0.96, t)
        return h0 + dd * hoch * np.sqrt(np.clip(1 - q * q, 0, 1)), f * (0.9 + 0.2 * (v > 0))[..., None], a
    b.praege(x, y, l * 0.56 + d, form)


def blaettchen(b, x, y, l, br, w, f, h0=None, neigung=0.25, knick=0.35):
    """Ein kleines Blatt mit Mittelrippe: zwei Hälften, jede eine eigene Fläche"""
    h0 = b.hoehe(x, y) if h0 is None else h0

    def form(dx, dy, alt):
        u, v = drehe(dx, dy, w)
        t = np.clip(u / l + 0.5, 0, 1)
        rand = br / 2 * np.sin(np.pi * t ** 0.8) ** 0.75
        q = np.abs(v) / np.maximum(rand, 1e-6)
        a = glatt(1.05, 0.85, q) * (np.abs(u) < l / 2)
        h = h0 + 0.002 + neigung * l * t * 0.5 + knick * (rand - np.abs(v)) * 0.6
        return h, f * np.where(v > 0, 1.1, 0.88)[..., None], a
    b.praege(x, y, l * 0.55 + br * 0.3, form)


# ------------------------------------------------------------------ die Kacheln

def pfad():
    """Festgetretene rotbraune Erde: breite, weiche Flächen, nur stellenweise aufgerissen, Nadeln und wenige Kiesel"""
    b = Blatt(2.6, 11)
    P = b.punkte(46, 1.2)
    h, i, d = b.facetten(P, 0.040, 0.0036, 0.030, 0.14, 4)
    P2 = b.punkte(300, 1.2)
    h2, i2, d2 = b.facetten(P2, 0.050, 0.0012, 0.009, 0.05, 8)
    auf = glatt(0.15, 0.8, b.rausch(4, 2))      # nur hier ist die Erde aufgerissen
    spalt = np.exp(-(d / 0.007) ** 2) * auf
    korn = b.rausch(110, 2)
    b.H = b.rausch(3, 3) * 0.022 + h + h2 + korn * 0.0007 - 0.007 * spalt
    F = misch(farbe('#7f5546'), farbe('#a27258'), glatt(-0.7, 0.7, b.rausch(3, 3)))
    F = F * ton(b, len(P), 0.045, 0.02)[i] * ton(b, len(P2), 0.045, 0.018)[i2] * (1 + 0.05 * korn)[..., None]
    b.F = misch(F, farbe('#5f3f36'), spalt * 0.55)
    for x, y in b.punkte(1500, 1.0):
        if b.w.random() < 0.5:
            continue
        stiel(b, x, y, 0.028 + b.w.random() * 0.03, 0.0046, b.w.random() * TAU, rampe([(0, '#6b4230'), (0.6, '#94653f'), (1, '#bd8f5c')], b.w.random()), b.w.normal(0, 0.08))
    for k in range(70):
        x, y = b.w.random(2) * b.g
        stein(b, x, y, 0.007 + 0.026 * b.w.random() ** 3, misch(farbe('#6f584f'), farbe('#94796b'), b.w.random()))
    b.malen(0.27, 0.20, 0.012, 0.0050)
    return b, 0.95


def moos():
    """Weiche Polster aus kurzen Trieben, oben gelbgrün, in den Senken oliv. Eine zusammenhängende Decke, keine einzelnen Kugeln"""
    b = Blatt(1.5, 23)
    P = b.punkte(30, 1.5)
    i, d, dx, dy = b.zellen(P, 0.11, 5, 14)
    R = (0.10 + b.w.random(len(P)) ** 1.5 * 0.20)[i]
    hh = (b.w.random(len(P)) * 0.035)[i]
    dom = hh + R * 0.34 * np.sqrt(np.clip(1 - (d / R) ** 2, 0, 1))
    k = 0.020      # weicher Übergang von Polster zu Polster
    G = k * np.log(np.exp(dom / k).sum(-1)) + b.rausch(6, 3) * 0.026
    b.H = G.copy()
    lo, hi = np.percentile(G, [2, 97])
    T = np.clip((G - lo) / (hi - lo), 0, 1)
    fl = b.rausch(3, 2)
    b.F = rampe([(0, '#45461d'), (0.5, '#5f6024'), (1, '#77752a')], T)
    gx, gy = -(np.roll(G, -4, 1) - np.roll(G, 4, 1)) / (8 * b.px), -(np.roll(G, -4, 0) - np.roll(G, 4, 0)) / (8 * b.px)
    for lage in range(3):      # die Triebe zeigen hangabwärts wie ein Fell
        Q = b.punkte([4200, 3600, 1700][lage], 1.0)
        for x, y in Q[np.argsort(b.w.random(len(Q)))]:
            j, i = int(y / b.px) % b.n, int(x / b.px) % b.n
            w = np.arctan2(gy[j, i], gx[j, i]) + b.w.normal(0, 0.7)
            t = 0.12 + T[j, i] * 0.55 + lage * 0.10 + b.w.normal(0, 0.10) + fl[j, i] * 0.12
            f = rampe([(0, '#4b4c1f'), (0.35, '#6c6b27'), (0.65, '#8f8931'), (0.9, '#ab9f3d'), (1.1, '#c3b150')], t)
            l = 0.018 + b.w.random() * 0.014
            blaettchen(b, x, y, l, l * 0.44, w + np.pi, f, G[j, i] + lage * 0.0014 + b.w.random() * 0.0012, 0.22, 0.32)
    b.malen(0.32, 0.24, 0.012, 0.0066)
    return b, 0.85


def waldboden():
    """Nadelstreu, Zweiglein und Laub auf dunkler Erde"""
    b = Blatt(2.0, 37)
    P = b.punkte(90, 1.0)
    h, i, d = b.facetten(P, 0.10, 0.005, 0.02, 0.06, 4)
    b.H = b.rausch(4, 3) * 0.022 + h
    b.F = misch(farbe('#503a2c'), farbe('#6a4d37'), glatt(-0.6, 0.6, b.rausch(4, 3))) * ton(b, len(P), 0.06)[i]
    dichte = b.rausch(4, 2)
    for x, y in b.punkte(9000, 1.0):
        j, i = int(y / b.px) % b.n, int(x / b.px) % b.n
        if b.w.random() > 0.72 + dichte[j, i] * 0.6:
            continue
        w = b.w.random() * TAU
        f = rampe([(0, '#6a452c'), (0.4, '#8f6038'), (0.75, '#b58350'), (0.9, '#c79a62'), (1, '#7c7638')], b.w.random())
        for q in (-1, 1):      # zwei Nadeln an einem Fuss
            v = w + q * (0.12 + b.w.random() * 0.12)
            l = 0.036 + b.w.random() * 0.026
            stiel(b, x + np.cos(v) * l / 2, y + np.sin(v) * l / 2, l, 0.0062, v, f * (0.9 + 0.2 * b.w.random()), b.w.normal(0, 0.06), 1.1, 0.4)
    for _ in range(34):
        x, y = b.w.random(2) * b.g
        stiel(b, x, y, 0.10 + b.w.random() * 0.2, 0.011 + b.w.random() * 0.008, b.w.random() * TAU, misch(farbe('#6f4e3b'), farbe('#9a8069'), b.w.random()), b.w.normal(0, 0.12), 1.0, 0.5)
    for _ in range(150):
        x, y = b.w.random(2) * b.g
        l = 0.040 + b.w.random() * 0.03
        f = rampe([(0, '#7e3626'), (0.4, '#a9532e'), (0.7, '#c98d3a'), (1, '#97893d')], b.w.random())
        blaettchen(b, x, y, l, l * 0.55, b.w.random() * TAU, f, None, 0.15 * b.w.random(), 0.35)
    for _ in range(200):      # kleine Moosinseln
        x, y = b.w.random(2) * b.g
        if dichte[int(y / b.px) % b.n, int(x / b.px) % b.n] > -0.05:
            continue
        for _ in range(30):
            a, r = b.w.random() * TAU, 0.055 * np.sqrt(b.w.random())
            l = 0.02 + b.w.random() * 0.012
            blaettchen(b, (x + np.cos(a) * r) % b.g, (y + np.sin(a) * r) % b.g, l, l * 0.45, a, rampe([(0, '#55571f'), (1, '#958c33')], b.w.random()), None, 0.3, 0.3)
    b.malen(0.45, 0.30, 0.009, 0.0042)
    return b, 0.9


def fels():
    """Granit: grosse, kühle Bruchflächen, stumpfe Kanten, wenige Risse, helle Flechten"""
    b = Blatt(2.8, 51)
    P = b.punkte(17, 1.0)
    h1, i1, d1 = b.facetten(P, 0.13, 0.012, 0.045, 0.18, 3)
    P2 = b.punkte(80, 1.0)
    h2, i2, d2 = b.facetten(P2, 0.060, 0.0016, 0.026, 0.12, 5)
    P3 = b.punkte(520, 1.0, 1.8)
    h3, i3, d3 = b.facetten(P3, 0.034, 0.0005, 0.009, 0.05, 9, 1.8)
    riss = np.exp(-(d1 / 0.007) ** 2) * glatt(0.25, 0.7, b.rausch(4, 2))
    korn = b.rausch(60, 2)
    b.H = b.rausch(3, 3) * 0.022 + h1 + h2 + h3 * 0.8 + korn * 0.0005 - 0.016 * riss
    F = misch(farbe('#74717a'), farbe('#918b8d'), glatt(-0.7, 0.7, b.rausch(3, 3)))
    F = F * ton(b, len(P), 0.045, 0.02)[i1] * ton(b, len(P2), 0.05, 0.02)[i2] * ton(b, len(P3), 0.03, 0.008)[i3] * (1 + korn * 0.035)[..., None]
    F = misch(F, F * np.array([1.13, 0.96, 0.82]), glatt(0.1, 0.7, b.rausch(3, 3)) * 0.7)      # rostige Stellen
    b.F = misch(F, farbe('#45404a'), riss * 0.8)
    fl = b.rausch(4, 3) + 0.5 * b.rausch(15, 2)
    m = glatt(0.62, 0.76, fl)
    b.F = misch(b.F, farbe('#a5a68e'), m * 0.55)
    b.H += m * 0.0012
    b.malen(0.27, 0.24, 0.016, 0.0072)
    return b, 0.92


def rinde():
    """Fichtenrinde: lange, versetzte Platten, die ineinander übergehen, dazwischen Risse. Die Kachel ist 1,4 m breit und hoch"""
    b = Blatt(1.4, 67)
    s = 5.5
    warp = b.rausch(4, 2, wy=2) * 0.035
    b.X = b.X + warp
    P = b.punkte(44, 1.0, s)
    i, d, dx, dy = b.zellen(P, 0.018, 6, 3, s)
    kx, ky = b.w.normal(0, 0.17, len(P)), b.w.normal(0, 0.025, len(P))
    hh = b.w.random(len(P)) * 0.014
    rand = (d[..., 1] - d[..., 0]) / 2
    tief = glatt(-0.55, 0.5, b.rausch(7, 2, wy=3))      # wo der Riss tief ist und wo die Platten zusammenhalten
    platte = glatt(0.0, 0.013, rand + b.rausch(30, 2, wy=8) * 0.003)
    P2 = b.punkte(230, 1.0, 4.5)
    h2, i2, d2 = b.facetten(P2, 0.12, 0.0026, 0.005, 0.014, 8, 4.5)
    j = i[..., 0]
    koerper = 0.018 + hh[j] + kx[j] * dx[..., 0] + ky[j] * dy[..., 0]
    b.H = koerper * (platte + (1 - platte) * (1 - tief) * 0.75) + h2 + b.rausch(26, 3, wy=3) * 0.0022
    F = misch(farbe('#80503f'), farbe('#9c6850'), glatt(-0.6, 0.7, b.rausch(4, 3)))
    F = F * ton(b, len(P), 0.09, 0.03)[j] * ton(b, len(P2), 0.06, 0.02)[i2]
    b.F = misch(np.broadcast_to(farbe('#41292400'[:7]), F.shape), F, np.clip(glatt(0.05, 0.8, platte) + (1 - tief) * 0.6, 0, 1))
    fl = b.rausch(4, 3, wy=2) + 0.4 * b.rausch(14, 2)
    b.F = misch(b.F, farbe('#858a68'), glatt(0.55, 0.85, fl) * platte * 0.42)
    b.malen(0.42, 0.34, 0.010, 0.0056)
    return b, 0.95


def nadeln():
    """Ein Fichtenwedel von oben: Mittelrippe unten nach oben, Nadelbüschel schräg nach aussen. u quer (0…1), v längs, längs nahtlos"""
    b = Blatt(1.0, 83)
    b.F[:] = farbe('#2a3413')
    for k in range(26):      # der Zweig in der Mitte, von Nadeln halb verdeckt
        stiel(b, 0.5 + b.w.normal(0, 0.004), (k + 0.5) / 26, 0.09, 0.034, -np.pi / 2 + b.w.normal(0, 0.06), misch(farbe('#5d4027'), farbe('#7a5636'), b.w.random()), 0, 0.35, 0.8, 0)
    for lage in range(4):
        zahl = 46
        for k in range(zahl):
            for q in (-1, 1):
                y = ((k + b.w.random() * 0.7 + lage * 0.25) / zahl) % 1
                quer = 0.5 + q * (-0.05 + b.w.random() * (0.43 - lage * 0.09))
                l, br = 0.20 + b.w.random() * 0.12, 0.030 + b.w.random() * 0.018
                w = -np.pi / 2 + q * (0.62 + b.w.normal(0, 0.14))      # zeigt nach oben und nach aussen
                t = 0.2 + lage * 0.17 + b.w.normal(0, 0.1)
                f = rampe([(0, '#27320f'), (0.35, '#3a4719'), (0.7, '#566024'), (1, '#7d7a33')], t)
                x, yy = quer + np.cos(w) * l * 0.4, y + np.sin(w) * l * 0.4
                blaettchen(b, x % 1, yy % 1, l, br, w, f, 0.004 * lage + b.w.random() * 0.004, 0.06, 0.55)
    b.malen(0.55, 0.42, 0.010, 0.0055)
    return b, 1.0


def tuch():
    """Grobes Leinen, fast weiss: Die Farbe kommt vom Ding. Feines Gewebe, Flecken, weiche Falten"""
    b = Blatt(1.0, 97)
    f = 64
    kette = np.sin(b.X * TAU * f + b.rausch(6, 2) * 0.9)
    schuss = np.sin(b.Y * TAU * f + b.rausch(6, 2) * 0.9)
    wechsel = np.sin(b.X * TAU * f / 2) * np.sin(b.Y * TAU * f / 2)
    gewebe = np.where(wechsel > 0, np.abs(kette), np.abs(schuss))
    P = b.punkte(60, 1.0)
    h, i, d = b.facetten(P, 0.05, 0.001, 0.03, 0.08, 3)
    b.H = gewebe * 0.0011 + h * 0.8 + b.rausch(4, 3) * 0.006
    n = b.rausch(3, 4)
    b.F = np.broadcast_to(farbe('#d9cfbd'), b.F.shape) * (1 + 0.09 * n + 0.05 * b.rausch(24, 2) + 0.05 * (gewebe - 0.6))[..., None] * ton(b, len(P), 0.018, 0.008)[i]
    b.malen(0.3, 0.16, 0.012, 0.004)
    return b, 0.8


def holz():
    """Entrindetes Holz: lange Fasern und breite Messerschnitte. Faser läuft senkrecht (v)"""
    b = Blatt(0.8, 103)
    s = 5.0
    P = b.punkte(46, 1.0, s)
    h, i, d = b.facetten(P, 0.10, 0.0016, 0.004, 0.02, 4, s)
    faser = b.rausch(26, 3, 0.6, wy=2)
    ader = np.sin((b.X + b.rausch(3, 2, wy=1) * 0.05) * TAU * 16)
    b.H = h + faser * 0.0010
    F = misch(farbe('#a87d56'), farbe('#c29a6c'), glatt(-0.8, 0.8, faser + 0.35 * ader))
    b.F = F * ton(b, len(P), 0.06, 0.02)[i]
    riss = np.exp(-(np.abs(b.rausch(9, 2, wy=1)) / 0.035) ** 2) * glatt(0.25, 0.6, b.rausch(5, 2, wy=2))
    b.H -= riss * 0.003
    b.F = misch(b.F, farbe('#5e4030'), riss * 0.7)
    b.malen(0.45, 0.3, 0.006, 0.002)
    return b, 0.7


def schnitt():
    """Stirnholz: Jahrringe um die Mitte, Risse nach aussen. Nicht nahtlos, ein Bild für jede Schnittfläche"""
    b = Blatt(1.0, 109)
    x, y = b.X - 0.5 + b.rausch(3, 2) * 0.03, b.Y - 0.5 + b.rausch(3, 2) * 0.03
    r, a = np.hypot(x, y), np.arctan2(y, x)
    ring = np.abs(np.sin(r * TAU * 9 + b.rausch(4, 2) * 0.8)) ** 0.6
    F = misch(farbe('#b98a58'), farbe('#e0b67e'), ring)
    F = misch(F, farbe('#a8703f'), glatt(0.14, 0.0, r) * 0.6)
    P = b.punkte(44, 1.0)
    h, i, d = b.facetten(P, 0.10, 0.003, 0.01, 0.05, 4)
    F = F * ton(b, len(P), 0.05, 0.02)[i]
    H = h + ring * 0.004
    for w in np.array([0.4, 1.9, 2.5, 4.1, 5.3]) + b.w.normal(0, 0.2, 5):
        q = np.abs((a - w + np.pi + b.rausch(5, 1) * 0.12) % TAU - np.pi) * r
        l = 0.12 + b.w.random() * 0.3
        k = np.exp(-(q / (0.002 + 0.004 * b.w.random())) ** 2) * glatt(0.02, 0.06, r) * glatt(l, l * 0.7, r)
        H, F = H - k * 0.02, misch(F, farbe('#5a3a26'), k * 0.8)
    b.H, b.F = H, misch(F, farbe('#6b412f'), glatt(0.43, 0.47, r))
    b.malen(0.45, 0.25, 0.010, 0.005)
    return b, 0.6

def blatt():
    """Ein Laubblatt, fast weiss: Rippen und zwei Hälften mit breiten Flächen dazwischen. u quer, v von der Spitze (oben) zum Stiel"""
    b = Blatt(1.0, 113)
    x, y = b.X - 0.5, 1 - b.Y      # y: 0 am Stiel, 1 an der Spitze
    ax = np.abs(x)
    s = (y - ax * 0.95) * 7      # Seitenrippen laufen schräg nach vorn
    k = np.floor(s)
    f = s - k
    toene = 1 + b.w.normal(0, 0.045, 64)
    b.H = 0.05 * np.minimum(f, 1 - f) * glatt(0, 0.1, ax) + 0.03 * glatt(0.03, 0.0, ax) + b.rausch(6, 2) * 0.006
    F = np.broadcast_to(farbe('#e2dccb'), b.F.shape) * (toene[(k.astype(int) + 20) % 32 + 32 * (x > 0)])[..., None] * np.where(x > 0, 1.03, 0.95)[..., None]
    F = misch(F, farbe('#fffbe6'), np.maximum(np.exp(-(ax / 0.014) ** 2), 0.7 * np.exp(-(np.minimum(f, 1 - f) / 0.05) ** 2) * glatt(0, 0.06, ax)) * 0.8)
    b.F = F * (1 - 0.14 * glatt(0.3, 0.5, ax))[..., None]
    b.malen(0.3, 0.12, 0.02, 0.012)
    return b, 0.8


def fell():
    """Wolltuch, fast weiss: grobes Köpergewebe, von feinen Haaren überzogen"""
    b = Blatt(0.5, 127)
    f = 52
    x, y = (b.X + b.rausch(5, 2) * 0.0035) * f / b.g, (b.Y + b.rausch(5, 2) * 0.0035) * f / b.g
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = (x - i) * 2 - 1, (y - j) * 2 - 1
    auf = ((i + j) % 4) < 2
    rund = lambda q: np.sqrt(np.clip(1 - 0.92 * q * q, 0, 1))
    kette, schuss = rund(u) + np.where(auf, 0.55, -0.55), rund(v) + np.where(auf, -0.55, 0.55)
    haar = b.rausch(90, 2, wy=30) * 0.5 + b.rausch(30, 2, wy=90) * 0.5
    b.H = np.maximum(kette, schuss) * 0.0019 + haar * 0.0011 + b.rausch(4, 2) * 0.004
    b.H = b.weich(0.0011)
    tk, ts = 1 + b.w.normal(0, 0.035, f), 1 + b.w.normal(0, 0.035, f)
    F = np.broadcast_to(farbe('#ddd3bf'), b.F.shape) * np.where(kette > schuss, tk[i % f], ts[j % f])[..., None]
    b.F = F * (1 + 0.05 * haar + 0.05 * b.rausch(4, 3))[..., None]
    b.malen(0.24, 0.10, 0.004, 0.0022)
    return b, 1.0



def flint():
    """Feuerstein: muschelige Bruchflächen, die übereinander liegen wie Schuppen, mit feinen Wellen um den Schlagpunkt"""
    b = Blatt(0.25, 163)
    n = 130
    r = np.sort(0.013 + 0.042 * b.w.random(n) ** 1.5)[::-1]      # die kleinen, jüngsten zuoberst
    x, y, a = b.w.random(n) * b.g, b.w.random(n) * b.g, 0.5 + b.w.normal(0, 0.9, n) + np.pi * (b.w.random(n) < 0.5)
    kx, ky = b.w.normal(0, 0.075, n), b.w.normal(0, 0.075, n)
    um = lambda q: (q + b.g / 2) % b.g - b.g / 2
    krumm, krumm2 = b.rausch(10, 3) * 0.0036, b.rausch(10, 3) * 0.0036
    grund = b.rausch(3, 2) * 0.0010
    H, I, W = grund.copy(), np.zeros(b.H.shape, int), np.zeros(b.H.shape)
    for k in range(n):
        u, v = drehe(um(b.X - x[k]) + krumm, um(b.Y - y[k]) + krumm2, a[k])
        d = np.sqrt((u / r[k]) ** 2 + (v / (r[k] * (0.62 + 0.10 * u / r[k]))) ** 2)
        weg = np.hypot(u + r[k] * 0.95, v) / r[k]      # vom Schlagpunkt aus gemessen
        h = grund - 0.050 * r[k] * (1 - d * d) + kx[k] * u + ky[k] * v + 0.016 * r[k] * np.exp(-(weg / 0.28) ** 2) + np.sin(weg ** 1.25 * 24) * 0.0022 * r[k] * np.clip(1.25 - weg * 0.6, 0, 1)
        da = d < 1
        H, I, W = np.where(da, h, H), np.where(da, k, I), np.where(da, weg, W)
    b.H = H
    b.H = b.weich(0.00028) + b.rausch(80, 2) * 0.000025
    F = misch(farbe('#35363a'), farbe('#4b4c4f'), glatt(-0.5, 0.7, b.rausch(4, 3))) * ton(b, n, 0.04, 0.012)[I]
    F = misch(F, farbe('#6e6557'), glatt(0.40, 0.85, b.rausch(6, 3)) * 0.45)      # honigfarbene Wolken
    b.F = F * (1.05 - 0.05 * np.clip(W, 0, 2))[..., None]
    b.malen(0.10, 0.13, 0.0012, 0.0006)
    return b, 0.62


KACHELN = {'pfad': pfad, 'moos': moos, 'waldboden': waldboden, 'fels': fels, 'rinde': rinde, 'nadeln': nadeln, 'tuch': tuch, 'holz': holz, 'schnitt': schnitt, 'blatt': blatt, 'fell': fell, 'flint': flint}


def _eine(name):
    t = time.time()
    b, st = KACHELN[name]()
    B = b.bilder(512, st)
    os.makedirs(ZIEL, exist_ok=True)
    p = os.path.join(ZIEL, f'kachel-{name}.webp')
    bogen(B).save(p, quality=84, method=6)
    return name, B, b.g, os.path.getsize(p), time.time() - t


if __name__ == '__main__':
    a = sys.argv[1:]
    schau = a.pop(a.index('--schau') + 1) if '--schau' in a else None
    namen = [x for x in a if x in KACHELN] or list(KACHELN)
    with ProcessPoolExecutor(min(8, len(namen))) as ex:
        fertig = list(ex.map(_eine, namen))
    masse = os.path.join(ZIEL, 'kacheln.json')
    alt = {k['name']: k for k in json.load(open(masse))} if os.path.exists(masse) else {}
    for n, B, g, kb, t in fertig:
        alt[n] = {'name': n, 'meter': g}
        print(f'{n:10s} {kb / 1024:6.0f} KB  {t:5.1f} s   mittlere Farbe #' + ''.join(f'{int(v * 255):02x}' for v in B[0].mean((0, 1))))
    json.dump([alt[n] for n in KACHELN if n in alt], open(masse, 'w'))
    if schau:
        s = 512
        sp = min(3, len(fertig))
        gr = Image.new('RGB', (sp * s, -(-len(fertig) // sp) * s))
        for k, (n, B, *_r) in enumerate(fertig):
            gr.paste(ansicht(B, 1 if n in ('schnitt',) else 2).resize((s, s), Image.LANCZOS), (k % sp * s, k // sp * s))
        gr.save(schau)
