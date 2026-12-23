# Die Leute: Kernholz, wie aus einem Stamm geschnitzt und bemalt. Klein, breit, schwer. Baut web/kunst/leute.bin und die Bilder kachel-figur<n>.webp.
#
#   python kunst/leute.py           alles bauen und schreiben. Was sich nicht geändert hat, kommt aus dem Lager
#   FEIN=2 python kunst/leute.py    grob und schnell, zum Ausprobieren
#
# Entworfen in Zentimetern an einer 138 cm hohen Figur. Im Spiel ist sie 1,25-mal so gross (MASS), die Hände aus den eigenen Augen sind so gross wie entworfen (HANDMASS).
# Jeder Knochen trägt seine eigenen Klötze, mit runden Enden an den Gelenken: So bleibt auch gebeugt alles geschlossen, wie bei einer Gliederpuppe.
# Arme und Beine sind einmal gebaut und stehen gespiegelt auf der anderen Seite. Arm und Hand liegen in ihrem eigenen Raum: Handgelenk im Ursprung, Finger nach −z, Handrücken nach +y, Daumen nach −x (rechte Hand).
#
# Datei leute.bin: «SKL1», Uint32 Länge der Liste, Liste (JSON), dann je Netz, jeder Block auf ein Vielfaches von 4 aufgefüllt:
#   Uint16×3 Ort (min + Wert/65535 × mass) · Int8×3 Normale · Uint8 Schatten · Int16×2 UV (Wert/32767) · Uint8×3 Ton (Wert/255 × 2) · Uint8 Seite · Uint8 Wind · Uint16 Dreiecke
#   · Uint8 Farbplatz (0 fest, 1 Holz, 2 Haar, 3 Halstuch, 4 Weste: damit wird der Ton malgenommen) · Uint8×4 Knochen · Uint8×4 Gewicht (zusammen 255)
import struct

from schnitzen import *
from schnitzen import _facetten

HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.environ.get('SKARVAR_ZIEL') or os.path.join(HIER, '..', 'web', 'kunst')
MASS, HANDMASS = 0.0125, 0.01
DICHTE = 8.33      # Bildpunkte je cm am Entwurf: 1,5 mm im Spiel
FEST, HAUT, HAAR, SCHAL, OBEN = range(5)
# Die Farben, für die gemalt wurde. Dieselben stehen als erste in AUSWAHL (src/bild/figur.js) und FARBEN (src/gemeinsam/daten.js)
C_HAUT, C_HAAR, C_TUCH, C_WESTE = '#c68a60', '#b4551f', '#b23a26', '#33492f'
HEMD, HOSE, STIEFEL, LEDER, MESSING = '#b8a57c', '#30344a', '#6e4329', '#5a3423', '#a8823f'

# ------------------------------------------------------------------ Gelenke der ganzen Figur (links; rechts gespiegelt)
HUEFTE, KNIE, FUSS, ZEHEN = V(11.5, 53, 0), V(13.2, 31.5, 1.5), V(13.8, 10, -1), V(15.6, 3.2, 10.4)
SCHULTER, OBERARM, UNTERARM = V(24, 98, 0), 25.0, 20.5
KOPF = V(0, 122.5, 1.5)      # Mitte des Kopfs, der Ursprung aller Stücke am Kopf
KNOCHEN = [('huefte', None, (0, 57, -0.5)), ('ruecken', 'huefte', (0, 68, -1)), ('brust', 'ruecken', (0, 84, -1)), ('hals', 'brust', (0, 105, -1.5)), ('kopf', 'hals', (0, 112, -1)), ('lider', 'kopf', KOPF + V(0, 2.5, 11)),
           ('schulterL', 'brust', (4, 97, 0)), ('schulterR', 'brust', (-4, 97, 0)),
           ('beinL', 'huefte', HUEFTE), ('knieL', 'beinL', KNIE), ('fussL', 'knieL', FUSS), ('zehenL', 'fussL', ZEHEN),
           ('beinR', 'huefte', HUEFTE * V(-1, 1, 1)), ('knieR', 'beinR', KNIE * V(-1, 1, 1)), ('fussR', 'knieR', FUSS * V(-1, 1, 1)), ('zehenR', 'fussR', ZEHEN * V(-1, 1, 1)),
           ('zipfelL', 'brust', (1.4, 100, 20.4)), ('zipfelR', 'brust', (-0.6, 100, 20.2)), ('zopfL', 'kopf', KOPF + V(12.6, -1, 1)), ('zopfR', 'kopf', KOPF + V(-12.6, -1, 1))]


# ------------------------------------------------------------------ Malen
def maser(P, r, weit=0.35, lang=9.0, seed=0):
    """Holzfaser entlang r: 0…1"""
    q = P @ rahmen(r).T
    b = wolke(q, (weit * 5, weit * 5, lang * 2.5), seed + 5, 2)
    return 0.55 * wolke(q, (weit, weit, lang), seed, 3) + 0.25 * (0.5 + 0.5 * np.sin((q[:, 0] * 1.3 + q[:, 1] * 0.7 + b * 9) * 2.1)) + 0.2 * b


def holz(grund, r=(0, 1, 0), hell=None, dunkel=None, stark=0.34, kante=0.75, seed=0, weit=0.35, fleck=None, relief=0.05, roh=False):
    """Bemaltes Holz: Faser, Pinsel, an den Kanten abgewetzt. roh: Unter der Farbe kommt Holz hervor, das seine Farbe behält, egal wie die Figur bemalt ist"""
    g = farbe(grund)
    h = farbe(hell) if hell is not None else np.clip(g * 1.35 + V(0.16, 0.12, 0.06), 0, 1)
    d = farbe(dunkel) if dunkel is not None else g * 0.45

    def m(k):
        f = maser(k.P, r, weit, 9.0, seed)
        gr = g if fleck is None else fleck(k, np.tile(g, (k.n, 1)))
        je = korn(np.stack([k.flaeche, k.flaeche * 0, k.flaeche * 0], 1) + 0.5, seed)      # jede Fläche ihr eigener Ton
        c = ton(np.broadcast_to(gr, (k.n, 3)), 1 + stark * (f - 0.5) * 1.6 + (je - 0.5) * 0.10)
        quer = wolke(k.P @ rahmen(r).T, (3.0, 0.22, 0.5), seed + 40, 2)
        c = ton(c, 1 + 0.16 * (quer - 0.5))
        c = ton(c, 0.90 + 0.16 * glatt(-0.6, 0.9, k.NW[:, 1]))
        c = ueber(c, d, k.kehle * 0.75)
        ab = np.clip(k.grat * (0.55 + 0.9 * wolke(k.P, (1.3, 2.6, 1.3), seed + 9, 3)) - 0.10, 0, 1) ** 1.3 * kante
        c = ueber(c, h, ab)
        if roh:
            k.roh = ab
        k.hoehe = relief * (f - 0.5) + getattr(k, 'dazu', 0.0)
        return ton(c, 0.80 + 0.20 * k.ao)
    return m


# ------------------------------------------------------------------ Klötze mit runden Enden
def glied(P, a, b, vorn, h0, h1, r=0.45, hinten=True, vorne=True, r0=None, r1=None):
    """Klotz von a nach b. h0, h1: halbe Breite (quer) und halbe Tiefe (entlang vorn). Die Enden sind rund um die Querachse durch a und b, mit dem Radius r0 und r1"""
    R = rahmen(b - a, vorn)
    x, y, z = ((P - a) @ R.T).T
    L = np.linalg.norm(b - a)
    t = np.clip(z / L, 0, 1)
    hb, ht = misch(h0[0], h1[0], t), misch(h0[1], h1[1], t)
    vor, nach = np.maximum(-z, 0) if hinten else 0, np.maximum(z - L, 0) if vorne else 0
    if r0 is not None:
        ht = np.where(z < 0, r0, ht)
    if r1 is not None:
        ht = np.where(z > L, r1, ht)
    d = smax(np.abs(x) - hb, np.sqrt(y * y + vor * vor + nach * nach) - ht, r)
    if not hinten:
        d = smax(d, -z, r)
    return d if vorne else smax(d, z - L, r)


def kasten_um(*A, rand=4.0):
    A = np.concatenate([np.atleast_2d(np.asarray(a, float)) for a in A])
    return A.min(0) - rand, A.max(0) + rand


def rumpfgewicht(P):
    b, h = glatt(68, 98, P[:, 1]), 1 - glatt(58, 80, P[:, 1])
    return {'huefte': h, 'brust': b, 'ruecken': np.maximum(0, 1 - b - h)}


# ------------------------------------------------------------------ Rumpf
TAB = [(50, 20, 15, 16, 0, -1, 2.6), (60, 23, 19.5, 17, 0, 0, 2.7), (70, 25.0, 23.0, 18, 0, 0, 2.7), (80, 25.8, 23.8, 18.5, 0, 0, 2.7), (92, 25.6, 20.5, 18, 0, 0, 2.8), (101, 22.5, 15.5, 15.5, 0, -0.5, 2.7), (108, 14.5, 11, 12, 0, -1, 2.4), (113, 9, 8, 9, 0, 0, 2.2)]


