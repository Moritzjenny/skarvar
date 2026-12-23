# Schnitzbank: Formen aus Abstandsfunktionen, mit dem Messer in ebene Flächen geschnitten, bemalt und in Seiten zu 512 Bildpunkten gebacken.
#
# Masse in Zentimetern am Entwurf. x: linke Körperseite +, y nach oben, z nach vorn.
# Ablauf: Stücke bauen (stueck: Form, Netz, Malvorschrift, Knochen) → backe() legt alle flach auf Seiten, malt sie und gibt Ecken und Bilder zurück → leute.py schreibt die Dateien.
# Was sich nicht geändert hat, kommt aus dem Lager. FEIN=2 rechnet gröber und viel schneller, zum Ausprobieren.
import hashlib
import json
import os
import pickle
import sys
import tempfile
import time

for _k in ('OPENBLAS_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS', 'OMP_NUM_THREADS'):      # Jeder Prozess rechnet für sich, sonst stehen sie einander im Weg
    os.environ.setdefault(_k, '1')
sys.path[:] = [p for p in sys.path if not ('bpy' in p and 'scripts' in p)]      # Blender hängt eigene Ordner an

import bpy      # zuerst: Erst damit gibt es bmesh und mathutils
import numpy as np
from PIL import Image
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import binary_fill_holes, distance_transform_edt, gaussian_filter, map_coordinates, zoom
from scipy.spatial import cKDTree

TAU = 2 * np.pi
FEIN = float(os.environ.get('FEIN', '1'))
LAGER = os.environ.get('SKARVAR_LEUTE') or os.path.join(tempfile.gettempdir(), 'skarvar-schnitzbank')
_T0 = time.time()


def sag(*a):
    print(f'{time.time() - _T0:6.1f}s', *a, flush=True)


# ------------------------------------------------------------------ Rechnen
def V(*a):
    return np.array(a, float)


def einheit(v):
    v = np.asarray(v, float)
    l = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.where(l > 1e-12, l, 1)


def misch(a, b, t):
    return a + (b - a) * t


def glatt(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def achse(v, w):
    """Drehung um die Achse v um w Grad (Spalten sind die gedrehten Achsen)"""
    x, y, z = einheit(np.asarray(v, float))
    w = np.radians(w)
    c, s, k = np.cos(w), np.sin(w), 1 - np.cos(w)
    return np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]])


def dreh(x=0, y=0, z=0):
    """Erst um x, dann um y, dann um z, in Grad. Zeilen sind die Achsen des gedrehten Körpers"""
    return (achse((0, 0, 1), z) @ achse((0, 1, 0), y) @ achse((1, 0, 0), x)).T


def rahmen(z, y=(0, 1, 0)):
    """Zeilen x, y, z: z läuft in die Richtung, y zeigt so gut es geht nach y"""
    z = einheit(z)
    y = np.asarray(y, float)
    if abs(z @ einheit(y)) > 0.995:
        y = V(0, 0, 1) if abs(z[2]) < 0.9 else V(1, 0, 0)
    y = einheit(y - z * (y @ z))
    return np.array([np.cross(y, z), y, z])


def kurve(M, n=None, weit=1.0, zu=False):
    """Weiche Linie durch Punkte, gleichmässig verteilt"""
    M = np.asarray(M, float)
    if zu:
        M = np.concatenate([M, M[:1]])
    l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(M, axis=0), axis=1))])
    c = CubicSpline(l, M, bc_type='periodic' if zu else 'natural')
    t = np.linspace(0, l[-1], 400)
    Q = c(t)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))])
    n = n or max(3, int(np.ceil(s[-1] / weit)) + 1)
    return c(np.interp(np.linspace(0, s[-1], n), s, t))


def linie(x, *punkte):
    """Weicher Verlauf durch Stützstellen: linie(x, (0, 1), (5, 3) …)"""
    p = np.array(punkte, float)
    return PchipInterpolator(p[:, 0], p[:, 1], extrapolate=False)(np.clip(x, p[0, 0], p[-1, 0]))


# ------------------------------------------------------------------ Formen. f(P) < 0 ist innen
def smax(a, b, k):
    if k <= 0:
        return np.maximum(a, b)
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def smin(a, b, k):
    return -smax(-a, -b, k)


def kugel(P, c, r):
    return np.linalg.norm(P - c, axis=1) - r


def ei(P, c, r, R=None):
    q = P - np.asarray(c, float)
    if R is not None:
        q = q @ np.asarray(R).T
    r = np.asarray(r, float)
    a, b = np.linalg.norm(q / r, axis=1), np.linalg.norm(q / r / r, axis=1)
    return a * (a - 1) / np.maximum(b, 1e-9)


def kapsel(P, a, b, ra, rb=None):
    a, b = np.asarray(a, float), np.asarray(b, float)
    rb = ra if rb is None else rb
    ab = b - a
    t = np.clip((P - a) @ ab / max(ab @ ab, 1e-9), 0, 1)
    return np.linalg.norm(P - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)


def kasten(P, c, h, R=None, r=0.0):
    q = P - np.asarray(c, float)
    if R is not None:
        q = q @ np.asarray(R).T
    q = np.abs(q) - (np.asarray(h, float) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r


def balken(P, a, b, ha, hb, oben=(0, 0, 1), r=0.6, ende=(0, 0), enden=None):
    """Kantiger Balken von a nach b. ha, hb: halbe Breite (quer zu oben) und halbe Höhe (entlang oben) an beiden Enden, ende: so weit steht er vor und zurück"""
    a, b = np.asarray(a, float), np.asarray(b, float)
    R = rahmen(b - a, oben)
    q = (P - a) @ R.T
    L = np.linalg.norm(b - a)
    t = np.clip(q[:, 2] / L, -0.3, 1.3)
    x = np.abs(q[:, 0]) - (ha[0] + (hb[0] - ha[0]) * t)
    y = np.abs(q[:, 1]) - (ha[1] + (hb[1] - ha[1]) * t)
    z = np.maximum(-ende[0] - q[:, 2], q[:, 2] - L - ende[1])
    return smax(smax(x, y, r), z, r if enden is None else enden)


def zylinder(P, a, b, r, rund=0.0, r2=None):
    a, b = np.asarray(a, float), np.asarray(b, float)
    ab = b - a
    L = np.linalg.norm(ab)
    u = ab / L
    q = P - a
    z = q @ u
    x = np.linalg.norm(q - z[:, None] * u, axis=1)
    rr = r if r2 is None else r + (r2 - r) * np.clip(z / L, 0, 1)
    return smax(x - rr, np.maximum(-z, z - L), rund)


def saeule(P, tab, unten=None, oben=None, rund=1.0):
    """Rumpf aus Querschnitten: Zeilen (y, halbe Breite, Tiefe vorn, Tiefe hinten, x der Mitte, z der Mitte, Kantigkeit 2 rund … 5 kantig)"""
    tab = np.array(sorted(tab), float)
    y = np.clip(P[:, 1], tab[0, 0], tab[-1, 0])
    w, dv, dh, cx, cz, n = [PchipInterpolator(tab[:, 0], tab[:, k])(y) for k in range(1, 7)]
    x, z = P[:, 0] - cx, P[:, 2] - cz
    d = np.where(z > 0, dv, dh)
    rho = (np.abs(x / w) ** n + np.abs(z / d) ** n) ** (1 / n)
    l = np.sqrt(x * x + z * z)
    f = np.where(rho > 1e-3, l * (1 - 1 / np.maximum(rho, 1e-3)), -np.minimum(w, d))
    f = np.maximum(f, -np.minimum(w, d))
    u, o = tab[0, 0] if unten is None else unten, tab[-1, 0] if oben is None else oben
    return smax(f, np.maximum(u - P[:, 1], P[:, 1] - o), rund)


def _rahmenlauf(M, oben=None, zu=False):
    """Entlang einer Linie: Richtung und zwei Seiten, ohne Verdrehen"""
    r = einheit(np.gradient(M, axis=0))
    if zu:
        r[0] = r[-1] = einheit(M[1] - M[-2])
    s = np.asarray(oben if oben is not None else ([0, 0, 1.0] if abs(r[0][2]) < 0.9 else [1.0, 0, 0]), float)
    U = [einheit(s - r[0] * (s @ r[0]))]
    for k in range(1, len(M)):
        U.append(einheit(U[-1] - r[k] * (U[-1] @ r[k])))
    U = np.array(U)
    return r, U, np.cross(r, U)


def schlauch(P, M, R, form=None, oben=None, flach=None, tw=0.0):
    """Schlauch um eine Linie. form(s, w) → so viele cm mehr oder weniger; s: cm entlang, w: Winkel ab «oben». flach: Faktor quer zu oben"""
    M, R = np.asarray(M, float), np.broadcast_to(np.asarray(R, float), (len(M),))
    r, U, W = _rahmenlauf(M, oben)
    l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(M, axis=0), axis=1))])
    best = np.full(len(P), 1e9)
    bs, bw = np.zeros(len(P)), np.zeros(len(P))
    F = np.ones(len(M)) if flach is None else np.broadcast_to(np.asarray(flach, float), (len(M),))
    for i in range(len(M) - 1):
        ab = M[i + 1] - M[i]
        t = np.clip((P - M[i]) @ ab / max(ab @ ab, 1e-9), 0, 1)
        q = P - M[i] - t[:, None] * ab
        u, w = einheit(misch(U[i], U[i + 1], 0.5)), einheit(misch(W[i], W[i + 1], 0.5))
        a, b, c = q @ u, q @ w / misch(F[i], F[i + 1], t), q @ einheit(ab)
        d = np.sqrt(a * a + b * b + c * c) - misch(R[i], R[i + 1], t)
        m = d < best
        best = np.where(m, d, best)
        if form is not None:
            bs = np.where(m, misch(l[i], l[i + 1], t), bs)
            bw = np.where(m, np.arctan2(b, a), bw)
    return best if form is None else best - form(bs, bw)


