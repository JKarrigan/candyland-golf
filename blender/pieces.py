"""Every loose piece the game places on a hole: ball, putter, flag, bumper, posts, mill, sliders, pipe mouth.

    tools/blend blender/pieces.py                     all pieces -> public/models/pieces/<piece>.glb
    tools/blend blender/pieces.py ball putter         only these
    tools/blend blender/pieces.py check               sizes of the exported files against what the physics believes
    tools/blend blender/pieces.py show [scene ...]    Cycles renders from the exported files -> build/renders/pieces_<scene>.png

Every piece stands on the turf (height 0) at its origin, except the ball (origin in its centre), the
putter (centre of the hitting face) and the flag (bottom of the cup). Lengths here are Blender units, so
0.01 is one board unit.

Materials the game may recolour are baked nearly white: `tint` (ball, bumper, tube_mouth), `stripe` (ball, red
unless changed) and `sugar` (bumper; looks best about 30% lighter than the jelly under it).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import bmesh, random
from mathutils import Matrix

TAU = 2 * math.pi
CREAM, RED, DEEP_RED = '#fff4e4', '#e3163f', '#a80a2c'
PINK, PINK_FOLD = '#ffa0bf', '#e85a86'
ICE, DEEP_ICE = '#38c1ee', '#0b7fc0'
CUP_DEPTH = 0.24          # only used by the preview renders


# ── Shapes ──────────────────────────────────────────────────────────────────

def curve(points, n, rounds=3):
    """Round a rough outline off (Chaikin) and spread n points evenly along it. The ends stay put."""
    P = np.asarray(points, float)
    for _ in range(rounds):
        a, b = P[:-1], P[1:]
        P = np.vstack([P[:1], np.stack([a * .75 + b * .25, a * .25 + b * .75], 1).reshape(-1, P.shape[1]), P[-1:]])
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    s = np.linspace(0, d[-1], n)
    return np.stack([np.interp(s, d, P[:, k]) for k in range(P.shape[1])], 1)


def pillow(r, half, z, e=2.5, n=40, start=0.0, end=1.0):
    """Outline of a flat boiled sweet, from the middle of the top round to the middle of the bottom."""
    a = np.linspace(start, end, n) * math.pi
    c, s = np.cos(a), np.sin(a)
    return np.stack([r * np.abs(s) ** (2 / e), z + half * np.sign(c) * np.abs(c) ** (2 / e)], 1)


def finish_mesh(name, V, F, uv, param, mat, normals=None, weld=True):
    o = mesh(name, V, F, uv, mat)
    me = o.data
    me.uv_layers.new(name='param').data.foreach_set('uv', np.asarray(param, np.float32).ravel())
    if weld:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.to_mesh(me)
        bm.free()
    me.uv_layers.active_index = 0
    return o


def lathe(name, prof, mat, n=96, half=0.0, straight=0, uv='polar', cuts=1, uvk=1.0, warp=None):
    """Spin a profile [(radius, z), ...], listed from the top down, round z.

    half: stretches the round into a stadium along y (a capsule seen from above).
    uv: 'polar' is one seamless island seen from the top, 'strip' unrolls the side, in `cuts` lengths.
    warp(P, th, t): moves the points; P is (rows, columns, 3), th the angle per column, t 0..1 per row.
    A second UV layer 'param' holds (turn 0..1, distance along the profile) for the shaders.
    """
    prof = np.asarray(prof, float)
    m = len(prof)
    if half:
        q = n // 2
        a = np.linspace(0, math.pi, q + 1)
        side = np.linspace(half, -half, straight + 2)[1:-1]
        th = np.concatenate([a, np.full(straight, math.pi), a + math.pi, np.full(straight, TAU)])
        cy = np.concatenate([np.full(q + 1, half), side, np.full(q + 1, -half), -side])
    else:
        th, cy = np.arange(n) / n * TAU, np.zeros(n)
    N = len(th)
    D = np.stack([np.cos(th), np.sin(th)], 1)
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))])
    P = np.empty((m, N, 3))
    P[..., 0] = prof[:, :1] * D[:, 0]
    P[..., 1] = prof[:, :1] * D[:, 1] + cy
    P[..., 2] = prof[:, 1:]
    if warp:
        P = warp(P, th, arc / arc[-1])
    turn = np.append(th / TAU, 1.0)
    cut = np.minimum((arc[:-1] / arc[-1] * cuts).astype(int), cuts - 1)
    width = TAU * prof[:, 0].max()
    F, U0, U1 = [], [], []
    for i in range(m - 1):
        for j in range(N):
            k = (j + 1) % N
            F.append((i * N + j, (i + 1) * N + j, (i + 1) * N + k, i * N + k))
            for r, c in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                U1.append((turn[c], arc[r]))
                if uv == 'polar':
                    q = c % N
                    U0.append((D[q, 0] * (arc[r] + prof[0, 0]) * uvk, (D[q, 1] * (arc[r] + prof[0, 0]) + cy[q]) * uvk))
                else:
                    U0.append(((turn[c] * width + cut[i] * width * 1.5) * uvk, arc[r] * uvk))
    return finish_mesh(name, P.reshape(-1, 3), F, U0, U1, mat)


def stretch(P, side, up=1.0):
    """For warp: scale sideways and upwards, each a number or a (rows, columns) array."""
    P[..., 0] *= side
    P[..., 1] *= side
    P[..., 2] *= up
    return P


def tube(name, pts, r, mat, n=16, taper=0.0, uvk=1.0, cuts=1, up=(0, 0, 1)):
    """A round string along 3D points; `taper` of its length at each end rounds off to nothing.
    `up` must never point along the string, or it pinches."""
    pts = np.asarray(pts, float)

    def size(t):
        if not taper:
            return 1.0
        e = min(t, 1 - t) / taper
        return math.sqrt(max(1e-6, 1 - (1 - min(1, e)) ** 2))
    o = sweep(name, pts, ring(r, n), scale=size, caps=not taper, up=up, mat=mat)
    uvs = o.data.uv_layers[0]
    A = np.empty(len(uvs.data) * 2, np.float32)
    uvs.data.foreach_get('uv', A)
    A = A.reshape(-1, 2)
    o.data.uv_layers.new(name='param').data.foreach_set('uv', A[:, ::-1].ravel())
    B = A.copy()
    B[:, 1] *= TAU * r
    if cuts > 1:
        L = A[:, 0].max() * 1.0001
        faces = len(o.data.polygons)
        for p in o.data.polygons:
            idx = list(p.loop_indices)
            c = int(A[idx, 0].min() / L * cuts)
            B[idx, 1] += c * TAU * r * 1.5
    uvs.data.foreach_set('uv', (B * uvk).ravel())
    o.data.uv_layers.active_index = 0
    return o


def cube_grid(n):
    """Six n x n patches over a cube: corner positions on the cube (-1..1), quads and atlas UVs."""
    axes = [((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((-1, 0, 0), (0, -1, 0), (0, 0, 1)), ((0, 1, 0), (-1, 0, 0), (0, 0, 1)),
            ((0, -1, 0), (1, 0, 0), (0, 0, 1)), ((0, 0, 1), (0, 1, 0), (-1, 0, 0)), ((0, 0, -1), (0, 1, 0), (1, 0, 0))]
    g = np.linspace(-1, 1, n + 1)
    V, F, UV = [], [], []
    for f, (c, a, b) in enumerate(axes):
        c, a, b = (np.array(x, float) for x in (c, a, b))
        X, Y = np.meshgrid(g, g, indexing='ij')
        V.append((c + X[..., None] * a + Y[..., None] * b).reshape(-1, 3))
        i, j = (x.ravel() for x in np.meshgrid(np.arange(n), np.arange(n), indexing='ij'))
        k = f * (n + 1) ** 2 + i * (n + 1) + j
        F.append(np.stack([k, k + n + 1, k + n + 2, k + 1], 1))
        ij = np.stack([np.stack([i, j], 1), np.stack([i + 1, j], 1), np.stack([i + 1, j + 1], 1), np.stack([i, j + 1], 1)], 1)
        UV.append((ij / n) + np.array([f % 3, f // 3]) * 1.5)
    return np.vstack(V), np.vstack(F), np.vstack(UV).reshape(-1, 2)


def roundbox(name, size, mat, n=24, e=6.0, warp=None, uvk=1.0):
    """A box with generously rounded edges: the higher e, the squarer."""
    V, F, UV = cube_grid(n)
    V = np.tan(V * math.pi / 4)
    V = V / (np.abs(V) ** e).sum(1, keepdims=True) ** (1 / e)
    V = V * np.asarray(size) / 2
    if warp:
        V = warp(V)
    return finish_mesh(name, V, F, UV * np.mean(size) * uvk, UV, mat)


def move(o, loc=(0, 0, 0), rot=None, scale=None):
    M = Matrix.Translation(loc)
    if rot is not None:
        M = M @ (rot if isinstance(rot, Matrix) else Matrix.LocRotScale(None, __import__('mathutils').Euler([math.radians(a) for a in rot]), None))
    if scale is not None:
        M = M @ Matrix.Diagonal((*scale, 1) if hasattr(scale, '__len__') else (scale, scale, scale, 1))
    o.data.transform(M)
    return o


def scatter(o, count, gap, seed=1, keep=None):
    """Points on a mesh, never closer than gap: [(position, normal), ...]."""
    me = o.data
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    T = np.array([t.vertices[:] for t in me.loop_triangles])
    A, B, C = co[T[:, 0]], co[T[:, 1]], co[T[:, 2]]
    N = np.cross(B - A, C - A)
    area = np.linalg.norm(N, axis=1)
    rng = np.random.default_rng(seed)
    pick = rng.choice(len(T), count * 10, p=area / area.sum())
    u, v = rng.random((2, count * 10))
    f = u + v > 1
    u[f], v[f] = 1 - u[f], 1 - v[f]
    P = A[pick] + (B - A)[pick] * u[:, None] + (C - A)[pick] * v[:, None]
    N = N[pick] / np.maximum(area[pick, None], 1e-12)
    out, cells = [], {}
    for p, nn in zip(P, N):
        if keep and not keep(p, nn):
            continue
        c = tuple((p // gap).astype(int))
        near = (q for i in (-1, 0, 1) for j in (-1, 0, 1) for k in (-1, 0, 1) for q in cells.get((c[0] + i, c[1] + j, c[2] + k), ()))
        if any(((p - q) ** 2).sum() < gap * gap for q in near):
            continue
        cells.setdefault(c, []).append(p)
        out.append((p, nn))
        if len(out) >= count:
            break
    return out


def crystals(name, spots, size, mat, seed=1, sink=0.25, limit=None):
    """Real sugar: little chipped blocks, half sunk in, only the faces you can see. Flat shaded so they glint."""
    rng = np.random.default_rng(seed)
    box = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float) / 2
    quads = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    V, F = [], []
    for p, nn in spots:
        q, r = np.linalg.qr(rng.normal(size=(3, 3)))
        if np.linalg.det(q) < 0:
            q[:, 0] *= -1
        s = size * (.55 + .75 * rng.random() ** 2) * np.array([1, rng.uniform(.6, 1.1), rng.uniform(.5, 1)])
        B = (box * (1 + rng.uniform(-.24, .24, box.shape))) * s @ q.T
        c = np.asarray(p) + np.asarray(nn) * size * (.5 - sink)
        if limit:
            B = limit(B + c) - c
        for f in quads:
            out = np.cross(B[f[1]] - B[f[0]], B[f[2]] - B[f[0]])
            if out @ nn < -.08 * np.linalg.norm(out):
                continue
            k = len(V)
            V += [B[i] + c for i in f]
            F.append((k, k + 1, k + 2, k + 3))
    return mesh(name, V, F, None, mat, smooth=False)


def wave_noise(seed, k=6, lo=2, hi=9):
    """A smooth wobble round a circle: f(angle array) in about -1..1."""
    r = random.Random(seed)
    parts = [(r.randint(lo, hi), r.uniform(0, TAU), r.uniform(.4, 1)) for _ in range(k)]
    return lambda a: sum(w * np.sin(a * f + p) for f, p, w in parts) / math.sqrt(k)


# ── Materials ───────────────────────────────────────────────────────────────

def param(n):
    return n.add('ShaderNodeUVMap', {'uv_map': 'param'}).outputs[0]


def crease(n, distance, lo=0.35, hi=0.95):
    """1 in creases and gaps, 0 in the open: for colour that gathers in the folds."""
    ao = n.add('ShaderNodeAmbientOcclusion', {'samples': 16, 'only_local': True}, Distance=distance).outputs['AO']
    return n.range(ao, lo, hi, 1, 0, smooth=True)


def band(n, phase, centre, width, soft):
    """A stripe in a repeating 0..1 phase."""
    d = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('ADD', phase, .5 - centre + 8)), .5))
    return n.range(d, n.math('ADD', width / 2, soft), n.math('SUBTRACT', width / 2, soft), smooth=True)


def facets(n, vec, scale):
    """Height of a crust of tiny flat-topped grains."""
    v = n.add('ShaderNodeTexVoronoi', Vector=vec, Scale=scale)
    away = n.vmath('SUBTRACT', n.vmath('MULTIPLY', vec, (scale,) * 3), n.vmath('MULTIPLY', v.outputs['Position'], (scale,) * 3))
    tilt = n.add('ShaderNodeVectorMath', {'operation': 'DOT_PRODUCT'})
    n.put(tilt.inputs[0], away)
    n.put(tilt.inputs[1], n.vmath('SUBTRACT', v.outputs['Color'], (.5, .5, .5)))
    return n.math('ADD', tilt.outputs['Value'], n.math('MULTIPLY', n.sep(v.outputs['Color'], 0), .5)), v.outputs['Color']


GLAZE = dict(Coat_Weight=1.0, Coat_Roughness=0.04, IOR=1.5)


def cane(name, reps=1, twist=8.0, main=(RED, DEEP_RED), pin=None, soft=.012, width=.42):
    """Boiled sugar with a broad stripe and two hair lines, wound round a stick."""
    def build(n, p):
        uv = param(n)
        ph = n.math('ADD', n.math('MULTIPLY', n.sep(uv, 0), reps), n.math('MULTIPLY', n.sep(uv, 1), twist))
        ph = n.math('ADD', ph, n.range(n.noise(n.obj(), 14, 2), .3, .7, -.02, .02))
        broad = band(n, ph, .3, width, soft)
        lines = n.math('MAXIMUM', band(n, ph, .3 + width / 2 + .115, .055, soft), band(n, ph, .3 + width / 2 + .225, .055, soft))
        cream = n.mix(n.range(n.noise(n.obj(), 9), .3, .7), CREAM, '#ffeeda')
        # A little red bleeds into the cream next to a stripe, as it does in real rock.
        cream = n.mix(n.math('MULTIPLY', band(n, ph, .3, width + .12, .08), .16), cream, main[0])
        core = n.mix(n.math('MULTIPLY', band(n, ph, .3, width * .55, .1), .5), main[0], main[1])
        c = n.mix(lines, cream, pin or main[0])
        c = n.mix(broad, c, core)
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .05), .35), c, main[1]))
        n.put(p.inputs['Roughness'], n.range(n.noise(n.obj(), 40), .3, .7, .13, .27))
        h = n.math('ADD', n.math('MULTIPLY', n.math('MAXIMUM', broad, lines), .5), n.noise(n.obj(), 26, 3))
        n.put(p.inputs['Normal'], n.bump(h, .0016))
    return material(name, build, **GLAZE)


def mint(name, col=(RED, DEEP_RED), wedges=6, swirl=.19, radius=1.0, base=CREAM):
    """Peppermint swirl round the z axis."""
    def build(n, p):
        o = n.obj()
        x, y = n.sep(o, 0), n.sep(o, 1)
        r = n.math('DIVIDE', n.math('SQRT', n.math('ADD', n.math('MULTIPLY', x, x), n.math('MULTIPLY', y, y))), radius)
        a = n.math('DIVIDE', n.math('ARCTAN2', y, x), TAU)
        bend = n.math('MULTIPLY', n.math('POWER', r, 1.5), swirl)
        ph = n.math('ADD', n.math('MULTIPLY', n.math('ADD', a, bend), wedges), n.range(n.noise(o, 2.2 / radius, 0), .3, .7, -.07, .07))
        soft = n.math('DIVIDE', .022, n.math('MAXIMUM', r, .12))
        m = band(n, ph, .5, .5, soft)
        glow = band(n, ph, .5, .66, .14)
        core = n.mix(n.math('MULTIPLY', band(n, ph, .5, .3, .14), .55), col[0], col[1])
        cream = n.mix(n.range(n.noise(o, 5 / radius), .3, .7), base, '#ffeedd' if base == CREAM else '#e6f2fc')
        cream = n.mix(n.math('MULTIPLY', glow, .15), cream, col[0])
        c = n.mix(m, cream, core)
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .12 * radius), .35), c, col[1]))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 22 / radius), .3, .7, .12, .26))
        bubbles = n.range(n.voronoi(o, 26 / radius), .05, .13, -.6, 0, smooth=True)
        h = n.math('ADD', n.math('ADD', n.math('MULTIPLY', m, .7), n.math('MULTIPLY', n.noise(o, 6 / radius, 3), 1.4)), n.math('MULTIPLY', bubbles, .5))
        n.put(p.inputs['Normal'], n.bump(h, .009 * radius))
    return material(name, build, **GLAZE)


def cream_mat(name, col=CREAM, fold='#f7c79b', scale=1.0, rough=.5):
    def build(n, p):
        o = n.obj()
        c = n.mix(n.range(n.noise(o, 7 / scale), .3, .7), col, n.mix(.45, col, fold))
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .16 * scale), .8), c, fold))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 30 / scale), .3, .7, rough - .08, rough + .1))
        pits = n.range(n.voronoi(o, 55 / scale), .06, .16, -1, 0, smooth=True)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.noise(o, 38 / scale, 5), n.math('MULTIPLY', pits, .4)), .005 * scale))
    return material(name, build, Sheen_Weight=.25, Sheen_Roughness=.5, Sheen_Tint=srgb('#fff0e0'))


def biscuit_mat(name, scale=1.0, light='#f2c57e', dark='#b96a26'):
    def build(n, p):
        o = n.obj()
        crumb = n.noise(o, 24 / scale, 8, .65)
        holes = n.range(n.voronoi(o, 34 / scale), .1, .3, 0, 1, smooth=True)
        c = n.mix(n.range(crumb, .3, .72), dark, light)
        c = n.mix(n.range(n.noise(o, 3.2 / scale, 3), .42, .72, 0, .7, smooth=True), c, '#d98f42')
        c = n.mix(n.math('MULTIPLY', n.math('SUBTRACT', 1, holes), .5), c, '#9a5219')
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .1 * scale), .6), c, '#8e4a17'))
        n.put(p.inputs['Roughness'], n.range(crumb, .3, .7, .8, .62))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', crumb, n.math('MULTIPLY', holes, .7)), .03 * scale))
    return material(name, build)


def chocolate_mat(name, col='#6b3417', dark='#3a170a', scale=1.0):
    def build(n, p):
        o = n.obj()
        bloom = n.noise(o, 4 / scale, 6, .6, 1.2)
        c = n.mix(n.range(bloom, .35, .7), col, n.mix(.22, col, '#a35f33'))
        n.put(p.inputs['Base Color'], n.mix(crease(n, .1 * scale), c, dark))
        n.put(p.inputs['Roughness'], n.range(bloom, .3, .7, .26, .42))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', bloom, n.math('MULTIPLY', n.noise(o, 40 / scale), .15)), .014 * scale))
    return material(name, build, Coat_Weight=.35, Coat_Roughness=.22)


def candy(name, col, deep, scale=1.0, bump=.01, rough=.16):
    """One-colour glossy boiled sweet or glaze, deeper in the folds, lighter where it is thin."""
    def build(n, p):
        o = n.obj()
        c = n.mix(n.range(n.noise(o, 5 / scale, 3), .3, .7), col, n.mix(.4, col, deep))
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .14 * scale), .8), c, deep))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 28 / scale), .3, .7, rough - .05, rough + .08))
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 9 / scale, 3), bump * scale))
    return material(name, build, **GLAZE)


def jelly_mat(name, col='#ffffff', deep='#d9d3d6', scale=1.0):
    """Fruit jelly under fine sugar. White by default, to be tinted."""
    def build(n, p):
        o = n.obj()
        h1, c1 = facets(n, o, 34 / scale)
        h2, c2 = facets(n, o, 80 / scale)
        grain = n.range(n.sep(c1, 1), .55, .75, 0, 1, smooth=True)
        c = n.mix(n.range(n.sep(c2, 0), .2, .9), deep, n.mix(.55, deep, col))
        c = n.mix(n.math('MULTIPLY', grain, .75), c, col)
        n.put(p.inputs['Base Color'], c)
        n.put(p.inputs['Roughness'], n.range(n.sep(c1, 2), 0, 1, .22, .6))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', h1, n.math('MULTIPLY', h2, .4)), .016 * scale))
    return material(name, build, Coat_Weight=.0)


def sugar_mat(name='sugar', col='#fffdfa'):
    """For crystals(): no textures. Very glossy, so each facet flashes as it catches the window."""
    return material(name, Base_Color=col, Roughness=.09, IOR=1.6)


# ── From parts to a file ────────────────────────────────────────────────────

def pack(o, margin=.004):
    select([o])
    o.data.uv_layers.active_index = 0
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=margin, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')


def facing(o, piece):
    """The game culls back faces but Cycles draws them, so an inside-out part only shows up here.
    Looks at each part on its own, before joining: a small one would drown in the total volume."""
    me = o.data
    me.calc_loop_triangles()
    V = np.array([v.co for v in me.vertices])
    T = np.array([t.vertices[:] for t in me.loop_triangles])
    V = V - (V.min(0) + V.max(0)) / 2
    v = np.einsum('ij,ij->i', V[T[:, 0]], np.cross(V[T[:, 1]], V[T[:, 2]])).sum() / 6
    if o.name == 'dark':       # a shallow dish, open at the top: its faces must look up instead
        v = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])[:, 2].min()
    if v < -1e-9:
        raise SystemExit(f'INSIDE OUT: {o.name} in {piece}, volume {v:.7f}')
    print(f'facing {piece}/{o.name}: {v:.7f}')


def bake(parts, name, size=1024, ground=True, ao=.4, node=None, tex=None):
    """Join parts, pack one atlas, save the master, bake. Each source material keeps its own name, coat
    and sheen in the result but they all share the one texture set."""
    for x in parts:
        facing(x, name)
    o = join(parts, node or name) if len(parts) > 1 else parts[0]
    o.name = o.data.name = node or name
    pack(o)
    master = path('build', 'masters', f'{tex or name}.blend')
    bpy.data.libraries.write(master, {o}, compress=True)
    me = o.data
    idx = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('material_index', idx)
    old = [s.material for s in o.material_slots]
    floor = None
    if ground:
        bpy.ops.mesh.primitive_circle_add(vertices=48, radius=max(o.dimensions[:2]) * .8, fill_type='NGON', location=(0, 0, -.001))
        floor = bpy.context.object
    others = [x for x in bpy.context.scene.objects if x not in (o, floor) and x.type == 'MESH']
    for x in others:
        x.hide_render = True
    bpy.context.scene.world.light_settings.distance = ao
    new = bake_pbr(o, tex or name, size)
    if floor:
        bpy.data.objects.remove(floor)
    for x in others:
        x.hide_render = False
    tx = {k: bpy.data.images[f'{tex or name}_{k}'] for k in ('color', 'normal', 'orm')}
    me.materials.clear()
    for m in old:
        src = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
        want = m.name
        m.name = want + '_src'
        t = textured(want, tx['color'], tx['normal'], tx['orm'], src)
        t.name = want
        t.use_backface_culling = not want.startswith('cloth')
        me.materials.append(t)
    me.polygons.foreach_set('material_index', idx)
    me.uv_layers.remove(me.uv_layers['param'])
    me.update()
    return o


def factor(mat, col):
    """Multiply a baked near-white material by a colour (glTF baseColorFactor)."""
    n = Nodes(mat.node_tree)
    p = next(x for x in mat.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    s = p.inputs['Base Color']
    n.put(s, n.mix(1.0, s.links[0].from_socket, col, 'MULTIPLY'))


def export(objs, name):
    tris = 0
    for o in objs:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    out = export_glb(objs, f'pieces/{name}.glb', 86)
    print(f'PIECE {name}: {tris} triangles, {os.path.getsize(out) / 1e6:.2f} MB')


# ── The pieces ──────────────────────────────────────────────────────────────

BALL_R = .09


def ball():
    """Golf ball. `tint` is the body, `stripe` a candy swirl shaped like the seam of a tennis ball,
    so some of it shows from every side and the roll is easy to read."""
    n = 48
    V, F, UV = cube_grid(n)
    V = np.tan(V * math.pi / 4)
    V /= np.linalg.norm(V, axis=1, keepdims=True)

    # Evenly spread dimples: a Fibonacci sphere, then let the points push each other apart.
    N = 212
    i = np.arange(N) + .5
    z = 1 - 2 * i / N
    a = i * math.pi * (1 + 5 ** .5)
    D = np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1)
    for _ in range(160):
        d = D[:, None] - D[None]
        l2 = (d ** 2).sum(-1) + np.eye(N)
        push = (d / l2[..., None] ** 2).sum(1) * 1e-3
        D = D + push * np.minimum(1, .02 / np.maximum(np.linalg.norm(push, axis=1, keepdims=True), 1e-9))
        D /= np.linalg.norm(D, axis=1, keepdims=True)
    gap = np.sort(np.arccos(np.clip(D @ D.T, -1, 1)), axis=1)[:, 1]
    print('dimple spacing', gap.min(), gap.max())
    R = np.median(gap) * .455

    def surface(Q):
        """Unit directions to points on the ball."""
        t = np.arccos(np.clip((Q @ D.T).max(1), -1, 1)) / R
        # A round-bottomed dish with a soft lip.
        dish = np.clip(1 - t ** 2, 0, None) ** 1.25
        k = np.clip((1.18 - t) / .3, 0, 1)
        lip = .10 * k * k * (3 - 2 * k) * np.clip(t, 0, 1) ** 4
        return Q * (1 - .030 * dish + .010 * lip - .001)[:, None]

    # The swirl: signed distance to a wavy band, in radians.
    s = np.linspace(0, TAU, 2400, endpoint=False)
    A, B = .74, .26
    C = np.stack([A * np.cos(s) + B * np.cos(3 * s), A * np.sin(s) - B * np.sin(3 * s), 2 * math.sqrt(A * B) * np.sin(2 * s)], 1)
    wide = .165 + .045 * np.sin(2 * s + .6)

    def stripe(Q):
        c = Q @ C.T
        k = c.argmax(1)
        return np.arccos(np.clip(c[np.arange(len(Q)), k] / np.linalg.norm(Q, axis=1), -1, 1)) - wide[k]

    # Weld the six patches, then pull the nearest grid corners onto the stripe's edge so it is a clean line.
    key = {}
    first = np.array([key.setdefault(tuple(q), len(key)) for q in np.round(V, 5)])
    W = np.empty((len(key), 3))
    W[first] = V
    F = first[F]
    f = stripe(W)
    E = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 3]], F[:, [3, 0]]]), 1), axis=0)
    cross = E[(f[E[:, 0]] > 0) != (f[E[:, 1]] > 0)]
    best = {}
    for a_, b_ in cross:
        t = f[a_] / (f[a_] - f[b_])
        for v, o, k in ((a_, b_, t), (b_, a_, 1 - t)):
            if k <= .5 and k < best.get(v, (9,))[0]:
                best[v] = (k, W[v] + (W[o] - W[v]) * k)
    for v, (k, q) in best.items():
        W[v] = q / np.linalg.norm(q)
        f[v] = 0
    # Settle those corners exactly on the curve (stripe() is a distance, so one gradient step nearly does it).
    on = np.array(sorted(best))
    for _ in range(3):
        q, e = W[on], 1e-3
        g = np.stack([(stripe(q + e * ax) - stripe(q - e * ax)) / (2 * e) for ax in np.eye(3)], 1)
        q = q - g * (stripe(q) / np.maximum((g ** 2).sum(1), .5))[:, None]
        W[on] = q / np.linalg.norm(q, axis=1, keepdims=True)
    quads, uvs, inside = [], [], []
    for q, uv in zip(F, UV.reshape(-1, 4, 2)):
        g = f[q]
        parts = [(0, 1, 2, 3)]
        if g.min() < 0 < g.max():
            parts = [(0, 1, 2), (0, 2, 3)] if (g[1] <= 0) != (g[3] <= 0) or g[0] == g[2] == 0 else [(1, 2, 3), (1, 3, 0)]
        for t in parts:
            quads.append(q[list(t)])
            uvs += [uv[c] for c in t]
            inside.append(g[list(t)].sum() < 0)

    def base(n, p):
        o = n.obj()
        c = n.mix(n.range(n.noise(o, 60, 3), .3, .7), '#fffdf8', '#fff6ec')
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .012, .55, 1), .5), c, '#ecd9d6'))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 220), .3, .7, .2, .34))
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 260, 3), .0004))
    mats = [material('tint', base, **GLAZE), material('stripe', base, **GLAZE)]
    o = finish_mesh('ball', surface(W) * BALL_R, quads, uvs, uvs, mats[0], weld=False)
    o.data.materials.append(mats[1])
    o.data.polygons.foreach_set('material_index', np.array(inside, np.int32))
    # Exact normals from the formula: the dimples stay crisp without needing millions of triangles.
    t1 = np.cross(W, np.where(np.abs(W[:, 2:]) < .9, (0, 0, 1.), (1., 0, 0)))
    t1 /= np.linalg.norm(t1, axis=1, keepdims=True)
    t2 = np.cross(W, t1)
    h = 4e-3

    def at(d):
        q = W + d * h
        return surface(q / np.linalg.norm(q, axis=1, keepdims=True))
    nn = np.cross(at(t1) - at(-t1), at(t2) - at(-t2))
    nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    o.data.normals_split_custom_set_from_vertices(nn.tolist())
    o = bake([o], 'ball', 2048, ground=False, ao=.012)

    # The rims of the dimples are finer than the mesh, so take the normal map from a 480,000-triangle ball.
    V, F, UV = cube_grid(200)
    V = np.tan(V * math.pi / 4)
    V /= np.linalg.norm(V, axis=1, keepdims=True)
    fine = finish_mesh('ball_fine', surface(V) * BALL_R, F, UV, UV, material('fine', base))
    bpy.data.libraries.write(path('build', 'masters', 'ball_fine.blend'), {fine}, compress=True)
    s = bpy.context.scene
    img = bpy.data.images['ball_normal']
    for m in o.data.materials:
        m.node_tree.nodes.active = next(x for x in m.node_tree.nodes if x.type == 'TEX_IMAGE' and x.image == img)
    select([fine, o])
    bpy.context.view_layer.objects.active = o
    s.cycles.samples = 8
    s.render.bake.margin = 8
    s.render.bake.use_selected_to_active = True
    s.render.bake.cage_extrusion = .002
    s.render.bake.max_ray_distance = .006
    bpy.ops.object.bake(type='NORMAL')
    s.render.bake.use_selected_to_active = False
    img.save()
    bpy.data.objects.remove(fine)
    factor(o.data.materials['stripe'], RED)
    export([o], 'ball')


def putter():
    """Origin: centre of the hitting face, which looks along +x. The shaft leans up and back, towards -x,
    and a little to the player's right (-y; three: +z)."""
    W, H, L = .36, .135, .155     # width across the line of play, height, depth

    def back(V):
        k = np.clip(-V[:, 0] / L, 0, 1)
        V[:, 1] *= 1 - .30 * k ** 2.2
        V[:, 2] = np.where(V[:, 2] > 0, V[:, 2] * (1 - .22 * k ** 1.5) + .010 * (1 - (V[:, 1] / (W / 2)) ** 2), V[:, 2])
        return V

    def head(n, p):
        o = n.obj()
        y = n.math('ADD', n.sep(o, 1), n.range(n.noise(o, 7, 2), .3, .7, -.003, .003))
        d = n.math('ABSOLUTE', y)
        line = n.range(d, .0125, .0105, smooth=True)
        pins = n.math('MULTIPLY', n.range(d, .0195, .021, smooth=True), n.range(d, .0265, .025, smooth=True))
        inlay = n.math('MAXIMUM', line, pins)
        swirl = n.noise(n.vmath('MULTIPLY', o, (6, 16, 6)), 1.4, 3, .5, 1.4)
        c = n.mix(n.range(swirl, .35, .68, smooth=True), '#f4203f', '#c40d30')
        c = n.mix(inlay, c, CREAM)
        n.put(p.inputs['Base Color'], c)
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 60), .3, .7, .1, .22))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', inlay, -.4), n.noise(o, 18, 3)), .0025))
    body = roundbox('head', (L, W, H), material('head', head, **GLAZE), 26, 5.5,
                    lambda V: back(V - np.array([L / 2 + .010, 0, 0])), uvk=1.3)

    def white(n, p):
        o = n.obj()
        y, z = n.sep(o, 1), n.sep(o, 2)
        # A fine waffle cut into the white-chocolate face, with a plain rim.
        cut = n.math('MAXIMUM', *[n.range(n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('MULTIPLY', n.math(op, y, z), 46)), .5)), .37, .45, smooth=True) for op in ('ADD', 'SUBTRACT')])
        rim = n.math('MULTIPLY', n.range(n.math('ABSOLUTE', y), .137, .133, smooth=True), n.range(n.math('ABSOLUTE', z), .042, .038, smooth=True))
        cut = n.math('MULTIPLY', cut, rim)
        n.put(p.inputs['Base Color'], n.mix(cut, n.mix(n.noise(o, 20), '#fff3da', '#ffe9c6'), '#ee9f5e'))
        n.put(p.inputs['Roughness'], .34)
        n.put(p.inputs['Normal'], n.bump(n.math('MULTIPLY', cut, -1), .0024))
    face = move(roundbox('face', (.026, W * .86, H * .80), material('face', white, Coat_Weight=.4, Coat_Roughness=.2), 20, 7), (-.013, 0, .001))

    # Leans back to the player and a little to their right, so it hides neither the ball nor the line.
    d = Vector((-.47, -.24, .85)).normalized()
    foot = Vector((-.082, 0, .055))
    rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    put = lambda o: move(o, foot, rot)
    shaft_len, grip_at, r = 1.20, .74, .0195

    def flute(k, turns, amount):
        def f(P, th, t):
            z = P[..., 2]
            P[..., :2] *= (1 + amount * np.cos(k * (th[None] - z * turns * TAU)))[..., None]
            return P
        return f
    shaft = put(lathe('shaft', [(r, z) for z in np.linspace(grip_at + .02, .0, 90)], cane('shaft', 1, 13.0), 36, uv='strip', cuts=4, uvk=1.0))

    # Grip: a toffee ribbon wound over itself, thicker towards the top.
    pitch = .043

    def wrap(P, th, t):
        z = P[..., 2]
        ph = np.mod(z / pitch + th[None] / TAU, 1)
        lap = np.clip(ph / .14, 0, 1)
        P[..., :2] *= (1 + .13 * lap * (1 - .55 * ph))[..., None]
        return P

    def ribbon(n, p):
        uv = param(n)
        z = n.math('DIVIDE', n.math('SUBTRACT', shaft_len, n.sep(uv, 1)), pitch)
        ph = n.math('FRACT', n.math('ADD', n.math('ADD', z, n.sep(uv, 0)), 20))
        stitch = n.math('MULTIPLY', n.math('MAXIMUM', band(n, ph, .24, .05, .012), band(n, ph, .88, .05, .012)),
                        band(n, n.math('MULTIPLY', n.sep(uv, 0), 11), .5, .62, .06))
        edge = n.range(n.math('ABSOLUTE', n.math('SUBTRACT', ph, .5)), .40, .5, smooth=True)
        o = n.obj()
        c = n.mix(n.range(n.noise(o, 30, 5), .3, .7), '#c8732b', '#a3541a')
        c = n.mix(n.math('MULTIPLY', edge, .75), c, '#6a2c0c')
        n.put(p.inputs['Base Color'], n.mix(stitch, c, '#ffeccb'))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 60), .3, .7, .34, .5))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', stitch, 1.0), n.math('MULTIPLY', n.noise(o, 170, 4), .5)), .0016))
    g = [(.0245 + .0075 * (z - grip_at) / (shaft_len - grip_at), z) for z in np.linspace(shaft_len, grip_at, 140)]
    grip = put(lathe('grip', g, material('grip', ribbon, Coat_Weight=.25, Coat_Roughness=.3), 40, uv='strip', cuts=2, uvk=1.1, warp=wrap))

    gold = candy('gold', '#ffb92e', '#c47a12', .1, .003, .2)

    def bead(z, rr, h, name='ring'):
        return put(lathe(name, pillow(rr, h, z, 2.6, 18), gold, 40, uvk=.8))
    cap = put(lathe('cap', curve([(0, shaft_len + .052), (.026, shaft_len + .052), (.040, shaft_len + .026), (.036, shaft_len - .002), (.02, shaft_len - .004)], 22),
                    candy('gem', '#ff2f5e', '#a80a2c', .15, .012), 48))
    collar = put(lathe('ferrule', curve([(.0205, .066), (.028, .065), (.031, .055), (.036, .035), (.043, .012), (.046, -.03)], 22), gold, 40))
    o = bake([body, face, shaft, grip, bead(grip_at - .004, .033, .011), bead(shaft_len - .002, .037, .009), cap, collar], 'putter', 1536, ground=False, ao=.08)
    export([o], 'putter')


