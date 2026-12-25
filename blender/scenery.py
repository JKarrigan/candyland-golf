"""Everything around the course: props, the frosting table and where each prop stands.

    tools/blend blender/scenery.py 0                     all of world 0: props, ground, layout
    tools/blend blender/scenery.py 0 props [name ...]    rebuild some props (or all), then world0.glb
    tools/blend blender/scenery.py 0 ground              ground0.glb
    tools/blend blender/scenery.py 0 layout              the world's holes in layout.json
    tools/blend blender/scenery.py 0 sheet               contact sheet, from the exported GLB
    tools/blend blender/scenery.py 0 close name [...]    close-ups, from the exported GLB
    tools/blend blender/scenery.py 0 hole 6 [play|low|wide]   a dressed hole, from the exported GLBs

Each world has its own mood: world 0 is in this file, 1 and 2 are in scenery_1.py and scenery_2.py. A world is
PROPS, FOOT, CLUSTERS, SETS and SKYLINE (what stands where), GROUND (the table) and LIGHT.
Lengths here are Blender units (1 = 100 board units) except in the layout, which is board units.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
import bmesh

TAU = math.pi * 2
PI = math.pi
MASTERS = os.path.join(BUILD, 'masters')

RED, CREAM, PINK, HOT = '#e3163f', '#fff1dc', '#ff8fbd', '#ff3d7f'
AQUA, MINT, YELLOW, ORANGE = '#23bfd6', '#7be0b0', '#ffdf1c', '#ff7f2a'
LILAC, BLUE, LIME = '#b184ff', '#2fa4ff', '#8fd63a'
SPRINKLES = [HOT, YELLOW, AQUA, CREAM, LILAC, ORANGE, '#4ccf7a']


# ── Noise ───────────────────────────────────────────────────────────────────

_rng = np.random.default_rng(7)
_perm = np.tile(_rng.permutation(256), 3)
_grad = _rng.normal(size=(256, 3))
_grad /= np.linalg.norm(_grad, axis=1, keepdims=True)


def perlin(p):
    """Smooth noise in about -1..1 for an array of points (..., 3)."""
    p = np.asarray(p, float)
    i = np.floor(p).astype(int)
    f = p - i
    w = f * f * f * (f * (f * 6 - 15) + 10)
    i &= 255
    total = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = _perm[_perm[_perm[i[..., 0] + dx] + i[..., 1] + dy] + i[..., 2] + dz]
                g = _grad[h]
                d = g[..., 0] * (f[..., 0] - dx) + g[..., 1] * (f[..., 1] - dy) + g[..., 2] * (f[..., 2] - dz)
                k = (w[..., 0] if dx else 1 - w[..., 0]) * (w[..., 1] if dy else 1 - w[..., 1]) * (w[..., 2] if dz else 1 - w[..., 2])
                total = total + d * k
    return total * 1.6


def fbm(p, octaves=4, gain=0.5):
    p = np.asarray(p, float)
    out, a = 0.0, 1.0
    for o in range(octaves):
        out = out + perlin(p * 2 ** o + o * 17.3) * a
        a *= gain
    return out


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ── Surfaces made of grids ──────────────────────────────────────────────────

def surf(P, mat, tint='#ffffff', wrap=True, uv=None, param=None, scale=1.0, name='part'):
    """A grid of points P[rows][cols] as a mesh. wrap: the last column joins the first.

    Rows that shrink to one point become a pole. uv: list of (first row, last row, 'strip' | 'pole' |
    'endpole' | number of strips) islands. A second UV map, 'Param', holds (distance along the rows,
    0..1 round the columns) for the procedural materials. tint is stored per point.
    """
    P = np.asarray(P, float)
    nu, nv = P.shape[:2]
    pole = np.ptp(P, axis=1).max(1) < 1e-6
    idx, verts = np.empty((nu, nv), int), []
    for i in range(nu):
        if pole[i]:
            idx[i] = len(verts)
            verts.append(P[i, 0])
        else:
            idx[i] = np.arange(nv) + len(verts)
            verts.extend(P[i])
    cols = nv if wrap else nv - 1
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))])
    Q = np.concatenate([P, P[:, :1]], 1) if wrap else P
    around = np.linalg.norm(np.diff(Q, axis=1), axis=2).sum(1)
    pu = along if param is None else np.asarray(param, float)

    isl = uv or [(0, nu - 1, 'strip')]
    F, UV, PA = [], [], []
    base = 0.0
    for a, b, kind in isl:
        n = kind if isinstance(kind, int) else 1
        cuts = np.linspace(a, b, n + 1).round().astype(int)
        for c0, c1 in zip(cuts[:-1], cuts[1:]):
            wide = around[c0:c1 + 1].mean()

            def at(i, j):
                f = j / cols
                if kind == 'pole':
                    r = along[i] - along[a]
                    return (base + r * math.cos(f * TAU), r * math.sin(f * TAU))
                if kind == 'endpole':
                    r = along[b] - along[i]
                    return (base + r * math.cos(f * TAU), r * math.sin(f * TAU))
                return (base + along[i] - along[c0], f * wide)
            for i in range(c0, c1):
                for j in range(cols):
                    k = (j + 1) % nv
                    q = [(idx[i, j], i, j), (idx[i + 1, j], i + 1, j), (idx[i + 1, k], i + 1, j + 1), (idx[i, k], i, j + 1)]
                    if q[0][0] == q[3][0]:
                        q = q[:3]
                    elif q[1][0] == q[2][0]:
                        q = [q[0], q[1], q[3]]
                    F.append([x[0] for x in q])
                    UV += [at(x[1], x[2]) for x in q]
                    PA += [(pu[x[1]], x[2] / cols) for x in q]
            base += 40.0
    V = np.array(verts)
    # Point the faces outwards.
    c = V.mean(0)
    vol = sum(float(np.dot(V[f[0]] - c, np.cross(V[f[1]] - c, V[f[2]] - c))) for f in F)
    if vol < 0:
        F2, UV2, PA2, k = [], [], [], 0
        for f in F:
            m = len(f)
            F2.append(f[::-1])
            UV2 += UV[k:k + m][::-1]
            PA2 += PA[k:k + m][::-1]
            k += m
        F, UV, PA = F2, UV2, PA2
    o = mesh(name, V, F, np.array(UV) * scale, mat)
    o.data.uv_layers.new(name='Param').data.foreach_set('uv', np.asarray(PA, np.float32).ravel())
    paint(o, tint)
    return o


def paint(o, tint):
    a = o.data.color_attributes.get('tint') or o.data.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
    c = np.tile(srgb(tint) if isinstance(tint, str) else tint, (len(o.data.vertices), 1)) if not isinstance(tint, np.ndarray) else tint
    a.data.foreach_set('color', np.asarray(c, np.float32).ravel())


def tube(pts, radius, prof=None, nv=12, up=(0, 0, 1), twist=0.0, round_ends=(True, True)):
    """Points of a tube along a path. radius: number or one per point. prof: radius factor per angle."""
    P = np.asarray(pts, float)
    R = np.broadcast_to(np.asarray(radius, float), (len(P),)).copy()
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    tw = np.linspace(0, twist * TAU, len(P))
    rows, rad, tan, tws = list(P), list(R), list(T), list(tw)
    for end in (0, 1):
        if round_ends[end]:
            i, sg = (0, -1) if end == 0 else (-1, 1)
            extra = [(P[i] + T[i] * sg * R[i] * math.sin(a), max(R[i] * math.cos(a), 0 if a > 1.5 else 1e-4), T[i], tw[i])
                     for a in np.linspace(0, PI / 2, 5)[1:]]
            for e in extra:
                k = 0 if end == 0 else len(rows)
                rows.insert(k, e[0]); rad.insert(k, e[1]); tan.insert(k, e[2]); tws.insert(k, e[3])
    P, R, T, tw = np.array(rows), np.array(rad), np.array(tan), np.array(tws)
    R[R < 1e-3] = 0
    if abs(T @ np.asarray(up, float)).max() > 0.999:
        up = (0, 1, 0) if up[2] else (0, 0, 1)
    side = np.cross(T, np.asarray(up, float))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    top = np.cross(side, T)
    ang = np.arange(nv) / nv * TAU
    f = np.ones(nv) if prof is None else np.asarray([prof(a) for a in ang])
    a = ang[None, :] + tw[:, None]
    return P[:, None] + (R[:, None] * f * np.cos(a))[..., None] * side[:, None] + (R[:, None] * f * np.sin(a))[..., None] * top[:, None]


def revolve(prof, nv=48):
    """Spin (radius, height) points round z."""
    prof = np.asarray(prof, float)
    a = np.arange(nv) / nv * TAU
    return np.stack([prof[:, :1] * np.cos(a), prof[:, :1] * np.sin(a), np.repeat(prof[:, 1:], nv, 1)], -1)


def curve(pts, n, tension=0.5):
    """A smooth line through a few points (Catmull-Rom), evenly spaced."""
    P = np.asarray(pts, float)
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(Q) - 2):
        t = np.linspace(0, 1, 24, endpoint=False)[:, None]
        a, b, c, d = Q[i - 1:i + 3]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.vstack(out + [P[-1:]])
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))])
    s = np.linspace(0, d[-1], n)
    return np.stack([np.interp(s, d, out[:, k]) for k in range(out.shape[1])], 1)


def move(o, loc=(0, 0, 0), rot=(0, 0, 0), k=1.0):
    """Bake a transform (degrees) into the mesh."""
    M = Matrix.Translation(loc) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Diagonal((*((k, k, k) if np.isscalar(k) else k), 1))
    for x in (o if isinstance(o, (list, tuple)) else [o]):
        x.data.transform(M)
    return o


# ── Materials (procedural; baked later) ─────────────────────────────────────

def _tint(n):
    return n.add('ShaderNodeAttribute', {'attribute_name': 'tint'}).outputs['Color']


def _param(n):
    v = n.add('ShaderNodeUVMap', {'uv_map': 'Param'}).outputs[0]
    return n.sep(v, 0), n.sep(v, 1)


def rope_candy(name, colors, pitch, strands=None, groove=0.02):
    """Pulled sugar twisted into a rope. pitch: turns per unit length. colors go round the rope."""
    m = len(colors)

    def build(n, p):
        u, v = _param(n)
        wob = n.math('MULTIPLY', n.math('SUBTRACT', n.noise(n.obj(), 5, 2), 0.5), 0.10)
        t = n.math('ADD', n.math('ADD', n.math('MULTIPLY', u, pitch), v), wob)
        t = n.math('MULTIPLY', n.math('FRACT', t), float(m))
        col = colors[0]
        for i in range(1, m):
            col = n.mix(n.range(t, i - 0.05, i + 0.05, smooth=True), col, colors[i])
        col = n.mix(n.range(t, m - 0.05, m + 0.05, smooth=True), col, colors[0])
        # Fine threads that pulling leaves in the sugar.
        thread = n.noise(n.comb(n.math('MULTIPLY', t, 9.0), n.math('MULTIPLY', u, 0.6), 0), 3.0, 3)
        col = n.mix(n.range(thread, 0.35, 0.75, 0.0, 0.22), col, '#ffffff', 'SOFT_LIGHT')
        dip = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', t), 0.5))
        col = n.mix(n.range(dip, 0.36, 0.5, 0.0, 0.32, smooth=True), col, n.mix(1.0, col, col, 'MULTIPLY'))
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], n.range(thread, 0.3, 0.7, 0.10, 0.22))
        h = n.math('ADD', n.range(n.math('MULTIPLY', dip, dip), 0.0, 0.25, 1.0, 0.0), n.math('MULTIPLY', thread, 0.10))
        n.put(p.inputs['Normal'], n.bump(h, groove))
    return material(name, build)


def paper_stick(name='stick'):
    def build(n, p):
        u, v = _param(n)
        f = n.noise(n.comb(n.math('MULTIPLY', u, 1.5), n.math('MULTIPLY', v, 6.0), 0), 6, 4)
        seam = n.math('FRACT', n.math('ADD', n.math('MULTIPLY', u, 0.9), v))
        seam = n.range(seam, 0.0, 0.05, smooth=True)
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', seam, n.range(f, 0.3, 0.7, 0.6, 1.0)), '#ead2b4', '#fff6e8'))
        n.put(p.inputs['Roughness'], 0.7)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', seam, n.math('MULTIPLY', f, 0.4)), 0.004))
    return material(name, build)


def frosting(name, color, deep, streak=0.6, lobes=0, rough=0.42):
    """Buttercream. Piped frosting passes lobes (ridges round the profile) so the valleys go deeper."""
    def build(n, p):
        u, v = _param(n)
        soft = n.noise(n.obj(), 2.2, 3)
        col = n.mix(n.range(soft, 0.3, 0.7), deep, color)
        lines = n.noise(n.comb(n.math('MULTIPLY', v, 34.0), n.math('MULTIPLY', u, 1.2), 0), 1.0, 3)
        if lobes:
            wave = n.math('ABSOLUTE', n.math('COSINE', n.math('MULTIPLY', v, PI * lobes)))
            col = n.mix(n.range(wave, 0.0, 0.8, smooth=True), n.mix(0.75, col, deep), col)
            col = n.mix(n.range(wave, 0.75, 1.0, 0, 0.20, smooth=True), col, '#fffaf0')
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], n.range(lines, 0.3, 0.7, rough - 0.05, rough + 0.12))
        pits = n.range(n.voronoi(n.obj(), 34), 0.0, 0.16, 0.0, 1.0, smooth=True)
        h = n.math('ADD', n.math('MULTIPLY', lines, streak), n.math('MULTIPLY', pits, 0.10))
        h = n.math('ADD', h, n.math('MULTIPLY', n.noise(n.obj(), 14, 3), 0.35))
        n.put(p.inputs['Normal'], n.bump(h, 0.010))
    return material(name, build)


def gloss(name, rough=0.12, speckle=0.0):
    """Shiny shell in the tint colour: sprinkles, jelly beans, cherries, pearls."""
    def build(n, p):
        c = _tint(n)
        f = n.noise(n.obj(), 7, 3)
        c = n.mix(n.range(f, 0.35, 0.7, 0, 0.28), c, n.mix(1.0, c, c, 'MULTIPLY'))
        if speckle:
            c = n.mix(n.range(n.noise(n.obj(), 42, 2), 0.64, 0.68, 0, speckle), c, '#fff4e0')
        n.put(p.inputs['Base Color'], c)
        n.put(p.inputs['Roughness'], n.range(n.noise(n.obj(), 18, 3), 0.3, 0.7, rough * 0.7, rough * 1.5))
        n.put(p.inputs['Normal'], n.bump(n.noise(n.obj(), 9, 2), 0.006))
    return material(name, build)


def sugared(name, coarse=30.0, cover=0.5):
    """Jelly in the tint colour under a crust of sugar crystals."""
    def build(n, p):
        c = _tint(n)
        o = n.obj()
        rich = n.mix(0.55, c, n.mix(1.0, c, c, 'MULTIPLY'))
        big = n.voronoi(o, coarse)
        cell = n.voronoi(o, coarse, out='Color')
        fine = n.voronoi(o, coarse * 2.3)
        fcell = n.voronoi(o, coarse * 2.3, out='Color')
        r1, r2 = n.sep(cell, 0), n.sep(fcell, 1)
        g1 = n.math('MULTIPLY', n.range(big, 0.50, 0.22, smooth=True), n.range(r1, 0.35, 0.55, smooth=True))
        g2 = n.math('MULTIPLY', n.range(fine, 0.50, 0.25, smooth=True), n.range(r2, 0.30, 0.5, smooth=True))
        grain = n.math('MAXIMUM', g1, n.math('MULTIPLY', g2, 0.7))
        glow = n.range(n.noise(o, 3, 2), 0.35, 0.7)
        col = n.mix(glow, rich, c)
        col = n.mix(n.math('MULTIPLY', grain, cover), col, n.mix(0.78, c, '#ffffff'))
        col = n.mix(n.math('MULTIPLY', n.math('MULTIPLY', n.range(r1, 0.80, 0.84), g1), 0.6), col, '#ffffff')
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], n.range(grain, 0, 1, 0.5, n.range(n.sep(cell, 2), 0, 1, 0.12, 0.5)))
        # Each crystal is a little tilted facet.
        tilt = n.math('MULTIPLY', n.math('SUBTRACT', n.sep(cell, 1), 0.3), 0.7)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', g1, n.math('ADD', tilt, 0.6)), n.math('MULTIPLY', g2, 0.4)), 0.013))
    return material(name, build)


def crumb(name, color, deep, scale=16, rough=0.85, depth=0.03, holes_=0.5):
    """Sponge, dough, wafer: warm, matte and porous."""
    def build(n, p):
        o = n.obj()
        f = n.noise(o, scale * 0.35, 4)
        pores = n.range(n.voronoi(n.vmath('ADD', o, n.vmath('MULTIPLY', n.noise(o, scale, 2, color=True), (0.05, 0.05, 0.05))), scale), 0.1, 0.42, smooth=True)
        col = n.mix(n.range(f, 0.3, 0.7), deep, color)
        col = n.mix(n.math('MULTIPLY', n.math('SUBTRACT', 1.0, pores), holes_), col, n.mix(1.0, deep, deep, 'MULTIPLY'))
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], rough)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', pores, n.noise(o, scale * 3, 4)), depth))
    return material(name, build)


def powder(name, rough=0.8, grain=60, tone=0.12, bump=0.006):
    """Marshmallow, macaron shell, meringue: matte tint with a dusting."""
    def build(n, p):
        c = _tint(n)
        o = n.obj()
        f = n.noise(o, 3.5, 4)
        d = n.noise(o, grain, 4, 0.65)
        c2 = n.mix(n.range(f, 0.35, 0.7, 0, 0.7), c, n.mix(0.5, c, n.mix(1.0, c, c, 'MULTIPLY')))
        c2 = n.mix(n.range(d, 0.45, 0.75, 0, tone * 3), c2, '#fffaf2')
        n.put(p.inputs['Base Color'], c2)
        n.put(p.inputs['Roughness'], n.range(d, 0.3, 0.7, rough - 0.1, min(1.0, rough + 0.1)))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', d, n.math('MULTIPLY', f, 0.8)), bump))
    return material(name, build)


# ── Finishing a prop ────────────────────────────────────────────────────────

def cull_hidden(o, rays=72):
    """Throw away faces nobody can ever see: inside other parts or under the ground."""
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    tree = BVHTree.FromBMesh(bm)
    g = np.random.default_rng(3)
    d = g.normal(size=(rays, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    seen = set()
    for f in bm.faces:
        N, c = f.normal, f.calc_center_median()
        if c.z < -0.12:
            continue
        for q in d:
            v = (N + Vector(q) * 0.98).normalized()
            hit = tree.ray_cast(c + N * 0.0015 + v * 0.001, v)
            if hit[0] is None and v.z > -0.05 - 0.4 * (c.z > 0.1):
                seen.add(f.index)
                break
    keep = set(seen)
    for i in seen:
        for v in bm.faces[i].verts:
            keep.update(x.index for x in v.link_faces)
    gone = [f for f in bm.faces if f.index not in keep]
    before = len(bm.faces)
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(me)
    bm.free()
    print(f'  hidden faces removed: {len(gone)} of {before}')


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def glow_through(m, amount):
    """A little of the surface colour as light: what would shine through jelly, sugar and cream."""
    p = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    m.node_tree.links.new(p.inputs['Base Color'].links[0].from_socket, p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = amount


def finish(parts, name, world, res=1024, glow=0.0, cull=True, extra=()):
    """Join, trim, unwrap, bake and save one prop. extra: parts that keep their own plain material
    (lit windows, glass); each such material is one more draw call."""
    o = join(parts, name)
    if cull:
        cull_hidden(o)
    o.data.uv_layers.active_index = 0
    o.data.uv_layers[0].active_render = True
    select([o])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.0035, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    # The table, so the foot of each prop darkens where it meets the frosting.
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, -0.01))
    floor = bpy.context.object
    floor.data.materials.append(material('floor', Base_Color=GROUND[world]['base'] if world in GROUND else PINK))
    m = bake_pbr(o, f'w{world}_{name}', res, margin=6)
    bpy.data.objects.remove(floor)
    m.name = f'w{world}_{name}'
    if glow:
        glow_through(m, glow)
    o.data.uv_layers.remove(o.data.uv_layers['Param'])
    o.data.color_attributes.remove(o.data.color_attributes['tint'])
    if extra:
        for e in extra:
            e.data.uv_layers.remove(e.data.uv_layers['Param'])
            e.data.color_attributes.remove(e.data.color_attributes['tint'])
        o = join([o] + list(extra), name)
    print(f'PROP {name}: {tris(o)} triangles, size', [round(x, 2) for x in o.dimensions])
    os.makedirs(os.path.join(MASTERS, f'world{world}'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(MASTERS, f'world{world}', f'{name}.blend'), compress=True)


# ── Pieces that props share ─────────────────────────────────────────────────

def capsule(mat, tint, L=0.17, r=0.026, nv=7):
    return surf(tube([(-L / 2 + r, 0, 0), (0, 0, 0), (L / 2 - r, 0, 0)], r, nv=nv), mat, tint)


def ball(mat, tint, r, nu=8, nv=12):
    a = np.linspace(0, PI, nu)
    return surf(revolve(np.stack([np.sin(a) * r * (np.sin(a) > 1e-6), np.cos(a) * r], 1), nv), mat, tint)


def sprinkle_on(target, count, mat, colors, seed=1, zmin=0.0, facing=None, L=0.17, r=0.026, pearls=0.0, gap=0.13, sink=0.3):
    """Scatter sprinkles over the visible outside of the target objects."""
    g = np.random.default_rng(seed)
    V, F = [], []
    for t in target:
        b = len(V)
        V += [v.co.copy() for v in t.data.vertices]
        F += [[i + b for i in p.vertices] for p in t.data.polygons]
    tree = BVHTree.FromPolygons(V, F)
    A = np.array([tuple(v) for v in V])
    lo, hi = A.min(0), A.max(0)
    mid, rad = (lo + hi) / 2, np.linalg.norm(hi - lo)
    out, spots = [], []
    for _ in range(count * 30):
        if len(out) >= count:
            break
        d = g.normal(size=3)
        d /= np.linalg.norm(d)
        aim = Vector(lo + (hi - lo) * g.random(3))
        hit, N, *_ = tree.ray_cast(aim + Vector(d) * rad, -Vector(d))
        if hit is None or hit.z < zmin or (facing and N.dot(Vector(facing)) < 0.25) or N.dot(Vector(d)) < 0.2:
            continue
        if any((hit - s).length < gap for s in spots):
            continue
        spots.append(hit)
        c = colors[int(g.integers(len(colors)))]
        if g.random() < pearls:
            o = ball(mat, CREAM, r * 1.7)
            o.data.transform(Matrix.Translation(hit + N * r * 0.8))
        else:
            o = capsule(mat, c, L * g.uniform(0.85, 1.1), r)
            t = N.orthogonal().normalized()
            t = Matrix.Rotation(g.uniform(0, TAU), 3, N) @ t
            M = Matrix((t, N.cross(t), N)).transposed().to_4x4()
            o.data.transform(Matrix.Translation(hit + N * r * (1 - sink)) @ M)
        out.append(o)
    return out


def foot(mat, r, h=0.07, seed=1, wide=1.9):
    """The frosting pushed up where something was stuck into the table."""
    t = np.linspace(0, 1, 9)
    prof = np.stack([r * 0.7 + (r * wide - r * 0.7) * t, h * np.sin(np.clip(t * 1.25, 0, 1) * PI * 0.5 + 0.0) * (1 - smooth(0.25, 1, t)) * 1.5 - 0.02 - 0.07 * smooth(0.7, 1, t)], 1)
    P = revolve(prof, 28)
    a = np.arctan2(P[..., 1], P[..., 0])
    k = 1 + 0.16 * np.sin(a * 3 + seed) + 0.10 * np.sin(a * 5 + seed * 2.3)
    P[..., :2] *= k[..., None] ** 0.8
    P[..., 2] = P[..., 2] * k + 0.0
    return surf(P, mat)


def table_frosting():
    return frosting('table', '#ff9dc4', '#ff7fb2', streak=0.15, rough=0.5)


# ── World 0: Lollipop Lawn ──────────────────────────────────────────────────

def swirl_lolly(name, R, H, colors, rope, pitch, lean, world=0, bow=None, res=1024, foil=None):
    """A rope of pulled sugar, coiled flat round itself and set on a paper stick."""
    step = rope * 1.86
    turns = (R - rope) / step
    n = int(turns * 40)
    t = np.linspace(0, 1, n) ** 0.62
    end = -PI / 2 - 0.5
    ang = end - (1 - t) * turns * TAU
    r = rope * 0.12 + (R - rope) * t
    # Slightly domed and slightly uneven, as if rolled by hand.
    y = -0.06 * R * (1 - t) ** 2 + 0.012 * np.sin(ang * 1.7)
    pts = np.stack([np.cos(ang) * r, y, np.sin(ang) * r], 1)
    size = rope * (1 + 0.05 * np.sin(ang * 2.3 + 1)) * (0.7 + 0.3 * smooth(0, 0.08, t)) * (1 - 0.45 * smooth(0.965, 1, t))
    P = tube(pts, size, nv=12, up=(0, 1, 0))
    P[..., 1] *= 1.18
    coil = surf(P, rope_candy('rope', colors, pitch, groove=rope * 0.30), uv=[(0, len(P) - 1, 9)], scale=1.0)
    top = H - R + rope * 0.9
    stick = surf(tube([(0, 0, -0.3), (0, 0, top * 0.5), (0, 0, top)], 0.052 * (R / 0.75) ** 0.5, nv=14), paper_stick(), uv=None)
    move(coil, (0, 0, H))
    parts = [coil, stick]
    if bow:
        parts += move(ribbon_bow(bow), (0, -0.05, top - 0.17), k=R * 1.15)
    move(parts, rot=lean)
    parts.append(foot(table_frosting(), 0.10, 0.09, seed=R * 9, wide=2.4))
    finish(parts, name, world, res, glow=0.05)


def ribbon_bow(color):
    """A fondant bow."""
    m = powder('fondant', rough=0.45, grain=70, tone=0.015, bump=0.002)
    parts = []

    def band(path, wide, thick=0.026):
        w = np.asarray(wide, float)
        P = np.asarray(path, float)
        T = np.gradient(P, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        side = np.array([0, 1.0, 0]) - T * T[:, 1:2]
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        N = np.cross(T, side)
        # Turned towards the viewer, so the ribbon shows its face.
        side, N = side * 0.45 + N * 0.89, N * 0.45 - side * 0.89
        a = np.arange(16) / 16 * TAU
        c, s = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.5, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.7
        g = P[:, None] + side[:, None] * (c[None, :, None] * w[:, None, None]) + N[:, None] * (s[None, :, None] * thick)
        g = np.concatenate([g[:1] * 0 + P[0], g, g[:1] * 0 + P[-1]])
        return surf(g, m, color, uv=[(0, len(g) - 1, 2)])
    for sx in (-1, 1):
        loop = curve([(0, 0, 0), (sx * 0.22, -0.02, 0.17), (sx * 0.50, -0.03, 0.23), (sx * 0.62, -0.03, 0.06), (sx * 0.46, -0.03, -0.09), (sx * 0.2, -0.02, -0.05), (0, 0, 0)], 30)
        t = np.linspace(0, 1, 30)
        parts.append(band(loop, 0.05 + 0.11 * np.sin(t * PI) ** 0.7))
        tail = curve([(0, -0.02, 0), (sx * 0.14, -0.07, -0.2), (sx * 0.20, -0.04, -0.40), (sx * 0.33, -0.08, -0.60)], 16)
        t = np.linspace(0, 1, 16)
        parts.append(band(tail, 0.04 + 0.07 * t))
    a = np.linspace(0, PI, 9)
    k = surf(revolve(np.stack([np.sin(a) * 0.105 * (np.sin(a) > 1e-6), np.cos(a) * 0.115], 1), 16), m, color)
    parts.append(move(k, (0, -0.05, 0)))
    return parts


def star_profile(lobes, depth):
    return lambda a: 1 - depth + depth * 1.3 * abs(math.cos(a * lobes / 2)) ** 1.25


def piped_swirl(mat, base_r, z0, z1, turns, thick, lobes=8, seed=0.0, tip=True):
    """Frosting from a star nozzle, wound up into a cone with a little curl on top."""
    n = int(turns * 46)
    t = np.linspace(0, 1, n)
    a = t * turns * TAU + seed
    r = base_r * (1 - t) ** 0.85 * (1 + 0.03 * np.sin(a * 1.3))
    z = z0 + (z1 - z0) * t ** 1.12
    R = thick * (1 - 0.62 * t) * smooth(-0.02, 0.03, t)
    R *= 1 - 0.9 * smooth(0.90, 1.0, t)
    pts = np.stack([np.cos(a) * r, np.sin(a) * r, z], 1)
    pts[:, 0] += 0.05 * smooth(0.93, 1, t)
    P = tube(pts, R, prof=star_profile(lobes, 0.33), nv=lobes * 6, up=(0, 0, 1), twist=turns * 0.9)
    # Param v has to follow the ridges, so it is the profile angle.
    coil = surf(P, mat, uv=[(0, len(P) - 1, 6)])
    fill = surf(revolve([(0, z0 + (z1 - z0) * 0.72), (base_r * 0.45, z0 + (z1 - z0) * 0.42), (base_r * 0.95, z0 + 0.05), (base_r * 1.15, z0 - 0.08)], 24), mat)
    return coil, fill


def paper_cup(name, a, b, pleats=26, dots=None, r0=0.60, r1=0.84, h=0.74):
    m = pleats * 6
    ang = np.arange(m) / m
    saw = np.abs((ang * pleats) % 1 - 0.5) * 2
    saw = np.sin((saw - 0.5) * PI) * 0.5
    rows = []
    zs = [0, 0.02, 0.2, 0.4, 0.6, 0.78, 0.92, 1.0]
    for z in zs + [1.0, 0.8, 0.55, 0.3, 0.06]:
        inside = len(rows) >= len(zs)
        r = (r0 + (r1 - r0) * z ** 0.9) - (0.02 if inside else 0)
        r = r * (1 + (0.028 + 0.035 * z) * saw)
        lip = 0.012 * np.sin(ang * TAU * 5 + 1) + 0.006 * np.sin(ang * TAU * 13)
        zz = z * h + (lip if z > 0.9 else 0)
        rows.append(np.stack([np.cos(ang * TAU) * r, np.sin(ang * TAU) * r, np.broadcast_to(zz, r.shape)], 1))
    P = np.array(rows)

    def build(n, p):
        u, v = _param(n)
        k = n.math('FRACT', n.math('ADD', n.math('MULTIPLY', v, pleats / 2.0), 0.25))
        k = n.math('MULTIPLY', n.range(k, 0.02, 0.06, smooth=True), n.range(k, 0.52, 0.48, smooth=True))
        col = n.mix(k, a, b)
        if dots:
            cell = n.comb(n.math('SUBTRACT', n.math('FRACT', n.math('ADD', n.math('MULTIPLY', v, pleats / 2.0), 0.25)), 0.5),
                          n.math('MULTIPLY', n.math('SUBTRACT', n.math('FRACT', n.math('MULTIPLY', u, 5.2)), 0.5), 0.85), 0)
            col = n.mix(n.range(n.vmath_len(cell), 0.17, 0.20, 1, 0, smooth=True), a, dots)
        fib = n.noise(n.obj(), 40, 4)
        grease = n.range(n.noise(n.obj(), 2.6, 3), 0.45, 0.7, 0, 0.25)
        col = n.mix(grease, col, n.mix(1.0, col, '#ffdcae', 'MULTIPLY'))
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], 0.62)
        n.put(p.inputs['Normal'], n.bump(fib, 0.003))
    return surf(P, material('paper', build), uv=[(0, 7, 2), (7, 12, 'strip')], name='cup')


Nodes.vmath_len = lambda n, v: n.add('ShaderNodeVectorMath', {'operation': 'LENGTH'}, Vector=v).outputs['Value']


def muffin(z=0.74, r=0.82):
    P = revolve([(r * 0.93, z - 0.12), (r * 1.0, z - 0.02), (r * 1.045, z + 0.05), (r * 1.02, z + 0.115), (r * 0.9, z + 0.16), (r * 0.6, z + 0.19), (r * 0.3, z + 0.2)], 60)
    P += (fbm(P * 5, 3) * 0.022)[..., None] * np.stack([P[..., 0], P[..., 1], P[..., 2] * 0 + 0.7], -1)
    return surf(P, crumb('sponge', '#f4bd62', '#e09a3e', 15, depth=0.03))


def cherry(at, r=0.17):
    a = np.linspace(0, PI, 15)
    prof = np.stack([np.sin(a) * r * (1 + 0.05 * np.cos(a)), np.cos(a) * r * 0.95 - 0.055 * np.exp(-(a / 0.35) ** 2)], 1)
    prof[0, 0] = prof[-1, 0] = 0
    body = surf(revolve(prof, 24), gloss('cherry', 0.07), '#c80d2c', uv=[(0, 7, 'pole'), (7, 14, 'endpole')])
    stem = surf(tube(curve([(0, 0, r * 0.8), (0.03, 0, r * 1.7), (0.10, 0.02, r * 2.6), (0.22, 0.03, r * 3.2)], 12), np.linspace(0.013, 0.018, 12), nv=7, up=(0, 1, 0)), gloss('stem', 0.4), '#7da23a')
    return move([body, stem], at)


def puffy_star(mat, tint, R=0.26, thick=0.085):
    nv, rows = 60, 9
    a = np.arange(nv) / nv * TAU
    k = np.abs(((a / TAU * 5) % 1) - 0.5) * 2
    edge = R * (0.56 + 0.44 * k ** 1.25 * (1 - 0.10 * smooth(0.8, 1, k)))
    rows_f = []
    rho = np.sin(np.linspace(0, PI / 2, rows))
    for sg in (1, -1):
        for q in (rho if sg == 1 else rho[-2::-1]):
            h = thick * (1 - q ** 2.4) ** 0.5 * sg
            rows_f.append(np.stack([np.sin(a) * edge * q, np.full(nv, -h), np.cos(a) * edge * q], 1))
    n = len(rows_f) - 1
    return surf(np.array(rows_f), mat, tint, uv=[(0, rows - 1, 'pole'), (rows - 1, n, 'endpole')])


def cupcake(name, frost, deep, cup, topping, sprinkles, tall=1.0, dots=None, world=0, seed=1, pearls=0.0, count=46, colors=SPRINKLES):
    fm = frosting('frosting', frost, deep, lobes=8)
    c = paper_cup('cup', *cup, dots=dots)
    top = 0.80 + 1.02 * tall
    coil, fill = piped_swirl(fm, 0.56, 0.98, top, 3.35 if tall > 1.1 else 3.0, 0.315, seed=seed)
    parts = [c, muffin(), coil, fill]
    shiny = gloss('sugar', 0.22)
    parts += sprinkle_on([coil], count, shiny, colors, seed, zmin=0.8, pearls=pearls)
    if topping == 'cherry':
        parts += cherry((0.02, 0, top + 0.05))
    if topping == 'star':
        s = puffy_star(gloss('star', 0.3), YELLOW)
        parts.append(move(s, (0.03, 0, top + 0.19), (0, 6, 0)))
    finish(parts, name, world, 1536 if topping else 1024, glow=0.03)


def gumdrop(name, tint, r=0.40, h=0.62, world=0, seed=1, res=768):
    # A soft cone with a domed crown, evenly spaced from the top down to a tucked-in foot.
    z = np.linspace(1, 0, 400)
    line = np.stack([r * (1 - 0.30 * z ** 1.3) * (1 - z ** 3.4) ** 0.5, h * z], 1)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    q = np.linspace(0, d[-1], 30)
    line = np.stack([np.interp(q, d, line[:, 0]), np.interp(q, d, line[:, 1])], 1)
    P = revolve(np.vstack([line[:-1], [(r * 0.995, 0.015), (r * 0.95, -0.03)]]), 48)
    P[0] = (0, 0, h)
    P[1:] += (fbm(P[1:] * 2.2 + seed * 9, 2) * 0.022)[..., None] * np.array([1, 1, 0.4])
    m = sugared('sugar', 44, 0.75)
    body = surf(P, m, tint, uv=[(0, 14, 'pole'), (14, len(P) - 1, 2)])
    parts = [body]
    # Loose crystals, so the outline sparkles too.
    g = np.random.default_rng(seed)
    flat = P[2:].reshape(-1, 3)
    white = gloss('crystal', 0.15)
    verts, faces, uvs = [], [], []
    cube = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float)
    quads = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    for i in g.choice(len(flat), 640, replace=False):
        M = np.array(Euler(g.uniform(0, TAU, 3)).to_matrix())
        b = len(verts)
        verts += list((cube * g.uniform(0.0035, 0.0085) * [1, 1, 1.25]) @ M.T + flat[i])
        faces += [[b + k for k in q] for q in quads]
    # One UV point per corner keeps a crystal at eight vertices in the GLB.
    flatten = [((c[0] + 0.35 * c[2] + 1.4) * 0.008 + 0.05 * (k // 24), (c[1] + 0.35 * c[2] + 1.4) * 0.008 + 0.05 * (k % 24)) for k in range(len(verts) // 8) for c in cube]
    crystals = mesh('crystals', verts, faces, [flatten[v] for f in faces for v in f], white)
    crystals.data.uv_layers.new(name='Param')
    w = np.repeat(g.uniform(0.45, 1.0, len(verts) // 8), 8)[:, None]
    paint(crystals, np.array(srgb(tint)) * (1 - w) + w)
    parts.append(crystals)
    finish(parts, name, world, res, glow=0.10, cull=False)


def candy_cane(name, world=0):
    r, H, hook = 0.135, 2.35, 0.40
    up = [(0, 0, z) for z in np.linspace(-0.3, H, 34)]
    arc = [(-hook + hook * math.cos(a), 0, H + hook * 1.08 * math.sin(a)) for a in np.linspace(0, PI * 1.08, 34)[1:]]
    pts = np.array(up + arc)
    P = tube(pts, r, nv=20, up=(0, 1, 0))
    m = rope_candy('cane', [RED, RED, CREAM, '#ff5a78', CREAM, CREAM], 1.05, groove=0.012)
    c = surf(P, m, uv=[(0, len(P) - 1, 4)])
    move(c, rot=(5, 11, 0))
    finish([c, foot(table_frosting(), 0.17, 0.10, seed=2, wide=2.1)], name, world, 768, glow=0.04)


def mint(color, R=0.55, thick=0.17, edge=CREAM, name='mint'):
    """A pillowy peppermint wheel lying flat, centred on the origin."""
    nv = 72
    s = np.linspace(0, PI, 25)
    prof = np.stack([np.abs(np.sin(s)) ** 0.42 * R, np.sign(np.cos(s)) * np.abs(np.cos(s)) ** 0.72 * thick], 1)
    prof[0, 0] = prof[-1, 0] = 0
    prof[:, 1] *= 1 - 0.22 * np.exp(-(prof[:, 0] / (R * 0.25)) ** 2)
    P = revolve(prof, nv)
    a = np.arange(nv) / nv * TAU
    ripple = 1 + 0.018 * np.cos(a * 8 + 0.6)
    P[..., :2] *= ripple[None, :, None]

    def build(n, p):
        u, v = _param(n)
        d = n.vmath_len(n.vmath('MULTIPLY', n.obj(), (1, 1, 0)))
        rho = n.sep(n.add('ShaderNodeAttribute', {'attribute_name': 'tint'}).outputs['Vector'], 0)
        t = n.math('FRACT', n.math('ADD', n.math('MULTIPLY', v, 8.0), n.math('MULTIPLY', n.math('POWER', rho, 0.8), 1.5)))
        w = n.range(rho, 0.02, 0.5, 0.20, 0.47)
        soft = 0.05
        k = n.math('MULTIPLY', n.range(t, 0.0, soft, smooth=True), n.range(n.math('SUBTRACT', t, w), 0.0, -soft, smooth=True))
        fine = n.math('MULTIPLY', n.range(t, 0.68, 0.70, smooth=True), n.range(t, 0.76, 0.74, smooth=True))
        streak = n.noise(n.comb(n.math('MULTIPLY', t, 8.0), n.math('MULTIPLY', rho, 2.0), 0), 3, 3)
        col = n.mix(n.range(streak, 0.3, 0.75, 0, 0.35), color, n.mix(1.0, color, color, 'MULTIPLY'))
        col = n.mix(k, edge, col)
        col = n.mix(n.math('MULTIPLY', fine, 0.75), col, color)
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], n.range(streak, 0.3, 0.7, 0.10, 0.24))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', k, n.math('MULTIPLY', streak, 0.25)), 0.010))
    o = surf(P, material(name, build), uv=[(0, 9, 'pole'), (9, 15, 'strip'), (15, 24, 'endpole')])
    # Radius fraction per point for the swirl, kept when the mint is tilted.
    me = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get('co', me)
    me = me.reshape(-1, 3)
    rho = np.linalg.norm(me[:, :2], axis=1) / R
    paint(o, np.stack([rho, rho, rho, np.ones_like(rho)], 1))
    return o


def mint_wheel(name, world=0):
    m = move(mint(RED, 0.72, 0.17), (0, 0.04, 0.60), (78, 0, 12))
    f = foot(table_frosting(), 0.30, 0.10, seed=4, wide=1.6)
    move(f, k=(1.5, 0.75, 1))
    finish([m, f], name, world, 1024, glow=0.04)


def mint_pile(name, world=0):
    parts = [move(mint('#16b866', 0.46, 0.13, name='m1'), (-0.30, 0.05, 0.125), (2, -3, 10)),
             move(mint(HOT, 0.44, 0.13, name='m2'), (0.50, 0.22, 0.12), (-3, 2, 40)),
             move(mint(RED, 0.45, 0.13, name='m3'), (0.10, -0.02, 0.37), (12, -5, 75))]
    finish(parts, name, world, 1024, glow=0.04)


def macaron(tint, cream, seed=1, r=0.47):
    """Two shells with frilly feet and a filling, centred on the axis, foot at 0."""
    def shell(up):
        s = np.linspace(0, PI / 2, 15)
        dome = np.stack([np.sin(s) ** 0.8 * r, 0.075 + 0.175 * np.cos(s) ** 0.75], 1)
        frill = [(r * 1.0, 0.068), (r * 1.035, 0.058), (r * 1.045, 0.040), (r * 1.035, 0.018), (r * 1.0, 0.004), (r * 0.9, 0.0), (r * 0.72, 0.0)]
        P = revolve(np.vstack([dome, frill]), 64)
        P[0] = (0, 0, 0.25)
        a = np.arctan2(P[..., 1], P[..., 0])
        ruff = fbm(np.stack([np.cos(a) * 6 + seed, np.sin(a) * 6, P[..., 2] * 24], -1), 3)
        w = np.zeros(len(P))
        w[15:20] = 1
        P[..., :2] *= (1 + ruff * 0.045 * w[:, None])[..., None]
        P[1:15] += (fbm(P[1:15] * 2.5 + seed, 2) * 0.012)[..., None]
        if not up:
            P[..., 2] *= -1
        return surf(P, macaron_skin(), tint, uv=[(0, 11, 'pole'), (11, 21, 2)])
    mid = surf(revolve([(r * 0.7, 0.05), (r * 0.93, 0.045), (r * 0.985, 0.0), (r * 0.93, -0.045), (r * 0.7, -0.05)], 48) * [1, 1, 1], frosting('filling', cream, cream, 0.1), uv=None)
    lo, hi = shell(False), shell(True)
    move(hi, (0.012, 0, 0.045), (0, 0, 50))
    move(lo, (0, 0, -0.045))
    move([lo, hi, mid], (0, 0, 0.292))
    return [lo, hi, mid]


def macaron_skin():
    def build(n, p):
        c = _tint(n)
        o = n.obj()
        u, v = _param(n)
        frill = n.range(u, 0.545, 0.575, smooth=True)
        deep = n.mix(1.0, c, c, 'MULTIPLY')
        speck = n.range(n.noise(o, 55, 2), 0.66, 0.70, 0, 0.35)
        col = n.mix(n.range(n.noise(o, 2.5, 3), 0.35, 0.7, 0, 0.35), c, deep)
        col = n.mix(speck, col, deep)
        bub = n.voronoi(o, 26)
        col = n.mix(frill, col, n.mix(n.range(bub, 0.1, 0.5), n.mix(0.35, c, '#fff6e6'), n.mix(0.4, c, deep)))
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], n.range(frill, 0, 1, 0.48, 0.85))
        h = n.math('MULTIPLY', frill, n.range(bub, 0.05, 0.45, 0, 4.0, smooth=True))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', h, n.math('MULTIPLY', n.noise(o, 60, 3), 0.35)), 0.007))
    return material('macaron', build)


def macaron_stack(name, world=0):
    parts = move(macaron('#ff7fae', '#fff0d6', 1), rot=(0, 0, 0))
    parts += move(macaron('#8fdc9a', '#fff0d6', 5), (0.05, 0.03, 0.555), (2, 3, 80))
    parts += move(macaron('#ffe873', '#ff9dc4', 9), (-0.02, 0.02, 1.115), (-3, -5, 200))
    finish(parts, name, world, 1024, glow=0.03)


def macaron_lean(name, world=0):
    parts = move(macaron('#c49bff', '#fff0d6', 3), (-0.16, 0, 0.0), (0, 0, 20))
    parts += move(macaron('#ff9f7a', '#fff6e6', 7), (0.40, -0.12, 0.42), (0, 62, -14))
    finish(parts, name, world, 1024, glow=0.03)


def marshmallow(tint, r=0.36, h=0.56, seed=1):
    s = np.linspace(0, PI, 27)
    prof = np.stack([np.abs(np.sin(s)) ** 0.36 * r, np.sign(np.cos(s)) * np.abs(np.cos(s)) ** 0.5 * h / 2], 1)
    prof[0, 0] = prof[-1, 0] = 0
    prof[:, 0] *= 1 + 0.05 * np.cos(prof[:, 1] / h * PI)
    P = revolve(prof, 44)
    P[1:-1] += (fbm(P[1:-1] * 2.0 + seed * 5, 3) * 0.05)[..., None] * (P[1:-1] / r)
    return surf(P, powder('mallow', 0.85, 60, 0.07, 0.006), tint, uv=[(0, 9, 'pole'), (9, 17, 'strip'), (17, 26, 'endpole')])


def marshmallows(name, world=0):
    parts = [move(marshmallow('#fff4e6', 0.38, 0.60, 1), (-0.30, 0.10, 0.29), (2, 3, 0)),
             move(marshmallow('#ffa6c9', 0.35, 0.58, 2), (0.42, 0.02, 0.34), (90, 0, 62)),
             move(marshmallow('#fff4e6', 0.27, 0.44, 3), (0.02, -0.46, 0.215), (4, -4, 0)),
             move(marshmallow('#b8e6ff', 0.27, 0.42, 4), (-0.10, 0.16, 0.77), (8, 12, 0))]
    finish(parts, name, world, 1024, glow=0.05)


def meringue(name, base, stripe, world=0, r=0.44, h=0.80, seed=0):
    t = np.concatenate([np.linspace(0, 0.9, 34), np.linspace(0.9, 1, 8)[1:]])
    lobes = 7
    nv = lobes * 12
    a = np.arange(nv) / nv * TAU
    rows = []
    for q in t:
        rad = r * (math.sin(min(q * 5.2, PI / 2)) ** 0.6) * (1 - q) ** 0.62 * (1 + 0.18 * math.exp(-((q - 0.12) / 0.12) ** 2))
        rad += 0.022 * (1 - smooth(0.93, 1, q)) * smooth(0.5, 0.8, q)
        tw = a + q * 2.3
        k = 1 - 0.20 * (1 - np.abs(np.cos(a * lobes / 2)) ** 0.7) * (1 - 0.5 * q)
        bend = 0.10 * smooth(0.72, 1, q) ** 1.5
        rows.append(np.stack([np.cos(tw) * rad * k + bend, np.sin(tw) * rad * k, np.full(nv, q * h)], 1))
    P = np.array(rows)
    P[-1] = P[-1].mean(0)
    P[1:-1] += (fbm(P[1:-1] * 7 + seed, 3) * 0.012)[..., None]

    def build(n, p):
        u, v = _param(n)
        wave = n.math('ABSOLUTE', n.math('COSINE', n.math('MULTIPLY', v, PI * lobes)))
        o = n.obj()
        wob = n.math('MULTIPLY', n.math('SUBTRACT', n.noise(o, 6, 3), 0.5), 0.5)
        k = n.range(n.math('ADD', wave, wob), 0.25, 0.62, 1, 0, smooth=True)
        col = n.mix(k, base, stripe)
        col = n.mix(n.range(n.noise(o, 38, 4, 0.7), 0.5, 0.75, 0, 0.35), col, '#fffaf2')
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], 0.78)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.noise(o, 34, 4, 0.65), n.math('MULTIPLY', n.noise(n.comb(n.math('MULTIPLY', v, 60.0), u, 0), 1.2, 2), 0.8)), 0.009))
    o = surf(P, material('meringue', build), uv=[(0, len(P) - 1, 2)])
    finish([o], name, world, 768, glow=0.05, cull=False)


def wafers(name, world=0):
    def roll(r=0.125, L=2.3):
        out = tube([(0, 0, z) for z in np.linspace(-0.25, L, 12)], r, nv=22, up=(0, 1, 0), round_ends=(False, False))
        cap = []
        for q, dz in ((1.0, 0), (0.97, 0.018), (0.86, 0.02), (0.78, 0.004), (0.70, -0.03), (0.45, -0.02), (0.0, -0.006)):
            ring_ = out[-1].copy()
            c = ring_.mean(0)
            cap.append((ring_ - c) * q + c + [0, 0, dz])
        P = np.concatenate([out, cap[1:]])

        def build(n, p):
            u, v = _param(n)
            t = n.math('FRACT', n.math('ADD', n.math('MULTIPLY', u, 1.55), v))
            k = n.math('MULTIPLY', n.range(t, 0.0, 0.05, smooth=True), n.range(t, 0.36, 0.30, smooth=True))
            o = n.obj()
            bake = n.noise(o, 5, 4)
            col = n.mix(n.range(bake, 0.3, 0.7), '#e39a45', '#f8c878')
            col = n.mix(k, col, n.mix(n.range(bake, 0.3, 0.7), '#4a1d0c', '#7a3517'))
            end = n.range(u, L + 0.25 + 0.03, L + 0.25 + 0.06)
            col = n.mix(end, col, '#fff0d8')
            pits = n.voronoi(o, 30)
            n.put(p.inputs['Base Color'], col)
            n.put(p.inputs['Roughness'], n.range(k, 0, 1, 0.62, 0.42))
            edge = n.range(t, 0.0, 0.03, smooth=True)
            n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', pits, 0.5), n.math('ADD', edge, n.math('MULTIPLY', k, 0.5))), 0.010))
        return surf(P, material('wafer', build), uv=[(0, 11, 3), (11, len(P) - 1, 'endpole')])
    parts = [move(roll(0.125, 2.45), (0, 0.05, 0), (-4, 5, 0)),
             move(roll(0.115, 2.0), (0.24, -0.05, 0), (5, 15, 80)),
             move(roll(0.12, 1.65), (-0.22, -0.06, 0), (8, -14, 160))]
    parts.append(move(foot(table_frosting(), 0.26, 0.12, seed=5, wide=1.8), k=(1.35, 1, 1)))
    finish(parts, name, world, 1024, glow=0.02)


def jelly_beans(name, world=0):
    m = gloss('bean', 0.10, speckle=0.0)
    m2 = gloss('bean2', 0.10, speckle=0.5)
    parts = []
    spec = [(RED, (-0.34, 0.10, 0.125), (0, 4, 25)), (YELLOW, (0.12, 0.26, 0.125), (0, 0, -35)), ('#35c46a', (0.40, -0.08, 0.125), (0, -3, 70)),
            (BLUE, (-0.05, -0.24, 0.125), (0, 0, 8)), (ORANGE, (0.05, 0.03, 0.335), (6, 6, 95)), ('#ff7fb8', (-0.62, -0.20, 0.125), (0, 0, 110)), (LILAC, (0.62, 0.30, 0.12), (0, 0, 15))]
    for i, (c, at, rot) in enumerate(spec):
        x = np.linspace(-1, 1, 15)
        path_ = np.stack([x * 0.115, 0.038 * x ** 2 - 0.015, x * 0], 1)
        P = tube(path_, 0.122 * (1 + 0.06 * np.sin(x * 2 + i)), nv=18)
        b = surf(P, m2 if i in (1, 5) else m, c)
        parts.append(move(b, at, (rot[0] + 20 * i, rot[1], rot[2])))
    finish(parts, name, world, 768, glow=0.06)


def donut(name, world=0):
    R, r = 0.60, 0.285
    nu, nv = 90, 32
    th = np.arange(nu) / nu * TAU
    ph = np.arange(nv) / nv * TAU

    def torus(t, p, rr):
        k = R + rr * np.cos(p)
        return np.stack([np.cos(t) * k, np.sin(t) * k, rr * np.sin(p) * 0.92], -1)
    T, F_ = np.meshgrid(np.append(th, TAU), ph, indexing='ij')
    P = torus(T, F_, r)
    lump = fbm(np.stack([np.cos(T) * 1.6, np.sin(T) * 1.6, F_ * 0 + 3], -1), 2) * 0.03
    P[..., 2] += lump * np.sin(F_)

    def dough(n, p):
        u, v = _param(n)
        o = n.obj()
        f = n.noise(o, 4, 4)
        band = n.range(n.math('ABSOLUTE', n.math('SUBTRACT', n.math('ABSOLUTE', n.math('SUBTRACT', v, 0.5)), 0.5)), 0.03, 0.12, 1, 0, smooth=True)
        col = n.mix(n.range(f, 0.3, 0.7), '#c9782c', '#e29a48')
        col = n.mix(n.math('MULTIPLY', band, 0.8), col, '#ffdf9e')
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], 0.7)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.noise(o, 22, 4), n.voronoi(o, 28)), 0.012))
    body = surf(P, material('dough', dough), uv=[(0, nu, 5)])
    # Icing: a skin over the top half with a runny edge.
    a = np.append(th, TAU)
    outer = 0.42 - 0.42 * (0.5 + 0.5 * np.sin(a * 7 + 0.8 * np.sin(a * 2))) * (0.6 + 0.4 * np.sin(a * 3 + 1)) - 0.04 * np.sin(a * 13)
    inner = PI - 0.50 + 0.30 * (0.5 + 0.5 * np.sin(a * 5 + 1))
    s = np.linspace(0, 1, 26)
    edge = np.minimum(1, np.minimum(s, 1 - s) / 0.14)
    skin = -0.012 + 0.052 * np.sqrt(1 - (1 - edge) ** 2)
    A, S = np.meshgrid(a, s, indexing='ij')
    ang = outer[:, None] + (inner - outer)[:, None] * S
    G = torus(A, ang, r + skin[None, :])
    G[..., 2] += fbm(np.stack([np.cos(A) * 1.6, np.sin(A) * 1.6, A * 0 + 3], -1), 2) * 0.03 * np.sin(ang)

    def icing(n, p):
        o = n.obj()
        c = n.mix(n.range(n.noise(o, 3, 2), 0.3, 0.7), '#3fb6f2', '#6fd0ff')
        n.put(p.inputs['Base Color'], c)
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 9, 3), 0.3, 0.7, 0.14, 0.26))
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 6, 2), 0.012))
    ice = surf(G, material('icing', icing), wrap=False, uv=[(0, nu, 5)])
    # An open skin has no inside, so check which way it faces.
    me = ice.data
    if sum(p.normal.z for p in me.polygons) < 0:
        me.flip_normals()
    parts = [body, ice] + sprinkle_on([ice], 46, gloss('sugar', 0.2), [YELLOW, HOT, CREAM, RED, '#ff9ccb', CREAM], 4, facing=(0, 0, 1), L=0.15, r=0.023, zmin=0.08)
    move(parts, rot=(66, 0, 0))
    move(parts, (0, 0.05, 0.70), (0, 14, 10))
    parts.append(move(foot(table_frosting(), 0.34, 0.11, seed=6, wide=1.5), (0, 0, 0), k=(1.5, 1.0, 1)))
    finish(parts, name, world, 1280, glow=0.03)


PROPS = {
    0: {
        'lolly_big': lambda w: swirl_lolly('lolly_big', 0.86, 3.75, [RED, CREAM, '#ff4f79', CREAM], 0.098, 1.5, (0, 3, 0), bow='#28c3d4'),
        'lolly_rainbow': lambda w: swirl_lolly('lolly_rainbow', 0.66, 2.75, [HOT, YELLOW, AQUA, CREAM], 0.088, 1.15, (3, -5, 0)),
        'lolly_small': lambda w: swirl_lolly('lolly_small', 0.46, 1.85, [ORANGE, CREAM, YELLOW, CREAM], 0.076, 1.7, (-2, 7, 0), res=768),
        'cupcake_tree': lambda w: cupcake('cupcake_tree', '#8fe6b4', '#4fc78d', ('#e3163f', '#fff1dc'), 'star', None, tall=1.42, pearls=0.35, count=54, seed=2, colors=[HOT, YELLOW, CREAM, RED, AQUA]),
        'cupcake_cherry': lambda w: cupcake('cupcake_cherry', '#fff0d6', '#ffd9a8', ('#23bfd6', '#d9fbff'), 'cherry', None, tall=0.95, count=50, seed=5),
        'cupcake_lilac': lambda w: cupcake('cupcake_lilac', '#d3b0ff', '#a878f0', ('#ff5c9e', '#ffffff'), None, None, tall=0.80, dots='#fff6e8', count=26, seed=8, pearls=1.0),
        'gumdrop_red': lambda w: gumdrop('gumdrop_red', '#f0123f', 0.40, 0.62, seed=1),
        'gumdrop_yellow': lambda w: gumdrop('gumdrop_yellow', '#ffd90a', 0.36, 0.56, seed=2),
        'gumdrop_green': lambda w: gumdrop('gumdrop_green', '#1fc257', 0.42, 0.60, seed=3),
        'gumdrop_purple': lambda w: gumdrop('gumdrop_purple', '#9a4dff', 0.34, 0.58, seed=4),
        'candy_cane': lambda w: candy_cane('candy_cane'),
        'mint_wheel': lambda w: mint_wheel('mint_wheel'),
        'mint_pile': lambda w: mint_pile('mint_pile'),
        'macaron_stack': lambda w: macaron_stack('macaron_stack'),
        'macaron_lean': lambda w: macaron_lean('macaron_lean'),
        'marshmallows': lambda w: marshmallows('marshmallows'),
        'meringue': lambda w: meringue('meringue', '#fff5ea', '#ff7fb0'),
        'wafers': lambda w: wafers('wafers'),
        'jelly_beans': lambda w: jelly_beans('jelly_beans'),
        'donut': lambda w: donut('donut'),
    },
}


def build_props(world, names):
    for name in names or PROPS[world]:
        reset(16)
        PROPS[world][name](world)
    assemble(world)


# Picture quality of the props, picked so that each world stays near 6 MB.
QUALITY = {0: 66, 1: 74, 2: 70}


def assemble(world):
    """Every saved prop into one world<k>.glb, each a top-level node at the origin."""
    reset(16)
    objs = []
    for name in PROPS[world]:
        f = os.path.join(MASTERS, f'world{world}', f'{name}.blend')
        if not os.path.exists(f):
            print('  missing', name)
            continue
        with bpy.data.libraries.load(f) as (src, dst):
            dst.objects = [name]
        objs.append(link(dst.objects[0]))
    # Each file brought its own copy of the occlusion group; the exporter wants the plain name.
    groups = [g for g in bpy.data.node_groups if g.name.startswith('glTF Material Output')]
    for g in groups[1:]:
        g.user_remap(groups[0])
        bpy.data.node_groups.remove(g)
    groups[0].name = 'glTF Material Output'
    export_glb(objs, f'scenery/world{world}.glb', QUALITY[world])
    print('TOTAL triangles', sum(tris(o) for o in objs))


# ── The table ───────────────────────────────────────────────────────────────

CENTRE = np.array([5.0, -3.0])      # middle of the board
HALF = 30.0                         # the ground is 60 x 60
TABLE = -1.6

# What goes into studio() for each world, with the colour of its key light. The sun stands in the same place in all.
LIGHT = {0: dict(key='#fff0d9')}


def world_light(world):
    """studio() in the mood of a world. Returns the sun, like studio()."""
    k = dict(LIGHT[world])
    key = k.pop('key')
    sun = studio(**k)
    sun.data.color = srgb(key)[:3]
    bpy.context.scene.world.node_tree.nodes['Window'].inputs['Color'].default_value = srgb(key)
    return sun


GROUND = {
    # base colour, valleys, ridges, how loose bits are spread: (colour, share)
    0: dict(base='#ffa3c9', deep='#ff7db3', pale='#ffc6dc', cream='#ffd3e0', bits=SPRINKLES, pearls='#fff3e4', count=1700, swirl=1.0, seed=11, crisp=1.3, haze='#ffd0d6'),
}


def warp(s):
    """Texture coordinate (-1..1) to distance from the middle: most of the detail goes to the middle."""
    return HALF * s * (0.30 + 0.70 * np.abs(s) ** 2.6)


def unwarp(d):
    t = np.linspace(-1, 1, 4001)
    return np.interp(d, warp(t), t)


def strokes(X, Y, seed, amount):
    """Palette-knife swirls: arcs laid over each other, each a shallow trough with a lip on its outer edge."""
    g = np.random.default_rng(seed)
    H = np.zeros(X.shape, np.float32)
    C = np.zeros(X.shape, np.float32)
    xs, ys = X[0], Y[:, 0]
    todo = []
    for i in range(760):
        far = g.random() < 0.37
        c = g.normal(size=2) * [6.5, 5.0] if not far else g.uniform(-30, 30, 2)
        d = np.hypot(*c)
        w = g.uniform(0.7, 1.5) * (1 + max(0, d - 8) * 0.07)
        if i % 5 == 0 and d < 11:
            w *= 0.55                                    # a few quick flicks of the knife
        R = w * g.uniform(1.3, 3.6)
        todo.append((d, c, w, R, g.uniform(0, TAU), g.uniform(1.6, 4.4), g.choice([-1, 1]), g.uniform(-1, 1), g.uniform(0.7, 1.25), g.integers(1 << 30)))
    order = g.permutation(len(todo))
    for i in order:
        d, c, w, R, a0, span, way, shade, tall, sd = todo[i]
        i0, i1 = np.searchsorted(xs, [c[0] - R - w, c[0] + R + w])
        j0, j1 = np.searchsorted(ys, [c[1] - R - w, c[1] + R + w])
        if i1 - i0 < 4 or j1 - j0 < 4:
            continue
        x, y = X[j0:j1, i0:i1] - c[0], Y[j0:j1, i0:i1] - c[1]
        r = np.hypot(x, y)
        a = ((np.arctan2(y, x) * way - a0) % TAU) / span          # 0..1 along the stroke
        # The knife drifts outwards as it turns, so strokes read as swirls and not rings.
        q = (r - R * (0.80 + 0.25 * np.clip(a, 0, 1.2))) / (w * 0.5)
        mask = smooth(1.04, 0.74, np.abs(q)) * smooth(0, 0.16, a) * smooth(1.0, 0.80, a)
        if not mask.any():
            continue
        lip = np.exp(-((q - 0.70) / np.where(q > 0.70, 0.16, 0.26)) ** 2) + 0.30 * np.exp(-((q + 0.74) / 0.16) ** 2)
        end = np.exp(-((a - 0.84) / 0.07) ** 2) * np.clip(1 - q * q, 0, 1)
        k = np.random.default_rng(sd)
        fine = sum(np.sin(q * f + k.uniform(0, TAU)) / f for f in (8, 13, 21, 34)) * 0.5
        h = w ** 0.7 * tall * (0.100 * lip + 0.026 * q * q + 0.065 * end + 0.034 * fine) * (1 - 0.8 * smooth(9, 14, d))
        H[j0:j1, i0:i1] = H[j0:j1, i0:i1] * (1 - mask) + (H[j0:j1, i0:i1] * 0.25 + h * amount) * mask
        C[j0:j1, i0:i1] = C[j0:j1, i0:i1] * (1 - mask * 0.8) + shade * mask * 0.8
    return H, C


def coarse(X, Y, step, f):
    """Works out slow noise on every step-th texel and blends in between."""
    n = X.shape[0]
    at = np.arange(0, n + step - 1, step).clip(0, n - 1)
    A = f(X[np.ix_(at, at)], Y[np.ix_(at, at)])
    p_ = np.arange(n)
    B = np.stack([np.interp(p_, at, row) for row in A])
    i = np.searchsorted(at, p_, 'right').clip(1, len(at) - 1)
    w = ((p_ - at[i - 1]) / np.maximum(1, at[i] - at[i - 1]))[:, None]
    return (B[i - 1] * (1 - w) + B[i] * w).astype(np.float32)


def frosted(X, Y, g):
    """World 0: buttercream. Returns height, tone (-1 deep .. 1 creamy) and extra coats (mask, colour, roughness)."""
    H, C = strokes(X, Y, g['seed'], g['swirl'])
    return np.maximum(H, 0), C, []


def hills(X, Y, seed, swirl=0.34):
    """Big soft dollops all round, low towards the camera, then down out of sight at the rim."""
    g = np.random.default_rng(seed + 5)
    r = np.hypot(X, Y * 1.12)
    H = np.zeros(X.shape, np.float32)
    n = 13
    for i in range(n):
        a = i / n * TAU + g.uniform(-0.15, 0.15)
        front = max(0.0, -math.sin(a))               # the camera stands on this side
        d = g.uniform(14.5, 18.5) + 6.0 * front
        c = np.array([math.cos(a) * d * 1.05, math.sin(a) * d])
        wide, tall = g.uniform(3.6, 5.6), g.uniform(1.5, 3.1) * (1 - 0.65 * front)
        dx, dy = X - c[0], Y - c[1]
        q = np.hypot(dx, dy) / wide
        # A round scoop that eases into the table, with a soft-serve spiral up it.
        dome = tall * np.maximum(0, 1 - (q / 1.25) ** 2) ** 1.35
        turn = (np.arctan2(dy, dx) / TAU + q * 2.6 + i * 0.37) % 1
        dome += swirl * tall ** 0.5 * (np.sin(turn * PI) ** 1.4 - 0.4) * smooth(1.2, 0.75, q)
        e = np.exp(np.clip(dome, -9, 9) * 2.2)
        H = H + e - 1
    H = np.log1p(H) / 2.2                            # a soft union, so dollops melt together
    H += 1.4 * smooth(10, 21, r) * (1 - 0.7 * smooth(0, -20, Y))
    edge = np.maximum(np.abs(X), np.abs(Y))
    return H * smooth(29.5, 24.5, edge) - 7.0 * smooth(23.5, 30, np.maximum(edge, np.hypot(X, Y) * 0.88)) ** 1.5


def ground(world):
    g = GROUND[world]
    N = 4096
    s = (np.arange(N) + 0.5) / N * 2 - 1
    line = warp(s)
    X, Y = np.meshgrid(line, line)                   # offsets from the middle; Y is Blender +y
    big = hills(X, Y, g['seed'], g.get('spiral', 0.34))
    H, C, coats = g.get('relief', frosted)(X, Y, dict(g, big=big))
    Z = (TABLE + H + big).astype(np.float32)

    # Low mesh: every so many texels, slightly smoothed so it carries the ridges without steps.
    M = 184
    t = np.linspace(-1, 1, M + 1)
    px = np.clip((t + 1) / 2 * N - 0.5, 0, N - 1)

    def blur(A, k):
        for axis in (0, 1):
            c = np.cumsum(np.concatenate([np.repeat(np.take(A, [0], axis), k + 1, axis), A, np.repeat(np.take(A, [-1], axis), k, axis)], axis), axis, dtype=np.float64)
            hi = np.take(c, np.arange(2 * k + 1, c.shape[axis]), axis)
            A = ((hi - np.take(c, np.arange(0, c.shape[axis] - 2 * k - 1), axis)) / (2 * k + 1)).astype(np.float32)
        return A

    def sample(A, u, v):
        i0, j0 = np.floor(u).astype(int), np.floor(v).astype(int)
        i1, j1 = np.minimum(i0 + 1, N - 1), np.minimum(j0 + 1, N - 1)
        fu, fv = u - i0, v - j0
        return (A[j0, i0] * (1 - fu) + A[j0, i1] * fu) * (1 - fv) + (A[j1, i0] * (1 - fu) + A[j1, i1] * fu) * fv
    U_, V_ = np.meshgrid(px, px)
    low = sample(blur(blur(Z, 9), 6), U_, V_)
    gx, gy = np.meshgrid(warp(t), warp(t))
    verts = np.stack([gx + CENTRE[0], gy + CENTRE[1], low], -1).reshape(-1, 3)
    k = np.arange(M * (M + 1)).reshape(M, M + 1)[:, :-1].ravel()
    faces = np.stack([k, k + 1, k + M + 2, k + M + 1], 1)
    reset(16)
    uv = np.stack(np.meshgrid((t + 1) / 2, (t + 1) / 2), -1).reshape(-1, 2)
    o = mesh('ground', verts, faces, uv[faces].reshape(-1, 2))

    # Normal map: the fine surface as seen from the smooth low one, worked out directly.
    d = np.gradient(line)
    # Slopes a touch stronger than they are, so the swirls catch the light.
    k_ = g.get('crisp', 1.0)
    fx, fy = np.gradient(Z, axis=1) / d[None, :], np.gradient(Z, axis=0) / d[:, None]
    bx, by = np.gradient(big, axis=1) / d[None, :], np.gradient(big, axis=0) / d[:, None]
    sx, sy = (fx - bx) * k_, (fy - by) * k_
    ease = 1 / np.sqrt(1 + (np.hypot(sx, sy) / g.get('steep', 0.95)) ** 2)      # no slope so steep that it turns black
    fx, fy = bx + sx * ease, by + sy * ease
    nor = np.empty(len(verts) * 3, np.float32)
    o.data.vertices.foreach_get('normal', nor)
    nor = nor.reshape(M + 1, M + 1, 3)
    grid = (np.arange(N) + 0.5) / N * M
    i0 = np.minimum(grid.astype(int), M - 1)
    f = (grid - i0).astype(np.float32)
    L = np.empty((N, N, 3), np.float32)
    for c in range(3):
        A = nor[..., c]
        row = A[:, i0] * (1 - f) + A[:, i0 + 1] * f
        L[..., c] = row[i0] * (1 - f[:, None]) + row[i0 + 1] * f[:, None]
    L /= np.linalg.norm(L, axis=2, keepdims=True)
    D = np.stack([-fx, -fy, np.ones_like(fx)], -1)
    D /= np.linalg.norm(D, axis=2, keepdims=True)
    T = np.stack([L[..., 2], np.zeros_like(fx), -L[..., 0]], -1)      # tangent along +x on the low surface
    T /= np.linalg.norm(T, axis=2, keepdims=True)
    B = np.cross(L, T)
    n3 = np.stack([(D * T).sum(2), (D * B).sum(2), (D * L).sum(2)], -1)
    n3[..., 2] = np.maximum(n3[..., 2], 0.05)
    n3 /= np.linalg.norm(n3, axis=2, keepdims=True)

    cavity = np.clip((Z - blur(Z, 26)) / (0.05 + 0.012 * np.hypot(X, Y)), -1, 1)
    tight = np.clip((Z - blur(Z, 8)) / 0.03, -1, 1)
    ao = np.clip(1 + 0.45 * np.minimum(cavity, 0) + 0.25 * np.minimum(tight, 0), 0.35, 1)
    lin = {q: np.array(srgb(g[q])[:3], np.float32) for q in ('base', 'deep', 'pale', 'cream')}
    mix = lambda a, b, w: a + (b - a) * w[..., None]
    col = mix(np.broadcast_to(lin['base'], (N, N, 3)), lin['cream'], np.clip(C, 0, 1) * 0.75)
    col = mix(col, lin['deep'], np.clip(-C, 0, 1) * 0.45)
    col = mix(col, lin['deep'], np.clip(-cavity, 0, 1) * 0.85)
    col = mix(col, lin['pale'], np.clip(cavity, 0, 1) ** 1.5 * 0.65)
    rough = g.get('rough', 0.44) - 0.16 * np.clip(cavity, 0, 1) + 0.14 * np.clip(-cavity, 0, 1)
    for mask, tone, shine in coats:
        t_ = srgb(tone)[:3] if isinstance(tone, str) else tone
        col = mix(col, np.broadcast_to(np.array(t_, np.float32), col.shape), mask)
        rough = rough + (shine - rough) * mask
    # The distance softens into the colour of the sky.
    col = mix(col, np.array(srgb(g['haze'])[:3], np.float32), smooth(12, 30, np.hypot(X, Y)) * 0.55)

    def image(name, A, size, colour):
        q = N // size
        A = A.reshape(size, q, size, q, 3).mean((1, 3))
        if colour:
            A = np.where(A <= 0.0031308, A * 12.92, 1.055 * np.maximum(A, 1e-6) ** (1 / 2.4) - 0.055)
        im = bpy.data.images.new(name, size, size)
        im.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
        im.pixels.foreach_set(np.concatenate([A, np.ones((size, size, 1))], 2).astype(np.float32).ravel())
        im.filepath_raw = path('build', 'textures', f'{name}.png')
        im.file_format = 'PNG'
        im.save()
        return im
    m = textured(f'w{world}_ground', image(f'w{world}_ground_color', col, 2048, True),
                 image(f'w{world}_ground_normal', n3 * 0.5 + 0.5, 4096, False),
                 image(f'w{world}_ground_orm', np.stack([ao, rough, ao * 0], -1), 1024, False))
    m.name = f'w{world}_ground'
    glow_through(m, g.get('glow', 0.06))
    o.data.materials.append(m)
    bits = scatter(o, g)
    bpy.ops.wm.save_as_mainfile(filepath=path('build', 'masters', f'world{world}', 'ground.blend'), compress=True)
    select([o] + bits)
    out = path('public', 'models', 'scenery', f'ground{world}.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_image_format='WEBP',
                              export_image_quality=g.get('quality', 80), export_animations=False)
    print(f'GROUND {tris(o)} triangles + {len(bits)} bits of {tris(bits[0])}; {os.path.getsize(out) / 1e6:.2f} MB')


def scatter(o, g):
    """Loose sprinkles and pearls, dropped by the handful. Copies share one mesh per colour, so the GLB
    stays small and the game can draw each colour in one go."""
    r = np.random.default_rng(g['seed'] + 1)
    tree = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get())
    L, w = 0.17, 0.026
    rows = [(-L / 2, 0), (-L / 2 + w * 0.35, w * 0.8), (-L / 2 + w * 1.1, w), (L / 2 - w * 1.1, w), (L / 2 - w * 0.35, w * 0.8), (L / 2, 0)]
    a = np.arange(6) / 6 * TAU
    P = np.stack([np.stack([np.full(6, x), np.cos(a) * q, np.sin(a) * q], 1) for x, q in rows])
    kinds = []
    for c in g['bits']:
        s = surf(P, material('sprinkle_' + c[1:], Base_Color=c, Roughness=0.25), name='sprinkle')
        kinds.append(s)
    pearl = ball(material('pearl', Base_Color=g['pearls'], Roughness=0.18), g['pearls'], 0.045, 7, 9)
    for k in kinds + [pearl]:
        k.data.uv_layers.remove(k.data.uv_layers[1])
        k.data.uv_layers.remove(k.data.uv_layers[0])
        k.data.color_attributes.remove(k.data.color_attributes[0])
    out, piles = [], []
    for _ in range(60):
        c = r.normal(size=2) * [6.0, 4.6]
        piles.append((c, r.uniform(0.35, 1.5), r.uniform(0.5, 2.0)))
    odds = np.array([p[2] * p[1] for p in piles])
    odds /= odds.sum()
    while len(out) < g['count']:
        if r.random() < 0.20:
            p = r.uniform(-1, 1, 2) * [13.5, 11]
        else:
            c, s, _ = piles[r.choice(len(piles), p=odds)]
            p = c + r.normal(size=2) * s
        hit, N, *_ = tree.ray_cast(Vector((p[0] + CENTRE[0], p[1] + CENTRE[1], 9)), Vector((0, 0, -1)))
        if hit is None:
            continue
        is_pearl = r.random() < 0.13
        src = pearl if is_pearl else kinds[int(r.integers(len(kinds)))]
        x = bpy.data.objects.new(src.name, src.data)
        link(x)
        t = Matrix.Rotation(r.uniform(0, TAU), 3, N) @ N.orthogonal().normalized()
        t = (t + N * r.uniform(-0.12, 0.25)).normalized()
        b = N.cross(t).normalized()
        k = r.uniform(0.85, 1.15) * (r.choice([0.7, 1.0, 1.35]) if is_pearl else 1)
        x.matrix_world = Matrix.LocRotScale(hit + N * (0.036 if is_pearl else 0.018) * k, Matrix((t, b, t.cross(b))).transposed().to_quaternion(), Vector((k, k, k)))
        out.append(x)
    for k in kinds + [pearl]:
        bpy.data.objects.remove(k)
    return out


# ── Where things stand ──────────────────────────────────────────────────────

# Half widths on the table at scale 1, board units.
FOOT = dict(lolly_big=60, lolly_rainbow=48, lolly_small=36, cupcake_tree=88, cupcake_cherry=88, cupcake_lilac=88, gumdrop_red=43, gumdrop_yellow=39,
            gumdrop_green=45, gumdrop_purple=36, candy_cane=48, mint_wheel=76, mint_pile=84, macaron_stack=54, macaron_lean=84, marshmallows=76,
            meringue=40, wafers=58, jelly_beans=80, donut=90)

# Little still lifes: (prop, right, towards the camera, turn, scale). Tall at the back, small in front.
CLUSTERS = {
    'grove': [('lolly_big', 0, -20, 8, 1.15), ('lolly_rainbow', 150, -70, -12, 1.2), ('lolly_small', -105, 40, 16, 1.15),
              ('gumdrop_red', 70, 72, 0, 1.0), ('gumdrop_yellow', 150, 60, 40, 0.8), ('meringue', -20, 105, 0, 0.85)],
    'bakery': [('cupcake_tree', 0, 0, 0, 1.2), ('cupcake_cherry', 205, 40, 60, 0.95), ('macaron_stack', -170, 40, 0, 0.95),
               ('gumdrop_purple', 105, 128, 0, 0.9), ('jelly_beans', -75, 160, 20, 0.72)],
    'fair': [('donut', 0, 0, -6, 1.2), ('lolly_rainbow', 95, -115, 10, 1.3), ('mint_wheel', 178, 40, -18, 0.85), ('marshmallows', -170, 45, 20, 0.85),
             ('gumdrop_green', 75, 118, 0, 0.8)],
    'canes': [('candy_cane', 0, 0, 12, 1.25), ('candy_cane', 105, -35, 188, 1.0), ('mint_pile', 45, 118, 0, 0.85), ('gumdrop_red', -95, 70, 0, 1.05), ('meringue', 150, 95, 0, 0.9)],
    'cafe': [('wafers', 0, 0, 0, 1.2), ('cupcake_lilac', 165, 40, 0, 1.0), ('macaron_lean', -30, 135, 10, 0.85), ('meringue', -125, 40, 0, 1.1), ('gumdrop_yellow', 90, 165, 0, 0.75)],
    'pops': [('lolly_small', 0, 0, -10, 1.3), ('lolly_rainbow', -95, -60, 14, 1.0), ('mint_wheel', 80, 62, 14, 0.8), ('gumdrop_purple', -40, 85, 0, 0.95)],
    'pair': [('cupcake_cherry', 0, 0, 20, 1.05), ('candy_cane', 135, -50, 170, 1.05), ('gumdrop_green', 115, 75, 0, 0.95), ('jelly_beans', -30, 140, 50, 0.7)],
    'stack': [('macaron_stack', 0, 0, 30, 1.15), ('cupcake_lilac', -165, -40, 0, 1.05), ('marshmallows', 125, 45, 200, 0.85), ('gumdrop_red', -30, 105, 0, 0.85)],
    # low things, safe in front of the course
    'beans': [('jelly_beans', 0, 0, 0, 0.75), ('gumdrop_yellow', 105, -10, 0, 0.75), ('meringue', -95, 15, 0, 0.7)],
    'mints': [('mint_pile', 0, 0, 30, 0.8), ('gumdrop_purple', -105, 10, 0, 0.75), ('gumdrop_green', 100, 30, 0, 0.65)],
    'soft': [('marshmallows', 0, 0, 160, 0.62), ('gumdrop_red', 95, 20, 0, 0.7)],
    'drops': [('gumdrop_green', 0, 0, 0, 0.8), ('gumdrop_red', 78, 26, 0, 0.68), ('gumdrop_yellow', -62, 40, 0, 0.6)],
    'alone': [('macaron_lean', 0, 0, 200, 0.7), ('gumdrop_purple', -100, 20, 0, 0.6)],
}

# Per hole: (cluster, side, along 0..1, distance from the course, size, mirrored). Distances count from the
# fairway's box: 'back' away from the camera, 'left' and 'right' beside it, 'front' towards the camera.
SETS = {
    1: [('grove', 'back', 0.06, 190, 1.0, 0), ('bakery', 'back', 0.52, 230, 1.0, 1), ('fair', 'back', 0.93, 200, 1.0, 0), ('cafe', 'left', 0.35, 230, 0.95, 0),
        ('canes', 'right', 0.30, 220, 1.0, 1), ('pops', 'back', 0.29, 420, 1.2, 0), ('stack', 'back', 0.75, 470, 1.25, 0), ('mints', 'front', 0.02, 170, 1, 0), ('drops', 'front', 0.95, 160, 1, 1)],
    2: [('bakery', 'back', 0.10, 200, 1.0, 0), ('grove', 'back', 0.48, 210, 1.0, 1), ('cafe', 'back', 0.90, 210, 1.0, 1), ('canes', 'left', 0.30, 210, 1.0, 0),
        ('pair', 'right', 0.25, 220, 1.0, 0), ('fair', 'back', 0.72, 480, 1.25, 1), ('stack', 'back', 0.27, 460, 1.2, 0), ('soft', 'inside', (430, 330), 0, 0.95, 0),
        ('drops', 'inside', (640, 380), 0, 1.1, 1), ('beans', 'inside', (820, 350), 0, 1.0, 0), ('alone', 'inside', (520, 520), 0, 0.9, 1)],
    3: [('fair', 'back', 0.05, 200, 1.0, 1), ('canes', 'back', 0.40, 190, 1.0, 0), ('grove', 'back', 0.74, 200, 1.05, 0), ('stack', 'back', 0.99, 330, 1.1, 1), ('bakery', 'back', 0.22, 470, 1.25, 0),
        ('pops', 'left', 0.40, 200, 1.0, 1), ('cafe', 'right', 0.45, 220, 0.95, 1), ('beans', 'front', 0.03, 160, 1, 0), ('soft', 'front', 0.97, 160, 1, 0)],
    4: [('cafe', 'back', 0.05, 200, 1.0, 1), ('bakery', 'back', 0.36, 220, 1.0, 0), ('pops', 'back', 0.66, 190, 1.1, 0), ('grove', 'back', 0.96, 230, 1.05, 1), ('canes', 'back', 0.55, 480, 1.25, 1),
        ('stack', 'left', 0.35, 230, 1.0, 1), ('fair', 'right', 0.45, 230, 0.95, 1), ('drops', 'front', 0.04, 160, 1, 0), ('mints', 'front', 0.95, 170, 1, 1)],
    5: [('grove', 'back', 0.10, 200, 1.05, 0), ('fair', 'back', 0.47, 210, 1.0, 1), ('bakery', 'back', 0.85, 230, 1.0, 1), ('pair', 'left', 0.45, 230, 1.0, 1), ('pops', 'right', 0.35, 210, 1.0, 0),
        ('cafe', 'back', 0.28, 480, 1.2, 0), ('canes', 'back', 0.68, 470, 1.3, 0), ('soft', 'front', 0.03, 160, 1, 1), ('beans', 'front', 0.96, 165, 1, 0)],
    6: [('canes', 'back', 0.07, 185, 1.05, 0), ('grove', 'back', 0.34, 230, 1.05, 1), ('bakery', 'back', 0.66, 215, 1.0, 0), ('pops', 'back', 0.95, 200, 1.15, 0), ('fair', 'left', 0.25, 240, 1.0, 1),
        ('cafe', 'right', 0.25, 235, 1.0, 0), ('stack', 'back', 0.18, 480, 1.25, 0), ('pair', 'back', 0.83, 490, 1.25, 1), ('mints', 'front', 0.03, 165, 1, 0), ('alone', 'front', 0.95, 165, 1, 0)],
}
# Further off, on the slopes and hills, the same for every hole of a world: (prop, board x, board y, turn, scale).
SKYLINE = {0: [('lolly_big', -470, -760, 14, 1.35), ('lolly_rainbow', -330, -850, -6, 1.3), ('gumdrop_red', -400, -660, 0, 1.2), ('cupcake_tree', -60, -1000, 0, 1.55), ('cupcake_cherry', 170, -1050, 0, 1.3),
               ('candy_cane', 420, -960, 10, 1.5), ('candy_cane', 530, -1000, 186, 1.25), ('gumdrop_yellow', 480, -850, 0, 1.2), ('lolly_big', 790, -1020, -10, 1.5), ('lolly_small', 930, -930, 12, 1.5), ('macaron_stack', 1080, -990, 0, 1.4),
               ('cupcake_tree', 1360, -830, 0, 1.45), ('wafers', 1530, -640, 0, 1.4), ('meringue', 1420, -540, 0, 1.6), ('cupcake_lilac', 1610, -330, 0, 1.4), ('lolly_rainbow', 1640, 40, -45, 1.4), ('gumdrop_green', 1540, 170, 0, 1.3),
               ('donut', -660, -480, 25, 1.4), ('mint_wheel', -720, -240, 30, 1.3), ('cupcake_cherry', -760, 40, 0, 1.4), ('lolly_small', -690, 260, 40, 1.6), ('marshmallows', -620, 420, 0, 1.2)]}
SKYLINE_SOUR = {}      # the same for holes 19 to 36, from scenery_sour.py


def layout(world, only=()):
    """Place each hole's clusters, nudged outwards until nothing touches the course or a neighbour.
    only: hole numbers; everything else in layout.json stays as it is. Without them, all holes of the world."""
    reset(4)
    # How far each prop really reaches from its middle, arms and bows included. The first 18 holes were set by FOOT alone.
    reach = {}
    for o in load(os.path.join(MODELS, 'scenery', f'world{world}.glb')):
        if o.type == 'MESH':
            reach[o.name] = max(math.hypot(v.co.x, v.co.y) for v in o.data.vertices) / U
    reset(4)
    with bpy.data.libraries.load(os.path.join(MASTERS, f'world{world}', 'ground.blend')) as (src, dst):
        dst.objects = ['ground']
    g = link(dst.objects[0])
    tree = BVHTree.FromObject(g, bpy.context.evaluated_depsgraph_get())

    def height(x, y, r, low=0.6):
        """Lowest table height under a round foot, board units, so nothing floats."""
        z = []
        for a in np.linspace(0, TAU, 9)[:-1]:
            q = tree.ray_cast(Vector(to3(x + math.cos(a) * r, y + math.sin(a) * r, 2000)), Vector((0, 0, -1)))[0]
            z.append(q.z / U if q else TABLE / U)
        return min(z) * low + sum(z) / len(z) * (1 - low)
    file = path('public', 'models', 'scenery', 'layout.json')
    out = {}
    if os.path.exists(file):
        with open(file) as f:
            out = json.load(f)
    all_holes = holes()
    for nr, h in enumerate(all_holes, 1):
        if h['world'] != world or nr not in SETS or (only and nr not in only):
            continue
        F, fx, fy, st = distance_field(h['fairway'], 6.0, 900)
        P = np.vstack([np.asarray(p)[:, :2] for p in h['fairway']])
        (x0, y0), (x1, y1) = P.min(0), P.max(0)

        def gap(x, y):
            i, j = int(round((x - fx) / st)), int(round((y - fy) / st))
            return F[j, i] if 0 <= j < F.shape[0] and 0 <= i < F.shape[1] else 900.0
        g_ = np.random.default_rng(nr * 31)
        placed, lost = [], 0
        for name, side, t, dist, size, flip in SETS[nr]:
            if side == 'back':
                c, way = (x0 + (x1 - x0) * t, y0 - dist), (0.0, -1.0)
            elif side == 'front':
                c, way = (x0 + (x1 - x0) * t, y1 + dist), (0.0, 1.0)
            elif side == 'left':
                c, way = (x0 - dist, y0 + (y1 - y0) * t), (-1.0, -0.15)
            elif side == 'right':
                c, way = (x1 + dist, y0 + (y1 - y0) * t), (1.0, -0.15)
            else:
                c, way = t, (0.0, 0.0)
            size = size * 0.86 if side == 'back' else size * 0.94
            for prop, dx, dy, turn, k in CLUSTERS[name]:
                k *= size * g_.uniform(0.95, 1.06)
                r = FOOT[prop] * k
                wide = max(r, reach[prop] * k) if nr > 18 else r
                x = c[0] + (-dx if flip else dx) * size + g_.uniform(-8, 8)
                y = c[1] + dy * size + g_.uniform(-8, 8)
                for step in range(40):
                    near = min([math.hypot(x - q['x'], y - q['y']) - (r + q['_r']) * 0.93 for q in placed] or [99])
                    # Tall things stay out of the strip in front of the course.
                    if gap(x, y) >= (69 if nr > 18 else 65) + wide and near >= 0:
                        break
                    if side == 'inside':
                        a = g_.uniform(0, TAU)
                        x, y = x + math.cos(a) * 14, y + math.sin(a) * 14
                    else:
                        x, y = x + way[0] * 9, y + way[1] * 9
                else:
                    lost += 1
                    continue
                placed.append(dict(prop=prop, x=round(x), y=round(y), z=round(height(x, y, r * 0.7) - 2, 1), rot=round((-turn if flip else turn) + g_.uniform(-9, 9)), scale=round(k, 2), _r=r))
        far = SKYLINE.get(world, [])
        if nr > 18:
            far = [(p, 1000 - x, y, -a, k) if nr % 2 == 0 else (p, x, y, a, k) for p, x, y, a, k in SKYLINE_SOUR[world]]
        for prop, x, y, turn, k in far:
            r = FOOT[prop] * k
            # Slide to the most level spot nearby, so a slope doesn't swallow one side.
            spots = [(x + dx, y + dy) for dx in range(-150, 151, 30) for dy in range(-150, 151, 30)]
            x, y = min(spots, key=lambda q: height(*q, r, 0.0) - height(*q, r, 1.0) + math.hypot(q[0] - x, q[1] - y) * 0.06)
            if gap(x, y) < 200 or any(math.hypot(x - q['x'], y - q['y']) < (r + q['_r']) * 0.9 for q in placed):
                continue
            placed.append(dict(prop=prop, x=x, y=y, z=round(height(x, y, r * 0.9, 0.8) - 3, 1), rot=turn, scale=k, _r=r))
        low = min(gap(q['x'], q['y']) - q['_r'] for q in placed)
        print(f'HOLE {nr}: {len(placed)} props, {lost} left out, nearest edge {low:.0f} from the fairway')
        out[f'{nr:02d}'] = [{k: v for k, v in q.items() if k != '_r'} for q in placed]
    with open(file, 'w') as f:
        f.write('{\n' + ',\n'.join(f'"{k}": {json.dumps(v)}' for k, v in sorted(out.items())) + '\n}\n')


# ── Previews ────────────────────────────────────────────────────────────────

def load(file):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=file)
    return [o for o in bpy.data.objects if o not in before]


def table(world, size=60):
    bpy.ops.mesh.primitive_plane_add(size=size)
    bpy.context.object.data.materials.append(material('tablecloth', lambda n, p: n.put(p.inputs['Normal'], n.bump(n.noise(n.obj(), 1.1, 3), 0.12)), Base_Color=GROUND[world]['base'], Roughness=0.55))


def sheet(world):
    reset(64)
    objs = {o.name: o for o in load(os.path.join(MODELS, 'scenery', f'world{world}.glb')) if o.type == 'MESH'}
    tall = sorted(objs.values(), key=lambda o: -o.dimensions.z)
    per = 7
    y = 0
    for r in range(0, len(tall), per):
        row = tall[r:r + per]
        for i, o in enumerate(row):
            o.location = ((i - (len(row) - 1) / 2) * 2.15, y, 0)
        y -= 2.6
    table(world)
    world_light(world)
    camera((0, -22, 11.5), (0, -1.7, 0.9), 50)
    render(f'scenery_world{world}_sheet.png', 1800, 1100)


def close(world, names):
    reset(96)
    objs = {o.name: o for o in load(os.path.join(MODELS, 'scenery', f'world{world}.glb')) if o.type == 'MESH'}
    table(world)
    world_light(world)
    for o in objs.values():
        o.hide_render = True
    for name in names:
        o = objs[name]
        o.hide_render = False
        h, w = o.dimensions.z, max(o.dimensions.x, o.dimensions.y)
        k = max(h, w * 0.9)
        camera((k * 0.35, -k * 2.3, h * 0.55 + k * 0.75), (0, 0, h * 0.46), 52)
        render(f'scenery_close_{name}.png', 900, 900)
        o.hide_render = True


def dressed(world, nr, views):
    """A hole with everything round it, all from the exported GLBs."""
    s = reset(96)
    load(os.path.join(MODELS, 'scenery', f'ground{world}.glb'))
    kit = {o.name: o for o in load(os.path.join(MODELS, 'scenery', f'world{world}.glb')) if o.type == 'MESH'}
    with open(os.path.join(MODELS, 'scenery', 'layout.json')) as f:
        spots = json.load(f)[f'{nr:02d}']
    n = 0
    for q in spots:
        o = link(bpy.data.objects.new(q['prop'], kit[q['prop']].data))
        o.location = to3(q['x'], q['y'], q['z'])
        o.rotation_euler.z = math.radians(q['rot'])
        o.scale = (q['scale'],) * 3
        n += tris(o)
    for o in kit.values():
        bpy.data.objects.remove(o)
    print(f'DRESSED hole {nr}: {len(spots)} props, {n} triangles')
    h = holes()[nr - 1]
    P = np.vstack([np.asarray(p)[:, :2] for p in h['fairway']])
    (x0, y0), (x1, y1) = P.min(0), P.max(0)
    course(h, nr)
    world_light(world)
    sky_ = os.path.join(ROOT, 'public', 'sky', f'world{world}.webp')
    if os.path.exists(sky_):
        backdrop(sky_)
    c = to3((x0 + x1) / 2, (y0 + y1) / 2)
    wide = (x1 - x0) * U
    for v in views or ['play', 'low', 'wide']:
        if v == 'play':
            yaw, pitch, dist, lens = 90, 38, wide * 1.55, 38
        elif v == 'low':
            yaw, pitch, dist, lens = 128, 14, wide * 1.35, 32
        elif v == 'menu':
            yaw, pitch, dist, lens = 112, 29, wide * 1.45, 36
        else:
            yaw, pitch, dist, lens = 90, 33, wide * 2.5, 38
        a, b = math.radians(yaw), math.radians(pitch)
        camera(c + Vector((math.cos(a) * math.cos(b), -math.sin(a) * math.cos(b), math.sin(b))) * dist, c + Vector((0, 0.5, 0.2)), lens)
        render(f'scenery_hole{nr:02d}_{v}.png', 1920, 1080)


def backdrop(file):
    """Shows the sky picture to the camera only; the light stays as studio() made it."""
    s = bpy.context.scene
    n = Nodes(s.world.node_tree)
    out = next(x for x in n.t.nodes if x.type == 'OUTPUT_WORLD')
    light = out.inputs[0].links[0].from_socket
    im = bpy.data.images.load(file, check_existing=True)
    tex = n.add('ShaderNodeTexEnvironment', {'image': im}, Vector=n.add('ShaderNodeTexCoord').outputs['Generated'])
    bg = n.add('ShaderNodeBackground', Color=tex.outputs[0], Strength=1.0)
    mix = n.add('ShaderNodeMixShader')
    n.link(n.add('ShaderNodeLightPath').outputs['Is Camera Ray'], mix.inputs[0])
    n.link(light, mix.inputs[1])
    n.link(bg.outputs[0], mix.inputs[2])
    n.link(mix.outputs[0], out.inputs[0])


def course(h, nr):
    """The real course with its shared surfaces when it exists, else a plain cake."""
    f = os.path.join(MODELS, 'holes', f'{nr:02d}.glb')
    tex = os.path.join(ROOT, 'public', 'textures', 'surfaces')
    if not os.path.exists(f):
        F = distance_field(h['fairway'])
        for lvl, top, mat in ((22, -6, material('icing', Base_Color='#fff1dc', Roughness=0.5)), (0, 0, material('felt', Base_Color='#35b85c', Roughness=0.9))):
            for loop in contours(F, lvl, 6):
                m = len(loop)
                V = [to3(x, y, top) for x, y in loop] + [to3(x, y, -165) for x, y in loop]
                mesh('cake', V, [list(range(m))[::-1]] + [(i, (i + 1) % m, (i + 1) % m + m, i + m) for i in range(m)], None, mat, smooth=False)
            for i, loop in enumerate(contours(F, 12, 6)):
                sweep(f'rail{i}', [to3(x, y, 8) for x, y in loop], ring(0.12, 16), closed=True, mat=material('rail', Base_Color=RED, Roughness=0.2))
        for q in h.get('loops', []):
            a = np.linspace(0, TAU, 49)[:-1]
            sweep('loop', [to3(q['x'] + math.cos(t) * q['r'], q['y'], q['r'] + math.sin(t) * q['r']) for t in a], ring(0.09, 12), closed=True, mat=material('loop', Base_Color=RED, Roughness=0.2))
        return
    for o in load(f):
        for sl in o.material_slots:
            m = sl.material
            if not m or m.get('dressed'):
                continue
            m['dressed'] = 1
            key = m.name.split('.')[0]
            maps = {k: os.path.join(tex, f'{key}_{k}.webp') for k in ('color', 'normal', 'orm')}
            if not os.path.exists(maps['color']):
                print('  no surface for', key)
                continue
            spec = {}
            if os.path.exists(os.path.join(tex, 'materials.json')):
                with open(os.path.join(tex, 'materials.json')) as j:
                    spec = json.load(j).get(key, {})
            n = Nodes(m.node_tree)
            n.clear()
            p = n.add('ShaderNodeBsdfPrincipled')
            n.link(p.outputs[0], n.add('ShaderNodeOutputMaterial').inputs[0])
            rep = spec.get('repeat', 1)
            rep = rep if isinstance(rep, (int, float)) else 1
            uv = n.vmath('MULTIPLY', n.uv(), (rep, rep, 1))

            def tex_(k, non):
                im = bpy.data.images.load(maps[k], check_existing=True)
                im.colorspace_settings.name = 'Non-Color' if non else 'sRGB'
                return n.add('ShaderNodeTexImage', {'image': im}, Vector=uv).outputs[0]
            n.put(p.inputs['Base Color'], tex_('color', False))
            if os.path.exists(maps['normal']):
                n.put(p.inputs['Normal'], n.add('ShaderNodeNormalMap', Color=tex_('normal', True)).outputs[0])
            if os.path.exists(maps['orm']):
                n.put(p.inputs['Roughness'], n.add('ShaderNodeSeparateColor', Color=tex_('orm', True)).outputs[1])
            p.inputs['Coat Weight'].default_value = spec.get('coat', 0) or 0


def join_worlds():
    """Worlds 1 and 2 build on this file, so they are read last."""
    import importlib
    for k in (1, 2):
        if os.path.exists(os.path.join(ROOT, 'blender', f'scenery_{k}.py')):
            m = importlib.import_module(f'scenery_{k}')
            PROPS[k], GROUND[k], LIGHT[k], SKYLINE[k] = m.PROPS, m.GROUND, m.LIGHT, m.SKYLINE
            FOOT.update(m.FOOT)
            CLUSTERS.update(m.CLUSTERS)
            SETS.update(m.SETS)
            lib = sys.modules['scenery']
            lib.GROUND[k], lib.LIGHT[k] = m.GROUND, m.LIGHT
    m = importlib.import_module('scenery_sour')
    CLUSTERS.update(m.CLUSTERS)
    SETS.update(m.SETS)
    SKYLINE_SOUR.update(m.SKYLINE)


if __name__ == '__main__':
    join_worlds()
    a = args()
    world = int(a[0]) if a else 0
    what, rest = (a[1] if len(a) > 1 else 'all'), a[2:]
    if what in ('all', 'props'):
        build_props(world, rest)
    if what in ('all', 'ground'):
        ground(world)
    if what in ('all', 'layout'):
        layout(world, [int(q) for q in rest])
    if what == 'hole':
        dressed(world, int(rest[0]), rest[1:])
    if what == 'assemble':
        assemble(world)
    if what == 'sheet':
        sheet(world)
    if what == 'close':
        close(world, rest)