# ------------------------------------------------------------------ Rauschen
def _h(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 16)) * 2246822519) & 0xffffffff
    return ((n ^ (n >> 15)) & 0xffffff) / 0xffffff


def rausch(P, weit=1.0, seed=0):
    """Weiches Rauschen 0…1. weit: Grösse der Flecken in cm (Zahl oder je Achse)"""
    q = P / np.asarray(weit, float)
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    a = 0
    for x in (0, 1):
        for y in (0, 1):
            for z in (0, 1):
                g = (f[:, 0] if x else 1 - f[:, 0]) * (f[:, 1] if y else 1 - f[:, 1]) * (f[:, 2] if z else 1 - f[:, 2])
                a = a + g * _h(i[:, 0] + x, i[:, 1] + y, i[:, 2] + z, seed)
    return a


def wolke(P, weit=4.0, seed=0, n=4, rau=0.5):
    a, s, g = 0, 0, 1.0
    for k in range(n):
        a = a + g * rausch(P, np.asarray(weit) / 2 ** k, seed + 17 * k)
        s += g
        g *= rau
    return a / s


def korn(P, seed=0):
    """Je Kästchen ein fester Wert 0…1. P schon in Kästchen gerechnet"""
    i = np.floor(P).astype(np.int64)
    return _h(i[:, 0], i[:, 1], i[:, 2], seed)


# ------------------------------------------------------------------ Von der Form zum Netz
def haut(f, lo, hi, px):
    """Fläche f = 0. Zuerst grob, fein nur dort, wo sie liegt. Gibt Punkte und Vierecke"""
    px = px * FEIN
    lo, hi, grob = np.asarray(lo, float), np.asarray(hi, float), 4
    n = np.ceil((hi - lo) / px).astype(int) + 1
    m = np.ceil((n - 1) / grob).astype(int) + 1
    ax = [lo[k] + np.arange(m[k]) * px * grob for k in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    D = np.concatenate([f(G[i:i + 200000]) for i in range(0, len(G), 200000)])
    D = zoom(D.reshape(m), ((m - 1) * grob + 1) / m, order=1, grid_mode=False, mode='nearest')[:n[0], :n[1], :n[2]].reshape(-1)
    w = np.flatnonzero(np.abs(D) < px * grob * 2.4)
    ij = np.stack(np.unravel_index(w, n), -1)
    for i in range(0, len(w), 200000):
        D[w[i:i + 200000]] = f(ij[i:i + 200000] * px + lo)
    D = np.where(D == 0, 1e-9, D).reshape(n)
    S, C = np.zeros((*(n - 1), 3)), np.zeros(n - 1)
    quer = []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        nim = lambda s: tuple(s if k == a else slice(None) for k in range(3))
        d0, d1 = D[nim(slice(None, -1))], D[nim(slice(1, None))]
        i = np.argwhere((d0 < 0) != (d1 < 0))
        if not len(i):
            continue
        v0, v1 = d0[tuple(i.T)], d1[tuple(i.T)]
        p = i.astype(float)
        p[:, a] += v0 / (v0 - v1)
        vier = []
        for ob, oc in ((-1, -1), (0, -1), (0, 0), (-1, 0)):
            z = i.copy()
            z[:, b] += ob
            z[:, c] += oc
            vier.append(z)
        gut = np.all([np.all((z >= 0) & (z < n - 1), 1) for z in vier], 0)
        for z in vier:
            ok = np.all((z >= 0) & (z < n - 1), 1)
            np.add.at(S, tuple(z[ok].T), p[ok])
            np.add.at(C, tuple(z[ok].T), 1)
        q = np.stack([np.ravel_multi_index(z[gut].T, tuple(n - 1)) for z in vier], -1)
        quer.append(np.where((v0[gut] < 0)[:, None], q, q[:, ::-1]))
    q = np.concatenate(quer)
    da = np.flatnonzero(C.reshape(-1))
    nr = np.full(C.size, -1)
    nr[da] = np.arange(len(da))
    P = S.reshape(-1, 3)[da] / C.reshape(-1)[da][:, None] * px + lo
    q = nr[q]
    return P, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


def steigung(f, P, e=0.1):
    E = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], float)
    return einheit(sum(k * f(P + k * e)[:, None] for k in E))


def kreuz(P, T):
    return np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])


def saubern(P, T):
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    n, t = np.unique(T, return_inverse=True)
    return P[n], t.reshape(-1, 3)


def dezimiere(P, T, ziel):
    """Blender legt Ecken zusammen, wo die Fläche eben ist"""
    if len(T) <= ziel:
        return P, T
    m = bpy.data.meshes.new('k')
    m.from_pydata(P.tolist(), [], T.tolist())
    m.update()
    o = bpy.data.objects.new('k', m)
    bpy.context.scene.collection.objects.link(o)
    x = o.modifiers.new('d', 'DECIMATE')
    x.ratio, x.use_collapse_triangulate = ziel / len(T), True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    g = e.to_mesh()
    g.calc_loop_triangles()
    A, B = np.zeros(len(g.vertices) * 3), np.zeros(len(g.loop_triangles) * 3, int)
    g.vertices.foreach_get('co', A)
    g.loop_triangles.foreach_get('vertices', B)
    e.to_mesh_clear()
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(m)
    return saubern(A.reshape(-1, 3), B.reshape(-1, 3))


def streue(X, weit, seed=1):
    """Auswahl von Punkten mit mindestens diesem Abstand. weit: Zahl oder je Punkt"""
    w = np.random.default_rng(seed)
    weit = np.broadcast_to(np.asarray(weit, float), (len(X),))
    baum, frei, aus = cKDTree(X), np.ones(len(X), bool), []
    for i in w.permutation(len(X)):
        if frei[i]:
            aus.append(i)
            frei[baum.query_ball_point(X[i], weit[i])] = False
    return np.array(aus)


