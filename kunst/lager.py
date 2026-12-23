# Das Lager der ersten Nacht: Zelt, Feuerstelle, Unterstand, Torstein, Werkzeug und was man in die Hand nimmt.
# Masse in Metern, Ursprung am Boden, wo nichts anderes steht. Der Eingang des Zelts schaut nach +z.
import numpy as np
import bpy      # noqa: F401  zuerst: Erst damit gibt es bmesh und mathutils
import bmesh    # noqa: F401
from mathutils import Vector

from blatt import TAU, farbe, glatt, misch, rampe
from koerper import ebene, koerper, quader, smax, smin
from natur import bueschel, bvh, fichtenast, moosdecke, rausch3, schatten, wedel
from netz import Netz, V, achse, einheit, kasten, normalen, rohr

W = np.random.default_rng
HANF, NAHT = '#c9a46c', '#f6e6bd'


# ------------------------------------------------------------------ Tuch, Seil, Stangen
def flaeche(nz, f, nu, nv, ton, stoff='tuch', ao=1.0, wind=0.0, durch=0.0, meter=1.0, drehen=False):
    """Tuch als Gitter: f(u, v) → Ort, u und v von 0 bis 1. ton, ao, wind dürfen Funktionen von (u, v, Ort) sein"""
    U, Vv = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij')
    P = np.array([[f(u, v) for v in Vv[0]] for u in U[:, 0]], float)
    lu = np.concatenate([np.zeros((1, nv + 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1), 0)])
    lv = np.concatenate([np.zeros((nu + 1, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=-1), 1)], 1)
    i, j = np.meshgrid(np.arange(nu), np.arange(nv), indexing='ij')
    n = nv + 1
    a, b, c, d = (i * n + j).ravel(), ((i + 1) * n + j).ravel(), ((i + 1) * n + j + 1).ravel(), (i * n + j + 1).ravel()
    wechsel = ((i + j) % 2 == 0).ravel()[:, None]
    T = np.concatenate([np.where(wechsel, np.stack([a, b, c], -1), np.stack([a, b, d], -1)), np.where(wechsel, np.stack([a, c, d], -1), np.stack([b, c, d], -1))])
    if drehen:
        T = T[:, ::-1]
    p = P.reshape(-1, 3)
    nimm = lambda x: np.array([x(u, v, q) for u, v, q in zip(U.ravel(), Vv.ravel(), p)]) if callable(x) else x
    nz.dazu(p, T, None, np.stack([lu.max(1, keepdims=True) * U, lv], -1).reshape(-1, 2) / meter, nimm(ton), stoff, nimm(ao), nimm(wind), durch)
    return P


def seil(nz, M, r=0.011, ton=HANF, seiten=6, ao=1.0, wind=0.0):
    """Gedrehtes Seil: Die Holzfaser läuft schräg um das Rohr"""
    a = Netz()
    rohr(a, M, r, seiten, 'holz', ton, 0.22, 1, lambda k, w: 1 + 0.14 * np.cos(3 * w - k * 1.5), ao, wind)
    a.t[0][2][:, 0] += a.t[0][2][:, 1] * 1.1
    nz.netz(a)
    return nz


def bund(nz, mitte, ax, r, windungen=4, dick=0.011, ton=HANF, breit=None, flach=1.0, je=11, start=0.0):
    """Seil, mehrmals um etwas gewickelt. flach: zweite Halbachse als Anteil"""
    ax = einheit(np.asarray(ax, float))
    u = einheit(np.cross(ax, V(0, 0, 1) if abs(ax[2]) < 0.9 else V(1, 0, 0)))
    v = np.cross(ax, u)
    n = int(windungen * je)
    t = np.linspace(0, 1, n + 1)
    b = breit if breit is not None else windungen * dick * 1.9
    q = 1 + 0.03 * np.sin(t * windungen * 9)
    return seil(nz, np.asarray(mitte, float) + ax * ((t - 0.5) * b)[:, None] + (u * np.cos(t * windungen * TAU + start)[:, None] + v * np.sin(t * windungen * TAU + start)[:, None] * flach) * (r * q)[:, None], dick, ton, 5)


def wickel(nz, M, R, hoehe, windungen, dick, ton, je=12, start=0.0, ueber=None):
    """Schnur, eng um einen krummen Stab gewickelt: Sie folgt seiner Mitte M und seinem Radius R. hoehe(t, winkel): wo am Stab; ueber(hoehe, winkel): wie weit sie dort auf anderen Windungen liegt"""
    t = np.linspace(0, 1, int(windungen * je) + 1)
    a = t * windungen * TAU + start
    y = hoehe(t, a)
    mitte = np.stack([np.interp(y, M[:, 1], M[:, k]) for k in range(3)], -1)
    r = np.interp(y, M[:, 1], R) * 1.02 + dick * 0.72 + (0 if ueber is None else ueber(y, a)) + 0.0004 * np.sin(a * 1.4)
    return seil(nz, mitte + np.stack([np.cos(a) * r, 0 * a, np.sin(a) * r], -1), dick, ton, 5)


def naht(nz, M, N, abstand=0.055, l=0.028, dick=0.006, ton=NAHT, schraeg=0.0, hebe=0.004, wind=0.0):
    """Einzelne Stiche entlang einer Linie"""
    M, N = np.asarray(M, float), np.asarray(N, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(M, axis=0), axis=1))])
    for x in np.arange(abstand * 0.5, s[-1], abstand):
        p, n = [np.array([np.interp(x, s, Q[:, k]) for k in range(3)]) for Q in (M, N)]
        r = einheit(np.array([np.interp(min(x + 0.01, s[-1]), s, M[:, k]) - np.interp(max(x - 0.01, 0), s, M[:, k]) for k in range(3)]))
        n = einheit(n)
        q = np.cross(n, r)
        r, q = r * np.cos(schraeg) + q * np.sin(schraeg), q * np.cos(schraeg) - r * np.sin(schraeg)
        p = p + n * hebe
        P = [p - r * l / 2, p - q * dick / 2 + n * 0.001, p + r * l / 2, p + q * dick / 2 + n * 0.001]
        nz.dazu(P, [[0, 1, 2], [0, 2, 3]], n, [[0, 0], [0.02, 0], [0.02, 0.03], [0, 0.03]], ton, 'tuch', 1.0, wind)
    return nz


def stange(nz, a, b, r0, r1, ton='#a98d70', w=None, krumm=0.012, seiten=8, ringe=8, ende='#dfc39a', stummel=0, stoff='holz'):
    """Eine Stange aus dem Wald: nicht ganz gerade, mit Astansätzen"""
    w = w or W(1)
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = np.linspace(0, 1, ringe)
    l = np.linalg.norm(b - a)
    q = einheit(np.cross(b - a, V(0.3, 0.2, 1)))
    M = a + (b - a) * t[:, None] + q * (krumm * l * np.sin(t * np.pi * 1.3 + w.random() * 2))[:, None]
    R = r0 + (r1 - r0) * t
    R = R * (1 + 0.05 * np.sin(t * 19 + w.random() * 6))
    p0 = w.random() * TAU
    rohr(nz, M, R, seiten, stoff, ton, 0.8, 1, lambda k, x: 1 + 0.06 * np.sin(x * 3 + p0 + k * 0.6), 1.0, 0, ende, ende, 0.16)
    for _ in range(stummel):
        s = w.uniform(0.15, 0.9)
        p = np.array([np.interp(s, t, M[:, k]) for k in range(3)])
        d = einheit(np.cross(b - a, w.normal(0, 1, 3)) / l + (b - a) / l * 0.7)
        rr = np.interp(s, t, R)
        rohr(nz, [p + d * rr * 0.5, p + d * (rr + 0.035)], [rr * 0.45, rr * 0.35], 5, stoff, ton, 0.8, 1, None, 1, 0, None, ende)
    return M


