# Felsen, Moos, Farne, Sträucher, Gräser, Fichten, Äste. Grundgrösse in Metern; das Spiel dreht, skaliert und verteilt sie.
import numpy as np
import bpy      # zuerst: Erst damit gibt es bmesh und mathutils
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import ConvexHull, HalfspaceIntersection

from blatt import TAU, farbe, glatt, misch, rampe
from netz import Netz, V, achse, blattform, einheit, kasten, normalen, rohr

W = np.random.default_rng


# ------------------------------------------------------------------ Hilfen
def rausch3(P, seed=0, wellen=1.0):
    """Weiches Rauschen im Raum, −1…1"""
    P = np.asarray(P, float) * wellen + seed * 17.13
    i = np.floor(P).astype(np.int64)
    f = P - i
    u = f * f * (3 - 2 * f)
    def z(a, b, c):
        n = (i[..., 0] + a) * 374761393 + (i[..., 1] + b) * 668265263 + (i[..., 2] + c) * 2147483647
        n = (n ^ (n >> 13)) * 1274126177 & 0xffffffff
        return ((n ^ (n >> 16)) & 0xffffffff) / 4294967295 * 2 - 1
    L = lambda a, b, t: a + (b - a) * t
    return L(L(L(z(0, 0, 0), z(1, 0, 0), u[..., 0]), L(z(0, 1, 0), z(1, 1, 0), u[..., 0]), u[..., 1]),
             L(L(z(0, 0, 1), z(1, 0, 1), u[..., 0]), L(z(0, 1, 1), z(1, 1, 1), u[..., 0]), u[..., 1]), u[..., 2])


def schatten(P, N, baum, strahlen=40, weit=1.2, boden=None, seed=1):
    """Wie offen liegt jede Ecke? 1 frei, 0 ganz zu"""
    w = W(seed)
    k = np.arange(strahlen) + 0.5
    phi, th = np.arccos(np.sqrt(1 - k / strahlen)), np.pi * (1 + 5 ** 0.5) * k
    H = np.stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)], -1)
    aus = np.zeros(len(P))
    for i, (p, n) in enumerate(zip(P, N)):
        a = einheit(np.cross(n, V(0, 0, 1) if abs(n[2]) < 0.9 else V(1, 0, 0)))
        D = H @ np.stack([a, np.cross(n, a), n])
        s = p + n * 0.004
        o = 0.0
        for d in D:
            t = baum.ray_cast(Vector(s), Vector(d), weit)[3]
            if boden is not None and d[1] < -1e-3:
                tb = (boden - s[1]) / d[1]
                if 0 <= tb < weit:
                    t = tb if t is None else min(t, tb)
            o += 1.0 if t is None else min(1.0, (t / weit) ** 0.6)
        aus[i] = o / strahlen
    return aus


def bvh(P, T):
    return BVHTree.FromPolygons([Vector(p) for p in P], [tuple(int(x) for x in t) for t in T])


def vieleck(w, ebenen=13, mass=(1, 1, 1), ecken=7, fase=0.07, stufen=2, streu=0.22, tief=0.72, teilen=0.55, rau=0.018):
    """Ein geschlagener Block: Schnitt aus Ebenen, Ecken weg, Kanten stumpf, Flächen ein wenig uneben"""
    k = np.arange(ebenen) + 0.5
    phi, th = np.arccos(1 - 2 * k / ebenen), np.pi * (1 + 5 ** 0.5) * k + w.random() * TAU
    N = einheit(np.stack([np.cos(th) * np.sin(phi), np.cos(phi), np.sin(th) * np.sin(phi)], -1) + w.normal(0, streu, (ebenen, 3)))
    hs = np.column_stack([N, -w.uniform(tief, 1, ebenen)])
    X = HalfspaceIntersection(hs, np.zeros(3)).intersections
    for _ in range(ecken):
        n = einheit(w.normal(0, 1, 3))
        hs = np.vstack([hs, [*n, -(X @ n).max() * w.uniform(0.84, 0.95)]])
        X = HalfspaceIntersection(hs, np.zeros(3)).intersections
    X = X[ConvexHull(X).vertices] * np.asarray(mass)
    b = bmesh.new()
    for x in X:
        b.verts.new(x)
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=0.02)
    e = bmesh.ops.convex_hull(b, input=b.verts)
    bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS')
    bmesh.ops.dissolve_limit(b, angle_limit=0.05, verts=b.verts, edges=b.edges)
    bmesh.ops.bevel(b, geom=list(b.edges) + list(b.verts), offset=fase * min(mass), segments=stufen, profile=0.55, affect='EDGES', clamp_overlap=True)
    bmesh.ops.triangulate(b, faces=b.faces)
    if teilen:
        for _ in range(2):
            lang = [k for k in b.edges if k.calc_length() > teilen]
            if lang:
                bmesh.ops.subdivide_edges(b, edges=lang, cuts=1, use_grid_fill=False)
                bmesh.ops.triangulate(b, faces=b.faces)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.verts.ensure_lookup_table()
    P = np.array([v.co[:] for v in b.verts])
    T = np.array([[v.index for v in f.verts] for f in b.faces])
    b.free()
    P = P + normalen(P, T) * (rausch3(P, 3, 2.2) * rau)[:, None]
    return P, T


# ------------------------------------------------------------------ Steine und Moos
def fels(seed, flach=0.85, teile=2, moos=True, schatten_nur=False):
    """schatten_nur: derselbe Stein mit einfachen Kanten, ohne Moos und eine Spur kleiner. Er wirft den Schatten, sieben Mal weniger Dreiecke"""
    w = W(seed)
    fein = dict(stufen=1, teilen=0) if schatten_nur else {}
    Pn, Tn, n = [], [], 0
    for k in range(teile):
        g = 1.0 if k == 0 else w.uniform(0.45, 0.68)
        P, T = vieleck(w, 12 if k == 0 else 9, (g, g * flach * w.uniform(0.85, 1.1), g * w.uniform(0.8, 1.0)), 7 if k == 0 else 3, 0.085, **fein)
        if k:
            a = w.random() * TAU
            P = P + V(np.cos(a) * 0.72, -0.25 * w.random(), np.sin(a) * 0.66)
        P[:, 1] += 0.35 * flach
        Pn.append(P), Tn.append(T + n)
        n += len(P)
    P, T = np.concatenate(Pn), np.concatenate(Tn)
    s = np.maximum(np.abs(P[:, [0, 2]]).max(), 1e-6)
    P[:, [0, 2]] /= s
    P[:, 1] /= P[:, 1].max()
    N = normalen(P, T)
    T = T[(P[T][:, :, 1] > -0.32).any(1)]
    if schatten_nur:
        return Netz().dazu(P - N * 0.012, T, N, stoff='fels')
    B = bvh(P, T)
    p, t, nn, uv, i = kasten(P, T, N, 2.8)
    nz = Netz()
    ao = schatten(P, N, B, 40, 0.9, 0.0)[i]
    unten = glatt(0.35, -0.1, p[:, 1])
    ton = 0.98 + 0.10 * rausch3(p, seed, 1.3)[:, None] - 0.22 * unten[:, None] * [1, 1, 1.05]
    nz.dazu(p, t, nn, uv, ton, 'fels', 0.25 + 0.75 * ao)
    if moos:
        moosdecke(nz, B, w, 0.9)
    return nz