def rumpf():
    form = lambda P: saeule(P, TAB, rund=1.0)

    def weste(P):
        d = form(P) - 1.0
        x, y, z = P.T
        unten = 68.6 - 6.5 * np.exp(-((np.abs(x + 1.5) - 6.5) / 5.5) ** 2) * (z > 0) - 1.0 * np.sin(x * 0.2)      # vorn zwei Zipfel
        d = smax(d, unten - y, 0.7)
        # die eine Seite liegt über der anderen
        ueb = smax(smax(form(P) - 2.5, unten - 0.8 - y, 0.5), smax((1.2 + (y - 85) * 0.10) - x, x - 21, 0.4), 0.5)
        d = np.minimum(d, smax(ueb, smax(-z, y - 103 + np.abs(x) * 0.2, 0.5), 0.5))
        for s in (-1, 1):      # Armlöcher
            d = smax(d, -kapsel(P, V(s * 33, 97, 0), V(s * 21, 97, 0), 9.6, 8.0), 0.6)
        return smax(d, -smax(np.abs(x) - (y - 94) * 0.75, 4 - z, 0.5), 0.6)      # Ausschnitt
    o = dict(knochen=rumpfgewicht, dicht=0.66)
    W = stueck('weste', weste, (-31, 56, -24), (31, 112, 30), 0.5, 900, holz(C_WESTE, (0.1, 1, 0), hell='#a39a68', seed=1, roh=True), schnitt=dict(weit=9.5, knick=1.1, tief=2.4, seed=4), platz=OBEN, grund=C_WESTE, **o)
    hemd = lambda P: smax(form(P) + 1.2 * glatt(107, 100, P[:, 1]), 80 - P[:, 1], 0.5)
    S = [W, stueck('hemd', hemd, (-28, 76, -22), (28, 115, 26), 0.7, 240, holz(HEMD, seed=2), schnitt=dict(weit=9.0, knick=1.0, tief=1.5), **o)]
    for x, y in ((6.0, 90.5), (7.2, 80.0), (8.0, 70.0)):      # Knebel
        z = 24.6 if y < 85 else 21.8
        k = lambda P, x=x, y=y, z=z: np.minimum(kasten(P, V(x + 0.4, y, z + 1.0), (3.1, 1.15, 1.1), dreh(0, 10, -4), 0.45), kasten(P, V(x + 0.4, y, z + 1.0), (0.6, 1.5, 1.4), dreh(0, 10, -4), 0.2))
        S.append(stueck('knebel', k, (x - 5, y - 3, z - 3), (x + 6, y + 3, z + 4), 0.22, 60, holz('#a8763f', (1, 0, 0), hell='#e2bd84', seed=int(y)), schnitt=dict(weit=1.8, knick=1.2, tief=0.25), rand=0.35, fase=0.2, **o))
    huefte = lambda P: smax(saeule(P, [(40, 13, 12, 13, 0, -1, 2.4), (47, 19, 15.5, 16.5, 0, -0.7, 2.6), (56, 23.0, 18.5, 17.5, 0, -0.3, 2.7), (64, 23.6, 20.5, 17.5, 0, 0, 2.7), (70, 23.4, 21, 17.4, 0, 0, 2.7)], rund=1.0), -kapsel(P, V(0, 24, 12), V(0, 41, 19), 3.0, 0.5), 1.0)
    S.append(stueck('huefte', huefte, (-28, 38, -22), (28, 73, 25), 0.5, 380, holz(HOSE, (0, 1, 0), hell='#8c7a72', seed=3, stark=0.4), schnitt=dict(weit=10.0, knick=1.1, tief=1.6, seed=5), dicht=0.6))

    def guertel(P):
        f = saeule(P, [(60, 23.6, 20.4, 17.6, 0, 0, 2.7), (70, 24.2, 22.0, 18.0, 0, 0, 2.7)], unten=50, oben=80)
        return smax(np.abs(f - 0.6) - 0.9, np.abs(P[:, 1] - 65.0 - 0.03 * P[:, 0]) - 2.9, 0.4)
    S.append(stueck('guertel', guertel, (-30, 61, -23), (30, 72, 28), 0.45, 300, holz(LEDER, (1, 0, 0), hell='#a87550', seed=10), schnitt=dict(weit=8, knick=1.3, tief=0.5), rand=0.5, dicht=0.75))
    B = V(-1.6, 64.8, 22.6)
    schnalle = lambda P: np.minimum(np.maximum(kasten(P, B, (3.5, 3.7, 0.95), dreh(0, -2, 0), 0.5), -kasten(P, B, (2.1, 2.2, 3), r=0.3)), kasten(P, B + V(0.6, 0, 0.75), (2.6, 0.55, 0.45), dreh(0, -8, 0), 0.2))
    S.append(stueck('schnalle', schnalle, B - 6, B + 6, 0.2, 150, holz(MESSING, (1, 0, 0), hell='#ecd08a', seed=11), schnitt=dict(weit=2.0, knick=1.2, tief=0.25), rand=0.3, fase=0.15))
    S.append(stueck('hals', lambda P: zylinder(P, (0, 103, -1.5), (0, 117, 0), 7.6, 1.0), (-10, 100, -12), (10, 119, 10), 0.4, 70, holz(C_HAUT, (0, 1, 0), hell='#efc79c', seed=21), schnitt=dict(weit=5.0, knick=1.3, tief=0.8), platz=HAUT, grund=C_HAUT, knochen='hals', dicht=0.6))

    # Halstuch: ein Ring, ein Knoten und zwei Zipfel, die im Wind hängen
    ring = lambda P: np.minimum(schlauch(P, kurve([(-13, 111, 2), (-8, 106.5, 12), (0, 103, 17.0), (8, 106.5, 12), (13, 111, 2), (8, 113, -9), (0, 113, -12), (-8, 113, -9)], 40, zu=True), 3.0, flach=1.35, oben=(0, 0.6, 1)), kasten(P, V(0.5, 101.0, 20.4), (2.7, 2.6, 2.2), dreh(-10, 0, 8), 0.9))
    tuch = lambda seed: holz(C_TUCH, (1, 0, 0), hell='#e6b98a', roh=True, seed=seed)
    S.append(stueck('halstuch', ring, (-19, 92, -17), (19, 119, 25), 0.35, 460, tuch(25), schnitt=dict(weit=4.4, knick=1.15, tief=1.2, seed=6), rand=0.6, platz=SCHAL, grund=C_TUCH, knochen='brust', dicht=0.75))
    for n, a, b in (('zipfelR', V(-0.6, 100, 20.2), V(-7.4, 88.2, 24.4)), ('zipfelL', V(1.4, 100, 20.4), V(8.0, 90.2, 25.4))):
        def zipfel(P, a=a, b=b):
            u, q = einheit(b - a), P - a
            z, l = q @ u, np.linalg.norm(b - a)
            s = einheit(np.cross(u, V(0, 0, 1)))
            breit = np.where(z < l * 0.62, 1.5 + z * 0.42, np.maximum(0, l - z) * 1.02)
            return smax(smax(np.abs(q @ s) - breit, np.abs(q @ np.cross(s, u) + 0.1 * np.abs(q @ s)) - 0.85, 0.3), np.maximum(-z - 1, z - l), 0.2)
        S.append(stueck('zipfel', zipfel, *kasten_um(a, b, rand=7), 0.3, 70, tuch(26), schnitt=dict(weit=4.4, knick=1.15, tief=0.6, seed=6), rand=0.6, platz=SCHAL, grund=C_TUCH, knochen=n, dicht=0.75))
    return S


# ------------------------------------------------------------------ Bein: Oberschenkel, Unterschenkel mit Aufschlag, Stiefel
def bein():
    H, N, F, o = HUEFTE, KNIE, FUSS, dict(netz='bein', paar=True, offen=0.45, dicht=0.62)

    def oben(P):
        x, y, z = P.T
        falte = 1.1 * np.maximum(0, 1 - np.abs((y - 37.5 + 0.30 * (x - N[0]) - 0.10 * z) / 3.4)) + 0.8 * np.maximum(0, 1 - np.abs((y - 45 - 0.25 * (x - N[0])) / 3.0)) * (z > 0)
        return glied(P, H, N, (0, 0, 1), (11.3, 12.6), (10.7, 11.5), 3.2, r0=11.6, r1=11.3) + falte * (y > N[1])
    S = [stueck('schenkel', oben, (-3, 17, -16), (28, 68, 18), 0.5, 260, holz(HOSE, einheit(H - N), hell='#8c7a72', seed=4, stark=0.4), schnitt=dict(weit=9.0, knick=1.2, tief=1.6, seed=6), knochen='beinL', **o)]

    def unten(P):
        x, y, z = P.T
        falte = 1.4 * np.maximum(0, 1 - np.abs((y - 25.5 - 0.22 * (x - F[0]) - 0.12 * z) / 3.4))
        return glied(P, N, F + V(0, 7.5, 0.4), (0, 0, 1), (10.5, 11.2), (9.6, 10.3), 3.0, vorne=False, r0=10.9) + falte * (y < N[1])
    S.append(stueck('wade', unten, (0, 14, -14), (28, 46, 16), 0.5, 200, holz(HOSE, einheit(N - F), hell='#8c7a72', seed=2, stark=0.4), schnitt=dict(weit=8.5, knick=1.2, tief=1.5, seed=4), knochen='knieL', **o))
    c = F + V(0, 11.5, 0.5)
    auf = lambda P: smax(smax(np.abs(P[:, 0] - c[0]) - 11.6, np.abs(P[:, 2] - c[2]) - 12.6, 5.0), np.abs(P[:, 1] - c[1] - 0.10 * (P[:, 0] - c[0]) - 0.05 * (P[:, 2] - c[2])) - 4.9, 0.9)
    S.append(stueck('aufschlag', auf, c - V(15, 9, 16), c + V(15, 9, 16), 0.45, 160, holz('#363b52', (1, 0, 0), hell='#94837a', seed=7), schnitt=dict(weit=9.0, knick=1.3, tief=1.4, seed=2), knochen='knieL', **o))

    def stiefel(P):
        x, y, z = P.T
        schaft = smax(smax(np.abs(x) - 8.2, np.sqrt((z + 1) ** 2 + np.maximum(0, y - 12.5) ** 2) - 8.7, 3.6), 2 - y, 0.8)      # oben rund, damit er sich im Aufschlag dreht
        # Fuss: von der Seite ein Keil, von oben ein breites Blatt
        hoch = linie(z, (-11, 11.5), (-2, 13.0), (4, 12.2), (10, 9.2), (17, 7.4), (22, 5.6))
        breit = linie(z, (-11, 7.6), (-3, 8.4), (6, 9.8), (13, 10.8), (18, 9.6), (22.5, 6.0))
        fuss = smax(smax(np.abs(x) - breit + np.maximum(0, y - 6) * 0.35, y - hoch, 2.2), np.maximum(2.2 - y, np.maximum(-10.5 - z, z - 22)), 1.6)
        return smin(schaft, fuss, 1.2)

    def sohle(P):
        x, y, z = P.T
        breit = linie(z, (-12, 8.2), (-3, 8.8), (0, 8.3), (6, 10.3), (13, 11.6), (18, 10.4), (23.5, 6.6))
        d = smax(smax(np.abs(x) - breit, np.maximum(-11.6 - z, z - 23), 2.0), np.maximum(-y, y - 3.4), 0.5)
        return np.maximum(d, -smax(np.maximum(-3.5 - z, z - 2.5), y - 1.5, 0.3))
    lage = (achse((0, 1, 0), 10), V(F[0], 0, F[2] + 1.5))
    zehen = lambda P: {'zehenL': glatt(7.0, 11.5, P[:, 2]), 'fussL': 1 - glatt(7.0, 11.5, P[:, 2])}
    S.append(stueck('stiefel', stiefel, (-13, 1, -13), (13, 23, 25), 0.42, 420, holz(STIEFEL, (0, 0.3, 1), hell='#b98a63', seed=9), schnitt=dict(weit=6.2, knick=1.2, tief=1.4, seed=7), lage=lage, knochen=zehen, **o))
    S.append(stueck('sohle', sohle, (-14, -1, -14), (14, 5, 26), 0.42, 170, holz('#4c2f20', (0, 0, 1), hell='#8c6547', seed=9), schnitt=dict(weit=6.5, knick=1.4, tief=0.6), lage=lage, knochen=zehen, **o))
    return S


# ------------------------------------------------------------------ Arm und Hand (rechts), Handgelenk im Ursprung
_c, _s = np.cos(np.radians(36)), np.sin(np.radians(36))
ARMLAGE = np.array([[0, -_c, _s], [0, _s, _c], [-1, 0, 0]])      # In der Grundhaltung hängt der rechte Arm 36 Grad vom Körper ab, Daumen nach vorn
ARMORT = SCHULTER * V(-1, 1, 1) + ARMLAGE @ V(0, 0, -(OBERARM + UNTERARM))


def arm():
    A, E, o = V(0, 0, OBERARM + UNTERARM), V(0, 0, UNTERARM), dict(netz='arm', raum='eigen', lage=(ARMLAGE, ARMORT), paar=True, offen=0.45, dicht=0.66)

    def aermel(P):
        d = glied(P, A, E + V(0, 0, 2.5), (0, 1, 0), (10.2, 10.0), (9.4, 9.4), 3.4, r0=10.0)
        d = smax(d, kugel(P, A + V(0, 0, -3), 13.6), 1.5)
        q = A[2] - P[:, 2]
        return d + 1.1 * np.maximum(0, 1 - np.abs((q - 6 - 0.3 * P[:, 0]) / 3.0)) * (np.abs(P[:, 1]) > 3) + 0.9 * np.maximum(0, 1 - np.abs((q - 12.5 + 0.35 * P[:, 0]) / 2.6))
    S = [stueck('aermel', aermel, (-14, -14, 16), (14, 14, 60), 0.45, 280, holz(HEMD, (0, 0, 1), hell='#eadcb8', seed=15), schnitt=dict(weit=6.8, knick=1.2, tief=1.6, seed=9), knochen='oberarm', **o)]
    rolle = lambda P: smax(smax(np.abs(P[:, 0]) - 10.9, np.abs(P[:, 1]) - 10.7, 3.6), np.abs(P[:, 2] - E[2] - 3.1 - 0.07 * P[:, 0]) - 3.8, 1.0)
    S.append(stueck('rolle', rolle, (-14, -14, 14), (14, 14, 32), 0.4, 130, holz('#c2b088', (1, 0, 0), hell='#efe2c0', seed=17), schnitt=dict(weit=7.5, knick=1.4, tief=1.0, seed=3), knochen='oberarm', **o))
    unter = lambda P: glied(P, E, V(0, 0, -0.8), (0, 1, 0), (8.0, 7.6), (5.0, 4.3), 2.6, vorne=False, r0=7.4) + 0.9 * np.exp(-((P[:, 2] - 12) / 4.0) ** 2) * (np.abs(P[:, 1]) > 2)
    S.append(stueck('unterarm', unter, (-12, -12, -4), (12, 12, 31), 0.4, 190, holz(C_HAUT, (0, 0, 1), hell='#efc79c', seed=19), schnitt=dict(weit=5.8, knick=1.2, tief=1.1, seed=4), platz=HAUT, grund=C_HAUT, knochen='unterarm', **o))
    return S