def flag():
    """Origin: bottom of the cup. Nodes `pole` and `cloth`; the cloth hangs in the xz plane (three: xy), from the
    pole's axis out along +x, and its own origin is on the axis at the middle of its height."""
    top, r = 1.30, .028
    hoist, fly, mid = .30, .46, 1.06      # height at the pole, length, centre height

    def wafer(n, p):
        uv = param(n)
        o = n.obj()
        ph = n.math('ADD', n.sep(uv, 0), n.math('MULTIPLY', n.sep(uv, 1), 9.0))
        ph = n.math('ADD', ph, n.range(n.noise(o, 18, 3), .3, .7, -.05, .05))
        choc = band(n, ph, .5, .30, .03)
        seam = band(n, ph, .02, .05, .02)
        crumb = n.noise(o, 90, 6, .6)
        c = n.mix(n.range(crumb, .3, .7), '#e9aa55', '#fbd593')
        c = n.mix(choc, c, n.mix(crumb, '#4a1d0c', '#713517'))
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', seam, .7), c, '#a5601f'))
        n.put(p.inputs['Roughness'], n.range(choc, 0, 1, .62, .36))
        h = n.math('ADD', n.math('ADD', n.math('MULTIPLY', crumb, .5), n.math('MULTIPLY', choc, .6)), n.math('MULTIPLY', seam, -1.2))
        n.put(p.inputs['Normal'], n.bump(h, .003))
    body = np.vstack([[(r * math.sin(a), top - r + r * math.cos(a)) for a in np.linspace(0, math.pi / 2, 8)], [(r, z) for z in np.linspace(top - r, 0, 110)[1:]]])
    pole = lathe('pole', body, material('wafer', wafer, Coat_Weight=.15, Coat_Roughness=.3), 40, uv='strip', cuts=4)

    def cloth_mat(name, image):
        def build(n, p):
            uv = param(n)
            t = [n.add('ShaderNodeTexImage', {'image': image[k], 'extension': 'EXTEND'}, Vector=uv).outputs[0] for k in ('col', 'hgt')]
            n.put(p.inputs['Base Color'], t[0])
            n.put(p.inputs['Roughness'], .78)
            n.put(p.inputs['Normal'], n.bump(t[1], .0032))
        return material(name, build, Sheen_Weight=.6, Sheen_Roughness=.4, Sheen_Tint=srgb('#ffd9e4'))

    def smooth(x, a, b):
        t = np.clip((x - a) / (b - a), 0, 1)
        return t * t * (3 - 2 * t)

    def half(x):
        """Half the pennant's height at distance x from the pole (0..1): bellied sides, a rounded tip."""
        return hoist / 2 * np.sqrt(np.clip(1 - np.clip(x, 0, 1) ** 1.35, 0, 1)) ** 1.5

    def paint(name, w, h, sleeve):
        """The woven, hemmed and embroidered cloth as a picture: colour and height."""
        S = 1024
        X, Y = np.meshgrid((np.arange(S) + .5) / S * w, ((np.arange(S) + .5) / S - .5) * h)
        rgb = lambda c: np.array(srgb(c)[:3])
        threads = 3 / .0105
        weave = np.where((np.floor(X * threads) + np.floor(Y * threads)) % 2 < 1, np.abs(np.sin(X * threads * math.pi)), np.abs(np.sin(Y * threads * math.pi)))
        c = rgb('#ff3f73') * (.80 + .20 * weave[..., None])
        z = weave * .40
        if sleeve:
            edge = h / 2 - np.abs(Y)
            along = X
        else:
            b = half(X / w)
            slope = np.gradient(half(np.linspace(0, 1, S)), w / S)
            edge = (b - np.abs(Y)) / np.sqrt(1 + slope[None] ** 2)
            along = X
        hem = smooth(edge, .021, .018)
        c = c * (1 - hem[..., None]) + rgb('#fff1e4') * (.90 + .10 * weave[..., None]) * hem[..., None]
        z = z * (1 - .6 * hem) + hem * .9 + smooth(np.abs(edge - .019), .003, 0) * -.5
        st = smooth(np.abs(edge - .010), .0024, .0012) * smooth(np.abs((along / .0145) % 1 - .5), .36, .28)
        c = c * (1 - st[..., None]) + rgb('#e3163f') * st[..., None]
        z += st * .9
        if not sleeve:
            # An embroidered peppermint in satin stitch.
            ex, ey = (X - .150) / .074, Y / .074
            q = np.hypot(ex, ey)
            m = smooth(q, 1.02, .98)
            ph = (np.arctan2(ey, ex) / TAU + .19 * q ** 1.5) * 6 % 1
            red = smooth(np.abs(ph - .5), .25 + .012 / np.maximum(q, .1), .25 - .012 / np.maximum(q, .1)) * smooth(q, .90, .86)
            satin = np.abs(np.sin((X * .45 + Y) * 300 * math.pi / 2))
            mint_ = rgb('#fff6e8') * (1 - red[..., None]) + rgb('#e3163f') * red[..., None]
            c = c * (1 - m[..., None]) + mint_ * (.86 + .14 * satin[..., None]) * m[..., None]
            rim = smooth(np.abs(q - .93), .085, .05)
            z = z * (1 - m) + m * (.9 + satin * .3 + red * .25 + rim * .5)
        out = {}
        for key, data in (('col', c), ('hgt', np.repeat(z[..., None], 3, 2))):
            img = bpy.data.images.new(f'{name}_{key}', S, S, float_buffer=True)
            img.colorspace_settings.name = 'Non-Color'
            img.pixels.foreach_set(np.concatenate([data, np.ones((S, S, 1))], 2).astype(np.float32).ravel())
            img.pack()
            out[key] = img
        return out

    # The sleeve the pole goes through, and the pennant itself.
    fabric = cloth_mat('sleeve', paint('sleeve', TAU * .034, hoist, True))
    sleeve = lathe('sleeve', [(.029, mid + hoist / 2 - .002), (.033, mid + hoist / 2)] + [(.0345, z) for z in np.linspace(mid + hoist / 2 - .003, mid - hoist / 2 + .003, 24)] + [(.033, mid - hoist / 2), (.029, mid - hoist / 2 + .002)], fabric, 40, uv='strip', uvk=1.0,
                   warp=lambda P, th, t: stretch(P, 1 + .03 * np.sin(3 * th[None] + 9 * t[:, None])))
    P = np.empty(len(sleeve.data.loops) * 2, np.float32)
    lay = sleeve.data.uv_layers['param'].data
    lay.foreach_get('uv', P)
    P = P.reshape(-1, 2)
    P[:, 1] /= P[:, 1].max()
    lay.foreach_set('uv', P.ravel())

    drop = lathe('drop', gumdrop_profile(.058, .088, 28, True) + np.array([0, top - .016]), jelly_mat('gumdrop', '#ffd84f', '#ffae12', .075), 48)
    grains = crystals('sugar', scatter(drop, 620, .0030, 3), .0037, sugar_mat('sugar', '#ffdc5e'), 4)
    pole = bake([pole, sleeve, drop], 'pole', 1024, ground=False, ao=.06, tex='flag_pole')

    nx, ny = 56, 24
    x = np.linspace(0, 1, nx + 1) ** .92
    V, F, U0, U1 = [], [], [], []
    for i in range(nx + 1):
        for v in np.linspace(-1, 1, ny + 1):
            V.append((.030 + x[i] * fly, 0, half(x[i]) * v * .9995))
    for i in range(nx):
        for j in range(ny):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            F.append([a * (ny + 1) + b for a, b in q])
            for a, b in q:
                pz = V[a * (ny + 1) + b][2]
                U0.append((x[a] * fly, pz))
                U1.append((x[a], pz / hoist + .5))
    cloth = finish_mesh('cloth', V, F, U0, U1, cloth_mat('cloth', paint('cloth', fly, hoist, False)))
    cloth = bake([cloth], 'cloth', 1024, ground=False, ao=.02, tex='flag_cloth')
    cloth.location = (0, 0, mid)
    grains.parent = pole
    export([pole, grains, cloth], 'flag')


