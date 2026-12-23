"""Macht aus einer Figur von Meshy (GLB mit Skelett, T- oder A-Haltung) eine Person fürs Spiel: person-<name>.bin und person-<name>.webp.

    python -I kunst/meshy_licht.py <datei.glb> <licht.npy> 1024 48                 Schatten in den Falten rechnen (Blender)
    OFFEN=<licht.npy> python -I kunst/meshy.py <datei.glb> <name>                  Ziel: SKARVAR_ZIEL oder web/kunst
    VORBILD=<andere.glb> …                                                         sitzen Hüfte und Knie falsch: von einer Figur mit demselben Körper nehmen

Am Netz ändert sich fast nichts. Neu ist, woran es hängt: Jede Ecke kommt an die Knochen aus kunst/skelett.json, und zu jedem Knochen gehört eine Matrix, die aus der Haltung von Meshy in seinen Raum führt.
So passt jede Bewegung aus src/bild/figur.js zu jeder Person, und es braucht keine einzige gespeicherte Animation.
Zeigen die Handflächen nach vorn (A-Haltung), dreht haende_neutral() zuerst die Unterarme, bis die Daumen vorn sind.
Auf dem Bild sucht das Skript heraus, was Haut, Haar, Kittel und Tuch ist. Diese vier kann man im Spiel umfärben. Bei einer Glatze sind die Brauen das Haar, und ohne Halstuch ist die Borte, das Hemd oder das Schulterstück das Tuch.
"""
import io
import json
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy.optimize import least_squares
from scipy.ndimage import binary_closing, binary_dilation, binary_opening, distance_transform_edt, gaussian_filter, gaussian_filter1d, label, map_coordinates, median_filter
from scipy.signal import fftconvolve
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

HUEFTE = 0.7875      # so hoch liegen die Hüftgelenke, daraus folgt die Grösse
ARM = 0.525          # von der Schulter bis zum Handgelenk meiner Hand
HANDMASS = 0.90      # die Hand gegenüber dem Körper
FLAECHE = 0.0195     # so tief liegt die Handfläche unter der Mitte der Hand, wie in figur.js
SEITE = int(os.environ.get('SEITE', '1024'))
KLASSEN = ['haut', 'haar', 'tuch', 'kittel', 'leinen', 'hose', 'leder', 'auge']      # die ersten vier kann man färben
HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.environ.get('SKARVAR_ZIEL') or os.path.join(HIER, '..', 'web', 'kunst')
V = lambda *a: np.array(a[0] if len(a) == 1 else a, float)
glatt = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
einheit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
linear = lambda c: np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0) + 0.055) / 1.055) ** 2.4)
bildschirm = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - 0.055)


def oklab(c):
    L = np.cbrt(np.maximum(linear(c) @ np.array([[0.4122214708, 0.2119034982, 0.0883024619], [0.5363325363, 0.6806995451, 0.2817188376], [0.0514459929, 0.1073969566, 0.6299787005]]), 0))
    return L @ np.array([[0.2104542553, 1.9779984951, 0.0259040371], [0.7936177850, -2.4285922050, 0.7827717662], [-0.0040720468, 0.4505937099, -0.8086757660]])


