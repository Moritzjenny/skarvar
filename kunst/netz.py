# Netze fürs Spiel. Ein «Netz» sammelt Teile (Orte, Normalen, UV, Ton, Kachel, Schatten, Wind, Durchlicht) und wird als kleine Datei gespeichert.
#
# Achsen wie im Spiel: x nach rechts, y nach oben, z zum Betrachter, Meter.
# Ton: Farbe, mit der die Kachel malgenommen wird (0…2 in Bildschirmfarben, 1 = Kachel unverändert). Für fast weisse Kacheln (tuch, blatt) ist es die Farbe selbst.
#
# Datei web/kunst/modelle.bin:
#   4 Bytes «SKM1», Uint32 Länge der Liste, Liste (JSON, mit Leerzeichen auf ein Vielfaches von 4), dann je Netz:
#   Uint16×3 Ort (min + Wert/65535 × mass) · Int8×3 Normale · Uint8 Schatten · Int16×2 UV (Wert/1024) · Uint8×3 Ton (Wert/255 × 2)
#   · Uint8 Kachel + 32 × Durchlicht (0…7) · Uint8 Wind · Uint16 Dreiecke. Jeder Block ist auf ein Vielfaches von 4 aufgefüllt.
import json
import struct

import numpy as np

from blatt import TAU, farbe

STOFF = ['pfad', 'moos', 'waldboden', 'fels', 'rinde', 'nadeln', 'tuch', 'holz', 'schnitt', 'blatt', 'fell', 'flint']


def einheit(v):
    l = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.where(l > 1e-12, l, 1)


def V(*a):
    return np.array(a, float)


def normalen(P, T):
    """Glatte Normalen, grosse Flächen zählen mehr: Eine Fase wird rund, die Fläche daneben bleibt eben"""
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    N = np.zeros_like(P)
    for k in range(3):
        np.add.at(N, T[:, k], f)
    return einheit(N)


def kasten(P, T, N, meter):
    """UV aus drei Richtungen: Jedes Dreieck nimmt die Seite, zu der es schaut. Ecken an den Übergängen werden verdoppelt"""
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    a = np.abs(einheit(f) * [1, 1.15, 1]).argmax(1)
    schl = (T + (a * len(P))[:, None]).reshape(-1)
    u, inv = np.unique(schl, return_inverse=True)
    i, ax = u % len(P), u // len(P)
    p = P[i]
    uv = np.where((ax == 0)[:, None], p[:, [2, 1]], np.where((ax == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]])) * [1, -1]
    uv[ax == 1] *= [1, -1]
    return p, inv.reshape(-1, 3), N[i], uv / meter, i


class Netz:
    def __init__(self):
        self.t, self.n = [], 0

    def dazu(self, P, T, N=None, uv=None, ton='#ffffff', stoff='holz', ao=1.0, wind=0.0, durch=0.0):
        P, T = np.asarray(P, float), np.asarray(T, int)
        n = len(P)
        N = normalen(P, T) if N is None else np.broadcast_to(np.asarray(N, float), (n, 3))
        uv = np.zeros((n, 2)) if uv is None else np.asarray(uv, float)
        ton = farbe(ton) if isinstance(ton, str) else np.asarray(ton, float)
        b = lambda a, k=(): np.broadcast_to(np.asarray(a, float), (n,) + k).copy()
        self.t.append([P, einheit(N), uv, b(ton, (3,)), np.full(n, STOFF.index(stoff)), b(ao), b(wind), b(durch), T + self.n])
        self.n += n
        return self

    def netz(self, anderes, wo=(0, 0, 0), dreh=None, mal=1.0, ton=1.0):
        P, N, uv, F, S, A, W, D, T = anderes.alles()
        R = np.eye(3) if dreh is None else np.asarray(dreh)
        self.t.append([(P * mal) @ R.T + np.asarray(wo, float), einheit((N / np.asarray(mal)) @ R.T), uv, F * ton, S, A, W, D, T + self.n])
        self.n += len(P)
        return self

    def alles(self):
        return [np.concatenate([t[k] for t in self.t]) for k in range(9)]

    @property
    def dreiecke(self):
        return sum(len(t[8]) for t in self.t)