def moosdecke(nz, B, w, r, dick=0.085, neig=0.60, um=(0, 0), seg=30, hoch=3.0, seed=5):
    """Ein Moospolster liegt oben auf dem Stein: aussen dünn und ausgefranst, innen dick"""
    def auf(x, z):
        o, n, _, _ = B.ray_cast(Vector((x, hoch, z)), Vector((0, -1, 0)))
        return (None, 0) if o is None else (o[1], abs(n[1]))
    # Mitte: wo es rundum am flachsten ist
    best, mitte = -1, um
    for _ in range(60):
        a, q = w.random() * TAU, r * 0.55 * w.random()
        x, z = um[0] + np.cos(a) * q, um[1] + np.sin(a) * q
        s = sum(auf(x + dx * r * 0.25, z + dz * r * 0.25)[1] for dx in (-1, 0, 1) for dz in (-1, 0, 1)) + (auf(x, z)[0] or 0) * 1.5
        if s > best:
            best, mitte = s, (x, z)
    w1, w2 = w.random() * TAU, w.random() * TAU
    weit = []
    for k in range(seg):
        a = k / seg * TAU
        q, lim = 0.06, r * (0.78 + 0.2 * np.sin(2 * a + w1) + 0.13 * np.sin(5 * a + w2))
        fehl, vor = 0, auf(*mitte)[0]
        while q < lim:
            h, n = auf(mitte[0] + np.cos(a) * q, mitte[1] + np.sin(a) * q)
            if h is None or h < vor - 0.05 - 0.05 / max(neig, 0.3) * 0.6:      # Kante: Hier fällt der Stein ab
                break
            fehl, vor = (fehl + 1 if n < neig else 0), h
            if fehl > 2:
                break
            q += 0.03
        weit.append(max(0.06, q - 0.03))
    weit = np.array(weit)
    weit = np.minimum(weit, 0.5 * weit + 0.25 * (np.roll(weit, 1) + np.roll(weit, -1)) + 0.03)
    grund = auf(*mitte)[0] or 0
    ringe = [0.0, 0.32, 0.6, 0.8, 0.92, 1.0, 1.035]
    P, A, F = [], [], []
    for j, s in enumerate(ringe):
        for k in range(seg):
            a = k / seg * TAU
            q = weit[k] * s * (1 + (0.05 if k % 2 else -0.03) * (s > 0.9))
            x, z = mitte[0] + np.cos(a) * q, mitte[1] + np.sin(a) * q
            h = None
            for z0 in (1.0, 0.94, 0.86, 0.7, 0.5):
                h, _n = auf(mitte[0] + np.cos(a) * q * z0, mitte[1] + np.sin(a) * q * z0)
                innen = auf(mitte[0] + np.cos(a) * q * 0.8, mitte[1] + np.sin(a) * q * 0.8)[0]
                if h is not None and (innen is None or h > innen - 0.16):
                    break
                h = None
            h = grund if h is None else h
            dicke = dick * np.sqrt(max(0, 1 - s ** 3.2)) * (0.75 + 0.5 * (0.5 + 0.5 * rausch3(V(x, 0, z), seed, 5.0)))
            P.append([x, (h or 0) + (dicke if j < len(ringe) - 1 else -0.03), z])
            A.append(0.55 + 0.45 * glatt(1.0, 0.72, s))
            F.append(misch(np.array([0.72, 0.74, 0.70]), np.array([1.05, 1.04, 0.95]), float(glatt(1.02, 0.55, s))))
    T = []
    for j in range(len(ringe) - 1):
        for k in range(seg):
            a, b, c, d = j * seg + k, j * seg + (k + 1) % seg, (j + 1) * seg + (k + 1) % seg, (j + 1) * seg + k
            T += [[a, c, d]] if j == 0 else [[a, b, c], [a, c, d]]
    P, T = np.array(P), np.array(T)
    N = normalen(P, T)
    if N[:, 1].mean() < 0:
        T, N = T[:, ::-1], -N
    nz.dazu(P, T, N, P[:, [0, 2]] / 1.5, np.array(F), 'moos', np.array(A))
    # ein paar Büschel am Rand brechen den Umriss
    for k in range(seg):
        a = (k + w.random()) / seg * TAU
        q = np.interp(a / TAU * seg, np.arange(seg + 1), np.append(weit, weit[0])) * w.uniform(0.86, 1.0)
        x, z = mitte[0] + np.cos(a) * q, mitte[1] + np.sin(a) * q
        h, _n = auf(x, z)
        if h is not None:
            bueschel(nz, V(x, h + 0.012, z), w, 3, 0.055, V(np.cos(a), 0.55, np.sin(a)))


def bueschel(nz, wo, w, zahl, l, richt=V(0, 1, 0), streu=0.5, wind=(0.0, 0.10), hell=1.0):
    """Kurze Triebe, die aus dem Moos stehen"""
    for _ in range(zahl):
        r = einheit(richt + w.normal(0, streu, 3))
        s = einheit(np.cross(r, w.normal(0, 1, 3))) * l * 0.17
        ll = l * w.uniform(0.7, 1.25)
        t = rampe([(0, '#6a6c28'), (0.6, '#9a9236'), (1, '#c0ae4c')], w.random()) * hell
        P = np.array([wo - s, wo + s, wo + r * ll])
        nz.dazu(P, [[0, 1, 2]], einheit(V(0, 1, 0) + r * 0.5), [[0.35, 0.8], [0.65, 0.8], [0.5, 0.1]], t * np.array([[0.62], [0.62], [1.12]]), 'blatt', [0.6, 0.6, 1], [wind[0], wind[0], wind[1]], 0.6)