# ------------------------------------------------------------------ Zelt
def zelt():
    w, nz = W(7), Netz()
    L, B, H = 1.65, 1.45, 1.95
    GELB, HELL, DRECK = np.array([1.09, 0.80, 0.31]), np.array([1.17, 0.92, 0.42]), np.array([0.74, 0.50, 0.26])

    def ton(a, y, seed):
        n = rausch3(V(a * 0.9, y * 0.9, seed), 5, 1.2)
        f = misch(GELB, HELL, float(np.clip(0.35 + 0.45 * n + 0.25 * (y / H - 0.4), 0, 1)))
        rand = glatt(0.42, 0.02, y + 0.14 * rausch3(V(a, 0, seed), 9, 3.0))
        f = misch(f, DRECK, 0.62 * rand)
        fleck = glatt(0.35, 0.42, rausch3(V(a, y, seed + 3), 3, 1.1)) * glatt(0.56, 0.44, rausch3(V(a, y, seed + 3), 3, 1.1))      # Wasserrand
        return f * (1 - 0.10 * fleck)

    def falten(a, v, anker, lang=2.3, k=13, amp=0.024, weit=0.75):
        s = 0.0
        for a0, v0, ph in anker:
            dx, dy = a - a0, (v - v0) * lang
            r = np.hypot(dx, dy)
            s += np.cos(np.arctan2(dy, dx) * k + ph) * np.exp(-r / weit) * min(1, r / 0.22) * amp
        return s

    # Seitenbahnen: vom Seil am First zum Boden, dazwischen hängt das Tuch durch
    for s in (-1, 1):
        nin = einheit(V(-s * H, -B, 0))
        anker = [(-L, 0, 1.0 + s), (L, 0, 2.0 - s), (-L, 1, 0.5), (0, 1, 1.7 + s), (L, 1, 2.6)]

        def bahn(u, v, s=s, nin=nin, anker=anker):
            a = -L * 1.03 + 2.06 * L * u
            zw = abs(np.sin(np.pi * a / L)) if abs(a) < L else 0.0
            oben = V(s * 0.012, H + 0.012 - 0.115 * (1 - (a / L) ** 2), a)
            unten = V(s * (B + 0.13 - 0.05 * zw), 0.035 + 0.075 * zw, a * (1.05 + 0.02 * s))
            tief = 0.095 * np.sin(np.pi * v ** 0.85) * (1 - 0.92 * min(1, abs(a / L)) ** 3.2) - 0.012
            zug = 0.013 * np.sin((a / L * 1.4 + v * 2.2 * s) * 5 + s) * np.sin(np.pi * v)
            return oben + (unten - oben) * v + nin * (tief + falten(a, v, anker) + zug)
        P = flaeche(nz, bahn, 34, 22, lambda u, v, p, s=s: ton(p[2], p[1], s * 3.0), 'tuch', lambda u, v, p: 0.80 + 0.20 * glatt(0, 0.35, p[1]), lambda u, v, p: 0.10 * np.sin(np.pi * v) * np.sin(np.pi * u), 0.95, 1.0, s < 0)
        aus = -nin
        # Säume vorn, hinten, unten; dazu Stiche und zwei Nähte zwischen den Stoffbahnen
        for kante in (P[0], P[-1]):
            rohr(nz, kante[::2] + aus * 0.004, 0.013, 5, 'tuch', GELB * 0.86, 1.0, 1)
            naht(nz, kante + V(0, 0, 0.045 * (1 if kante is P[0] else -1)) + aus * 0.006, np.tile(aus, (len(kante), 1)))
        rohr(nz, P[:, -1] + aus * 0.004, 0.012, 5, 'tuch', DRECK * 1.05, 1.0, 1)
        naht(nz, P[1:-1, -2] + aus * 0.012, np.tile(aus, (len(P) - 2, 1)), 0.07)
        for i in (11, 23):
            q = P[i] + aus * 0.005
            naht(nz, q, np.tile(aus, (len(q), 1)), 0.062, 0.034, 0.006, NAHT, 0.5)
            rohr(nz, q[1:-1:2], 0.006, 4, 'tuch', GELB * 0.82, 1.0, 1)
        # Flicken: ein helles und ein rötliches Stück, mit groben Stichen
        for u0, v0, bu, bv, f, dr in ([(0.70, 0.66, 0.115, 0.15, '#e9d6a6', 0.10)] if s < 0 else [(0.34, 0.42, 0.09, 0.12, '#c98a5a', -0.16), (0.80, 0.80, 0.07, 0.09, '#ecdab0', 0.2)]):
            c, sn = np.cos(dr), np.sin(dr)

            def flick(u, v, s=s):
                x, y = (u - 0.5) * 2, (v - 0.5) * 2
                x, y = x * (1 + 0.05 * np.sin(y * 3)), y * (1 + 0.06 * np.sin(x * 2.5 + 1))
                uu, vv = u0 + (x * c - y * sn) * bu, v0 + (x * sn + y * c) * bv
                return bahn(uu, vv, s, nin, anker) + aus * (0.010 + 0.003 * np.sin(x * 7) * np.sin(y * 6))
            Q = flaeche(nz, flick, 6, 6, farbe(f) * 1.12, 'tuch', 1.0, 0.05, 0.75, 1.0, s < 0)
            R = np.concatenate([Q[:, 0], Q[-1, 1:], Q[-2::-1, -1], Q[0, -2::-1]])
            m = R.mean(0)
            naht(nz, m + (R - m) * 0.94 + aus * 0.004, np.tile(aus, (len(R), 1)), 0.05, 0.05, 0.008, '#5a3d2a', np.pi / 2)

    # Rückwand
    def hinten(u, v):
        x = (u * 2 - 1) * (0.02 + v * (B + 0.10))
        return V(x, H - 0.02 - v * (H - 0.05), -L * 1.02 + 0.09 * np.sin(np.pi * v) * (1 - (2 * u - 1) ** 2) + falten(x, v, [(0, 0, 0.6), (-B, 1, 0.9), (B, 1, 2.0)], 1.9, 12, 0.02))
    P = flaeche(nz, hinten, 18, 16, lambda u, v, p: ton(p[0], p[1], 8.0) * 0.96, 'tuch', lambda u, v, p: 0.8 + 0.2 * glatt(0, 0.35, p[1]), 0.02, 0.95, 1.0, True)
    naht(nz, P[9] + V(0, 0, -0.006), np.tile(V(0, 0, -1), (17, 1)), 0.06, 0.034, 0.006, NAHT, 0.5)

    # Vorn: zwei Bahnen, die nach aussen umschlagen. Dazwischen bleibt ein Dreieck offen
    for s, wu in ((-1, 0.62), (1, 0.40)):
        def klappe(u, v, s=s, wu=wu):      # u: 0 an der Stange, 1 an der Öffnung
            y = H - 0.05 - v * (H - 0.09)
            aussen, innen = 0.015 + v * (B + 0.10), 0.01 + wu * v ** 1.25
            x = aussen + (innen - aussen) * u
            welle = 0.045 * np.sin(u * 10 + 1.2 * s) * v * (0.25 + 0.75 * u)
            um = 0.24 * glatt(0.55, 1.0, u) ** 1.3 * v ** 1.2      # der Rand schlägt nach aussen um
            return V(s * (x + um * 0.42), y + 0.03 * glatt(0.8, 1, u) * v, L * 1.02 + 0.02 + welle + um + falten(x, v, [(0, 0, 1.4 * s)], 1.9, 12, 0.02))
        P = flaeche(nz, klappe, 14, 18, lambda u, v, p, s=s: ton(p[0], p[1], 5.0 + s) * (0.94 + 0.1 * u), 'tuch', lambda u, v, p: 0.8 + 0.2 * glatt(0, 0.3, p[1]), lambda u, v, p: 0.30 * u * v, 0.95, 1.0, s > 0)
        rohr(nz, P[-1], 0.012, 5, 'tuch', GELB * 0.9, 1.0, 1, wind=0.30 * np.linspace(0, 1, 19))
        naht(nz, P[-2] + V(0, 0, 0.008), np.tile(V(0, 0, 1), (19, 1)), 0.055, wind=0.2)
        rohr(nz, P[:, -1][::2], 0.011, 5, 'tuch', DRECK, 1.0, 1)

    return nz


def zeltinnen():
    """Stangen, Seile, Pflöcke, Bretterboden und die drei Schlafplätze"""
    w, nz = W(9), Netz()
    L, B, H = 1.65, 1.45, 1.95
    # Zwei Böcke aus gekreuzten Stangen, dazwischen das Firstseil
    for z, k in ((L - 0.04, 1), (-L + 0.04, -1)):
        for s in (-1, 1):
            a = V(s * (B - 0.055), -0.12, z - 0.03 * k + 0.036 * s * k)
            top = V(-s * (0.245 + 0.03), H + 0.33 + 0.05 * w.random(), z - 0.03 * k + 0.036 * s * k)
            stange(nz, a, top, 0.042, 0.034, ['#a2805f', '#8f6f53'][s > 0], w, 0.004, 8, 9, stummel=2)
        bund(nz, V(0, H - 0.02, z), V(0.05, 1, 0), 0.078, 4, 0.014, HANF, 0.09, 0.95)
        bund(nz, V(0, H + 0.0, z), V(0.75, 0.5, 0.25), 0.082, 2, 0.013, HANF, 0.045, 0.9)
    t = np.linspace(0, 1, 13)
    seil(nz, np.stack([0 * t, H - 0.012 - 0.115 * (1 - (2 * t - 1) ** 2), (2 * t - 1) * (L - 0.04)], -1), 0.013)

    # Pflöcke mit Schlaufe
    for s in (-1, 1):
        for a in (-L * 1.05, 0.0, L * 1.05):
            p = V(s * (B + 0.25), 0.0, a * 1.06)
            d = einheit(V(s * 0.42, 1, 0.18 * np.sign(a)))
            stange(nz, p - d * 0.14, p + d * 0.22, 0.030, 0.034, '#94714f', w, 0.0, 7, 3)
            ecke = V(s * (B + 0.11), 0.06, a)
            for q in (-0.016, 0.016):
                seil(nz, [ecke + V(0, 0, q * 0.3), (ecke + p + d * 0.1) / 2 + V(0, 0.012, q), p + d * 0.12 + V(s * 0.03, 0, q)], 0.008, HANF, 5)

    # Boden aus Brettern
    z = -L + 0.20
    while z < L + 0.12:
        b = w.uniform(0.20, 0.30)
        kurz = w.uniform(-0.10, 0.06)
        quader(nz, V(w.normal(0, 0.03), 0.030 + w.normal(0, 0.004), z + b / 2), (2 * B - 0.50 + kurz, 0.05, b - 0.014), achse((0, 1, 0), w.normal(0, 0.008)), 'holz', misch(farbe('#8f6f56'), farbe('#b79373'), w.random()), 0.010, 0, 0.8, 0.62, 0.004, w)
        z += b

    lagerstatt(nz, w, -0.76, 0.05, 'blau', False)
    lagerstatt(nz, w, 0.02, -0.10, 'rot', False)
    lagerstatt(nz, w, 0.78, 0.02, 'grau', True)
    gefaltet(nz, V(-0.30, 0.055, 1.28), 0.20, w, 'rot')
    gefaltet(nz, V(-0.27, 0.185, 1.27), 0.05, w, 'creme')
    return nz


WOLLE = {'blau': (['#8d9aa6', '#dcd3bf', '#566777'], '#79889a'), 'rot': (['#c9b79a', '#a4442f', '#e4d8bf'], '#c0a988'), 'grau': (['#a8a49c', '#8a8780', '#c6c1b4'], '#9c988f'), 'creme': (['#e9dec6', '#b04a34', '#e9dec6'], '#e2d5ba')}


def streifen(art, x):
    """Farbe quer zum Streifen, x in Metern"""
    a, b, c = [farbe(h) for h in WOLLE[art][0]]
    m = (x + 100) % 0.36
    f = a
    for von, bis, t in ((0.06, 0.10, b), (0.12, 0.135, c), (0.155, 0.17, b), (0.25, 0.262, c)):
        k = glatt(von - 0.006, von + 0.004, m) * glatt(bis + 0.006, bis - 0.004, m)
        f = misch(f, t, float(k))
    return f * 1.08