def gumdrop_profile(r, h, n=48, closed=False):
    """Widest a little above the ground, where the ball touches it; leaning sides, a broad round top."""
    return curve([(0, h), (.50 * r, h), (.80 * r, .88 * h), (.94 * r, .50 * h), (1.03 * r, .24 * h), (1.03 * r, .03 * h), (.93 * r, -.01 * h), (.80 * r, 0)] + ([(.4 * r, .01 * h)] if closed else []), n, 4)


def within(P):
    """Keep points inside the collision radius 1.0 and above the turf."""
    k = np.linalg.norm(P[:, :2], axis=1)
    P[:, :2] *= np.minimum(1, 1.0 / np.maximum(k, 1e-6))[:, None]
    P[:, 2] = np.maximum(P[:, 2], .004)
    return P


def bumper():
    """Gumdrop, widest ring 1.0. Nodes `jelly` (material `tint`) and `sugar` (tint it too, but paler)."""
    wob = wave_noise(5, 5, 2, 5)
    prof = gumdrop_profile(1.0, 1.28, 44)
    prof[:, 0] *= .972 / prof[:, 0].max()

    def warp(P, th, t):
        P[..., :2] *= (1 + .007 * wob(th)[None] * np.sin(t * 3)[:, None])[..., None]
        P[..., 2] += .012 * np.sin(2 * th[None] + 1) * (1 - t[:, None]) * (P[..., 2] > .3)
        return P
    o = lathe('jelly', prof, jelly_mat('tint'), 96, warp=warp)

    big = scatter(o, 2050, .036, 2, lambda p, n: p[2] > .02)
    grains = crystals('sugar', big, .036, sugar_mat(), 7, .22, within)
    o = bake([o], 'bumper', 1024, node='jelly')
    export([o, grains], 'bumper')