def polster(seed, r=1.0, h=0.30, lang=0.72, fern=False):
    """Moospolster am Boden: flach gewölbt, unregelmässiger Rand, oben Büschel"""
    w = W(seed)
    seg, ringe = (17, [0, 0.45, 0.80, 1.0, 1.05]) if fern else (34, [0, 0.25, 0.48, 0.68, 0.84, 0.95, 1.0, 1.05])
    w1, w2, w3 = w.random(3) * TAU
    P, F, A = [], [], []
    form = lambda a: 1 + 0.16 * np.sin(2 * a + w1) + 0.10 * np.sin(3 * a + w2) + 0.05 * np.sin(7 * a + w3)
    hoehe = lambda x, z, s: h * (max(0.0, 1 - min(1, s) ** 1.9) ** 1.15) * (0.86 + 0.40 * rausch3(V(x, 0, z), seed, 2.6)) + 0.02 * rausch3(V(x, 0, z), seed, 9.0) * (s < 0.97)
    for j, s in enumerate(ringe):
        for k in range(seg):
            a = k / seg * TAU
            q = r * s * form(a) * (1 + (0.035 if k % 2 else -0.025) * (s > 0.9))
            x, z = np.cos(a) * q, np.sin(a) * q * lang
            P.append([x, hoehe(x, z, s) if j < len(ringe) - 1 else -0.05, z])
            A.append(0.72 + 0.28 * glatt(1.0, 0.8, s))
            F.append(misch(np.array([0.84, 0.86, 0.82]), np.array([1.10, 1.07, 0.94]), float(glatt(1.0, 0.6, s))))
    T = []
    for j in range(len(ringe) - 1):
        for k in range(seg):
            a, b, c, d = j * seg + k, j * seg + (k + 1) % seg, (j + 1) * seg + (k + 1) % seg, (j + 1) * seg + k
            T += [[a, d, c]] if j == 0 else [[a, c, b], [a, d, c]]
    P, T = np.array(P), np.array(T)
    N = normalen(P, T)
    if N[:, 1].mean() < 0:
        T, N = T[:, ::-1], -N
    nz = Netz().dazu(P, T, N, P[:, [0, 2]] / 1.5, np.array(F), 'moos', np.array(A))
    for _ in range(0 if fern else 64):
        a, s = w.random() * TAU, w.uniform(0.86, 0.97) if w.random() < 0.6 else np.sqrt(w.random()) * 0.85
        q = r * s * form(a)
        x, z = np.cos(a) * q, np.sin(a) * q * lang
        bueschel(nz, V(x, hoehe(x, z, s) - 0.004, z), w, 3, 0.075, V(np.cos(a) * s * 0.8, 0.8, np.sin(a) * s * 0.8))
    return nz


def kiesel(seed):
    w = W(seed)
    P, T = vieleck(w, 9, (1, w.uniform(0.5, 0.75), w.uniform(0.7, 0.95)), 2, 0.12, 1, 0.3, 0.74, 0)
    N = normalen(P, T)
    T = T[(P[T][:, :, 1] > -0.35).any(1)]
    p, t, nn, uv, i = kasten(P, T, N, 2.0)
    return Netz().dazu(p + [0, 0.18, 0], t, nn, uv, [1.02, 0.97, 0.94], 'fels', glatt(-0.5, 0.35, p[:, 1]) * 0.6 + 0.4)


# ------------------------------------------------------------------ Kraut
def zweieck(nz, fuss, richt, oben, l, b, ton, haengt=0.25, wind=(0.3, 1.0), durch=0.8, ao=1.0):
    """Ein Blatt für die Ferne: nur zwei Dreiecke"""
    r = einheit(np.asarray(richt, float))
    s = einheit(np.cross(r, np.asarray(oben, float)))
    c = np.asarray(fuss, float)
    m = c + r * l * 0.45 - V(0, l * haengt * 0.2, 0)
    t = farbe(ton) if isinstance(ton, str) else np.asarray(ton)
    nz.dazu([c, m - s * b / 2, m + s * b / 2, c + r * l - V(0, l * haengt, 0)], [[0, 2, 1], [1, 2, 3]], V(0, 1, 0), [[0.5, 1], [0, 0.55], [1, 0.55], [0.5, 0]], t * np.array([0.8, 0.98, 0.98, 1.1])[:, None], 'blatt', ao, [wind[0], (wind[0] + wind[1]) / 2, (wind[0] + wind[1]) / 2, wind[1]], durch)


def farn(seed, wedel=7, l0=0.85, fern=False):
    w, nz = W(seed), Netz()
    for i in range(wedel):
        a = (i + w.uniform(-0.3, 0.3)) / wedel * TAU
        l = l0 * w.uniform(0.72, 1.12)
        aus, steil, kipp = V(np.cos(a), 0, np.sin(a)), w.uniform(0.85, 1.35), w.normal(0, 0.18)
        c = lambda t: aus * l * (0.10 * t + 0.92 * t ** 1.35) * 0.92 + V(0, 1, 0) * l * (steil * t - (steil * 0.72 + 0.12) * t ** 2.2) * 0.8
        quer = einheit(np.cross(aus, V(0, 1, 0)) + V(0, kipp, 0))
        paare, hell = 6 if fern else 13, w.uniform(0.86, 1.1)
        t = np.linspace(0, 1, 9)
        M = np.array([c(x) for x in t])
        if not fern:
            rohr(nz, M, np.linspace(0.009, 0.0025, 9), 3, 'blatt', '#8a6b35', 0.5, 1, wind=t ** 1.5 * 0.55, ao=0.4 + 0.6 * t)
        for k in range(paare):
            s = 0.13 + 0.87 * (k + 0.5) / paare
            p, r = c(s), einheit(c(min(1, s + 0.02)) - c(s - 0.02))
            br = l * 0.34 * np.sin(np.pi * (0.13 + 0.87 * s) ** 0.8) ** 0.85 + 0.01
            oben = einheit(np.cross(quer, r))
            for q in (-1, 1):
                d = einheit(quer * q + r * (0.38 + 0.25 * s) + V(0, -0.10, 0))
                f = rampe([(0, '#69722c'), (0.5, '#949838'), (1, '#c2b54c')], np.clip(0.25 + s * 0.5 + w.normal(0, 0.1), 0, 1)) * hell
                if fern:
                    zweieck(nz, p, d, oben, br * 1.05, br * 0.62 + 0.03, f, 0.28, (0.5 * s ** 1.5, 0.5 * s ** 1.5 + 0.08), 0.9, 0.45 + 0.55 * s)
                    continue
                blattform(nz, p, d, oben, br, br * 0.33 + 0.012, f, 0.22, 0.28, 'blatt', (0.5 * s ** 1.5, 0.5 * s ** 1.5 + 0.08), 0.9, 0.45 + 0.55 * s, 0.34, V(0, 1, 0), 0.45)
    return nz