# ------------------------------------------------------------------ Lesen
class Glb:
    TYP = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    ZAHL = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

    def __init__(s, pfad):
        b = open(pfad, 'rb').read()
        assert b[:4] == b'glTF', 'keine GLB-Datei'
        l = struct.unpack('<I', b[12:16])[0]
        s.g, s.b = json.loads(b[20:20 + l]), b[20 + l + 8:]
        g = s.g
        p = max((p for m in g['meshes'] for p in m['primitives']), key=lambda p: g['accessors'][p['indices']]['count'])
        assert sum(len(m['primitives']) for m in g['meshes']) == 1, 'Die Figur besteht aus mehreren Netzen, das kann ich noch nicht'
        a = p['attributes']
        s.P, s.N, s.U = [s.feld(a[k]).astype(float) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')]
        s.T = s.feld(p['indices']).reshape(-1, 3).astype(int)
        m = g['materials'][p['material']]
        q = m['pbrMetallicRoughness']
        s.farbe, s.normal, s.rau = s.bild(q['baseColorTexture']), s.bild(m['normalTexture']), s.bild(q['metallicRoughnessTexture'])
        if not g.get('skins'):      # Frisuren haben kein Skelett
            return
        s.J, s.W = s.feld(a['JOINTS_0']).astype(int), s.feld(a['WEIGHTS_0']).astype(float)
        h = g['skins'][0]
        s.namen = [g['nodes'][j]['name'].split(':')[-1] for j in h['joints']]
        s.eltern = {c: k for k, n in enumerate(g['nodes']) for c in n.get('children', [])}
        s.ruhe = {n: np.linalg.inv(m)[:3, 3] for n, m in zip(s.namen, s.feld(h['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float))}
        s.ganz = np.zeros((len(s.P), len(s.namen)))      # je Ecke das Gewicht an jedem Knochen
        for k in range(4):
            np.add.at(s.ganz, (np.arange(len(s.P)), s.J[:, k]), s.W[:, k])

    def feld(s, i):
        a = s.g['accessors'][i]
        v, t, n = s.g['bufferViews'][a['bufferView']], np.dtype(s.TYP[a['componentType']]), s.ZAHL[a['type']]
        assert v.get('byteStride') in (None, t.itemsize * n)
        return np.frombuffer(s.b, t, a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)

    def bild(s, t):
        v = s.g['bufferViews'][s.g['images'][s.g['textures'][t['index']]['source']]['bufferView']]
        return np.asarray(Image.open(io.BytesIO(s.b[v['byteOffset']:][:v['byteLength']])).convert('RGB')).astype(np.float32) / 255


def rastere(uv, n):
    """Welches Dreieck liegt unter welchem Bildpunkt, und wo darin"""
    nr, bary = np.full((n, n), -1, np.int32), np.zeros((n, n, 3), np.float32)
    for t, q in enumerate(uv * n - 0.5):
        lo, hi = np.maximum(np.floor(q.min(0)).astype(int), 0), np.minimum(np.ceil(q.max(0)).astype(int) + 1, n)
        d1, d2 = q[1] - q[0], q[2] - q[0]
        det = d1[0] * d2[1] - d1[1] * d2[0]
        if abs(det) < 1e-9:
            continue
        x, y = np.arange(lo[0], hi[0])[None] - q[0, 0], np.arange(lo[1], hi[1])[:, None] - q[0, 1]
        b, c = (x * d2[1] - y * d2[0]) / det, (y * d1[0] - x * d1[1]) / det
        m = np.minimum(np.minimum(b, c), 1 - b - c) >= -1e-6
        s = (slice(lo[1], hi[1]), slice(lo[0], hi[0]))
        nr[s] = np.where(m, t, nr[s])
        bary[s] = np.where(m[..., None], np.stack([1 - b - c, b, c], -1), bary[s])
    return nr, bary


def vorbild(G, pfad):
    """Meshy schätzt die Gelenke bei jeder Figur neu und setzt Hüfte und Knie manchmal viel zu tief. Haben zwei Figuren denselben Körper, übernimmt die eine Beine und Rumpf der anderen: die Gelenke, und je Ecke das Gewicht der nächsten Stelle"""
    A = Glb(pfad)
    teile_ = ['Hips', 'Spine', 'Spine1', 'Spine2', *(s + n for s in ('Left', 'Right') for n in ('UpLeg', 'Leg', 'Foot', 'ToeBase'))]
    mal = np.ptp(G.P[:, 1]) / np.ptp(A.P[:, 1])
    stufen = np.arange(0.02, 1.0, 0.04)
    arm = lambda K: sum(K.ganz[:, i] for i, n in enumerate(K.namen) if 'Arm' in n or 'Hand' in n) > 0.3
    tiefe = lambda K, m: [np.mean([f(K.P[(np.abs(K.P[:, 1] * m - y) < 0.05) & ~arm(K), 2] * m) for f in (np.min, np.max)]) for y in stufen]
    b, a = np.polyfit(stufen, np.subtract(tiefe(G, 1), tiefe(A, mal)), 1)      # die eine steht etwas anders da als die andere
    hin = lambda P: P * mal + np.stack([0 * P[:, 1], 0 * P[:, 1], a + b * P[:, 1] * mal], 1)
    u = np.array([(i, j, 8 - i - j) for i in range(9) for j in range(9 - i)]) / 8
    P, N, W = [np.einsum('pk,tkc->tpc', u, X[A.T]).reshape(-1, X.shape[1]) for X in (hin(A.P), A.N, A.ganz[:, [A.namen.index(n) for n in teile_]])]
    i = cKDTree(np.concatenate([P, 0.04 * N], 1)).query(np.concatenate([G.P, 0.04 * G.N], 1))[1]
    hier = [G.namen.index(n) for n in teile_]
    summe = W[i].sum(1, keepdims=True)
    G.ganz[:, hier] = np.where(summe > 0.05, G.ganz[:, hier].sum(1, keepdims=True) * W[i] / np.maximum(summe, 1e-6), G.ganz[:, hier])
    vorher = G.ruhe['LeftUpLeg'][1], G.ruhe['LeftLeg'][1]
    for n in teile_:
        G.ruhe[n] = hin(A.ruhe[n][None])[0]
    print('  Beine und Rumpf von', os.path.basename(pfad), 'Hüfte %.3f statt %.3f, Knie %.3f statt %.3f' % (G.ruhe['LeftUpLeg'][1], vorher[0], G.ruhe['LeftLeg'][1], vorher[1]))


FINGER = ('Index', 'Middle', 'Ring', 'Pinky')


def teile(T, neu):
    """Halbiert Kanten. neu: (kleinere, grössere Ecke) → Nummer der Ecke in der Mitte"""
    aus = []
    for a, b, c in T:
        m = [neu.get((min(p, q), max(p, q))) for p, q in ((a, b), (b, c), (c, a))]
        for _ in range(3):      # so drehen, dass die erste Kante geteilt ist und bei zweien die dritte ganz bleibt
            if m[0] is not None and (m[2] is None or m[1] is not None):
                break
            a, b, c, m = b, c, a, m[1:] + m[:1]
        ab, bc, ca = m
        if ab is None:
            aus.append((a, b, c))
        elif bc is None:
            aus += [(a, ab, c), (ab, b, c)]
        elif ca is None:
            aus += [(ab, b, bc), (a, ab, bc), (a, bc, c)]
        else:
            aus += [(a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)]
    return np.array(aus)


def haende_neutral(G):
    """In der A-Haltung zeigen die Handflächen nach vorn, im Spiel beim hängenden Arm die Daumen. Der Unterarm dreht sich darum bis zum Handgelenk dorthin, wie ein echter.
    Damit er dabei nicht einschnürt, bekommt er vorher mehr Ringe"""
    J = G.ruhe
    for w in ('Right', 'Left'):
        if w + 'HandPinky1' not in J:
            continue      # Fäustlinge und T-Haltung: Die Daumen sind schon vorn
        e, h = J[w + 'ForeArm'], J[w + 'Hand']
        l, a = np.linalg.norm(h - e), einheit(h - e)
        quer = lambda v: einheit(v - (v @ a) * a)
        von, nach = quer(J[w + 'HandIndex1'] - J[w + 'HandPinky1']), quer(V(0, 0, 1))
        winkel = np.arctan2(np.cross(von, nach) @ a, von @ nach)
        am = [i for i, n in enumerate(G.namen) if n == w + 'ForeArm' or n.startswith(w + 'Hand')]
        vorher = len(G.T)
        for _ in range(4):
            t = (G.P - e) @ a / l
            hier = (G.ganz[:, am].sum(1) > 0.3) & (t > -0.05) & (t < 1.3)
            k = np.unique(np.sort(np.concatenate([G.T[:, [0, 1]], G.T[:, [1, 2]], G.T[:, [2, 0]]]), 1), axis=0)
            anteil = glatt(0.10, 0.97, t)
            k = k[hier[k].all(1) & ((np.abs(anteil[k[:, 0]] - anteil[k[:, 1]]) > 0.16) | (np.abs(np.clip(t[k[:, 0]], 0, 1) - np.clip(t[k[:, 1]], 0, 1)) > 0.2))]
            if not len(k):
                break
            p, q = k.T
            G.T = teile(G.T, {(x, y): len(G.P) + i for i, (x, y) in enumerate(k.tolist())})
            for n in ('P', 'U', 'ganz'):
                x = getattr(G, n)
                setattr(G, n, np.concatenate([x, (x[p] + x[q]) / 2]))
            G.N = np.concatenate([G.N, einheit(G.N[p] + G.N[q])])
        s = winkel * glatt(0.10, 0.97, (G.P - e) @ a / l) * (G.ganz[:, am].sum(1) > 0.3)
        dreh = lambda X, w_: (lambda c, s_: X * c + np.cross(a, X) * s_ + np.outer(X @ a, a) * (1 - c))(np.cos(w_)[:, None], np.sin(w_)[:, None])
        G.P, G.N = h + dreh(G.P - h, s), dreh(G.N, s)
        for n in J:
            if n.startswith(w + 'Hand') and n != w + 'Hand':
                J[n] = h + dreh((J[n] - h)[None], np.array([winkel]))[0]
        print('  Unterarm', w, 'gedreht um %.0f°, %d Dreiecke mehr' % (np.degrees(winkel), len(G.T) - vorher))


def runde(G, fein=0.0012, grob=0.0036, mal=2):
    """Meshy liefert wenige, grosse Dreiecke, am Umriss sieht man ihre Ecken. Wo eine Kante stark von der Rundung abweicht, die ihre Normalen vorgeben, bekommt sie eine Ecke in der Mitte (PN-Dreiecke)"""
    vorher = len(G.T)
    nah = [i for i, n in enumerate(G.namen) if n == 'Head' or 'Hand' in n]      # auf Kopf und Hände schaut man genauer
    for _ in range(mal):
        ort = np.unique(np.round(G.P * 1e4).astype(int), axis=0, return_inverse=True)[1].ravel()
        N = np.zeros((ort.max() + 1, 3))
        np.add.at(N, ort, G.N)
        N = einheit(N)[ort]      # an den Nähten des Bilds liegen zwei Ecken aufeinander, beide müssen gleich weit
        k = np.unique(np.sort(np.concatenate([G.T[:, [0, 1]], G.T[:, [1, 2]], G.T[:, [2, 0]]]), 1), axis=0)
        p, q = k.T
        d = G.P[q] - G.P[p]
        weg = -((d * N[p]).sum(1, keepdims=True) * N[p] - (d * N[q]).sum(1, keepdims=True) * N[q]) / 8
        ab, lang = np.linalg.norm(weg, axis=1), np.linalg.norm(d, axis=1)
        s = G.ganz[:, nah].sum(1)
        m = (ab > np.where(s[p] + s[q] > 1, fein, grob)) & (ab < 0.16 * lang) & ((N[p] * N[q]).sum(1) > 0.1)
        neu = {(a, b): len(G.P) + i for i, (a, b) in enumerate(k[m].tolist())}
        if not neu:
            break
        G.T = teile(G.T, neu)
        p, q = p[m], q[m]
        G.P = np.concatenate([G.P, (G.P[p] + G.P[q]) / 2 + weg[m]])
        G.N = np.concatenate([G.N, einheit(G.N[p] + G.N[q])])
        G.U, G.ganz = [np.concatenate([x, (x[p] + x[q]) / 2]) for x in (G.U, G.ganz)]
    print('  gerundet: %d statt %d Dreiecke, %d Ecken' % (len(G.T), vorher, len(G.P)))


def packe(G, mehr=1.6, raster=512, spanne=(0.6, 1.0)):
    """Auf Gesichter schaut man, Hosenböden sieht niemand an: Die Stücke des Kopfs bekommen auf dem Bild mehr Platz, der Rest rückt zusammen.
    spanne: So viel grösser oder kleiner als vorher darf der Rest werden. Gibt eine Funktion zurück, die jedes Bild mit der alten Aufteilung in die neue bringt"""
    n = G.farbe.shape[0]
    k = np.concatenate([G.T[:, [0, 1]], G.T[:, [1, 2]]])
    zahl, insel = connected_components(coo_matrix((np.ones(len(k)), k.T), (len(G.P),) * 2), directed=False)
    head = np.bincount(insel, G.ganz[:, G.namen.index('Head')], zahl) / np.bincount(insel, minlength=zahl) > 0.5
    da = np.bincount(insel, np.isin(np.arange(len(G.P)), G.T), zahl) > 0
    von, bis = [np.stack([f(insel, G.U[:, a], zahl) for a in (0, 1)], 1) for f in (lambda i, u, z: -np.maximum.reduceat(-u[np.argsort(i, kind='stable')], np.searchsorted(np.sort(i), np.arange(z))), lambda i, u, z: np.maximum.reduceat(u[np.argsort(i, kind='stable')], np.searchsorted(np.sort(i), np.arange(z))))]

    def lege(rest):
        s = np.where(head, mehr, rest)
        voll, wo = np.zeros((raster, raster), np.float32), np.zeros((zahl, 2))
        for i in sorted(np.flatnonzero(da), key=lambda i: -np.prod((bis[i] - von[i]) * s[i] + 0.004)):
            T = G.T[insel[G.T[:, 0]] == i]
            g = np.ceil((bis[i] - von[i]) * s[i] * raster).astype(int) + 3
            q = max(g)
            u = (G.U[T] - von[i]) * s[i] * raster + 1.5
            M = rastere(u / q, q)[0] >= 0
            for a in (0, 0.25, 0.5, 0.75):      # die Kanten auch, winzige Stücke treffen sonst kein Feld
                y, x = np.floor(u + (np.roll(u, 1, 1) - u) * a).astype(int).reshape(-1, 2).T[::-1]
                M[y, x] = True
            M = binary_dilation(M, np.ones((3, 3)))[: g[1], : g[0]]
            if (g > raster).any():
                return None
            frei = np.argwhere(fftconvolve(voll, M[::-1, ::-1].astype(np.float32), 'valid') < 0.5)
            if not len(frei):
                return None
            y, x = frei[0]
            voll[y: y + g[1], x: x + g[0]] += M
            wo[i] = (V(x, y) + 1.5) / raster
        return s, wo

    (lo, hi), best = spanne, None
    for _ in range(5 if hi < 2 else 8):
        m = (lo + hi) / 2
        e = lege(m)
        lo, hi, best = (m, hi, (m, *e)) if e else (lo, m, best)
    if not best:
        print('  Bild nicht umgepackt, es passt nicht')
        return lambda B: B
    rest, s, wo = best
    print('  Bild umgepackt: Kopf ×%.2f, Rest ×%.2f' % (mehr, rest))
    alt = G.U
    G.U = (alt - von[insel]) * s[insel, None] + wo[insel]
    nr, _ = rastere(G.U[G.T], n)
    q = distance_transform_edt(nr < 0, return_distances=False, return_indices=True)
    i = insel[G.T[np.maximum(nr, 0), 0]][tuple(q)]      # auch der Rand rundherum gehört zur nächsten Insel
    y, x = np.mgrid[:n, :n]
    X, Y = [((a + 0.5) / n - wo[i, c]) / s[i] + von[i, c] for c, a in ((0, x), (1, y))]

    def um(B):
        m = B.shape[0]
        f = lambda K: map_coordinates(K, [np.clip(Y * m - 0.5, 0, m - 1), np.clip(X * m - 0.5, 0, m - 1)], order=1).astype(np.float32)
        return f(B) if B.ndim == 2 else np.stack([f(B[..., c]) for c in range(B.shape[2])], -1)
    return um


# ------------------------------------------------------------------ Was ist was?
#: Diese Teile können dort überhaupt vorkommen
ERLAUBT = {'kopf': ['haut', 'haar', 'tuch'], 'hand': ['haut'], 'arm': ['haut', 'leinen', 'kittel', 'tuch'], 'hals': ['haut', 'haar', 'tuch', 'kittel', 'leinen'], 'brust': ['kittel', 'tuch', 'haar', 'leinen', 'haut', 'leder'], 'bauch': ['kittel', 'leder', 'tuch'], 'bein': ['hose', 'leder', 'kittel', 'tuch'], 'wade': ['hose', 'leder'], 'fuss': ['leder', 'hose']}
GEGEND = {'Head': 'kopf', 'Neck': 'hals', 'Spine2': 'brust', 'Spine1': 'bauch', 'Spine': 'bauch', 'Hips': 'bauch', 'UpLeg': 'bein', 'Leg': 'wade', 'Foot': 'fuss', 'ToeBase': 'fuss', 'Shoulder': 'brust', 'Arm': 'arm', 'ForeArm': 'arm', 'Hand': 'hand'}


def gegend(name):
    n = name.replace('Left', '').replace('Right', '')
    return GEGEND.get(n) or ('hand' if n.startswith('Hand') else None)


def haeufig(lab, gewicht, ohne=(), weit=0.055):
    """Die häufigste Farbe, die keiner aus «ohne» gleicht"""
    m = np.ones(len(lab), bool)
    for o in ohne:
        m &= np.linalg.norm((lab - o) * V(0.5, 1, 1), axis=1) > weit
    L, g = lab[m] * V(0.5, 1, 1), gewicht[m]
    if not len(L):
        return None
    i = np.argmax([g[np.linalg.norm(L - p, axis=1) < 0.035].sum() for p in L[:: max(1, len(L) // 400)]])
    return np.median(lab[m][np.linalg.norm(L - L[:: max(1, len(L) // 400)][i], axis=1) < 0.035], 0)


def augen(G, nr, bary, lab, k, ort, kosten):
    """Das Weiss der Augen ist das Hellste und Blasseste vorn am Kopf. Iris und Pupille liegen darin. Merkt sich die Mitten in G.augen"""
    w = np.flatnonzero((nr >= 0) & (np.isin(ort, ['kopf', 'hals', 'brust'])[np.maximum(nr, 0)]))
    t, b = G.T[nr.flat[w]], bary.reshape(-1, 3)[w]
    P, N = (G.P[t] * b[..., None]).sum(1), einheit((G.N[t] * b[..., None]).sum(1))
    L = lab.reshape(-1, 3)[w]
    C = np.hypot(L[:, 1], L[:, 2])
    kopf = G.P[G.ganz[:, G.namen.index('Head')] > 0.5]
    unten, oben = kopf[:, 1].min(), kopf[:, 1].max()
    weiss = (L[:, 0] > 0.70) & (C < 0.055) & (N[:, 2] > 0.35) & (P[:, 1] > unten + 0.35 * (oben - unten)) & (P[:, 1] < unten + 0.75 * (oben - unten))
    G.augen, k = {}, k.copy()
    G.falsch, G.lidrand, G.lid = np.zeros(nr.shape, bool), np.zeros(nr.shape, bool), np.zeros(nr.shape, np.float32)
    G.gesicht = np.zeros(nr.shape, bool)
    for seite, x in (('L', 1), ('R', -1)):
        m = weiss & (P[:, 0] * x > 0.012)
        if m.sum() < 40:
            print('  Auge', seite, 'nicht gefunden')
            continue
        mitte = np.median(P[m], 0)
        weit = np.quantile(np.abs(P[m] - mitte), 0.93, axis=0)
        nah = (np.abs(P - mitte) / V(max(weit[0], 0.012) + 0.004, max(weit[1], 0.006) + 0.003, 0.05)) ** 2
        # Dazu gehört, was darin nicht wie Haut aussieht. Lücken (Glanzlicht) werden gefüllt, einzelne Wimpern weggelassen
        drin = np.zeros(nr.shape, bool)
        drin.flat[w[(nah.sum(1) < 1.5) & (N[:, 2] > 0.2)]] = True
        kern = drin & (kosten[..., 0] > 0.055)
        kern = binary_opening(binary_closing(kern, iterations=3), iterations=3) & drin
        L_, n = label(kern)
        if n:
            gross = np.bincount(L_.ravel())
            gross[0] = 0
            kern = np.isin(L_, np.flatnonzero(gross > 0.04 * gross.max()))      # eine Naht des Bilds kann quer durch das Auge gehen
        auge = kern.flat[w]
        k[(k == KLASSEN.index('auge')) & drin] = 0
        k[kern] = KLASSEN.index('auge')
        G.augen[seite] = (mitte, weit)
        # Wie weit muss das Lid herunter, bis es eine Stelle deckt? G.lid ist 1 am oberen Rand des Auges und 0.28 am unteren. Welche Stellen es überhaupt deckt, steht in G.lidrand
        x_, y_ = P[auge, 0] * x, P[auge, 1]
        s = np.clip(((x_ - x_.min()) / np.ptp(x_) * 24).astype(int), 0, 23)
        hoch, tief = [gaussian_filter1d(np.array([f(y_[s == j]) if (s == j).sum() > 3 else np.nan for j in range(24)]), 0.1) for f in (np.max, np.min)]
        gut = np.isfinite(hoch)
        weg = (((P - mitte) / V(weit[0] + 0.012, weit[1] + 0.010, 0.05)) ** 2).sum(1)
        hoch, tief = [np.polyval(np.polyfit((np.flatnonzero(gut) + 0.5) / 24, a[gut], 3), np.clip((P[:, 0] * x - x_.min()) / np.ptp(x_), 0, 1)) for a in (hoch, tief)]      # ein Lid ist ein glatter Bogen
        G.lid.flat[w[weg < 4]] = (1 - 0.72 * np.clip((hoch - P[:, 1]) / np.maximum(hoch - tief, 1e-4), 0, 1))[weg < 4]
        # Das Lid deckt auch die Wimpern. Sie liegen oft an einer Falte und auf dem Bild anderswo
        G.lidrand.flat[w[auge | (weg < 1.2) & (L[:, 0] < 0.8 * np.median(L[(weg < 1.2) & ~auge, 0]))]] = True
        print('  Auge', seite, mitte.round(3), weit.round(3), auge.sum(), 'Bildpunkte')
    if len(G.augen) == 2:
        M = (G.augen['L'][0] + G.augen['R'][0]) / 2
        a = abs(G.augen['L'][0][0] - G.augen['R'][0][0]) / 2
        G.gesicht.flat[w[(np.abs(P[:, 0] - M[0]) < 1.7 * a) & (P[:, 1] > M[1] - 2.4 * a) & (P[:, 1] < M[1] + 1.1 * a) & (P[:, 2] > M[2] - 0.9 * a) & (N[:, 2] > 0)]] = True
        # Was im Gesicht weder zu Haut noch zu Haar passt, ist ein Fehler auf dem Bild: Farbe vom Halstuch, die sich verirrt hat
        fremd = np.isin(k, [KLASSEN.index('tuch'), KLASSEN.index('leinen')]) | (lab[..., 1] < 0.012) & (np.hypot(lab[..., 1], lab[..., 2]) > 0.012) & (lab[..., 0] > 0.3)
        G.falsch = binary_dilation(G.gesicht & fremd & ~(gaussian_filter((k == KLASSEN.index('auge')).astype(np.float32), 4) > 0.02), iterations=4) & (k != KLASSEN.index('auge')) & (nr >= 0)
        # Hell ist es Haut, dunkel Braue
        haut, braue = [np.median(lab[..., 0][G.gesicht & ~G.falsch & (k == KLASSEN.index(n))]) if (G.gesicht & ~G.falsch & (k == KLASSEN.index(n))).any() else 0 for n in ('haut', 'haar')]
        k = np.where(G.falsch, np.where(lab[..., 0] < braue * 0.6 + haut * 0.4, KLASSEN.index('haar'), KLASSEN.index('haut')), k)
        # Brauen gibt es zwei. Was sonst noch lose über den Augen liegt, sind Reste. Unter den Augen sind kleine Flecken Nasenlöcher, grosse ein Bart
        L_, n = label(k == KLASSEN.index('haar'))
        ueber = np.zeros(nr.shape, bool)
        ueber.flat[w[P[:, 1] > M[1]]] = True
        gross, innen, oben_ = [np.bincount(L_.ravel(), g.ravel(), n + 1) for g in (np.ones(nr.shape), G.gesicht, ueber)]
        lose = np.flatnonzero(innen > 0.7 * gross)
        lose = lose[lose > 0]
        brauen = [i for i in lose[np.argsort(-gross[lose])] if oben_[i] > 0.5 * gross[i]]
        zwei = [i for j, i in enumerate(brauen) if j < 2 or G.glatze and gross[i] > 60]      # eine Narbe kann sie teilen, und an einem Kopf ohne Haar gibt es nichts anderes
        rest = np.isin(L_, [i for i in brauen if i not in zwei] + [i for i in lose if i not in brauen and gross[i] < 400])
        # Übermalt wird nur, was an der falschen Farbe hängt
        haengt = np.isin(L_, np.unique(L_[rest & binary_dilation(G.falsch, iterations=6)]))
        G.falsch |= binary_dilation(rest & haengt, iterations=2) & G.gesicht & np.isin(k, [KLASSEN.index('haut'), KLASSEN.index('haar')]) & ~np.isin(L_, zwei)
        k[rest] = KLASSEN.index('haut')
    return k


def brauen_genau(G, nr, bary, lab, k):
    """Die Brauen genau: Auf der Karte sind sie oft zerschnitten, und rote oder goldene sind stellenweise fast so hell wie Haut. Darum wird das Gesicht abgerollt, wie man es von vorn sieht. Braue ist dort jeder dunkle Fleck,
    der dick genug ist. Dünne Linien daneben hat Meshy dazugemalt, die werden Haut"""
    if len(G.augen) != 2:
        return k
    M = (G.augen['L'][0] + G.augen['R'][0]) / 2
    w = np.flatnonzero((nr >= 0) & (k != KLASSEN.index('auge')))
    t, b = G.T[nr.flat[w]], bary.reshape(-1, 3)[w][..., None]
    P, N = (G.P[t] * b).sum(1), (G.N[t] * b).sum(1)
    r = P - V(M[0], 0, M[2] - 0.09)
    ab = np.stack([np.arctan2(r[:, 0], r[:, 2]) * 0.1, P[:, 1] - M[1]], 1)      # so weit (m) neben der Nase, und über den Augen
    da = (np.abs(ab[:, 0]) < 0.105) & (ab[:, 1] > 0.013) & (ab[:, 1] < 0.062) & (N[:, 0] * r[:, 0] + N[:, 2] * r[:, 2] > 0) & (r[:, 2] > 0)
    w, ab = w[da], ab[da]
    fein = 0.0003
    y, x = np.mgrid[0.013:0.062:fein, -0.105:0.105:fein]
    weit, i = cKDTree(ab).query(np.stack([x.ravel(), y.ravel()], 1))
    L, haar = [a.flat[w][i].reshape(x.shape) for a in (lab[..., 0], k == KLASSEN.index('haar'))]
    haut, dunkel = np.median(L[~haar]), np.median(L[haar])
    fleck = (L < (haut + dunkel) / 2) & (weit.reshape(x.shape) < 0.002)
    scheibe = lambda mm: np.hypot(*np.mgrid[-int(mm / 0.3):int(mm / 0.3) + 1, -int(mm / 0.3):int(mm / 0.3) + 1]) <= mm / 0.3
    dick = binary_opening(fleck, scheibe(3.0))
    Z, n = label(dick)
    gross = np.bincount(Z.ravel(), minlength=n + 1) * (np.arange(n + 1) > 0)
    braue = binary_dilation(np.isin(Z, np.flatnonzero(gross > 0.15 * gross.max())), scheibe(1.0)) & binary_dilation(fleck, scheibe(0.4))
    # Nach aussen läuft eine Braue dünn aus. Das gehört noch dazu
    Z, n = label(fleck & ~braue)
    for s in (-1, 1):
        ende = np.abs(x[braue & (x * s > 0)]).max(initial=0) - 0.002
        for i in np.unique(Z[(x * s > ende) & (Z > 0)]):
            if np.abs(x[Z == i]).mean() > ende:
                braue |= Z == i
    nah, blass = binary_dilation(braue, scheibe(14)), L < haut - 0.5 * (haut - dunkel)
    if (blass & nah & ~braue).sum() > 0.04 * braue.sum():      # Über der Braue steht noch eine Linie. Aussen fliessen beide zusammen, darum läuft die Braue dort gleichmässig dünner aus
        blass = L < haut - 0.12 * (haut - dunkel)
        for s in (-1, 1):
            spalten = np.flatnonzero((braue & (x * s > 0)).any(0))
            spalten = spalten[np.argsort(np.abs(x[0, spalten]))]
            unten, hoch = [np.array([f(np.flatnonzero(braue[:, c])) for c in spalten]) for f in (np.min, np.ptp)]
            unten = gaussian_filter1d(unten.astype(float), 6, mode='nearest')
            halb = len(spalten) // 2
            darf = np.median(hoch[len(spalten) // 8:halb]) * np.interp(np.arange(len(spalten)), [0, halb, len(spalten) - 1], [1.1, 1.0, 0.45])
            for c, u, d in zip(spalten, unten, darf):
                braue[int(u + d) + 1:, c] = False
    linie = binary_dilation(blass & nah & ~braue, scheibe(1.5)) & ~braue & nah
    j = tuple(np.clip(np.round((ab[:, c] - u) / fein).astype(int), 0, x.shape[1 - c] - 1) for c, u in ((1, 0.013), (0, -0.105)))
    b, l, vorher = braue[j], linie[j] | (~braue[j] & (k.flat[w] == KLASSEN.index('haar'))), (k.flat[w] == KLASSEN.index('haar')).sum()
    k.flat[w[b]] = KLASSEN.index('haar')
    k.flat[w[l]] = KLASSEN.index('haut')
    G.falsch.flat[w[b]] = False
    G.falsch.flat[w[l]] = True
    G.gesicht.flat[w[b]] = True
    print('  Brauen', vorher, '->', b.sum(), 'Bildpunkte,', l.sum(), 'übermalt')
    return k


def splitter(G, nr, bary, k, ort, offen):
    """Ein paar winzige Dreiecke im Gesicht stecken in einer Falte und liegen auf der Karte ganz allein. Ihr Schatten ist zu dunkel, ihr Relief Unsinn, und sie schauen nach innen. Das gibt schwarze Striche. Sie nehmen darum alles von der Haut daneben"""
    da = (nr >= 0) & (ort == 'kopf')[np.maximum(nr, 0)] & (k == KLASSEN.index('haut'))
    I, _n = label(nr >= 0)
    klein_ = da & (np.bincount(I.ravel())[I] < 800)
    if not klein_.any():
        return offen
    a, b = np.flatnonzero(klein_), np.flatnonzero(da & ~klein_)[::3]
    A, B = [(G.P[G.T[nr.flat[w]]] * bary.reshape(-1, 3)[w][..., None]).sum(1) for w in (a, b)]
    weit, i = cKDTree(B).query(A)
    a, i = a[weit < 0.012], i[weit < 0.012]
    h = nr.shape[0] // offen.shape[0]
    (y, x), (v, u) = np.unravel_index(a, nr.shape), np.unravel_index(b[i], nr.shape)
    offen = offen.copy()
    offen[y // h, x // h] = np.maximum(offen[y // h, x // h], offen[v // h, u // h])
    G.normal[y, x] = [0.5, 0.5, 1.0]
    # Auch ihre Ecken schauen oft nach innen. Am selben Ort liegen die Ecken der Haut daneben, die wissen es besser
    T = np.unique(nr.flat[a])
    E = np.unique(G.T[T])
    N, gut = np.zeros((G.ort.max() + 1, 3)), np.setdiff1d(np.unique(G.T[np.unique(nr[da & ~klein_])]), E)
    np.add.at(N, G.ort[gut], G.N[gut])
    E = E[np.linalg.norm(N[G.ort[E]], axis=1) > 0.1]
    G.N[E] = einheit(N[G.ort[E]])
    print('  Splitter im Gesicht:', len(T), 'Dreiecke,', len(E), 'Ecken gerichtet')
    return offen


def ordne(G, nr, bary, F):
    """Je Bildpunkt die Klasse. Haut ist, was die Hände zeigen; Haar, was sonst am Kopf ist; und so weiter"""
    knochen = np.array([gegend(n) or 'x' for n in G.namen])
    eck = G.ganz
    # Unbekannte Knochen (Aufschläge, Halstuch) zählen zu ihrem Elternknochen
    for i, n in enumerate(G.namen):
        if knochen[i] == 'x':
            j = G.g['skins'][0]['joints'][i]
            while knochen[i] == 'x':
                j = G.eltern[j]
                knochen[i] = gegend(G.g['nodes'][j]['name'].split(':')[-1]) or 'x'
    arten = list(ERLAUBT)
    je = np.stack([eck[:, knochen == a].sum(1) for a in arten], 1)[G.T].sum(1)
    ort = np.array(arten)[je.argmax(1)]
    mitte = G.P[G.T].mean(1)
    for s in ('Left', 'Right'):      # Bündchen reichen über das Handgelenk hinaus
        h = G.ruhe[s + 'Hand']
        ort[(ort == 'hand') & (np.linalg.norm(mitte - h, axis=1) < 0.16) & ((mitte - h) @ einheit(h - G.ruhe[s + 'ForeArm']) < 0.05)] = 'arm'
    lab = oklab(np.stack([median_filter(F[..., k], 5) for k in range(3)], -1))
    da = nr >= 0
    med = np.array([np.median(x, 0) if len(x) else [0, 0, 0] for x in np.split(lab[da][np.argsort(nr[da], kind='stable')], np.searchsorted(np.sort(nr[da]), np.arange(1, len(G.T))))])
    gr = np.bincount(nr[da], minlength=len(G.T)).astype(float)
    w = lambda *o: np.isin(ort, o)
    proto = {}
    proto['haut'] = haeufig(med[w('hand')], gr[w('hand')])
    # Hat der Scheitel den Farbton des Gesichts, trägt die Person eine Glatze. Dann geben die Brauen die Haarfarbe: das Dunkle vorn am Kopf
    kopf = G.P[G.ganz[:, G.namen.index('Head')] > 0.5]
    hoehe, vorn = (mitte[:, 1] - kopf[:, 1].min()) / np.ptp(kopf[:, 1]), mitte[:, 2] > np.quantile(kopf[:, 2], 0.6)
    oben, gesicht = [np.average(med[m], 0, gr[m] + 1e-6) for m in (w('kopf') & (hoehe > 0.85), w('kopf') & vorn & (hoehe > 0.15) & (hoehe < 0.5))]
    ton, satt, hell = [f(oben) - f(gesicht) for f in (lambda c: np.degrees(np.arctan2(c[2], c[1])), lambda c: np.log(np.hypot(c[1], c[2]) / c[0]), lambda c: np.log(c[0]))]
    G.glatze = bool(abs(ton) < 8 and abs(satt) < 0.25 and hell > -0.35)
    brauen = w('kopf') & vorn & (hoehe > 0.45) & (hoehe < 0.8)
    if G.glatze:
        d = lab[da & brauen[np.maximum(nr, 0)]]
        proto['haar'] = np.median(d[d[:, 0] < 0.65 * gesicht[0]], 0)
    else:
        proto['haar'] = haeufig(med[w('kopf')], gr[w('kopf')], [proto['haut']])
    print('  Glatze' if G.glatze else '  mit Haar', 'Scheitel', oben.round(3), 'Gesicht', gesicht.round(3))
    haupt = [proto['haut'], gesicht] + [proto['haar']] * (not G.glatze)      # Brauen gibt es am Kittel keine
    proto['kittel'] = haeufig(med[w('bauch', 'brust', 'hals')], gr[w('bauch', 'brust', 'hals')], haupt)
    proto['tuch'] = haeufig(med[w('brust', 'hals')], gr[w('brust', 'hals')], [*haupt, proto['kittel']], 0.075)
    proto['hose'] = haeufig(med[w('bein', 'wade')], gr[w('bein', 'wade')], [proto['kittel']], 0.03)
    proto['leder'] = haeufig(med[w('fuss')], gr[w('fuss')], [proto['hose']], 0.02)
    # Leinen ist hell und blass: Aufschläge, Bündchen, das Hemd unter dem Kittel. Ist das Tuch auch daraus, gehört alles zusammen und färbt sich mit
    hell = w('arm', 'brust', 'hals') & (med[:, 0] > 0.72) & (np.hypot(med[:, 1], med[:, 2]) < 0.062)
    proto['leinen'] = haeufig(med[hell], gr[hell]) if gr[hell].sum() > 0.002 * gr.sum() else None
    if proto['leinen'] is not None and proto['tuch'] is not None and np.linalg.norm((proto['leinen'] - proto['tuch']) * V(0.5, 1, 1)) < 0.05:
        proto['leinen'] = None
    for k, p in proto.items():
        print(f'  {k:7s}', None if p is None else p.round(3))
    kosten = np.full((*nr.shape, len(KLASSEN)), 9.0, np.float32)
    for j, k in enumerate(KLASSEN):
        p = proto.get(k)
        if p is None:
            continue
        # Heller und dunkler gehört noch dazu, ein anderer Farbton nicht. Je dunkler, desto blasser wird er
        e = 9
        # Die Haut ist im Gesicht oft dunkler als an den Händen. Zum Leder zählt auch die Schnalle aus Messing
        for p in (p, gesicht) if k == 'haut' else (p, V(0.62, 0.014, 0.068)) if k == 'leder' else (p,):
            satt = np.clip(lab[..., 0] / max(p[0], 0.05), 0.35, 1.3)
            c0, c = np.hypot(p[1], p[2]) * satt, np.hypot(lab[..., 1], lab[..., 2])
            quer = np.maximum((lab[..., 1] - p[1] * satt) ** 2 + (lab[..., 2] - p[2] * satt) ** 2 - (c - c0) ** 2, 0)
            e = np.minimum(e, np.sqrt((0.28 * (lab[..., 0] - p[0])) ** 2 + 0.4 * (c - c0) ** 2 + 2.5 * quer))
        frei = np.array([k in ERLAUBT[o] for o in ort]) & (brauen if k == 'haar' and G.glatze else True)
        kosten[..., j] = np.where(frei[np.maximum(nr, 0)], e, 9) + (0.05 * (ort == 'brust')[np.maximum(nr, 0)] if k == 'leder' else 0)      # über dem Gürtel ist Braunes eher Haut
    voll = np.maximum(gaussian_filter(da.astype(np.float32), 1.5), 1e-3)
    kosten = np.stack([np.full(nr.shape, 9.0, np.float32) if proto.get(n) is None else gaussian_filter(np.where(da, kosten[..., j], 0), 1.5) / voll for j, n in enumerate(KLASSEN)], -1)
    k = np.where(da, kosten.argmin(-1), -1)
    k = brauen_genau(G, nr, bary, lab, augen(G, nr, bary, lab, k, ort, kosten))
    # Hände: Zwischen den Fingern klebt der Hintergrund des Bilds, grau bis blau. Haut ist nie so blass
    hand = da & np.isin(ort, ['hand', 'arm'])[np.maximum(nr, 0)] & (k == KLASSEN.index('haut'))
    G.luecke = hand & (lab[..., 2] < 0.35 * proto['haut'][2]) & (lab[..., 0] > 0.2)
    G.luecke = binary_dilation(G.luecke, iterations=6) & hand
    # Kleine Flecken und dünne Striche gehören zu dem, was sie umgibt
    vorher = k.copy()
    rand, grenzt = np.zeros(k.shape, bool), np.zeros(k.shape, bool)
    for q in ((slice(1, None), slice(None)), (slice(None), slice(1, None))):
        z = tuple(slice(None, -1) if s.start else s for s in q)
        d = k[q] != k[z]
        rand[q] |= d
        rand[z] |= d
        d = d & (k[q] >= 0) & (k[z] >= 0)
        grenzt[q] |= d
        grenzt[z] |= d
    tief = distance_transform_edt(~rand) + 1
    weg = np.zeros(k.shape, bool)
    for j in range(len(KLASSEN) - 1):
        L, n = label(k == j)
        dick = np.zeros(n + 1)
        np.maximum.at(dick, L.ravel(), tief.ravel())
        gross = np.bincount(L.ravel(), minlength=n + 1)
        klein = ((gross < 260) | ((dick < 6) & (gross < 6000))) & (np.bincount(L.ravel(), grenzt.ravel(), n + 1) > 0)      # Was auf der Karte allein liegt, hat keine Umgebung
        klein[0] = False
        # Die Brauen sind auch dünn, sollen sich aber mit dem Haar färben
        weg |= klein[L] & ~((j == KLASSEN.index('haar')) & G.gesicht)
    q = distance_transform_edt(weg | ~da, return_distances=False, return_indices=True)
    k = np.where(weg, k[tuple(q)], k)
    # Helle und dunkle Stellen im gleichen Farbton sind gemalt, zum Beispiel Nähte. Fehler haben einen anderen
    richtung = np.stack([einheit(proto[n][1:]) if proto.get(n) is not None else V(1, 0) for n in KLASSEN])[np.maximum(k, 0)]
    G.verirrt = (k != vorher) & da & (np.abs(lab[..., 1] * richtung[..., 1] - lab[..., 2] * richtung[..., 0]) > 0.02)
    return k, ort, proto


# ------------------------------------------------------------------ Bild
GLATT = {'haut': 0.50, 'haar': 0.46, 'tuch': 0.12, 'kittel': 0.10, 'leinen': 0.08, 'hose': 0.08, 'leder': 0.36, 'auge': 0.95}


TREU = {'haut': 0.92, 'haar': 0.30, 'tuch': 0.0, 'kittel': 0.0}      # so viel vom Farbspiel bleibt, der Rest ist nur Helligkeit
HART = {'haut': 1.0, 'haar': 0.95, 'tuch': 0.72, 'kittel': 0.85}      # unter 1: weniger Unterschied zwischen hell und dunkel


def klein(B, n):
    f = B.shape[0] // n
    return B.reshape(n, f, n, f, -1).mean((1, 3)) if f > 1 else B.reshape(n, n, -1)


def male(G, nr, k, offen):
    """Zehn Felder untereinander: Farbe, Normale x und y, Schatten, fest (Augen), Glätte, und wie viel Haut, Haar, Tuch und Kittel eine Stelle ist.
    Die Farbe steht gegenüber der Farbe der Person da: Der Shader rechnet Bild × Ton, und mit den eigenen Tönen kommt genau das Bild von Meshy heraus"""
    da = nr >= 0
    F = linear(G.farbe.astype(float))
    licht = V(0.2126, 0.7152, 0.0722)
    offen2 = np.kron(offen, np.ones((nr.shape[0] // SEITE,) * 2))
    mittel = {}
    for j, n in enumerate(KLASSEN[:4]):
        m = (k == j) & (offen2 > 0.45) & ~G.verirrt & ~G.falsch & ~G.luecke
        mittel[n] = F[m].mean(0) if m.any() else V(0.2, 0.2, 0.2)
    # Fehler übermalen, weich aus der Umgebung derselben Art: im Gesicht alles Falsche, sonst verirrte Flecken, die viel heller oder dunkler sind
    for j in range(len(KLASSEN) - 1):
        m = (k == j) & da
        if not m.any():
            continue
        h = F @ licht / max((mittel.get(KLASSEN[j], np.median(F[m], 0)) @ licht), 1e-4)
        falsch = m & (G.falsch | binary_dilation(G.verirrt & m & ((h > 1.7) | (h < 0.4)), iterations=2))
        if falsch.any():
            gut = (m & ~falsch).astype(np.float32)
            g0, F0 = klein(gut, nr.shape[0] // 2)[..., 0], klein(F * gut[..., None], nr.shape[0] // 2)      # weich ist auch in halber Auflösung weich
            y, x = np.nonzero(falsch)
            for weit in (2, 6, 20):
                g = gaussian_filter(g0, weit)[y // 2, x // 2]
                ok = (g > 0.02) & falsch[y, x]
                F[y[ok], x[ok]] = np.stack([gaussian_filter(F0[..., c], weit)[y[ok] // 2, x[ok] // 2] for c in range(3)], -1) / g[ok, None]
                falsch[y[ok], x[ok]] = False
                if not falsch.any():
                    break
    F[G.luecke] = mittel['haut'] * V(0.34, 0.27, 0.24)
    F = np.where(binary_dilation(G.luecke, iterations=5)[..., None] & da[..., None], gaussian_filter(np.where(da[..., None], F, 0), (2.5, 2.5, 0)) / np.maximum(gaussian_filter(da.astype(float), 2.5), 1e-3)[..., None], F) if G.luecke.any() else F
    for j, n in enumerate(KLASSEN[:4]):
        m, treu, hart = k == j, TREU[n], HART[n]
        r = F[m] / np.maximum(mittel[n], 1e-4)
        h = (F[m] @ licht / max(mittel[n] @ licht, 1e-4))[:, None]
        F[m] = mittel[n] * np.maximum(h + (r - h) * treu, 0) ** hart
    q = distance_transform_edt(~da, return_distances=False, return_indices=True)      # über die Ränder der Karten hinaus füllen
    F, K_ = F[tuple(q)], k[tuple(q)]
    W = np.stack([K_ == j for j in range(4)], -1).astype(float)
    lid = np.zeros(nr.shape)
    if (G.lid > 0).any():
        zum, i = distance_transform_edt(G.lid <= 0, return_indices=True)
        lid = np.where(zum < 5, G.lid[tuple(i)], 0)
    rau = G.rau[..., 1][tuple(q)]
    gl = np.choose(K_, [GLATT[n] for n in KLASSEN])
    gl = np.clip(gl + np.where(np.isin(K_, [0, 1, 6]), (np.median(rau[da]) - rau) * 0.9, 0), 0, 0.6)
    gl = np.where(binary_dilation(G.lidrand & da, iterations=4)[tuple(q)] | (K_ == 7), 0.95, gl)      # So glatt ist sonst nichts: Daran erkennt der Shader, was das Lid deckt
    N = (G.normal * 2 - 1)[tuple(q)]
    F, W, fest, gl = klein(F, SEITE), klein(W, SEITE), klein(lid, SEITE)[..., 0], klein(gl, SEITE)[..., 0]
    N = einheit(klein(N, SEITE))
    W = np.round(W * 255) / 255
    eigen = {}
    hell = klein(np.where(da, 1.0, 0.0), SEITE)[..., 0] * offen
    for j, n in enumerate(KLASSEN[:4]):
        g = (W[..., j] > 0.9) * hell
        eigen[n] = np.clip((F * g[..., None]).sum((0, 1)) / max(g.sum(), 1e-6), 0, 1)
    T = np.stack([eigen[n] for n in KLASSEN[:4]])      # Töne der Person, linear
    ton = 1 - W.sum(-1, keepdims=True) + W @ T / 0.2176      # (2 × ½)^2.2 ist 1: Eine mittlere Stelle steht mit 0.5 im Bild
    C = bildschirm(np.clip(F / ton, 0, 1))
    print('  zu hell für das Bild: %.2f %%' % (100 * ((F / ton).max(-1) > 1).mean()))
    felder = [C, N[..., 0] * 0.5 + 0.5, N[..., 1] * 0.5 + 0.5, offen, fest, gl] + [W[..., j] for j in range(4)]
    B = np.concatenate([f if f.ndim == 3 else np.repeat(f[..., None], 3, -1) for f in felder])
    return np.round(np.clip(B, 0, 1) * 255).astype(np.uint8), {n: '#%02x%02x%02x' % tuple(np.round(c ** (1 / 2.2) * 255).astype(int)) for n, c in eigen.items()}


# ------------------------------------------------------------------ Knochen
def meine():
    """Die Knochen der eigenen Figur. figur: vom Boden aus, arm: der rechte, das Handgelenk im Ursprung. n Name, e Eltern, o Ort (m), bei Fingern d Richtung, u oben, b so weit gebeugt (Grad), l Länge, r Dicke"""
    return json.load(open(os.path.join(HIER, 'skelett.json'), encoding='utf8'))


def matrix(R=np.eye(3), t=(0, 0, 0)):
    M = np.eye(4)
    M[:3, :3], M[:3, 3] = R, t
    return M


def von_nach(a, b):
    """Kleinste Drehung, die a auf b legt"""
    a, b = einheit(V(*a)), einheit(V(*b))
    v, c = np.cross(a, b), a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def glied(A, B, a, b, vor=np.eye(3), k=1.0):
    """Legt das Glied A–B aus der T-Haltung auf a–b: drehen, die Länge anpassen, die Dicke lassen"""
    d, z = vor @ (B - A) * k, V(*b) - V(*a)
    e = einheit(z)
    L = np.eye(3) + np.outer(e, e) * (np.linalg.norm(z) / np.linalg.norm(d) - 1)
    R = L @ von_nach(d, z) @ vor * k
    return matrix(R, V(*a) - R @ A), np.linalg.norm(z) / np.linalg.norm(d)


def schnitt(Q, T, ort, z):
    """Eine Ebene quer durch die Hand: je Finger, den sie trifft, sein Umriss als [Mitte, Breite, Höhe]"""
    punkt, L = {}, []
    for d in T[(Q[T, 2] < z).any(1) & (Q[T, 2] >= z).any(1)]:
        k = []
        for i, j in ((d[0], d[1]), (d[1], d[2]), (d[2], d[0])):
            if (Q[i, 2] < z) != (Q[j, 2] < z):
                s = (min(ort[i], ort[j]), max(ort[i], ort[j]))
                punkt[s] = Q[i] + (Q[j] - Q[i]) * (z - Q[i, 2]) / (Q[j, 2] - Q[i, 2])
                k.append(s)
        L.append(k)
    nr = {s: i for i, s in enumerate(punkt)}
    if not nr:
        return []
    P = np.array(list(punkt.values()))
    ab = np.array([[nr[k[0]], nr[k[1]]] for k in L])
    n, teil = connected_components(coo_matrix((np.ones(len(ab)), ab.T), (len(P),) * 2), directed=False)
    aus = []
    for i in range(n):
        m = ab[teil[ab[:, 0]] == i]
        l = np.linalg.norm(P[m[:, 0]] - P[m[:, 1]], axis=1)
        q = P[teil == i]
        aus.append([(P[m].mean(1) * l[:, None]).sum(0) / max(l.sum(), 1e-9), *np.ptp(q[:, :2], 0)])
    return sorted(aus, key=lambda a: a[0][0])


def finger_rillen(G, Q, dran):
    """Zusammengewachsene Finger: Die Rillen dazwischen zeigen, wo einer aufhört und der nächste beginnt. Ich messe überall, wie dick die Hand ist, und suche die drei Geraden, auf denen sie am deutlichsten einsinkt.
    Gibt dasselbe wie finger_einzeln()"""
    s, spitze = 0.001, Q[dran, 2].min()
    x0, nx, nz = Q[dran, 0].min() - s, int(np.ptp(Q[dran, 0]) / s) + 3, 170
    X, Z = x0 + s * np.arange(nx), spitze + s * np.arange(nz)
    oben, unten = np.full((nz, nx), -9.0), np.full((nz, nx), 9.0)
    for a, b, c in Q[G.T[dran[G.T].all(1)]]:
        d = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])
        i0, i1 = [int(np.clip(f((min if f is np.floor else max)(a[0], b[0], c[0]) / s - x0 / s), 0, nx)) for f in (np.floor, np.ceil)]
        j0, j1 = [int(np.clip(f((min if f is np.floor else max)(a[2], b[2], c[2]) / s - spitze / s), 0, nz)) for f in (np.floor, np.ceil)]
        if abs(d) < 1e-12 or i0 >= i1 or j0 >= j1:
            continue
        x, z = np.meshgrid(X[i0:i1], Z[j0:j1])
        v = ((x - a[0]) * (c[2] - a[2]) - (z - a[2]) * (c[0] - a[0])) / d
        w = ((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0])) / d
        y = np.where((v >= -1e-6) & (w >= -1e-6) & (v + w <= 1 + 1e-6), a[1] + v * (b[1] - a[1]) + w * (c[1] - a[1]), np.nan)
        oben[j0:j1, i0:i1], unten[j0:j1, i0:i1] = np.fmax(oben[j0:j1, i0:i1], y), np.fmin(unten[j0:j1, i0:i1], y)
    da = oben > unten
    dick = np.where(da, oben - unten, 0)
    n = 17      # so weit links und rechts einer Rille liegt die dickste Stelle eines Fingers
    neben = lambda r: np.max([np.pad(dick, ((0, 0), (n, n)))[:, n + r * i: n + r * i + nx] for i in range(1, n)], 0)
    links, rechts = neben(-1), neben(1)
    tief = np.where((links > 0.012) & (rechts > 0.012), np.minimum(links, rechts) - dick, np.nan)
    zeilen = np.arange(15, 105)
    kandidaten = []
    for q in np.arange(-0.24, 0.241, 0.02):
        for i in range(12, nx - 12):
            k = np.round(i + q * (zeilen - 60)).astype(int)
            ok = (k >= 0) & (k < nx)
            w = tief[zeilen[ok], k[ok]]
            if np.isfinite(w).sum() > 45:
                kandidaten.append((np.nanmean(np.clip(w, 0, 0.02)), i, q))
    rillen = []
    for k in sorted(kandidaten, reverse=True):
        if all(min(abs(k[1] + k[2] * z - r[1] - r[2] * z) for z in (-45, 0, 45)) > 17 for r in rillen):
            rillen.append(k)
        if len(rillen) == 3:
            break
    if len(rillen) < 3 or rillen[-1][0] < 0.0015:
        return Q, [], None, 0, spitze
    rillen.sort(key=lambda r: r[1])
    bei = lambda r, z: X[0] + s * (r[1] + r[2] * ((z - spitze) / s - 60))
    enden = []
    for r in rillen:      # bis hier sinkt sie ein
        k = np.clip(np.round(r[1] + r[2] * (np.arange(nz) - 60)).astype(int), 0, nx - 1)
        w = gaussian_filter1d(np.nan_to_num(tief[np.arange(nz), k]), 2)
        enden.append(Z[np.flatnonzero(w[:140] > 0.003).max()])
    netz = float(np.median(enden))
    grenzen = np.stack([bei(r, Q[:, 2]) for r in rillen], 1)
    ueber = glatt(-0.004, 0.004, Q[:, :1] - grenzen)      # was genau in der Rille liegt, gehört beiden
    nah = np.stack([1 - ueber[:, 0], ueber[:, 0] * (1 - ueber[:, 1]), ueber[:, 1] * (1 - ueber[:, 2]), ueber[:, 2]], 1)
    aus = []
    for j in range(4):
        L = []
        for z in range(6, int((netz - spitze) / s)):
            a, b = [int(np.clip((bei(rillen[i], Z[z]) - X[0]) / s, 0, nx)) if 0 <= i < 3 else e for i, e in ((j - 1, 0), (j, nx))]
            k = np.flatnonzero(da[z, a:b]) + a
            if len(k) > 8:
                m = k[len(k) // 4: -len(k) // 4 or None]
                L.append([X[k].mean(), (oben[z, m] + unten[z, m]).mean() / 2, Z[z], np.ptp(X[k]), dick[z, k].max()])
        L = np.array(L)
        A = np.stack([np.ones(len(L)), L[:, 2]], 1)
        x, y = [np.linalg.lstsq(A, L[:, c], rcond=None)[0] for c in (0, 1)]
        achse = lambda z, x=x, y=y: V(x[0] + x[1] * z, y[0] + y[1] * z, z)
        ende = Q[dran & (nah[:, j] > 0.6), 2].min()
        aus.append([achse(netz), achse(ende), float((L[:, 3] + L[:, 4]).mean()) / 4])
    print('  Finger zusammengewachsen, Rillen %s mm tief, bis' % np.round([r[0] * 1000 for r in rillen], 1), np.round(enden, 3))
    return Q, aus, nah, netz + 0.020, spitze


def finger_einzeln(G, seite, H):
    """Die Finger einer Hand, wenn sie getrennt sind. Meshys Knochen sitzen oft zu weit vorn, darum lese ich alles aus dem Netz: Scheibe um Scheibe, bis die Finger zusammenwachsen.
    H: aus dem Modell in den Raum der Hand. Gibt alle Ecken in diesem Raum (links gespiegelt), die Finger vom Zeigefinger an [Punkt auf der Achse, Spitze, halbe Dicke], zu welchem Finger jede Ecke gehört, und wo Knöchel und Spitzen liegen"""
    g = lambda *n: sum(G.ganz[:, i] for i, m in enumerate(G.namen) if m.startswith(seite + 'Hand') and any(x in m for x in n))
    Q = (G.P @ H[:3, :3].T + H[:3, 3]) * V(1 if seite == 'Right' else -1, 1, 1)
    dran = (sum(G.ganz[:, i] for i, m in enumerate(G.namen) if m.startswith(seite + 'Hand')) > 0.5) & (g('Thumb') < 0.5)
    T = G.T[dran[G.T].all(1)]
    spitze = Q[dran, 2].min()
    stufen = np.arange(spitze + 0.002, spitze + 0.115, 0.001)
    alle = [schnitt(Q, T, G.ort, z) for z in stufen]
    vier = [i for i, a in enumerate(alle) if len(a) == 4]
    if len(vier) < 8:
        return finger_rillen(G, Q, dran)
    netz = stufen[max(vier)]      # hier wachsen sie zusammen
    bahn = [[alle[max(vier)][j]] for j in range(4)]
    for i in range(max(vier) - 1, -1, -1):
        for a in alle[i]:
            j = int(np.argmin([np.hypot(*(b[-1][0] - a[0])[:2]) for b in bahn]))
            if np.hypot(*(bahn[j][-1][0] - a[0])[:2]) < 0.006:
                bahn[j].append(a)
    # Welche Ecken gehören wozu? Vor dem Zusammenwachsen hängen die Finger nicht aneinander
    vorn = dran & (Q[:, 2] < netz)
    k = np.concatenate([G.ort[G.T[:, [0, 1]]], G.ort[G.T[:, [1, 2]]]])[np.concatenate([vorn[G.T[:, [0, 1]]].all(1), vorn[G.T[:, [1, 2]]].all(1)])]
    teil = connected_components(coo_matrix((np.ones(len(k)), k.T), (G.ort.max() + 1,) * 2), directed=False)[1][G.ort]
    aus, nah = [], np.zeros((len(Q), 4))
    for j, b in enumerate(bahn):
        M = np.array([a[0] for a in b])
        A = np.stack([np.ones(len(M)), M[:, 2]], 1)
        x, y = [np.linalg.lstsq(A, M[:, c], rcond=None)[0] for c in (0, 1)]
        achse = lambda z, x=x, y=y: np.stack([x[0] + x[1] * z, y[0] + y[1] * z, z], -1)
        dick = float(np.mean([a[1] + a[2] for a in b[len(b) // 4: -len(b) // 4]])) / 4
        q = Q[vorn]
        m = np.bincount(teil[vorn][np.linalg.norm(q - achse(q[:, 2]), axis=1) < 1.4 * dick]).argmax()
        nah[:, j] = vorn & (teil == m)
        ende = Q[nah[:, j] > 0, 2].min()
        aus.append([achse(netz), achse(ende), dick, achse])
    weit = np.stack([np.linalg.norm(Q - a[3](Q[:, 2]), axis=1) for a in aus], 1)
    i = np.argsort(weit, 1)
    eins, zwei = np.take_along_axis(weit, i, 1)[:, :2].T
    halb = 0.5 * glatt(0.62, 0.95, eins / np.maximum(zwei, 1e-9))      # genau zwischen zwei Fingern gehört eine Ecke beiden
    W = np.zeros_like(nah)
    np.put_along_axis(W, i[:, :1], (1 - halb)[:, None], 1)
    np.put_along_axis(W, i[:, 1:2], halb[:, None], 1)
    nah = np.where(nah.sum(1, keepdims=True) > 0, nah, W)
    return Q, [a[:3] for a in aus], nah, netz + 0.020, spitze


def finger_finden(G):
    """Manchen Figuren gibt Meshy keine Fingerknochen, obwohl die Finger da sind. Dann lese ich sie aus dem Netz: Scheiben quer durch die Hand zeigen den Daumen und vier Finger. Daraus werden dieselben Knochen wie bei den anderen.
    Die Daumen zeigen dabei nach vorn"""
    if any('HandMiddle' in n or 'HandIndex' in n for n in G.namen):
        return
    J = G.ruhe
    G.ort = np.unique(np.round(G.P * 1e4).astype(int), axis=0, return_inverse=True)[1].ravel()
    for w, x in (('Right', 1), ('Left', -1)):
        h, i = J[w + 'Hand'], G.namen.index(w + 'Hand')
        nah = G.ganz[:, i] > 0.5
        weit = np.linalg.norm(G.P - h, axis=1)
        f = einheit(G.P[nah & (weit > np.quantile(weit[nah], 0.9))].mean(0) - h)
        quer = einheit(V(0, 0, 1) - f[2] * f)
        R = np.stack([-quer, np.cross(f, quer) * x, -f])
        Q = (G.P - h) @ R.T
        zurueck = lambda q: h + q @ R
        # Der Daumen: die Scheiben zeigen links neben der Handfläche einen kleinen Kreis. Ihm nach bis zur Spitze
        stufen = np.arange(-0.03, Q[nah, 2].min(), -0.001)
        T, spur = G.T[nah[G.T].all(1)], []
        for z in stufen:
            a = schnitt(Q, T, G.ort, z)
            if not spur:
                breit = max(a, key=lambda k: k[1]) if a else None
                links = [k for k in a if k[0][0] < breit[0][0] - 0.5 * breit[1] + 0.01 and k[1] < 0.6 * breit[1] and k[1] + k[2] > 0.02] if a else []
                if links:
                    spur.append(links[0])
            else:
                k = min(a, key=lambda k: np.linalg.norm(k[0] - spur[-1][0]), default=None)
                if k is None or np.linalg.norm(k[0] - spur[-1][0]) > 0.006:
                    break
                spur.append(k)
        assert len(spur) > 12, f'{w}: keinen Daumen gefunden ({len(spur)} Scheiben)'
        C = np.array([k[0] for k in spur])
        d, dick = einheit(C[-1] - C[0]), float(np.median([k[1] + k[2] for k in spur])) / 4
        vor = nah & (Q[:, 2] < C[0, 2])
        k = np.concatenate([G.ort[G.T[:, [0, 1]]], G.ort[G.T[:, [1, 2]]]])[np.concatenate([vor[G.T[:, [0, 1]]].all(1), vor[G.T[:, [1, 2]]].all(1)])]
        teil = connected_components(coo_matrix((np.ones(len(k)), k.T), (G.ort.max() + 1,) * 2), directed=False)[1][G.ort]
        q = np.abs((Q - C[0]) - ((Q - C[0]) @ d)[:, None] * d)
        am = np.linalg.norm(q, axis=1)
        frei = vor & (teil == np.bincount(teil[vor & (am < 1.6 * dick)]).argmax())      # der Teil, der vor der Hand steht
        hinten = -(Q - C[0]) @ d      # von dort zum Handgelenk hin läuft er in den Ballen aus
        g = np.where(frei, 1.0, glatt(0.045, 0.0, hinten) * glatt(2.6 * dick, 1.3 * dick, am) * (hinten > -0.01)) * nah
        G.namen.append(w + 'HandThumb1')
        G.ganz = np.concatenate([G.ganz, (G.ganz[:, i] * g)[:, None]], 1)
        G.ganz[:, i] *= 1 - g
        m = C[0] - d * 0.018
        J[w + 'HandThumb2'], J[w + 'HandThumb1'] = zurueck(m), zurueck(m - einheit(d + V(0.1, 0.05, -0.35)) * 0.05)
        F = finger_einzeln(G, w, matrix(R * V(x, 1, 1)[:, None], -(R * V(x, 1, 1)[:, None]) @ h))[1]
        assert len(F) == 4, f'{w}: nicht vier Finger gefunden'
        for n, (a, e, _) in zip(FINGER, F):
            J[f'{w}Hand{n}1'] = zurueck(a + einheit(a - e) * 0.02)
        print('  Finger', w, 'aus dem Netz: Daumen %.0f mm frei, %d Ecken' % (np.linalg.norm(C[-1] - C[0]) * 1000, frei.sum()))


def haeute(G, seite, H):
    """Zwischen den Fingern spannt Meshy dünne Häute auf. Ihre Ecken rücken zurück, bis dorthin, wo die Hand wieder so dick ist wie ein Finger"""
    Q, F, nah, _, spitze = finger_einzeln(G, seite, H)
    if not F or ((nah > 0.05).sum(1) > 1)[nah.max(1) < 0.95].mean() > 2:
        return
    dran = (sum(G.ganz[:, i] for i, m in enumerate(G.namen) if m.startswith(seite + 'Hand')) > 0.5) & (sum(G.ganz[:, i] for i, m in enumerate(G.namen) if m.startswith(seite + 'HandThumb')) < 0.5)
    T = G.T[dran[G.T].all(1)]
    achse = [lambda z, a=f[0], b=f[1]: a + (b - a) * ((z - a[2]) / (b[2] - a[2]))[..., None] for f in F]
    neu = Q.copy()
    for j in range(3):
        mitte = lambda z: (achse[j](z) + achse[j + 1](z)) / 2
        stufen = np.arange(F[j][0][2] + 0.05, max(F[j][1][2], F[j + 1][1][2]), -0.001)
        dicke = []
        for z in stufen:
            y = kreuzt(Q, T, z, mitte(np.array(z))[0])
            dicke.append(np.ptp(y) if len(y) > 1 else 0)
        dicke = np.array(dicke)
        voll = np.flatnonzero(dicke > 0.62 * (F[j][2] + F[j + 1][2]) * 2 / 2)
        haut = np.flatnonzero(dicke > 0)
        if not len(voll) or haut.max() - voll.max() < 4:
            continue
        aussen = stufen[voll.max()]
        a, b = achse[j](Q[:, 2])[:, 0], achse[j + 1](Q[:, 2])[:, 0]
        anteil = (Q[:, 0] - a) / np.maximum(b - a, 1e-6)
        m = dran & (anteil > 0.28) & (anteil < 0.72) & (Q[:, 2] < aussen - 0.003) & (Q[:, 2] > stufen[haut.max()] - 0.003)
        neu[m, 2] = aussen - 0.003 + 0.12 * (Q[m, 2] - aussen)
        print('  Haut', seite, j, '%.0f mm zurück, %d Ecken' % ((aussen - stufen[haut.max()]) * 1000, len(np.unique(G.ort[m]))))
    weg = np.flatnonzero(np.abs(neu[:, 2] - Q[:, 2]) > 1e-6)
    R = H[:3, :3]
    G.P[weg] = (neu[weg] * V(1 if seite == 'Right' else -1, 1, 1) - H[:3, 3]) @ np.linalg.inv(R).T
    # Neue Normalen für alles, was daran hängt
    um = np.unique(G.T[np.isin(G.ort[G.T], np.unique(G.ort[weg])).any(1)])
    a, b, c = G.P[G.T[:, 0]], G.P[G.T[:, 1]], G.P[G.T[:, 2]]
    f = np.cross(b - a, c - a)
    N = np.zeros((G.ort.max() + 1, 3))
    for i in range(3):
        np.add.at(N, G.ort[G.T[:, i]], f)
    G.N[um] = einheit(N[G.ort[um]])


def kreuzt(Q, T, z, x):
    """Höhen, in denen die Gerade (x, ·, z) das Netz trifft"""
    P = Q[T]
    a, b, c = [P[:, i][:, [0, 2]] for i in range(3)]
    d = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    ok = np.abs(d) > 1e-12
    d = np.where(ok, d, 1)
    v = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (z - a[:, 1]) * (c[:, 0] - a[:, 0])) / d
    w = ((b[:, 0] - a[:, 0]) * (z - a[:, 1]) - (b[:, 1] - a[:, 1]) * (x - a[:, 0])) / d
    m = ok & (v >= 0) & (w >= 0) & (v + w <= 1)
    return (P[m, 0, 1] * (1 - v[m] - w[m]) + P[m, 1, 1] * v[m] + P[m, 2, 1] * w[m])


def finger(G, seite, H):
    """Die Finger einer Hand, nur aus dem Netz. Meshy lässt sie manchmal bis fast zu den Spitzen zusammenwachsen und gibt ihnen nur gemeinsame Knochen. Dann teile ich die Hand nach den Spitzen in vier Bahnen.
    H: aus dem Modell in den Raum der Hand. Gibt dasselbe zurück wie finger_einzeln()"""
    if seite + 'HandPinky1' in G.ruhe:
        return finger_einzeln(G, seite, H)
    w = sum(G.ganz[:, i] for i, n in enumerate(G.namen) if n.startswith(seite + 'Hand') and 'Thumb' not in n and n != seite + 'Hand')
    Q = (G.P @ H[:3, :3].T + H[:3, 3]) * V(1 if seite == 'Right' else -1, 1, 1)
    vorn = w > 0.5
    spitze, knoechel = Q[vorn, 2].min(), Q[vorn, 2].max()
    t = (Q[:, 2] - knoechel) / (spitze - knoechel)
    e = Q[vorn & (t > 0.74)]
    links, rechts = Q[vorn, 0].min(), Q[vorn, 0].max()
    x = np.unique(np.round(e[:, 0], 4))
    luecken = (x[1:] + x[:-1]) / 2
    grenzen = np.array([luecken[np.abs(luecken - (links + (rechts - links) * j / 4)).argmin()] for j in (1, 2, 3)])
    bahn = np.searchsorted(grenzen, Q[:, 0])
    c = (np.r_[links, grenzen] + np.r_[grenzen, rechts]) / 2
    aus = []
    for j in range(4):
        q, r = Q[vorn & (bahn == j)], Q[vorn & (t > 0.32) & (t < 0.72) & (np.abs(Q[:, 0] - c[j]) < 0.62 * (rechts - links) / 4)]
        q = q[q[:, 2] < q[:, 2].min() + 0.02] if len(q) else q      # der kleine Finger ist kürzer
        if len(q) < 2 or len(r) < 3:
            return Q, [], None, knoechel, spitze
        o = lambda x: (x.min(0) + x.max(0)) / 2
        aus.append([V(o(r)[0], o(r)[1], r[:, 2].mean()), V(o(q)[0], o(q)[1], q[:, 2].min()), float(np.ptp(q[:, 0]) + np.ptp(q[:, 1])) / 4])
    ueber = [glatt(-0.004, 0.004, Q[:, 0] - g_) for g_ in grenzen]      # Ecken genau zwischen zwei Fingern gehören beiden
    nah = np.stack([1 - ueber[0], ueber[0] * (1 - ueber[1]), ueber[1] * (1 - ueber[2]), ueber[2]], 1)
    return Q, aus, nah, knoechel, spitze      # Daumen und Zeigefinger liegen bei −x


def skelett(G, FARBKLASSE):
    """Baut für jeden meiner Knochen die Matrix aus der T-Haltung in seinen Raum, und die Gewichte"""
    S = meine()
    figur, arm = [dict(b) for b in S['figur']], [dict(b) for b in S['arm']]
    nr = {b['n']: i for i, b in enumerate(figur)}
    ab = {'R': len(figur), 'L': len(figur) + len(arm)}
    nr |= {f"{b['n']}{s}": ab[s] + i for s in 'RL' for i, b in enumerate(arm)}
    o = {b['n']: V(*b['o']) for b in figur}
    k = HUEFTE / G.ruhe['LeftUpLeg'][1]
    J = G.ruhe
    M, grund = {}, matrix(np.eye(3) * k)
    for n in ('huefte', 'ruecken', 'brust', 'hals', 'kopf', 'schulterL', 'schulterR'):
        M[n] = grund
    for s, w in (('L', 'Left'), ('R', 'Right')):
        M['bein' + s], a = glied(J[w + 'UpLeg'], J[w + 'Leg'], o['bein' + s], o['knie' + s], k=k)
        M['knie' + s], b = glied(J[w + 'Leg'], J[w + 'Foot'], o['knie' + s], o['fuss' + s], k=k)
        M['fuss' + s] = M['zehen' + s] = matrix(np.eye(3) * k, o['fuss' + s] - J[w + 'Foot'] * k)
        print('  Bein', s, 'Oberschenkel ×%.2f, Unterschenkel ×%.2f' % (a, b))
    # Arme: im Raum des Arms, Finger nach −z, Handrücken nach +y
    vor = {'R': V([0, 0, -1], [0, 1, 0], [1, 0, 0]), 'L': V([0, 0, 1], [0, 1, 0], [-1, 0, 0])}
    F_ = {}
    ZK, BOGEN = -0.0885, (0.0015, -0.0025, 0.0005, 0.0085)      # hier liegen die Knöchel der eigenen Hand, und so weit daneben die einzelnen
    for s, w in (('R', 'Right'), ('L', 'Left')):
        einzeln = w + 'HandPinky1' in J
        if einzeln:      # in der A-Haltung zeigt die Hand schräg nach unten: Finger, Daumenseite und Handrücken geben ihren Raum
            f = einheit(np.mean([J[f'{w}Hand{n}1'] for n in FINGER], 0) - J[w + 'Hand'])
            quer = J[w + 'HandIndex1'] - J[w + 'HandPinky1']
            quer = einheit(quer - (quer @ f) * f) * (1 if s == 'R' else -1)
            gerade = np.stack([-quer, np.cross(f, quer), -f]) * k
        else:
            hin = einheit(vor[s] @ (J[w + 'HandMiddle1'] - J[w + 'Hand']))
            gerade = (vor[s] if hin @ V(0, 0, -1) > 0.96 else von_nach(hin, (0, 0, -1)) @ vor[s]) * k
        roh = matrix(gerade, -gerade @ J[w + 'Hand'])
        if einzeln:
            haeute(G, w, roh)
        Q, F, _, knoechel, spitze = finger(G, w, roh)
        hand = G.ganz[:, G.namen.index(w + 'Hand')] > 0.5
        an = np.flatnonzero((hand | (sum(G.ganz[:, i] for i, n in enumerate(G.namen) if n.startswith(w + 'Hand') and 'Thumb' not in n) > 0.5)) & (Q[:, 2] < knoechel + 0.012)) if einzeln else np.flatnonzero(sum(G.ganz[:, G.namen.index(w + n)] for n in ('HandMiddle1', 'HandMiddle3')) > 0.5)
        fl = an[Q[an, 2] > knoechel - 0.02]      # so dick ist die Hand bei den Knöcheln
        mitte = V((Q[an, 0].min() + Q[an, 0].max()) / 2, Q[fl, 1].min() + FLAECHE / HANDMASS, knoechel)      # die Handfläche liegt so tief wie bei der eigenen Hand
        mitte[0] *= 1 if s == 'R' else -1
        H = matrix(np.eye(3) * HANDMASS, V(0, 0, ZK) - mitte * HANDMASS) @ roh
        Q_, F, nah = finger(G, w, H)[:3]
        F_[s] = (H, F, Q_, nah)
        print('  Hand', s, len(F), 'Finger, Handteller %.3f, Finger %.3f, breit %.3f, dick %.3f' % (-knoechel * HANDMASS, (knoechel - spitze) * HANDMASS, np.ptp(Q[an, 0]) * HANDMASS, np.ptp(Q[fl, 1]) * HANDMASS))
    wz = float(np.mean([(F_[s][0] @ np.append(J[w + 'Hand'], 1))[2] for s, w in (('R', 'Right'), ('L', 'Left'))]))
    l1, l2 = [np.mean([np.linalg.norm(J[w + a] - J[w + b]) for w in ('Left', 'Right')]) for a, b in (('Arm', 'ForeArm'), ('ForeArm', 'Hand'))]
    ze = wz + (ARM - wz) * l2 / (l1 + l2)
    an = {b['n']: b for b in arm}
    an['oberarm']['o'], an['unterarm']['o'], an['hand']['o'] = [0, 0, ARM], [0, 0, ze], [0, 0, wz]
    for s, w in (('R', 'Right'), ('L', 'Left')):
        hw = (F_[s][0] @ np.append(J[w + 'Hand'], 1))[:3]
        M['oberarm' + s], a = glied(J[w + 'Arm'], J[w + 'ForeArm'], (0, 0, ARM), (0, 0, ze), vor[s], k)
        M['unterarm' + s], b = glied(J[w + 'ForeArm'], J[w + 'Hand'], (0, 0, ze), (0, 0, wz), vor[s], k)
        M['hand' + s] = F_[s][0]
        print('  Arm', s, 'Oberarm ×%.2f, Unterarm ×%.2f, Handgelenk bei' % (a, b), hw.round(4), 'statt', round(wz, 4))
    # Finger: Gelenke aus dem Netz, beide Hände gemittelt
    NAMEN = ['zeige', 'mittel', 'ring', 'klein']
    neu = {}
    if all(len(F_[s][1]) == 4 for s in 'RL'):
        for j, n in enumerate(NAMEN):
            mitte, ende, r = [np.mean([F_[s][1][j][q] for s in 'RL'], 0) for q in range(3)]
            bis = lambda m, e, z: m + (m - e) / (m[2] - e[2]) * (z - m[2])
            if einzeln:      # Gespreizte Finger rücken zusammen, sonst bliebe auch die Faust gespreizt: Jeder dreht sich um seinen Knöchel
                zk = ZK + BOGEN[j]
                wurzel = bis(mitte, ende, zk)
                d = ende - wurzel
                l = np.linalg.norm(d)
                w_ = 0.35 * np.arctan2(d[0], -d[2])
                d = einheit(V(np.sin(w_) * np.hypot(d[0], d[2]), d[1], -np.cos(w_) * np.hypot(d[0], d[2])))
                mitte, ende = wurzel + d * l * 0.48, wurzel + d * l
                for s, x in (('R', 1), ('L', -1)):
                    m_, e_ = F_[s][1][j][:2]
                    a_, S_ = bis(m_, e_, zk), np.diag([x, 1.0, 1.0, 1.0])
                    R_ = von_nach(e_ - a_, d)
                    for q in '123':
                        M[n + q + s] = S_ @ matrix(R_, wurzel - R_ @ a_) @ S_ @ F_[s][0]
            else:
                wurzel = bis(mitte, ende, ZK)
            neu[n] = (wurzel, mitte, ende, r)
            print('  Finger', n, 'Wurzel', wurzel.round(4), 'Mitte', mitte.round(4), 'Spitze', ende.round(4), 'dick', round(float(r) * 2, 4))
    def setze(b, a, e, r0, r1, beuge, u=None):
        d = einheit(e - a)
        u = V(0, 1, 0) if u is None else u
        u = einheit(u - (u @ d) * d)
        b.update(o=[round(float(x), 5) for x in a], d=[round(float(x), 5) for x in d], u=[round(float(x), 5) for x in u], l=round(float(np.linalg.norm(e - a)), 5), r=[round(float(r0), 5), round(float(r1), 5)], b=round(float(beuge), 1))
    neig = lambda d: float(np.degrees(np.arctan2(-d[1], -d[2])))
    for n, (a, m, e, r) in neu.items():
        h = (m + e) / 2
        setze(an[n + '1'], a, m, r, r, neig(m - a)), setze(an[n + '2'], m, h, r, r, neig(e - m) - neig(m - a)), setze(an[n + '3'], h, e, r, r, 0)
    # Daumen
    D = []
    for s, w in (('R', 'Right'), ('L', 'Left')):
        H, _, Q, _ = F_[s]
        x = V(1 if s == 'R' else -1, 1, 1)
        q = Q[sum(G.ganz[:, i] for i, n in enumerate(G.namen) if n.startswith(w + 'HandThumb')) > 0.5]
        J_ = [(H @ np.append(J[w + f'HandThumb{i}'], 1))[:3] * x for i in ((1, 2) if einzeln else (1, 3))]
        weit = (q - J_[1]) @ einheit(J_[1] - J_[0]) if einzeln else -q[:, 2]
        ende = q[weit > weit.max() - 0.012]
        D.append([*J_, ende.mean(0), (np.ptp(ende[:, 0]) + np.ptp(ende[:, 1])) / 4 if not einzeln else 0.0125])
    a, m, e, r = [np.mean([d[j] for d in D], 0) for j in range(4)]
    print('  Daumen', a.round(4), m.round(4), e.round(4), 'dick', round(r * 2, 4))
    u = V(-0.65, 0.73, 0.2)
    h = m + (e - m) * 0.55
    setze(an['daumen1'], a, m, r, r, 0, u), setze(an['daumen2'], m, h, r, r, 0, u), setze(an['daumen3'], h, e, r, r, 0, u)
    for s in 'RL':
        for b in arm[3:]:
            M.setdefault(b['n'] + s, M['hand' + s])
    # Aus dem Raum des Netzes in den Raum des Knochens
    B = np.zeros((len(nr), 4, 4))
    for n, i in nr.items():
        ort = o[n] if n in o else V(*an[n[:-1]]['o']) * V(1 if n[-1] == 'R' else -1, 1, 1)
        B[i] = matrix(t=-ort) @ M[n]

    # Gewichte
    W = np.zeros((len(G.P), len(nr)))
    g = {n: G.ganz[:, i] for i, n in enumerate(G.namen)}
    fremd = {}
    for i, n in enumerate(G.namen):
        if gegend(n) is None:
            j = G.g['skins'][0]['joints'][i]
            while gegend(G.g['nodes'][j]['name'].split(':')[-1]) is None:
                j = G.eltern[j]
            e = G.g['nodes'][j]['name'].split(':')[-1]
            fremd.setdefault(e, []).append(n)
    print('  weitere Knochen', fremd)
    for e, L in fremd.items():
        for n in L:
            g[e] = g[e] + g[n]
    leg = lambda n, w: W.__setitem__((slice(None), nr[n]), W[:, nr[n]] + w)
    leg('huefte', g['Hips']), leg('ruecken', g['Spine'] + 0.5 * g['Spine1']), leg('brust', 0.5 * g['Spine1'] + g['Spine2']), leg('hals', g['Neck']), leg('kopf', g['Head'])
    for s, w in (('L', 'Left'), ('R', 'Right')):
        for a, b in (('bein', 'UpLeg'), ('knie', 'Leg'), ('fuss', 'Foot'), ('zehen', 'ToeBase'), ('schulter', 'Shoulder')):
            leg(a + s, g[w + b])
        # Ellbogen: ein weicher Übergang nach dem Ort. Aufschläge gehen mit dem Unterarm
        a, e = J[w + 'ForeArm'], einheit(J[w + 'Hand'] - J[w + 'ForeArm'])
        weit = (G.P - a) @ e * k
        u = glatt(-0.045, 0.02, weit)
        beide = g[w + 'Arm'] + g[w + 'ForeArm']
        leg('oberarm' + s, beide * (1 - u)), leg('unterarm' + s, beide * u)
        # Finger
        H, F, Q, nah = F_[s]
        hand = sum(x for n, x in g.items() if n.startswith(w + 'Hand'))
        daumen = sum(x for n, x in g.items() if n.startswith(w + 'HandThumb'))
        rest = hand - daumen
        if len(neu) == 4:
            for j, n in enumerate(NAMEN):
                a, m, e, _ = neu[n]
                a_, e_ = (a, e) if not einzeln else (a, F[j][1])
                t = (Q[:, 2] - a_[2]) / (e_[2] - a_[2])
                tm = (m[2] - a[2]) / (e[2] - a[2])
                w1, w2, w3 = glatt(-0.18, 0.20, t), glatt(tm - 0.15, tm + 0.15, t), glatt((1 + tm) / 2 - 0.16, (1 + tm) / 2 + 0.16, t)
                f = rest * nah[:, j]
                leg('hand' + s, f * (1 - w1)), leg(n + '1' + s, f * w1 * (1 - w2)), leg(n + '2' + s, f * w1 * w2 * (1 - w3)), leg(n + '3' + s, f * w1 * w2 * w3)
        else:
            leg('hand' + s, g[w + 'Hand']), leg('mittel1' + s, g[w + 'HandMiddle1']), leg('mittel2' + s, g[w + 'HandMiddle3'])
        a, m, e = [V(*an[f'daumen{j}']['o']) for j in (1, 2, 3)]
        d = einheit(m - a)
        t = (Q - m) @ einheit(e - m)
        w2, w3 = glatt(-0.012, 0.010, t), glatt(np.linalg.norm(e - m) - 0.012, np.linalg.norm(e - m) + 0.012, t)
        leg('daumen1' + s, daumen * (1 - w2)), leg('daumen2' + s, daumen * w2 * (1 - w3)), leg('daumen3' + s, daumen * w2 * w3)
    # Unter dem Gürtel gehen die Bahnen des Kittels weich mit den Beinen mit, vorn mehr als hinten
    y, z, x = G.P[:, 1] * k, G.P[:, 2] * k, G.P[:, 0] * k
    m = np.isin(FARBKLASSE, ['kittel', 'leder', 'tuch']) & (y < 0.88) & (y > 0.60) & (sum(x for n, x in g.items() if 'Arm' in n or 'Hand' in n) < 0.5)
    f = glatt(0.86, 0.69, y) * (0.32 + 0.52 * glatt(-0.10, 0.075, z))
    l = glatt(-0.06, 0.06, x)
    W[m] = 0
    W[m, nr['huefte']] = 1 - f[m]
    W[m, nr['beinL']], W[m, nr['beinR']] = (f * l)[m], (f * (1 - l))[m]
    gel = np.mean([J['LeftArm'], J['RightArm'] * V(-1, 1, 1)], 0) * k
    M_ = (G.augen['L'][0] + G.augen['R'][0]) / 2 * k if len(G.augen) == 2 else V(0, 1.55, 0.13)
    orte = {'kopf': o['kopf'].tolist(), 'gelenk': gel.round(5).tolist(), 'auge': M_.round(5).tolist(), 'mund': (M_ + V(0, -0.085, 0.02)).round(5).tolist()}
    return {'figur': figur, 'arm': arm}, B, W, orte, k


SCHAEDEL = 0.112      # so hoch ist die obere Hälfte


def schaedel(G, k):
    """Das Ellipsoid, das am besten auf den kahlen Schädel über den Ohren passt: Mitte und halbe Masse in Metern. Darauf sitzen die Frisuren (kunst/haar.py)"""
    P = G.P[G.ganz[:, G.namen.index('Head')] > 0.5] * k
    y = P[:, 1].max() - SCHAEDEL
    q = P[P[:, 1] > y + 0.018]
    f = lambda v: np.sqrt((q[:, 0] / v[0]) ** 2 + ((q[:, 1] - y) / SCHAEDEL) ** 2 + ((q[:, 2] - v[2]) / v[1]) ** 2) - 1
    x, z, m = least_squares(f, [0.1, 0.13, -0.01], x_scale=0.01).x
    print('  Schädel breit %.3f, tief %.3f, Mitte %.3f %.3f, Abweichung %.1f mm' % (2 * x, 2 * z, y, m, np.abs(f([x, z, m])).mean() * 110))
    return [round(float(a), 5) for a in (0, y, m, x, SCHAEDEL, z)]


#: Auf diesen Höhen (m) steht in der Datei, wie weit der Rücken nach hinten reicht
RUECKEN = [round(1.56 - 0.04 * i, 2) for i in range(14)]


def ruecken(G, k):
    """Der Umriss von Nacken und Rücken in der Mitte (z in Metern, je Höhe). Darauf liegt der Zopf"""
    D = G.P[G.T] * k
    D = D[(D[:, :, 2].mean(1) < 0.02) & (np.cross(D[:, 1] - D[:, 0], D[:, 2] - D[:, 0])[:, 2] < 0)]
    b = np.array([(i, j, 8 - i - j) for i in range(9) for j in range(9 - i)]) / 8
    p = np.einsum('kj,tjx->tkx', b, D).reshape(-1, 3)
    p = p[np.abs(p[:, 0]) < 0.07]
    return [round(float(p[np.abs(p[:, 1] - y) < 0.015, 2].min()), 4) for y in RUECKEN]


def schreibe(pfad, G, S, B, W, orte, k, farben):
    i = np.argsort(-W, 1, kind='stable')[:, :4]
    g = np.take_along_axis(W, i, 1)
    print('  verloren beim Kürzen auf vier Knochen: %.3f' % (1 - g.sum(1)).max())
    g = np.floor(g / g.sum(1, keepdims=True) * 255 + 0.5)
    g[:, 0] += 255 - g.sum(1)
    i = np.where(g > 0, i, 0)
    lo, m = G.P.min(0), np.ptp(G.P, 0)
    auf4 = lambda b: b + b'\0' * (-len(b) % 4)
    b = b''.join(auf4(a.tobytes()) for a in (np.round((G.P - lo) / m * 65535).astype('<u2'), np.round(np.clip(G.N, -1, 1) * 127).astype('i1'), np.round(np.clip(G.U, 0, 1) * 65535).astype('<u2'), i.astype('u1'), g.astype('u1'), G.T.astype('<u2')))
    kopf = {'e': len(G.P), 'i': int(G.T.size), 'min': [round(float(x), 6) for x in lo], 'mass': [round(float(x), 6) for x in m], 'gross': round(float(k), 6), 'skelette': S, 'orte': orte, 'farben': farben, **({'schaedel': schaedel(G, k), 'ruecken': [RUECKEN[0], RUECKEN[1] - RUECKEN[0], ruecken(G, k)]} if getattr(G, 'glatze', False) else {}), 'quelle': 'Erzeugt mit Meshy (https://www.meshy.ai), fuer Skarvar angepasst. Im freien Tarif von Meshy: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/', 'ruhe': [[round(float(x), 6) for x in M[:3].ravel()] for M in B]}
    kopf = json.dumps(kopf, separators=(',', ':')).encode()
    kopf += b' ' * (-len(kopf) % 4)
    open(pfad, 'wb').write(b'SKP1' + struct.pack('<I', len(kopf)) + kopf + b)


if __name__ == '__main__':
    pfad, name = sys.argv[1:3]
    G = Glb(pfad)
    if os.environ.get('VORBILD'):
        vorbild(G, os.environ['VORBILD'])
    finger_finden(G)
    haende_neutral(G)
    runde(G)
    um = packe(G)
    G.farbe, G.normal, G.rau = um(G.farbe), um(G.normal), um(G.rau)
    _, G.ort = np.unique(np.round(G.P * 1e4).astype(int), axis=0, return_inverse=True)
    G.ort = G.ort.ravel()
    n = G.farbe.shape[0]
    nr, bary = rastere(G.U[G.T], n)
    k, ort, proto = ordne(G, nr, bary, G.farbe)
    os.makedirs(ZIEL, exist_ok=True)
    offen = klein(um(np.load(os.environ['OFFEN']).astype(float)), SEITE)[..., 0] if os.environ.get('OFFEN') else np.ones((SEITE, SEITE))
    offen = splitter(G, nr, bary, k, ort, offen)
    da = klein((nr >= 0).astype(float), SEITE)[..., 0] > 0.5
    offen = offen[tuple(distance_transform_edt(~da, return_distances=False, return_indices=True))]
    offen = 0.12 + 0.88 * gaussian_filter(offen, 0.8) ** 0.85
    B, farben = male(G, nr, k, offen)
    Image.fromarray(B).save(os.path.join(ZIEL, f'person-{name}.webp'), quality=82, method=6)
    # Woraus ist jede Ecke? Was die Dreiecke rundum zeigen
    st = np.zeros((len(G.P), len(KLASSEN)))
    d = nr >= 0
    je = np.zeros((len(G.T), len(KLASSEN)))
    np.add.at(je, (nr[d], k[d]), 1)
    for j in range(3):
        np.add.at(st, G.T[:, j], je)
    ueberall = np.zeros((G.ort.max() + 1, len(KLASSEN)))
    np.add.at(ueberall, G.ort, st)
    S, M, W, orte, gross = skelett(G, np.array(KLASSEN)[ueberall[G.ort].argmax(1)])
    schreibe(os.path.join(ZIEL, f'person-{name}.bin'), G, S, M, W, orte, gross, farben)
    print(name, farben, *[f'{os.path.getsize(os.path.join(ZIEL, f"person-{name}.{e}")) / 1024:.0f} KB {e}' for e in ('bin', 'webp')])
    if os.environ.get('ZEIG'):
        bunt = np.array([[235, 160, 120], [240, 200, 60], [40, 170, 160], [170, 30, 30], [225, 215, 190], [60, 60, 90], [120, 70, 35], [255, 0, 255], [0, 0, 0]], np.uint8)
        Image.fromarray(bunt[k]).resize((1024, 1024), 0).save(os.path.join(os.environ['ZEIG'], f'klassen-{name}.png'))