def lagerstatt(nz, w, x0, z0, art, leer):
    """Schlafplatz: Tannenzweige, darauf eine Wolldecke. leer: glatt gestrichen, niemand hat hier geschlafen"""
    b, l = 0.62, 1.95
    for i in range(12):
        s = -1 if i % 2 else 1
        z = z0 - l / 2 + l * (i + 0.5) / 12
        wedel(nz, w, V(x0 + s * 0.20, 0.075, z), einheit(V(s, -0.10, w.normal(0, 0.3))), V(0, 1, 0), 0.26, 0.17, 2, np.array([0.8, 0.86, 0.8]), 0.10, V(0, 1, 0), 0, 0, 0.35)
    ph = w.random(4) * TAU

    def d(u, v):
        x, z = (u - 0.5) * b, (v - 0.5) * l
        rand = min(1, (0.5 - abs(u - 0.5)) / 0.14) * min(1, (0.5 - abs(v - 0.5)) / 0.05)
        h = 0.085 + 0.055 * np.sqrt(max(0, rand)) + 0.055 * glatt(0.13, 0.05, v) * rand
        if leer:
            h += 0.004 * np.sin(z * 9 + ph[0])
        else:
            h += rand * (0.030 * np.sin(z * 7 + x * 9 + ph[0]) * glatt(0.2, 0.5, v) + 0.022 * np.sin(z * 15 - x * 13 + ph[1]) + 0.045 * np.exp(-((x - 0.05) ** 2 / 0.018 + (z - 0.25) ** 2 / 0.12)))
            x += 0.05 * np.sin(z * 3 + ph[2]) * glatt(0.3, 0.8, v)
        return V(x0 + x * (1 + 0.05 * (1 - rand)), h if rand > 0 else 0.062, z0 - z)
    flaeche(nz, d, 14, 40, lambda u, v, p: streifen(art, v * l) * (0.96 + 0.06 * np.sin(u * 40)), 'fell', lambda u, v, p: 0.55 + 0.30 * glatt(0.06, 0.14, p[1]), 0, 0, 0.5, True)


def gefaltet(nz, wo, dreh, w, art, masse=(0.50, 0.12, 0.30), lagen=3):
    """Eine zusammengelegte Decke"""
    R = achse((0, 1, 0), dreh)
    lx, ly, lz = masse
    for k in range(lagen):
        h = ly / lagen
        off = V(w.normal(0, 0.006), (k + 0.5) * h, w.normal(0, 0.008))

        def f(u, v, off=off, h=h, k=k):
            a = v * TAU
            c, s = np.cos(a), np.sin(a)
            z, y = np.sign(c) * abs(c) ** 0.45 * lz / 2, np.sign(s) * abs(s) ** 0.75 * h / 2 * 1.08
            e = 1 - 0.55 * (abs(2 * u - 1) ** 14)
            return np.asarray(wo) + R @ (V((u - 0.5) * lx, y * e + 0.004 * np.sin(u * 9 + k * 2) * np.sin(a), z * (1 - 0.05 * abs(2 * u - 1) ** 6)) + off)
        flaeche(nz, f, 26, 14, lambda u, v, p: streifen(art, u * lx + 0.03), 'fell', 0.62 + 0.10 * k, 0, 0, 0.5, False)
        for u in (0.0, 1.0):      # Stirnseite
            r = np.array([f(u, v) for v in np.linspace(0, 1, 15)[:-1]])
            m = r.mean(0)
            T = [[14, i, (i + 1) % 14] if u else [14, (i + 1) % 14, i] for i in range(14)]
            nz.dazu(np.vstack([r, m]), T, R @ V(1 if u else -1, 0, 0), np.zeros((15, 2)), streifen(art, u * lx + 0.03) * 0.8, 'fell', 0.6)


def schal(l1=0.62, l2=0.46, b=0.17):
    """Schal, über ein Seil gehängt. Weiss, die Farbe kommt vom Material. Ursprung am Seil"""
    nz, w = Netz(), W(4)

    def f(u, v):
        s = -l2 + (l1 + l2) * v
        x = (u - 0.5) * b * (0.82 + 0.30 * abs(s))
        falte = 0.020 * np.sin(u * 13 + s * 2.0) * min(1, abs(s) / 0.10) + 0.010 * np.sin(u * 23 - s * 5)
        y = -abs(s) + 0.028 * np.exp(-(s / 0.05) ** 2) + 0.018
        z = np.tanh(s / 0.035) * 0.024 + falte + 0.03 * s
        return V(x + 0.02 * np.sin(s * 6), y, z)
    P = flaeche(nz, f, 12, 26, lambda u, v, p: farbe('#f2efe6') * (0.90 + 0.10 * np.sin(v * 60)), 'fell', lambda u, v, p: 0.75 + 0.25 * v, lambda u, v, p: 0.35 * min(1, abs(p[1]) / 0.5) ** 1.4, 0.25, 0.5)
    for ende in (P[:, 0], P[:, -1]):      # Fransen
        for i in range(0, 13):
            p = ende[i]
            q = p + V(w.normal(0, 0.006), -0.055 - 0.02 * w.random(), w.normal(0, 0.006))
            nz.dazu([p - V(0.005, 0, 0), p + V(0.005, 0, 0), q], [[0, 1, 2]], V(0, 0, 1), np.zeros((3, 2)), '#dcd8cc', 'fell', 0.9, [0.3, 0.3, 0.42])
    return nz


def fetzen():
    """Ein Fetzen Wolle, am dürren Ast hängen geblieben. Dazu der Ast"""
    nz, w = Netz(), W(6)
    M = stange(nz, V(0, -0.3, 0), V(0.14, 2.35, 0.05), 0.085, 0.022, '#ffffff', w, 0.02, 9, 10, None, 0, 'rinde')
    for s, d, l in ((0.62, V(0.9, 0.45, 0.15), 0.85), (0.50, V(-0.8, 0.55, -0.1), 0.6), (0.76, V(-0.5, 0.7, 0.5), 0.45), (0.84, V(0.5, 0.8, -0.3), 0.35)):
        p = np.array([np.interp(s, np.linspace(0, 1, len(M)), M[:, k]) for k in range(3)])
        d = einheit(d)
        rohr(nz, [p + d * l * x + V(0, 0.09 * l * x * x, 0) for x in np.linspace(0, 1, 5)], np.linspace(0.028, 0.007, 5), 6, 'rinde', '#ffffff', 1.4, 1)
    return nz


def wolle():
    nz, w = Netz(), W(8)

    def f(u, v):
        return V((u - 0.5) * (0.16 - 0.06 * v) + 0.02 * np.sin(v * 5), -0.30 * v * (1 + 0.25 * np.sin(u * 9)) + 0.02 * (1 - v), 0.02 * np.sin(u * 8 + v * 3) + 0.012)
    flaeche(nz, f, 7, 9, lambda u, v, p: farbe('#eeebe2') * (0.85 + 0.15 * v), 'fell', 0.9, lambda u, v, p: 0.9 * v, 0.3, 0.5)
    return nz


# ------------------------------------------------------------------ Stein
def aus_stein(P, T, ton, stoff='fels', meter=2.8, boden=0.0, weit=0.8, unter=-0.3, strahlen=36):
    """Fertiger Stein: Kachel aus drei Richtungen, Schatten in Rillen und Winkeln"""
    N = normalen(P, T)
    B = bvh(P, T)
    if unter is not None:
        T = T[(P[T][:, :, 1] > unter).any(1)]
    p, t, n, uv, i = kasten(P, T, N, meter)
    ao = schatten(P, N, B, strahlen, weit, boden)[i]
    nz = Netz().dazu(p, t, n, uv, ton(p, n) if callable(ton) else ton, stoff, 0.2 + 0.8 * ao)
    return nz, B


TOR_X = 0.62      # so weit liegt die Bruchkante von der Mitte jeder Hälfte


def bruch(y, z):
    """Wo der Stein geborsten ist: gezackt, um x = 0"""
    s = np.interp(y, [-1, 0.0, 0.35, 0.62, 0.95, 1.05, 1.40, 1.55, 1.85, 2.10, 2.45, 2.72, 3.3], [0.10, 0.10, -0.07, 0.09, 0.02, 0.0, 0.0, 0.05, -0.10, 0.06, -0.05, 0.12, 0.02])
    return s + 0.10 * z + 0.035 * rausch3(np.stack([y * 0, y, z], -1), 4, 3.2)


def bogenweg(n=30, r=0.62, von=0.42, oben=1.78):
    """Der eingeritzte Bogen: links unten hinauf bis zum Scheitel. Punkte (x, y)"""
    s = np.linspace(0, 1, n)
    l1, l2 = oben - von, r * np.pi / 2
    a = np.clip((s * (l1 + l2) - l1) / r, 0, np.pi / 2)
    return np.stack([-r * np.cos(a), np.minimum(von + s * (l1 + l2), oben) + r * np.sin(a)], -1)


def torform(P, seite):
    """seite −1: linke Hälfte, 1: rechte. Orte im ganzen Stein, die Bruchkante bei x = 0"""
    x, y, z = P.T
    vorn = ebene(P, (0.02, 0.05, 1), 0.44)
    f = vorn
    for n, d, k in [((-0.04, 0.09, -1), 0.44, 0.05), ((-1, 0.13, 0.10), 1.30, 0.06), ((1, 0.10, -0.06), 1.27, 0.06), ((-0.62, 0.80, 0.10), 2.62, 0.05), ((0.52, 0.86, -0.12), 2.86, 0.05), ((0.10, 1, 0.16), 3.04, 0.05), ((-0.9, 0.22, 0.75), 1.42, 0.04), ((0.85, 0.12, 0.85), 1.33, 0.04), ((-0.85, 0.1, -0.7), 1.30, 0.04), ((0.8, 0.3, -0.9), 1.62, 0.04), ((0.1, 0.6, 0.95), 2.02, 0.04), ((-0.98, -0.25, 0.3), 1.05, 0.04), ((0.95, 0.42, 0.25), 2.05, 0.04)]:
        f = smax(f, ebene(P, n, d), k)
    f = f + 0.018 * rausch3(P, 11, 1.7) + 0.010 * rausch3(P, 12, 4.0)
    # Tür im Bogen, zwei Fingerbreit tief, und die Rille darum
    ax = np.abs(x)
    d = np.where(y > 1.78, np.hypot(x, y - 1.78) - 0.62, ax - 0.62)
    drin = smax(d + 0.10, 0.44 - y, 0.03)
    f = smax(f, -smax(drin, -(vorn + 0.030), 0.012), 0.012)
    rille = np.where(y > 0.42, np.abs(d), np.hypot(d, y - 0.42))
    f = smax(f, -(np.hypot(rille, vorn * 0.72) - 0.066), 0.014)
    # Fassung für die Scheibe, genau auf dem Bruch
    f = smax(f, -smax(np.hypot(x, y - 1.22) - 0.212, -(vorn + 0.062), 0.008), 0.010)
    # Bruch, mit abgesprungenen Kanten
    b = (x - bruch(y, z)) * (1 if seite < 0 else -1) + 0.012
    f = smax(f, b * 0.95, 0.022)
    w = W(31 + seite)
    for _ in range(9):
        yy = w.uniform(0.2, 2.9)
        q = V(bruch(np.array([yy]), np.array([0.0]))[0], yy, w.choice([-1, 1]) * w.uniform(0.38, 0.50))
        f = smax(f, -(np.linalg.norm(P - q, axis=1) - w.uniform(0.07, 0.15)), 0.012)
    return f