def strauch(seed, toene, staengel=9, h0=0.55, l0=0.085, beeren=0, wirtel=(5, 7), schmal=0.52, holzton='#5a3428', offen=0.42, fern=False):
    """Beerenstrauch: verzweigte Stängel, die Blätter sitzen in Büscheln"""
    w, nz = W(seed), Netz()
    for i in range(staengel):
        a = (i + w.uniform(-0.35, 0.35)) / staengel * TAU
        h, d = h0 * w.uniform(0.6, 1.12), offen * w.uniform(0.35, 1.0)
        c = lambda t: V(np.cos(a) * d * t ** 1.3, h * t * (1 - 0.12 * t), np.sin(a) * d * t ** 1.3) + V(np.cos(a), 0, np.sin(a)) * 0.03
        t = np.linspace(0, 1, 5)
        if not fern:
            rohr(nz, [c(x) for x in t], np.linspace(0.009, 0.004, 5), 3, 'holz', holzton, 0.4, 1, wind=t * 0.3, ao=0.35 + 0.65 * t)
        for s in ([0.62, 1.0] if fern else [0.42, 0.62, 0.82, 1.0] if h > h0 * 0.75 else [0.5, 0.76, 1.0]):
            m, zahl = c(s), w.integers(*wirtel)
            for k in range(zahl):
                b = (k + w.uniform(-0.2, 0.2)) / zahl * TAU + i
                r = einheit(V(np.cos(b), w.uniform(0.05, 0.85), np.sin(b)))
                l = l0 * w.uniform(0.85, 1.45) * (1.15 if s < 1 else 1)
                f = rampe(toene, np.clip(0.2 + 0.6 * w.random() + 0.25 * (s - 0.7), 0, 1))
                if fern:
                    zweieck(nz, m, r, V(0, 1, 0), l * 1.4, l * 1.0, f, 0.42, (0.3 * s, 0.3 * s + 0.12), 0.9, 0.42 + 0.58 * s)
                    continue
                blattform(nz, m + r * 0.012, r, V(0, 1, 0), l, l * schmal, f, 0.3, 0.42, 'blatt', (0.3 * s, 0.3 * s + 0.12), 0.9, 0.42 + 0.58 * s, 0.46, V(0, 1, 0), 0.4)
            if beeren and not fern and w.random() < 0.6 and s > 0.7:
                for _ in range(beeren):
                    q = m + V(w.normal(0, 0.028), w.uniform(0.0, 0.05), w.normal(0, 0.028))
                    rr = w.uniform(0.013, 0.018)
                    P = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) * rr
                    T = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [0, 4, 3], [4, 1, 3], [1, 5, 3], [5, 0, 3]]
                    nz.dazu(P + q, T, P, np.full((6, 2), 0.5), np.array([[0.80, 0.16, 0.13]]) * [[1], [0.9], [1.35], [0.6], [1.1], [0.8]], 'blatt', 0.9, 0.3, 0.2)
    return nz


def halm(nz, w, fuss, a, h, b, ton, bogen=0.5, teile=3, wind=0.9):
    """Ein Grashalm, der überhängt"""
    aus, quer = V(np.cos(a), 0, np.sin(a)), V(-np.sin(a), 0, np.cos(a))
    P, F, X, A, U = [], [], [], [], []
    for k in range(teile + 1):
        t = k / teile
        m = fuss + V(0, 1, 0) * h * (t - 0.22 * bogen * t ** 2) + aus * h * bogen * t ** 1.9
        br = b * (1 - t ** 1.6) * (0.75 + 0.5 * min(1, t * 3))
        for q in ((-1, 1) if k < teile else (0,)):
            P.append(m + quer * br * q / 2), F.append(farbe(ton) * (0.55 + 0.62 * t)), X.append(wind * t ** 1.4), A.append(0.4 + 0.6 * t), U.append([0.5 + q * 0.3, 1 - t])
    T = []
    for k in range(teile - 1):
        i = k * 2
        T += [[i, i + 1, i + 3], [i, i + 3, i + 2]]
    i = (teile - 1) * 2
    T.append([i, i + 1, i + 2])
    nz.dazu(P, T, einheit(V(0, 1, 0) + aus * 0.35), U, np.array(F), 'blatt', A, X, 0.8)
    return P[-1]


def gras(seed, zahl=15, h0=0.34, toene=('#8f8f3a', '#b3a646', '#c9b45c', '#9a953c'), streu=0.10, breite=0.0085, bogen=(0.35, 1.05)):
    w, nz = W(seed), Netz()
    for i in range(zahl):
        a, d = w.random() * TAU, streu * np.sqrt(w.random())
        halm(nz, w, V(np.cos(a) * d, -0.01, np.sin(a) * d), a + w.normal(0, 0.7), h0 * w.uniform(0.55, 1.15), breite * w.uniform(0.8, 1.3), toene[w.integers(len(toene))], w.uniform(*bogen), 3, 0.7)
    return nz


def rispen(seed, zahl=6):
    """Hohes, trockenes Gras mit hellen, fedrigen Ähren"""
    w, nz = W(seed), Netz()
    for i in range(16):
        a = w.random() * TAU
        halm(nz, w, V(np.cos(a) * 0.05, 0, np.sin(a) * 0.05), a, w.uniform(0.35, 0.62), 0.013, '#a59a4a', w.uniform(0.4, 0.9), 3, 0.6)
    for i in range(zahl):
        a, h = w.random() * TAU, w.uniform(0.75, 1.1)
        s = halm(nz, w, V(np.cos(a) * 0.05, 0, np.sin(a) * 0.05), a, h, 0.010, '#a79a52', w.uniform(0.22, 0.42), 4, 1.0)
        r = einheit(V(np.cos(a) * 0.75, 0.42, np.sin(a) * 0.75))
        for k in range(9):
            t = k / 9
            m = s + r * 0.20 * t - V(0, 0.05 * t * t, 0)
            for q in (-1, 1):
                d = einheit(r + np.cross(r, V(0, 1, 0)) * q * 0.55 + V(0, w.normal(0, 0.3), 0))
                blattform(nz, m, d, V(0, 1, 0), 0.075 * (1 - 0.6 * t), 0.024, misch(farbe('#d8c79a'), farbe('#f3e8c8'), w.random()), 0.1, 0.4, 'blatt', (1.0, 1.0), 1.0, 1.0, 0.4, V(0, 1, 0), 0.5)
    return nz