def fluted(k, amount, radius=1.0):
    """Shallow waves round the rim of a sweet."""
    def warp(P, th, t):
        rr = np.linalg.norm(P[..., :2], axis=-1) / radius
        P[..., :2] *= (1 - amount * (.5 + .5 * np.cos(k * th))[None] * np.clip(rr, 0, 1) ** 3)[..., None]
        return P
    return warp


def star(x):
    """|cos| with the sharp creases eased, so piped ridges stay soft."""
    return np.sqrt(np.cos(x) ** 2 + .035)


def blob(name, r, h, mat, points=8, depth=.16, twist=.5, n=48, m=18, uvk=1.0):
    """A kiss of cream from a star nozzle."""
    prof = curve([(0, h), (.10 * r, .97 * h), (.42 * r, .74 * h), (.95 * r, .52 * h), (1.10 * r, .18 * h), (.86 * r, 0)], m)

    def warp(P, th, t):
        k = np.clip(t * 3, 0, 1)[:, None]
        P[..., :2] *= (1 + depth * k * (star(points / 2 * (th[None] + twist * TAU * t[:, None])) - .6))[..., None]
        return P
    return lathe(name, prof, mat, n, warp=warp, uvk=uvk)


def mill_hub():
    """Radius 1.0. Biscuit, piped cream, a big peppermint and a cherry. Spins about z."""
    parts = []

    def scallop(P, th, t):
        rr = np.linalg.norm(P[..., :2], axis=-1)
        w = np.clip((rr - .72) / .28, 0, 1) ** 1.5
        P[..., :2] *= (1 - .075 * w * (1 - np.abs(np.cos(11 * th))[None] ** .8))[..., None]
        P[..., 2] += .008 * np.sin(3 * th + 1)[None] * (P[..., 2] > .1)
        return P
    parts.append(lathe('biscuit', curve([(.35, .205), (.80, .205), (.93, .20), (1.012, .155), (1.012, .07), (.985, .0), (.90, .0)], 22), biscuit_mat('biscuit', .9), 220, warp=scallop, uvk=.8))
    icing = cream_mat('icing', PINK, PINK_FOLD, .55)
    white = cream_mat('cream', '#fffaf0', '#ffd7b0', .55)
    parts.append(lathe('filling', curve([(.55, .60), (.80, .60), (.84, .40), (.84, .18)], 12), icing, 60, uvk=.45))
    rnd = random.Random(4)
    shells = 14
    for i in range(shells):
        a = (i + .5) / shells * TAU + rnd.uniform(-.02, .02)
        s = blob('shell', .163, .60 * rnd.uniform(.96, 1.05), icing, 6, .34, rnd.uniform(.30, .38), 42, 13)
        parts.append(move(s, (math.cos(a) * .752, math.sin(a) * .752, .165), (rnd.uniform(-4, 4), 0, rnd.uniform(0, 360))))
    parts.append(lathe('mint', pillow(.80, .215, .765, 2.7, 30, 0, .78), mint('mint', radius=.80), 132, warp=fluted(6, .018, .8), uvk=1.25))
    parts.append(move(blob('rosette', .27, .34, white, 8, .30, .5, 72, 22, 1.2), (0, 0, .955)))

    red = candy('cherry', '#d80d2f', '#7e0018', .3, .012, .12)
    ch = curve([(0, .150), (.05, .160), (.12, .205), (.205, .15), (.232, .0), (.19, -.16), (.08, -.215), (0, -.2)], 26)
    parts.append(move(lathe('cherry', ch, red, 48, uvk=1.2), (.0, .0, 1.33), (7, -6, 0)))
    s = np.linspace(0, 1, 26)
    stem = np.stack([.02 + .20 * s ** 2.1, .03 * np.sin(s * 3), 1.46 + .46 * s - .05 * s ** 3], 1)
    green = candy('stem', '#5d8f2c', '#2f5413', .1, .02, .4)
    parts.append(tube('stem', stem, .017, green, 12, uvk=1.0))
    parts.append(move(lathe('knob', pillow(.030, .022, 0, 2.2, 10), green, 16), stem[-1], (0, 40, 0)))
    o = bake(parts, 'mill_hub', 1536, ao=.35)
    export([o], 'mill_hub')


AXIS_X = Matrix.Rotation(math.pi / 2, 4, 'Y')     # turns +z into +x
ARM_Z = .09                                       # the stick's axis is level with the ball's centre


def mill_arm(length, width, hub, name, pin=None):
    """Points along +x from the mill's centre. Straight part `length`, round end beyond it, as in the physics."""
    r = width / 2 * U
    L = length * U
    small = hub < 20       # next to a small hub the stick is as tall as the peppermint, so it must stop short of it
    start = hub * U - .01 if small else hub * U * .45
    n = int(150 * L / 1.16)
    cap = [(r * math.sin(a), L + r * math.cos(a)) for a in np.linspace(0, math.pi / 2, 14)]
    prof = np.array(cap + [(r, x) for x in np.linspace(L, start, n)[1:]])
    twist = 5.4

    def flute(P, th, t):
        arc = t * (prof[0, 1] - start + r * (math.pi / 2 - 1))
        k = np.clip(arc / .05, 0, 1)[:, None]
        P[..., :2] *= (1 - .022 * k * (.5 + .5 * np.cos(3 * (th[None] + arc[:, None] * twist * TAU))))[..., None]
        return P
    stick = lathe('stick', prof, cane('stick', 1, twist, pin=pin, width=.40), 60, uv='strip', cuts=3 if L > .8 else 1, warp=flute)
    # The icing that glues the stick to the hub.
    h = hub * U
    ice = lathe('icing', curve([(r * .9, h + .046), (r * 1.06, h + .036), (r * 1.26, h + .020), (r * 1.34, h - .006)] + ([(r * 1.15, h - .030), (r * .6, h - .044), (0, h - .045)] if small else [(r * 1.2, h - .05)]), 20), cream_mat('icing', PINK, PINK_FOLD, .18), 80, uvk=.9,
                warp=lambda P, th, t: stretch(P, 1 + .15 * np.clip(t[:, None] * 4 - .2, 0, 1) * (np.sqrt(np.cos(4 * th[None]) ** 2 + .1) - .7)))
    for o in (stick, ice):
        move(o, (0, 0, ARM_Z), AXIS_X)
    o = bake([stick, ice], name, 2048 if L > .8 else 1024, ao=.1)
    export([o], name)


def post_0():
    """Red peppermint on a puddle of pink icing."""
    wob = wave_noise(8, 5, 3, 9)
    icing = cream_mat('icing', '#ffb3d0', '#ee6d9f', .6, .4)
    foot = lathe('foot', curve([(.5, .17), (.84, .17), (.98, .10), (.99, .02), (.93, .0)], 20), icing, 120,
                 warp=lambda P, th, t: stretch(P, 1 + .045 * wob(th)[None] * t[:, None] - .045 * t[:, None]), uvk=.8)
    m = lathe('mint', pillow(1.0, .36, .47, 3.0, 56, 0, .86), mint('mint'), 196, warp=fluted(6, .02))
    export([bake([foot, m], 'post_0', 1024)], 'post_0')


def post_1():
    """Green mint sitting in a fluted chocolate cup."""
    def pleat(P, th, t):
        k = np.clip((t - .36) / .1, 0, 1)[:, None]
        P[..., :2] *= (1 - .035 * k * (.5 + .5 * np.cos(30 * th))[None])[..., None]
        return P
    cup = lathe('cup', curve([(.45, .50), (.80, .50), (.86, .545), (.95, .555), (1.005, .52), (.99, .42), (.88, .02), (.84, .0)], 46), chocolate_mat('chocolate', '#662716', '#2e0e08', 1.0), 240, warp=pleat)
    m = lathe('mint', pillow(.80, .25, .70, 2.8, 44, 0, .8), mint('mint', ('#1fb866', '#077a43'), 6, .19, .8), 168, warp=fluted(6, .02, .8), uvk=1.1)
    export([bake([cup, m], 'post_1', 1024)], 'post_1')


def post_2():
    """Blue mint with a collar of snow and frost on its shoulders."""
    wob = wave_noise(3, 7, 3, 11)
    snow = cream_mat('snow', '#ffffff', '#b9dcf5', .5, .6)
    foot = lathe('foot', curve([(.6, .30), (.86, .30), (.965, .2), (.98, .08), (.93, .0)], 24), snow, 140,
                 warp=lambda P, th, t: stretch(P, 1 + .03 * wob(th)[None] * t[:, None] - .035 * t[:, None], 1 + .22 * wob(th + 1)[None]), uvk=.8)
    m = lathe('mint', pillow(1.0, .37, .50, 3.0, 56, 0, .84), mint('mint', (ICE, DEEP_ICE), 6, .19, 1.0, '#f7fbff'), 196, warp=fluted(6, .02))
    rim = scatter(m, 900, .020, 5, lambda p, n: abs(math.hypot(p[0], p[1]) - .80 + .06 * math.sin(3 * math.atan2(p[1], p[0]))) < .13 * random.Random(hash((round(p[0], 3), round(p[1], 3)))).random() ** 1.5 + .01 and p[2] > .6)
    grains = crystals('sugar', rim, .026, sugar_mat(), 6, limit=within)
    export([bake([foot, m], 'post_2', 1024, node='post'), grains], 'post_2')


def drips(seed, count, lengths, width=(.5, .9)):
    """How far a glaze runs down at each point round the edge (0..1 round): fingers of different lengths."""
    r = random.Random(seed)
    at = [((i + r.uniform(-.28, .28)) / count, r.uniform(*lengths), r.uniform(*width) / count / 2) for i in range(count)]

    def f(u):
        g = np.linspace(0, 1, 2000, endpoint=False)
        out = np.zeros_like(g)
        for c, l, w in at:
            d = np.abs((g - c + .5) % 1 - .5) / w
            out = np.maximum(out, l * np.sqrt(np.clip(1 - d ** 2, 0, 1)) ** .8)
        # Soften the corners between two fingers, the way thick icing pulls itself together.
        k = np.exp(-(np.arange(-40, 41) / 13) ** 2)
        out = np.convolve(np.concatenate([out[-40:], out, out[:40]]), k / k.sum(), 'valid')
        return np.interp(u, g, out, period=1)
    return f


