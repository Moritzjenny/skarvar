# Die eigenen Hände und das Skelett. Baut web/kunst/leute.bin und die Bilder kachel-figur<n>.webp. Die Leute, die man von aussen sieht, kommen aus Meshy: siehe kunst/meshy.py, danach neu rechnen.
#
#   python kunst/leute.py           alles bauen und schreiben. Was sich nicht geändert hat, kommt aus dem Lager
#   FEIN=2 python kunst/leute.py    grob und schnell, zum Ausprobieren
#
# Entworfen in Zentimetern. Die Hände sind im Spiel so gross wie entworfen (HANDMASS), das Skelett gehört zu einer 138 cm hohen Figur und wird 1,25-mal so gross (MASS).
# Arm und Hand liegen in ihrem eigenen Raum: Handgelenk im Ursprung, Finger nach −z, Handrücken nach +y, Daumen nach −x (rechte Hand). Links ist gespiegelt.
#
# Datei leute.bin: «SKL1», Uint32 Länge der Liste, Liste (JSON), dann je Netz, jeder Block auf ein Vielfaches von 4 aufgefüllt:
#   Uint16×3 Ort (min + Wert/65535 × mass) · Int8×3 Normale · Uint8 Schatten · Int16×2 UV (Wert/32767) · Uint8×3 Ton (Wert/255 × 2) · Uint8 Seite · Uint8 Stoff (ART) · Uint16 Dreiecke
#   · Uint8 Farbplatz (0 fest, 1 Haut, 2 Haar, 3 Halstuch, 4 Kittel: damit wird der Ton malgenommen) · Uint8×4 Knochen · Uint8×4 Gewicht (zusammen 255)
import struct

from schnitzen import *

HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.environ.get('SKARVAR_ZIEL') or os.path.join(HIER, '..', 'web', 'kunst')
MASS, HANDMASS = 0.0125, 0.01
DICHTE = 8.33      # Bildpunkte je cm am Entwurf
HAUT, SCHAL = 1, 3
C_HAUT, C_TUCH = '#c98a63', '#b23a26'      # die Farben, für die gemalt wurde

# ------------------------------------------------------------------ Gelenke der ganzen Figur (links; rechts gespiegelt)
HUEFTE, KNIE, FUSS, ZEHEN = V(8.6, 63, 0), V(9.6, 35, 1.2), V(10.2, 9.0, -1.5), V(11.4, 2.8, 7.6)
OBERARM, UNTERARM = 22.5, 19.5
KNOCHEN = [('huefte', None, (0, 66, -0.5)), ('ruecken', 'huefte', (0, 75, -1)), ('brust', 'ruecken', (0, 87, -1)), ('hals', 'brust', (0, 105, -1.8)), ('kopf', 'hals', (0, 112, -1)),
           ('schulterL', 'brust', (4, 98, 0)), ('schulterR', 'brust', (-4, 98, 0)),
           ('beinL', 'huefte', HUEFTE), ('knieL', 'beinL', KNIE), ('fussL', 'knieL', FUSS), ('zehenL', 'fussL', ZEHEN),
           ('beinR', 'huefte', HUEFTE * V(-1, 1, 1)), ('knieR', 'beinR', KNIE * V(-1, 1, 1)), ('fussR', 'knieR', FUSS * V(-1, 1, 1)), ('zehenR', 'fussR', ZEHEN * V(-1, 1, 1))]


# ------------------------------------------------------------------ Malen
def pinsel(P, r, breit=1.3, lang=5.0, seed=0):
    """Weiche Pinselstriche entlang r: 0…1"""
    q = P @ rahmen(r).T
    return 0.6 * wolke(q, (breit, breit, lang), seed, 2) + 0.4 * wolke(q, (breit * 3.2, breit * 3.2, lang * 1.6), seed + 5, 2)