def kraut(seed, zahl=8, l0=0.2):
    """Kleine Pflanze mit langen grünen Blättern"""
    w, nz = W(seed), Netz()
    for i in range(zahl):
        a = (i + w.uniform(-0.3, 0.3)) / zahl * TAU
        r = einheit(V(np.cos(a), w.uniform(0.7, 1.5), np.sin(a)))
        l = l0 * w.uniform(0.7, 1.2)
        blattform(nz, V(np.cos(a) * 0.01, 0, np.sin(a) * 0.01), r, V(-np.cos(a) * 0.6, 1, -np.sin(a) * 0.6), l, l * 0.30, rampe([(0, '#5d6b2a'), (0.6, '#83893a'), (1, '#a9a347')], w.random()), 0.3, 0.55, 'blatt', (0, 0.25), 0.85, [0.4, 0.8, 0.7, 0.8, 1], 0.5, V(0, 1, 0), 0.4)
    return nz


def schoessling(seed, h=1.7):
    """Junge Birke mit goldenem Laub"""
    w, nz = W(seed), Netz()
    t = np.linspace(0, 1, 7)
    M = np.stack([0.10 * np.sin(t * 3 + seed), h * t, 0.08 * np.sin(t * 2.3 + 1 + seed)], -1)
    M[:, [0, 2]] -= M[0, [0, 2]]
    rohr(nz, M, np.linspace(0.021, 0.006, 7), 5, 'holz', '#7a5a42', 0.4, 1, wind=t ** 1.5 * 0.35, ao=0.5 + 0.5 * t)
    for i in range(9):
        s, a = 0.36 + 0.62 * i / 8, i * 2.4 + w.normal(0, 0.3)
        fu = V(*[np.interp(s, t, M[:, k]) for k in range(3)])
        l = (0.55 - 0.32 * s) * w.uniform(0.8, 1.2)
        r = einheit(V(np.cos(a), 0.55, np.sin(a)))
        Z = np.array([fu + r * l * x + V(0, -0.10 * l * x * x, 0) for x in np.linspace(0, 1, 4)])
        rohr(nz, Z, np.linspace(0.008, 0.003, 4), 3, 'holz', '#6e4d3a', 0.4, 1, wind=0.35 * s + np.linspace(0, 0.25, 4))
        for k in range(6):
            x = 0.35 + 0.65 * k / 5
            p = fu + r * l * x + V(0, -0.10 * l * x * x, 0)
            d = einheit(r * 0.5 + np.cross(r, V(0, 1, 0)) * (-1 if k % 2 else 1) + V(0, w.uniform(-0.3, 0.3), 0))
            blattform(nz, p, d, V(0, 1, 0), w.uniform(0.075, 0.115), w.uniform(0.055, 0.075), rampe([(0, '#c98b28'), (0.5, '#e2b03a'), (1, '#efcf62')], w.random()), 0.2, 0.45, 'blatt', (0.5, 0.8), 1.0, 0.9, 0.42, V(0, 1, 0), 0.35)
    return nz


# ------------------------------------------------------------------ Holz
def ast(seed, l=1.9, r=0.055, ton='#a08a76', stummel=5, stoff='holz'):
    """Abgefallener Ast, von Regen und Sonne grau"""
    w, nz = W(seed), Netz()
    t = np.linspace(0, 1, 9)
    M = np.stack([l * (t - 0.5), r * 0.8 + 0.05 * np.sin(t * 5 + seed) * l * 0.3 + 0.06 * t, 0.09 * l * np.sin(t * 3.3 + seed)], -1)
    R = r * (1.1 - 0.72 * t) * (1 + 0.10 * np.sin(t * 17))
    rohr(nz, M, R, 8, stoff, ton, 0.8, 1, lambda k, a: 1 + 0.10 * np.sin(a * 3 + k), 0.75, 0, '#cbb294', '#cbb294')
    for i in range(stummel):
        s = 0.22 + 0.7 * i / stummel + w.uniform(-0.05, 0.05)
        p, rr = V(*[np.interp(s, t, M[:, k]) for k in range(3)]), np.interp(s, t, R)
        d = einheit(V(0.65, w.uniform(0.2, 0.9), (-1 if i % 2 else 1) * w.uniform(0.4, 1)))
        ll = l * w.uniform(0.07, 0.30)
        Z = np.array([p + d * ll * x + V(0.05 * x * x, 0.04 * x, 0) for x in np.linspace(0, 1, 4)])
        rohr(nz, Z, rr * np.linspace(0.62, 0.22, 4), 6, stoff, ton, 0.8, 1, None, 0.85, 0, None, '#cbb294')
    return nz


def rinde_form(w, lappen=5, stark=0.22, ringe=9, h=2.2, r0=1.0):
    """Wurzelanlauf: unten breite Lappen, nach oben rund"""
    a0, st = w.random(lappen) * 0.5 + np.arange(lappen) / lappen * TAU, w.uniform(0.6, 1.2, lappen)
    return lambda y, a: 1 + stark * glatt(h, 0, y) ** 1.6 * (1.4 * max(s * np.cos(np.clip((a - b + np.pi) % TAU - np.pi, -0.7, 0.7) * 2.2) for b, s in zip(a0, st)) + 0.5) + 0.035 * np.sin(a * 5 + y * 1.7) + 0.02 * np.sin(a * 9 - y * 2.9)


def stamm(nz, w, h, r, seiten, hoehen, neig=0.0, ton=1.0, stark=0.24, unten=None):
    y = np.array(hoehen, float)
    M = np.stack([neig * h * 0.05 * np.sin(y / h * 2.6), y, neig * h * 0.04 * np.sin(y / h * 3.1 + 1) - neig * h * 0.04 * np.sin(1)], -1)
    R = r * (1.03 - 0.97 * np.clip(y / h, 0, 1) ** 0.92)
    f = rinde_form(w, 5, stark, h=2.2 * r / 0.5)
    F = np.full((len(y), 3), ton) * misch(np.array([0.72, 0.74, 0.74]), np.array([1.05, 1.0, 0.97]), glatt(-0.1, 1.6, y))
    rohr(nz, M, R, seiten, 'rinde', F, 1.4, max(1, round(TAU * r / 1.4 * 1.15)), lambda k, a: f(max(0, y[k]), a), 0.45 + 0.55 * glatt(-0.2, 1.0, y), np.clip(y / h, 0, 1) ** 2 * 0.30)
    return lambda q: V(*[np.interp(q, y, M[:, k]) for k in range(3)])