DICK, FB, FH = 2.35, 1.34, 1.5      # halbe Dicke des Handtellers, halbe Breite und Dicke eines Fingers
FINGER = [('zeige', -4.13, -8.8, (4.2, 3.7, 2.6)), ('mittel', -1.38, -9.1, (4.5, 3.9, 2.7)), ('ring', 1.38, -8.9, (4.2, 3.7, 2.6)), ('klein', 4.13, -8.4, (3.6, 3.2, 2.3))]
RUHE = (8, 14, 10)      # So viele Grad sind die Gelenke im Modell gebeugt
DAUMEN = dict(o=V(-4.0, -0.7, -2.2), d=einheit(V(-0.60, -0.30, -0.74)), u=V(-0.62, 0.74, 0.25), l=(4.3, 3.5, 2.9), b=(0, 6, 14), h=(1.72, 1.62))


def fingerknochen():
    """Je Finger und Glied: Name, Ort, Richtung, Rücken, Länge, Beugung, halbe Breite und Dicke an beiden Enden"""
    aus = []
    for name, x, z, l in FINGER:
        p, d, u = V(x, 0, z), V(0, 0, -1), V(0, 1, 0)
        for i in range(3):
            w = np.radians(RUHE[i])
            d, u = d * np.cos(w) - u * np.sin(w), u * np.cos(w) + d * np.sin(w)
            s0, s1 = 1 - 0.07 * i, 1 - 0.07 * (i + 1)
            aus.append(dict(n=f'{name}{i + 1}', o=p, d=d, u=u, l=l[i], b=RUHE[i], h0=(FB * s0, FH * s0), h1=(FB * s1, FH * s1), i=i))
            p = p + d * l[i]
    D = DAUMEN
    p, d, u = D['o'], D['d'], einheit(D['u'] - D['d'] * (D['u'] @ D['d']))
    for i in range(3):
        w = np.radians(D['b'][i])
        d, u = d * np.cos(w) - u * np.sin(w), u * np.cos(w) + d * np.sin(w)
        s0, s1 = 1 - 0.07 * i, 1 - 0.07 * (i + 1)
        aus.append(dict(n=f'daumen{i + 1}', o=p, d=d, u=u, l=D['l'][i], b=D['b'][i], h0=(D['h'][0] * s0, D['h'][1] * s0), h1=(D['h'][0] * s1, D['h'][1] * s1), i=i))
        p = p + d * D['l'][i]
    return aus


def jahrringe(k, c):
    """Schnittfläche: Ringe um eine Mitte, die nicht ganz in der Mitte liegt, und zwei feine Risse"""
    q = k.P[:, :2] - V(0.5, -0.3)
    w, r = np.arctan2(q[:, 1], q[:, 0]), np.hypot(q[:, 0] * 0.86, q[:, 1] * 1.12)
    r = r + 0.16 * np.sin(w * 3 + 1) + 0.10 * np.sin(w * 5) + 0.14 * (wolke(k.P, 1.6, 71, 2) - 0.5)
    ring = (r / 0.42) % 1
    c = ton(c, 1.34 - 0.42 * glatt(0.45, 0.92, ring) * glatt(1.0, 0.93, ring) - 0.10 * glatt(0.8, 0.0, r))
    for w0, l in ((0.9, 2.6), (-2.2, 2.0)):
        c = ueber(c, '#4a2a18', 0.8 * glatt(0.10, 0.03, np.abs(np.sin(w - w0)) * r) * (np.cos(w - w0) > 0) * glatt(l, l * 0.4, r))
    k.dazu = -0.03 * glatt(0.5, 0.9, ring) * glatt(1.0, 0.94, ring) * (k.G[:, 2] > 0.7)
    return c


def hand():
    o = dict(netz='hand', raum='eigen', welt='hand', offen=0.55, dicht=2.25, rand=0.4, fase=0.17, platz=HAUT, grund=C_HAUT)
    haut_ = lambda r, seed, **q: holz(C_HAUT, r, hell='#efc79c', seed=seed, relief=0.022, weit=0.24, **q)

    def teller(P):
        x, y, z = P.T
        t = np.clip(-z / 8.8, 0, 1)
        w, d = misch(3.96, 5.72, glatt(0, 0.65, t)), misch(DICK * 0.98, DICK * 1.12, t)
        a = smax(np.abs(x) - w, np.abs(y - 0.15) - d, 0.8)
        a = smax(a, y * 0.86 + np.abs(x) * 0.5 - DICK * 1.22, 0.4)      # Handrücken fällt zu den Seiten ab
        a = smax(a, -y * 0.9 + np.abs(x - 0.6) * 0.42 - DICK * 1.16, 0.4)      # und die Handfläche auch ein wenig
        vorn = -z - 9.1 + 0.035 * (x + 1.4) ** 2 + 0.16 * np.abs(y)      # die Knöchel liegen auf einem Bogen
        return smax(a, np.maximum(z - 1.6, vorn), 0.7)
    S = [stueck('teller', teller, (-8, -5, -12), (8, 5, 4), 0.2, 230, haut_((0, 0, 1), 22), schnitt=dict(weit=3.0, knick=1.6, tief=0.35, seed=3), knochen='hand', **o)]
    vorbild = {}
    for f in fingerknochen():
        a, b, L = f['o'], f['o'] + f['d'] * f['l'], f['l']
        if f['n'][:-1] in ('ring', 'klein'):      # dieselben zwei Finger nochmals, der kleine etwas kürzer
            v, s = vorbild[('zeige' if f['n'][:-1] == 'ring' else 'mittel') + f['n'][-1]]
            m = V(f['h0'][0] / v['h0'][0] * (0.92 if f['n'][0] == 'k' else 1), 0.94 if f['n'][0] == 'k' else 1, f['l'] / v['l'])
            S.append(s.kopie(lambda P, v=v, m=m, f=f: f['o'] + ((P - v['o']) @ rahmen(v['d'], v['u']).T * m) @ rahmen(f['d'], f['u']), knochen=f['n']))
            continue

        def klotz(P, f=f, a=a, b=b, L=L):
            R = rahmen(f['d'], f['u'])
            y, z = (P - a) @ R[1], (P - a) @ R[2]
            d = glied(P, a, b, f['u'], f['h0'], f['h1'], 0.4, vorne=f['i'] < 2)
            if f['i'] == 2:      # Kuppe: oben abgeschrägt wie ein Nagel, unten rund
                h = f['h1'][1]
                d = smax(d, (y - h * 0.62) * 0.62 + (z - L + 0.05) * 0.785, 0.25)
                d = smax(d, (-y - h * 0.45) * 0.60 + (z - L + 0.35) * 0.80, 0.35)
            return d
        S.append(stueck('finger', klotz, *kasten_um(a, b, rand=2.8), 0.13, 74 if f['i'] == 2 else 64, haut_(f['d'], 23 + len(S)), schnitt=dict(weit=1.9, knick=1.5, tief=0.22, seed=3 + f['i']), knochen=f['n'], **o))
        vorbild[f['n']] = (f, S[-1])
    # Ohne Arm endet die Hand in einem Zapfen: ein gewickeltes Band in der Farbe des Halstuchs, dahinter die Schnittfläche mit Jahrringen
    zapfen = lambda P: smax(smax(smax(np.abs(P[:, 0]) - 3.5, np.abs(P[:, 1]) - 2.75, 0.8), np.abs(P[:, 0]) * 0.62 + np.abs(P[:, 1]) * 0.785 - 3.45, 0.5), np.maximum(-P[:, 2], P[:, 2] - 6.3), 0.3)
    S.append(stueck('zapfen', zapfen, (-5, -5, -1), (5, 5, 8), 0.16, 90, holz(C_HAUT, (0, 0, 1), hell='#efc79c', seed=61, relief=0.02, fleck=lambda k, c: np.where((k.G[:, 2] > 0.7)[:, None], jahrringe(k, c), c)), schnitt=dict(weit=2.2, knick=2.2, tief=0.25, seed=2), knochen='hand', **o))

    def band(P):
        x, y, z = P.T
        w = np.arctan2(y, x)
        lauf = z - 2.95 + 0.30 * np.sin(w + 0.6)
        zug = 0.16 * np.abs(((lauf / 1.25 + 0.5) % 1) - 0.5) * 2      # drei Windungen
        a = smax(smax(np.abs(x) - 4.05 + zug, np.abs(y) - 3.3 + zug, 1.0), np.abs(x) * 0.62 + np.abs(y) * 0.785 - 4.15 + zug, 0.5)
        return smax(a, np.abs(lauf) - 1.9, 0.25)
    S.append(stueck('band', band, (-6, -5, -1), (6, 5, 7), 0.13, 230, holz(C_TUCH, (1, 0, 0), hell='#e6b98a', roh=True, seed=62, relief=0.02), schnitt=dict(weit=1.7, knick=1.5, tief=0.14, seed=5), knochen='hand', **{**o, 'platz': SCHAL, 'grund': C_TUCH}))
    knoten = lambda P: np.minimum(kasten(P, V(-1.9, 3.35, 2.8), (1.15, 0.85, 1.05), dreh(0, 20, 6), 0.4), np.minimum(balken(P, V(-1.9, 3.5, 2.6), V(-4.1, 4.1, 0.6), (0.85, 0.28), (1.05, 0.22), (0.2, 1, 0), 0.15), balken(P, V(-1.9, 3.5, 3.0), V(-3.5, 4.3, 5.2), (0.8, 0.28), (0.95, 0.22), (0.2, 1, 0), 0.15)))
    S.append(stueck('knoten', knoten, (-7, 1, -2), (2, 7, 8), 0.12, 90, holz(C_TUCH, (1, 0, 0), hell='#e6b98a', roh=True, seed=63, relief=0.02), schnitt=dict(weit=1.5, knick=1.3, tief=0.14, seed=5), knochen='hand', **{**o, 'platz': SCHAL, 'grund': C_TUCH}))
    return S


# ------------------------------------------------------------------ Kopf. Alle Masse von der Mitte des Kopfs aus
def spiegelbild(P):
    return np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], 1)


def schaedel(P):
    q = spiegelbild(P)
    y = P[:, 1]
    d = ei(P, (0, 4.6, -1.5), (11.6, 11.6, 12.4))
    d = smin(d, kasten(P, (0, -3, 1.0), (11.0, 8.5, 9.8), r=3.5), 3.0)
    d = smax(d, y - 15.2, 2.0)
    d = smin(d, balken(q, V(-1, 6.0, 10.2), V(9.2, 6.6, 7.6), (1.7, 1.7), (1.5, 1.6), (0.3, 0, 1), 0.7), 1.2)      # Wulst über den Augen
    return smax(d, -kasten(q, AUGE, (4.0, 2.35, 2.9), AUGE_R, 0.5), 0.5)      # Augen liegen auf einer ebenen Fläche


AUGE, AUGE_R, LIDWEG = V(5.6, 2.5, 13.2), dreh(4, 20, 0), 3.0


def schaedel_schmal(P):
    """Weicher: Der Kiefer läuft zum Kinn zusammen, über den Augen steht kaum etwas vor"""
    q = spiegelbild(P)
    d = ei(P, (0, 4.6, -1.5), (11.5, 11.6, 12.3))
    d = smin(d, balken(P, V(0, 2.0, 0.2), V(0, -10.0, 2.4), (10.5, 9.9), (5.5, 6.7), (0, 0, 1), 3.4, (3.0, 0), 2.6), 2.8)
    d = smin(d, ei(q, (6.2, -2.0, 6.9), (4.2, 3.5, 3.5)), 2.4)      # Wangen
    d = smin(d, ei(P, (0, -9.5, 7.3), (3.9, 2.3, 2.8)), 1.8)      # Kinn
    d = smax(d, P[:, 1] - 15.2, 2.0)
    d = smin(d, balken(q, V(-1, 6.9, 9.2), V(8.6, 7.3, 6.8), (1.1, 1.2), (0.9, 1.1), (0.3, 0, 1), 0.7), 1.6)
    return smax(d, -kasten(q, AUGE, (4.2, 2.75, 2.9), AUGE_R, 0.7), 0.6)