def tor(seite):
    lo, hi = ((-1.62, -0.42, -0.62), (0.30, 3.24, 0.62)) if seite < 0 else ((-0.34, -0.42, -0.62), (1.62, 3.24, 0.62))
    P, T = koerper(lambda Q: torform(Q, seite), lo, hi, 0.024, 3600)
    hell = lambda p, n: 1.04 + 0.12 * rausch3(p, 21, 1.1)[:, None] - 0.24 * glatt(0.5, -0.1, p[:, 1])[:, None] + (np.abs(p[:, 0] - bruch(p[:, 1], p[:, 2])) < 0.035)[:, None] * 0.13
    nz, B = aus_stein(P, T, hell, boden=0.0, meter=3.6)
    w = W(40 + seite)
    moosdecke(nz, B, w, 0.52, 0.065, 0.45, (seite * 0.62, 0.0), 26, 4.0, 7)
    aus = Netz()
    aus.netz(nz, (-seite * TOR_X, 0, 0))
    return aus


def bogen(seite):
    """Das Leuchten in der Rille. u: 0 unten, 1 am Scheitel"""
    M = bogenweg()
    if seite > 0:
        M = M * [-1, 1]
    z = (0.44 * np.sqrt(1 + 0.05 ** 2 + 0.02 ** 2) - 0.05 * M[:, 1] - 0.02 * M[:, 0]) - 0.030
    P = np.stack([M[:, 0] - seite * TOR_X, M[:, 1], z], -1)
    r = einheit(np.gradient(P, axis=0))
    q = np.cross(r, V(0, 0, 1))
    n, b = len(P), 0.030
    E = np.concatenate([P - q * b, P + V(0, 0, 0.004), P + q * b])
    T = []
    for i in range(n - 1):
        for o in (0, n):
            T += [[o + i, o + i + 1 + n, o + i + n], [o + i, o + i + 1, o + i + 1 + n]]
    t = np.linspace(0, 1, n)
    return Netz().dazu(E, T, V(0, 0, 1), np.stack([np.tile(t, 3), np.repeat([0.0, 0.5, 1.0], n)], -1), '#ffffff', 'tuch')


def klopfstein():
    """Der flache Stein, auf dem Klingen entstehen: ein alter Felsrücken, halb im Boden. Oben hat ihn jemand eben geschlagen, auf den tieferen Schultern wächst Moos"""
    w = W(17)
    seiten = [(k / 8 * TAU + w.normal(0, 0.20), w.uniform(0.16, 0.85), w.uniform(0.92, 1.14)) for k in range(8)]
    schlag = [(w.uniform(0, TAU), w.uniform(0.70, 0.84), w.uniform(0.40, 0.47), w.uniform(0.11, 0.19)) for _ in range(8)]
    brocken = [((0.86, 0.00, -1.06), 0.19)]
    form = [[(einheit(w.normal(0, 1, 3)), w.uniform(0.78, 1.0)) for _ in range(13)] for _ in brocken]

    def f(P):
        q = ebene(P, (0.05, 1, 0.04), 0.435)
        q = smax(q, smin(ebene(P, (0.34, 1, 0.18), 0.40), -ebene(P, (0.85, 0.0, 0.53), 0.45), 0.03), 0.03)      # zwei tiefere Schultern: Dort ist die obere Schicht abgeplatzt
        q = smax(q, smin(ebene(P, (-0.24, 1, -0.38), 0.42), -ebene(P, (-0.55, 0.0, -0.83), 0.50), 0.03), 0.03)
        for a, n, r in seiten:
            q = smax(q, ebene(P, (np.cos(a), n, np.sin(a) * 1.18), 0.97 * r / np.sqrt(1 + n * n)), 0.026)
        for a, r, y, g in schlag:                                         # ausgebrochene Kanten
            q = smax(q, -(np.linalg.norm((P - V(np.cos(a) * r * 1.02, y + 0.06, np.sin(a) * r * 0.90)) * [1, 1.5, 1], axis=1) - g), 0.022)
        riss = P @ einheit(V(0.34, 0.90, -0.27)) - 0.17 - 0.03 * rausch3(P, 8, 1.7)      # ein alter Riss, der immer wieder aussetzt
        q = q + 0.024 * np.exp(-(riss / 0.011) ** 2) * glatt(-0.25, 0.25, rausch3(P, 9, 2.2))
        q = q + (0.034 * rausch3(P, 3, 1.7) + 0.013 * rausch3(P, 4, 4.6)) * (1 - 0.90 * glatt(0.33, 0.41, P[:, 1]))
        m = glatt(0.50, 0.24, np.hypot(P[:, 0] - 0.05, P[:, 2])) * glatt(0.20, 0.32, P[:, 1])      # in der Mitte eben geschlagen: Hier liegt der Feuerstein
        q = q * (1 - m) + (P[:, 1] - 0.437 - 0.008 * rausch3(P, 4, 6.0)) * m
        for (c, g), N in zip(brocken, form):      # was davon abgebrochen ist, liegt am Fuss
            q = smin(q, np.maximum(np.max([(P - V(*c)) @ n - g * u for n, u in N], axis=0), np.linalg.norm(P - V(*c), axis=1) - 1.12 * g) + 0.010 * rausch3(P, 6, 7.0), 0.008)
        return q
    P, T = koerper(f, (-1.20, -0.3, -1.32), (1.20, 0.56, 1.08), 0.019, 4600)
    ton = lambda p, n: 1.0 + 0.12 * rausch3(p, 5, 1.6)[:, None] + 0.30 * (glatt(0.36, 0.43, p[:, 1]) * glatt(0.56, 0.18, np.hypot(p[:, 0], p[:, 2] * 1.1)))[:, None] * [1.10, 1.02, 0.90] - 0.26 * glatt(0.22, -0.05, p[:, 1])[:, None] * [1, 1, 1.05]
    nz, B = aus_stein(P, T, ton, meter=1.35, unter=-0.22)
    moosdecke(nz, B, w, 0.46, dick=0.055, neig=0.55, um=(0.62, 0.36), seg=26)
    moosdecke(nz, B, w, 0.40, dick=0.050, neig=0.55, um=(-0.42, -0.66), seg=24, seed=9)
    for k in range(16):      # Splitter liegen oben und rundum
        oben = k < 6
        a, r = w.random() * TAU, w.uniform(0.17, 0.40) if oben else w.uniform(0.98, 1.25)
        x, z = np.cos(a) * r, np.sin(a) * r * 0.9
        o = B.ray_cast(Vector((x, 2.0, z)), Vector((0, -1, 0)))[0] if oben else None
        splitter(nz, w, V(x, o[1] + 0.004 if o else 0.016, z), w.uniform(0.007, 0.016) if oben else w.uniform(0.018, 0.040))
    return nz


KREIDE = np.array([1.80, 1.66, 1.44])


def splitter(nz, w, wo, l):
    a = w.random() * TAU
    r, q = V(np.cos(a), 0, np.sin(a)), V(-np.sin(a), 0, np.cos(a))
    P = [wo + r * l, wo + q * l * 0.42 - r * l * 0.2, wo - r * l * 0.75, wo - q * l * 0.38, wo + V(0, l * 0.26, 0)]
    nz.dazu(np.array(P)[[0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]], [[1, 0, 2], [4, 3, 5], [7, 6, 8], [10, 9, 11]], None, np.array(P)[[0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]][:, [0, 2]] / 0.25 + w.random(2), w.uniform(0.95, 1.35), 'flint')


def feuerstein():
    """Knolle, die man aufhebt: Kreidekruste, wo sie noch ganz ist, sonst muschelige Brüche"""
    w = W(23)
    kern = lambda P: np.linalg.norm(P * [1, 1.35, 1.15] - V(0, 0.055, 0), axis=1) - 0.088 + 0.014 * rausch3(P, 6, 14.0)
    muscheln = []
    for k in range(15):
        n = einheit(V(np.cos(k * 2.4), w.uniform(-0.25, 1.1), np.sin(k * 2.4)))
        R = w.uniform(0.045, 0.10)
        muscheln.append((V(0, 0.042, 0) + n * (0.062 + R + w.uniform(-0.004, 0.006)), R))

    def f(P):
        q = kern(P)
        for m, R in muscheln:
            q = smax(q, -(np.linalg.norm(P - m, axis=1) - R), 0.0022)
        return q
    P, T = koerper(f, (-0.12, -0.06, -0.12), (0.12, 0.15, 0.12), 0.0036, 760)
    return aus_flint(P, T, lambda p: kern(p) + 0.0034, 26, 0.1, 20)


ZELLE = 0.0135      # eine Zelle aus dem Klingenspiel, an der Axt etwas grösser