def wedel(nz, w, fuss, richt, oben, l, b, zaehne, ton, haengt, krone, w0, w1, ao0=0.5, dach=0.42, durch=0.45, misch_n=0.5):
    """Ein Nadelwedel wie geschnitzt: Mittelrippe, zwei dachförmig geneigte Hälften, gezackter Rand"""
    r = einheit(richt)
    s = einheit(np.cross(r, oben))
    o = np.cross(s, r)
    m = zaehne
    profil = lambda t: np.interp(t, [0, 0.12, 0.38, 0.72, 1.0], [0.28, 0.72, 1.0, 0.70, 0.10])
    c = lambda t: fuss + r * l * t + V(0, -1, 0) * l * haengt * t ** 2
    v0 = w.random()
    P, U, F, A, X, NN, T = [], [], [], [], [], [], []

    def ecke(p, u, v, f, a, x, n):
        P.append(p), U.append([u, v]), F.append(ton * f), A.append(a), X.append(x), NN.append(n)
        return len(P) - 1
    rippe = [ecke(c(i / m), 0.5, v0 - i / m * l * 0.9, 0.92 + 0.16 * i / m, ao0 + (1 - ao0) * i / m, w0 + (w1 - w0) * i / m, o) for i in range(m + 1)]
    for q in (-1, 1):
        n = einheit(o * 0.8 + s * q * dach)
        kerbe = []
        for i in range(m + 1):
            t = i / m
            br = b * profil(t) * 0.5 * (0.60 if i else 0.8)
            kerbe.append(ecke(c(t) + s * q * br - o * br * dach, 0.5 + q * 0.24, v0 - t * l * 0.9, 0.95 + 0.12 * t, ao0 + (1 - ao0) * (0.3 + 0.7 * t), w0 + (w1 - w0) * t, n))
        for i in range(m):
            t = (i + 1.18 + w.uniform(-0.12, 0.16)) / m
            br = b * profil(min(1, (i + 0.55) / m)) * 0.5 * w.uniform(0.88, 1.14)
            z = ecke(c(min(t, 1.02)) + s * q * br - o * br * dach * 1.15, 0.5 + q * 0.5, v0 - t * l * 0.9, 1.16, ao0 + (1 - ao0) * min(1, t + 0.35), w0 + (w1 - w0) * min(1, t), n)
            a, e, f1, f2 = rippe[i], rippe[i + 1], kerbe[i], kerbe[i + 1]
            for d in ([a, f1, z], [a, z, e], [e, z, f2]):
                T.append(d if q > 0 else d[::-1])
    spitze = ecke(c(1.13), 0.5, v0 - 1.13 * l * 0.9, 1.2, 1, w1, o)
    N = np.array(NN)
    if krone is not None:
        N = einheit(N * (1 - misch_n) + krone * misch_n)
    T.append([rippe[m], spitze, m + 1 + m])      # Spitze: an die letzten Kerben beider Seiten
    T.append([rippe[m], (m + 1) + (m + 1) + m + m, spitze])
    nz.dazu(np.array(P), np.array(T), N, np.array(U), np.array(F), 'nadeln', np.array(A), np.array(X), durch)


def wedel_fern(nz, w, fuss, richt, oben, l, b, zaehne, ton, haengt, krone, w0, w1, ao0=0.5, dach=0.42, durch=0.45, misch_n=0.5, stufe=1):
    """Derselbe Wedel aus der Ferne: gleicher Ort, gleiche Grösse, gleiche Helligkeit, aber nur noch zwei Zacken je Seite (stufe 1), gar keine (stufe 2) oder ein einziges Dreieck (stufe 3)"""
    v0 = w.random(1 + 4 * zaehne)[0]      # würfelt so oft wie wedel(), sonst sähe der nächste anders aus
    r = einheit(richt)
    s = einheit(np.cross(r, oben))
    o = np.cross(s, r)
    # Punkte: wie weit vorn, wie weit aussen (Anteil der halben Breite), wie hell, u im Bild. Die Rippe ist immer dabei
    rippe = {1: [0, 0.52, 1.13], 2: [0, 1.13], 3: [1.13]}[stufe]
    rand = {1: [(0.42, 1.02, 1.10, 1.0), (0.56, 0.60, 1.02, 0.74), (0.84, 0.84, 1.14, 1.0)], 2: [(0.50, 1.06, 1.08, 0.95)], 3: [(0.10, 1.02, 1.00, 0.95)]}[stufe]
    ecken = [(t, 0, 0.92 + 0.22 * t, 0.5) for t in rippe] + [(t, q * x, f, 0.5 + q * (u - 0.5)) for q in (-1, 1) for t, x, f, u in rand]
    t, x, f, u = np.array(ecken).T
    P = fuss + r * (l * t)[:, None] + V(0, -1, 0) * (l * haengt * t ** 2)[:, None] + s * (x * b * 0.5)[:, None] - o * (np.abs(x) * b * 0.5 * dach)[:, None]
    N = einheit(o * 0.8 + s * (np.sign(x) * dach)[:, None])
    if krone is not None:
        N = einheit(N * (1 - misch_n) + krone * misch_n)
    n = len(rand)
    links, rechts = [len(rippe) + i for i in range(n)], [len(rippe) + n + i for i in range(n)]
    D = [[0, links[0], 1], [1, links[0], links[1]], [1, links[1], links[2]], [1, links[2], 2]] if stufe == 1 else [[0, links[0], 1]]
    D = [d[::-1] for d in D] + [[rechts[links.index(k)] if k in links else k for k in d] for d in D] if stufe < 3 else [[1, 0, 2]]
    nz.dazu(P, D, N, np.stack([u, v0 - t * l * 0.9], 1), ton * f[:, None], 'nadeln', ao0 + (1 - ao0) * np.clip(t + 0.35 * np.abs(x), 0, 1), w0 + (w1 - w0) * np.clip(t, 0, 1), durch)