def auf(form, x, y, dazu=0.0):
    """Der Punkt vorn auf einer Form"""
    z = np.linspace(22, 0, 881)
    return V(x, y, z[np.argmax(form(np.stack([np.full(881, float(x)), np.full(881, float(y)), z], 1)) < 0)] + dazu)


#: schmal: welcher Kopf. iris, ir: Farbe und Grösse. weit, hoch: halbe Breite und Höhe des Auges. backen: wie rot. falten: Lachen und Stirn. sommer: Sprossen. wimper: Schwung nach aussen
GESICHTER = [dict(schmal=0, iris='#5f3414', ir=1.54, weit=2.9, hoch=4.15, tief=0.95, backen=0.70, falten=1.0, sommer=0, wimper=0), dict(schmal=0, iris='#44646c', ir=1.54, weit=3.0, hoch=3.85, tief=1.10, backen=0.12, falten=1.0, sommer=0, wimper=0),
             dict(schmal=1, iris='#5f8034', ir=1.86, weit=3.2, hoch=4.80, tief=0.62, backen=0.50, falten=0.0, sommer=1, wimper=1), dict(schmal=1, iris='#3f7488', ir=1.82, weit=3.25, hoch=4.60, tief=0.66, backen=0.40, falten=0.0, sommer=0, wimper=1)]


def gesicht(G):
    """Aufgemalt, wo der Kopf nach vorn schaut: Augen, Backen, Falten, Mund"""
    def m(k, c):
        x, y, z = k.P.T
        a = np.abs(x)
        vorn = glatt(0.0, 0.4, k.G[:, 2]) * (z > 4)
        c = ueber(c, '#cf6048' if G['schmal'] else '#bf5535', vorn * G['backen'] * np.exp(-((a - 7.0) / 3.0) ** 2 - ((y + (1.7 if G['schmal'] else 1.5)) / (1.9 if G['schmal'] else 2.4)) ** 2))
        if G['sommer']:
            s = np.zeros(k.n)
            for i, (sx, sy) in enumerate(((2.9, -0.2), (4.4, -1.1), (5.7, -0.1), (6.6, -1.7), (7.9, -0.6), (8.6, -2.1), (5.1, -2.5), (3.7, -2.0), (7.3, -3.1))):
                for v in (-1, 1):
                    s = np.maximum(s, glatt(0.36, 0.18, np.hypot(x - v * (sx + 0.25 * np.sin(i * 2.3 + v)), y - sy - 0.25 * np.cos(i * 1.7 + v))))
            c = ueber(c, '#8f4d2b', 0.62 * s * vorn)
        u = (a - 5.3) / G['weit']
        schraeg = 0.30 * G['schmal'] * u      # aussen etwas höher
        oben, unten = G['hoch'] - 1.55 * u * u + 0.15 * u + schraeg, G['tief'] + (0.35 if G['schmal'] else 0.50) * (1 - u * u) + 0.20 * u + schraeg
        innen = np.minimum(oben - y, y - unten)
        w = glatt(-0.04, 0.10, innen) * (np.abs(u) < 1.0) * vorn
        c = ueber(c, '#8f4a2c', 0.45 * vorn * glatt(1.1, 0.5, np.abs(u)) * glatt(5.2, 3.9, y) * glatt(3.0, 3.8, y))
        c = ueber(c, '#fbf2de', w)
        ix = x - np.sign(x) * 5.2 - 0.25
        R = G['ir']
        d = np.hypot(ix, y - 2.62) / R
        c = ueber(c, G['iris'], w * glatt(1.04, 0.96, d))
        c = ueber(c, '#1c100a', w * 0.55 * glatt(0.80, 1.0, d) * glatt(1.06, 0.98, d))
        c = ueber(c, '#fff0c8', w * 0.28 * glatt(1.0, 0.8, d) * glatt(2.7, 1.5, y))      # unten fällt Licht hinein
        c = ueber(c, '#120905', w * glatt(0.65, 0.57, d))
        c = ueber(c, '#fffaf0', w * glatt(0.31 * R, 0.24 * R, np.hypot(ix + 0.33 * R, y - 2.62 - 0.38 * R)))
        if G['schmal']:
            c = ueber(c, '#fffaf0', 0.8 * w * glatt(0.17 * R, 0.10 * R, np.hypot(ix - 0.40 * R, y - 2.62 + 0.42 * R)))
        c = ueber(c, '#7a4a30', w * 0.45 * glatt(0.75, 0.1, oben - y))
        strich = np.clip(1.1 * np.exp(-(np.abs(y - oben) / (0.34 if G['schmal'] else 0.26)) ** 2) * (np.abs(u) < (1.05 if G['schmal'] else 1.16)), 0, 1)
        if G['wimper']:      # Schwung nach aussen
            t = np.clip((a - 7.9) / 1.9, 0, 1)
            strich = np.maximum(strich, glatt(0.40, 0.18, np.abs(y - (G['hoch'] - 1.20) - 1.25 * t ** 1.3) + 0.32 * t) * (a > 7.7) * (a < 9.8))
            c = ueber(c, '#8a4628', 0.55 * vorn * np.exp(-(np.abs(y - oben - 0.95 + 0.25 * u * u) / 0.15) ** 2) * (np.abs(u) < 0.95))      # Lidfalte
        c = ueber(c, '#2c1208', strich * vorn)
        c = ueber(c, '#6e341c', (0.55 if G['schmal'] else 0.8) * vorn * np.exp(-(np.abs(y - unten) / 0.16) ** 2) * (np.abs(u) < 1.02))
        for w0 in (-24, 0, 22):      # Lachfalten
            t = np.radians(w0)
            q, h = (a - 8.6) * np.cos(t) + (y - 2.2) * np.sin(t), -(a - 8.6) * np.sin(t) + (y - 2.2) * np.cos(t)
            c = ueber(c, '#8a4a2c', G['falten'] * 0.6 * np.exp(-(h / 0.17) ** 2) * (q > 0) * (q < 1.9))
        for y0 in (9.6, 11.3):      # Stirnfalten
            c = ueber(c, '#96583a', G['falten'] * 0.42 * vorn * np.exp(-((y - y0 - 0.5 * np.cos(x * 0.5)) / 0.16) ** 2) * glatt(5.5, 3.8, a))
        k.roh = np.clip(w + 0.75 * strich * vorn, 0, 1)      # Augen behalten ihre Farbe auf jedem Holz
        return c
    return m


def nase(art):
    if art == 0:      # Knolle
        def f(P):
            d = balken(P, V(0, 5.0, 11.2), V(0, -0.2, 15.6), (1.5, 1.6), (3.0, 2.8), (0, 0.5, 1), 0.9, (0, 1.0))
            return smax(np.minimum(d, ei(spiegelbild(P), (3.2, -0.9, 13.2), (2.2, 2.0, 2.5))), -P[:, 1] - 2.7, 0.5)
    elif art == 1:      # lang, mit einem Buckel
        def f(P):
            d = np.minimum(balken(P, V(0, 6.4, 10.8), V(0, 2.4, 14.6), (1.25, 1.5), (1.65, 1.8), (0, 0.6, 1), 0.7, (0, 0.8)), balken(P, V(0, 2.8, 14.2), V(0, -2.6, 16.0), (1.65, 1.9), (1.85, 1.9), (0, 0.2, 1), 0.7, (0.8, 0.6)))
            d = np.minimum(d, ei(spiegelbild(P), (1.9, -2.2, 13.4), (1.5, 1.4, 2.0)))
            return smax(d, (-P[:, 1] - 3.4) * 0.9 + (P[:, 2] - 15.0) * 0.35, 0.4)
    elif art == 2:      # Stups: ein klarer Rücken, die Spitze schaut etwas hinauf
        def f(P):
            q = spiegelbild(P)
            d = balken(P, V(0, 5.0, 9.3), V(0, -0.4, 13.7), (1.05, 1.2), (1.60, 1.5), (0, 0.55, 1), 0.7, (0, 0.4))
            d = smin(d, ei(P, (0, -0.65, 13.9), (2.05, 1.7, 1.75)), 0.5)
            return smax(np.minimum(d, ei(q, (1.75, -1.35, 12.4), (1.25, 1.05, 1.7))), -P[:, 1] - 2.35 + (P[:, 2] - 13.0) * 0.18, 0.4)
    else:      # fein und gerade
        def f(P):
            q = spiegelbild(P)
            d = balken(P, V(0, 5.2, 9.2), V(0, -1.2, 13.7), (0.95, 1.2), (1.35, 1.5), (0, 0.5, 1), 0.6, (0, 0.5))
            d = smin(d, ei(P, (0, -1.35, 13.7), (1.65, 1.45, 1.6)), 0.5)
            return smax(np.minimum(d, ei(q, (1.5, -1.95, 12.3), (1.1, 0.95, 1.6))), -P[:, 1] - 2.85 + (P[:, 2] - 13.0) * 0.12, 0.4)
    return f


def braue(art):
    if art > 1:      # schmal und geschwungen, dicht auf der Stirn
        A, B, C = [auf(schaedel_schmal, x, y, 0.15) for x, y in (((2.3, 8.3), (6.4, 9.9), (9.7, 8.3)) if art == 2 else ((2.5, 8.7), (6.6, 9.6), (9.8, 7.6)))]

        def f(P):
            q = spiegelbild(P)
            return np.minimum(balken(q, A, B, (0.52, 1.0), (0.62, 1.0), (0.15, 0, 1), 0.3, (0.2, 0)), balken(q, B - einheit(C - B) * 0.2, C, (0.62, 1.0), (0.24, 0.8), (0.6, 0, 1), 0.3))
        return f

    def f(P):
        q = spiegelbild(P)
        if art == 0:
            return np.minimum(balken(q, V(2.0, 7.6, 12.6), V(6.4, 8.9, 11.2), (1.05, 1.5), (1.35, 1.5), (0.1, 0, 1), 0.4, (0.2, 0)), balken(q, V(6.2, 8.9, 11.2), V(10.4, 6.4, 7.8), (1.35, 1.5), (0.5, 0.9), (0.5, 0, 1), 0.4))
        return np.minimum(balken(q, V(1.7, 6.7, 12.7), V(7.0, 8.0, 10.8), (0.95, 1.4), (0.95, 1.3), (0.1, 0, 1), 0.35, (0.2, 0)), balken(q, V(6.8, 8.0, 10.9), V(10.6, 7.2, 7.8), (0.95, 1.3), (0.45, 0.9), (0.5, 0, 1), 0.35))
    return f