def klingenform(stufe):
    """Blatt der Axt: z nach vorn zur Schneide, y Breite, x Dicke. Umriss wie form() in src/spiel/klinge.js. stufe 1 grob, 3 sauber"""
    w = W(50 + stufe)
    hinten, l, d = -0.036, 0.162, 0.0155
    zahl, tief, fehler = {1: (4, 0.0052, 0.9), 2: (6, 0.0042, 0.45), 3: (9, 0.0030, 0.12)}[stufe]
    halb = lambda z: ZELLE * (1.75 + 1.55 * np.clip((z - hinten) / (l - 0.0135), 0, 1) ** 1.3)
    m = []
    for s in (-1, 1):
        for k in range(zahl):      # Abschläge von beiden Seitenkanten zur Mitte hin
            for seite in (-1, 1):
                z = hinten + l * (k + 0.5 + w.normal(0, 0.22 * fehler)) / zahl
                R = 0.030 * (6 / zahl) ** 0.6 * w.uniform(1 - 0.30 * fehler, 1 + 0.45 * fehler)
                y = seite * halb(z) * w.uniform(0.66, 0.86)
                m.append((V(s * (d * 0.50 + R - tief * w.uniform(0.7, 1.25)), y, z), R))
        for k in range({1: 2, 2: 4, 3: 6}[stufe]):      # und von der Schneide
            q = {1: 2, 2: 4, 3: 6}[stufe]
            R = 0.034 * w.uniform(0.9, 1.15)
            m.append((V(s * (d * 0.34 + R - tief * 0.8), ((k + 0.5) / q * 2 - 1) * 0.040 + w.normal(0, 0.004 * fehler), hinten + l - 0.020), R))
    kerben = [(w.uniform(-0.034, 0.034), w.uniform(0.004, 0.009)) for _ in range([0, 4, 1, 0][stufe])]
    schief = w.normal(0, 0.10) * fehler

    def f(P):
        x, y, z = P.T
        rand = np.abs(y - schief * (z - 0.05)) - halb(z) + 0.0022 * fehler * np.sin(z * 210 + 1)
        vorn = z - (hinten + l) + 0.16 * (y / ZELLE) ** 2 * ZELLE + 0.0020 * fehler * np.sin(y * 260)
        e = smax(smax(rand, vorn, 0.004), hinten - z, 0.010)
        for y0, r in kerben:
            e = np.maximum(e, r - np.hypot(y - y0, z - hinten - l + 0.16 * (y0 / ZELLE) ** 2 * ZELLE - r * 0.3))
        q = np.maximum((np.abs(x) - d * np.clip(1 - np.exp(e / 0.013), 0, 1)) * 0.8, e)
        for c, R in m:
            q = smax(q, -(np.linalg.norm(P - c, axis=1) - R), 0.0005)
        return q
    return f


def trenne(P, T, w):
    """Schneidet die Dreiecke entlang w = 0 entzwei, damit dort eine glatte Grenze verläuft statt einer gezackten"""
    P, w, neu, aus = [*P], [*np.where(np.abs(w) < 1e-6, 1e-6, w)], {}, []

    def mitte(a, b):
        k = (min(a, b), max(a, b))
        if k not in neu:
            neu[k] = len(P)
            P.append(P[k[0]] + (P[k[1]] - P[k[0]]) * np.clip(w[k[0]] / (w[k[0]] - w[k[1]]), 0.02, 0.98)), w.append(0.0)
        return neu[k]
    for t in T:
        s = [w[k] > 0 for k in t]
        if s[0] == s[1] == s[2]:
            aus.append([*t])
            continue
        i = next(i for i in range(3) if s[i] != s[(i + 1) % 3] and s[i] != s[(i + 2) % 3])      # diese Ecke liegt allein
        a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
        d, e = mitte(a, b), mitte(a, c)
        aus += [[a, d, e], [d, b, c], [d, c, e]]
    return np.array(P), np.array(aus)


def kantig(P, T, grad):
    """Ecken teilen, wo zwei Flächen steiler als grad aufeinanderstossen: So bleiben Grate scharf"""
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    e = einheit(f)
    an = [[] for _ in range(len(P))]
    for i, t in enumerate(T):
        for k in t:
            an[k].append(i)
    c = np.cos(np.radians(grad))
    N = np.zeros((len(T), 3, 3))
    for i, t in enumerate(T):
        for j, k in enumerate(t):
            L = np.array(an[k])
            N[i, j] = f[L[e[L] @ e[i] > c]].sum(0)
    N = einheit(N)
    s = np.concatenate([T.reshape(-1, 1), np.round(N.reshape(-1, 3) * 40)], 1).astype(int)
    _u, erst, inv = np.unique(s, axis=0, return_index=True, return_inverse=True)
    alt = T.reshape(-1)[erst]
    return P[alt], inv.reshape(-1, 3), N.reshape(-1, 3)[erst], alt


def aus_flint(P, T, kruste=None, grad=24, weit=0.05, strahlen=18, schneide=None):
    """Feuerstein: scharfe Grate, die Kachel bringt die feinen Brüche. kruste(P): Wo sie über 0 liegt, ist noch die alte, kreidige Haut"""
    if kruste:
        P, T = trenne(P, T, kruste(P))
    B, weich = bvh(P, T), normalen(P, T)
    P, T, N, alt = kantig(P, T, grad)
    if kruste:      # die alte Haut ist rund geschliffen, nur frische Brüche haben Grate
        N = einheit(N + (weich[alt] - N) * glatt(-0.001, 0.003, kruste(P))[:, None])
    p, t, n, uv, i = kasten(P, T, N, 0.25)
    ao = 0.25 + 0.75 * schatten(P, N, B, strahlen, weit, None)[i]
    hell = 1 + (0.45 * schneide(p) if schneide else 0)
    ton = np.ones(3) * (hell[:, None] if np.ndim(hell) else 1)
    d = kruste(p[t].mean(1)) > 0 if kruste else np.zeros(len(t), bool)
    nz = Netz()
    if (~d).any():
        nz.dazu(p, t[~d], n, uv, np.broadcast_to(ton, (len(p), 3)), 'flint', ao)
    if d.any():
        nz.dazu(p, t[d], n, uv * 0.5, KREIDE * (0.86 + 0.14 * ao)[:, None], 'fels', ao)
    return nz


def klinge(stufe):
    P, T = koerper(klingenform(stufe), (-0.022, -0.056, -0.046), (0.022, 0.056, 0.136), 0.0021, [0, 900, 1150, 1400][stufe])
    kruste = (lambda p: -0.018 - p[:, 2] - 0.012 * rausch3(p, 3, 60.0)) if stufe == 1 else None
    vorn = lambda p: glatt(0.100, 0.122, p[:, 2] + 0.16 * (p[:, 1] / ZELLE) ** 2 * ZELLE)
    return aus_flint(P, T, kruste, schneide=vorn)


def axt(stufe):
    """Griffpunkt im Ursprung, Stiel nach oben, Schneide nach vorn (+z)"""
    w, nz = W(60 + stufe), Netz()
    t = np.linspace(0, 1, 12)
    krumm = [0, 0.030, 0.020, 0.014][stufe]
    M = np.stack([0.006 * np.sin(t * 5), -0.24 + 0.70 * t, krumm * np.sin(t * np.pi) - krumm * 0.6 + 0.012 * np.exp(-(t / 0.12) ** 2)], -1)
    R = 0.0185 + 0.006 * np.exp(-(t / 0.07) ** 2) + 0.007 * np.exp(-((t - 0.88) / 0.10) ** 2)
    rohr(nz, M, R, 9, 'holz', ['', '#a17c59', '#b08a62', '#bd976c'][stufe], 0.8, 1, lambda k, a: 1 + 0.05 * np.sin(a * 2 + k * 0.5), 1, 0, '#e0bf8e', '#e0bf8e', 0.2)
    if stufe == 1:
        for y, a in ((0.02, 1.0), (0.17, 3.6)):      # Astansätze, die niemand geglättet hat
            rohr(nz, [V(0, y, 0), V(np.cos(a) * 0.034, y + 0.022, np.sin(a) * 0.034)], [0.011, 0.008], 5, 'holz', '#8f6c4c', 0.8, 1, None, 1, 0, None, '#d8b684')
    achse = lambda y: np.array([np.interp(y, M[:, 1], M[:, k]) for k in range(3)])      # Der Stab ist krumm: Alles, was an ihm hängt, richtet sich nach seiner Mitte
    m = V(achse(0.365)[0], 0.365, 0.010)
    nz.netz(klinge(stufe), m + V(0, 0, 0.036))
    GRAS, d, n, kreuz = '#d2b56c', 0.0046, {1: 4, 2: 5, 3: 6}[stufe], {1: 2, 2: 3, 3: 4}[stufe]
    if stufe > 1:
        wickel(nz, M, R, lambda t, a: -0.07 + 0.10 * t, 7, 0.0032, '#8a5a3a', 10)      # Griff umwickelt
    for s in (-1, 1):
        wickel(nz, M, R, lambda t, a: m[1] + s * (0.0270 + (n * 0.0078) * t), n, d, GRAS, 12, 1.0 + s)      # ringsum, über und unter dem Blatt
        # Kreuz: vorn knapp am Blatt vorbei, hinten auf der anderen Seite. An den Flanken liegen die Schnüre nebeneinander, vorn und hinten laufen sie zusammen. Sie liegen überall am Stab an und steigen erst auf, wo ein Ring darunterliegt
        wickel(nz, M, R, lambda t, a: m[1] + s * 0.0296 * np.sin(a) + (t - 0.5) * kreuz * 0.0086 * np.cos(a) ** 2, kreuz, d, GRAS, 16, 0.0 if s > 0 else TAU / 2, lambda y, a: 0.0048 * glatt(0.0215, 0.0290, np.abs(y - m[1])) + (0.0056 if s > 0 else 0) * np.cos(a) ** 4)
    for k in range([0, 7, 4, 2][stufe]):      # Halme, die abstehen
        a = w.random() * TAU
        y = m[1] + w.choice([-0.05, 0.05])
        p = achse(y) + V(np.cos(a), 0, np.sin(a)) * 0.034
        q = p + V(np.cos(a) * 0.03, w.normal(0, 0.035), np.sin(a) * 0.03)
        nz.dazu([p - V(0, 0.003, 0), p + V(0, 0.003, 0), q], [[0, 1, 2]], V(np.cos(a), 0.3, np.sin(a)), np.zeros((3, 2)), GRAS, 'holz')
    return nz