def gemalt(grund, r=(0, 1, 0), hell=None, dunkel=None, stark=0.30, kante=0.45, seed=0, breit=1.3, lang=5.0, je=0.10, fleck=None, relief=0.02, glanz=0.35, faden=0.0, treu_=False):
    """Wie mit breitem Pinsel gemalt: Jede Fläche hat ihren eigenen Ton, Striche laufen entlang r, vorstehende Kanten sind heller. faden: so deutlich sieht man das Gewebe"""
    g = farbe(grund)
    h = farbe(hell) if hell is not None else np.clip(g * 1.28 + V(0.09, 0.07, 0.04), 0, 1)
    d = farbe(dunkel) if dunkel is not None else g * V(0.50, 0.44, 0.44)

    def m(k):
        f = pinsel(k.P, r, breit, lang, seed)
        gr = np.tile(g, (k.n, 1)) if fleck is None else fleck(k, np.tile(g, (k.n, 1)))
        eigen = korn(np.stack([k.flaeche, k.flaeche * 0, k.flaeche * 0], 1) + 0.5, seed)
        c = ton(gr, 1 + stark * (f - 0.5) * 1.5 + (eigen - 0.5) * 2 * je)
        c = ton(c, 0.90 + 0.17 * glatt(-0.7, 0.9, k.NW[:, 1]))
        if faden:
            q = k.P @ rahmen(r).T
            w = 0.5 * np.abs(np.sin(q[:, 0] * TAU / 0.62)) + 0.5 * np.abs(np.sin(q[:, 2] * TAU / 0.62))
            c = ton(c, 1 + faden * (w - 0.6))
            k.hoehe = k.hoehe + 0.02 * faden * 4 * (w - 0.6)
        c = ueber(c, d, k.kehle * 0.60)
        k.kante = np.clip(k.grat * (0.55 + 0.9 * wolke(k.P, (1.2, 2.4, 1.2), seed + 9, 2)) - 0.08, 0, 1) ** 1.2
        c = ueber(c, h, k.kante * kante)
        k.hoehe = k.hoehe + relief * (f - 0.5) + getattr(k, 'dazu', 0.0)
        k.glanz = np.clip(glanz * (0.75 + 0.5 * f) + 0.18 * k.kante, 0, 1)
        return ton(c, 0.82 + 0.18 * k.ao)
    return m


def haut_(fleck=None, seed=0, stark=0.16, kante=0.22, glanz=None):
    """Haut: weiche Flecken, in Falten rötlich statt schwarz, und wo sie spannt, glänzt sie etwas mehr"""
    g = farbe(C_HAUT)

    def m(k):
        c = np.tile(g, (k.n, 1))
        a, b = wolke(k.P, 2.6, seed + 3, 3), wolke(k.P, (0.9, 0.9, 0.9), seed + 8, 2)
        c = ueber(c, '#c2694a', 0.16 * glatt(0.45, 0.80, a))
        c = ueber(c, '#dca675', 0.14 * glatt(0.52, 0.20, a))
        eigen = korn(np.stack([k.flaeche, k.flaeche * 0, k.flaeche * 0], 1) + 0.5, seed)
        c = ton(c, 1 + stark * (b - 0.5) + (eigen - 0.5) * 0.10)
        if fleck is not None:
            c = fleck(k, c)
        r = 1 - np.clip(k.roh, 0, 1)
        c = ton(c, 1 + (0.17 * glatt(-0.7, 0.9, k.NW[:, 1]) - 0.10) * r)
        c = ueber(c, '#8a3f2a', glatt(0.30, 1.0, k.kehle) * 0.42 * r)
        c = ueber(c, '#f0bd92', np.clip(k.grat * (0.6 + 0.7 * b) - 0.06, 0, 1) * kante * r)
        k.hoehe = k.hoehe + 0.010 * (b - 0.5) * r
        gl = 0.42 if glanz is None else glanz(k)
        k.glanz = np.where(k.roh > 0.5, 1.0, np.clip(gl * (0.85 + 0.3 * b), 0, 1))
        return c * (1 - (1 - np.stack([k.ao ** 0.35, k.ao ** 0.8, k.ao], 1)) * 0.22 * r[:, None])
    return m


# ------------------------------------------------------------------ Glieder mit runden Enden
def glied(P, a, b, vorn, h0, h1, r=0.45, hinten=True, vorne=True, r0=None, r1=None):
    """Glied von a nach b. h0, h1: halbe Breite (quer) und halbe Tiefe (entlang vorn). Die Enden sind rund um die Querachse durch a und b, mit dem Radius r0 und r1"""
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