def achse(v, w):
    """Drehung um die Achse v mit Winkel w"""
    x, y, z = einheit(np.asarray(v, float))
    c, s, k = np.cos(w), np.sin(w), 1 - np.cos(w)
    return np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]])


def rahmen(M):
    """Zu einer Linie aus Punkten: Richtung und zwei Seiten, ohne Verdrehen"""
    M = np.asarray(M, float)
    r = einheit(np.gradient(M, axis=0))
    u = np.cross(r[0], [0, 0, 1.0] if abs(r[0][2]) < 0.9 else [1.0, 0, 0])
    U = [einheit(u)]
    for k in range(1, len(M)):
        a = U[-1] - r[k] * (U[-1] @ r[k])
        U.append(einheit(a))
    U = np.array(U)
    return r, U, np.cross(r, U)


def rohr(netz, M, R, seiten, stoff='rinde', ton='#ffffff', meter=1.4, umfang=None, form=None, ao=1.0, wind=0.0, unten=None, oben=None, fase=0.12, flach=1.0, durch=0.0, vstart=0.0):
    """Ast, Stamm, Stange: Ringe um eine Linie. form(k, winkel) → Faktor für den Radius. unten/oben: Ton der Schnittfläche"""
    M, R = np.asarray(M, float), np.broadcast_to(np.asarray(R, float), (len(M),))
    r, U, W = rahmen(M)
    w = np.arange(seiten + 1) / seiten * TAU
    k = np.arange(len(M))
    f = np.ones((len(M), seiten + 1)) if form is None else np.array([[form(i, a % TAU) for a in w] for i in k])
    f[:, -1] = f[:, 0]
    P = M[:, None] + (U[:, None] * np.cos(w)[None, :, None] + W[:, None] * np.sin(w)[None, :, None] * flach) * (R[:, None] * f)[..., None]
    n = seiten + 1
    i, j = np.meshgrid(np.arange(len(M) - 1), np.arange(seiten), indexing='ij')
    a, b, c, d = i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j
    T = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
    l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(M, axis=0), axis=1))])
    um = umfang if umfang is not None else max(1, round(TAU * R.max() / meter))
    uv = np.stack(np.broadcast_arrays(w[None] / TAU * um, (vstart - l[:, None]) / meter), -1).reshape(-1, 2)
    Q = P.reshape(-1, 3)
    N = normalen(Q, T).reshape(len(M), n, 3)
    N[:, 0] = N[:, -1] = einheit(N[:, 0] + N[:, -1])
    e = lambda x: np.broadcast_to(np.asarray(x, float)[:, None], (len(M), n)).reshape(-1) if np.ndim(x) == 1 else x
    t = ton if isinstance(ton, str) or np.ndim(ton) == 1 else np.repeat(np.asarray(ton), n, 0)
    netz.dazu(Q, T, N.reshape(-1, 3), uv, t, stoff, e(ao), e(wind), durch)
    for ende, tf in ((0, unten), (-1, oben)):
        if tf is None:
            continue
        ring, m, ri = P[ende, :-1], M[ende], r[ende] * (1 if ende else -1)
        ein = m + (ring - m) * (1 - fase) + ri * R[ende] * fase * 0.8
        q = np.concatenate([ring, ein, [m + ri * R[ende] * fase * 0.9]])
        s = seiten
        z = np.arange(s)
        z1 = (z + 1) % s
        t1, t2, t3 = np.stack([z, z1, s + z1], -1), np.stack([z, s + z1, s + z], -1), np.stack([s + z, s + z1, np.full(s, 2 * s)], -1)
        t = np.concatenate([t1, t2, t3])
        if ende == 0:
            t = t[:, ::-1]
        wi = w[:-1]
        kreis = np.stack([np.cos(wi), np.sin(wi)], -1)
        uv = np.concatenate([0.5 + kreis * 0.47, 0.5 + kreis * 0.41, [[0.5, 0.5]]])
        nn = np.concatenate([einheit(einheit(ring - m) + ri), np.tile(ri, (s + 1, 1))])
        netz.dazu(q, t, nn, uv, tf, 'schnitt', ao if np.ndim(ao) == 0 else float(np.asarray(ao)[ende]), wind if np.ndim(wind) == 0 else float(np.asarray(wind)[ende]))
    return netz