def glaze(name, prof, mat, half, straight, n, reach, thick, rows=34, uvk=1.0):
    """A coat of icing poured over a stadium body: follows its profile as far as reach(u) and ends in a round bead."""
    prof = np.asarray(prof, float)
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))])
    tan = np.gradient(prof, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    nor = np.stack([-tan[:, 1], tan[:, 0]], 1)      # outwards for a profile listed from the top down

    def warp(P, th, t):
        N = P.shape[1]
        d = np.linalg.norm(np.diff(np.vstack([P[-1], P[-1][:1]]), axis=0), axis=1)
        u = np.concatenate([[0], np.cumsum(d)[:-1]]) / d.sum()
        R = reach(u)
        cy = P[0, :, 1]
        for j in range(N):
            s = np.sin(np.linspace(0, 1, len(P)) * math.pi / 2) * R[j]
            q = np.stack([np.interp(s, arc, prof[:, k]) for k in (0, 1)], 1)
            m = np.stack([np.interp(s, arc, nor[:, k]) for k in (0, 1)], 1)
            e = (R[j] - s) / (thick * 1.6)
            th_ = thick * np.sqrt(np.clip(1 - np.clip(1 - e, 0, 1) ** 2, 0, 1)) * (1 + .35 * np.exp(-((e - 1.4) / 1.2) ** 2)) - .0006
            q = q + m * th_[:, None]
            P[:, j, 0] = q[:, 0] * math.cos(th[j])
            P[:, j, 1] = cy[j] + q[:, 0] * math.sin(th[j])
            P[:, j, 2] = q[:, 1]
        return P
    flat = np.stack([np.linspace(0, arc[-1], rows), np.zeros(rows)], 1)
    return lathe(name, flat, mat, n, half, straight, warp=warp, uvk=uvk)


def top_height(prof, x, y, half):
    """Height of a stadium body's upper side at (x, y)."""
    d = math.hypot(x, max(0, abs(y) - half))
    k = int(np.argmax(prof[:, 0]))
    return float(np.interp(d, prof[:k + 1, 0], prof[:k + 1, 1]))


def slider_1():
    """Candy bar, long side along y (three: z): half 0.42 + round ends of radius 0.15. Sits on a wafer sledge."""
    half, r = .42, .15
    prof = curve([(0, .272), (.075, .272), (.128, .240), (.1440, .165), (.1440, .075), (.132, .030), (.10, .026)], 26)
    prof[:, 0] *= .1425 / prof[:, 0].max()

    def ripple(P, th, t):
        P[..., 2] += .0035 * np.sin(P[..., 1] * 44) * np.clip((P[..., 2] - .1) / .15, 0, 1)
        return P
    bar = lathe('bar', prof, chocolate_mat('chocolate', '#6e2a18', '#32100a', .2), 56, half, 60, warp=ripple, uvk=.8)
    run = drips(11, 17, (.05, .125))
    coat = glaze('glaze', prof, candy('glaze', '#ee1f4d', '#a3082f', .25, .01, .13), half, 84, 80,
                 lambda u: .150 + run(u) + .010 * np.sin(u * TAU * 7) + .006 * np.sin(u * TAU * 12 + 1), .0085, 28, 1.3)

    y = np.linspace(-half - .07, half + .07, 230)
    x = .088 * np.sin(y * 34) * np.clip((half + .13 - np.abs(y)) / .12, 0, 1)
    z = [top_height(prof, a, b, half) + .0105 for a, b in zip(x, y)]
    drizzle = tube('drizzle', np.stack([x, y, z], 1), .0082, candy('caramel', '#ffc93f', '#d98a12', .15, .01, .16), 10, .02, 1.0, 5)

    nuts = []
    rnd = random.Random(9)

    def nut(n, p):
        c = n.noise(n.obj(), 60, 4)
        n.put(p.inputs['Base Color'], n.mix(n.range(c, .35, .7), '#f6d9a4', '#c98a45'))
        n.put(p.inputs['Normal'], n.bump(c, .003))
    nm = material('nut', nut, Roughness=.55)
    for i in range(34):
        yy = rnd.uniform(-half - .05, half + .05)
        xx = rnd.uniform(-.085, .085)
        s = rnd.uniform(.012, .021)
        o = roundbox('nut', (s, s * rnd.uniform(.7, 1.1), s * .8), nm, 4, 3.2, uvk=.8)
        nuts.append(move(o, (xx, yy, top_height(prof, xx, yy, half) + .010 + s * .15), [rnd.uniform(0, 360) for _ in range(3)]))
    sled = lathe('sled', curve([(.06, .030), (.126, .030), (.139, .022), (.139, .006), (.130, .0), (.12, .0)], 18), biscuit_mat('wafer', .16, '#f4c880', '#c07a30'), 48, half, 30, uvk=.6)
    o = bake([sled, bar, coat, drizzle] + nuts, 'slider_1', 1536, ao=.12)
    export([o], 'slider_1')


def slider_2():
    """Ice pop on a little sledge of candy canes, long side along y: half 0.14 + round ends of radius 0.13."""
    half, r = .14, .13
    prof = curve([(0, .218), (.085, .218), (.123, .200), (.1310, .140), (.1310, .095), (.115, .064), (.05, .062), (0, .062)], 44)
    prof[:, 0] *= .1300 / prof[:, 0].max()

    def groove(P, th, t):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        for c in (-.048, .048):
            d = np.hypot(x - c, np.maximum(0, np.abs(y) - .125)) / .024
            P[..., 2] -= .024 * np.exp(-d ** 2.6) * (z > .13)
        return P

    def ice(n, p):
        o = n.obj()
        y = n.math('ADD', n.sep(o, 1), n.range(n.noise(o, 16, 3), .3, .7, -.016, .016))
        c = n.ramp(n.range(y, -.27, .27), [(0, '#ff2f63'), (.27, '#ff4f7d'), (.385, '#fff3ea'), (.58, '#fff8f2'), (.70, '#35b6f0'), (1, '#1390dd')])
        frost = n.range(n.noise(o, 95, 7, .75), .46, .78, smooth=True)
        up = n.range(n.sep(o, 2), .06, .2)
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', n.math('MULTIPLY', frost, up), .30), c, '#ffffff'))
        n.put(p.inputs['Roughness'], n.range(frost, 0, 1, .14, .46))
        h = n.math('ADD', n.math('MULTIPLY', frost, .5), n.noise(o, 20, 3))
        n.put(p.inputs['Normal'], n.bump(h, .003))
    pop = lathe('pop', prof, material('ice', ice, Coat_Weight=.7, Coat_Roughness=.12), 128, half, 44, warp=groove, uvk=1.2)

    def wood(n, p):
        o = n.vmath('MULTIPLY', n.obj(), (30, 2.4, 30))
        g = n.noise(o, 4, 4)
        n.put(p.inputs['Base Color'], n.mix(n.range(g, .3, .7), '#f3d19a', '#cf9a58'))
        n.put(p.inputs['Normal'], n.bump(g, .002))
    stick = roundbox('stick', (.060, .16, .022), material('stick', wood, Roughness=.6), 14, 4.0)
    stick = move(stick, (0, half + r - .015, .132))
    runners = []
    rail = cane('runner', 1, 22)
    for x in (-.082, .082):
        s = np.linspace(-1, 1, 70)
        pts = np.stack([np.full(70, x), s * .215, .0200 + .040 * np.clip((np.abs(s) - .72) / .28, 0, 1) ** 2], 1)
        runners.append(tube('runner', pts, .0195, rail, 20, .05, 1.0))
    o = bake([pop, stick] + runners, 'slider_2', 1024, ao=.1)
    export([o], 'slider_2')


def unit(a):
    return a / np.linalg.norm(a, axis=-1, keepdims=True)


def snowball():
    """The rolling snowballs of hole 31: origin in the middle, radius 24. Packed sugar snow that has picked up sweets on its way
    down, so that you can see it roll. Nothing sticks out more than 0.6 beyond what the ball hits."""
    R = .24
    V, F, UV = cube_grid(26)
    Q = np.tan(V * math.pi / 4)
    Q /= np.linalg.norm(Q, axis=1, keepdims=True)
    rng = np.random.default_rng(33)
    lump = np.zeros(len(Q))
    for c in unit(rng.normal(size=(46, 3))):         # pats of snow pressed on by the rolling
        lump += rng.uniform(.4, 1) * np.exp(-((1 - Q @ c) / rng.uniform(.03, .11)) ** 2)
    lump = np.tanh(lump * .9)
    parts = [finish_mesh('snow', Q * (R * (.955 + .042 * lump))[:, None], F, UV, UV, cream_mat('snow', '#ffffff', '#b9cff8', .3, .62))]
    cols = [('red', '#ff2f58', '#a80a2c'), ('blue', '#28a8ee', '#0b62ad'), ('yellow', '#ffc42e', '#d98400'), ('green', '#2fc860', '#0d7c35'), ('violet', '#a052f2', '#5a1fae')]
    mats = [candy(n, a, b, .4, .004, .16) for n, a, b in cols]
    v, f, uv = cube_grid(7)
    ball_ = np.tan(v * math.pi / 4)
    ball_ /= np.linalg.norm(ball_, axis=1, keepdims=True)
    n = 19
    i = np.arange(n) + .5
    z, a = 1 - 2 * i / n, i * math.pi * (1 + 5 ** .5)
    for k, c in enumerate(np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1)):
        c = unit(c + rng.normal(size=3) * .12)
        side = unit(np.cross(c, [.3, .5, .81]))
        up = np.cross(c, side)
        w = rng.uniform(.030, .040)
        # A sugar lentil lying half in the snow.
        P = (ball_[:, :1] * side + ball_[:, 1:2] * up) * w + ball_[:, 2:] * c * w * .5 + c * (R * 1.022 - w * .5)
        o = finish_mesh('lentil', P, f, uv, uv, mats[k % 5])
        parts.append(o)
    snow = parts[0]
    grains = crystals('sugar', scatter(snow, 620, .015, 5), .0062, sugar_mat(), 6, .35)
    export([bake(parts, 'snowball', 1024, ground=False, ao=.06), grains], 'snowball')


def tube_mouth():
    """Pipe mouth, lying on the turf: a twisted rope of liquorice (material `tint`), inner radius 0.19, round a dark drop."""
    R, a = .235, .045
    nu, nv, strands, turns = 288, 40, 3, 11
    phi = np.arange(nu) / nu * TAU
    psi = np.arange(nv) / nv * TAU
    PH, PS = np.meshgrid(phi, psi, indexing='ij')
    d, rho = .50, .52
    w = np.zeros_like(PH)
    for k in range(strands):
        q = PS - (k / strands + PH / TAU * turns / strands) * TAU
        s = 1 - (d * np.sin(q) / rho) ** 2
        w = np.maximum(w, np.where((s > 0), d * np.cos(q) + rho * np.sqrt(np.clip(s, 0, 1)), 0))
    w = w / w.max() * a
    rad = R + np.cos(PS) * w
    V = np.stack([rad * np.cos(PH), rad * np.sin(PH), .006 + np.sin(PS) * w * .92], -1).reshape(-1, 3)
    F, U0, U1 = [], [], []
    for i in range(nu):
        for j in range(nv):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            F.append([(x % nu) * nv + y % nv for x, y in q])
            c = i * 6 // nu
            for x, y in q:
                U0.append((x / nu * TAU * R, y / nv * TAU * a + c * .4))
                U1.append((x / nu, y / nv))
    rope = finish_mesh('rope', V, F, U0, U1, None)

    def licorice(n, p):
        o = n.obj()
        c = n.mix(n.range(n.noise(o, 24, 3), .3, .7), '#ffffff', '#f3ecee')
        n.put(p.inputs['Base Color'], n.mix(crease(n, .03, .3, .9), c, '#94808a'))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 60), .3, .7, .24, .4))
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 70, 4), .002))
    rope.data.materials.clear()
    rope.data.materials.append(material('tint', licorice, Coat_Weight=.8, Coat_Roughness=.12))

    def dark(n, p):
        o = n.obj()
        r = n.math('SQRT', n.math('ADD', n.math('POWER', n.sep(o, 0), 2), n.math('POWER', n.sep(o, 1), 2)))
        n.put(p.inputs['Base Color'], n.ramp(n.range(r, 0, .2), [(0, '#050104'), (.55, '#12040c'), (.86, '#2c0c1f'), (1, '#4a1a36')]))
    drop = lathe('dark', curve([(0, .003), (.15, .004), (.185, .008), (.205, .016)], 16), material('dark', dark, Roughness=.7), 72, uvk=.5)
    o = bake([rope, drop], 'tube_mouth', 1024, ao=.05)
    export([o], 'tube_mouth')


# ── Second course ───────────────────────────────────────────────────────────

RAINBOW = ['#f72b4e', '#ff8420', '#ffd22a', '#3ccb58', '#2ba6f7', '#9a4cf0']


def loft(name, P, ring_a, mat, cuts=1, uvk=1.0, closed=True):
    """Skin over a grid of points P (rows along, columns round). 'param' holds (ring_a per column, distance along)."""
    P = np.asarray(P, float)
    m, N = P.shape[:2]
    mid = P[m // 2]
    wide = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(mid, -1, 0) - mid, axis=1))])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P.mean(1), axis=0), axis=1))])
    ring_a = np.append(ring_a, ring_a[0])
    cut = np.minimum((along[:-1] / along[-1] * cuts).astype(int), cuts - 1)
    F, U0, U1 = [], [], []
    for i in range(m - 1):
        for j in range(N if closed else N - 1):
            k = (j + 1) % N
            F.append((i * N + j, i * N + k, (i + 1) * N + k, (i + 1) * N + j))
            for r, c in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)):
                U0.append(((wide[c] + cut[i] * wide[-1] * 1.5) * uvk, along[r] * uvk))
                U1.append((ring_a[c], along[r]))
    o = finish_mesh(name, P.reshape(-1, 3), F, U0, U1, mat)
    # Closed skins may be listed either way round; turn them to face outwards.
    if closed and signed_volume(o) < 0:
        o.data.flip_normals()
    return o


LOOP_R, LOOP_SIDE = 58, 14


def loop_across(th):
    """`across` in GolfPhysics.loopAt(loop, th, -14), in board units."""
    e = lambda k: np.clip(k, 0, 1) ** 2 * (3 - 2 * np.clip(k, 0, 1))
    return np.where(th < math.pi, -LOOP_SIDE + LOOP_SIDE * e((th - 1.2) / (math.pi - 1.2)), LOOP_SIDE * e((th - math.pi) / (math.pi - 1.2)))


