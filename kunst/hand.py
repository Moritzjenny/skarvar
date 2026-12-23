"""Trennt eine Hand von einer Figur aus Meshy ab und zieht ihre Haut neu: hand.bin und hand.webp, die eigenen Hände aus den eigenen Augen.

    python -I kunst/hand.py <datei.glb>          Ziel: SKARVAR_ZIEL oder web/kunst

Von aussen hängen die Hände am Arm, aus den eigenen Augen schweben sie. Hinter dem Handgelenk schliesst sich die Haut darum rund, ohne Kante und ohne Naht.
So nah am Auge sieht man auch, was Meshy schlecht kann: Zwischen den Fingern spannt es Häute, und auf dem Rücken wirken die Sehnen wie Streifen. Darum bleibt nur die Form: Handteller, Daumen und die Dicke der Finger kommen aus dem Netz der Figur.
Daraus wird eine Abstandsfunktion (kunst/koerper.py) und daraus eine geschlossene, glatte Haut mit gleichmässigen Vierecken, die sich an den Gelenken weich biegt. Gebaut wird mit gespreizten Fingern, damit die Zwischenräume frei sind.
Gespeichert ist nur die rechte Hand, die linke ist ihr Spiegelbild. Der Aufbau ist derselbe wie bei einer Person (kunst/meshy.py), die Ecken hängen aber bloss an den Knochen des rechten Arms.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, spline_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

import meshy
from koerper import haut, smax, smin
from meshy import Glb, V, bildschirm, einheit, finger_finden, glatt, haende_neutral, linear, male, matrix, oklab, rastere, runde, skelett, teile

SEITE = 512
VIERECKE = 3300
GROSS, KURZ = 0.80, 0.77      # Grösse gegenüber dem Netz, und so viel kürzer wird der Handteller
AB, KUPPE, HAUT, RUND, SCHMAL = -0.016, 0.026, 0.040, 2.0, 0.25      # hier beginnt die Rundung (hinter dem Handgelenk, davor negativ), so lang ist sie, so viel Unterarm zieht sich dafür zusammen (m), wie voll sie ist (2: Kugel, mehr: eher ein Stummel mit runder Kante), und um so viel wird sie vorher schon schmaler
FINGER = {'zeige': -18, 'mittel': -6, 'ring': 6, 'klein': 18}      # so weit sind sie beim Bauen gespreizt (Grad)


def halbiere(G, lang, H):
    """Teilt Kanten, die länger sind als lang (m, im Raum H)"""
    for _ in range(4):
        k = np.unique(np.sort(np.concatenate([G.T[:, [0, 1]], G.T[:, [1, 2]], G.T[:, [2, 0]]]), 1), axis=0)
        k = k[np.linalg.norm((G.P[k[:, 0]] - G.P[k[:, 1]]) @ H[:3, :3].T, axis=1) > lang]
        if not len(k):
            break
        p, q = k.T
        G.T = teile(G.T, {(a, b): len(G.P) + i for i, (a, b) in enumerate(k.tolist())})
        for n in ('P', 'U', 'ganz'):
            x = getattr(G, n)
            setattr(G, n, np.concatenate([x, (x[p] + x[q]) / 2]))
        G.N = np.concatenate([G.N, einheit(G.N[p] + G.N[q])])


def stauche(G, arm, H):
    """Der Handteller von Meshy ist lang wie ein Paddel. Zwischen Knöcheln und Handgelenk wird er kürzer, Daumen und Unterarm rücken mit. Gibt die Ecken im Raum der Hand zurück"""
    b = {x['n']: x for x in arm}
    kn, weich = min(b[n + '1']['o'][2] for n in FINGER), 0.015

    def z_(z):
        u = np.maximum(z - kn, 0)
        return np.where(u > 0, kn + np.where(u < weich, u - (1 - KURZ) * u * u / (2 * weich), KURZ * u + (1 - KURZ) * weich / 2), z)
    Q = G.P @ H[:3, :3].T + H[:3, 3]
    Q[:, 2] = z_(Q[:, 2])
    p = [V(*b[f'daumen{i}']['o']) for i in (1, 2, 3)]
    p.append(p[2] + V(*b['daumen3']['d']) * b['daumen3']['l'])
    p = [V(x, y, float(z_(np.array(z)))) for x, y, z in p]
    r = lambda v: [round(float(x), 5) for x in v]
    for i in range(3):
        d = einheit(p[i + 1] - p[i])
        u = V(*b[f'daumen{i + 1}']['u'])
        b[f'daumen{i + 1}'].update(o=r(p[i]), d=r(d), u=r(einheit(u - (u @ d) * d)), l=round(float(np.linalg.norm(p[i + 1] - p[i])), 5))
    b['hand']['o'] = [0, 0, round(float(z_(np.array(b['hand']['o'][2]))), 5)]
    return Q


def schliesse(Q, T, ab):
    """Macht aus dem Stück Unterarm hinter ab eine runde Kuppe. Der Querschnitt bleibt überall der von ab und zieht sich zusammen, erst langsam, dann ganz"""
    Q = Q.copy()
    h = np.linspace(ab - 0.004, ab + HAUT, 16)
    c = np.array([[f(Q[m, j].min(), Q[m, j].max()) for j in (0, 1) for f in (lambda a, b: (a + b) / 2, lambda a, b: b - a)] for m in (np.abs(Q[:, 2] - z) < 0.004 for z in h)])
    m = Q[:, 2] > ab
    s = np.clip((Q[m, 2] - ab) / HAUT, 0, 1)
    mitte, breit = [np.stack([np.interp(Q[m, 2], h, c[:, j]) for j in i], 1) for i in ((0, 2), (1, 3))]
    dort, weit = [V(*(np.interp(ab, h, c[:, j]) for j in i)) for i in ((0, 2), (1, 3))]
    w = s * np.pi / 2
    r = (1 - SCHMAL * s) * np.cos(w) ** (2 / RUND)
    Q[m, :2] = dort + (mitte - dort) * 0.3 + (Q[m, :2] - mitte) * weit / breit * r[:, None]
    Q[m, 2] = ab + KUPPE * np.sin(w) ** (2 / RUND)
    return Q


class Finger:
    """Ein Finger als Schlauch um seine Knochen. Wie dick er ist, misst messe() dort, wo er im Netz heil ist: oben, unten und aussen"""

    def __init__(s, B, spreiz):
        s.o = [V(*b['o']) for b in B]
        s.o.append(s.o[2] + V(*B[2]['d']) * B[2]['l'])
        s.l = np.array([np.linalg.norm(b - a) for a, b in zip(s.o, s.o[1:])])
        s.S, s.lang = np.concatenate([[0], np.cumsum(s.l)]), s.l.sum()
        s.d = einheit(s.o[3] - s.o[0])
        s.oben = einheit(V(*B[0]['u']) - (V(*B[0]['u']) @ s.d) * s.d)
        s.quer = np.cross(s.d, s.oben)
        s.quer *= np.sign(s.quer[0])
        a = np.radians(spreiz)      # um die Achse nach oben, zur Seite
        K = np.array([[0, -s.oben[2], s.oben[1]], [s.oben[2], 0, -s.oben[0]], [-s.oben[1], s.oben[0], 0]])
        R = np.eye(3) + np.sin(-a) * K + (1 - np.cos(a)) * K @ K
        s.weg = matrix(R, s.o[0] - R @ s.o[0])      # aus der ruhigen Haltung in die gespreizte
        s.R, s.innen = R, [np.inf, np.inf]

    def ort(s, q):
        """Der Länge nach (vor der Wurzel negativ, hinter der Spitze über lang), rundherum (0 oben, zur Seite hin wachsend) und Abstand zur Achse"""
        t = np.stack([(q - a) @ (b - a) / ((b - a) @ (b - a)) for a, b in zip(s.o, s.o[1:])], 1)
        u = np.stack([np.clip(t[:, 0], -np.inf, 1), np.clip(t[:, 1], 0, 1), np.clip(t[:, 2], 0, np.inf)], 1)
        fuss = np.stack([a + u[:, i, None] * (b - a) for i, (a, b) in enumerate(zip(s.o, s.o[1:]))], 1)
        i = np.linalg.norm(q[:, None] - fuss, axis=2).argmin(1)
        n = np.arange(len(q))
        v = q - fuss[n, i]
        return s.S[i] + u[n, i] * s.l[i], np.arctan2(v @ s.quer, v @ s.oben), np.linalg.norm(v, axis=1)

    def messe(s, Q, links, rechts, ab):
        """Kreis und Ellipse, der Länge nach weich verändert. links, rechts: So weit weg liegt dort die Achse des Nachbarn, None: keiner"""
        l, w, r = s.ort(Q)
        s.knoten = np.linspace(ab, s.lang - 0.012, 7)
        innen = np.maximum(glatt(0.45, 0.85, np.sin(w)) * (rechts is not None), glatt(0.45, 0.85, -np.sin(w)) * (links is not None))
        g = ((l > ab) & (l < s.lang - 0.010) & (r < 0.022)) * (1 - 0.98 * innen)
        A, k = s._reihe(l, w), np.zeros(28)
        ruhig = np.concatenate([np.kron(np.diff(np.eye(7), 2, axis=0), np.eye(4)) * 6, np.kron(np.eye(7), np.diag([0, 0.6, 0.6, 1.5]))])
        for _ in range(8):
            e = np.sqrt(g / np.maximum(np.abs(A @ k - r), 0.0004) * 0.001)
            k = np.linalg.lstsq(np.concatenate([A * e[:, None], ruhig]), np.concatenate([r * e, np.zeros(len(ruhig))]), rcond=None)[0]
        s.k = k
        s.halb = [np.inf if x is None else x / 2 + 0.0004 for x in (links, rechts)]      # Zum Nachbarn hin ist nur so viel Platz

    def _reihe(s, l, w):
        hut = np.stack([np.interp(l, s.knoten, e) for e in np.eye(7)], 1)
        return (hut[:, :, None] * np.stack([np.ones_like(w), np.cos(w), np.sin(w), np.cos(2 * w)], 1)[:, None]).reshape(len(l), -1)

    def dick(s, l, w):
        R = s._reihe(l, w) @ s.k
        for h, z in zip(s.halb, (-1, 1)):      # als Ellipse schmaler, nicht abgeschnitten
            c, q = np.cos(w), np.maximum(z * np.sin(w), 0)
            R = np.where(q > 0, 1 / np.sqrt((c / R) ** 2 + (q / np.minimum(R, h)) ** 2), R)
        return R

    def __call__(s, P):
        """Abstand zur Haut des gespreizten Fingers"""
        q = (P - s.weg[:3, 3]) @ s.R
        l, w, r = s.ort(q)
        R = s.dick(l, w) * (1 - 0.10 * glatt(0.030, 0.0, s.lang - l))      # zur Spitze hin schlanker
        kuppe = 0.0125
        vor = np.maximum(l - (s.lang - kuppe), 0) / kuppe      # die Spitze: eine halbe Ellipse
        return np.where(l < 0, np.hypot(r / R, l / 0.012) - 1, np.sqrt(vor ** 2 + (r / R) ** 2) - 1) * np.minimum(R, 0.0125)

    def anteile(s, P):
        """So viel jeder der drei Knochen bewegt: An jedem Gelenk geht es weich vom einen zum nächsten"""
        l, w, r = s.ort((P - s.weg[:3, 3]) @ s.R)
        a = [glatt(g - x, g + y, l) for g, x, y in zip(s.S, (0.014, 0.0085, 0.0075), (0.010, 0.0085, 0.0075))]
        return np.stack([a[0] - a[1], a[1] - a[2], a[2]], 1), r / np.maximum(s.dick(np.maximum(l, 0), w), 1e-4)


class Rest:
    """Handteller, Daumen und Kuppe: Abstand zum Netz der Figur, über die Nachbarn geglättet. Vorn hört er bei den Fingern auf"""

    def __init__(s, Q, T, W, finger, je=0.0011):
        D = Q[T]
        n = np.cross(D[:, 1] - D[:, 0], D[:, 2] - D[:, 0])
        ort = np.unique(np.round(Q * 2e4).astype(int), axis=0, return_inverse=True)[1].ravel()
        N = np.zeros((ort.max() + 1, 3))
        for j in range(3):
            np.add.at(N, ort[T[:, j]], n)
        N = einheit(N)[ort]
        z = np.maximum(np.ceil(np.linalg.norm(n, axis=1) / 2 / je ** 2).astype(int), 1)
        t = np.repeat(np.arange(len(T)), z)
        a, b = np.random.default_rng(3).random((2, len(t)))
        a, b = np.where(a + b > 1, 1 - a, a), np.where(a + b > 1, 1 - b, b)
        bary = np.stack([1 - a - b, a, b], 1)
        s.P, s.N, s.W = [np.einsum('nk,nkc->nc', bary, X[T[t]]) for X in (Q, N, W)]
        s.N, s.baum = einheit(s.N), cKDTree(s.P)
        x = np.array([f.o[0][0] for f in finger])
        s.ende = lambda P: np.interp(P[:, 0], x, [f.o[0][2] - 0.007 for f in finger])

    def __call__(s, P):
        d, i = s.baum.query(P, k=24, workers=4)
        g = np.exp(-(d ** 2 - d[:, :1] ** 2) / 0.0028 ** 2)
        nah = (g * ((P[:, None] - s.P[i]) * s.N[i]).sum(-1)).sum(1) / g.sum(1)
        return smax(np.where(d[:, 0] > 0.006, np.sign(nah) * d[:, 0], nah), s.ende(P) - P[:, 2], 0.005)

    def anteile(s, P):
        d, i = s.baum.query(P, k=32, workers=4)
        g = np.exp(-(d / 0.004) ** 2) + 1e-9
        return (g[..., None] * s.W[i]).sum(1) / g.sum(1)[:, None]


class Raster:
    """Die Abstandsfunktion f auf einem Gitter, danach geglättet: Das nimmt die Furchen weg, die Meshy an Knöcheln und Falten hinterlässt. Wo voll(Ort) 1 ist, füllt sie auch tiefere Falten auf, ohne dass etwas dünner wird. Genau gerechnet wird nur nahe an der Haut"""

    def __init__(s, f, lo, hi, px, weich, voll, nah=0.008):
        grob = 4
        n = np.ceil((hi - lo) / (grob * px)).astype(int) + 1
        netz = lambda n, px: np.stack(np.meshgrid(*[lo[k] + np.arange(n[k]) * px for k in range(3)], indexing='ij'), -1).reshape(-1, 3)
        G, P = f(netz(n, grob * px)).reshape(n), netz(n * grob - grob + 1, px)
        d = map_coordinates(G, ((P - lo) / (grob * px)).T, order=1)
        m = np.abs(d) < nah
        d[m] = f(P[m])
        s.lo, s.hi, s.px = lo, P[-1], px
        d = gaussian_filter(d.reshape(n * grob - grob + 1), weich / px)
        d -= voll(P).reshape(d.shape) * np.maximum(d - gaussian_filter(d, 0.0055 / px), 0)
        s.D = spline_filter(gaussian_filter(d, 0.001 / px))

    def __call__(s, P):
        return map_coordinates(s.D, ((P - s.lo) / s.px).T, order=3, mode='nearest', prefilter=False)


def vierecke(P, q, ziel):
    """Gleichmässige Vierecke, die der Form folgen (Quadriflow aus Blender)"""
    m = bpy.data.meshes.new('h')
    m.from_pydata((P * 100).tolist(), [], q.tolist())
    m.update()
    o = bpy.data.objects.new('h', m)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    assert bpy.ops.object.quadriflow_remesh(mode='FACES', target_faces=ziel, use_preserve_sharp=False, use_preserve_boundary=False, use_mesh_symmetry=False, smooth_normals=False, seed=0) == {'FINISHED'}, 'Quadriflow will das Netz nicht'
    g = o.data
    A = np.zeros(len(g.vertices) * 3)
    g.vertices.foreach_get('co', A)
    F = [tuple(x.vertices) for x in g.polygons]
    bpy.data.objects.remove(o)
    T = np.array([(f[0], f[i], f[i + 1]) for f in F for i in range(1, len(f) - 1)])
    return A.reshape(-1, 3) / 100, T


def steigung(f, P, e=0.0006):
    return einheit(np.stack([f(P + e * x) - f(P - e * x) for x in np.eye(3)], 1))


def netz(Q, T, W, arm, nr):
    """Die neue Haut: Ecken, Normalen, Dreiecke, Gewichte und wie offen jede Stelle liegt, alles in der gespreizten Haltung"""
    finger = [Finger([arm[i] for i in nr[f]], w) for f, w in FINGER.items()]
    dran = np.stack([W[:, nr[f]].sum(1) for f in FINGER], 1)
    for i, f in enumerate(finger):
        nachbar = [None if not 0 <= j < 4 else np.linalg.norm(np.cross(finger[j].o[1] - f.o[0], f.d)) for j in (i - 1, i + 1)]
        f.messe(Q[(dran[:, i] > 0.5) & (dran.argmax(1) == i)], *nachbar, 0.016)
    rest = Rest(Q, T, W, finger)

    ecken = np.stack([f.R @ f.o[3] + f.weg[:3, 3] for f in finger])
    alle = np.concatenate([Q, ecken])
    form = Raster(lambda P: smin(np.min([f(P) for f in finger], 0), rest(P), 0.006), alle.min(0) - 0.02, alle.max(0) + 0.02, 0.0013, 0.0020, lambda P: glatt(-0.098, -0.080, P[:, 2]))
    P, _, q = haut(form, form.lo, form.hi, form.px, 1)
    k = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]]])
    teil = connected_components(coo_matrix((np.ones(len(k)), k.T), (len(P),) * 2), directed=False)[1]
    da, q = np.unique(q[teil[q[:, 0]] == np.bincount(teil).argmax()], return_inverse=True)      # Blasen im Innern fallen weg
    P, q = P[da], q.reshape(-1, 4)
    print('  Rohform: %d Vierecke' % len(q))
    P, T = vierecke(P, q, VIERECKE)
    for _ in range(3):
        P = P - form(P)[:, None] * steigung(form, P)
    N = steigung(form, P)
    if (np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]) * N[T[:, 0]]).sum() < 0:
        T = T[:, ::-1]
    # Gewichte: Am Finger zählt nur, wie weit vorn man ist. Sonst (auch am Daumen, der daneben liegt) gilt, was im Netz der Figur stand, ohne die Finger
    G = np.zeros((len(P), len(arm)))
    k, nah = zip(*(f.anteile(P) for f in finger))
    m = np.exp(-np.stack(nah, 1) / 0.12)
    m /= m.sum(1, keepdims=True)
    for i, f in enumerate(FINGER):
        G[:, nr[f]] = k[i] * (m[:, i] * glatt(2.4, 1.6, nah[i]))[:, None]
    alt = rest.anteile(P)
    alt[:, sum(nr.values(), [])] = 0
    G += alt / np.maximum(alt.sum(1, keepdims=True), 1e-9) * (1 - G.sum(1, keepdims=True))
    e = np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0)
    e = np.concatenate([e, e[:, ::-1]])
    zahl = np.bincount(e[:, 0], minlength=len(P))[:, None]
    for _ in range(2):
        G = 0.5 * G + 0.5 * np.stack([np.bincount(e[:, 0], G[e[:, 1], j], len(P)) for j in range(G.shape[1])], 1) / zahl
    offen = np.mean([np.clip(form(P + N * h) / h, 0, 1) for h in (0.003, 0.006, 0.012, 0.022)], 0)
    return P, N, T, G, offen, finger


def breite_aus(P, N, T):
    """Zwei Karten: der Rücken von oben, die Innenseite von unten gesehen. Auf ihr ist weniger zu sehen, sie bekommt weniger Platz"""
    oben = N[T].mean(1)[:, 1] > 0
    neu, U, Tn, alt = 0, [], np.zeros_like(T), []
    x = 0.012
    for seite, m, gross in ((oben, V(1, -1), 1.0), (~oben, V(1, 1), 0.62)):
        da, t = np.unique(T[seite], return_inverse=True)
        u = P[da][:, [0, 2]] * m
        U.append((u - u.min(0)) * gross + V(x, 0.012))
        x += np.ptp(u[:, 0]) * gross + 0.012
        Tn[seite] = t.reshape(-1, 3) + neu
        neu += len(da)
        alt.append(da)
    U = np.concatenate(U)
    return U / max(U.max() + 0.012, x), Tn, np.concatenate(alt)


def bemale(G, nr, ort, arm, B, alt):
    """Das Bild: die Hautfarbe der Figur, ruhig verteilt, und Nägel. ort: je Bildpunkt der Ort im Modell, alt: Farbe und Ort im Netz der Figur"""
    da = nr >= 0
    P, C = alt
    _, i = cKDTree(P).query(ort[da], k=24, workers=4)
    F = np.zeros((*da.shape, 3))
    F[da] = np.median(C[i], 1)
    g = np.maximum(gaussian_filter(da.astype(float), 9), 1e-3)[..., None]
    F = np.where(da[..., None], gaussian_filter(F, (9, 9, 0)) / g, 0)
    for i, b in enumerate(arm):      # Nägel: auf dem Rücken jeder Spitze ein heller, rosiger Fleck mit einem feinen dunklen Rand
        if b['n'][-1] != '3':
            continue
        d, u, l, r = V(*b['d']), V(*b['u']), b['l'], b['r'][1]
        q = ort @ B[i][:3, :3].T + B[i][:3, 3]
        an, auf, quer = q @ d, q @ u, np.abs(q @ np.cross(u, d))
        lang, breit = (0.0075, r * 0.62) if b['n'] != 'daumen3' else (0.0090, r * 0.78)
        rand = ((np.abs(an - (l - lang * 0.72)) / lang) ** 2.6 + (quer / breit) ** 2.6) ** (1 / 2.6)
        wo = da & (auf > 0) & (np.abs(q - d * an[..., None]).max(-1) < r * 1.6) & (rand < 1.4)
        nagel, saum = wo * glatt(1.0, 0.90, rand), wo * glatt(0.16, 0.04, np.abs(rand - 1.03))
        F = F * (1 + nagel[..., None] * V(0.34, 0.30, 0.36)) * (1 - 0.30 * saum[..., None] * V(0.7, 1.0, 1.0))
    return bildschirm(np.clip(F, 0, 1)).astype(np.float32)


if __name__ == '__main__':
    meshy.SEITE, meshy.HANDMASS = SEITE, GROSS
    G = Glb(sys.argv[1])
    finger_finden(G)
    haende_neutral(G)
    runde(G, fein=0.0007, mal=3)
    G.augen, G.ort = {}, np.unique(np.round(G.P * 1e4).astype(int), axis=0, return_inverse=True)[1].ravel()
    S, B, W, _, _ = skelett(G, np.full(len(G.P), 'haut'))
    erster = len(S['figur'])
    arm, B, W = S['arm'], B[erster:erster + len(S['arm'])], W[:, erster:erster + len(S['arm'])]
    namen = [b['n'] for b in arm]
    hand, nr = namen.index('hand'), {f: [namen.index(f + j) for j in '123'] for f in FINGER}
    # Nur die Hand und das Stück Unterarm, aus dem die Rundung wird. Den Arm bewegt hier niemand: Was an ihm hing, hängt an der Hand
    H = matrix(t=arm[hand]['o']) @ B[hand]
    G.ganz = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
    G.ganz[:, hand] += G.ganz[:, :hand].sum(1)
    G.ganz[:, :hand] = 0
    z = (G.P @ H[:3, :3].T + H[:3, 3])[:, 2] - arm[hand]['o'][2]
    G.T = G.T[(W.sum(1)[G.T] > 0.5).all(1) & (z[G.T].min(1) < (AB + HAUT) / KURZ)]
    da, T = np.unique(G.T, return_inverse=True)      # der Rest des Körpers bleibt weg
    G.T, G.P, G.N, G.U, G.ganz = T.reshape(-1, 3), G.P[da], G.N[da], G.U[da], G.ganz[da]
    halbiere(G, 0.010, H)
    Q = stauche(G, arm, H)
    # Wo das Bild der Figur stimmt, kommt die Farbe von dort. Reste von Stoff zwischen den Fingern fallen weg
    t = np.repeat(G.T, 12, 0)
    bary = np.random.default_rng(1).dirichlet(np.ones(3), len(t))
    ort, uv = np.einsum('nk,nkc->nc', bary, Q[t]), np.einsum('nk,nkc->nc', bary, G.U[t])
    n = G.farbe.shape[0]
    C = G.farbe[tuple(np.clip((uv[:, ::-1] * n).astype(int), 0, n - 1).T)].astype(float)
    ab = oklab(C)[:, 1:]
    gut = (np.linalg.norm(ab - np.median(ab, 0), axis=1) < 0.03) & (ort[:, 2] < arm[hand]['o'][2] + AB)
    farbe = ort[gut], linear(C[gut])
    P, N, T, W, offen, finger = netz(schliesse(Q, G.T, arm[hand]['o'][2] + AB), G.T, G.ganz, arm, nr)
    # Zu jedem Knochen führt eine Matrix aus der gespreizten Haltung in seinen Raum
    B = np.stack([matrix(t=-V(*b['o'])) for b in arm])
    for f, x in zip(FINGER, finger):
        for i in nr[f]:
            B[i] = B[i] @ np.linalg.inv(x.weg)
    U, T, da = breite_aus(P, N, T)
    G.P, G.N, G.U, G.T, W, offen = P[da], N[da], U, T, W[da], offen[da]
    n = SEITE * 2
    nr_, bary = rastere(G.U[G.T], n)
    wo = G.T[np.maximum(nr_, 0)]
    G.farbe = bemale(G, nr_, np.einsum('yxk,yxkc->yxc', bary, G.P[wo]), arm, B, farbe)
    G.normal, G.rau = np.zeros((n, n, 3)) + V(0.5, 0.5, 1), np.full((n, n, 3), 0.6)
    G.falsch = G.verirrt = G.luecke = G.lidrand = np.zeros(nr_.shape, bool)
    G.lid = np.zeros(nr_.shape)
    o = np.where(nr_ >= 0, (bary * offen[wo]).sum(-1), np.nan)
    o = np.where(np.isnan(o), np.nanmedian(o), o).reshape(SEITE, 2, SEITE, 2).mean((1, 3))
    bild, farben = male(G, nr_, np.where(nr_ >= 0, 0, -1), 0.25 + 0.75 * o)
    ziel = os.path.join(meshy.ZIEL, 'hand')
    os.makedirs(meshy.ZIEL, exist_ok=True)
    Image.fromarray(bild).save(ziel + '.webp', quality=84, method=6)
    meshy.schreibe(ziel + '.bin', G, {'arm': arm}, B, W, None, 1, farben)
    print('Hand: %d Dreiecke, %d Ecken, Handgelenk bei %.4f' % (len(G.T), len(G.P), arm[hand]['o'][2]), farben, *[f'{os.path.getsize(ziel + e) / 1024:.0f} KB {e}' for e in ('.bin', '.webp')])
