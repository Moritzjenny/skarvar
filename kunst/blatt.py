# Ein «Blatt» ist eine Kachel, die sich nahtlos wiederholt: Höhe und Farbe je Punkt. Man prägt Formen hinein (Platten,
# Polster, Nadeln, Steine), aus der Höhe werden Normalmap, Schatten in den Fugen und helle Kanten gerechnet.
# So passen Farbe und Relief immer zusammen, und alles hat dieselbe Handschrift.
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

TAU = 2 * np.pi


def farbe(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) / 255


def misch(a, b, t):
    t = np.asarray(t, float)
    return a + (b - a) * (t[..., None] if np.ndim(a) == 1 or np.ndim(b) == 1 or np.ndim(a) > np.ndim(t) else t)


def glatt(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rampe(stufen, t):
    """Farbverlauf: [(0, '#…'), (0.5, '#…'), (1, '#…')]"""
    x = [s[0] for s in stufen]
    f = np.array([farbe(s[1]) for s in stufen])
    return np.stack([np.interp(t, x, f[:, i]) for i in range(3)], -1)


class Blatt:
    def __init__(self, meter, seed, n=1024):
        self.n, self.g, self.px = n, meter, meter / n
        self.w = np.random.default_rng(seed)
        t = (np.arange(n) + 0.5) * self.px
        self.X, self.Y = np.meshgrid(t, t)      # X nach rechts, Y nach unten (im Bild)
        self.H = np.zeros((n, n))
        self.F = np.zeros((n, n, 3))

    # ---- Rauschen, nahtlos ----
    def rausch(self, wellen, okt=1, halb=0.5, wy=None):
        """Weiches Rauschen etwa von −1 bis 1. wellen: so viele Buckel je Kachel (wy: senkrecht andere Zahl)"""
        aus, a, s = np.zeros((self.n, self.n)), 1.0, 0.0
        for o in range(okt):
            fx, fy = int(wellen * 2 ** o), int((wy or wellen) * 2 ** o)
            w = self.w.random((fy, fx)) * TAU
            gx, gy = np.cos(w), np.sin(w)
            tx, ty = (np.arange(self.n) + 0.5) / self.n * fx, (np.arange(self.n) + 0.5) / self.n * fy
            i, j = np.floor(tx).astype(int), np.floor(ty).astype(int)
            u, v = (tx - i)[None, :], (ty - j)[:, None]
            su, sv = u ** 3 * (u * (u * 6 - 15) + 10), v ** 3 * (v * (v * 6 - 15) + 10)
            e = lambda di, dj: gx[np.ix_((j + dj) % fy, (i + di) % fx)] * (u - di) + gy[np.ix_((j + dj) % fy, (i + di) % fx)] * (v - dj)
            aus += a * ((e(0, 0) * (1 - su) + e(1, 0) * su) * (1 - sv) + (e(0, 1) * (1 - su) + e(1, 1) * su) * sv)
            s += a
            a *= halb
        return aus / s * 1.55

    # ---- Streuen und Zellen ----
    def punkte(self, zahl, streu=0.8, strecke=1.0):
        """Gleichmässig, aber nicht im Raster. strecke > 1: Zellen höher als breit"""
        nx = max(1, int(round(np.sqrt(zahl * strecke))))
        ny = max(1, int(round(zahl / nx)))
        i, j = np.meshgrid(np.arange(nx), np.arange(ny))
        P = np.stack([(i + 0.5 + 0.5 * (j % 2) + (self.w.random(i.shape) - 0.5) * streu) / nx, (j + 0.5 + (self.w.random(i.shape) - 0.5) * streu) / ny], -1).reshape(-1, 2)
        return P % 1 * self.g

    def zellen(self, P, warp=0.0, wellen=5, k=3, strecke=1.0):
        """Je Bildpunkt die k nächsten Punkte: Nummern, Abstände, und dx, dy zum nächsten (in Metern)"""
        x, y = self.X, self.Y
        if warp:
            x = x + self.rausch(wellen, 2) * warp
            y = y + self.rausch(wellen, 2) * warp * strecke
        g = self.g
        T = cKDTree(np.stack([P[:, 0] % g, P[:, 1] % g / strecke], -1), boxsize=[g * (1 + 1e-9), g / strecke * (1 + 1e-9)])
        d, i = T.query(np.stack([x % g, y % g / strecke], -1), k=k, workers=-1)
        r = lambda a: (a + g / 2) % g - g / 2
        return i, d, r(x[..., None] - P[i, 0]), r(y[..., None] - P[i, 1])

    def facetten(self, P, neigung, stufe, weich, warp=0.0, wellen=5, strecke=1.0):
        """Schnittflächen: Jede Zelle ist eine leicht gekippte Ebene. weich: Breite des Übergangs in Metern. Gibt Höhe, Nummer und Abstand zur Kante zurück"""
        i, d, dx, dy = self.zellen(P, warp, wellen, 3, strecke)
        kx, ky, h = self.w.normal(0, neigung, len(P)), self.w.normal(0, neigung, len(P)), self.w.normal(0, stufe, len(P))
        e = h[i] + kx[i] * dx + ky[i] * dy
        g = np.exp(-(d - d[..., :1]) / max(weich, 1e-6))
        return (e * g).sum(-1) / g.sum(-1), i[..., 0], (d[..., 1] - d[..., 0]) / 2

    # ---- Prägen ----
    def praege(self, x, y, r, form):
        """form(dx, dy) → (Höhe, Farbe, Deckung 0…1) auf dem Quadrat ±r. Wer höher liegt, gewinnt"""
        n, px = self.n, self.px
        k = int(np.ceil(r / px)) + 1
        cx, cy = int(np.floor(x / px)), int(np.floor(y / px))
        ix, iy = np.arange(cx - k, cx + k + 1), np.arange(cy - k, cy + k + 1)
        dx, dy = np.meshgrid((ix + 0.5) * px - x, (iy + 0.5) * px - y)
        J = np.ix_(iy % n, ix % n)
        alt = self.H[J]
        h, f, a = form(dx, dy, alt)
        da = (a > 0.02) & (h > alt)
        self.H[J] = np.where(da, alt + (h - alt) * np.clip(a, 0, 1), alt)
        A = np.where(da, np.clip(a, 0, 1), 0)[..., None]
        self.F[J] = self.F[J] * (1 - A) + f * A

    def hoehe(self, x, y):
        return self.H[int(y / self.px) % self.n, int(x / self.px) % self.n]

    # ---- Fertig machen ----
    def weich(self, s):
        """Höhe weichgezeichnet über s Meter"""
        return gaussian_filter(self.H, s / self.px, mode='wrap')

    def malen(self, fuge=0.55, kante=0.35, s=0.012, tiefe=0.004):
        """Wie von Hand gemalt: Fugen dunkler, Kanten heller. s: Breite in Metern, tiefe: so viel Höhe gibt den vollen Ton"""
        for q, a in ((s, 1.0), (s * 3.2, 0.7)):
            k = np.clip((self.H - self.weich(q)) / (tiefe * (q / s) ** 0.7), -1, 1)
            f = np.where(k < 0, 1 + k * fuge * a, 1 + k * kante * a)
            self.F = self.F * f[..., None] + np.where(k > 0, k * 0.03 * a, 0)[..., None] * np.array([1, 0.9, 0.7])
        self.F = np.clip(self.F, 0, 1)

    def bilder(self, n=512, staerke=1.0):
        """Farbe (sRGB), Normale x und y, Höhe, je 0…1, auf n verkleinert"""
        H = self.H * staerke
        nx = -(np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * self.px)
        ny = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / (2 * self.px)      # grün nach oben
        l = np.sqrt(nx ** 2 + ny ** 2 + 1)
        klein = lambda a: a.reshape(n, self.n // n, n, self.n // n, -1).mean((1, 3))
        lo, hi = np.percentile(self.H, [0.5, 99.5])
        return klein(self.F), klein(nx / l)[..., 0], klein(ny / l)[..., 0], klein(np.clip((self.H - lo) / (hi - lo), 0, 1))[..., 0]


def bogen(bilder):
    """Ein Bild je Kachel: untereinander Farbe, Normale x, Normale y, Höhe. Grau bleibt beim Packen scharf, Rot und Grün nicht"""
    f, nx, ny, h = bilder
    g = lambda a: np.repeat(a[..., None], 3, -1)
    return Image.fromarray((np.clip(np.concatenate([f, g(nx * 0.5 + 0.5), g(ny * 0.5 + 0.5), g(h)]), 0, 1) * 255 + 0.5).astype(np.uint8))


def ansicht(bilder, mal=2, sonne=(-0.6, 0.55, 0.62)):
    """Zum Ansehen: mehrmals nebeneinander, von schräg oben links beleuchtet"""
    f, nx, ny, h = [np.tile(a, (mal, mal) + (1,) * (a.ndim - 2)) for a in bilder]
    nz = np.sqrt(np.clip(1 - nx ** 2 - ny ** 2, 0, 1))
    s = np.array(sonne) / np.linalg.norm(sonne)
    l = np.clip(nx * s[0] + ny * s[1] + nz * s[2], 0, 1)
    b = f ** 2.2 * (l[..., None] * np.array([1.5, 1.25, 0.95]) + np.array([0.32, 0.36, 0.46]))
    return Image.fromarray((np.clip(b, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