def schnitze(P, T, weit, knick=1.0, seed=1, runden=14, tief=None, spiegel=False, rund=0.0):
    """Mit dem Messer: Dreiecke, die nah beieinander liegen und ähnlich schauen, teilen sich eine Ebene, und die Ecken rutschen auf die Schnittlinien.
    weit: Grösse der Flächen in cm (Zahl oder Funktion des Orts), knick: Gewicht der Richtung, tief: so weit wandert ein Punkt höchstens"""
    C, K = P[T].mean(1), kreuz(P, T)
    A = np.linalg.norm(K, axis=1)
    N = K / np.maximum(A, 1e-12)[:, None]
    w = weit(C) if callable(weit) else np.full(len(C), float(weit))
    mitte = np.median(w)
    tief = tief or mitte * 0.4
    halb = np.flatnonzero(C[:, 0] >= 0) if spiegel else np.arange(len(C))
    X = np.concatenate([C / w[:, None], N * knick], 1)[halb]
    # Anfang: gestreut nach Ort und Richtung
    i = halb[streue(X, 1.0, seed)]
    M, L, G = C[i].copy(), N[i].copy(), w[i].copy()

    def ordne(Cq, Nq):
        baum = cKDTree(M)
        k = min(14, len(M))
        _, j = baum.query(Cq, k=k)
        j = j.reshape(len(Cq), k)
        D = ((Cq[:, None] - M[j]) ** 2).sum(-1) / G[j] ** 2 + ((Nq[:, None] - L[j]) ** 2).sum(-1) * knick ** 2
        return j[np.arange(len(Cq)), D.argmin(1)]

    for _ in range(runden):
        l = ordne(C[halb], N[halb])
        a = A[halb]
        s = np.maximum(np.bincount(l, a, len(M)), 1e-9)
        da = np.bincount(l, minlength=len(M)) > 0
        M = np.stack([np.bincount(l, C[halb, k] * a, len(M)) for k in range(3)], 1) / s[:, None]
        L = einheit(np.stack([np.bincount(l, N[halb, k] * a, len(M)) for k in range(3)], 1))
        G = np.bincount(l, w[halb] * a, len(M)) / s
        M, L, G = M[da], L[da], G[da]
    if spiegel:
        nah = np.abs(M[:, 0]) < G * 0.32
        m, n = M[nah] * [0, 1, 1], einheit(L[nah] * [0, 1, 1])
        if len(m):
            j = streue(np.concatenate([m / mitte, n * knick], 1), 0.7, seed)
            m, n, g = m[j], n[j], G[nah][j]
        else:
            g = G[nah]
        M, L, G = np.concatenate([m, M[~nah], M[~nah] * [-1, 1, 1]]), np.concatenate([n, L[~nah], L[~nah] * [-1, 1, 1]]), np.concatenate([g, G[~nah], G[~nah]])
    l = ordne(C, N)
    # Ränder beruhigen: Jedes Dreieck hört auf seine Nachbarn
    E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
    s = E[:, 0].astype(np.int64) * len(P) + E[:, 1]
    o = np.argsort(s, kind='stable')
    g = s[o][1:] == s[o][:-1]
    x, y = o[:-1][g] % len(T), o[1:][g] % len(T)
    nach = np.full((len(T), 3), -1)
    voll = np.zeros(len(T), int)
    for a, b in ((x, y), (y, x)):
        o2 = np.argsort(a, kind='stable')
        a2, b2 = a[o2], b[o2]
        erst = np.concatenate([[True], a2[1:] != a2[:-1]]) if len(a2) else np.zeros(0, bool)
        r = np.arange(len(a2)) - np.maximum.accumulate(np.where(erst, np.arange(len(a2)), 0))
        p = voll[a2] + r
        ok = p < 3
        nach[a2[ok], p[ok]] = b2[ok]
        np.add.at(voll, a2, 1)
        voll = np.minimum(voll, 3)
    for _ in range(3):
        n3 = np.where(nach >= 0, l[np.maximum(nach, 0)], -1 - np.arange(3))
        gleich = np.where(n3[:, 0] == n3[:, 1], n3[:, 0], np.where(n3[:, 1] == n3[:, 2], n3[:, 1], np.where(n3[:, 0] == n3[:, 2], n3[:, 0], l)))
        l = np.where(gleich >= 0, gleich, l)
    # Ränder gerade ziehen: Punkte zwischen denselben zwei Flächen mitteln sich
    v = np.concatenate([T[:, 0], T[:, 1], T[:, 2]]).astype(np.int64)
    p = np.unique(v * len(M) + np.tile(l, 3))
    pv, pe = p // len(M), p % len(M)
    zahl = np.bincount(pv, minlength=len(P))
    paar = np.full((len(P), 2), -1, np.int64)
    zwei = zahl[pv] == 2
    paar[pv[zwei][::2], 0], paar[pv[zwei][1::2], 1] = pe[zwei][::2], pe[zwei][1::2]
    e2 = np.unique(E, axis=0)
    a, b = e2[:, 0], e2[:, 1]
    pa, pb = paar[a], paar[b]
    rand = (zahl[a] >= 2) & (zahl[b] >= 2)
    gleich = rand & (((pa == pb).all(1) & (pa[:, 0] >= 0)) | ((zahl[a] > 2) != (zahl[b] > 2)))
    a, b = a[gleich], b[gleich]
    fest = zahl != 2
    P = P.copy()
    for _ in range(14):
        S_, C_ = np.zeros_like(P), np.zeros(len(P))
        np.add.at(S_, a, P[b]), np.add.at(S_, b, P[a])
        np.add.at(C_, a, 1), np.add.at(C_, b, 1)
        neu = np.where((C_ > 0)[:, None], S_ / np.maximum(C_, 1)[:, None], P)
        P = np.where((fest | (C_ < 2))[:, None], P, P * 0.4 + neu * 0.6)
    # Ebenen genau: aus den Dreiecken, die nun dazugehören
    s = np.maximum(np.bincount(l, A, len(M)), 1e-9)
    M = np.stack([np.bincount(l, C[:, k] * A, len(M)) for k in range(3)], 1) / s[:, None]
    L = einheit(np.stack([np.bincount(l, N[:, k] * A, len(M)) for k in range(3)], 1))
    # Ecken auf die Schnittlinien ihrer Ebenen
    v = np.concatenate([T[:, 0], T[:, 1], T[:, 2]]).astype(np.int64)
    p = np.unique(v * len(M) + np.tile(l, 3))
    v, e = p // len(M), p % len(M)
    n, d = L[e], np.einsum('ij,ij->i', L[e], M[e] - P[v])
    B, b = np.zeros((len(P), 3, 3)), np.zeros((len(P), 3))
    np.add.at(B, v, n[:, :, None] * n[:, None, :])
    np.add.at(b, v, n * d[:, None])
    x = np.linalg.solve(B + np.eye(3) * 0.02, b[..., None])[..., 0]
    g = np.linalg.norm(x, axis=1, keepdims=True)
    x = x * np.minimum(1, tief / np.maximum(g, 1e-9))
    Q = P + x * (1 - rund)
    # In jeder Fläche und auf jeder Kante die Punkte gleichmässig verteilen, sonst überschlagen sich am Rand kleine Dreiecke
    from scipy.sparse import coo_matrix, diags
    zahl = np.bincount(np.unique(np.stack([v, e], 1), axis=0)[:, 0], minlength=len(P))
    a, b = e2[:, 0], e2[:, 1]
    kante = (zahl[a] >= 2) & (zahl[b] >= 2)
    innen, rand2 = zahl == 1, (zahl == 2) & (paar[:, 0] >= 0)
    gp = kante & (((paar[a] == paar[b]).all(1) & (paar[a][:, 0] >= 0)) | ((zahl[a] > 2) != (zahl[b] > 2)))
    def gewicht(mask, wo):
        i, j = np.concatenate([a[mask], b[mask]]), np.concatenate([b[mask], a[mask]])
        ok = wo[i]
        A_ = coo_matrix((np.ones(ok.sum()), (i[ok], j[ok])), (len(P), len(P))).tocsr()
        d_ = np.asarray(A_.sum(1)).ravel()
        return diags(1 / np.maximum(d_, 1)) @ A_, d_
    B1, d1 = gewicht(gp, rand2)
    B2, d2 = gewicht(np.ones(len(a), bool), innen)
    r1, r2 = (d1 >= 2)[:, None], (d2 >= 3)[:, None]
    for _ in range(30):
        Q = np.where(r1, 0.4 * Q + 0.6 * (B1 @ Q), Q)
        Q = np.where(r2, 0.3 * Q + 0.7 * (B2 @ Q), Q)
    # Was sich trotzdem überschlägt, wird entspannt
    A_ = coo_matrix((np.ones(2 * len(a)), (np.concatenate([a, b]), np.concatenate([b, a]))), (len(P), len(P))).tocsr()
    A_ = diags(1 / np.maximum(np.asarray(A_.sum(1)).ravel(), 1)) @ A_
    n0 = einheit(kreuz(P, T))
    for z in range(40):
        um = (einheit(kreuz(Q, T)) * n0).sum(1) < 0.15
        if not um.any():
            break
        m = np.unique(T[um])
        if z > 6:
            m = np.unique(np.concatenate([m, A_[m].indices]))
        ziel_ = (A_ @ Q)[m]
        Q[m] = ziel_ if z % 3 else 0.5 * ziel_ + 0.5 * P[m]
    return Q, T