# ------------------------------------------------------------------ Scheibe
def scheibe(seite):
    """Halbe Holzscheibe mit halbem Bogen. Die Bruchkante liegt bei x = 0, die Rundung zeigt nach −x (seite −1) oder +x"""
    R, D = 0.162, 0.024

    def f(P):
        x, y, z = P[:, 0] * seite, P[:, 1], P[:, 2]
        a = np.arctan2(y, x)
        q = smax(np.hypot(x, y) - R * (1 + 0.012 * np.sin(a * 5 + 1) + 0.010 * np.sin(a * 11)), np.abs(z) - D, 0.006)
        q = smax(q, -(x - 0.0035 * np.sin(y * 70) - 0.004 * np.sin(y * 31 + 1)), 0.0025)
        d = np.where(y > 0.022, np.hypot(x, y - 0.022) - 0.072, np.abs(x) - 0.072)
        r = np.where(y > -0.092, np.abs(d), np.hypot(d, y + 0.092))
        q = smax(q, -(np.hypot(r, (z - D)) - 0.0115), 0.002)
        r2 = np.abs(np.hypot(x, y) - 0.135)      # feiner Ring am Rand
        return smax(q, -(np.hypot(r2, (z - D)) - 0.0036), 0.001)
    lo, hi = V(-0.012, -0.18, -0.034), V(0.18, 0.18, 0.034)
    if seite < 0:
        lo[0], hi[0] = -0.18, 0.012
    P, T = koerper(f, lo, hi, 0.0036, 1500)
    N = normalen(P, T)
    ao = schatten(P, N, bvh(P, T), 22, 0.05, None)
    nz = Netz()
    fl = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    flach = np.abs(einheit(fl)[:, 2]) > 0.6
    rille = lambda p: glatt(0.0215, 0.0165, p[:, 2]) * (p[:, 2] > 0)
    for t, vorn in ((T[flach], True), (T[~flach], False)):
        u, inv = np.unique(t, return_inverse=True)
        p = P[u]
        k = np.zeros(len(p))
        if vorn:
            uv, ton, st = np.stack([0.5 + p[:, 0] / R * 0.43, 0.5 - p[:, 1] / R * 0.43], -1), misch(np.array([1.02, 0.96, 0.88]), np.array([0.36, 0.25, 0.20]), np.clip(rille(p), 0, 1)), 'schnitt'
        else:
            a = np.arctan2(p[:, 1], p[:, 0] * seite)
            rinde = np.abs(p[:, 0]) > 0.012
            uv = np.where(rinde[:, None], np.stack([a * R / 0.35, p[:, 2] / 0.35], -1), np.stack([p[:, 2] / 0.5, p[:, 1] / 0.5], -1))
            ton, st = np.where(rinde[:, None], np.array([[0.80, 0.68, 0.58]]), np.array([[1.15, 1.05, 0.92]])), 'holz'
        nz.dazu(p, inv.reshape(-1, 3), N[u], uv, ton, st, 0.3 + 0.7 * ao[u] + k)
    return nz


# ------------------------------------------------------------------ Holz
def balken(l=3.2, r=0.17):
    """Frisch abgelängt, mit Rinde. Liegt entlang y, Mitte im Ursprung"""
    w, nz = W(21), Netz()
    y = np.array([-0.5, -0.47, -0.30, -0.1, 0.12, 0.3, 0.46, 0.5]) * l
    M = np.stack([0.012 * np.sin(y * 1.7), y, 0.014 * np.sin(y * 1.3 + 1)], -1)
    rohr(nz, M, r * np.array([0.97, 1.02, 1.0, 1.03, 0.99, 0.97, 0.96, 0.92]), 13, 'rinde', '#ffffff', 1.4, 1, lambda k, a: 1 + 0.030 * np.sin(a * 4 + k) + 0.022 * np.sin(a * 7 - k * 2), 1.0, 0, '#f2d6a8', '#f2d6a8', 0.10)
    for i in range(7):
        yy, a = l * (-0.42 + 0.84 * (i + w.random() * 0.6) / 7), w.random() * TAU
        d = einheit(V(np.cos(a), 0.35, np.sin(a)))
        p = V(0, yy, 0)
        rohr(nz, [p + d * r * 0.8, p + d * (r + 0.05 + 0.04 * w.random())], [0.032, 0.024], 7, 'rinde', '#efe6e0', 1.4, 1, None, 1, 0, None, '#eccb9a', 0.2)
    return nz


def stumpf_frisch():
    """Stumpf eines eben gefällten Baums. Radius 1 (das Spiel skaliert), Höhe 0,5 m"""
    w, nz = W(22), Netz()
    y = np.array([-0.35, 0.0, 0.12, 0.30, 0.47])
    a0 = w.random(5) * 0.5 + np.arange(5) / 5 * TAU
    f = lambda k, a: 1 + 0.35 * glatt(0.35, -0.05, y[k]) * max(np.cos(np.clip((a - b + np.pi) % TAU - np.pi, -0.7, 0.7) * 2.2) for b in a0)
    rohr(nz, np.stack([0 * y, y, 0 * y], -1), np.array([1.25, 1.14, 1.05, 1.0, 0.98]), 16, 'rinde', '#ffffff', 1.4, 1, f, 0.45 + 0.55 * glatt(-0.1, 0.3, y))
    # Schnittfläche: von vorn und hinten schräg zugeschlagen, in der Mitte steht ein Grat aus Fasern
    n = 16
    a = np.arange(n) / n * TAU
    h = lambda x, z: 0.47 + 0.075 * (1 - abs(z)) + 0.018 * np.sin(x * 9 + z * 4)
    ringe = [np.stack([np.cos(a) * r, np.array([h(np.cos(q) * r, np.sin(q) * r) if r < 0.97 else 0.47 for q in a]), np.sin(a) * r], -1) for r in (0.98, 0.90, 0.55, 0.25)]
    P = np.concatenate(ringe + [np.array([[0, h(0, 0), 0]])])
    T = [[j * n + (i + 1) % n, j * n + i, (j + 1) * n + i] for j in range(3) for i in range(n)] + [[j * n + (i + 1) % n, (j + 1) * n + i, (j + 1) * n + (i + 1) % n] for j in range(3) for i in range(n)] + [[3 * n + (i + 1) % n, 3 * n + i, 4 * n] for i in range(n)]
    nz.dazu(P, T, None, 0.5 + P[:, [0, 2]] * 0.46, '#fbe0b2', 'schnitt', 1.0)
    for i in range(15):
        x = -0.85 + 1.7 * i / 14
        z, hh = w.normal(0, 0.05), w.uniform(0.04, 0.17) * (1.1 - x * x)
        b = 0.05
        p = V(x, h(x, z) - 0.01, z)
        sp = p + V(w.normal(0, 0.03), hh, w.normal(0, 0.03))
        E = [p + V(-b, 0, -b * 0.7), p + V(b, 0, -b * 0.7), p + V(0, 0, b), sp]
        nz.dazu(np.array(E)[[0, 1, 3, 1, 2, 3, 2, 0, 3]], [[0, 2, 1], [3, 5, 4], [6, 8, 7]], None, np.zeros((9, 2)) + [0.3, 0.4], '#ffe6bd', 'schnitt', 0.95)
    return nz


def kerbe(tief):
    """Was die Axt aus dem Stamm schlägt: oben schräg, unten fast flach, beide mit den Bissen der Klinge. Stamm mit Radius 1 um die y-Achse, Öffnung nach +z"""
    nz, w = Netz(), W(140 + int(tief * 9))
    zi = 1 - 1.25 * tief
    n, reihen = 15, 8
    for s, hoch, f in ((1, 0.55 + 0.45 * tief, '#f6d6a0'), (-1, 0.16 + 0.12 * tief, '#ffe9c2')):
        weite = np.arccos(np.clip(zi / 1.02, -1, 1))
        bisse = [(w.uniform(-0.9, 0.9), w.random(), w.uniform(0.35, 0.65), w.normal(0, 0.5), w.normal(0, 0.8)) for _ in range(int(5 + 9 * tief))]
        P, U, H = [], [], []
        for j in range(reihen):
            t = j / (reihen - 1)
            for i in range(n):
                q = i / (n - 1) * 2 - 1
                b = q * weite
                r = 1.02 + 0.035 * np.sin(i * 2.1 + s) * (j == reihen - 1)      # ausgerissener Rand
                p = V(np.sin(b) * r, 0, zi + (np.cos(b) * r - zi) * t)
                biss = min(((q - x) * kx + (t - z) * kz + ((q - x) ** 2 + (t - z) ** 2) / g ** 2 * 0.6 for x, z, g, kx, kz in bisse), default=0)      # jede Klinge hinterlässt eine kleine Fläche
                rau = np.clip(biss, -0.55, 0.45) * 0.085 * (0.4 + 0.6 * np.sin(np.pi * min(1, t * 1.15)))
                p[1] = s * hoch * (p[2] - zi) / (1.02 - zi) + s * rau
                P.append(p), U.append([0.5 + p[0] * 0.3, 0.5 + p[2] * 0.3]), H.append(rau)
        T = []
        for j in range(reihen - 1):
            for i in range(n - 1):
                a, b, c, d = j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i
                T += [[a, c, b], [a, d, c]] if s < 0 else [[a, b, c], [a, c, d]]
        tt, H = np.repeat(np.linspace(0, 1, reihen), n), np.array(H)
        P, T, N, alt = kantig(np.array(P), np.array(T), 16)
        nz.dazu(P, T, N, np.array(U)[alt], farbe(f) * (0.86 + 0.24 * tt + 1.6 * H)[alt][:, None], 'schnitt', (0.50 + 0.50 * np.minimum(1, tt * 1.8))[alt])
    return nz


def gabeln():
    """Die zwei Gabeln, die schon stehen"""
    w, nz = W(95), Netz()
    for k in (-1, 1):
        t = np.linspace(0, 1, 7)
        M = np.stack([k * (1.35 - 0.02 * t) + 0.02 * np.sin(t * 5), -0.35 + 1.85 * t, 1 + 0.02 * np.sin(t * 4 + k)], -1)
        rohr(nz, M, 0.092 - 0.016 * t, 10, 'rinde', '#e6dad2', 1.4, 1, lambda i, a: 1 + 0.06 * np.sin(a * 3 + i), 0.5 + 0.5 * glatt(0.1, 0.5, t), 0)
        for q in (-1, 1):
            o = V(k * 1.33, 1.42, 1)
            rohr(nz, [o, o + V(q * 0.10, 0.17, 0.0), o + V(q * 0.19, 0.44 + 0.05 * w.random(), 0.02 * q)], [0.066, 0.056, 0.044], 8, 'rinde', '#e6dad2', 1.4, 1, None, 1, 0, None, '#e8c796', 0.15)
        bund(nz, V(k * 1.33, 1.30, 1), V(0, 1, 0), 0.088, 4, 0.013, HANF, 0.09)
        for _ in range(4):      # Keile und Steine am Fuss
            a = w.random() * TAU
            from natur import vieleck
            P, T = vieleck(w, 9, V(0.10, 0.07, 0.09) * w.uniform(0.8, 1.4), 2, 0.12, 1, 0.3, 0.74, 0)
            p, tt, nn, uv, _i = kasten(P, T, normalen(P, T), 2.0)
            nz.dazu(p + V(k * 1.35 + np.cos(a) * 0.17, 0.02, 1 + np.sin(a) * 0.17), tt, nn, uv, [1.0, 0.96, 0.94], 'fels', 0.75)
    return nz