def kopf():
    lage = dict(lage=(np.eye(3), KOPF), knochen='kopf')
    haut_ = dict(platz=HAUT, grund=C_HAUT, **lage)
    haar_ = dict(platz=HAAR, grund=C_HAAR, treu=0.45, **lage)
    S = []

    def ganz(schmal, malen, netz, dicht, welt):
        return stueck('kopf', schaedel_schmal if schmal else schaedel, (-14, -15, -16), (14, 18, 15), 0.26, 700, malen, schnitt=dict(weit=3.7 if schmal else 5.0, knick=1.2, tief=0.4 if schmal else 0.8, spiegel=True, seed=8), netz=netz, welt=welt, dicht=dicht, rand=0.45, offen=0.40 if schmal else 0.15, **haut_)

    def seite(s, vorn):      # ganze Schnittflächen, keine wird zerteilt
        if PLANT():
            return s
        fl, K_ = _facetten(s.P, s.T), kreuz(s.P, s.T)
        a = np.linalg.norm(K_, axis=1)
        m = np.stack([np.bincount(fl, s.P[s.T].mean(1)[:, i] * a) for i in range(3)], 1) / np.maximum(np.bincount(fl, a), 1e-9)[:, None]
        n = einheit(np.stack([np.bincount(fl, K_[:, i]) for i in range(3)], 1))
        s.T = s.T[((m[:, 2] > 3.5) & (n[:, 2] > 0.15) & (m[:, 1] > -4.5) & (m[:, 1] < 13))[fl] == vorn]
        return s
    for z in (0, 1):
        S.append(seite(ganz(z, holz(C_HAUT, (0.2, 1, 0), hell='#f0c9a0', seed=30, stark=0.24), f'kopf{z}', 0.66, f'kopf{z}'), False))
    for i, G in enumerate(GESICHTER):
        o = dict(netz=f'gesicht{i}', welt=f'gesicht{i}')
        S.append(seite(ganz(G['schmal'], holz(C_HAUT, (0.2, 1, 0), hell='#f0c9a0', seed=30, stark=0.18 if G['schmal'] else 0.24, fleck=gesicht(G), relief=0.03), dicht=1.45, **o), True))
        rot = None if i < 2 else lambda k, c: ueber(c, '#d2694f', 0.40 * np.exp(-((k.P[:, 1] + 0.9) / 1.5) ** 2 - ((k.P[:, 2] - 14.4) / 1.3) ** 2))
        S.append(stueck('nase', nase(i), (-8, -7, 6), (8, 9, 21), 0.16 if i > 1 else 0.2, 170, holz(('#b9583a', '#c07a52', '#c98a62', '#c98a62')[i], (0, 1, 0.6), hell='#eda27a' if i < 2 else '#f2c39c', seed=31, relief=0.03, fleck=rot), schnitt=dict(weit=2.9 if i < 2 else 2.2, knick=1.1, tief=0.6 if i < 2 else 0.3, spiegel=True, seed=2), dicht=1.2, rand=0.45 if i < 2 else 0.3, fase=0.25, offen=0.15 if i < 2 else 0.40, **o, **haut_))
        if i == 0:      # rund und rot
            S.append(stueck('backen', lambda P: ei(spiegelbild(P), (6.8, -1.9, 8.9), (4.3, 2.9, 3.5)), (-13, -7, 2), (13, 3, 15), 0.2, 130, holz(C_HAUT, (0.2, 1, 0), hell='#f0c9a0', seed=30, stark=0.24, fleck=gesicht(G), relief=0.03), schnitt=dict(weit=3.6, knick=1.1, tief=0.45, spiegel=True, seed=3), dicht=1.3, rand=0.4, fase=0.25, **o, **haut_))
        S.append(stueck('brauen', braue(i), (-13, 3, 2), (13, 13, 16), 0.2, 130, holz('#a84c1a', (1, 0, 0), hell='#e58c48', seed=33), schnitt=dict(weit=2.6, knick=1.2, tief=0.4 if i < 2 else 0.2, spiegel=True), dicht=1.0, rand=0.4 if i < 2 else 0.25, fase=0.2, **o, **haar_))
        tief, hoch = G['tief'] + LIDWEG - 0.15 - AUGE[1], G['hoch'] + LIDWEG + 0.45 - AUGE[1]      # geschlossen deckt es genau das Auge

        def lid(P, tief=tief, hoch=hoch, weit=G['weit'] + 0.5):
            return kasten((spiegelbild(P) - AUGE) @ AUGE_R.T, (-0.35, (tief + hoch) / 2, -2.68), (weit, (hoch - tief) / 2, 0.34), r=0.2)
        S.append(stueck('lider', lid, (-12, 1, 5), (12, 11, 14), 0.16, 100, holz('#b87750', (1, 0, 0), hell='#dba47c', seed=34, relief=0.02, fleck=lambda k, c, tief=tief: ueber(c, '#331608', 0.9 * (((spiegelbild(k.P) - AUGE) @ AUGE_R.T)[:, 1] < tief + 0.42))), schnitt=dict(weit=2.2, knick=2.0, tief=0.1), dicht=0.9, rand=0.25, fase=0.12, **o, **{**haut_, 'knochen': 'lider'}))

    def ohren(P):
        q, R = spiegelbild(P), dreh(0, 34, -8)
        d = kasten(q, (14.0, 1.6, -0.6), (1.5, 4.6, 3.4), R, 1.3)
        d = smax(d, -kasten(q, (15.6, 2.0, 0.6), (1.2, 2.8, 1.9), R, 0.7), 0.4)
        return np.minimum(d, kasten(q, (13.2, -3.0, 0.2), (1.4, 1.7, 1.8), R, 0.9))
    S.append(stueck('ohren', ohren, (-21, -8, -8), (21, 10, 8), 0.25, 240, holz('#c27a52', (0, 1, 0), hell='#efbf96', seed=32), schnitt=dict(weit=2.8, knick=1.2, tief=0.4, spiegel=True), dicht=0.75, rand=0.4, netz='ohren', **haut_))

    # Ohne Bart: ein Kinn und ein Mund, der ein wenig lächelt
    def kinn(P):
        q = spiegelbild(P)
        d = smax(kasten(P, (0, -10.0, 9.6), (4.6, 2.3, 2.6), dreh(-10, 0, 0), 1.2), np.abs(P[:, 0]) * 0.8 + np.abs(P[:, 1] + 10.0) * 0.6 - 4.3, 0.6)
        d = np.minimum(d, np.minimum(balken(q, V(-1, -7.75, 11.1), V(2.2, -7.5, 10.9), (0.66, 1.0), (0.66, 0.95), (0, 0, 1), 0.35), balken(q, V(2.0, -7.5, 10.9), V(5.3, -5.75, 9.8), (0.62, 0.95), (0.26, 0.6), (0.2, 0, 1), 0.3)))
        return np.minimum(d, np.minimum(balken(q, V(-1, -6.45, 11.2), V(1.6, -6.25, 11.1), (0.48, 0.95), (0.50, 0.95), (0, 0, 1), 0.3), balken(q, V(1.4, -6.25, 11.1), V(5.5, -4.95, 9.7), (0.50, 0.95), (0.20, 0.6), (0.2, 0, 1), 0.25)))
    lippe = lambda k, c: ueber(ueber(c, '#a5583c', glatt(-8.55, -8.3, k.P[:, 1]) * glatt(5.8, 5.0, np.abs(k.P[:, 0]))), '#3a150c', 0.9 * glatt(0.20, 0.06, np.abs(k.P[:, 1] + 7.02 - 0.255 * np.maximum(0, np.abs(k.P[:, 0]) - 1.2) ** 1.2)) * glatt(5.7, 5.3, np.abs(k.P[:, 0])))
    S.append(stueck('kinn', kinn, (-7, -14, 5), (7, -4, 15), 0.16, 210, holz(C_HAUT, (1, 0, 0), hell='#efc79c', seed=37, stark=0.24, fleck=lippe, relief=0.03), schnitt=dict(weit=2.4, knick=1.4, tief=0.3, spiegel=True, seed=3), dicht=1.3, rand=0.35, fase=0.2, netz='kinn0', welt='kinn0', **haut_))

    # Zum schmalen Kopf: volle Lippen, die lächeln. Das Kinn gehört schon zum Kopf
    A = [auf(schaedel_schmal, x, y, z) for x, y, z in ((0, -6.20, 0.10), (1.25, -5.85, 0.15), (3.8, -5.80, -0.25), (0, -7.40, 0.25), (1.9, -7.15, 0.10), (3.7, -5.95, -0.25))]

    def lippen(P):
        q, l = spiegelbild(P), V(0.8, 0, 0)
        d = np.minimum(balken(q, A[0] - l, A[1], (0.46, 1.0), (0.56, 1.0), (0, 0.2, 1), 0.3), balken(q, A[1] - l * 0.4, A[2], (0.56, 1.0), (0.20, 0.6), (0.3, 0.1, 1), 0.2))
        return np.minimum(d, smin(balken(q, A[3] - l, A[4], (0.74, 1.05), (0.68, 1.0), (0, -0.2, 1), 0.45), balken(q, A[4] - l * 0.4, A[5], (0.68, 1.0), (0.20, 0.6), (0.3, -0.1, 1), 0.2), 0.2))

    def rouge(k, c):
        x, y = np.abs(k.P[:, 0]), k.P[:, 1]
        c = ueber(ueber(c, '#b0503f', 0.88), '#e0a088', 0.40 * np.exp(-((x - 0.8) / 0.9) ** 2 - ((y + 7.30) / 0.28) ** 2))
        return ueber(c, '#47170f', 0.9 * glatt(0.22, 0.06, np.abs(y + 6.68 - 0.058 * x ** 2.0)) * glatt(3.8, 3.4, x))
    S.append(stueck('lippen', lippen, (-6, -10, 5), (6, -4, 15), 0.10, 200, holz(C_HAUT, (1, 0, 0), hell='#d98a70', seed=37, stark=0.16, fleck=rouge, relief=0.01), schnitt=dict(weit=1.15, knick=1.3, tief=0.06, spiegel=True, seed=3), dicht=1.7, rand=0.15, fase=0.12, offen=0.5, netz='kinn1', welt='kinn1', **haut_))
    return S


def PLANT():
    import schnitzen
    return schnitzen.PLAN is not None


def fugen(teile, breit=0.42, tief=0.62, unter=0.22):
    """Malt die Fugen zwischen Brettern, Scheiten oder Strähnen und gibt jedem seinen eigenen Ton. teile: Punkte → Abstand zu jedem Teil"""
    def m(k, c):
        D = teile(k.P)
        i, D = np.argmin(D, 0), np.partition(D, 1, axis=0)
        fuge = glatt(breit, 0.0, D[1] - D[0]) * glatt(2.2, 0.8, D[0])
        k.dazu = -0.09 * fuge
        return ton(ton(c, 1 + (korn(np.stack([i * 7 + 0.5, i * 3 + 0.5, i * 0 + 0.5], 1), 77) - 0.5) * unter), 1 - tief * fuge)
    return m


def bretter(L, r=1.7, enden=0.6):
    """Aus Brettern: jedes (oben, unten, Breite oben, Breite unten, Dicke). Gibt den Abstand zu jedem"""
    return lambda P: np.stack([balken(P, a, b, (wa, di), (wb, di * 0.8), einheit((a + b) / 2 * V(1, 0, 1) - V(0, 0, -2)), r, (0, 0), enden) for a, b, wa, wb, di in L])