def fichtenast(nz, w, fuss, a, l, neig, dick, stufe, ton, h_rel, krone_y):
    """Ein Ast: Holz, ein Wedel der Länge nach und mehrere zur Seite. neig: Steigung am Stamm, danach hängt er durch. In jeder stufe sitzen dieselben Wedel am selben Ort"""
    aus = V(np.cos(a), 0, np.sin(a))
    r = einheit(aus + V(0, neig, 0))
    durch = 0.30 + 0.12 * w.random()
    c = lambda t: fuss + r * l * t + V(0, -1, 0) * l * durch * t ** 2 + V(0, 1, 0) * l * 0.10 * t ** 5
    d = lambda t: einheit(c(min(1, t + 0.03)) - c(max(0, t - 0.03)))
    w0, w1 = 0.30 * h_rel ** 1.5 + 0.02, 0.30 * h_rel ** 1.5 + 0.10 + 0.25 * min(1, l / 3)
    if stufe == 0:
        t = np.linspace(0, 0.85, 4)
        rohr(nz, [c(x) for x in t], np.linspace(dick, dick * 0.25, len(t)), 4, 'rinde', '#c8b8ac', 1.4, 1, None, 0.45 + 0.4 * t, w0 + (w1 - w0) * t)
    zweig = wedel if stufe == 0 else lambda *x: wedel_fern(*x, stufe=stufe)
    kr = einheit(aus * 0.85 + V(0, 0.75, 0))
    br = l * (0.20 + 0.10 * min(1, 1.6 / l))
    seiten = 4 if l > 1.8 else 3 if l > 0.9 else 1
    quer = np.cross(aus, V(0, 1, 0))
    for i in range(seiten):
        s = 0.16 + 0.62 * (i + 0.5) / seiten + w.uniform(-0.03, 0.03)
        for q in (-1, 1):
            ll = l * (0.62 - 0.36 * s) * w.uniform(0.85, 1.15)
            rr = einheit(d(s) * (0.55 + 0.35 * s) + quer * q * 0.95 + V(0, -0.14, 0))
            zweig(nz, w, c(s) + V(0, -0.012 * l, 0), rr, V(0, 1, 0), ll, max(0.10, ll * 0.58), 3, ton * w.uniform(0.86, 1.10), 0.24, kr, w0 + (w1 - w0) * s, w1 + 0.06, 0.30 + 0.5 * s)
    zweig(nz, w, c(0.14), einheit(c(0.75) - c(0.14)), V(0, 1, 0), l * 0.86 * 1.02, br * 1.45, 5 if l > 1.4 else 3, ton * w.uniform(0.95, 1.12), 0.16, kr, w0, w1, 0.32)


def fichte(seed, gross=True, stufe=0, h=None, r=None):
    """stufe 0: nah, 1: mittel, 2: fern, 3: für den Schatten und den Wald ganz hinten. Gewürfelt wird immer der ganze Baum, vereinfacht wird erst beim Zeichnen. Darum passen die Stufen aufeinander"""
    w, nz = W(seed), Netz()
    h = h or (15.0 if gross else 8.2)
    r = r or (0.5 if gross else 0.23)
    if gross:
        H = {0: [-0.5, 0.0, 0.25, 0.6, 1.1, 1.8, 2.8, 4.2, 6.5, 10, 14.6], 1: [-0.5, 0.0, 0.6, 1.8, 4.2, 9.0, 14.6], 2: [-0.5, 0.3, 1.8, 6.5, 14.6], 3: [-0.5, 1.0, 14.6]}[stufe]
        s = {0: 14, 1: 8, 2: 5, 3: 4}[stufe]
    else:
        H = {0: [-0.4, 0.0, 0.18, 0.5, 1.1, 2.0, 3.2, 4.8, 6.4, 7.9], 1: [-0.4, 0.0, 0.5, 2.0, 7.9], 2: [-0.4, 0.4, 7.9], 3: [-0.4, 0.4, 7.9]}[stufe]
        s = {0: 10, 1: 6, 2: 4, 3: 4}[stufe]
    voll = lambda n: (TAU / n / np.sin(TAU / n)) ** 0.5      # Je weniger Seiten, desto dünner wirkt ein Rohr. So bleibt der Stamm gleich dick
    ort = stamm(nz, w, h, r * voll(s) / voll(14 if gross else 10), s, H, w.uniform(-1, 1), 1.0, 0.26 if gross else 0.18)
    w = W(seed + 1000)
    von, bis = (0.27, 0.955) if gross else (0.30, 0.95)      # die Krone beginnt über Kopfhöhe
    y, etagen = von * h, []
    while y < bis * h:
        t = (y / h - von) / (bis - von)
        etagen.append((y, t))
        y += (1.06 - 0.52 * t) * (1.0 if gross else 0.60) * w.uniform(0.85, 1.15)
    weit = 4.3 if gross else 2.05
    for y, t in etagen:
        zahl = max(3, round((6.4 if gross else 5.4) - 2.4 * t))
        a0 = w.random() * TAU
        lm = weit * (1 - t) ** 0.80 * (0.80 + 0.20 * glatt(0, 0.12, t)) + 0.28
        for i in range(zahl):
            a = a0 + (i + w.uniform(-0.22, 0.22)) / zahl * TAU
            l = lm * w.uniform(0.74, 1.12)
            hell = misch(np.array([0.82, 0.90, 0.92]), np.array([1.12, 1.08, 0.94]), np.clip(0.15 + 0.7 * t + w.normal(0, 0.2), 0, 1))
            fichtenast(nz, w, ort(y) + V(0, w.uniform(-0.12, 0.12), 0), a, l, 0.06 + 0.60 * t + w.normal(0, 0.05), 0.012 + 0.012 * l, stufe, hell, y / h, h)
    # Spitze
    k, n = 1.0 if gross else 0.62, 7
    for y0, y1, rr in ((0.905, 0.985, 0.46), (0.945, 1.045, 0.27)):      # zwei gezackte Hütchen übereinander
        a0, P, F, N = w.random() * TAU, [ort(min(h * y1, h * 0.97)) + V(0, max(0, h * (y1 - 0.97)), 0)], [np.array([1.16, 1.12, 0.98])], [V(0, 1, 0)]
        for i in range(n * 2):
            a, sp = a0 + i / (n * 2) * TAU, i % 2 == 0
            q = rr * k * (w.uniform(0.9, 1.25) if sp else 0.55)
            P.append(ort(h * y0) + V(np.cos(a) * q, -0.24 * k * sp * w.uniform(0.7, 1.4), np.sin(a) * q)), F.append(np.array([1.02, 1.02, 0.94]) * (1.1 if sp else 0.86)), N.append(einheit(V(np.cos(a), 0.55, np.sin(a))))
        nz.dazu(P, [[0, 1 + (i + 1) % (n * 2), 1 + i] for i in range(n * 2)], N, [[0.5, 0]] + [[0.5 + (0.4 if i % 2 == 0 else 0.1) * (1 if i % 4 < 2 else -1), 0.8] for i in range(n * 2)], np.array(F), 'nadeln', [1.0] + [0.9, 0.6] * n, 0.36, 0.5)
    if stufe < 2:      # dürre Zweige unter der Krone
        for i in range(8 if gross else 5):
            y = h * von * w.uniform(0.35, 1.0)
            a, l = w.random() * TAU, w.uniform(0.25, 0.95) * (1 if gross else 0.6)
            p = ort(y)
            d = V(np.cos(a), w.uniform(-0.25, 0.25), np.sin(a))
            x = np.linspace(0, 1, [4, 2][stufe])
            Z = p + d * (r * 0.7 + l * x[:, None]) + V(0, -0.22, 0) * l * x[:, None] ** 2
            rohr(nz, Z, np.linspace(0.018, 0.005, len(x)) * (1.2 if gross else 0.9), [4, 3][stufe], 'rinde', '#b9a89c', 1.4, 1, None, 0.7, 0.02)
    return nz


