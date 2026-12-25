"""Reports meshes that are inside out. The game culls back faces; Cycles does not, so renders hide this.
Usage: blender -b --factory-startup -P tools/check_winding.py -- [glb ...]   (default: every GLB under public/models)
It needs no GPU, so it can skip the tools/blend queue."""
import glob, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'blender'))
from common import *


def arrays(me):
    me.calc_loop_triangles()
    V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V)
    T = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('vertices', T)
    M = np.empty(len(me.loop_triangles), int); me.loop_triangles.foreach_get('material_index', M)
    return V.reshape(-1, 3), T.reshape(-1, 3), M


def volume(V, T):
    V = V - V[T].reshape(-1, 3).mean(0)
    return np.einsum('ij,ij->i', V[T[:, 0]], np.cross(V[T[:, 1]], V[T[:, 2]])).sum() / 6


def pieces(V, T):
    """Splits triangles into connected pieces, treating vertices at the same spot as one (GLBs split them at UV seams)."""
    _, W = np.unique(np.round(V, 5), axis=0, return_inverse=True)
    F = W.ravel()[T]
    lab = np.arange(F.max() + 1)
    while True:
        low = lab[F].min(1)
        new = lab.copy()
        for k in range(3):
            np.minimum.at(new, F[:, k], low)
        new = new[new]
        if (new == lab).all():
            break
        lab = new
    who = lab[F[:, 0]]
    order = np.argsort(who, kind='stable')
    for idx in np.split(order, np.nonzero(np.diff(who[order]))[0] + 1):
        E = np.sort(np.vstack([F[idx][:, [0, 1]], F[idx][:, [1, 2]], F[idx][:, [2, 0]]]), 1)
        E = E[E[:, 0] != E[:, 1]]
        n = np.unique(E, axis=0, return_counts=True)[1]
        yield idx, (n == 1).mean() < 0.01


reset()
o = sweep('test', [(0, 0, 0), (1, 0, 0), (2, 0, 0)], ring(0.1, 16))
print('sweep() tube volume', round(volume(*arrays(o.data)[:2]), 5), '(should be about +0.061)')
bad = 0
for f in args() or sorted(glob.glob(os.path.join(MODELS, '**', '*.glb'), recursive=True)):
    reset()
    try:
        bpy.ops.import_scene.gltf(filepath=os.path.abspath(f))
    except Exception as e:
        print('SKIP', f, str(e).splitlines()[-1][:120]); continue
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            V, T, M = arrays(o.data)
            hits = {}
            for idx, closed in pieces(V, T):
                if len(idx) >= 8 and volume(V, T[idx]) < -1e-9:
                    mat = o.data.materials[M[idx[0]]].name if o.data.materials else '-'
                    k = (mat, 'closed: INSIDE OUT' if closed else 'open: fine if seen from inside')
                    hits[k] = hits.get(k, 0) + 1
            for (mat, kind), n in hits.items():
                bad += 'INSIDE' in kind
                print('NEGATIVE', os.path.relpath(f, MODELS), o.name, f'material {mat}: {n} part(s),', kind)
print('done,', bad, 'inside out')