def dachast(seed):
    """Tannenäste fürs Dach: zeigen vom First nach −z, dicht übereinander"""
    w, nz = W(110 + seed), Netz()
    for i, x in enumerate((-0.42, 0.02, 0.44, -0.2, 0.24)):
        t = np.array([0.82, 0.92, 0.90]) * w.uniform(0.86, 1.14)
        fichtenast(nz, w, V(x + w.normal(0, 0.04), 0.05 + 0.045 * (i > 2), 0.06 + 0.3 * (i > 2)), -np.pi / 2 + w.normal(0, 0.10), w.uniform(1.65, 1.95), 0.20, 0.022, 0, t, 0.0, 1)
    for teil in nz.t:      # Die Äste liegen auf den Stangen auf: Sie hängen nicht durch, sonst hat man sie darunter im Gesicht
        P = teil[0]
        s = np.clip(-P[:, 2] / 1.8, 0, 1.15)
        P[:, 1] = 0.05 + (P[:, 1] + 0.27 * s ** 2 - 0.05) * 0.62
    return nz


def tannenast():
    """Ein Ast am Boden, zum Aufheben. Liegt entlang x"""
    w, nz = W(131), Netz()
    fichtenast(nz, w, V(-0.62, 0.035, 0), 0.0, 1.30, 0.30, 0.020, 0, np.array([1.0, 1.02, 0.96]), 0.0, 1)
    rohr(nz, [V(-0.76, 0.02, 0.01), V(-0.60, 0.04, 0)], [0.021, 0.019], 7, 'rinde', '#e4d8d0', 1.4, 1, None, 1, 0, '#f0d2a2', None, 0.2)
    return nz


def stock():
    """Ein Stock zum Aufheben, entlang x"""
    w, nz = W(132), Netz()
    t = np.linspace(0, 1, 9)
    M = np.stack([0.78 * (t - 0.5), 0.030 + 0.012 * np.sin(t * 6), 0.030 * np.sin(t * 4)], -1)
    rohr(nz, M, 0.0225 * (1.08 - 0.32 * t) * (1 + 0.06 * np.sin(t * 21)), 8, 'holz', '#a27d5b', 0.8, 1, lambda k, a: 1 + 0.08 * np.sin(a * 2 + k), 0.9, 0, '#e6c799', '#e6c799', 0.2)
    for s, a in ((0.32, 0.9), (0.62, -0.8), (0.8, 2.2)):
        p = np.array([np.interp(s, t, M[:, k]) for k in range(3)])
        d = einheit(V(0.8, np.cos(a), np.sin(a)))
        rohr(nz, [p, p + d * 0.05, p + d * (0.07 + 0.06 * w.random())], [0.013, 0.010, 0.006], 6, 'holz', '#94704f', 0.8, 1, None, 1, 0, None, '#e0c090', 0.2)
    return nz


def grasbuendel():
    """Trockenes Gras, zusammengebunden aufgelesen"""
    w, nz = W(133), Netz()
    from natur import halm, zweieck
    for i in range(64):
        a, d = w.random() * TAU, 0.075 * np.sqrt(w.random())
        halm(nz, w, V(np.cos(a) * d, -0.01, np.sin(a) * d), a + w.normal(0, 0.5), w.uniform(0.30, 0.60), w.uniform(0.014, 0.024), ['#f8d684', '#ecbc5e', '#ffe7a2', '#d2a04a'][w.integers(4)], w.uniform(0.10, 0.60), 3, 0.55)
    for i in range(15):      # Ähren: daran erkennt man das trockene Gras von weitem
        a, h, b = w.random() * TAU, w.uniform(0.46, 0.66), w.uniform(0.06, 0.24)
        f, aus = V(np.cos(a) * 0.03, 0, np.sin(a) * 0.03), V(np.cos(a), 0, np.sin(a))
        c = lambda t: f + aus * b * t * t + V(0, h * t, 0)
        halm(nz, w, f, a, h * 1.02, 0.011, '#e8c981', b / h, 3, 0.55)
        for k in range(7):
            t, q = 0.78 + 0.045 * k, a + k * 2.4
            d = einheit(V(np.cos(q) * 0.5, 1.0, np.sin(q) * 0.5) + aus * 0.5)
            zweieck(nz, c(t), d, V(np.cos(q), 0.2, np.sin(q)), 0.060, 0.022, '#ffdf94', 0.0, (0.55, 0.60), 0.7, 0.95)
    return nz


def zunder():
    """Ein Nest aus trockenem Gras: dünne Halme, die sich im Kreis ineinander legen"""
    w, nz = W(134), Netz()
    for i in range(120):
        r, m, a0 = w.uniform(0.045, 0.115), V(w.normal(0, 0.014), w.uniform(0.004, 0.050), w.normal(0, 0.014)), w.random() * TAU
        kipp = achse(einheit(V(w.normal(), 0.01, w.normal())), w.normal(0, 0.24))
        a = a0 + np.linspace(0, w.uniform(1.1, 2.6), 7)
        q = r * (1 + 0.25 * np.linspace(-0.4, 1, 7) ** 2)
        P = np.stack([np.cos(a) * q, 0.010 * np.sin(a * 2 + i), np.sin(a) * q], -1) @ kipp.T + m
        nach = einheit(P * [1, 0, 1] + V(0, 0.05, 0))      # quer zum Halm, schräg nach aussen
        b = (0.0019 * np.linspace(1.15, 0.35, 7))[:, None] * einheit(nach + V(0, w.uniform(-0.6, 0.9), 0))
        X = np.concatenate([P - b, P + b])
        nz.dazu(X, [t for j in range(6) for t in ([j, j + 1, j + 7], [j + 1, j + 8, j + 7])], np.tile(einheit(nach * 0.6 + V(0, 1, 0)), (2, 1)), np.zeros((14, 2)) + 0.4, rampe([(0, '#a9854a'), (1, '#e8cf8e')], w.random()), 'blatt', 0.45 + 0.5 * glatt(0.0, 0.06, X[:, 1]), 0.05, 0.6)
    return nz


def scheit(seed, l=0.80):
    """Was ein Stock fürs Feuer hergibt: drei gebrochene Äste, die oben zusammenlaufen. Entlang y, unteres Ende im Ursprung"""
    w, nz = W(80 + seed), Netz()
    for k, (r, unten) in enumerate([(0.029, 0.0), (0.021, 0.085), (0.017, -0.095)]):
        y = np.linspace(0, l * w.uniform(0.86, 1.08), 6)
        t = y / l
        krumm = w.normal(0, 0.012, 2)
        M = np.stack([unten * np.clip(1 - t, 0, 1) ** 1.2 + unten * 0.25 * t + krumm[0] * np.sin(y * 7 + seed), y, 0.030 * (k - 0.5) + krumm[1] * np.sin(y * 6 + k)], -1)
        rohr(nz, M, r * (1.08 - 0.28 * t), 7, 'rinde', '#efe4dc', 1.1, 1, lambda j, a, k=k: 1 + 0.07 * np.sin(a * 3 + j + seed + k), 0.95, 0, '#e2bb84', '#eccb9a', 0.15)
        if k < 2:      # ein abgebrochener Zweig
            p, s = M[3], einheit(V(w.choice([-1, 1]) * 0.8, 0.7, w.normal(0, 0.5)))
            rohr(nz, np.stack([p, p + s * 0.035, p + s * 0.060]), np.array([0.010, 0.008, 0.006]), 5, 'rinde', '#e6d8cc', 1.0, 1, None, 0.95, 0, '#eccb9a', '#eccb9a', 0.1)
    return nz


def feuerstelle():
    """Steinkranz mit kalter Asche und Resten von Kohle"""
    from natur import vieleck
    w, nz = W(72), Netz()
    for i in range(10):
        a = i / 10 * TAU + w.normal(0, 0.06)
        m = V(0.17, 0.135, 0.13) * w.uniform(0.82, 1.2)
        P, T = vieleck(w, 10, m, 3, 0.10, 1, 0.24, 0.74, 0)
        P = P @ achse((0, 1, 0), -a + np.pi / 2 + w.normal(0, 0.3)).T + V(np.cos(a) * 0.60, 0.060 + w.normal(0, 0.012), np.sin(a) * 0.60)
        p, t, n, uv, _i = kasten(P, T, normalen(P, T), 2.0)
        russ = glatt(0.62, 0.40, np.hypot(p[:, 0], p[:, 2]))      # innen schwarz vom Feuer
        nz.dazu(p, t, n, uv, misch(np.array([1.02, 0.98, 0.96]), np.array([0.30, 0.28, 0.29]), russ), 'fels', 0.45 + 0.55 * glatt(-0.02, 0.10, p[:, 1]))
    n, r = 26, [0.0, 0.16, 0.30, 0.42, 0.54]
    P, F = [], []
    for q in r:
        for k in range(n):
            a = k / n * TAU
            x, z = np.cos(a) * q, np.sin(a) * q
            h = 0.055 * (1 - (q / 0.56) ** 2) + 0.012 * rausch3(V(x, 0, z), 2, 9.0)
            P.append([x, h + 0.012, z])
            F.append(misch(farbe('#a39a90'), farbe('#4a4340'), float(np.clip(0.35 + 0.9 * rausch3(V(x, 0, z), 3, 5.0) + q, 0, 1))))
    T = [[j * n + (k + 1) % n, j * n + k, (j + 1) * n + k] for j in range(4) for k in range(n)] + [[j * n + (k + 1) % n, (j + 1) * n + k, (j + 1) * n + (k + 1) % n] for j in range(4) for k in range(n)]
    P = np.array(P)
    nz.dazu(P, T, None, P[:, [0, 2]] / 0.5, np.array(F), 'fell', 0.72)
    for i in range(9):      # verkohlte Reste
        a, q = w.random() * TAU, w.uniform(0.08, 0.36)
        d = einheit(V(np.cos(a + 1.2), w.normal(0, 0.12), np.sin(a + 1.2)))
        p = V(np.cos(a) * q, 0.062 + 0.02 * w.random(), np.sin(a) * q)
        l = w.uniform(0.07, 0.19)
        rohr(nz, [p - d * l / 2, p, p + d * l / 2], [0.020, 0.026, 0.013], 6, 'rinde', [0.26, 0.25, 0.27], 0.7, 1, lambda k, x: 1 + 0.12 * np.sin(x * 3 + k), 0.8, 0, [0.30, 0.28, 0.29], [0.42, 0.38, 0.36])
    return nz