# ------------------------------------------------------------------ Farbe
def farbe(h):
    if not isinstance(h, str):
        return np.asarray(h, float)
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255


def ton(C, k):
    """Heller oder dunkler, ohne dass die Farbe ausbleicht"""
    k = np.asarray(k, float)
    k = k[:, None] if k.ndim == 1 else k
    return np.clip(np.asarray(C) * k, 0, 1)


def ueber(C, D, a):
    """D mit Deckkraft a über C"""
    a = np.clip(np.asarray(a, float), 0, 1)
    return C + (farbe(D) - C) * (a[:, None] if a.ndim == 1 else a)


def flaeche(n, *hex_):
    return np.tile(farbe(hex_[0]), (n, 1))


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0) + 0.055) / 1.055) ** 2.4)


def bildschirm(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)


# ------------------------------------------------------------------ Stücke
class Stueck:
    """Ein Teil der Figur. malen(k) → Farbe je Punkt (sRGB 0…1); k.P Ort im Stück, k.W Ort an der Figur, k.N und k.NW Normale, k.uvw, k.ao, k.grat (Nähe zu einer Kante, die vorsteht), k.kehle (Nähe zu einer Rille), k.flaeche (Nummer der Schnittfläche).
    malen darf setzen: k.hoehe (Relief in cm), k.glanz (0 matt … 1 nass) und k.roh (0…1: Hier gilt die gemalte Farbe selbst, sonst wird sie mit der Farbe der Person malgenommen).
    netz: gehört in dieses Netz. knochen: Name oder Funktion P → {Name: Gewicht}. platz, grund: Farbplatz und die Farbe, für die gemalt wurde. lage: (R, t) vom Stück zur Figur.
    raum: 'figur' heisst, das Netz steht an der Figur, 'eigen' heisst, es bleibt, wo es modelliert ist (Arme, Hände). dicht: Bildpunkte je cm gegenüber normal. paar: steht auch gespiegelt da. welt: Diese Gruppe von Stücken wirft Schatten aufeinander. offen: So hell bleibt es auch ganz im Schatten, für Gelenke, die beim Beugen hervorkommen. wirft: auf diese anderen Gruppen wirft es auch Schatten. weich: So stark folgt das Licht der glatten Form statt der geschnittenen Fläche (0…1)"""
    def __init__(s, name, P, T, malen, art='glatt', form=None, winkel=60, uvw=None, dicht=1.0, lage=None, rand=0.9, fase=0.35, netz='leib', knochen='huefte', platz=0, grund=None, raum='figur', paar=False, welt='', treu=1.0, schatten=True, offen=0.0, wirft=(), weich=0.0):
        P, T = np.asarray(P, float), np.asarray(T, int)
        s.name, s.P, s.T, s.malen, s.art, s.form, s.winkel, s.dicht, s.rand, s.fase = name, P, T[np.linalg.norm(kreuz(P, T), axis=1) > 1e-7], malen, art, form, winkel, dicht, rand, fase
        s.uvw = np.zeros((len(P), 3)) if uvw is None else np.asarray(uvw, float)
        s.R, s.t = (np.eye(3), np.zeros(3)) if lage is None else (np.asarray(lage[0], float), np.asarray(lage[1], float))
        s.netz, s.knochen, s.platz, s.grund, s.raum, s.paar, s.welt, s.schatten, s.treu, s.offen, s.wirft, s.weich, s.wie = netz, knochen, platz, grund, raum, paar, welt, schatten, treu, offen, wirft, weich, None

    @property
    def W(s):
        return s.P @ s.R.T + s.t

    def kopie(s, wandle, **o):
        """Dasselbe Stück an einem anderen Ort: teilt sich die Bilder mit dem Vorbild"""
        import copy
        n = copy.copy(s)
        n.P, n.wie = wandle(s.P), s
        n.__dict__.update(o)
        return n

    def ohne(s, andere, tief=0.4):
        """Dreiecke weglassen, die ganz in einem anderen Stück stecken. andere: Stücke, oder eine Funktion P → bool"""
        if PLAN is not None:
            return s
        if callable(andere):
            s.T = s.T[~andere(s.W)[s.T].all(1)]
            return s
        W = s.W
        for a in andere:
            f = a.form((W - a.t) @ a.R) < -tief
            m = a.form((W[s.T].mean(1) - a.t) @ a.R) < -tief
            s.T = s.T[~(f[s.T].all(1) & m)]
        return s


def _abdruck(x, tief=0, da=None):
    """Kurzer Fingerabdruck von Funktionen samt allem, was sie benutzen"""
    da = {} if da is None else da
    if callable(x) and hasattr(x, '__code__'):
        if id(x) in da or tief > 7:
            return 'f'
        da[id(x)] = 1
        c, teile = x.__code__, []

        def codes(c):
            aus = [c.co_code.hex(), repr([k for k in c.co_consts if not hasattr(k, 'co_code')])]
            namen = set(c.co_names)
            for k in c.co_consts:
                if hasattr(k, 'co_code'):
                    a, b = codes(k)
                    aus += a
                    namen |= b
            return aus, namen
        a, namen = codes(c)
        teile += a + [_abdruck(d, tief + 1, da) for d in (x.__defaults__ or ())]
        for z in x.__closure__ or ():
            try:
                teile.append(_abdruck(z.cell_contents, tief + 1, da))
            except ValueError:
                pass
        for n in sorted(namen):
            g = x.__globals__.get(n)
            if callable(g) and hasattr(g, '__code__') or isinstance(g, (int, float, str, tuple, list, dict, np.ndarray)):
                teile.append(n + _abdruck(g, tief + 1, da))
        return hashlib.md5('|'.join(teile).encode()).hexdigest()
    if isinstance(x, np.ndarray):
        return hashlib.md5(x.tobytes() + str(x.shape).encode()).hexdigest()
    if isinstance(x, dict):
        return repr([(k, _abdruck(v, tief + 1, da)) for k, v in x.items()])
    if isinstance(x, (list, tuple)):
        return repr([_abdruck(v, tief + 1, da) for v in x])
    if isinstance(x, (int, float, str, bool, type(None), np.floating, np.integer)):
        return repr(x)
    return type(x).__name__


PLAN = None


def _pfad(name, schluessel):
    return os.path.join(LAGER, f'{name}-{hashlib.md5(schluessel.encode()).hexdigest()[:16]}.pkl')


def baue(figur, kerne=int(os.environ.get('KERNE', '4'))):
    """Erst nur aufschreiben, was es braucht, dann das Neue in mehreren Prozessen rechnen, dann bauen"""
    global PLAN
    os.makedirs(LAGER, exist_ok=True)
    PLAN = []
    figur()
    plan, PLAN = PLAN, None
    offen = list({_pfad(n, s): ('roh-' + n, s, r) for n, s, r in plan if not os.path.exists(_pfad(n, s)) and not os.path.exists(_pfad('roh-' + n, s))}.values())
    if len(offen) > 1 and kerne > 1:
        sag(f'{len(offen)} von {len(plan)} Formen neu')
        verteilt([lambda x=x: gemerkt(*x) for x in offen], kerne)
        sag('Formen gerechnet')
    return figur()


