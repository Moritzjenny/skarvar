"""Macht aus einer Figur von Meshy (GLB mit Skelett, T-Haltung) eine Person fürs Spiel: person-<name>.bin und person-<name>.webp.

    python -I kunst/meshy_licht.py <datei.glb> <licht.npy> 1024 48                 Schatten in den Falten rechnen (Blender)
    OFFEN=<licht.npy> python -I kunst/meshy.py <datei.glb> <name>                  Ziel: SKARVAR_ZIEL oder web/kunst

Am Netz ändert sich nichts. Neu ist nur, woran es hängt: Jede Ecke kommt an die Knochen aus kunst/leute.py, und zu jedem Knochen gehört eine Matrix, die aus der T-Haltung in seinen Raum führt.
So passt jede Bewegung aus src/bild/figur.js zu jeder Person, und es braucht keine einzige gespeicherte Animation.
Auf dem Bild sucht das Skript heraus, was Haut, Haar, Kittel und Halstuch ist. Diese vier kann man im Spiel umfärben.
"""
import io
import json
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy.ndimage import binary_closing, binary_dilation, binary_opening, distance_transform_edt, gaussian_filter, gaussian_filter1d, label, median_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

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
        s.P, s.N, s.U, s.J = [s.feld(a[k]).astype(float) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0')]
        s.J, s.W, s.T = s.J.astype(int), s.feld(a['WEIGHTS_0']).astype(float), s.feld(p['indices']).reshape(-1, 3).astype(int)
        h = g['skins'][0]
        s.namen = [g['nodes'][j]['name'].split(':')[-1] for j in h['joints']]
        s.eltern = {c: k for k, n in enumerate(g['nodes']) for c in n.get('children', [])}
        s.ruhe = {n: np.linalg.inv(m)[:3, 3] for n, m in zip(s.namen, s.feld(h['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float))}
        s.ganz = np.zeros((len(s.P), len(s.namen)))      # je Ecke das Gewicht an jedem Knochen
        for k in range(4):
            np.add.at(s.ganz, (np.arange(len(s.P)), s.J[:, k]), s.W[:, k])
        m = g['materials'][p['material']]
        q = m['pbrMetallicRoughness']
        s.farbe, s.normal, s.rau = s.bild(q['baseColorTexture']), s.bild(m['normalTexture']), s.bild(q['metallicRoughnessTexture'])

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


# ------------------------------------------------------------------ Was ist was?
#: Diese Teile können dort überhaupt vorkommen
ERLAUBT = {'kopf': ['haut', 'haar', 'tuch'], 'hand': ['haut'], 'arm': ['haut', 'leinen', 'kittel'], 'brust': ['kittel', 'tuch', 'haar', 'leinen', 'haut', 'leder'], 'bauch': ['kittel', 'leder'], 'bein': ['hose', 'leder', 'kittel'], 'fuss': ['leder', 'hose']}
GEGEND = {'Head': 'kopf', 'Neck': 'brust', 'Spine2': 'brust', 'Spine1': 'bauch', 'Spine': 'bauch', 'Hips': 'bauch', 'UpLeg': 'bein', 'Leg': 'bein', 'Foot': 'fuss', 'ToeBase': 'fuss', 'Shoulder': 'brust', 'Arm': 'arm', 'ForeArm': 'arm', 'Hand': 'hand'}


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
    w = np.flatnonzero((nr >= 0) & (np.isin(ort, ['kopf', 'brust'])[np.maximum(nr, 0)]))
    t, b = G.T[nr.flat[w]], bary.reshape(-1, 3)[w]
    P, N = (G.P[t] * b[..., None]).sum(1), einheit((G.N[t] * b[..., None]).sum(1))
    L = lab.reshape(-1, 3)[w]
    C = np.hypot(L[:, 1], L[:, 2])
    kopf = G.P[G.ganz[:, G.namen.index('Head')] > 0.5]
    unten, oben = kopf[:, 1].min(), kopf[:, 1].max()
    weiss = (L[:, 0] > 0.70) & (C < 0.055) & (N[:, 2] > 0.35) & (P[:, 1] > unten + 0.35 * (oben - unten)) & (P[:, 1] < unten + 0.75 * (oben - unten))
    G.augen, k = {}, k.copy()
    G.falsch, G.lid = np.zeros(nr.shape, bool), np.zeros(nr.shape, np.float32)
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
            kern = L_ == np.argmax(np.bincount(L_.ravel())[1:]) + 1
        auge = kern.flat[w]
        k[(k == KLASSEN.index('auge')) & drin] = 0
        k[kern] = KLASSEN.index('auge')
        G.augen[seite] = (mitte, weit)
        # Wie weit muss das Lid herunter, bis es diese Stelle deckt? 0 oben, 1 unten, je Spalte des Auges
        q = w[auge]
        x_, y_ = P[auge, 0] * x, P[auge, 1]
        s = np.clip(((x_ - x_.min()) / np.ptp(x_) * 24).astype(int), 0, 23)
        hoch, tief = [gaussian_filter1d(np.array([f(y_[s == j]) if (s == j).sum() > 3 else np.nan for j in range(24)]), 0.1) for f in (np.max, np.min)]
        gut = np.isfinite(hoch)
        hoch, tief = [np.interp(x_, x_.min() + (np.flatnonzero(gut) + 0.5) / 24 * np.ptp(x_), a[gut]) for a in (hoch, tief)]
        G.lid.flat[q] = 1 - 0.8 * np.clip((hoch - y_) / np.maximum(hoch - tief, 1e-4), 0, 1)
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
        rest = np.isin(L_, brauen[2:] + [i for i in lose if i not in brauen and gross[i] < 400])
        # Übermalt wird nur, was an der falschen Farbe hängt
        haengt = np.isin(L_, np.unique(L_[rest & binary_dilation(G.falsch, iterations=6)]))
        G.falsch |= binary_dilation(rest & haengt, iterations=2) & G.gesicht & np.isin(k, [KLASSEN.index('haut'), KLASSEN.index('haar')]) & ~np.isin(L_, brauen[:2])
        k[rest] = KLASSEN.index('haut')
    return k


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
    lab = oklab(np.stack([median_filter(F[..., k], 5) for k in range(3)], -1))
    da = nr >= 0
    med = np.array([np.median(x, 0) if len(x) else [0, 0, 0] for x in np.split(lab[da][np.argsort(nr[da], kind='stable')], np.searchsorted(np.sort(nr[da]), np.arange(1, len(G.T))))])
    gr = np.bincount(nr[da], minlength=len(G.T)).astype(float)
    w = lambda *o: np.isin(ort, o)
    proto = {}
    proto['haut'] = haeufig(med[w('hand')], gr[w('hand')])
    proto['haar'] = haeufig(med[w('kopf')], gr[w('kopf')], [proto['haut']])
    proto['kittel'] = haeufig(med[w('bauch', 'brust')], gr[w('bauch', 'brust')], [proto['haut'], proto['haar']])
    proto['tuch'] = haeufig(med[w('brust')], gr[w('brust')], [proto['haut'], proto['haar'], proto['kittel']], 0.075)
    proto['hose'] = haeufig(med[w('bein')], gr[w('bein')], [proto['kittel']])
    proto['leder'] = haeufig(med[w('fuss')], gr[w('fuss')], [proto['hose']], 0.02)
    proto['leinen'] = haeufig(med[w('arm')], gr[w('arm')], [proto['haut'], proto['kittel'], proto['haar'], proto['tuch']])
    for k, p in proto.items():
        print(f'  {k:7s}', None if p is None else p.round(3))
    kosten = np.full((*nr.shape, len(KLASSEN)), 9.0, np.float32)
    for j, k in enumerate(KLASSEN):
        p = proto.get(k)
        if p is None:
            continue
        # Heller und dunkler gehört noch dazu, ein anderer Farbton nicht. Je dunkler, desto blasser wird er
        satt = np.clip(lab[..., 0] / max(p[0], 0.05), 0.35, 1.3)
        c0, c = np.hypot(p[1], p[2]) * satt, np.hypot(lab[..., 1], lab[..., 2])
        quer = np.maximum((lab[..., 1] - p[1] * satt) ** 2 + (lab[..., 2] - p[2] * satt) ** 2 - (c - c0) ** 2, 0)
        e = np.sqrt((0.28 * (lab[..., 0] - p[0])) ** 2 + 0.4 * (c - c0) ** 2 + 2.5 * quer)
        frei = np.array([k in ERLAUBT[o] for o in ort])
        kosten[..., j] = np.where(frei[np.maximum(nr, 0)], e, 9)
    voll = np.maximum(gaussian_filter(da.astype(np.float32), 1.5), 1e-3)
    kosten = np.stack([np.full(nr.shape, 9.0, np.float32) if proto.get(n) is None else gaussian_filter(np.where(da, kosten[..., j], 0), 1.5) / voll for j, n in enumerate(KLASSEN)], -1)
    k = np.where(da, kosten.argmin(-1), -1)
    k = augen(G, nr, bary, lab, k, ort, kosten)
    # Kleine Flecken und dünne Striche gehören zu dem, was sie umgibt
    vorher = k.copy()
    rand = np.zeros(k.shape, bool)
    for q in ((slice(1, None), slice(None)), (slice(None), slice(1, None))):
        z = tuple(slice(None, -1) if s.start else s for s in q)
        d = k[q] != k[z]
        rand[q] |= d
        rand[z] |= d
    tief = distance_transform_edt(~rand) + 1
    weg = np.zeros(k.shape, bool)
    for j in range(len(KLASSEN) - 1):
        L, n = label(k == j)
        dick = np.zeros(n + 1)
        np.maximum.at(dick, L.ravel(), tief.ravel())
        gross = np.bincount(L.ravel(), minlength=n + 1)
        klein = (gross < 260) | ((dick < 6) & (gross < 6000))
        klein[0] = False
        # Die Brauen sind auch dünn, sollen sich aber mit dem Haar färben
        weg |= klein[L] & ~((j == KLASSEN.index('haar')) & G.gesicht)
    q = distance_transform_edt(weg | ~da, return_distances=False, return_indices=True)
    k = np.where(weg, k[tuple(q)], k)
    G.verirrt = (k != vorher) & da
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
        m = (k == j) & (offen2 > 0.45) & ~G.verirrt & ~G.falsch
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
    gl = np.clip(gl + np.where(np.isin(K_, [0, 1, 6]), (np.median(rau[da]) - rau) * 0.9, 0), 0, 1)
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
    """Die Knochen der eigenen Figur, aus leute.bin"""
    b = open(os.path.join(HIER, '..', 'web', 'kunst', 'leute.bin'), 'rb').read()
    return json.loads(b[8:8 + struct.unpack('<I', b[4:8])[0]])['skelette']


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


def finger(G, seite, H):
    """Die Finger einer Hand, nur aus dem Netz. Meshy lässt sie oft bis fast zu den Spitzen zusammenwachsen und gibt ihnen nur gemeinsame Knochen. Darum teile ich die Hand nach den Spitzen in vier Bahnen.
    H: aus dem Modell in den Raum der Hand. Gibt alle Ecken in diesem Raum (links gespiegelt), die Finger vom Zeigefinger an [Mitte, Spitze, halbe Dicke], die Grenzen dazwischen und wo Knöchel und Spitzen liegen"""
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
    return Q, aus, grenzen, knoechel, spitze      # Daumen und Zeigefinger liegen bei −x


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
    ZK = -0.0885      # hier liegen die Knöchel der eigenen Hand
    for s, w in (('R', 'Right'), ('L', 'Left')):
        hin = einheit(vor[s] @ (J[w + 'HandMiddle1'] - J[w + 'Hand']))
        gerade = (vor[s] if hin @ V(0, 0, -1) > 0.96 else von_nach(hin, (0, 0, -1)) @ vor[s]) * k      # in der A-Haltung zeigt die Hand schräg nach unten
        roh = matrix(gerade, -gerade @ J[w + 'Hand'])
        Q, F, _, knoechel, spitze = finger(G, w, roh)
        hand = G.ganz[:, G.namen.index(w + 'Hand')] > 0.5
        an = np.flatnonzero(sum(G.ganz[:, G.namen.index(w + n)] for n in ('HandMiddle1', 'HandMiddle3')) > 0.5)
        fl = an[Q[an, 2] > knoechel - 0.02]      # so dick ist die Hand bei den Knöcheln
        mitte = V((Q[an, 0].min() + Q[an, 0].max()) / 2, Q[fl, 1].min() + FLAECHE / HANDMASS, knoechel)      # die Handfläche liegt so tief wie bei der eigenen Hand
        mitte[0] *= 1 if s == 'R' else -1
        H = matrix(np.eye(3) * HANDMASS, V(0, 0, ZK) - mitte * HANDMASS) @ roh
        Q_, F, grenzen = finger(G, w, H)[:3]
        F_[s] = (H, F, Q_, grenzen)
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
            wurzel = mitte + (mitte - ende) / (mitte[2] - ende[2]) * (ZK - mitte[2])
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
        q = Q[G.ganz[:, G.namen.index(w + 'HandThumb3')] + G.ganz[:, G.namen.index(w + 'HandThumb1')] > 0.5]
        ende = q[q[:, 2] < q[:, 2].min() + 0.012]
        D.append([(H @ np.append(J[w + 'HandThumb1'], 1))[:3] * x, (H @ np.append(J[w + 'HandThumb3'], 1))[:3] * x, ende.mean(0), (np.ptp(ende[:, 0]) + np.ptp(ende[:, 1])) / 4])
    a, m, e, r = [np.mean([d[j] for d in D], 0) for j in range(4)]
    print('  Daumen', a.round(4), m.round(4), e.round(4), 'dick', round(r * 2, 4))
    u = V(-0.65, 0.73, 0.2)
    h = m + (e - m) * 0.55
    setze(an['daumen1'], a, m, r, r, 0, u), setze(an['daumen2'], m, h, r, r, 0, u), setze(an['daumen3'], h, e, r, r, 0, u)
    for s in 'RL':
        for b in arm[3:]:
            M[b['n'] + s] = M['hand' + s]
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
        H, F, Q, grenzen = F_[s]
        hand = g[w + 'Hand'] + g[w + 'HandMiddle1'] + g[w + 'HandMiddle3'] + g[w + 'HandThumb1'] + g[w + 'HandThumb3']
        daumen = g[w + 'HandThumb1'] + g[w + 'HandThumb3']
        rest = hand - daumen
        if len(neu) == 4:
            X = Q
            ueber = [glatt(-0.004, 0.004, X[:, 0] - g_) for g_ in grenzen]      # Ecken genau zwischen zwei Fingern gehören beiden
            nah = np.stack([1 - ueber[0], ueber[0] * (1 - ueber[1]), ueber[1] * (1 - ueber[2]), ueber[2]], 1)
            for j, n in enumerate(NAMEN):
                a, m, e, _ = neu[n]
                t = (X[:, 2] - a[2]) / (e[2] - a[2])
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
    m = np.isin(FARBKLASSE, ['kittel', 'leder']) & (y < 0.88) & (y > 0.60)
    f = glatt(0.86, 0.69, y) * (0.32 + 0.52 * glatt(-0.10, 0.075, z))
    l = glatt(-0.06, 0.06, x)
    W[m] = 0
    W[m, nr['huefte']] = 1 - f[m]
    W[m, nr['beinL']], W[m, nr['beinR']] = (f * l)[m], (f * (1 - l))[m]
    gel = np.mean([J['LeftArm'], J['RightArm'] * V(-1, 1, 1)], 0) * k
    M_ = (G.augen['L'][0] + G.augen['R'][0]) / 2 * k if len(G.augen) == 2 else V(0, 1.55, 0.13)
    orte = {'kopf': o['kopf'].tolist(), 'gelenk': gel.round(5).tolist(), 'auge': M_.round(5).tolist(), 'mund': (M_ + V(0, -0.085, 0.02)).round(5).tolist()}
    return {'figur': figur, 'arm': arm}, B, W, orte, k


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
    kopf = {'e': len(G.P), 'i': int(G.T.size), 'min': [round(float(x), 6) for x in lo], 'mass': [round(float(x), 6) for x in m], 'gross': round(float(k), 6), 'skelette': S, 'orte': orte, 'farben': farben, 'quelle': 'Erzeugt mit Meshy (https://www.meshy.ai), fuer Skarvar angepasst. Im freien Tarif von Meshy: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/', 'ruhe': [[round(float(x), 6) for x in M[:3].ravel()] for M in B]}
    kopf = json.dumps(kopf, separators=(',', ':')).encode()
    kopf += b' ' * (-len(kopf) % 4)
    open(pfad, 'wb').write(b'SKP1' + struct.pack('<I', len(kopf)) + kopf + b)


if __name__ == '__main__':
    pfad, name = sys.argv[1:3]
    G = Glb(pfad)
    _, G.ort = np.unique(np.round(G.P * 1e4).astype(int), axis=0, return_inverse=True)
    G.ort = G.ort.ravel()
    n = G.farbe.shape[0]
    nr, bary = rastere(G.U[G.T], n)
    k, ort, proto = ordne(G, nr, bary, G.farbe)
    os.makedirs(ZIEL, exist_ok=True)
    offen = np.load(os.environ['OFFEN']).astype(float) if os.environ.get('OFFEN') else np.ones((SEITE, SEITE))
    offen = klein(offen, SEITE)[..., 0] if offen.shape[0] >= SEITE else np.kron(offen, np.ones((SEITE // offen.shape[0],) * 2))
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