# ------------------------------------------------------------------ Die rechte Hand, Handgelenk im Ursprung
DICK, FB, FH = 2.05, 1.13, 1.18      # halbe Dicke des Handtellers, halbe Breite und Dicke eines Fingers
FINGER = [('zeige', -3.60, -8.7, (4.3, 3.2, 2.5)), ('mittel', -1.22, -9.1, (4.7, 3.5, 2.6)), ('ring', 1.18, -8.8, (4.3, 3.3, 2.5)), ('klein', 3.45, -8.0, (3.5, 2.6, 2.2))]
RUHE = (8, 14, 10)      # So viele Grad sind die Gelenke im Modell gebeugt
DAUMEN = dict(o=V(-3.3, -0.7, -2.0), d=einheit(V(-0.60, -0.30, -0.74)), u=V(-0.62, 0.74, 0.25), l=(4.3, 3.4, 2.8), b=(0, 6, 14), h=(1.50, 1.36))


def fingerknochen():
    """Je Finger und Glied: Name, Ort, Richtung, Rücken, Länge, Beugung, halbe Breite und Dicke an beiden Enden"""
    aus = []
    for name, x, z, l in FINGER:
        p, d, u, g = V(x, 0, z), V(0, 0, -1), V(0, 1, 0), 0.90 if name == 'klein' else 1.0
        for i in range(3):
            w = np.radians(RUHE[i])
            d, u = d * np.cos(w) - u * np.sin(w), u * np.cos(w) + d * np.sin(w)
            s0, s1 = g * (1 - 0.075 * i), g * (1 - 0.075 * (i + 1))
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