def feuerbrett():
    """Brett mit Kerbe und schwarzen Bohrlöchern"""
    w, nz = W(84), Netz()
    quader(nz, V(0, 0.022, 0), (0.46, 0.032, 0.13), None, 'holz', '#d2a878', 0.006, 0, 0.8, 1.0, 0.002, w)
    for x in (-0.14, -0.05, 0.05):
        a = np.arange(9) / 9 * TAU
        P = np.concatenate([np.stack([x + np.cos(a) * 0.017, 0 * a + 0.0386, 0.030 + np.sin(a) * 0.017], -1), [[x, 0.036, 0.030]]])
        nz.dazu(P, [[(i + 1) % 9, i, 9] for i in range(9)], V(0, 1, 0), np.zeros((10, 2)), [[0.42, 0.30, 0.22]] * 9 + [[0.12, 0.09, 0.08]], 'holz')
    return nz


def bohrstab():
    nz = Netz()
    t = np.linspace(0, 1, 6)
    rohr(nz, np.stack([0 * t, 0.62 * t, 0 * t], -1), 0.0115 * (1 + 0.05 * np.sin(t * 13)), 7, 'holz', '#dcb381', 0.8, 1, None, 1, 0, [0.2, 0.15, 0.12], '#f0d3a4', 0.3)
    return nz


def sitzstamm():
    """Ein Stamm zum Sitzen, oben abgewetzt, entlang x"""
    w, nz = W(91), Netz()
    t = np.linspace(0, 1, 8)
    M = np.stack([1.7 * (t - 0.5), 0.17 + 0.0 * t, 0.03 * np.sin(t * 3)], -1)
    rohr(nz, M, 0.205 * (1.04 - 0.1 * t), 14, 'rinde', '#e6dcd6', 1.4, 1, lambda k, a: 1 + 0.035 * np.sin(a * 4 + k) + 0.02 * np.sin(a * 7 - k), 0.85, 0, '#d9bd92', '#d9bd92', 0.08)
    P, _N, _u, _f, _s, _a, _w, _d, T = nz.alles()
    moosdecke(nz, bvh(P, T), w, 0.42, 0.045, 0.45, (-0.5, 0.05), 20)
    return nz


# ------------------------------------------------------------------ Was in der Nacht schaut
def wesen(seed):
    """Steht es still, hält man es für einen toten Baum. Dürrer, krummer Leib aus Holz, hängende Zweige wie Ärmel, ein Kopf aus Ästen"""
    w, nz = W(160 + seed), Netz()
    ho = [2.35, 2.05, 2.6][seed]
    t = np.linspace(0, 1, 11)
    beug = [0.34, 0.48, 0.26][seed]
    M = np.stack([0.10 * np.sin(t * 4 + seed), ho * 0.86 * t - 0.1, beug * t ** 2.2 + 0.05 * np.sin(t * 7)], -1)
    R = np.interp(t, [0, 0.08, 0.3, 0.55, 0.72, 0.86, 1], [0.20, 0.13, 0.10, 0.135, 0.15, 0.07, 0.085])
    D = np.array([0.36, 0.38, 0.44])
    rohr(nz, M, R, 9, 'rinde', D, 1.4, 1, lambda k, a: 1 + 0.18 * np.sin(a * 3 + k * 0.7) + 0.08 * np.sin(a * 5 - k), 0.35 + 0.65 * t, 0.10 * t ** 2)
    for i in range(5):      # Wurzelfüsse
        a = i / 5 * TAU + 0.4
        rohr(nz, [V(np.cos(a) * 0.05, 0.22, np.sin(a) * 0.05), V(np.cos(a) * 0.24, 0.06, np.sin(a) * 0.24), V(np.cos(a) * 0.46, -0.06, np.sin(a) * 0.46)], [0.07, 0.05, 0.015], 5, 'rinde', D, 1.4, 1)
    kopf = M[-1]
    P = np.array([[np.cos(a) * np.sin(b) * 0.115, np.cos(b) * 0.17, np.sin(a) * np.sin(b) * 0.13] for b in np.linspace(0.02, np.pi - 0.02, 7) for a in np.arange(9) / 9 * TAU])
    P = P * (1 + 0.14 * rausch3(P, seed, 14.0))[:, None] + kopf + V(0, 0.05, 0.05)
    T = [[j * 9 + (i + 1) % 9, j * 9 + i, (j + 1) * 9 + i] for j in range(6) for i in range(9)] + [[j * 9 + (i + 1) % 9, (j + 1) * 9 + i, (j + 1) * 9 + (i + 1) % 9] for j in range(6) for i in range(9)]
    nz.dazu(P, T, None, P[:, [0, 1]] / 1.4, D * 0.85, 'rinde', 0.7, 0.12)
    for s in (-1, 1):      # Astwerk über dem Kopf, dünn und unregelmässig
        d0 = V(s * 0.55, 1, -0.15)
        L = [0.72, 0.34, 0.60, 0.80, 0.42, 0.66][(seed * 2 + (s > 0)) % 6]
        Z = [kopf + V(s * 0.05, 0.16, 0.02) + einheit(d0) * L * x + V(s * 0.16 * x * x, 0, -0.05 * x) for x in np.linspace(0, 1, 5)]
        rohr(nz, Z, np.linspace(0.026, 0.005, 5), 4, 'rinde', D, 1.4, 1, None, 0.9, 0.16)
        for x, q in ((0.35, 0.30), (0.62, 0.24), (0.8, 0.15)):
            p = np.array(Z)[int(x * 4)]
            dd = einheit(V(s * w.uniform(-0.6, 1.0), 0.9, w.normal(0, 0.5)))
            rohr(nz, [p, p + dd * q * 0.5 + V(0, 0.01, 0), p + dd * q], [0.013, 0.009, 0.003], 4, 'rinde', D, 1.4, 1, None, 0.9, 0.18)
        # Arm: lang, bis fast an den Boden, daran hängen Zweige
        sch = np.array([np.interp(0.74, t, M[:, k]) for k in range(3)]) + V(s * 0.12, 0, 0)
        E = np.array([sch, sch + V(s * 0.20, -0.32, 0.06), sch + V(s * 0.27, -0.75, 0.20), sch + V(s * 0.24, -1.12 * ho / 2.35, 0.34)])
        rohr(nz, E, [0.062, 0.046, 0.034, 0.022], 6, 'rinde', D, 1.4, 1, lambda k, a: 1 + 0.12 * np.sin(a * 2 + k), 0.7, [0.08, 0.10, 0.12, 0.14])
        for f in range(4):
            dd = einheit(V(s * (f - 1.5) * 0.18, -1, 0.25 + 0.1 * f))
            rohr(nz, [E[-1], E[-1] + dd * 0.14, E[-1] + dd * 0.27 + V(0, 0, 0.03)], [0.014, 0.010, 0.002], 4, 'rinde', D, 1.4, 1, None, 0.8, 0.16)
        for i in range(7):
            x = 0.05 + 0.9 * i / 7
            p = np.array([np.interp(x, np.linspace(0, 1, 4), E[:, k]) for k in range(3)])
            wedel(nz, w, p, einheit(V(s * w.uniform(0.05, 0.5), -1, w.normal(-0.1, 0.25))), V(0, 0.2, -1), w.uniform(0.36, 0.62), 0.22, 3, np.array([0.30, 0.36, 0.40]), 0.05, None, 0.12, 0.30, 0.5, 0.42, 0.1)
    for i in range(16):      # Behang um Schultern und Leib
        a, y = i * 2.4, np.interp(i / 15, [0, 1], [0.80, 0.42])
        p = np.array([np.interp(y, t, M[:, k]) for k in range(3)])
        r = np.interp(y, t, R)
        wedel(nz, w, p + V(np.cos(a) * r * 0.9, 0.05, np.sin(a) * r * 0.9), einheit(V(np.cos(a) * 0.35, -1, np.sin(a) * 0.35)), V(np.cos(a), 0.3, np.sin(a)), w.uniform(0.45, 0.75), 0.26, 3, np.array([0.30, 0.36, 0.40]), -0.03, None, 0.08, 0.22, 0.45, 0.42, 0.1)
    return nz


def alles():
    d = {'zelt': zelt, 'zeltinnen': zeltinnen, 'schal': schal, 'fetzen': fetzen, 'wolle': wolle, 'tor_a': lambda: tor(-1), 'tor_b': lambda: tor(1), 'bogen_a': lambda: bogen(-1), 'bogen_b': lambda: bogen(1), 'klopfstein': klopfstein, 'feuerstein': feuerstein,
         'scheibe_a': lambda: scheibe(-1), 'scheibe_b': lambda: scheibe(1), 'balken': balken, 'stumpf_frisch': stumpf_frisch, 'gabeln': gabeln, 'tannenast': tannenast, 'stock': stock, 'grasbuendel': grasbuendel, 'zunder': zunder,
         'feuerstelle': feuerstelle, 'feuerbrett': feuerbrett, 'bohrstab': bohrstab, 'sitzstamm': sitzstamm}
    for i in (1, 2, 3):
        d[f'klinge{i}'] = lambda i=i: klinge(i)
        d[f'axt{i}'] = lambda i=i: axt(i)
        d[f'kerbe{i}'] = lambda i=i: kerbe(i / 3)
        d[f'wesen{i - 1}'] = lambda i=i: wesen(i - 1)
        d[f'scheit{i - 1}'] = lambda i=i: scheit(i - 1)
    for i in (0, 1):
        d[f'dachast{i}'] = lambda i=i: dachast(i)
    return d
