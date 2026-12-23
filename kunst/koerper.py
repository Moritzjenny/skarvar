# Körper aus Abstandsfunktionen: f(P) < 0 ist innen. Damit lassen sich Rillen, Brüche und Dellen wirklich herausnehmen.
# haut() macht daraus ein Netz und legt grosse Dreiecke auf ebene Flächen, kleine an die Kanten.
import numpy as np
import bpy      # zuerst: Erst damit gibt es bmesh und mathutils

from netz import Netz, V, einheit, kasten, normalen


def ebene(P, n, d):
    n = np.asarray(n, float)
    n = n / np.linalg.norm(n)
    return P @ n - d


def smax(a, b, k):
    """Schnitt zweier Körper, die Kante um etwa k gebrochen"""
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def smin(a, b, k):
    return -smax(-a, -b, k)


def haut(f, lo, hi, px, ziel=None):
    """Fläche f = 0 als Dreiecksnetz. px: Rasterweite in Metern, ziel: so viele Dreiecke bleiben übrig"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / px).astype(int) + 1
    ax = [lo[k] + np.arange(n[k]) * px for k in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    D = f(G.reshape(-1, 3)).reshape(n)
    D = np.where(D == 0, 1e-9, D)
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
        q = np.where((v0[gut] < 0)[:, None], q, q[:, ::-1])
        quer.append(q)
    q = np.concatenate(quer)
    da = np.flatnonzero(C.reshape(-1))
    nr = np.full(C.size, -1)
    nr[da] = np.arange(len(da))
    P = S.reshape(-1, 3)[da] / C.reshape(-1)[da][:, None] * px + lo
    q = nr[q]
    T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    return P, T if ziel is None else None, q if ziel else None


def vereinfache(P, q, ziel):
    """Blender legt die Ecken zusammen, wo die Fläche eben ist"""
    m = bpy.data.meshes.new('k')
    m.from_pydata(P.tolist(), [], q.tolist())
    m.update()
    o = bpy.data.objects.new('k', m)
    bpy.context.scene.collection.objects.link(o)
    x = o.modifiers.new('d', 'DECIMATE')
    x.ratio = min(1.0, ziel / (2 * len(q)))
    x.use_collapse_triangulate = True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    g = e.to_mesh()
    g.calc_loop_triangles()
    A, B = np.zeros(len(g.vertices) * 3), np.zeros(len(g.loop_triangles) * 3, int)
    g.vertices.foreach_get('co', A)
    g.loop_triangles.foreach_get('vertices', B)
    e.to_mesh_clear()
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(m)
    return A.reshape(-1, 3), B.reshape(-1, 3)


def koerper(f, lo, hi, px, ziel):
    P, _t, q = haut(f, lo, hi, px, ziel)
    return vereinfache(P, q, ziel)


def quader(nz, mitte, masse, R=None, stoff='holz', ton='#ffffff', fase=0.012, faser=0, meter=0.8, ao=1.0, schief=0.0, w=None):
    """Brett oder Klotz mit gebrochenen Kanten. faser: Achse, der die Holzfaser folgt"""
    h = np.asarray(masse, float) / 2
    f = np.minimum(fase, h * 0.45)
    P, N, T, U = [], [], [], []
    e = lambda s, k: np.array([s[j] * (h[j] - (0 if j == k else f[j])) for j in range(3)])
    ecken = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    nr = {}
    for s in ecken:
        for k in range(3):
            nr[s, k] = len(P)
            P.append(e(s, k))
            n = np.zeros(3)
            n[k] = s[k]
            N.append(n)
            rest = [j for j in range(3) if j != k]
            v = faser if faser in rest else rest[1]
            u = [j for j in rest if j != v][0]
            U.append([P[-1][u] / meter + 0.37 * k, P[-1][v] / meter])

    def flaeche(L):
        A = [P[i] for i in L]
        n = np.cross(A[1] - A[0], A[2] - A[0])
        if n @ sum(A) < 0:
            L = L[::-1]
        T.extend([[L[0], L[i], L[i + 1]] for i in range(1, len(L) - 1)])
    for k in range(3):
        a, b = [j for j in range(3) if j != k]
        for s in (-1, 1):
            q = []
            for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                c = [0, 0, 0]
                c[k], c[a], c[b] = s, x, y
                q.append(nr[tuple(c), k])
            flaeche(q)
        for x in (-1, 1):
            for y in (-1, 1):
                c, d = [0, 0, 0], [0, 0, 0]
                c[k], d[k] = -1, 1
                c[a] = d[a] = x
                c[b] = d[b] = y
                flaeche([nr[tuple(c), a], nr[tuple(d), a], nr[tuple(d), b], nr[tuple(c), b]])
    for s in ecken:
        flaeche([nr[s, 0], nr[s, 1], nr[s, 2]])
    P, N = np.array(P), np.array(N)
    if schief and w is not None:
        P = P + np.repeat(w.normal(0, schief, (8, 3)), 3, 0)
    if R is not None:
        P, N = P @ np.asarray(R).T, N @ np.asarray(R).T
    nz.dazu(P + np.asarray(mitte, float), T, N, U, ton, stoff, ao)
    return nz