def hand():
    o = dict(netz='hand', raum='eigen', welt='hand', offen=0.45, dicht=2.7, rand=0.28, fase=0.16, weich=0.88, art='haut', platz=HAUT, grund=C_HAUT)
    K_ = {f['n']: f for f in fingerknochen()}

    def teller(P):
        x, y, z = P.T
        t = np.clip(-z / 8.6, 0, 1)
        w, d = misch(2.95, 4.75, glatt(0, 0.75, t)), misch(1.95, DICK * 0.98, t)
        a = smax(np.abs(x + 0.10 * t) - w, np.abs(y - 0.10) - d, 1.1)
        a = smax(a, y * 0.90 + np.abs(x + 0.4) * 0.40 - DICK * 1.12, 0.5)      # Handrücken fällt zu den Seiten ab
        vorn = -z - 9.0 + 0.045 * (x + 1.2) ** 2 + 0.16 * np.abs(y)      # die Knöchel liegen auf einem Bogen
        a = smax(a, np.maximum(z - 1.6, vorn), 0.8)
        D = K_['daumen1']
        a = smin(a, kapsel(P, D['o'] + V(0.7, 0.1, 0.4), D['o'] + D['d'] * D['l'] * 0.70, 1.75, 1.45), 1.0)      # Ballen
        a = smin(a, ei(P, (2.9, -1.05, -3.6), (1.6, 1.25, 3.1)), 0.7)
        for n in ('zeige1', 'mittel1', 'ring1', 'klein1'):      # Knöchel
            a = smin(a, ei(P, K_[n]['o'] + V(0, 0.55, 0.15), (1.05, 1.05, 1.15)), 0.35)
        return a

    def linien(k, c):
        """Innen die Linien der Hand, aussen Sehnen und rötliche Knöchel"""
        x, y, z = k.P.T
        innen, aussen = glatt(-0.3, -0.7, k.G[:, 1]), glatt(0.3, 0.7, k.G[:, 1])
        L = np.minimum(np.abs(z + 6.3 + 0.35 * np.sin(x * 0.7) - 0.10 * x), np.minimum(np.abs(z + 4.7 - 0.28 * (x + 3)), np.abs(np.hypot(x + 4.6, z + 1.2) - 4.1)))
        c = ueber(c, '#8a4230', 0.55 * innen * np.exp(-(L / 0.13) ** 2))
        c = ueber(c, '#cf6a50', 0.25 * innen * glatt(0.40, 0.75, wolke(k.P, 2.0, 71, 2)))
        s = 0
        for n in ('zeige1', 'mittel1', 'ring1', 'klein1'):
            q = K_[n]['o']
            c = ueber(c, '#c05a43', 0.34 * aussen * np.exp(-((x - q[0]) / 0.9) ** 2 - ((z - q[2]) / 0.9) ** 2))
            s = np.maximum(s, np.exp(-((x - q[0] * (0.45 + 0.55 * np.clip(-z / 8.8, 0, 1))) / 0.32) ** 2))
        k.hoehe = k.hoehe + 0.05 * aussen * s * glatt(-1.0, -4.0, z) - 0.05 * innen * np.exp(-(L / 0.18) ** 2)
        return c
    glanz = lambda k: 0.40
    S = [stueck('teller', teller, (-9, -5, -12), (8, 5, 4), 0.17, 330, haut_(linien, seed=22, glanz=glanz), schnitt=dict(weit=2.1, knick=1.6, tief=0.28, seed=3), knochen='hand', **o)]
    def gewichte(G):
        """Um jedes Gelenk geht die Haut gleitend vom einen Glied aufs nächste über, an der Wurzel auf die Hand"""
        def w(P):
            g = [glatt(-0.60, 0.60, (P - f['o']) @ einheit((G[j - 1]['d'] if j else f['d']) + f['d'])) for j, f in enumerate(G)]
            return {'hand': 1 - g[0], G[0]['n']: g[0] * (1 - g[1]), G[1]['n']: g[0] * g[1] * (1 - g[2]), G[2]['n']: g[0] * g[1] * g[2]}
        return w

    def fingerform(G):
        def d_(P):
            aus = None
            for f in G:
                a, b, L, R = f['o'], f['o'] + f['d'] * f['l'], f['l'], rahmen(f['d'], f['u'])
                x, y, z = ((P - a) @ R.T).T
                d = glied(P, a, b, f['u'], f['h0'], f['h1'], 0.90, vorne=f['i'] < 2)
                d = d + 0.09 * np.exp(-((z - L * 0.52) / (L * 0.24)) ** 2) * (f['i'] < 2)      # zwischen den Gelenken etwas schmaler
                if f['i'] == 2:      # Kuppe: vorn rund, unter dem Nagel voll
                    h = f['h1'][1]
                    d = smax(d, np.sqrt(np.maximum(x * x * 0.85 + (y + 0.15) ** 2 + np.maximum(z - L + h * 1.15, 0) ** 2 * 1.05, 1e-9)) - h * 1.22, 0.3)
                aus = d if aus is None else smin(aus, d, 0.30)
            return aus
        return d_

    def nagel(G):
        """Rötliche Knöchel, feine Falten über und unter den Gelenken, der Nagel"""
        def m(k, c):
            for f in G:
                L = f['l']
                x, y, z = ((k.P - f['o']) @ rahmen(f['d'], f['u']).T).T
                oben, unten = glatt(0.15, 0.55, k.G @ f['u']), glatt(-0.2, -0.6, k.G @ f['u'])
                c = ueber(c, '#b85640', 0.24 * oben * np.exp(-(z / 0.7) ** 2))
                for q in (-0.28, 0.0, 0.30):
                    b = np.exp(-((z - q - 0.10 * x * x) / 0.075) ** 2) * glatt(1.0, 0.5, np.abs(x)) * (f['i'] > 0)
                    c = ueber(c, '#8a4632', 0.22 * oben * b)
                    k.hoehe = k.hoehe - 0.025 * oben * b
                b = np.exp(-((z - 0.12) / 0.12) ** 2) * (f['i'] > 0)
                c = ueber(c, '#8a4230', 0.38 * unten * b)
                k.hoehe = k.hoehe - 0.03 * unten * b
                if f['i'] == 2:
                    w = f['h1'][0] * 0.70
                    m_ = glatt(0.10, -0.02, np.maximum(np.abs(x) - w * np.minimum(1, 0.86 + 0.10 * (z - L + 1.6)), np.maximum(L - 1.62 + 0.30 * (x / w) ** 2 - z, z - L + 0.02))) * oben
                    c = ueber(c, '#d9947a', 0.80 * m_)
                    c = ueber(c, '#f0cdb4', 0.75 * m_ * np.maximum(glatt(L - 0.30, L - 0.12, z), 0.6 * glatt(L - 1.15, L - 1.45, z)))
                    rand_ = np.exp(-((np.maximum(np.abs(x) - w, L - 1.62 + 0.30 * (x / w) ** 2 - z)) / 0.09) ** 2) * oben * (z < L)
                    c = ueber(c, '#8f4a36', 0.50 * rand_ * (z > L - 1.8) * (np.abs(x) < w + 0.2))
                    k.hoehe = k.hoehe + 0.05 * m_
                    k.nagel = m_
            return c
        return m
    vorbild = {}
    for n in ('zeige', 'mittel', 'ring', 'klein', 'daumen'):
        G = [K_[f'{n}{i + 1}'] for i in range(3)]
        if n in ('ring', 'klein'):      # dieselben zwei Finger nochmals, der kleine etwas kürzer und dünner
            v, s = vorbild['zeige' if n == 'ring' else 'mittel']
            m = V(G[0]['h0'][0] / v[0]['h0'][0], G[0]['h0'][1] / v[0]['h0'][1], sum(f['l'] for f in G) / sum(f['l'] for f in v))
            S.append(s.kopie(lambda P, v=v, m=m, G=G: G[0]['o'] + ((P - v[0]['o']) @ rahmen(v[0]['d'], v[0]['u']).T * m) @ rahmen(G[0]['d'], G[0]['u']), knochen=gewichte(G)))
            continue
        S.append(stueck('finger', fingerform(G), *kasten_um(*[f['o'] for f in G], G[2]['o'] + G[2]['d'] * G[2]['l'], rand=1.9), 0.12, 250, haut_(nagel(G), seed=23 + len(S), glanz=lambda k: 0.40 + 0.30 * getattr(k, 'nagel', 0)), schnitt=dict(weit=1.15, knick=1.4, tief=0.14, seed=3), knochen=gewichte(G), **o))
        vorbild[n] = (G, S[-1])

    # Aus den eigenen Augen schweben die Hände: Das Handgelenk steckt in einer Binde aus dem Stoff des Halstuchs, hinten ist sie zu
    def binde(P):
        x, y, z = P.T
        w = np.arctan2(y, x)
        lauf = z - 2.9 + 0.34 * np.sin(w + 0.6)
        zug = 0.20 * np.abs(((lauf / 1.35 + 0.5) % 1) - 0.5) * 2      # Windungen
        r = np.sqrt((x / 3.45) ** 2 + (y / 2.75) ** 2 + 1e-9)
        return smax((r - 1) * 2.95 + zug * 0.7, np.maximum(-lauf - 2.3, lauf - 3.2), 1.2)
    S.append(stueck('binde', binde, (-5, -5, -1), (5, 5, 8), 0.13, 260, gemalt(C_TUCH, (1, 0, 0), seed=62, stark=0.26, faden=0.10, breit=0.7, lang=2.4, glanz=0.14, kante=0.40, relief=0.015), schnitt=dict(weit=1.5, knick=1.5, tief=0.14, seed=5), knochen='hand', **{**o, 'netz': 'binde', 'platz': SCHAL, 'grund': C_TUCH, 'dicht': 1.9, 'weich': 0.6, 'art': 'flach'}))
    return S