def stumpf(seed, r=0.42, h=0.5, moos=True):
    """Alter Baumstumpf mit Moos"""
    w, nz = W(seed), Netz()
    y = np.array([-0.35, 0, 0.12, 0.3, h])
    f = rinde_form(w, 5, 0.42, h=0.7)
    rohr(nz, np.stack([0 * y, y, 0 * y], -1), r * np.array([1.15, 1.08, 1.0, 0.95, 0.92]), 18, 'rinde', '#e8dfd8', 1.4, 2, lambda k, a: f(max(0, y[k]), a), 0.4 + 0.6 * glatt(-0.1, 0.35, y), 0, None, '#c8b8a4', 0.06)
    if moos:
        P, _N, _u, _f, _s, _a, _w, _d, T = nz.alles()
        moosdecke(nz, bvh(P, T), w, r * 1.1, 0.05, 0.5, (r * 0.35, r * 0.2), 22)
    return nz


def liegend(seed, l=4.2, r=0.26):
    """Umgestürzter Stamm, halb eingesunken, mit Moos obenauf"""
    w, nz = W(seed), Netz()
    t = np.linspace(0, 1, 9)
    M = np.stack([l * (t - 0.5), r * 0.55 + 0.05 * np.sin(t * 4), 0.10 * np.sin(t * 2.5)], -1)
    R = r * (1.08 - 0.25 * t)
    rohr(nz, M, R, 14, 'rinde', '#dcd2cc', 1.4, 2, lambda k, a: 1 + 0.05 * np.sin(a * 4 + k) + 0.03 * np.sin(a * 7 - k * 2), 0.8, 0, '#cdb698', '#cdb698')
    for i in range(6):
        s, a = w.uniform(0.15, 0.95), w.uniform(0.2, np.pi - 0.2)
        p = V(l * (s - 0.5), r * 0.55, 0)
        d = einheit(V(0.5, np.sin(a), np.cos(a)))
        ll = w.uniform(0.25, 0.6)
        rohr(nz, [p + d * (r * 0.8 + ll * x) for x in (0, 0.5, 1)], np.array([0.045, 0.032, 0.02]), 6, 'rinde', '#c9bcb2', 1.4, 1, None, 0.85, 0, None, '#cdb698')
    P, _N, _u, _f, _s, _a, _w, _d, T = nz.alles()
    B = bvh(P, T)
    for x in (-l * 0.27, l * 0.12):
        moosdecke(nz, B, w, 0.75, 0.06, 0.45, (x, 0), 24)
    return nz


def natur():
    """Alles auf einmal: Name → Netz"""
    rot = [(0, '#6d2a22'), (0.4, '#a03c2a'), (0.75, '#c25a36'), (1, '#d98048')]
    gruen = [(0, '#4f6029'), (0.5, '#7c8636'), (1, '#a8a546')]
    d = {}
    for i, s in enumerate((3, 14, 27, 41, 58)):
        for f in (False, True):
            d[f'fels{i}' + '_1' * f] = lambda s=s, i=i, f=f: fels(s, [0.85, 0.7, 1.05, 0.8, 0.95][i], [2, 1, 2, 3, 1][i], schatten_nur=f)
    for i, s in enumerate((5, 8, 13)):
        for f in (False, True):
            d[f'polster{i}' + '_1' * f] = lambda s=s, i=i, f=f: polster(s, 1.0, [0.20, 0.27, 0.16][i], [0.74, 0.86, 0.62][i], f)
    for i in range(3):
        d[f'kiesel{i}'] = lambda i=i: kiesel(70 + i)
    for f in (False, True):      # «_1» ist die einfache Fassung für die Ferne und für den Schatten
        e = '_1' * f
        d['farn0' + e] = lambda f=f: farn(1, 8, 0.95, f)
        d['farn1' + e] = lambda f=f: farn(2, 6, 0.70, f)
        d['strauchrot0' + e] = lambda f=f: strauch(11, rot, 10, 0.50, 0.105, 3, (5, 8), 0.60, fern=f)
        d['strauchrot1' + e] = lambda f=f: strauch(12, rot, 8, 0.36, 0.095, 0, (5, 8), 0.60, fern=f)
        d['strauchgruen' + e] = lambda f=f: strauch(13, gruen, 9, 0.42, 0.105, 0, (5, 8), 0.56, '#5d4a30', fern=f)
    d['kraut'] = lambda: kraut(21)
    d['gras0'] = lambda: gras(31, 20, 0.30)
    d['gras1'] = lambda: gras(32, 15, 0.19, ('#94923a', '#b3a748', '#c4b05a'), 0.12)
    d['gras0_1'] = lambda: gras(31, 8, 0.31, breite=0.019)
    d['gras1_1'] = lambda: gras(32, 7, 0.20, ('#94923a', '#b3a748', '#c4b05a'), 0.12, 0.019)
    d['rispen'] = lambda: rispen(33)
    d['birke0'] = lambda: schoessling(41)
    d['birke1'] = lambda: schoessling(44, 1.2)
    d['ast0'] = lambda: ast(51)
    d['ast1'] = lambda: ast(52, 1.2, 0.036, '#94785f', 3)
    d['stumpf'] = lambda: stumpf(61)
    d['liegend'] = lambda: liegend(62)
    for g in (True, False):
        for i in range(3):
            for st in range(4):
                d[f'fichte{"g" if g else "k"}{i}_{st}'] = lambda g=g, i=i, st=st: fichte(100 + 10 * i + (0 if g else 5), g, st)
    return d