def verteilt(L, kerne=int(os.environ.get('KERNE', '4'))):
    """Führt Aufgaben in mehreren Prozessen aus. Ergebnisse gehen über Dateien oder geteilten Speicher"""
    import multiprocessing as mp
    ctx = mp.get_context('fork')
    zahl, fehler = ctx.Value('i', 0), ctx.Value('i', 0)

    def arbeite():
        while True:
            with zahl.get_lock():
                i = zahl.value
                zahl.value += 1
            if i >= len(L):
                return
            try:
                L[i]()
            except Exception:
                import traceback
                traceback.print_exc()
                fehler.value += 1
    p = [ctx.Process(target=arbeite) for _ in range(min(kerne, len(L)))]
    [x.start() for x in p]
    [x.join() for x in p]
    if fehler.value or any(x.exitcode for x in p):
        raise SystemExit('abgebrochen, siehe oben')


def gemerkt(name, schluessel, rechne):
    os.makedirs(LAGER, exist_ok=True)
    p = _pfad(name, schluessel)
    if os.path.exists(p):
        with open(p, 'rb') as f:
            return pickle.load(f), True
    x = rechne()
    with open(p + f'.{os.getpid()}', 'wb') as f:
        pickle.dump(x, f)
    os.replace(p + f'.{os.getpid()}', p)
    return x, False


def stueck(name, f, lo, hi, px, ziel, malen, schnitt=None, **o):
    """Aus einer Form: rechnen, wenn gewünscht schnitzen, auf ziel Dreiecke vereinfachen"""
    s = repr((_abdruck(f), np.round(np.asarray(lo, float), 4).tolist(), np.round(np.asarray(hi, float), 4).tolist(), px, ziel, FEIN, _abdruck(schnitt), 9))
    o = {'art': 'flach' if schnitt else 'glatt', 'form': f, **o}
    if PLAN is not None:
        PLAN.append((name, s, lambda: _roh(f, lo, hi, px, schnitt)))
        return Stueck(name, np.eye(3) + np.asarray(lo, float), [[0, 1, 2]], malen, **o)

    def rechne():
        p = _pfad('roh-' + name, s)
        (P, T), _ = gemerkt('roh-' + name, s, lambda: _roh(f, lo, hi, px, schnitt))
        os.remove(p)
        n = len(T)
        P, T = dezimiere(P, T, int(ziel / FEIN ** 0.5))
        if not schnitt:
            for _ in range(2):
                P = P - steigung(f, P, 0.05) * np.clip(f(P), -0.4, 0.4)[:, None]
        return P, T, n
    (P, T, n), alt = gemerkt(name, s, rechne)
    if not alt:
        sag(f'{name}: {n} → {len(T)}')
    return Stueck(name, P, T, malen, **o)


def _roh(f, lo, hi, px, schnitt):
    P, T = haut(f, lo, hi, px)
    return schnitze(P, T, **schnitt) if schnitt else (P, T)


