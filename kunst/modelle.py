# Baut alle Modelle und schreibt web/kunst/modelle.bin.
#
#   python kunst/modelle.py                alle bauen und schreiben
#   python kunst/modelle.py farn fels      nur Namen, die so beginnen, neu bauen; der Rest kommt aus dem Zwischenlager
import os
import pickle
import sys
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor

HIER = os.path.dirname(os.path.abspath(__file__))
sys.path[:] = [p for p in sys.path if not ('bpy' in p and 'scripts' in p)]      # Blender hängt eigene Ordner an; in den Unterprozessen verdecken sie bpy selbst
sys.path.insert(0, HIER)
LAGER = os.environ.get('SKARVAR_LAGER') or os.path.join(tempfile.gettempdir(), 'skarvar-kunst')


def rezepte():
    import natur
    d = dict(natur.natur())
    import lager
    d.update(lager.alles())
    return d


def _eins(name):
    t = time.time()
    nz = rezepte()[name]()
    with open(os.path.join(LAGER, name + '.pkl'), 'wb') as f:
        pickle.dump(nz, f)
    return name, nz.dreiecke, time.time() - t


if __name__ == '__main__':
    import netz
    os.makedirs(LAGER, exist_ok=True)
    namen = list(rezepte())
    a = sys.argv[1:]
    neu = [n for n in namen if not a or any(n.startswith(x) for x in a) or not os.path.exists(os.path.join(LAGER, n + '.pkl'))]
    with ProcessPoolExecutor(8) as ex:
        for n, d, t in ex.map(_eins, neu):
            print(f'{n:14s} {d:6d} Dreiecke {t:5.1f} s')
    alle = {n: pickle.load(open(os.path.join(LAGER, n + '.pkl'), 'rb')) for n in namen}
    ziel = os.path.join(HIER, '..', 'web', 'kunst', 'modelle.bin')
    liste, gross = netz.schreibe(alle, ziel)
    import gzip
    print(f'{len(liste)} Netze, {gross / 1024:.0f} KB, gepackt {len(gzip.compress(open(ziel, "rb").read())) / 1024:.0f} KB')