# ------------------------------------------------------------------ Bärte
def baerte():
    """Schnauz, Mund und der kurze Grund unter den Zöpfen stehen für sich, mehrere Bärte teilen sie. Was zusammengehört, steht in NETZ (src/bild/figur.js)"""
    lage = dict(lage=(np.eye(3), KOPF), knochen='kopf')
    haar_ = dict(platz=HAAR, grund=C_HAAR, treu=0.45, **lage)
    S = []

    def schnauz(P):      # zwei schwere Keile
        q = spiegelbild(P)
        return np.minimum(balken(q, V(0.2, -2.7, 15.4), V(6.6, -4.0, 14.0), (1.8, 2.0), (2.2, 2.0), (0.25, 0, 1), 0.6, (0.4, 0)), balken(q, V(6.2, -3.9, 14.0), V(12.6, 0.2, 9.8), (2.2, 2.0), (0.6, 0.9), (0.6, 0, 1), 0.6, (0, 0)))

    def schnauz_klein(P):
        q = spiegelbild(P)
        return np.minimum(balken(q, V(0.1, -3.6, 13.6), V(4.6, -4.5, 12.7), (1.15, 1.6), (1.35, 1.6), (0.25, 0, 1), 0.5, (0.4, 0)), balken(q, V(4.3, -4.4, 12.7), V(8.8, -7.2, 10.2), (1.35, 1.6), (0.7, 1.0), (0.6, 0, 1), 0.5, (0, 0)))
    for n, f, auf_ in (('schnauz', schnauz, ('bart_bretter', 'bart_grund', 'bart_backen', 'mund')), ('schnauz_klein', schnauz_klein, ('bart_kurz', 'bart_spitz', 'mund_klein'))):
        S.append(stueck('schnauz', f, (-15, -10, 5), (15, 2, 20), 0.22, 250, holz('#bf6124', (1, 0.1, 0), hell='#f0a050', seed=35, stark=0.5), schnitt=dict(weit=3.2, knick=1.2, tief=0.6, spiegel=True, seed=4), dicht=0.75, rand=0.5, fase=0.25, netz=n, welt=n, wirft=auf_, **haar_))

    def mund(n, y, gross=1.0):      # dunkel, oben eine Reihe Zähne
        o = dict(netz=n, welt=n, dicht=0.9, offen=0.35, **lage)
        S.append(stueck('mund', lambda P: kasten(P, (0, y, 11.0), (5.6 * gross, 3.0 * gross, 2.4), r=1.0), (-7, y - 5, 6), (7, y + 5, 16), 0.3, 70, lambda k: ueber(flaeche(k.n, '#3a1410'), '#a8463a', glatt(y - 0.8, y - 1.8, k.P[:, 1])), **o))
        S.append(stueck('zaehne', lambda P: smax(kasten(P, (0, y + 1.0, 12.6), (4.4 * gross, 1.5 * gross, 1.9), r=0.7), np.abs(P[:, 0]) - 4.4 * gross, 0.4), (-6, y - 3, 8), (6, y + 5, 17), 0.2, 80, lambda k: ueber(flaeche(k.n, '#eee0c4'), '#b89a78', np.exp(-(((k.P[:, 0] / 1.35 + 0.5) % 1 - 0.5) / 0.07) ** 2) * 0.8), **o))

    def bart(n, L, innen, mundloch, ziel, weit=4.6, hi=(22, 8, 24), lo=(-22, -25, -8), **o):
        f = bretter(L)

        def g(P):
            d = f(P).min(0)
            if innen:
                d = np.minimum(innen(P), d)
            return np.maximum(d, -mundloch(P)) if mundloch else d
        S.append(stueck('bart', g, lo, hi, 0.32, ziel, holz(C_HAAR, (0.0, 1, 0), hell='#e8923f', seed=34, stark=0.5, fleck=fugen(f)), schnitt=dict(weit=weit, knick=1.3, tief=0.8, seed=12), rand=0.6, netz=f'bart_{n}', welt=f'bart_{n}', dicht=0.62, **haar_, **o))

    def faecher(winkel, r1, r2, y1, y2, breit, dick, seed, spitz=None):
        z, B = np.random.default_rng(seed), []
        for w in np.radians(winkel):
            c, s = np.cos(w), np.sin(w)
            B.append((V(s * (r1 + 1.6), y1 + 4.6 * abs(s) ** 2 - 1.8 * c, 0.6 + c * (r1 + 1.0)), V(s * (r2 + 1.4 * c) * 0.92, y2 - 3.6 * c + z.uniform(-0.8, 0.8), 1.6 + c * (r2 + 1.4 * c)), breit, spitz or breit + 0.6 + 0.3 * c, dick + z.uniform(-0.35, 0.35)))
        return B
    bart('bretter', faecher(np.linspace(-96, 96, 11), 10.6, 15.0, -4.6, -13.2, 3.0, 2.7, 11), lambda P: ei(P, (0, -7.5, 4.0), (12.0, 7.4, 10.5)), lambda P: kasten(P, (0.0, -6.6, 15.0), (5.2, 2.5, 5.6), r=2.2), 900)
    mund('mund', -6.6)
    bart('kurz', faecher(np.linspace(-98, 98, 12), 10.4, 11.6, -4.4, -9.2, 2.7, 1.9, 5), lambda P: ei(P, (0, -7.0, 3.4), (11.6, 5.6, 9.4)), lambda P: kasten(P, (0.0, -7.1, 15.0), (4.4, 1.9, 5.6), r=1.8), 760, weit=3.8)
    mund('mund_klein', -7.0, 0.82)
    # Backenbart: von den Schläfen bis zu den Mundwinkeln, das Kinn bleibt frei
    bart('backen', faecher([s * w for s in (-1, 1) for w in (46, 62, 78, 95)], 10.5, 13.6, -3.6, -10.4, 2.8, 2.6, 21), None, None, 420, weit=3.8)
    # Spitzbart: nur am Kinn, unten läuft er zusammen
    bart('spitz', [(V(s * 4.4, -8.7 - 0.5 * (1 - abs(s)), 11.6 - 1.6 * abs(s)), V(s * 1.7, -19.5 + 3.4 * abs(s), 16.2 - 0.8 * abs(s)), 1.75, 0.9, 1.9) for s in (-1, -0.5, 0, 0.5, 1)], lambda P: ei(P, (0, -10.2, 9.4), (4.6, 2.6, 3.0)), None, 300, weit=2.8, hi=(8, -4, 20), lo=(-8, -23, 3))

    # Geflochten: ein kurzer Bart, daran ein Zopf oder zwei, mit Ringen
    bart('grund', faecher(np.linspace(-98, 98, 12), 10.4, 12.2, -4.4, -9.8, 2.7, 2.1, 7), lambda P: ei(P, (0, -7.2, 3.6), (11.7, 6.0, 10.2)), lambda P: kasten(P, (0.0, -6.6, 15.0), (5.0, 2.3, 5.6), r=2.0), 760, weit=4.0)

    def zopf(n, M, r, l, ziel, paar):
        q, o = spiegelbild if paar else (lambda P: P), dict(netz=f'bart_{n}', welt=f'bart_{n}')
        G, e = geflecht(M[:l + 1], r), M[l] - M[l - 1]
        lo, hi = kasten_um(M, rand=5)
        if paar:
            lo = lo * V(0, 1, 1) - hi * V(1, 0, 0)
        spiegel = dict(spiegel=paar)
        S.append(stueck('zopf', lambda P: G(q(P)).min(0), lo, hi, 0.22, ziel, holz(C_HAAR, (0, 1, -0.4), hell='#e8923f', seed=38, stark=0.5, fleck=fugen(lambda P: G(q(P)), 0.55, 0.75)), schnitt=dict(weit=2.0, knick=1.1, tief=0.25, seed=4, **spiegel), dicht=0.75, rand=0.5, fase=0.25, **o, **haar_))
        S.append(stueck('ring', lambda P: zylinder(q(P), M[l] - e * 0.12, M[l] + (M[l + 1] - M[l]) * 0.30, r[1] * 0.93, 0.4), lo, hi, 0.2, 90 * (1 + paar), holz(MESSING, (1, 0, 0), hell='#ecd08a', seed=39), schnitt=dict(weit=1.8, knick=1.3, tief=0.25, **spiegel), dicht=1.0, rand=0.35, fase=0.2, **o, **lage))
        S.append(stueck('quaste', lambda P: glied(q(P), M[l], M[l + 1] + (M[l + 1] - M[l]) * 0.25, (0, 0.2, 1), (r[1] * 0.6, r[1] * 0.55), (r[1] * 0.85, r[1] * 0.63), 0.5, hinten=False, vorne=False), lo, hi, 0.2, 70 * (1 + paar), holz(C_HAAR, (0, 1, 0), hell='#e8923f', seed=40, stark=0.5), schnitt=dict(weit=2.2, knick=1.2, tief=0.4, **spiegel), dicht=0.75, rand=0.5, fase=0.25, **o, **haar_))
    zopf('zopf', kurve([(0, -10.5, 13.5), (0, -14.0, 18.0), (0, -19.5, 22.6), (0, -26.0, 25.4), (0, -31.0, 26.0)], 7), (3.6, 2.7), 5, 420, False)
    zopf('gabel', kurve([(4.4, -10.0, 12.6), (5.8, -14.2, 16.6), (7.2, -19.4, 19.6), (7.8, -25.0, 21.2)], 6), (2.9, 2.2), 4, 620, True)
    return S


def geflecht(M, r, aus=None):
    """Zopf entlang der Linie M: runde Strähnen, die abwechselnd von links und rechts zur Mitte laufen. r: Breite oben und unten. aus: je Glied die Richtung, aus der man daraufschaut, sonst von vorn. Gibt den Abstand zu jeder"""
    M = np.asarray(M, float)
    n = len(M) - 1

    def f(P):
        D = []
        for i in range(n):
            a, b = M[i], M[i + 1]
            u, w = einheit(b - a), misch(r[0], r[1], i / max(n - 1, 1))
            s = einheit(np.cross(u, V(0, 0, 1) if aus is None else aus[i]))
            l, vor = np.linalg.norm(b - a), np.cross(s, u)
            for v in (-1, 1):
                h = 0.5 * (v > 0)
                p, m, q = a + s * v * w * 0.52 + u * l * (h - 0.12), a + s * v * w * 0.60 + u * l * (h + 0.38) + vor * 0.25, a - s * v * w * 0.16 + u * l * (h + 0.98)
                D.append(smin(kapsel(P, p, m, w * 0.40, w * 0.52), kapsel(P, m, q, w * 0.52, w * 0.34), 0.5))
        return np.stack(D)
    return f


# ------------------------------------------------------------------ Haare
def haube(P, ansatz, dick=0.9):
    """Unter den Scheiten: der Kopf etwas dicker, so weit, wie Haar wächst. ansatz: Punkte (Grad ab vorn, Höhe)"""
    w = np.degrees(np.abs(np.arctan2(P[:, 0], P[:, 2] + 1.5)))
    d = smax(smin(ei(P, (0, 4.6, -1.5), (11.6, 11.6, 12.4)), kasten(P, (0, -3, 0.0), (11.0, 8.5, 9.8), r=3.5), 3.0), P[:, 1] - 15.2, 2.0) - dick
    return smax(d, linie(w, *ansatz) - P[:, 1], 0.5)


def auf_kopf(v, dazu=0.0):
    """Ein Punkt, von der Mitte aus auf die Rundung des Kopfs geschoben"""
    M = V(0, 4.6, -1.5)
    q = v - M
    return M + q / np.linalg.norm(q / (V(11.6, 11.6, 12.4) + dazu))


def scheite(L, r=0.9, je=2):
    """Scheite aus Haar: (Anfang, Ende, halbe Breite am Anfang und Ende, Dicke, Richtung vom Kopf weg). Immer je bilden zusammen eines, das sich um den Kopf legt. Gibt den Abstand zu jedem"""
    def f(P):
        D = np.stack([balken(P, a, b, (wa, di), (wb, di * 0.6), aus, r, (0.8, 0), 0.4) for a, b, wa, wb, di, aus in L])
        return D.reshape(-1, je, len(P)).min(1)
    return f