# ------------------------------------------------------------------ Schreiben
#: Woraus ein Stück ist, für Licht und Glanz im Spiel (LEUTE in src/bild/stoff.js): 0 Stoff, 1 Haut
ART = {'binde': 0, 'teller': 1, 'finger': 1}


def duenn(s):
    """Je Ecke: So viel Licht kommt von hinten durch. 1 zwischen den Fingern, 0, wo es dick ist"""
    if ART[s.name] != 1:
        return np.zeros(len(s.P))
    v = s.wie or s
    N, K_ = np.zeros_like(v.P), kreuz(v.P, v.T)
    for j in range(3):
        np.add.at(N, v.T[:, j], K_)
    N, dick = einheit(N), np.full(len(v.P), 9.0)
    for w in np.linspace(9.0, 0.4, 44):
        dick = np.where(v.form(v.P - N * w) > 0, w, dick)
    return np.exp(-np.maximum(dick * HANDMASS / MASS - 0.7, 0) / 0.6)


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
    nummer = {b['n']: i for i, b in enumerate(skelette['arm'])}
    netze = {}
    for s in S:
        netze.setdefault(s.netz, []).append(s)
    liste, daten, o = [], [], 0
    auf4 = lambda b: b + b'\0' * (-len(b) % 4)
    for name, L in netze.items():
        teile = []
        for s in L:
            EN, _ = ecknormalen(s)
            w = s.knochen(s.P) if callable(s.knochen) else {s.knochen: np.ones(len(s.P))}
            W = np.zeros((len(s.P), len(skelette['arm'])))
            for k, v in w.items():
                W[:, nummer[k]] = v
            i = np.argsort(-W, 1, kind='stable')[:, :4]
            g = np.take_along_axis(W, i, 1)
            g = np.floor(g / g.sum(1, keepdims=True) * 255 + 0.5)
            g[:, 0] += 255 - g.sum(1)
            i = np.where(g > 0, i, 0)
            t = s.T.reshape(-1)
            n = len(t)
            teile.append((s.P[t] * HANDMASS, EN.reshape(-1, 3), s.uv.reshape(-1, 2) / 512, np.repeat(s.seite, 3), np.full(n, s.platz), i[t], g[t], np.full(n, 255.0), ART[s.name] * 32 + np.round(duenn(s) * 31)[t]))
        P, N, uv, seite, platz, K_, G, T_, art = [np.concatenate([t[i] for t in teile]) for i in range(9)]
        lo, m = P.min(0), np.maximum(np.ptp(P, 0), 1e-6)
        s = np.concatenate([np.round((P - lo) / m * 65535), np.round(N * 127), np.round(uv * 32767), seite[:, None], platz[:, None], K_, G, art[:, None]], 1).astype(np.int64)
        _, erst, inv = np.unique(s, axis=0, return_index=True, return_inverse=True)
        folge = np.argsort(np.argsort(erst))
        T = folge[inv.reshape(-1)].reshape(-1, 3)
        e = np.sort(erst)
        T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
        P, N, uv, seite, platz, K_, G, T_, art = [a[e] for a in (P, N, uv, seite, platz, K_, G, T_, art)]
        assert len(P) < 65536, name
        b = b''.join(auf4(a.tobytes()) for a in (
            np.round((P - lo) / m * 65535).astype('<u2'), np.round(np.clip(N, -1, 1) * 127).astype('i1'), np.full(len(P), 255, 'u1'), np.round(np.clip(uv, 0, 1) * 32767).astype('<i2'), np.repeat(np.round(T_).astype('u1')[:, None], 3, 1),
            seite.astype('u1'), art.astype('u1'), T.astype('<u2'), platz.astype('u1'), K_.astype('u1'), G.astype('u1')))
        liste.append({'n': name, 'e': len(P), 'i': int(T.size), 'o': o, 'min': [round(float(x), 5) for x in lo], 'mass': [round(float(x), 5) for x in m]})
        daten.append(b)
        o += len(b)
    kopf_ = {'stoffe': [f'figur{i}' for i in range(seiten)], 'uv': 32767, 'skelette': skelette, 'netze': liste}
    kopf_ = json.dumps(kopf_, separators=(',', ':')).encode()
    kopf_ += b' ' * (-len(kopf_) % 4)
    with open(pfad, 'wb') as f:
        f.write(b'SKL1' + struct.pack('<I', len(kopf_)) + kopf_ + b''.join(daten))
    for n in liste:
        print(f"  {n['n']:14s} {n['i'] // 3:5d} Dreiecke {n['e']:5d} Ecken")
    sag(f'leute.bin {(8 + len(kopf_) + o) / 1024:.0f} KB')


if __name__ == '__main__':
    S = baue(hand)
    bilder = backe(S, {'hand': Umgebung(S, 0.25, (0.5, 1.2, 2.8))}, DICHTE)
    speichere(bilder, ZIEL)
    schreibe(S, len(bilder), os.path.join(ZIEL, 'leute.bin'))