def blattform(netz, fuss, richt, oben, l, b, ton, knick=0.25, haengt=0.25, stoff='blatt', wind=(0.3, 1.0), durch=0.8, ao=1.0, breit=0.42, N=None, nmisch=0.0):
    """Ein Blatt: Fuss, zwei Seiten, Spitze und eine Mittelrippe. Vier Dreiecke"""
    r, o = einheit(np.asarray(richt, float)), np.asarray(oben, float)
    s = einheit(np.cross(r, o))
    o = np.cross(s, r)
    c = np.asarray(fuss, float)
    ab = V(0, -1, 0)
    m = c + r * l * breit + ab * l * haengt * breit ** 2
    e = c + r * l + ab * l * haengt
    P = np.array([c, m - s * b / 2 + o * b * knick, m, m + s * b / 2 + o * b * knick, e])
    T = np.array([[0, 2, 1], [0, 3, 2], [1, 2, 4], [2, 3, 4]])
    uv = np.array([[0.5, 1], [0.0, 1 - breit], [0.5, 1 - breit], [1.0, 1 - breit], [0.5, 0]])
    n = normalen(P, T)
    n = n * np.sign(n @ o)[:, None]
    if N is not None:
        n = einheit(n * (1 - nmisch) + np.asarray(N) * nmisch)
    t = farbe(ton) if isinstance(ton, str) else np.asarray(ton)
    w = np.array([wind[0], wind[0] + (wind[1] - wind[0]) * breit] + [wind[0] + (wind[1] - wind[0]) * breit] * 2 + [wind[1]])
    netz.dazu(P, T, n, uv, t * np.array([0.78, 1.0, 0.92, 1.0, 1.12])[:, None], stoff, ao, w, durch)


def schreibe(netze, pfad):
    liste, daten, o = [], [], 0
    auf4 = lambda b: b + b'\0' * (-len(b) % 4)
    for name, nz in netze.items():
        P, N, uv, F, S, A, W, D, T = nz.alles()
        # gleiche Ecken zusammenlegen
        s = np.round(np.concatenate([P * 4000, N * 60, uv * 1000, F * 100, S[:, None] * 10, A[:, None] * 100, W[:, None] * 100, D[:, None] * 7], 1)).astype(np.int64)
        _, erst, inv = np.unique(s, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        folge = np.argsort(np.argsort(erst))
        erst = np.sort(erst)
        T = folge[inv[T]]
        T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
        P, N, uv, F, S, A, W, D = [a[erst] for a in (P, N, uv, F, S, A, W, D)]
        assert len(P) < 65536, name
        lo, m = P.min(0), np.maximum(P.max(0) - P.min(0), 1e-6)
        b = b''.join(auf4(a.tobytes()) for a in (
            np.round((P - lo) / m * 65535).astype('<u2'), np.round(np.clip(N, -1, 1) * 127).astype('i1'), np.round(np.clip(A, 0, 1) * 255).astype('u1'),
            np.round(np.clip(uv, -31, 31) * 1024).astype('<i2'), np.round(np.clip(F, 0, 2) * 127.5).astype('u1'),
            (S + 32 * np.round(np.clip(D, 0, 1) * 7)).astype('u1'), np.round(np.clip(W, 0, 1) * 255).astype('u1'), T.astype('<u2')))
        liste.append({'n': name, 'e': len(P), 'i': int(T.size), 'o': o, 'min': [round(float(x), 5) for x in lo], 'mass': [round(float(x), 5) for x in m]})
        daten.append(b)
        o += len(b)
    kopf = json.dumps({'stoffe': STOFF, 'netze': liste}, separators=(',', ':')).encode()
    kopf += b' ' * (-len(kopf) % 4)
    with open(pfad, 'wb') as f:
        f.write(b'SKM1' + struct.pack('<I', len(kopf)) + kopf + b''.join(daten))
    return liste, 8 + len(kopf) + o