def loop():
    """Loop-the-loop, radius 58, for a ball coming from -x: a rainbow sour belt held up by two candy canes and a bow.

    The belt's inner face follows loopAt() exactly. Towards the top its near edge (-y; three: +z) draws in, because
    the play camera looks down over that edge at a ball hanging under the belt."""
    rise = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    lead, n = 34.0, 138
    th = np.linspace(0, TAU, n)
    flat = np.linspace(-lead, 0, 13)[:-1]
    x = np.concatenate([flat, LOOP_R * np.sin(th), -flat[::-1]])
    z = np.concatenate([flat * 0, LOOP_R * (1 - np.cos(th)), flat * 0])
    y = np.concatenate([flat * 0 + LOOP_SIDE, -loop_across(th), flat * 0 - LOOP_SIDE])
    T = np.concatenate([flat * 0, th, flat * 0 + TAU])
    end = np.concatenate([flat + lead, th * 0 + 99, (flat + lead)[::-1]])         # distance to the belt's own end
    up = np.stack([-np.sin(T), np.cos(T)], 1)                                     # towards the middle of the loop
    top = rise(1.5 - np.abs(T - math.pi), 0, 1.35)
    foot = rise(np.minimum(T, TAU - T), .22, .95)
    tip = np.sqrt(np.clip(1 - (1 - np.clip(end / 9, 0, 1)) ** 2, .02, 1))
    far = 13.0 * tip
    near = (13.0 - 9.0 * top) * tip

    # Across the belt: ribbed face, a round sugared lip at each edge, smooth back.
    face = np.concatenate([np.linspace(-1, -.80, 9), np.linspace(-.80, .80, 31)[1:-1], np.linspace(.80, 1, 9)])
    back = np.linspace(1, -1, 15)[1:-1]
    lip = np.sqrt(np.clip(1 - ((np.abs(face) - .90) / .105) ** 2, 0, 1))
    rib = .32 * np.abs(np.sin((face + 1) / 2 * 6 / .80 * math.pi * .80)) * (np.abs(face) < .8)
    rows = []
    for i in range(len(x)):
        def at(a, h):
            d = np.where(a > 0, a * far[i], a * near[i])
            return np.stack([x[i] + up[i, 0] * h, y[i] + d, z[i] + up[i, 1] * h], 1)
        # The lip is lower on the near side at the top, so it does not hide the ball either.
        tall = np.where(face > 0, 3.0, 3.0 - 2.4 * top[i]) * foot[i]
        thick = 1.7 * tip[i]
        # The ribs just touch the ball's path; only flat on the turf does the belt lie a hair above it.
        inner = at(face, .45 * (1 - rise(min(T[i], TAU - T[i]), .05, .35)) + (rib - .32) * tip[i] + lip * tall - .3 * (np.abs(face) > .995))
        outer = at(back, -thick * (1 - np.abs(back) ** 8 * .6) - .5)
        rows.append(np.concatenate([inner, outer]))
    P = np.array(rows) * U
    ends = [np.repeat(P[k].mean(0)[None], P.shape[1], 0)[None] for k in (0, -1)]
    P = np.concatenate([ends[0], P, ends[1]])
    ring_a = np.concatenate([(face + 1) / 2, (back + 1) / 2])

    def sour(n_, p):
        uv = param(n_)
        o = n_.obj()
        a = n_.math('ADD', n_.sep(uv, 0), n_.range(n_.noise(o, 9, 2), .3, .7, -.006, .006))
        k = n_.range(a, .10, .90)
        c = None
        for i, col in enumerate(RAINBOW):
            c = n_.mix(0.0, col, col) if c is None else n_.mix(n_.range(k, i / 6 - .012, i / 6 + .012, smooth=True), c, col)
        edge = n_.range(n_.math('ABSOLUTE', n_.math('SUBTRACT', a, .5)), .395, .405, smooth=True)
        c = n_.mix(edge, c, '#ff8fbd')
        h1, c1 = facets(n_, o, 120)
        h2, c2 = facets(n_, o, 210)
        dust = n_.math('MULTIPLY', n_.range(n_.sep(c1, 1), .66, .84, smooth=True), n_.mix(edge, (.34, .34, .34, 1), (.7, .7, .7, 1)))
        c = n_.mix(n_.math('MULTIPLY', n_.sep(c2, 0), .14), c, '#ffffff')
        n_.put(p.inputs['Base Color'], n_.mix(dust, c, '#fffaf4'))
        n_.put(p.inputs['Roughness'], n_.range(n_.sep(c1, 2), 0, 1, .28, .62))
        n_.put(p.inputs['Normal'], n_.bump(n_.math('ADD', h1, n_.math('MULTIPLY', h2, .4)), .0032))
    belt = loft('belt', P, ring_a, material('sour', sour, Coat_Weight=.15, Coat_Roughness=.25), 5)

    # Two canes rise behind the belt, out of the blocks beside the lane, and hook over its top.
    red = cane('cane', 1, 5.0)
    canes = []
    for s in (-1, 1):
        c = curve([(57 * s, 41, -3), (58 * s, 42, 40), (57 * s, 41, 78), (44 * s, 33, 112), (24 * s, 19, 129), (7 * s, 9, 128), (1 * s, 6, 121.5)], 96, 4) * U
        canes.append(tube('cane', c, .043, red, 22, .02, .9, 3, (0, 1, 0)))
    satin = candy('bow', '#ff3f86', '#b80f4e', .25, .006, .2)
    bow = []
    # Bow: a folded strip each side, pinched at the knot, and two tails.
    t = np.linspace(0, 1, 44)
    for s in (-1, 1):
        bx = s * (3 + 29 * np.sin(t * math.pi) ** .85)
        bz = 10.5 * np.sin(t * TAU) * np.sin(t * math.pi) ** .35 + 7 * np.sin(t * math.pi)
        w = 3.2 + 6.0 * np.sin(t * math.pi) ** .8
        bow.append(strip('lobe', np.stack([bx, 0 * t, bz], 1), w, 1.1, satin))
        tx = s * (2 + 25 * t)
        tz = -3 - 13 * t ** 1.5 + 2.5 * np.sin(t * 7)
        bow.append(strip('tail', np.stack([tx, 6 + 6 * t, tz], 1), 3.0 + 3.6 * t, 1.0, satin))
    for o in bow:
        move(o, (0, .085, 1.285), (18, 0, 0))
    drop = move(lathe('gem', gumdrop_profile(.074, .084, 30, True), jelly_mat('gumdrop', '#ffdf5a', '#ffb114', .11), 48), (0, .035, 1.285), (38, 0, 0))

    lips = scatter(belt, 2500, .0076, 5, lambda p, nn: True)
    keep = []
    for p, nn in lips:
        i = np.abs(np.linalg.norm(P[1:-1, 25] - p, axis=1)).argmin()
        a = (p[1] / U - y[i])
        a = a / far[i] if a > 0 else a / near[i]
        if abs(a) > .82:
            keep.append((p, nn))
    grains = crystals('sugar', keep, .0068, sugar_mat(), 8, .3)
    more = crystals('sugar', scatter(drop, 480, .0042, 3), .0046, bpy.data.materials['sugar'], 4)
    o = bake([belt] + canes + bow + [drop], 'loop', 1280, ground=False, ao=.12)
    export([o, join([grains, more], 'sugar')], 'loop')


def strip(name, path_, width, thick, mat):
    """A flat ribbon along board-unit points, `width` measured along y, with rounded edges."""
    p = np.asarray(path_, float)
    d = np.gradient(p, axis=0)
    d[:, 1] = 0
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    nrm = np.stack([-d[:, 2], 0 * d[:, 0], d[:, 0]], 1)
    a = np.linspace(0, TAU, 20, endpoint=False)
    cx, cy = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .5, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .7
    w = np.broadcast_to(width, len(p))
    P = p[:, None] + cx[None, :, None] * w[:, None, None] * np.array([0, 1, 0]) + cy[None, :, None] * thick * nrm[:, None]
    P = np.concatenate([P[:1].mean(1, keepdims=True).repeat(20, 1), P, P[-1:].mean(1, keepdims=True).repeat(20, 1)]) * U
    return loft(name, P, a / TAU, mat, 2)


def signed_volume(o):
    me = o.data
    me.calc_loop_triangles()
    V = np.array([v.co for v in me.vertices])
    V = V - V.mean(0)
    T = np.array([t.vertices[:] for t in me.loop_triangles])
    return np.einsum('ij,ij->i', V[T[:, 0]], np.cross(V[T[:, 1]], V[T[:, 2]])).sum() / 6


def spring():
    """Jelly trampoline, radius 1.0 (0.26 high at r 34). Node `jelly` squashes, node `ring` stays put."""
    prof = curve([(0, .262), (.45, .268), (.62, .262), (.72, .225), (.785, .13), (.80, .03), (.79, .0)], 42)

    def mould(P, th, t):
        rr = np.linalg.norm(P[..., :2], axis=-1)
        k = np.clip((rr - .50) / .22, 0, 1) ** 1.5
        P[..., :2] *= (1 - .055 * k * (1 - star(9 * th)[None]) * 1.5)[..., None]
        # A shallow dish with one ripple, so it reads as something to bounce on.
        P[..., 2] += .016 * np.cos(rr / .50 * TAU) * np.exp(-(rr / .52) ** 6)
        return P

    def jelly(n, p):
        o = n.obj()
        x, y = n.sep(o, 0), n.sep(o, 1)
        r = n.math('SQRT', n.math('ADD', n.math('MULTIPLY', x, x), n.math('MULTIPLY', y, y)))
        rim = n.range(r, .42, .74, smooth=True)
        c = n.mix(rim, '#e2dade', '#ffffff')
        # Light gathers low in the flutes, and a target of thicker jelly marks the middle.
        c = n.mix(n.math('MULTIPLY', n.math('MULTIPLY', n.range(r, .30, .32, smooth=True), n.range(r, .42, .40, smooth=True)), .75), c, '#ffffff')
        c = n.mix(n.math('MULTIPLY', n.range(r, .16, .14, smooth=True), .75), c, '#ffffff')
        bub = n.range(n.voronoi(o, 15), .05, .10, 1, 0, smooth=True)
        c = n.mix(n.math('MULTIPLY', bub, .5), c, '#ffffff')
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .10), .5), c, '#c9bcc4'))
        n.put(p.inputs['Roughness'], .07)
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 5, 2), .012))
    j = lathe('jelly', prof, material('tint', jelly, **GLAZE), 144, warp=mould)

    base = lathe('biscuit', curve([(.70, .06), (.93, .06), (.985, .045), (1.0, .02), (.985, .0), (.95, .0)], 18), biscuit_mat('biscuit', .7), 112, uvk=.7)
    white = cream_mat('cream', '#fffaf0', '#ffd2b4', .4)
    parts, rnd, n = [base], random.Random(6), 24
    for i in range(n):
        a = i / n * TAU
        s = blob('shell', .098, .135 * rnd.uniform(.95, 1.05), white, 6, .30, .30, 28, 9)
        parts.append(move(s, (math.cos(a) * .865, math.sin(a) * .865, .045), (0, 0, rnd.uniform(0, 360))))
    cols = ['#ff3d6e', '#ffc21f', '#2aa7ff', '#24c26a', '#a24dff']

    def hundreds(n, p):
        pick = n.sep(n.add('ShaderNodeTexVoronoi', Vector=n.obj(), Scale=11).outputs['Color'], 0)
        c = cols[0]
        for i, col in enumerate(cols[1:]):
            c = n.mix(n.math('GREATER_THAN', pick, .25 + .125 * i), c, col)
        n.put(p.inputs['Base Color'], c)
        n.put(p.inputs['Roughness'], .2)
    sprinkle = material('sprinkle', hundreds, **GLAZE)
    for i in range(40):
        a, r = rnd.uniform(0, TAU), rnd.uniform(.83, .90)
        s = lathe('sprinkle', pillow(.011, .030, 0, 2.0, 9), sprinkle, 10, uvk=.6)
        parts.append(move(s, (math.cos(a) * r, math.sin(a) * r, .150), (90, 0, rnd.uniform(0, 360))))
    ring_ = bake(parts, 'spring', 1024, node='ring', tex='spring_ring')
    j = bake([j], 'spring', 1024, node='jelly', tex='spring_jelly')
    export([j, ring_], 'spring')


def disc():
    """Spinning lollipop, radius 1.0 across; its height profile is real size, because the game scales x and z only.
    Five raspberry arms and one yellow one with a sugar star: the odd one out shows how fast it turns."""
    edge = .03
    rho = np.concatenate([np.linspace(0, 1 - edge, 34), 1 - edge * (1 - np.sin(np.linspace(0, math.pi / 2, 10)[1:])) ** 1.0])
    h = (.6 + 2.4 * (1 - rho ** 2)) * U
    k = np.clip((1 - rho) / edge, 0, 1)
    h = h * np.sqrt(np.clip(1 - (1 - k) ** 2, 0, 1))
    prof = np.concatenate([np.stack([rho, h], 1), [(1.0, -.02), (.995, -.03)]])

    def swirl(n, p):
        o = n.obj()
        x, y = n.sep(o, 0), n.sep(o, 1)
        r = n.math('SQRT', n.math('ADD', n.math('MULTIPLY', x, x), n.math('MULTIPLY', y, y)))
        a = n.math('DIVIDE', n.math('ARCTAN2', y, x), TAU)
        turn = n.math('ADD', a, n.math('MULTIPLY', n.math('POWER', r, .85), .62))
        turn = n.math('ADD', turn, n.range(n.noise(o, 2.2, 0), .3, .7, -.008, .008))
        ph = n.math('MULTIPLY', turn, 6)
        soft = n.math('DIVIDE', .008, n.math('MAXIMUM', r, .10))
        soft = n.math('MULTIPLY', soft, .45)  # edges about two texels wide: any softer looks like a small texture
        arm = band(n, ph, .5, .50, soft)
        pin = band(n, ph, .98, .07, soft)
        core = band(n, ph, .5, .28, .14)
        odd = n.math('MULTIPLY', n.math('LESS_THAN', n.math('FRACT', n.math('ADD', turn, 4)), 1 / 6), 1.0)
        red = n.mix(n.math('MULTIPLY', core, .5), '#f0245c', '#b80d42')
        gold = n.mix(n.math('MULTIPLY', core, .4), '#ffd21f', '#ff9d12')
        c = n.mix(n.range(n.noise(o, 5), .3, .7), CREAM, '#ffeeda')
        c = n.mix(pin, c, '#ff7fb0')
        c = n.mix(arm, c, n.mix(odd, red, gold))
        rim = n.range(r, .945, .950, smooth=True)
        c = n.mix(rim, c, '#fff4e4')
        beads = n.math('MULTIPLY', band(n, n.math('MULTIPLY', a, 48), .5, .5, .05), rim)
        c = n.mix(beads, c, '#ff5c93')
        hub = n.range(r, .105, .100, smooth=True)
        c = n.mix(hub, c, '#fff4e4')
        n.put(p.inputs['Base Color'], c)
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 20), .3, .7, .08, .18))
        ring_ = n.math('MULTIPLY', n.range(r, .066, .072, smooth=True), n.range(r, .092, .086, smooth=True))
        c = n.mix(ring_, c, '#f0245c')
        n.put(p.inputs['Base Color'], c)
        arm = n.math('MULTIPLY', arm, n.math('SUBTRACT', 1, hub))
        groove = n.math('MULTIPLY', n.range(r, .925, .940, smooth=True), n.range(r, .960, .945, smooth=True))
        hh = n.math('ADD', n.math('ADD', n.math('MULTIPLY', arm, .5), n.math('MULTIPLY', n.noise(o, 6, 3), 1.0)), n.math('MULTIPLY', groove, -.8))
        n.put(p.inputs['Normal'], n.bump(hh, .006))
    o = lathe('disc', prof, material('swirl', swirl, **GLAZE), 160, uvk=1.0)
    export([bake([o], 'disc', 2048, ground=False, ao=.03)], 'disc')


def gate_bar(name, x0, x1, thick, z0, z1, mat, e=6.0, n=14, uvk=1.0, long=1, sec=None):
    """A rounded block between two heights (board units), split along its length so the ends keep their curve."""
    L, H = x1 - x0, z1 - z0
    r = min(thick, H) / 2
    a = np.linspace(0, TAU, 4 * n, endpoint=False)
    f = lambda v: np.sign(v) * np.abs(v) ** (2 / e)
    if sec is None:
        sec = np.stack([f(np.cos(a)) * thick / 2, f(np.sin(a)) * H / 2], 1)
    else:
        sec = np.asarray(sec) - (0, (z0 + z1) / 2)
        a = np.linspace(0, TAU, len(sec), endpoint=False)
    cap = np.linspace(0, math.pi / 2, 7)
    s = np.concatenate([[(x0 + r * .35 * (1 - math.sin(c)), .0 + math.sin(c) ** .6 if c else 0.0) for c in cap], [(v, 1.0) for v in np.linspace(x0 + r * .35, x1 - r * .35, 24 * long)[1:-1]],
                        [(x1 - r * .35 * (1 - math.sin(c)), math.sin(c) ** .6 if c else 0.0) for c in cap[::-1]]])
    inset = lambda k: 1 - (1 - k) * .30 if k else 0.0
    P = np.array([[(sx, sec[j, 0] * inset(k), (z0 + z1) / 2 + sec[j, 1] * inset(k)) for j in range(len(sec))] for sx, k in s]) * U
    return loft(name, P, a / TAU, mat, 2, uvk)