def haare():
    lage = dict(lage=(np.eye(3), KOPF), knochen='kopf')
    haar_ = dict(platz=HAAR, grund=C_HAAR, treu=0.45, **lage)
    S = []
    rund = lambda w, y, r=(12.0, 12.8): V(np.sin(w) * r[0], y, -1.5 + np.cos(w) * r[1])

    def haar(n, f, ziel, weit=3.8, lo=(-24, -16, -26), hi=(24, 26, 20), px=0.32, teile=None, **o):
        S.append(stueck('haar', f, lo, hi, px, ziel, holz('#a84c1a', (0.2, 1, 0.3), hell='#e58c40', seed=36, stark=0.5, fleck=teile and fugen(teile)), schnitt=dict(weit=weit, knick=1.2, tief=0.6, seed=4), rand=0.5, netz=f'haar_{n}', welt=f'haar_{n}', **{**haar_, 'dicht': 0.58, **o}))

    # Kranz: kurze Scheite von den Schläfen nach hinten, oben kahl
    K_ = []
    for s in (-1, 1):
        for w, y, l, ab in ((74, 7.6, 7.0, 3.4), (100, 8.0, 8.0, 4.6), (100, 3.2, 6.5, 4.4), (128, 6.6, 7.5, 4.0), (128, 0.8, 6.5, 3.8), (156, 6.6, 7.0, 3.0), (156, 0.4, 6.5, 2.8), (180, 3.4, 7.0, 2.4)):
            t = np.radians(w)
            a, r_ = V(s * np.sin(t) * 10.8, y, -1.5 + np.cos(t) * 11.4), V(s * np.sin(t), 0, np.cos(t))
            K_.append((a, a + r_ * ab + V(s * np.sin(t + 1.2), 0, np.cos(t + 1.2)) * l * 0.55 + V(0, -l * 0.35, 0), 3.1, 1.0, 2.0, einheit(a * V(1, 0, 1))))

    def kranz(P):
        d = np.full(len(P), 1e9)
        for a, b, wa, wb, di, aus in K_:
            d = np.minimum(d, balken(P, a, b, (wa, di), (wb, di * 0.5), aus, 0.9, (2.0, 0), 0.4))
        return d
    haar('kranz', kranz, 460, 3.6, hi=(24, 15, 12))

    # Topf: Scheite vom Wirbel ringsum, vorn kurz
    def topf(ende, zahl, breit, seed, r=(12.9, 13.7), auf=0.0, vorn=0.0):
        z, L = np.random.default_rng(seed), []
        for i in range(zahl):
            w = (i + 0.5) / zahl * TAU
            g = abs((np.degrees(w) + 180) % 360 - 180)
            aus, y = V(np.sin(w), 0, np.cos(w)), float(linie(np.array([g]), *ende)[0]) + z.uniform(-0.7, 0.7)
            k = V(np.sin(w) * 2.4, 17.2, np.cos(w) * 2.6 - 2.5)
            m = rund(w + z.uniform(-0.03, 0.03), 12.6 + z.uniform(-0.4, 0.4), (10.2 + auf, 11.2 + auf + vorn * (g < 60)))
            e = rund(w + 0.05, y, (r[0] + z.uniform(-0.2, 0.9), r[1] + z.uniform(-0.2, 0.9) + vorn * (g < 60)))
            L += [(k, m, breit * 0.55, breit, 1.7, einheit(aus * 0.4 + V(0, 1, 0))), (m + V(0, 0.6, 0), e, breit, breit * 1.06, 1.6, einheit(aus + V(0, 0.35, 0)))]
        return L
    T = topf(((0, 9.4), (45, 9.0), (70, 6.2), (95, 4.6), (125, -0.5), (180, -3.5)), 13, 3.3, 3)
    a = ((0, 11.0), (50, 10.6), (75, 8.0), (100, 6.0), (130, 0.5), (180, -2.5))
    haar('topf', lambda P, f=scheite(T), a=a: np.minimum(haube(P, a), f(P).min(0)), 640, teile=scheite(T))

    # halblang: Bretter bis zum Kinn, in der Mitte gescheitelt
    T = topf(((0, 9.6), (26, 9.2), (46, 2.0), (60, -7.5), (95, -9.0), (180, -9.6)), 14, 3.2, 8, (13.4, 14.2), 0.6)
    a = ((0, 11.0), (45, 10.4), (62, 4.0), (75, -6.0), (180, -8.0))
    haar('halblang', lambda P, f=scheite(T, 1.0), a=a: np.minimum(haube(P, a, 1.3), f(P).min(0)), 820, 4.4, teile=scheite(T, 1.0))

    # Dutt: alles nach oben gekämmt, ein Knoten mit einem Holzstab
    L, O = [], V(0, 16.8, -6.5)
    for i, w in enumerate(np.radians(np.arange(0, 360, 30) + 15)):
        g = abs((np.degrees(w) + 180) % 360 - 180)
        y = float(linie(np.array([g]), (0, 10.2), (45, 9.6), (75, 6.0), (100, 3.4), (140, -1.5), (180, -3.0))[0])
        p, aus = rund(w, y, (11.7, 12.4)), V(np.sin(w), 0, np.cos(w))
        m = rund(w, 11.8, (11.2, 11.9)) if g > 60 else rund(w, 13.6, (10.0, 10.6))
        L += [(p, m, 3.1, 2.9, 1.5, einheit(aus + V(0, 0.2, 0))), (m - einheit(O - m) * 0.4, O + aus * 2.0, 2.9, 1.6, 1.6, einheit(aus * 0.6 + V(0, 1, 0)))]
    B = V(0, 20.8, -7.6)

    def dutt(P):
        q = P - B
        w = np.arctan2(q[:, 2], q[:, 0])
        return ei(P, B, (6.4, 5.4, 6.2)) + 0.55 * np.abs(np.sin(1.5 * w + q[:, 1] * 0.55)) ** 0.7
    a = ((0, 11.0), (45, 10.4), (75, 7.0), (100, 4.6), (140, -0.6), (180, -2.0))
    haar('dutt', lambda P, f=scheite(L), a=a: np.minimum(np.minimum(haube(P, a), f(P).min(0)), dutt(P)), 760, 3.7, hi=(24, 29, 20), teile=scheite(L))
    stab = lambda P: glied(P, V(-9.6, 23.4, -5.2), V(9.4, 19.2, -9.6), (0, 1, 0), (0.75, 0.75), (0.45, 0.45), 0.3, hinten=False)
    S.append(stueck('stab', stab, (-12, 16, -13), (12, 26, -2), 0.2, 50, holz('#a8763f', (1, -0.2, -0.2), hell='#e2bd84', seed=41), schnitt=dict(weit=2.0, knick=1.2, tief=0.2), rand=0.3, fase=0.15, netz='haar_dutt', welt='haar_dutt', **lage))

    # Zöpfe: Scheitel in der Mitte, zwei Zöpfe über die Schultern nach vorn. Sie hängen an eigenen Gelenken
    L = []
    for s in (-1, 1):
        for i, (z0, w, y) in enumerate(((8.6, 34, 9.0), (4.6, 64, 5.6), (0.2, 90, 2.4), (-4.6, 118, 0.2), (-9.0, 150, -0.6))):
            w = np.radians(w)
            k, m, e = V(s * 0.9, 16.6 - 0.02 * z0 * z0, z0 - 1.0), rund(s * w, 11.6, (11.4, 11.8)), rund(s * (w * 0.75 + np.radians(92) * 0.25), y, (12.6, 13.0))
            L += [(k, m, 2.6, 3.0, 1.6, einheit(V(s * 0.5, 1, 0))), (m + V(0, 0.5, 0), e, 3.0, 2.5, 1.6, einheit(V(s * np.sin(w), 0.3, np.cos(w))))]
    a = ((0, 11.0), (45, 10.0), (75, 6.4), (100, 3.0), (140, -0.6), (180, -2.0))
    haar('zoepfe', lambda P, f=scheite(L), a=a: np.minimum(haube(P, a), f(P).min(0)), 720, teile=scheite(L))
    for s, n in ((1, 'zopfL'), (-1, 'zopfR')):
        M = kurve([(s * 12.6, -1, 1), (s * 14.2, -6, 6.5), (s * 14.0, -13, 12), (s * 12.6, -21, 17.0), (s * 11.6, -27, 19.6)], 8)
        o = dict(netz='haar_zoepfe', welt='haar_zoepfe', **{**haar_, 'knochen': n})
        S.append(stueck('flechte', lambda P, f=geflecht(M[:7], (3.5, 2.8)): f(P).min(0), *kasten_um(M, rand=7), 0.24, 440, holz(C_HAAR, (0, 1, -0.4), hell='#e8923f', seed=38, stark=0.5, fleck=fugen(geflecht(M[:7], (3.5, 2.8)), 0.55, 0.75)), schnitt=dict(weit=2.0, knick=1.1, tief=0.25, seed=4), dicht=0.8, rand=0.5, fase=0.25, **o))
        S.append(stueck('ring', lambda P, M=M: zylinder(P, M[6] - (M[6] - M[5]) * 0.1, M[6] + (M[7] - M[6]) * 0.35, 2.4, 0.4), *kasten_um(M[6], rand=5), 0.2, 80, holz(C_TUCH, (1, 0, 0), hell='#e6b98a', roh=True, seed=39), schnitt=dict(weit=1.8, knick=1.3, tief=0.25), rand=0.35, fase=0.2, **{**o, 'platz': SCHAL, 'grund': C_TUCH}))
        S.append(stueck('quaste', lambda P, M=M: glied(P, M[6], M[7] + (M[7] - M[6]) * 0.3, (0, 0.2, 1), (1.6, 1.5), (2.2, 1.7), 0.5, hinten=False, vorne=False), *kasten_um(M[6], M[7], rand=5), 0.2, 60, holz(C_HAAR, (0, 1, 0), hell='#e8923f', seed=40, stark=0.5), schnitt=dict(weit=2.2, knick=1.2, tief=0.4), rand=0.5, fase=0.25, **o))

    # Offen: in der Mitte gescheitelt, in Wellen bis über das Halstuch
    L = []
    for s in (-1, 1):
        for i, w in enumerate((50, 74, 99, 125, 151, 177)):
            w, aus = np.radians(w), V(s * np.sin(np.radians(w)), 0, np.cos(np.radians(w)))
            v, aussen = i % 2, 0.9 * (i == 0)
            X = [V(s * 1.0, 16.4, 6.0 - 2.4 * i), rund(s * w, 11.2 - 2.4 * v, (12.2 + aussen + 0.4 * v, 12.7 + aussen + 0.4 * v)), rund(s * w, -0.6 + 3.8 * v, (13.4 + aussen / 2, 13.9 + aussen / 2)), rund(s * (w + 0.07), -8.2 + 3.0 * v, (13.2 + 0.3 * v, 13.8 + 0.3 * v)), rund(s * (w - 0.04), -14.2 - (0.4, 2.4, 0.9, 2.0, 0.2, 1.5)[i], (16.2, 16.6))]
            for j, (x, y, wa, wb, di) in enumerate(zip(X, X[1:], (2.2, 3.3, 3.5, 3.4), (3.3, 3.5, 3.4, 1.9), (1.6, 1.7, 1.8, 1.9))):
                L.append((x + V(0, 0.5 * (j > 0), 0), y, wa, wb, di, einheit(aus + V(0, (1.6, 0.35, 0.1, 0.5)[j], 0))))
    a = ((0, 11.0), (45, 10.4), (62, 4.0), (75, -6.0), (180, -8.0))
    haar('offen', lambda P, f=scheite(L, 1.0, 4), a=a: np.minimum(haube(P, a, 1.2), f(P).min(0)), 1000, 4.2, teile=scheite(L, 1.0, 4), lo=(-24, -21, -26))

    # Pferdeschwanz: straff nach hinten gekämmt, ein Band, dann fällt er im Bogen
    L, O = [], V(0, 9.0, -13.4)
    for w0 in (14, 40, 66, 94, 123, 151):
        for s in (-1, 1):
            y = float(linie(np.array([w0]), (0, 10.6), (45, 9.8), (75, 6.4), (100, 3.4), (140, -1.0), (180, -2.5))[0])
            p_ = rund(np.radians(w0) * s, y, (11.8, 12.4))
            X = [p_, auf_kopf(misch(p_, O, 0.36) + V(0, 3.0 * (w0 < 60), 0), 0.8), auf_kopf(misch(p_, O, 0.72) + V(0, 2.0 * (w0 < 60), 0), 0.9), O + V(s * 0.9, 0, 0)]
            for x, y_, wa, wb in zip(X, X[1:], (3.0, 3.2, 2.7), (3.2, 2.7, 1.3)):
                L.append((x, y_, wa, wb, 1.5, einheit((x + y_) / 2 - V(0, 4.6, -1.5))))
    a = ((0, 11.4), (45, 10.6), (75, 7.2), (100, 4.4), (140, 0.0), (180, -1.4))
    haar('schwanz', lambda P, f=scheite(L, 0.9, 3), a=a: np.minimum(haube(P, a), f(P).min(0)), 700, 3.6, teile=scheite(L, 0.9, 3))
    M = kurve([(0, 9.2, -14.4), (0, 11.8, -18.6), (0, 7.6, -22.4), (0, -1.6, -22.6), (0, -11.5, -18.8)], 7)

    Z, breit = einheit(np.stack([np.gradient(M[:7, i]) for i in range(3)], 1)), (0.40, 0.85, 1.05, 1.05, 0.95, 0.80, 0.70)
    aussen, L = einheit(np.stack([Z[:, 0], Z[:, 2], -Z[:, 1]], 1)), []
    for x, hoch, ende in ((-2.5, -0.5, 0.35), (2.5, -0.4, 0.75), (-1.15, 0.7, 0.95), (1.2, 0.8, 0.55), (0.0, -1.3, 1.0)):
        X = [M[i] + V(x * breit[i], 0, 0) + aussen[i] * hoch * breit[i] for i in range(7)]
        X[6] = misch(X[5], X[6], ende)
        for i in range(6):
            L.append((X[i], X[i + 1], 1.65 * breit[i], 1.65 * breit[i + 1] * (0.8 if i == 5 else 1), 1.9 * breit[i] ** 0.5, einheit(aussen[i] + V(0.22 * np.sign(x), 0, 0))))
    schweif = scheite(L, 0.8, 6)
    o = dict(netz='haar_schwanz', welt='haar_schwanz')
    S.append(stueck('schweif', lambda P: schweif(P).min(0), *kasten_um(M, rand=7), 0.28, 420, holz(C_HAAR, (0, 1, 0.1), hell='#e8923f', seed=38, stark=0.5, fleck=fugen(schweif, 0.7, 0.7)), schnitt=dict(weit=3.2, knick=1.2, tief=0.5, seed=4), rand=0.5, fase=0.25, **o, **{**haar_, 'dicht': 0.62}))
    S.append(stueck('ring', lambda P: zylinder(P, V(0, 8.7, -13.2), V(0, 10.2, -15.6), 3.0, 0.5), (-5, 3, -20), (5, 15, -9), 0.2, 100, holz(C_TUCH, (1, 0, 0), hell='#e6b98a', roh=True, seed=39), schnitt=dict(weit=1.8, knick=1.3, tief=0.25), rand=0.35, fase=0.2, **o, **{**haar_, 'platz': SCHAL, 'grund': C_TUCH, 'treu': 1.0}))

    # Flechtkranz: glatt gescheitelt, darum ein dicker Zopf wie eine Krone
    W, L = np.linspace(0, TAU, 17), []
    M = np.array([auf_kopf(V(np.sin(w) * 9, 8.0 + 4.4 * np.cos(w), -1.5 + np.cos(w) * 9), 1.3) for w in W])
    A = np.array([einheit((M[i] + M[i + 1]) / 2 - V(0, 2.0, -1.5)) for i in range(16)])
    for s in (-1, 1):
        for i, w in enumerate((26, 58, 90, 122, 156)):
            e = auf_kopf(V(s * np.sin(np.radians(w)) * 9, 7.6 + 4.4 * np.cos(np.radians(w)), -1.5 + np.cos(np.radians(w)) * 9), 0.6)
            k = V(s * 0.9, 16.2, 6.4 - 3.2 * i)
            m = auf_kopf(misch(k, e, 0.5) + V(0, 1, 0), 0.9)
            L += [(k, m, 2.3, 3.0, 1.4, einheit(V(s * 0.4, 1, 0))), (m, e, 3.0, 3.0, 1.4, einheit(e - V(0, 4.6, -1.5)))]
    a = ((0, 11.2), (45, 10.0), (75, 6.6), (100, 3.4), (140, 0.2), (180, -1.0))
    zopf_, unter = geflecht(M, (2.75, 2.75), A), scheite(L, 0.8)
    haar('flecht', lambda P, a=a: np.minimum(np.minimum(haube(P, a), unter(P).min(0)), zopf_(P).min(0)), 1250, 2.4, px=0.28, teile=lambda P: np.concatenate([unter(P), zopf_(P)]))

    # Kamm: die Seiten kahl, in der Mitte stehen die Scheite auf
    L = []
    for g in np.linspace(42, 206, 11):
        c, s = np.cos(np.radians(g)), np.sin(np.radians(g))
        n = einheit(V(0, s / 11.6, c / 12.4))
        p_, h = V(0, min(4.6 + 11.6 * s, 15.0), -1.5 + 12.4 * c), float(linie(np.array([g]), (42, 3.6), (80, 6.2), (125, 6.4), (206, 3.0))[0])
        L.append((p_ - n * 1.5, p_ + n * h + V(0, c, -s) * h * 0.5, 2.5, 1.2, 2.5, V(0, c, -s)))

    def kamm(P, L=L):
        return np.stack([balken(P, x, y, (wa, di), (wb, di * 0.6), aus, 0.8, (0, 0), 0.5) for x, y, wa, wb, di, aus in L])
    haar('kamm', lambda P: np.minimum(kamm(P).min(0), smax(haube(P, ((0, 12.0), (60, 12.0), (120, -5.0), (180, -5.0)), 1.0), np.abs(P[:, 0]) - 3.1, 0.5)), 420, 3.2, lo=(-7, -9, -24), hi=(7, 26, 16), teile=kamm)
    return S