def _facetten(P, T, winkel=5.0):
    """Zusammenhängende Dreiecke in einer Ebene bekommen dieselbe Nummer"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n = einheit(kreuz(P, T))
    _, g = np.unique(np.round(P * 500).astype(np.int64), axis=0, return_inverse=True)
    g = g.reshape(-1)
    E = np.sort(g[np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])], 1)
    s = E[:, 0].astype(np.int64) * (g.max() + 1) + E[:, 1]
    o = np.argsort(s, kind='stable')
    j = np.flatnonzero(s[o][1:] == s[o][:-1])
    a, b = o[j] % len(T), o[j + 1] % len(T)
    ok = (n[a] * n[b]).sum(1) > np.cos(np.radians(winkel))
    _, l = connected_components(coo_matrix((np.ones(ok.sum()), (a[ok], b[ok])), (len(T), len(T))), directed=False)
    return l


def _ecknormalen(P, T, winkel):
    """Je Dreiecksecke: Mittel der Nachbarn, die ähnlich schauen"""
    K = kreuz(P, T)
    n = einheit(K)
    v = T.reshape(-1)
    o = np.argsort(v, kind='stable')
    grenzen = np.flatnonzero(np.diff(v[o], prepend=-1))
    enden = np.append(grenzen[1:], len(o))
    aus = np.zeros((len(v), 3))
    c = np.cos(np.radians(winkel))
    zahl = enden - grenzen
    for z in np.unique(zahl):
        g = grenzen[zahl == z]
        i = o[g[:, None] + np.arange(z)]      # (Ecken, z) Dreiecksecken
        t = i // 3
        gut = np.einsum('abk,ack->abc', n[t], n[t]) >= c
        aus[i.reshape(-1)] = einheit(np.einsum('abc,ack->abk', gut.astype(float), K[t])).reshape(-1, 3)
    return aus.reshape(-1, 3, 3)


def flaechennormalen(s):
    """Je Dreieck die Normale der ebenen Fläche, zu der es gehört, und deren Nummer"""
    fl, kn = _facetten(s.P, s.T), kreuz(s.P, s.T)
    return einheit(np.stack([np.bincount(fl, kn[:, z]) for z in range(3)], 1))[fl], fl


def ecknormalen(s):
    """Normalen je Dreiecksecke: Flächen sind eben, Haut ist überall weich (ihre Flächen stecken nur im gemalten Relief), alles andere ist weich, wo es nicht knickt"""
    if s.art not in ('flach', 'haut'):
        return _ecknormalen(s.P, s.T, s.winkel), np.arange(len(s.T))
    N, fl = flaechennormalen(s)
    return (np.repeat(N[:, None], 3, 1) if s.art == 'flach' else _ecknormalen(s.P, s.T, 181)), fl


def _kanten(P, T, winkel=9.0, schritt=0.25):
    """Punkte entlang der Kanten, die vorstehen und die einspringen: Orte, Winkel, Normale auf der Kante"""
    n = einheit(kreuz(P, T))
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    t = np.tile(np.arange(len(T)), 3)
    _, g = np.unique(np.round(P * 200).astype(np.int64), axis=0, return_inverse=True)      # gleiche Orte zählen als eine Ecke
    g = g.reshape(-1)
    s = np.sort(g[E], 1)
    s = s[:, 0].astype(np.int64) * (g.max() + 1) + s[:, 1]
    o = np.argsort(s, kind='stable')
    j = np.flatnonzero(s[o][1:] == s[o][:-1])
    a, b = o[j], o[j + 1]
    n1, n2 = n[t[a]], n[t[b]]
    w = np.degrees(np.arccos(np.clip((n1 * n2).sum(1), -1, 1)))
    m1, m2 = P[T[t[a]]].mean(1), P[T[t[b]]].mean(1)
    aussen = ((m2 - m1) * n1).sum(1) < 0
    gut = w > winkel
    A, B, w, aussen, M = P[E[a[gut], 0]], P[E[a[gut], 1]], w[gut], aussen[gut], einheit(n1[gut] + n2[gut])
    k = np.maximum(1, np.ceil(np.linalg.norm(B - A, axis=1) / schritt).astype(int))
    i = np.repeat(np.arange(len(k)), k)
    u = (np.arange(len(i)) - np.repeat(np.concatenate([[0], np.cumsum(k)[:-1]]), k) + 0.5) / k[i] if len(k) else np.zeros(0)
    X = A[i] + (B[i] - A[i]) * u[:, None]
    return [(X[m], w[i][m], M[i][m]) for m in (aussen[i], ~aussen[i])]


# ------------------------------------------------------------------ Schatten in Falten und unter Teilen
class Umgebung:
    """Alles in Klötzchen: Wie viel ist rund um einen Punkt verdeckt?"""
    def __init__(s, S, px=0.8, stufen=(1.3, 3.2, 7.5), boden=False):
        L = [(x.W * m, x.T) for x in S if x.schatten for m in ([(1, 1, 1), (-1, 1, 1)] if x.paar else [(1, 1, 1)])]
        W = np.concatenate([p for p, _ in L])
        rand = stufen[-1] * 1.9
        s.lo, s.px = W.min(0) - rand, px
        A = np.zeros(np.ceil((W.max(0) + rand - s.lo) / px).astype(int), np.float32)
        for P, T in L:
            a = np.linalg.norm(kreuz(P, T), axis=1) / 2
            k = np.maximum(1, np.ceil(a / (px * px) * 4).astype(int))
            i = np.repeat(np.arange(len(k)), k)
            r = np.random.default_rng(1).random((len(i), 2))
            u = np.sqrt(r[:, :1])
            Q = P[T[i, 0]] * (1 - u) + P[T[i, 1]] * u * (1 - r[:, 1:]) + P[T[i, 2]] * u * r[:, 1:]
            A[tuple(((Q - s.lo) / px).astype(int).T)] = 1
        A = np.asarray([binary_fill_holes(z) for z in A], np.float32)
        if boden:
            A[:, :max(0, int((0 - s.lo[1]) / px))] = 1
        s.stufen = [(r, gaussian_filter(A, r / px)) for r in stufen]

    def __call__(s, P, N):
        a = np.ones(len(P))
        for r, G in s.stufen:
            v = map_coordinates(G, ((P + N * r * 1.15 - s.lo) / s.px - 0.5).T, order=1, mode='nearest')
            a *= 1 - np.clip((v - 0.125) / 0.72, 0, 1) * 0.92
        return a


# ------------------------------------------------------------------ Flach auslegen
def karten(P, T, grenze=58.0, klein=5.0):
    """Zerlegt ein Netz in Karten, die man flach hinlegen kann. Gibt je Dreieck eine Nummer. Karten unter klein cm² kommen zu einer Nachbarin, wenn sie nicht zu steil dazu stehen"""
    K_ = kreuz(P, T)
    A = np.linalg.norm(K_, axis=1)
    n = K_ / np.maximum(A, 1e-12)[:, None]
    _, g = np.unique(np.round(P * 500).astype(np.int64), axis=0, return_inverse=True)
    g = g.reshape(-1)
    E = np.sort(g[np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])], 1)
    s = E[:, 0].astype(np.int64) * (g.max() + 1) + E[:, 1]
    o = np.argsort(s, kind='stable')
    j = np.flatnonzero(s[o][1:] == s[o][:-1])
    nb = [[] for _ in range(len(T))]
    for x, y in zip((o[j] % len(T)).tolist(), (o[j + 1] % len(T)).tolist()):
        nb[x].append(y)
        nb[y].append(x)
    nr, c, z = np.full(len(T), -1), np.cos(np.radians(grenze)), 0
    summe, liste = [], []
    for i in np.argsort(-A).tolist():
        if nr[i] >= 0:
            continue
        m, rand, alle_ = K_[i].copy(), [i], [i]
        nr[i] = z
        while rand:
            neu_, u = [], m / max(np.linalg.norm(m), 1e-12)
            for t_ in rand:
                for y in nb[t_]:
                    if nr[y] < 0 and n[y] @ u > c:
                        nr[y] = z
                        m = m + K_[y]
                        neu_.append(y)
            alle_ += neu_
            rand = neu_
        summe.append(m), liste.append(alle_)
        z += 1
    # Kleine Karten auflösen
    flaeche_ = [A[l].sum() / 2 for l in liste]
    for i in np.argsort(flaeche_).tolist():
        if flaeche_[i] > klein:
            break
        best = None
        for q in {int(nr[y]) for t_ in liste[i] for y in nb[t_]} - {i}:
            w = (n[liste[i]] @ einheit(summe[q] + summe[i])).min()
            if w > 0.30 and (best is None or w > best[0]):
                best = (w, q)
        if best:
            q = best[1]
            nr[liste[i]] = q
            summe[q], flaeche_[q] = summe[q] + summe[i], flaeche_[q] + flaeche_[i]
            liste[q] += liste[i]
            liste[i] = []
    return np.unique(nr, return_inverse=True)[1].reshape(-1), len(np.unique(nr))


def _entfalte(s, nr, z, uv):
    """Liegt eine Karte irgendwo doppelt, kommen die Dreiecke, die schon Belegtes überdecken, auf eigene Karten. Sonst bekäme eines die Farbe des anderen"""
    nr = nr.copy()
    _, g = np.unique(np.round(s.P * 500).astype(np.int64), axis=0, return_inverse=True)
    G = g.reshape(-1)[s.T]
    d1, d2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    flaeche_ = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    o = np.argsort(nr, kind='stable')
    grenzen, neu = np.searchsorted(nr[o], np.arange(z + 1)), z
    for k in range(z):
        t = o[grenzen[k]:grenzen[k + 1]]
        if len(t) < 2:
            continue
        q = uv[t] - uv[t].min((0, 1)) + 1
        m = np.ceil(q.max((0, 1))).astype(int) + 2
        voll, weg = np.zeros((m[1], m[0]), bool), []
        for i in np.argsort(-np.abs(flaeche_[t])).tolist():
            d3 = q[i]
            lo, hi = np.floor(d3.min(0)).astype(int), np.ceil(d3.max(0)).astype(int)
            x, y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
            e = np.full(x.shape, -1e9)
            for j in range(3):
                p, v = d3[j], d3[(j + 1) % 3] - d3[j]
                e = np.maximum(e, ((x - p[0]) * v[1] - (y - p[1]) * v[0]) * np.sign(flaeche_[t[i]]) / max(np.hypot(*v), 1e-9))
            innen, S = e < -0.3, voll[lo[1]:hi[1], lo[0]:hi[0]]
            if flaeche_[t[i]] <= 0 or (innen.any() and S[innen].mean() > 0.05):
                weg.append(t[i])
            else:
                S |= innen
        if weg:      # was zusammenhängt, bleibt zusammen
            from scipy.sparse import coo_matrix
            from scipy.sparse.csgraph import connected_components
            weg = np.array(weg)
            c = coo_matrix((np.ones(3 * len(weg)), (np.repeat(np.arange(len(weg)), 3), len(weg) + G[weg].reshape(-1))), shape=(len(weg) + G.max() + 1,) * 2)
            _, c = np.unique(connected_components(c, directed=False)[1][:len(weg)], return_inverse=True)
            nr[weg] = neu + c.reshape(-1)
            neu += c.max() + 1
    return nr, neu


def _kantenwinkel(q):
    """Richtungen der Kanten am Umriss, 0…90°, dazu nichts gedreht"""
    from scipy.spatial import ConvexHull, QhullError
    try:
        h = q[ConvexHull(q).vertices]
    except QhullError:
        return [0.0]
    v = np.roll(h, -1, 0) - h
    v = v[np.linalg.norm(v, axis=1) > 0.15 * np.linalg.norm(v, axis=1).max()]
    return np.unique(np.round(np.arctan2(v[:, 1], v[:, 0]) % (np.pi / 2), 5))


def lege_aus(S, dichte, seite=512, luft=2, zelle=4):
    """Alle Stücke flach auf Seiten legen, jede Karte dorthin, wo sie zwischen die anderen passt. Gibt je Stück uv je Dreiecksecke (Bildpunkte) und die Seite je Dreieck"""
    K = []
    for s in S:
        nr, z = karten(s.P, s.T)
        n, Q = kreuz(s.P, s.T), s.P[s.T]
        for _ in range(4):
            N = einheit(np.stack([np.bincount(nr, n[:, k], z) for k in range(3)], 1))
            a = np.where(np.abs(N[:, 1:2]) < 0.9, V(0, 1, 0), V(1, 0, 0))
            U = einheit(np.cross(a, N))
            W = np.cross(N, U)
            uv = np.stack([np.einsum('abk,ak->ab', Q, U[nr]), np.einsum('abk,ak->ab', Q, W[nr])], -1) * s.dicht * dichte
            nr, neu = _entfalte(s, nr, z, uv)
            if neu == z:
                break
            z = neu
        s.uv, s.seite = np.zeros_like(uv), np.zeros(len(s.T), int)
        o = np.argsort(nr, kind='stable')
        grenzen = np.searchsorted(nr[o], np.arange(z + 1))
        for k in range(z):
            t = o[grenzen[k]:grenzen[k + 1]]
            q = uv[t].reshape(-1, 2)
            best = None
            for w in _kantenwinkel(q):      # eine Kante liegt genau auf den Bildpunkten, sonst bekommen gerade Kanten Sägezähne
                c, d = np.cos(w), np.sin(w)
                r = q @ np.array([[c, -d], [d, c]])
                f = np.ptp(r, axis=0).prod()
                if best is None or f < best[0]:
                    best = (f, r)
            r = best[1] - best[1].min(0) + luft + 1.0
            m = np.ceil(r.max(0) + luft + 1.0).astype(int)
            assert m.max() <= seite, f'{s.name}: Karte zu gross ({m})'
            # Umriss der Karte samt Luft, grob gerastert
            g = (-(-m // zelle)).astype(int)
            maske = np.zeros((g[1] * zelle, g[0] * zelle), bool)
            for d3 in r.reshape(-1, 3, 2):
                lo, hi = np.maximum(np.floor(d3.min(0) - luft - 1), 0).astype(int), np.ceil(d3.max(0) + luft + 1).astype(int)
                x, y = np.meshgrid(np.arange(lo[0], min(hi[0], maske.shape[1])) + 0.5, np.arange(lo[1], min(hi[1], maske.shape[0])) + 0.5)
                e, ab = np.full(x.shape, -1e9), np.cross(d3[1] - d3[0], d3[2] - d3[0])
                for i in range(3):
                    p, v = d3[i], d3[(i + 1) % 3] - d3[i]
                    e = np.maximum(e, ((x - p[0]) * v[1] - (y - p[1]) * v[0]) * np.sign(ab) / max(np.hypot(*v), 1e-9))
                maske[lo[1]:lo[1] + x.shape[0], lo[0]:lo[0] + x.shape[1]] |= e < luft + 0.6
            K.append((s, t, r.reshape(-1, 3, 2), maske.reshape(g[1], zelle, g[0], zelle).any((1, 3))))
    G = seite // zelle
    schluessel = hashlib.md5(b''.join(np.packbits(k[3]).tobytes() + bytes(str(k[3].shape), 'ascii') for k in K)).hexdigest()
    lagen, alt = gemerkt('auslegen', schluessel, lambda: _packe([k[3] for k in K], G))
    for (s, t, r, maske), (j, drehung, y, x) in zip(K, lagen):
        h, b = np.array(maske.shape) * zelle
        for _ in range(drehung):      # wie np.rot90: (x, y) → (y, b − x)
            r = np.stack([r[..., 1], b - r[..., 0]], -1)
            h, b = b, h
        s.uv[t], s.seite[t] = r + np.array([x, y]) * zelle, j
    zahl = max(l[0] for l in lagen) + 1
    sag(f'{len(K)} Karten auf {zahl} Seiten, {sum(k[3].sum() for k in K) / (zahl * G * G) * 100:.0f}% belegt')
    return zahl


def _packe(M, G):
    """Umrisse auf Seiten zu G × G Zellen verteilen, die grossen zuerst, jeden in die erste Lücke, in die er passt"""
    seiten, fern, frei_, aus = [], [], [], [None] * len(M)
    for i in np.argsort([-m.sum() - 0.6 * max(m.shape) ** 2 for m in M], kind='stable'):
        maske = M[i]
        best = None
        for drehung in range(4 if maske.size > 20 else 2):
            m = np.rot90(maske, drehung)
            if max(m.shape) > G:
                continue
            f = np.conj(np.fft.rfft2(m.astype(np.float32), (G, G)))
            for j in range(len(seiten)):
                if frei_[j] < m.sum():
                    continue
                frei = np.fft.irfft2(fern[j] * f, (G, G))[:G - m.shape[0] + 1, :G - m.shape[1] + 1] < 0.5
                if frei.any():
                    y, x = np.argwhere(frei)[0]
                    wert = (j, y + m.shape[0] * 0.5, x)
                    if best is None or wert < best[0]:
                        best = (wert, j, drehung, y, x, m)
                    break
        if best is None:
            seiten.append(np.zeros((G, G), bool)), fern.append(None), frei_.append(G * G)
            best = (None, len(seiten) - 1, 0, 0, 0, maske)
        _, j, drehung, y, x, m = best
        seiten[j][y:y + m.shape[0], x:x + m.shape[1]] |= m
        fern[j], frei_[j] = np.fft.rfft2(seiten[j].astype(np.float32)), G * G - seiten[j].sum()
        aus[i] = (j, drehung, int(y), int(x))
    return aus


def rastere(uv, seite, zahl, n):
    """Welches Dreieck liegt unter welchem Bildpunkt? Gibt Nummern und Anteile"""
    nr, bary = np.full((zahl, n, n), -1, np.int32), np.zeros((zahl, n, n, 3), np.float32)
    Q = uv - 0.5
    lo, hi = np.floor(Q.min(1) - 0.7).astype(int), np.ceil(Q.max(1) + 0.7).astype(int)
    lo, hi = np.clip(lo, 0, n - 1), np.clip(hi, 0, n - 1)
    d1, d2 = Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]
    det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    for i in np.flatnonzero(np.abs(det) > 1e-9):
        x, y = np.arange(lo[i, 0], hi[i, 0] + 1), np.arange(lo[i, 1], hi[i, 1] + 1)
        X, Y = x[None] - Q[i, 0, 0], y[:, None] - Q[i, 0, 1]
        b = (X * d2[i, 1] - Y * d2[i, 0]) / det[i]
        c = (Y * d1[i, 0] - X * d1[i, 1]) / det[i]
        a = 1 - b - c
        g = np.minimum(np.minimum(a, b), c)      # etwas über den Rand hinaus, damit keine Lücken bleiben
        S = nr[seite[i], lo[i, 1]:hi[i, 1] + 1, lo[i, 0]:hi[i, 0] + 1]
        B = bary[seite[i], lo[i, 1]:hi[i, 1] + 1, lo[i, 0]:hi[i, 0] + 1]
        m = (g > -0.75 / max(np.sqrt(abs(det[i])), 1.0)) & (g > np.where(S >= 0, B.min(-1), -9))
        S[m] = i
        B[m] = np.stack(np.broadcast_arrays(a, b, c), -1)[m]
    return nr, bary


# ------------------------------------------------------------------ Malen
class K:
    pass


def _geteilt(form, art=np.float32):
    """Speicher, in den alle Prozesse schreiben"""
    import mmap
    return np.frombuffer(mmap.mmap(-1, int(np.prod(form)) * np.dtype(art).itemsize), art).reshape(form)


def bemale(s, i, b, umwelt=None):
    """Malt Punkte auf einem Stück. i: Dreiecke, b: baryzentrisch. Gibt k (siehe Stueck), die Farbe und die glatte Normale zurück"""
    b = b / b.sum(1, keepdims=True)
    k, t = K(), s.T[i]
    k.P, k.uvw, k.n, k.stueck, k.dreieck = (s.P[t] * b[..., None]).sum(1), (s.uvw[t] * b[..., None]).sum(1), len(i), s, i
    EN, fl = ecknormalen(s)
    k.flaeche = fl[i]
    N0 = einheit((EN[i] * b[..., None]).sum(1))
    k.N = flaechennormalen(s)[0][i] if s.art == 'haut' else N0.copy()
    k.grat, k.kehle = np.zeros(k.n), np.zeros(k.n)
    for feld, (A, kw, M) in zip(('grat', 'kehle'), _kanten(s.P, s.T, schritt=max(0.04, 0.25 * min(s.rand, s.fase)))):      # so fein, dass man die Punkte nicht als Perlen sieht
        if len(A):
            d, q = cKDTree(A).query(k.P, distance_upper_bound=max(s.rand, s.fase) * 1.05)
            ok = np.isfinite(d)
            x = np.zeros(k.n)
            x[ok] = np.clip(1 - d[ok] / s.rand, 0, 1) * np.clip(kw[q[ok]] / 45, 0, 1)
            setattr(k, feld, x)
            f = np.zeros(k.n)      # Fase: Auf der Kante schauen beide Seiten gleich
            f[ok] = glatt(s.fase, 0, d[ok])
            k.N[ok] += (M[q[ok]] - k.N[ok]) * f[ok][:, None]
    if s.weich and s.form is not None:
        w = s.weich(k.P) if callable(s.weich) else np.full(k.n, float(s.weich))
        k.N = misch(k.N, einheit(steigung(s.form, k.P, 0.35)), w[:, None])
        k.grat = k.grat * (1 - glatt(0.55, 1.0, w))
    k.N = einheit(k.N)
    k.G = N0
    k.W, k.NW, k.GW = k.P @ s.R.T + s.t, k.N @ s.R.T, N0 @ s.R.T
    k.ao = s.offen + (1 - s.offen) * (umwelt(k.W, k.GW) if umwelt else np.ones(k.n))
    k.hoehe, k.roh, k.glanz = np.zeros(k.n), np.zeros(k.n), np.full(k.n, 0.5)
    return k, np.clip(s.malen(k) if callable(s.malen) else flaeche(k.n, s.malen), 0, 1), N0


def backe(S, umwelten, dichte, seite=512, fein=2):
    """Alles auslegen und malen. umwelten: {Name: Umgebung}. Gibt sechs Bilder je Seite: Farbe, Normale x, Normale y, Schatten, roh, Glanz. Die Normalen gelten gegenüber den Eckennormalen, im Rahmen der Abwicklung"""
    dichte = dichte / FEIN
    alle_, S = S, [s for s in S if s.wie is None]
    zahl = lege_aus(S, dichte, seite)
    for s in alle_:
        if s.wie:
            s.T, s.uv, s.seite = s.wie.T, s.wie.uv, s.wie.seite
    n = seite * fein
    alle_uv, alle_s = np.concatenate([s.uv for s in S]) * fein, np.concatenate([s.seite for s in S])
    nr, bary = rastere(alle_uv, alle_s, zahl, n)
    sag(f'gerastert, {np.mean(nr >= 0) * 100:.0f}% bemalt')
    F, N, H, X = _geteilt((zahl, n, n, 3)), _geteilt((zahl, n, n, 3)), _geteilt((zahl, n, n)), _geteilt((zahl, n, n, 3))
    N[..., 2] = 1
    X[..., 0] = 1
    von = np.concatenate([[0], np.cumsum([len(s.T) for s in S])])
    order = np.argsort(nr, axis=None, kind='stable')
    sortiert = nr.reshape(-1)[order]

    def male(j):
        s = S[j]
        w = order[np.searchsorted(sortiert, von[j]):np.searchsorted(sortiert, von[j + 1])]
        if not len(w):
            return
        i, b = nr.reshape(-1)[w] - von[j], np.clip(bary.reshape(-1, 3)[w].astype(float), 0, 1)
        k, c, N0 = bemale(s, i, b, umwelten[s.welt])
        # Farbe gegenüber der Farbe der Person: Der Shader rechnet Bild × mix((2 × Ton)^2.2, 1, roh)
        roh = np.clip(np.broadcast_to(k.roh, (k.n,)), 0, 1)
        if s.platz:
            g = (2 * farbe(s.grund)) ** 2.2
            c = linear(c)
            hell = (c @ V(0.21, 0.72, 0.07)) / (g @ V(0.21, 0.72, 0.07))      # treu 0: Nur die Helligkeit bleibt, damit helle Kanten zu jeder Farbe passen und nicht ins Grüne oder Blaue kippen
            c = np.clip(bildschirm(misch(hell[:, None] * g, c, np.maximum(roh, s.treu)[:, None]) / (g * (1 - roh[:, None]) + roh[:, None])), 0, 1)
        # Rahmen aus der Abwicklung, wie ihn rahmen3() in stoff.js aus den Ableitungen bildet
        A, B, C = s.P[s.T[:, 0]], s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]]
        nn = np.cross(B, C)
        l2 = np.maximum((nn * nn).sum(1, keepdims=True), 1e-12)
        gb, gc = np.cross(C, nn) / l2, np.cross(nn, B) / l2
        d1, d2 = s.uv[:, 1] - s.uv[:, 0], s.uv[:, 2] - s.uv[:, 0]
        Tu, Tv = gb * d1[:, :1] + gc * d2[:, :1], gb * d1[:, 1:2] + gc * d2[:, 1:2]
        mass = np.maximum(np.maximum(np.linalg.norm(Tu, axis=1), np.linalg.norm(Tv, axis=1)), 1e-9)[:, None]
        Tu, Tv = (Tu / mass)[i], (Tv / mass)[i]
        a, b2, c2 = (k.N * Tu).sum(1), (k.N * Tv).sum(1), np.maximum((k.N * N0).sum(1), 0.05)
        uu, vv, uv = (Tu * Tu).sum(1), (Tv * Tv).sum(1), (Tu * Tv).sum(1)
        det = np.maximum(uu * vv - uv * uv, 1e-6)
        F.reshape(-1, 3)[w] = c
        N.reshape(-1, 3)[w] = np.stack([(a * vv - b2 * uv) / det, (b2 * uu - a * uv) / det, c2], 1)
        H.reshape(-1)[w] = np.broadcast_to(k.hoehe, (k.n,)) * s.dicht * dichte * fein      # in Bildpunkten
        X.reshape(-1, 3)[w] = np.stack([np.clip(k.ao, 0, 1), roh, np.clip(np.broadcast_to(k.glanz, (k.n,)), 0, 1)], 1)
    folge = np.argsort([-(von[j + 1] - von[j]) for j in range(len(S))])
    verteilt([lambda j=j: male(j) for j in folge])
    sag('gemalt')
    # Relief dazu: Steigung in der Abwicklung, nur zwischen Bildpunkten derselben Karte
    da = nr >= 0
    for ax, z in ((2, 0), (1, 1)):
        v, h = np.roll(H, -1, ax), np.roll(H, 1, ax)
        dv, dh = np.roll(da, -1, ax) & da, np.roll(da, 1, ax) & da
        N[..., z] -= np.clip((np.where(dv, v - H, 0) + np.where(dh, H - h, 0)) / np.maximum(dv.astype(int) + dh, 1), -1.5, 1.5) * N[..., 2]
    # Lücken füllen, dann verkleinern
    aus = []
    for j in range(zahl):
        q = distance_transform_edt(~da[j], return_distances=False, return_indices=True)
        B = np.concatenate([F[j], einheit(N[j]), X[j]], -1)[tuple(q)]
        B = B.reshape(seite, fein, seite, fein, 9).mean((1, 3))
        m = einheit(B[..., 3:6])
        aus.append((B[..., :3], m[..., 0] * 0.5 + 0.5, -m[..., 1] * 0.5 + 0.5, B[..., 6], B[..., 7], B[..., 8]))
    sag('gebacken')
    return aus


def speichere(seiten, ordner, name='figur', guete=78):
    """Je Seite ein Bild, sechs Felder untereinander"""
    os.makedirs(ordner, exist_ok=True)
    summe = 0
    for j, (f, nx, ny, a, r, g) in enumerate(seiten):
        grau = lambda x: np.repeat(np.clip(x, 0, 1)[..., None], 3, -1)
        B = np.concatenate([np.clip(f, 0, 1), grau(nx), grau(ny), grau(a), grau(r), grau(g)])
        p = os.path.join(ordner, f'kachel-{name}{j}.webp')
        Image.fromarray(np.round(B * 255).astype(np.uint8)).save(p, quality=guete, method=6)
        summe += os.path.getsize(p)
    sag(f'{len(seiten)} Seiten, {summe / 1024:.0f} KB')