def roof(half, z0, shoulder, crest, top, n=60, r=1.3):
    """Cross-section (y, z) of a gate: upright sides to the shoulder, then a slope up to a narrow crest.
    The play camera looks along a gate from above, so a flat top would look the same up or down. With slopes the
    colour shows on both sides of the crest when it stands; sunk, they lie deep in the dark well."""
    P = np.array([(half, z0), (half, shoulder), (crest, top), (-crest, top), (-half, shoulder), (-half, z0)], float)
    out = []
    for k in range(6):
        a, b, c = P[k - 1], P[k], P[(k + 1) % 6]
        p, q = b + unit2(a - b) * r, b + unit2(c - b) * r
        out += [(1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q for t in np.linspace(0, 1, 6)]
    out = np.array(out + [out[0]])
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))])
    g = np.linspace(0, d[-1], n, endpoint=False)
    return np.stack([np.interp(g, d, out[:, 0]), np.interp(g, d, out[:, 1])], 1)


def unit2(v):
    return v / np.linalg.norm(v)


def crest(mat, r=2.9):
    """The glossy rope along the top edge, up to height 22."""
    x = np.linspace(-49.7, 49.7, 60)
    return tube('crest', np.stack([x, 0 * x, 0 * x + 21.95 - r], 1) * U, r * U, mat, 18, .02, 1.0, 2)


def gate_0():
    """Candy-cane portcullis in lemon and white, with a blue rope along the top: the rails here are red and white."""
    gold, amber = '#ffc814', '#f59a00'

    def beam(n, p):
        o = n.obj()
        ph = n.math('ADD', n.math('MULTIPLY', n.sep(o, 0), 7.0), n.math('MULTIPLY', n.math('SUBTRACT', n.math('ABSOLUTE', n.sep(o, 1)), n.sep(o, 2)), 3.0))
        ph = n.math('ADD', ph, n.range(n.noise(o, 12, 1), .3, .7, -.03, .03))
        m = band(n, ph, .5, .58, .02)
        core = n.math('MULTIPLY', band(n, ph, .5, .32, .16), .45)
        n.put(p.inputs['Base Color'], n.mix(m, '#fffaf0', n.mix(core, gold, amber)))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 40), .3, .7, .12, .24))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', m, .5), n.noise(o, 24, 3)), .0018))
    top = gate_bar('top', -50, 50, 16, 4, 18.6, material('beam', beam, **GLAZE), uvk=1.2, long=2, sec=roof(8, 4, 10, 2.4, 18.6))
    foot = gate_bar('foot', -49.5, 49.5, 10, -26, -18, candy('foot', gold, amber, .2, .004), 4, 6, .5)
    white = cream_mat('icing', '#fffaf0', '#ffd9a0', .15)
    stick = cane('stick', 1, 9.0, (gold, amber))
    parts = [top, foot, crest(candy('crest', '#1f9df2', '#0a5fc4', .2, .003, .08))]
    for i in range(9):
        x = -43 + 10.75 * i
        o = lathe('stick', [(4.3 * U, z * U) for z in np.linspace(7, -22, 30)], stick, 24, uv='strip', uvk=.9)
        if i % 2:
            move(o, rot=(0, 0, 137))
        parts.append(move(o, (x * U, 0, 0)))
        ic = lathe('icing', curve([(4.0 * U, .052), (5.9 * U, .048), (6.2 * U, .030), (5.2 * U, .014), (4.0 * U, .010)], 12), white, 28, warp=fluted(7, .10, .062), uvk=.8)
        parts.append(move(ic, (x * U, 0, 0)))
    export([bake(parts, 'gate_0', 1024, ground=False, ao=.06)], 'gate_0')


def gate_1():
    """Wafer door in a strawberry coat with a white rope along the top: everything round it here is brown."""
    def wafer(n, p):
        o = n.obj()
        x, z = n.sep(o, 0), n.sep(o, 2)
        crumb = n.noise(o, 70, 7, .65)
        lines = n.math('MAXIMUM', *[n.range(n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('ADD', n.math('MULTIPLY', v, 11.0), 20.3)), .5)), .34, .44, smooth=True) for v in (x, z)])
        c = n.mix(n.range(crumb, .3, .7), '#e2a04c', '#fbd593')
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', n.math('SUBTRACT', 1, lines), .45), c, '#b56a24'))
        n.put(p.inputs['Roughness'], n.range(crumb, .3, .7, .75, .6))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', lines, 1.0), n.math('MULTIPLY', crumb, .3)), .010))
    w = material('wafer', wafer)
    fill = cream_mat('filling', '#fff3df', '#f0b888', .15)
    coat = candy('strawberry', '#ff4f95', '#d81f68', .22, .005, .12)
    parts = []
    for y in (-5.4, 5.4):
        parts.append(move(gate_bar('leaf', -50, 50, 3.9, -26, 9, w, 14, 10, 1.0), (0, y * U, 0)))
    parts.append(gate_bar('filling', -49.2, 49.2, 8.4, -25.5, 8.6, fill, 8, 6, .5))
    parts.append(gate_bar('middle', -49.8, 49.8, 3.0, -26, 8.8, w, 10, 5, .4))
    # The dip: a hood over the sloping top whose hem runs down each side in drips.
    n = 150
    xs = np.linspace(-50, 50, n)
    run = drips(21, 11, (2.5, 6.5), (.6, .95))
    hem = [np.maximum(run((xs + 50) / 100 * .82 + .05 + k * .43) + .5 * np.sin(xs * .2 + k), .9) for k in (0, 1)]
    half = curve([(0, 18.6), (2.6, 18.6), (7.95, 10.4), (7.95, 8)], 17)
    rows = []
    for i in range(n):
        e = min(1, min(i, n - 1 - i) / 5)
        k = .985 + .015 * math.sqrt(1 - (1 - e) ** 2)
        sides = []
        for side in (0, 1):
            d, t = hem[side][i], np.linspace(0, 1, 13)[1:]
            out = np.concatenate([half, np.stack([7.95 - .5 * t ** 6, 8 - d * t], 1)])
            u = np.linspace(1, 0, 5)
            back = np.concatenate([np.stack([0 * u + 6.9, 8 - (d - .5) * u], 1), [(3.4, 8)]])
            sides.append((out, back))
        flip = np.array([-1, 1])
        ring = np.concatenate([(sides[0][0] * flip)[::-1], sides[1][0][1:], sides[1][1], (sides[0][1] * flip)[::-1]])
        rows.append(np.column_stack([np.full(len(ring), xs[i]), ring[:, 0] * k, ring[:, 1]]))
    P = np.array(rows)
    P = np.concatenate([P[:1].mean(1, keepdims=True).repeat(P.shape[1], 1), P, P[-1:].mean(1, keepdims=True).repeat(P.shape[1], 1)]) * U
    parts.append(loft('hood', P, np.linspace(0, 1, P.shape[1], endpoint=False), coat, 2, 1.1))
    parts.append(crest(candy('crest', '#fffaf0', '#ffe2b8', .2, .003, .1)))
    export([bake(parts, 'gate_1', 1024, ground=False, ao=.06)], 'gate_1')


def gate_2():
    """Tangerine sugar-glass door with a ridge of snow: the rails here are ice blue and white."""
    def glass(n, p):
        o = n.obj()
        c = n.ramp(n.range(n.sep(o, 2), -.20, .19), [(0, '#c93a06'), (.5, '#f5650c'), (.8, '#ff8a1c'), (1, '#ffab3d')])
        # Cracks and clouds frozen inside.
        w = n.vmath('ADD', o, n.vmath('MULTIPLY', n.noise(o, 9, 3, color=True), (.10, .10, .10)))
        crack = n.range(n.voronoi(w, 7.5, 'DISTANCE_TO_EDGE'), .0, .030, 1, 0, smooth=True)
        cloud = n.range(n.noise(o, 13, 5, .6), .52, .75, smooth=True)
        c = n.mix(n.math('MULTIPLY', crack, .5), c, '#fff0c8')
        c = n.mix(n.math('MULTIPLY', cloud, .25), c, '#ffd9a0')
        n.put(p.inputs['Base Color'], c)
        n.put(p.inputs['Roughness'], n.range(cloud, 0, 1, .06, .30))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', crack, .5), n.noise(o, 16, 2)), .004))
    g = material('glass', glass, **GLAZE)
    snow = cream_mat('snow', '#ffffff', '#cfe4fb', .22, .6)
    parts = [gate_bar('pane', -49.5, 49.5, 13, -26, 18, g, sec=roof(6.6, -26, 9.4, 2.2, 18, 48))]
    for i in range(5):       # facetted uprights
        x = -50 + 22.6 * i
        parts.append(gate_bar('post', x, x + 9.6, 16, -26, 18.9, g, uvk=.8, sec=roof(7.95, -26, 10.4, 2.4, 18.9, 40)))
    n, q = 170, 28
    xs = np.linspace(-50, 50, n)
    run = drips(33, 13, (.6, 2.0), (.7, 1.0))
    lump = wave_noise(12, 7, 3, 12)
    t = np.arange(q) / q * TAU
    rows = []
    for i in range(n):
        u = (xs[i] + 50) / 100
        e = min(1, min(i, n - 1 - i) / 6)
        k = .8 + .2 * math.sqrt(1 - (1 - e) ** 2)
        wide = [2.6 + .5 * float(run(np.array([u * .8 + .1 + m * .45]))[0]) for m in (0, 1)]
        high = min(21.95, 21.3 + .45 * float(lump(np.array([u * 5.2]))[0]))
        yy = np.cos(t) * np.where(np.cos(t) < 0, *wide) * k
        zz = np.where(np.sin(t) >= 0, 17.2 + (high - 17.2) * np.abs(np.sin(t)) ** .8 * k, 17.2 - 2.2 * np.abs(np.sin(t)))
        rows.append(np.column_stack([np.full(q, xs[i]), yy, zz]))
    P = np.array(rows)
    P = np.concatenate([P[:1].mean(1, keepdims=True).repeat(q, 1), P, P[-1:].mean(1, keepdims=True).repeat(q, 1)]) * U
    cap = loft('cap', P, np.linspace(0, 1, q, endpoint=False), snow, 2, 1.1)
    parts.append(cap)

    def inside(B):
        B[:, 1] = np.clip(B[:, 1], -.0798, .0798)
        B[:, 2] = np.minimum(B[:, 2], .2198)
        B[:, 0] = np.clip(B[:, 0], -.5, .5)
        return B
    grains = crystals('sugar', scatter(cap, 600, .0075, 4, lambda p, nn: nn[2] > .2), .0058, sugar_mat(), 5, .3, inside)
    export([bake(parts, 'gate_2', 1024, ground=False, ao=.06, node='gate'), grains], 'gate_2')


PIECES = {
    'ball': ball, 'putter': putter, 'flag': flag, 'mill_hub': mill_hub,
    'mill_arm_116': lambda: mill_arm(116, 14, 28, 'mill_arm_116'),
    'mill_arm_155': lambda: mill_arm(155, 14, 24, 'mill_arm_155', ICE),
    'mill_arm_54': lambda: mill_arm(54, 13, 14, 'mill_arm_54', ICE),
    'bumper': bumper, 'post_0': post_0, 'post_1': post_1, 'post_2': post_2,
    'slider_1': slider_1, 'slider_2': slider_2, 'snowball': snowball, 'tube_mouth': tube_mouth,
    'loop': loop, 'spring': spring, 'disc': disc, 'gate_0': gate_0, 'gate_1': gate_1, 'gate_2': gate_2,
}


# ── Looking at the exported files ───────────────────────────────────────────