# ------------------------------------------------------------------ Schreiben
def figur():
    S = rumpf() + bein() + arm() + hand() + kopf() + baerte() + haare()
    # Was immer in einem anderen Klotz steckt, braucht weder Dreiecke noch Platz auf den Bildern
    G = {}
    for s in S:
        G.setdefault(s.name, []).append(s)
    if not PLANT():
        h, w = G['hemd'][0], G['weste'][0]
        d = w.form((h.W - w.t) @ w.R)
        h.P[(d > -0.1) & (d < 0.8) & (h.W[:, 2] < -3)] += V(0, -0.5, 1.2) @ h.R
    in_ = lambda n, *m, tief=0.4: [s.ohne([x for y in m for x in G[y]], tief) for s in G[n]]
    in_('hemd', 'weste'), in_('huefte', 'weste', 'guertel'), in_('weste', 'huefte', 'halstuch'), in_('guertel', 'huefte', 'weste', tief=0.25), in_('halstuch', 'weste', 'hals', 'hemd'), in_('hals', 'halstuch', 'hemd', 'weste')
    in_('knebel', 'weste', tief=0.2), in_('schnalle', 'guertel', tief=0.2), in_('wade', 'aufschlag'), in_('aermel', 'rolle'), in_('sohle', 'stiefel'), in_('stiefel', 'sohle'), in_('teller', 'zapfen'), in_('zapfen', 'teller', 'band', tief=0.25), in_('band', 'zapfen', tief=0.2), in_('knoten', 'band', tief=0.15)
    # Es gibt zwei Köpfe. Was auf beide passt, verliert nur, was in beiden steckt
    beide = [type('Beide', (), dict(t=x.t, R=x.R, form=staticmethod(lambda P: np.maximum(schaedel(P), schaedel_schmal(P))))) for x in G['kopf'][:1]]
    for n in ('nase', 'backen', 'brauen', 'lippen', 'kinn'):
        for s in G[n]:
            s.ohne(G['kopf'][1:2] if s.netz in ('gesicht2', 'gesicht3', 'kinn1') else G['kopf'][:1])
    for n in ('ohren', 'haar', 'mund', 'schnauz', 'bart', 'zaehne'):
        for s in G[n]:
            s.ohne(beide)
    for s in G['mund'] + G['zaehne']:      # Die Zähne stecken oben im Schnauz, der Mund im Bart
        s.ohne([x for x in G['schnauz'] if x.netz == s.netz.replace('mund', 'schnauz')])
    G['wade'][0].ohne(lambda W: W[:, 1] > KNIE[1] + 1.5)      # rund um das Knie steckt sie immer im Oberschenkel
    G['schenkel'][0].ohne([x for x in G['huefte']], 0.6)
    return S


def armknochen():
    """Knochen eines Arms im eigenen Raum. Beugung in Grad, Richtung und Rücken in Ruhe, Länge und Dicke in Metern"""
    r = lambda v: [round(float(x), 5) for x in v]
    aus = [{'n': 'oberarm', 'e': None, 'o': r((0, 0, (OBERARM + UNTERARM) * MASS))}, {'n': 'unterarm', 'e': 'oberarm', 'o': r((0, 0, UNTERARM * MASS))}, {'n': 'hand', 'e': 'unterarm', 'o': [0, 0, 0]}]
    for f in fingerknochen():
        aus.append({'n': f['n'], 'e': f"{f['n'][:-1]}{f['i']}" if f['i'] else 'hand', 'o': r(f['o'] * HANDMASS), 'b': f['b'], 'd': r(f['d']), 'u': r(f['u']), 'l': round(f['l'] * HANDMASS, 5), 'r': r((f['h0'][1] * HANDMASS, f['h1'][1] * HANDMASS))})
    return aus


def schreibe(S, seiten, pfad):
    figknochen = [{'n': n, 'e': e, 'o': [round(float(x) * MASS, 5) for x in o]} for n, e, o in KNOCHEN]
    skelette = {'figur': figknochen, 'arm': armknochen()}
    nummer = {k: {b['n']: i for i, b in enumerate(v)} for k, v in skelette.items()}
    netze = {}
    for s in S:
        netze.setdefault(s.netz, []).append(s)
    liste, daten, o = [], [], 0
    auf4 = lambda b: b + b'\0' * (-len(b) % 4)
    for name, L in netze.items():
        skel = 'arm' if L[0].raum == 'eigen' else 'figur'
        mass = HANDMASS if name == 'hand' else MASS
        teile = []
        for s in L:
            EN, _ = ecknormalen(s)
            P, N = (s.P, EN) if s.raum == 'eigen' else (s.W, EN @ s.R.T)
            w = s.knochen(s.P if s.name in ('stiefel', 'sohle') else s.W) if callable(s.knochen) else {s.knochen: np.ones(len(s.P))}
            W = np.zeros((len(s.P), len(skelette[skel])))
            for k, v in w.items():
                W[:, nummer[skel][k]] = v
            i = np.argsort(-W, 1, kind='stable')[:, :4]
            g = np.take_along_axis(W, i, 1)
            g = np.floor(g / g.sum(1, keepdims=True) * 255 + 0.5)
            g[:, 0] += 255 - g.sum(1)
            i = np.where(g > 0, i, 0)
            t = s.T.reshape(-1)
            n = len(t)
            teile.append((P[t] * mass, N.reshape(-1, 3), s.uv.reshape(-1, 2) / 512, np.repeat(s.seite, 3), np.full(n, s.platz), i[t], g[t], np.full(n, 255.0 if s.platz else 127.5)))
        P, N, uv, seite, platz, K_, G, T_ = [np.concatenate([t[i] for t in teile]) for i in range(8)]
        lo, m = P.min(0), np.maximum(np.ptp(P, 0), 1e-6)
        s = np.concatenate([np.round((P - lo) / m * 65535), np.round(N * 127), np.round(uv * 32767), seite[:, None], platz[:, None], K_, G], 1).astype(np.int64)
        _, erst, inv = np.unique(s, axis=0, return_index=True, return_inverse=True)
        folge = np.argsort(np.argsort(erst))
        T = folge[inv.reshape(-1)].reshape(-1, 3)
        e = np.sort(erst)
        T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
        P, N, uv, seite, platz, K_, G, T_ = [a[e] for a in (P, N, uv, seite, platz, K_, G, T_)]
        assert len(P) < 65536, name
        b = b''.join(auf4(a.tobytes()) for a in (
            np.round((P - lo) / m * 65535).astype('<u2'), np.round(np.clip(N, -1, 1) * 127).astype('i1'), np.full(len(P), 255, 'u1'), np.round(np.clip(uv, 0, 1) * 32767).astype('<i2'), np.repeat(np.round(T_).astype('u1')[:, None], 3, 1),
            seite.astype('u1'), np.zeros(len(P), 'u1'), T.astype('<u2'), platz.astype('u1'), K_.astype('u1'), G.astype('u1')))
        liste.append({'n': name, 's': skel, 'e': len(P), 'i': int(T.size), 'o': o, 'min': [round(float(x), 5) for x in lo], 'mass': [round(float(x), 5) for x in m]})
        daten.append(b)
        o += len(b)
    r = lambda v: [round(float(x) * MASS, 5) for x in v]
    kopf_ = {'stoffe': [f'figur{i}' for i in range(seiten)], 'uv': 32767, 'gross': MASS / HANDMASS, 'orte': {'gelenk': r(SCHULTER), 'auge': r(KOPF + V(0, 2.6, 10.5)), 'mund': r(KOPF + V(0, -6.6, 15.5)), 'lidweg': round(LIDWEG * MASS, 5)}, 'skelette': skelette, 'netze': liste}
    kopf_ = json.dumps(kopf_, separators=(',', ':')).encode()
    kopf_ += b' ' * (-len(kopf_) % 4)
    with open(pfad, 'wb') as f:
        f.write(b'SKL1' + struct.pack('<I', len(kopf_)) + kopf_ + b''.join(daten))
    for n in liste:
        print(f"  {n['n']:14s} {n['i'] // 3:5d} Dreiecke {n['e']:5d} Ecken")
    sag(f'leute.bin {(8 + len(kopf_) + o) / 1024:.0f} KB')


if __name__ == '__main__':
    S = baue(figur)
    welten = {}
    grund = [s for s in S if s.welt == '']
    for w in dict.fromkeys(s.welt for s in S):
        dazu = [s for s in S if s.welt == w or w in s.wirft]
        welten[w] = Umgebung(dazu, 0.25, (0.5, 1.2, 2.8)) if w == 'hand' else Umgebung(grund if w == '' else grund + dazu)
    sag('Umgebungen')
    bilder = backe(S, welten, DICHTE)
    speichere(bilder, ZIEL)
    schreibe(S, len(bilder), os.path.join(ZIEL, 'leute.bin'))