def load(name, loc=(0, 0, 0), turn=0.0, scale=1.0, tint=None, sugar=.3, rot=None, stripe=None):
    """A piece from its GLB, placed in board units (z in board units too), recoloured the way the game would."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, 'pieces', f'{name}.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    root = link(bpy.data.objects.new(name, None))
    for o in new:
        if o.parent is None:
            o.parent = root
    root.location = to3(*loc)
    root.rotation_euler = rot or (0, 0, -math.radians(turn))
    root.scale = (scale,) * 3
    for o in new:
        for slot in o.material_slots:
            base = slot.material.name.split('.')[0]
            c = {'tint': tint, 'stripe': stripe, 'sugar': tint and mixed(tint, sugar)}.get(base)
            if c:
                n = Nodes(slot.material.node_tree)
                p = next(x for x in slot.material.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
                s = p.inputs['Base Color']
                src = s.links[0].from_socket if s.links else None
                if base == 'stripe' and src.node.type != 'TEX_IMAGE':
                    src = next(x for x in slot.material.node_tree.nodes if x.type == 'TEX_IMAGE' and x.image.colorspace_settings.name == 'sRGB').outputs[0]
                n.put(s, n.mix(1.0, src, c, 'MULTIPLY') if src else c)
    return root, new


def mixed(hex_, k):
    """A colour k of the way to white, as '#rrggbb'."""
    c = [int(hex_.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)]
    return '#' + ''.join(f'{int(v + (255 - v) * k):02x}' for v in c)


TURF = [('#35b85c', '#2a9d4b'), ('#5cc9a7', '#49b190'), ('#4f7cec', '#3f69d6')]


def stage(world=0, samples=128, wide=1.9, middle=(0, 0)):
    s = reset(samples)
    a, b = TURF[world]

    def turf(n, p):
        o = n.obj()
        f = n.noise(n.vmath('MULTIPLY', o, (1, 1, .2)), 90, 6, .7)
        n.put(p.inputs['Base Color'], n.mix(n.range(f, .3, .7), b, a))
        n.put(p.inputs['Normal'], n.bump(f, .02))
    pad = lathe('pad', curve([(0, 0), (wide - .1, 0), (wide, -.02), (wide + .03, -.1), (wide, -.3)], 30), material('floor', turf, Roughness=.9, Sheen_Weight=.4), 160)
    pad.location = (*middle, 0)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -.3))
    bpy.context.object.data.materials.append(material('table', Base_Color=['#ff9dc4', '#f0b566', '#e9ecfb'][world], Roughness=.55))
    studio()
    return s


def mill(x, y, hub, length, arms, turn=0.0, h=None):
    load('mill_hub', (x, y), turn, hub / 100)
    for i in range(arms):
        load(f'mill_arm_{length}', (x, y), turn + i * 360 / arms)


def pennant(x, y, z=-24):
    """The flag with its cloth waving, as the game will show it."""
    _, new = load('flag', (x, y, z))
    for o in new:
        if o.name.startswith('cloth'):
            for v in o.data.vertices:
                k = max(0, v.co.x - .03) / .46
                v.co.y += (.055 * math.sin(k * 6.5 + .6) - .03) * k ** .8
                v.co.z -= .03 * k * k


def show(name):
    if name == 'ball':
        stage(0, 160)
        load('ball', (0, 0, 9), rot=(.5, .3, .2))
        load('ball', (24, -9, 9), rot=(1.6, .8, 2.0), tint='#ffc21f', stripe='#ffffff')
        load('ball', (-23, -12, 9), rot=(2.6, -.5, 1.0), tint='#2aa7ff', stripe='#ffffff')
        camera((-.05, -.62, .42), (.0, .05, .075), 60, 5.6)
        render('pieces_ball.png', 1500, 900)
    elif name == 'mill':
        stage(0)
        mill(0, 0, 28, 116, 4, 24)
        load('ball', (52, 66, 9), rot=(.5, .3, .2))
        camera((-.35, -3.1, 2.0), (.0, -.02, .10), 50)
        render('pieces_mill.png', 1600, 900)
    elif name == 'hub':
        stage(0, 160)
        mill(0, 0, 28, 116, 4, 24)
        camera((-.12, -1.12, .74), (.0, .0, .20), 55, 9)
        render('pieces_hub.png', 1500, 1000)
    elif name == 'putter':
        stage(0)
        load('putter', (-10, 0, 9))
        load('ball', (0, 0, 9), rot=(.5, .3, .2))
        camera((.6, -1.7, .95), (-.24, 0, .50), 42)
        render('pieces_putter.png', 1100, 1300)
    elif name == 'putter_head':
        stage(0, 160)
        load('putter', (-10, 0, 9))
        load('ball', (0, 0, 9), rot=(.5, .3, .2))
        camera((.42, -.55, .38), (-.10, 0, .10), 50, 8)
        render('pieces_putter_head.png', 1500, 900)
    elif name == 'behind':
        stage(0)
        load('putter', (-13, 0, 9))
        load('ball', (0, 0, 9), rot=(.5, .3, .2))
        camera((-2.4, .0, 1.35), (.6, 0, .0), 45)
        render('pieces_behind.png', 1500, 900)
    elif name == 'flag':
        stage(0)
        pennant(0, 0, 0)
        load('ball', (22, 24, 9), rot=(.5, .3, .2))
        camera((.25, -2.1, 1.1), (.16, 0, .68), 50)
        render('pieces_flag.png', 1000, 1200)
    elif name == 'flag_close':
        stage(0, 160)
        pennant(0, 0, 0)
        camera((.20, -.95, 1.12), (.19, 0, 1.10), 50, 8)
        render('pieces_flag_close.png', 1500, 1100)
    elif name == 'bumper':
        stage(0, 160)
        for (x, y, r), c in zip([(-62, 0, 30), (4, -22, 30), (66, 4, 30), (-22, 50, 17), (36, 48, 25)], ['#ff3d6e', '#ffc21f', '#24c26a', '#a24dff', '#ff7a1f']):
            load('bumper', (x, y), x * 3, r / 100, tint=c)
        load('ball', (6, 34, 9), rot=(.5, .3, .2))
        camera((-.1, -2.3, 1.35), (.02, -.02, .12), 50, 11)
        render('pieces_bumper.png', 1600, 900)
    elif name == 'posts':
        stage(1, 128)
        load('post_0', (-50, 0), 0, .2)
        load('post_1', (0, 0), 0, .2)
        load('post_2', (50, 0), 0, .2)
        load('ball', (24, 26, 9), rot=(.5, .3, .2))
        camera((-.05, -1.7, 1.0), (.0, .0, .05), 50, 11)
        render('pieces_posts.png', 1600, 800)
    elif name == 'sliders':
        stage(1, 128)
        load('slider_1', (-22, 0), 62)
        load('slider_2', (52, 22), 50)
        load('ball', (12, 40, 9), rot=(.5, .3, .2))
        camera((.0, -1.95, 1.25), (.06, -.04, .07), 50, 11)
        render('pieces_sliders.png', 1600, 900)
    elif name == 'snowball':
        stage(2, 96)
        load('snowball', (-30, 0, 24))
        load('snowball', (32, 6, 18), rot=(1.2, .6, .2), scale=.75)
        load('ball', (4, 40, 9), rot=(.5, .3, .2))
        camera((.0, -1.55, .95), (.0, -.02, .16), 50, 11)
        render('pieces_snowball.png', 1200, 700)
    elif name == 'frost':
        stage(2, 128)
        mill(-40, -30, 24, 155, 3, 40)
        mill(110, 52, 14, 54, 2, -20)
        load('post_2', (62, -48), 0, .2)
        load('slider_2', (0, 58), 62)
        load('bumper', (118, -20), 0, .17, tint='#ff3d6e')
        load('ball', (36, 78, 9), rot=(.5, .3, .2))
        camera((.1, -3.3, 2.3), (.12, -.02, .05), 46)
        render('pieces_frost.png', 1600, 900)
    elif name.startswith('loop'):
        # The ball in seven places round the loop, from the play camera; 'loop_north' looks from the other side.
        stage(0, 128, 2.6)
        slab = candy('block', RED, DEEP_RED, .5, .004)
        for s_ in (-1, 1):
            bpy.ops.mesh.primitive_cube_add(size=1, location=(0, s_ * .62, .07))
            bpy.context.object.scale = (1.36, .56, .14)
            bpy.context.object.data.materials.append(slab)
        load('loop')
        for t in np.array([-.45, .35, .8, 1.3, 1.8, 2.3, 2.75, math.pi, 3.55, 4.1, 4.9, 5.6]):
            if name == 'loop_top' and not 2.2 < t < 4.0:
                continue
            a = max(0, t)
            c = np.array([LOOP_R * math.sin(a) - (60 if t < 0 else 0), float(loop_across(np.array(a))), LOOP_R * (1 - math.cos(a))])
            c += 9 * np.array([-math.sin(a), 0, math.cos(a)])
            load('ball', tuple(c), rot=(a, a * 2, .2))
        if name == 'loop':
            camera((0, -3.9, 3.75), (0, .05, .58), 62)
        elif name == 'loop_top':
            camera((.1, -1.9, 2.3), (0, .05, 1.10), 60)
        elif name == 'loop_side':
            camera((-2.9, -1.9, 1.5), (0, .0, .58), 50)
        else:
            camera((1.6, 3.4, 2.7), (0, .0, .58), 55)
        render(f'pieces_{name}.png', 1400, 1100)
    elif name == 'spring':
        stage(0, 128)
        load('spring', (-40, 0), 0, .34, tint='#24c26a')
        load('spring', (42, 6), 0, .34, tint='#ff3d6e')
        load('bumper', (0, -52), 0, .25, tint='#ffc21f')
        load('ball', (2, 34, 9), rot=(.5, .3, .2))
        camera((0, -1.7, 1.25), (0, -.0, .03), 50, 11)
        render('pieces_spring.png', 1600, 900)
    elif name == 'disc':
        stage(1, 128, 2.2)
        root, _ = load('disc')
        root.scale = (1.32, 1.32, 1)
        load('ball', (70, 40, 11), rot=(.5, .3, .2))
        camera((0, -3.3, 2.7), (0, -.05, 0), 52)
        render('pieces_disc.png', 1600, 1000)
    elif name == 'gates':
        # Each gate standing and sunk in its well, between blocks in the colours of its world, seen as in play.
        reset(40)
        studio()

        def box(x0, x1, y0, y1, z0, z1, mat):
            bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2 * U, (y0 + y1) / 2 * U, (z0 + z1) / 2 * U))
            bpy.context.object.scale = ((x1 - x0) * U, (y1 - y0) * U, (z1 - z0) * U)
            bpy.context.object.data.materials.append(mat)
        dark = material('well', Base_Color='#2a1410', Roughness=.9)
        rails = [(RED, '#fff3e2'), ('#56260e', '#b0693a'), ('#22b2ea', '#f6fbff')]
        for i in range(6):
            x, w = -150 + 60 * i, i // 2

            def stripes(n, p, w=w):
                o = n.obj()
                m = band(n, n.math('MULTIPLY', n.math('ADD', n.sep(o, 0), n.sep(o, 1)), 2.2), .5, .5, .02)
                n.put(p.inputs['Base Color'], n.mix(m, *rails[w]))
            turf = material(f'turf{w}', Base_Color=TURF[w][0], Roughness=.9)
            for a, b in ((x - 30, x - 9), (x + 9, x + 30)):
                box(a, b, -110, 110, -54, 0, turf)
            box(x - 9, x + 9, -110, 110, -60, -54, dark)
            for a, b in ((-110, -50), (50, 110)):
                box(x - 13, x + 13, a, b, -54, 26, material(f'rail{w}', stripes, Roughness=.2))
            load(f'gate_{w}', (x, 0, -24 * (i % 2)), 90)
        load('ball', (-122, 20, 9), rot=(.5, .3, .2))
        camera((0, -3.6, 2.9), (0, -.02, 0), 48)
        render('pieces_gates.png', 1280, 640)
    elif name == 'tubes':
        stage(1, 128)
        for x, c in ((-66, '#ff3d6e'), (0, '#ffc21f'), (66, '#a24dff')):
            load('tube_mouth', (x, 0), 0, tint=c)
        load('ball', (33, 26, 9), rot=(.5, .3, .2))
        camera((.0, -1.5, 1.1), (.0, .0, .0), 50, 11)
        render('pieces_tubes.png', 1600, 800)
    elif name == 'sheet':
        stage(0, 160, 3.0, (.35, .15))
        mill(-120, -80, 28, 116, 4, 20)
        pennant(60, -90, 0)
        load('putter', (-10 - 60, 95, 9), -18)
        load('ball', (-59, 98, 9), rot=(.5, .3, .2))
        load('ball', (-20, 118, 9), rot=(1.6, .8, 2.0), tint='#ffc21f', stripe='#ffffff')
        for (x, y, r), c in zip([(150, -120, 30), (212, -90, 30), (170, -55, 25)], ['#ff3d6e', '#ffc21f', '#a24dff']):
            load('bumper', (x, y), x, r / 100, tint=c)
        for i in range(3):
            load(f'post_{i}', (105 + 52 * i, 10), 0, .2)
        load('slider_1', (110, 78), 78)
        load('slider_2', (205, 72), 60)
        load('tube_mouth', (22, 60), tint='#ff3d6e')
        mill(150, 142, 14, 54, 2, 10)
        camera((.25, -6.3, 4.4), (.25, .10, .18), 54)
        render('pieces_sheet.png', 2000, 1200)


SCENES = ['ball', 'mill', 'hub', 'putter', 'putter_head', 'behind', 'flag', 'flag_close', 'bumper', 'posts', 'sliders', 'snowball', 'frost', 'tubes', 'loop', 'loop_top', 'loop_side', 'spring', 'disc', 'gates', 'sheet']


def loop_gap(V):
    """How far the nearest point of the model is from the ball's path under it, at worst; and is the way in clear?"""
    th = np.linspace(0, TAU, 90)
    C = np.stack([LOOP_R * np.sin(th), -loop_across(th), LOOP_R * (1 - np.cos(th))], 1)
    B = C + BALL_R / U * np.stack([-np.sin(th), 0 * th, np.cos(th)], 1)
    d = np.array([np.linalg.norm(V - b, axis=1).min() for b in B])       # room for the ball: should be its radius
    low = V[(np.abs(V[:, 1]) < 30) & (np.abs(V[:, 0]) < 45) & (V[:, 2] > 1.5) & (V[:, 2] < 18)]
    on = np.abs(np.hypot(low[:, 0], low[:, 2] - LOOP_R) - LOOP_R)
    print(f'CHECK loop: room for the ball {d.min():.2f} to {d.max():.2f}, wanted 9; at the foot everything is within {on.max():.1f} of the track')
    return np.abs(d - 9).max()


def check():
    """Sizes of the exported files, measured on their vertices, against the physics."""
    want = {   # piece: (what, measured by, expected board units, tolerance)
        'ball': ('radius', lambda V: np.linalg.norm(V, axis=1).max(), 9, .15),
        'bumper': ('widest ring', lambda V: np.hypot(V[:, 0], V[:, 1]).max(), 100, 1),
        'mill_hub': ('radius', lambda V: np.hypot(V[:, 0], V[:, 1]).max(), 100, 1.5),
        'tube_mouth': ('inner radius', lambda V: np.hypot(V[:, 0], V[:, 1])[V[:, 2] > 2].min(), 19, .5),
        'putter': ('face at x', lambda V: V[:, 0].max(), 0, .1),
    }
    for i in range(3):
        want[f'post_{i}'] = ('radius', lambda V: np.hypot(V[:, 0], V[:, 1]).max(), 100, 1)
    for l, w in ((116, 14), (155, 14), (54, 13)):
        want[f'mill_arm_{l}'] = ('reach', lambda V: V[:, 0].max(), l + w / 2, .2)
    want['slider_1'] = ('half length', lambda V: np.abs(V[:, 1]).max(), 57, .5)
    want['slider_2'] = ('half length without the stick', lambda V: -V[:, 1].min(), 27, .4)
    want['snowball'] = ('radius', lambda V: np.linalg.norm(V, axis=1).max(), 24.5, .5)
    gates_ = lambda V: max(np.abs(V[:, 0]).max() - 50, np.abs(V[:, 1]).max() - 8, V[:, 2].max() - 22, -26 - V[:, 2].min())
    for i in range(3):
        want[f'gate_{i}'] = ('sticks out of its 100 x 16 x 48 box by', gates_, 0, .05)
    want['spring'] = ('radius', lambda V: np.hypot(V[:, 0], V[:, 1]).max(), 100, 1)
    want['disc'] = ('radius', lambda V: np.hypot(V[:, 0], V[:, 1]).max(), 100, .1)
    want['loop'] = ('belt from loopAt(), at most', loop_gap, 0, .7)
    for name in PIECES:
        f = os.path.join(MODELS, 'pieces', f'{name}.glb')
        if not os.path.exists(f):
            print('MISSING', name)
            continue
        reset()
        bpy.ops.import_scene.gltf(filepath=f)
        V, tris, nodes = [], 0, []
        for o in bpy.data.objects:
            if o.type == 'MESH':
                o.data.calc_loop_triangles()
                tris += len(o.data.loop_triangles)
                V += [o.matrix_world @ v.co for v in o.data.vertices]
                nodes.append(f'{o.name}({",".join(m.name for m in o.data.materials)})')
        V = np.array(V) / U
        line = f'{name:13} {tris:6} tris {os.path.getsize(f) / 1e6:5.2f} MB  x {V[:, 0].min():.1f}..{V[:, 0].max():.1f}  y {V[:, 1].min():.1f}..{V[:, 1].max():.1f}  z {V[:, 2].min():.1f}..{V[:, 2].max():.1f}  {" ".join(nodes)}'
        if name == 'disc':
            rr = np.hypot(V[:, 0], V[:, 1])
            flat = rr < 96
            print(f'CHECK disc: height off by at most {np.abs(V[flat, 2] - (.6 + 2.4 * (1 - (rr[flat] / 100) ** 2))).max():.3f}')
        if name in want:
            what, fn, e, tol = want[name]
            got = fn(V)
            line += f'  | {what} {got:.2f}, wanted {e}: {"ok" if abs(got - e) <= tol else "WRONG"}'
        if name.startswith('mill_arm'):
            mid = V[(V[:, 0] > 40) & (V[:, 0] < 50)]
            line += f', width {np.ptp(mid[:, 1]):.2f}'
        if name.startswith('slider'):
            mid = V[np.abs(V[:, 1]) < 8]
            line += f', width {np.ptp(mid[:, 0]):.2f}'
        print('CHECK', line)


if __name__ == '__main__':
    todo = args() or list(PIECES)
    if todo[0] == 'show':
        for scene in todo[1:] or SCENES:
            show(scene)
    elif todo[0] == 'check':
        check()
    else:
        for piece in todo:
            random.seed(1)
            reset(32)
            PIECES[piece]()
