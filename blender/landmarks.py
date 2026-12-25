"""The big candy landmarks of holes 3 to 36 (PLAN.md, "Third part"): windmills, bear, water wheel, castle, train, ...

    tools/blend blender/landmarks.py rough [piece ...]   flat colours, right sizes and node names, seconds each
    tools/blend blender/landmarks.py mill_house_0 ...    the finished piece, baked
    tools/blend blender/landmarks.py check [piece ...]   sizes, nodes and passages of the exported files
    tools/blend blender/landmarks.py show scene ...      small Cycles renders from the exported files

Lengths in here are board units. x and z are the game's x and height; y is Blender's, so the game's board y is -y.
A Model collects parts under node names; its moving nodes get their own origin. Everything that reaches higher than
about 34 and could hide the ball is in a node called top_..., and what is left below has its own icing on top.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pieces import *
import pieces

ROUGH = False

# Materials look things up in each part's own coordinates, from before it was moved into place: a peppermint swirls
# round its own middle, wherever it ends up.
Nodes.obj = lambda self: self.add('ShaderNodeAttribute', {'attribute_name': 'local'}).outputs['Vector']


# ── Materials ───────────────────────────────────────────────────────────────

def ginger_mat(name, light='#dc9148', dark='#a65a20', deep='#6f3410'):
    """Gingerbread: fine crumb, darker where the oven caught the edges, a few pores and specks of spice."""
    def build(n, p):
        o = n.obj()
        crumb = n.noise(o, 60, 7, .62)
        cloud = n.range(n.noise(o, 5, 3), .32, .68, smooth=True)
        c = n.mix(n.range(crumb, .3, .72), dark, light)
        c = n.mix(n.math('MULTIPLY', cloud, .35), c, '#c4742c')
        pores = n.range(n.voronoi(o, 62), .08, .22, 1, 0, smooth=True)
        c = n.mix(n.math('MULTIPLY', pores, .45), c, deep)
        # Baked edges: browner on every rounded rim.
        edge = n.add('ShaderNodeAmbientOcclusion', {'samples': 12, 'only_local': True, 'inside': True}, Distance=.035).outputs['AO']
        c = n.mix(n.range(edge, .55, .95, 0, .45, smooth=True), c, deep)
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .06), .55), c, deep))
        n.put(p.inputs['Roughness'], n.range(crumb, .3, .7, .82, .64))
        n.put(p.inputs['Normal'], n.bump(n.math('SUBTRACT', crumb, n.math('MULTIPLY', pores, .5)), .012))
    return material(name, build)


def wafer_mat(name, light='#fbd898', dark='#d99a48', pitch=6.0):
    """Ice-cream wafer: a fine pressed grid."""
    def build(n, p):
        o = n.obj()
        crumb = n.noise(o, 80, 6, .6)
        cut = n.math('MAXIMUM', *[n.range(n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('ADD', n.math('MULTIPLY', n.sep(o, k), 100 / pitch), 50.5)), .5)), .30, .44, smooth=True) for k in (0, 1)])
        c = n.mix(n.range(crumb, .3, .7), dark, light)
        c = n.mix(n.math('MULTIPLY', cut, .5), c, '#b8732a')
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .04), .5), c, '#9c5a1c'))
        n.put(p.inputs['Roughness'], n.range(crumb, .3, .7, .74, .58))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', cut, -1), n.math('MULTIPLY', crumb, .35)), .006))
    return material(name, build)


def piping_mat(name, col='#fffaf0', fold='#efc9a4', pitch=5.0):
    """Icing from a star nozzle, laid down as a twisted rope."""
    def build(n, p):
        uv, o = param(n), n.obj()
        ph = n.math('ADD', n.math('MULTIPLY', n.sep(uv, 1), 100 / pitch), n.sep(uv, 0))
        d = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('ADD', ph, 40)), .5))
        fat = n.math('SQRT', n.math('MAXIMUM', n.math('SUBTRACT', 1, n.math('MULTIPLY', n.math('MULTIPLY', d, d), 3.9)), 0))
        c = n.mix(n.range(fat, .15, .8, .75, 0, smooth=True), col, fold)
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .04), .6), c, fold))
        n.put(p.inputs['Roughness'], .5)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', fat, n.math('MULTIPLY', n.noise(o, 60, 3), .15)), .016))
    return material(name, build)


def gummy_mat(name, thin='#ff3a46', thick='#cf0d2c', glint='#ff6a58', depth=.35):
    """Fruit gum: light comes through where it is thin, so ears and rims glow and the belly is deep red."""
    def build(n, p):
        o = n.obj()
        t = n.add('ShaderNodeAmbientOcclusion', {'samples': 24, 'only_local': True, 'inside': True}, Distance=depth).outputs['AO']
        # Looking inwards: much open space means a thick body, little means an ear or a rim that the light gets through.
        c = n.ramp(n.range(t, .15, .95), [(0, glint), (.30, thin), (.68, n_mid(thick, thin)), (1, thick)])
        # Light that came in at the top gathers low down on the far side.
        c = n.mix(n.math('MULTIPLY', n.range(n.sep(o, 2), .42, .02, smooth=True), .5), c, glint)
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .12), .55), c, thick))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 12), .3, .7, .10, .20))
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 7, 3), .012))
    return material(name, build, Emission_Color=thin, Emission_Strength=.07, **GLAZE)


def n_mid(a, b):
    f = lambda h: [int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)]
    return '#' + ''.join(f'{(x + y) // 2:02x}' for x, y in zip(f(a), f(b)))


def brick_mat(name, light, dark, gap, w=13.0, h=7.0, axis=1):
    """Walls of sugar cubes set in icing. Bricks run along the turn of a lathe (axis None) or a local axis."""
    def build(n, p):
        o = n.obj()
        if axis is None:
            uv = param(n)
            u, v = n.math('MULTIPLY', n.sep(uv, 0), 18), n.math('MULTIPLY', n.sep(o, 2), 100 / h)
        else:
            u, v = n.math('MULTIPLY', n.sep(o, 0), 100 / w), n.math('MULTIPLY', n.sep(o, axis), 100 / h)
        row = n.math('FLOOR', n.math('ADD', v, 200))
        u = n.math('ADD', n.math('ADD', u, 200), n.math('MULTIPLY', n.math('FRACT', n.math('MULTIPLY', row, .5)), 1.0))
        cell = n.comb(n.math('FLOOR', u), row, 0)
        pick = n.add('ShaderNodeTexWhiteNoise', Vector=cell).outputs[0]
        du = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', u), .5))
        dv = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('ADD', v, 200)), .5))
        joint = n.math('MAXIMUM', n.range(du, .43, .48, smooth=True), n.range(dv, .37, .46, smooth=True))
        c = n.mix(n.range(pick, .1, .9), light, dark)
        grain, _ = facets(n, o, 90)
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .06), .5), n.mix(joint, c, gap), n_mid(gap, dark)))
        n.put(p.inputs['Roughness'], .5)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', joint, -1), n.math('MULTIPLY', grain, .22)), .010))
    return material(name, build)


def floor_mat(name):
    """The merry-go-round's floor: ten wedges of pink and cream boiled sugar, one of them yellow, inside a striped rim."""
    def build(n, p):
        o = n.obj()
        x, y = n.sep(o, 0), n.sep(o, 1)
        r = n.math('MULTIPLY', n.math('SQRT', n.math('ADD', n.math('MULTIPLY', x, x), n.math('MULTIPLY', y, y))), 100)
        a = n.math('ADD', n.math('DIVIDE', n.math('ARCTAN2', y, x), TAU), 1.0)
        a = n.math('ADD', a, n.math('MULTIPLY', n.range(n.noise(o, 3, 1), .3, .7, -1, 1), .003))
        soft = n.math('DIVIDE', .9, n.math('MAXIMUM', r, 8))
        m = band(n, n.math('MULTIPLY', a, 8), .5, .5, soft)
        pin = n.math('MAXIMUM', band(n, n.math('MULTIPLY', a, 8), .20, .035, .01), band(n, n.math('MULTIPLY', a, 8), .80, .035, .01))
        odd = n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('ADD', a, .0625)), .125)), .0625)
        deep = n.range(n.noise(o, 6, 3), .3, .7, 0, .35)
        c = n.mix(m, n.mix(deep, '#fff6ea', '#ffe6d2'), n.mix(odd, n.mix(deep, '#ff8db8', '#f0629a'), n.mix(deep, '#ffd02e', '#f7a516')))
        c = n.mix(pin, c, '#f0508c')
        ring_ = n.math('MULTIPLY', n.range(r, 42, 43, smooth=True), n.range(r, 47, 46, smooth=True))
        c = n.mix(ring_, c, '#ff5c93')
        rim = n.range(r, 156.5, 157.2, smooth=True)
        c = n.mix(rim, c, n.mix(band(n, n.math('MULTIPLY', a, 60), .5, .5, .05), '#fff6ea', '#e8294f'))
        n.put(p.inputs['Base Color'], c)
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 20), .3, .7, .10, .2))
        groove = n.math('MULTIPLY', n.range(r, 155, 156.3, smooth=True), n.range(r, 157.8, 156.8, smooth=True))
        n.put(p.inputs['Normal'], n.bump(n.math('SUBTRACT', n.math('MULTIPLY', m, .4), groove), .005))
    return material(name, build)


def granite_mat(name):
    """Pressed sugar with specks of violet and blue, like a real curling stone."""
    def build(n, p):
        o = n.obj()
        v = n.add('ShaderNodeTexVoronoi', Vector=o, Scale=95)
        pick = n.sep(v.outputs['Color'], 0)
        c = n.mix(n.range(n.noise(o, 14, 4), .3, .7), '#f3eefb', '#d9d0ee')
        c = n.mix(n.range(pick, .74, .76), c, '#a894d8')
        c = n.mix(n.range(pick, .90, .91), c, '#6f8fd8')
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crease(n, .05), .5), c, '#8c7cbc'))
        n.put(p.inputs['Roughness'], .22)
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 60, 4), .002))
    return material(name, build)


# name: (flat colour for the rough version, class, builder). Parts of one class share one material in the file.
PAL = {
    'ginger': ('#cb8340', 'matte', lambda k: ginger_mat(k)),
    'ginger_b': ('#b36a2c', 'matte', lambda k: ginger_mat(k, '#c67a36', '#8f4a18')),
    'wafer': ('#f1c885', 'matte', lambda k: wafer_mat(k)),
    'choc': ('#5e2c16', 'satin', lambda k: chocolate_mat(k, '#6b3417', '#34150a', .5)),
    'milk': ('#8a4c26', 'satin', lambda k: chocolate_mat(k, '#94522a', '#552a12', .5)),
    'icing': ('#fff7ea', 'matte', lambda k: cream_mat(k, '#fffaf0', '#efc9a4', .35)),
    'snow': ('#ffffff', 'matte', lambda k: cream_mat(k, '#ffffff', '#b9cdf6', .35, .6)),
    'pinkice': ('#ff9dc4', 'matte', lambda k: cream_mat(k, '#ffa6c9', '#e85a92', .35)),
    'yellowice': ('#ffd257', 'matte', lambda k: cream_mat(k, '#ffd65c', '#f09a1c', .35)),
    'piping': ('#fff7ea', 'matte', lambda k: piping_mat(k)),
    'snowpipe': ('#ffffff', 'matte', lambda k: piping_mat(k, '#ffffff', '#b9cdf6')),
    'red': ('#e8294f', 'gloss', lambda k: candy(k, '#ee2348', '#a30a2c', .4, .008)),
    'pink': ('#ff7fb0', 'gloss', lambda k: candy(k, '#ff86b5', '#e23f80', .4, .008)),
    'yellow': ('#ffc21f', 'gloss', lambda k: candy(k, '#ffcb2b', '#ee8f0c', .4, .008)),
    'green': ('#3dbb63', 'gloss', lambda k: candy(k, '#35c465', '#0e7c3c', .4, .008)),
    'blue': ('#5cc8f2', 'gloss', lambda k: candy(k, '#43bdf2', '#0d74c0', .4, .008)),
    'violet': ('#a24dff', 'gloss', lambda k: candy(k, '#a659ff', '#6420c4', .4, .008)),
    'white': ('#fff8ee', 'gloss', lambda k: candy(k, '#fffaf2', '#ecd2c4', .4, .005)),
    'gold': ('#ffb92e', 'gloss', lambda k: candy(k, '#ffbe35', '#c97c12', .3, .006, .2)),
    'foil': ('#ffc23a', 'gloss', lambda k: material(k, Base_Color='#ffc136', Metallic=.85, Roughness=.2, **GLAZE)),
    'mirror': ('#dff1ff', 'gloss', lambda k: material(k, Base_Color='#e2f2ff', Metallic=.95, Roughness=.05, **GLAZE)),
    'liquorice': ('#2a1420', 'gloss', lambda k: candy(k, '#2f1722', '#12060c', .4, .008, .22)),
    'gem_red': ('#e8294f', 'matte', lambda k: jelly_mat(k, '#ff5470', '#d1113a', .16)),
    'gem_yellow': ('#ffc83d', 'matte', lambda k: jelly_mat(k, '#ffe26a', '#f7a70e', .16)),
    'gem_green': ('#3dbb63', 'matte', lambda k: jelly_mat(k, '#7fe08a', '#1ea04c', .16)),
    'gem_blue': ('#5cc8f2', 'matte', lambda k: jelly_mat(k, '#8fdcff', '#1f94dc', .16)),
    'gem_violet': ('#a24dff', 'matte', lambda k: jelly_mat(k, '#c795ff', '#7a2fdc', .16)),
    'gem_orange': ('#ff8a2a', 'matte', lambda k: jelly_mat(k, '#ffb066', '#f0660c', .16)),
    'cane': ('#ef5a72', 'gloss', lambda k: cane(k, 1, 7.0)),
    'mint': ('#f0627a', 'gloss', lambda k: mint(k, radius=.13)),
    'tint': ('#f6f2f0', 'tint', lambda k: candy(k, '#ffffff', '#c9bcc4', .4, .008)),
    'tint_b': ('#dcd4d6', 'tint', lambda k: candy(k, '#ece4e8', '#b0a2ac', .4, .008)),
    'glow': ('#ffb42e', 'glow', lambda k: material(k, Base_Color='#ffae1c', Roughness=.2, Emission_Color='#ff8406', Emission_Strength=.8)),
    'gummy': ('#e8213f', 'gummy', lambda k: gummy_mat(k)),
    'gulp': ('#6d0a22', 'matte', lambda k: candy(k, '#8a0f2c', '#3c0412', .6, .012, .3)),
    'tongue': ('#ff86a8', 'gloss', lambda k: candy(k, '#ff8fb0', '#e8507e', .5, .010, .2)),
    'granite': ('#e6dff5', 'satin', lambda k: granite_mat(k)),
    'grass_ring': ('#5cc8f2', 'gloss', lambda k: candy(k, '#43bdf2', '#1c86d4', .6, .004)),
    'glass': ('#e4f6ff', 'glass', lambda k: material(k, Base_Color='#e4f6ff', Roughness=.05, **CLASS['glass'])),
    'drink_fall': ('#5a2a12', 'drink_fall', lambda k: material(k, Base_Color='#5a2a12', Roughness=.16, **GLAZE)),
    'floor': ('#ffb3cf', 'gloss', lambda k: floor_mat(k)),
    'brick': ('#ffe9ef', 'matte', lambda k: brick_mat(k, '#fff6ee', '#ffd9e4', '#ff9dbf', axis=None)),
    'brick_pink': ('#ffa6c8', 'matte', lambda k: brick_mat(k, '#ffb3d0', '#ff8fb9', '#fff2f4')),
}
CLASS = {
    'matte': dict(), 'gloss': GLAZE, 'satin': dict(Coat_Weight=.4, Coat_Roughness=.2), 'tint': GLAZE,
    'gummy': dict(Emission_Color='#ff3a46', Emission_Strength=.13, **GLAZE),
    'glow': dict(Emission_Color='#ff8406', Emission_Strength=.8),
    'glass': dict(Alpha=.24, **GLAZE), 'drink_fall': GLAZE,
}
_made = {}
PLAIN = ('drink_fall', 'glass')      # no pictures: the game draws the first itself, the second is one colour


def M(key):
    """A material by name from PAL. In the rough version just its colour."""
    if key not in _made:
        flat, kind, build = PAL[key]
        if ROUGH:
            m = material(key, Base_Color=flat, Roughness=.75 if kind == 'matte' else .3, **CLASS[kind])
            if kind in ('tint', 'glow', 'glass', 'drink_fall'):
                m.name = kind
        else:
            m = build(key)
        m['kind'] = kind
        _made[key] = m
    return _made[key]


# ── Shapes, in board units ──────────────────────────────────────────────────

def own(o):
    """Remember where every point is now: the part's own coordinates, for its material."""
    me = o.data
    if 'local' not in me.attributes:
        co = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', co)
        me.attributes.new('local', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', co)
    return o


def put(o, at=(0, 0, 0), rot=None, scale=None):
    return move(own(o), tuple(a * U for a in at), rot, scale)


def on(o, at, u, v):
    """Lay a flat part on a plane: its x runs along u, its y along v, its z along u x v."""
    u, v = (np.asarray(a, float) for a in (u, v))
    u = u / np.linalg.norm(u)
    v = v - u * (u @ v)
    v = v / np.linalg.norm(v)
    w = np.cross(u, v)
    return put(o, at, Matrix([[u[i], v[i], w[i], 0] for i in range(3)] + [[0, 0, 0, 1]]))


def clone(o):
    n = o.copy()
    n.data = o.data.copy()
    return link(n)


def spin(name, prof, mat, n=32, **k):
    return own(lathe(name, np.asarray(prof, float) * U, M(mat), n, **k))


def rope(name, pts, r, mat, n=8, up=(0, 0, 1), taper=.03, **k):
    pts = np.asarray(pts, float)
    if taper and len(pts) < 14:
        # A short string has too few points to round its ends: add some there, or it turns into a spindle.
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        taper = max(taper, min(.3, r / s[-1]))
        t = np.unique(np.round(np.concatenate([s / s[-1], [.12 * taper, .45 * taper, taper, 1 - taper, 1 - .45 * taper, 1 - .12 * taper]]), 5))
        t = t[np.concatenate([[True], np.diff(t) > .02 * taper])]
        t[-1] = 1.0
        pts = np.stack([np.interp(t, s / s[-1], pts[:, i]) for i in range(3)], 1)
    return own(tube(name, pts * U, r * U, M(mat), n, taper, up=up, **k))


def ball_(name, r, mat, n=16, squash=1.0):
    a = np.linspace(0, math.pi, n // 2 + 1)
    return spin(name, np.stack([r * np.sin(a), r * squash * np.cos(a)], 1), mat, n)


def fillet(P, r, n=5):
    """Round every corner of a polygon [(x, y) or (x, y, own radius)]."""
    out, k = [], len(P)
    for i in range(k):
        a, b, c = (np.array(P[(i + d) % k][:2], float) for d in (-1, 0, 1))
        q = P[i][2] if len(P[i]) > 2 else r
        e, f = a - b, c - b
        if e @ f < -.9 * np.linalg.norm(e) * np.linalg.norm(f):      # nearly straight on
            out.append(b)
            continue
        q = min(q, np.linalg.norm(e) * .49, np.linalg.norm(f) * .49)
        if q < .05:
            out.append(b)
            continue
        e, f = b + e / np.linalg.norm(e) * q, b + f / np.linalg.norm(f) * q
        out += [(1 - t) ** 2 * e + 2 * t * (1 - t) * b + t * t * f for t in np.linspace(0, 1, n)]
    return np.array(out)


def rect_(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def disc_(r, n=28, x=0, y=0):
    a = np.arange(n) / n * TAU
    return np.stack([x + r * np.cos(a), y + r * np.sin(a)], 1)


def arch_(w, y0, spring_, top, x=0, n=11):
    """A door: half width w, from y0 up to spring_, then an arch up to top."""
    a = np.linspace(0, math.pi, n)
    return [(x - w, y0), (x + w, y0)] + [(x + w * math.cos(t), spring_ + (top - spring_) * math.sin(t)) for t in a]


def board(name, outline, thick, mat, holes=(), bevel=1.4, res=1, r=3.0, wob=.25, gap=9.0, seed=1, back=True):
    """A cookie cut from a sheet: an outline (board units) with rounded corners and edges, lying from z 0 to thick."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions, cu.fill_mode = '2D', 'BOTH'
    bevel = min(bevel, thick * .49)
    cu.extrude, cu.bevel_depth, cu.bevel_resolution, cu.offset = (thick / 2 - bevel) * U, bevel * U, res, -bevel * U
    noise = wave_noise(seed, 5, 1, 7)
    for loop_, rr in [(outline, r)] + [(h, min(r, 2.0)) for h in holes]:
        P = fillet(loop_, rr) if len(loop_) < 14 else np.asarray(loop_, float)
        Q = []
        for a, b in zip(P, np.roll(P, -1, 0)):
            k = max(1, int(np.linalg.norm(b - a) // gap))
            Q += [a + (b - a) * i / k for i in range(k)]
        Q = np.array(Q)
        if wob:
            t = np.arange(len(Q)) / len(Q) * TAU
            Q = Q + np.stack([noise(t), noise(t + 2)], 1) * wob
        s = cu.splines.new('POLY')
        s.points.add(len(Q) - 1)
        s.points.foreach_set('co', np.column_stack([Q * U, np.zeros(len(Q)), np.ones(len(Q))]).ravel())
        s.use_cyclic_u = True
    tmp = link(bpy.data.objects.new(name, cu))
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, thick / 2 * U))
    if not back:
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -.9], context='FACES')
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.normal_update()
    # Big flat faces decide the shading, so the front stays flat and only the rim looks round.
    nn = []
    for v in bm.verts:
        s = sum((f.normal * f.calc_area() for f in v.link_faces), Vector())
        nn.append(tuple(s.normalized()) if s.length else (0, 0, 1))
    bm.to_mesh(me)
    bm.free()
    me.name = name
    me.materials.clear()
    me.materials.append(M(mat))
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.normals_split_custom_set_from_vertices(nn)
    me.attributes.new('auto', 'INT', 'FACE').data.foreach_set('value', [1] * len(me.polygons))
    return own(link(bpy.data.objects.new(name, me)))


def melt(name, parts, mat, voxel=2.5, smooth=6, tris=12000, cut=()):
    """Melt overlapping shapes into one soft gummy body; `cut` shapes are carved out first."""
    o = join(parts, name) if len(parts) > 1 else parts[0]

    def remesh():
        o.data.remesh_voxel_size = voxel * U
        select([o])
        bpy.ops.object.voxel_remesh()
    remesh()
    for c in cut:
        m = o.modifiers.new('cut', 'BOOLEAN')
        m.operation, m.object, m.solver = 'DIFFERENCE', c, 'EXACT'
        apply_modifiers(o)
    for c in cut:
        bpy.data.objects.remove(c)
    if cut:
        remesh()
    m = o.modifiers.new('soft', 'SMOOTH')
    m.factor, m.iterations = .5, smooth
    m = o.modifiers.new('few', 'DECIMATE')
    now = sum(len(p.vertices) - 2 for p in o.data.polygons)
    m.ratio = min(1, tris / now)
    apply_modifiers(o)
    me = o.data
    for a in [a.name for a in me.attributes if a.name in ('local', 'auto')]:
        me.attributes.remove(me.attributes[a])
    me.materials.clear()
    me.materials.append(M(mat))
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    me.attributes.new('auto', 'INT', 'FACE').data.foreach_set('value', [1] * len(me.polygons))
    o.name = me.name = name
    return own(o)


def egg(at, size, n=24):
    """A plain ellipsoid, food for melt()."""
    a = np.linspace(0, math.pi, n // 2 + 1)
    o = lathe('egg', np.stack([np.sin(a), np.cos(a)], 1), None, n)
    return move(o, tuple(v * U for v in at), None, tuple(v * U for v in size))


def block(at, size, e=8.0):
    return move(roundbox('block', tuple(v * U for v in size), None, 8, e), tuple(v * U for v in at))


# ── Sweets to decorate with ─────────────────────────────────────────────────

GEMS = ['gem_red', 'gem_yellow', 'gem_green', 'gem_blue', 'gem_violet', 'gem_orange']


def gem(at, r, col, up=(0, 0, 1), h=1.15, n=16):
    """A sugared gumdrop standing on a surface whose normal is `up`."""
    o = spin('gem', gumdrop_profile(r, r * h, 11, True), col, n)
    q = Vector(up).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    return put(o, np.asarray(at, float) - np.asarray(up, float) * r * .12, q)


def button(at, r, up, mat='mint', t=.42):
    """A flat round sweet lying on a surface."""
    o = spin('mint', pillow(r, r * t, 0, 2.8, 11), mat, 24)
    if mat == 'mint':            # the swirl is drawn for a radius of 13
        A = o.data.attributes['local'].data
        co = np.empty(len(A) * 3, np.float32)
        A.foreach_get('vector', co)
        A.foreach_set('vector', co * 13 / r)
    return put(o, at, Vector(up).to_track_quat('Z', 'Y').to_matrix().to_4x4())


def valance(a, b, out, mat='icing', n=9, deep=(6, 12), top=3.5, thick=4.5, seed=1):
    """Icing hanging over an eave from a to b in soft drips of different lengths, facing `out`."""
    a, b = (np.asarray(p, float) for p in (a, b))
    L = np.linalg.norm(b - a)
    rnd = random.Random(seed)
    P = [(0, top), (L, top)]
    w = L / n
    for i in range(n):
        d = rnd.uniform(*deep) if i % 2 else rnd.uniform(deep[0] * .6, deep[0] * 1.1)
        x = L - i * w
        P += [(x - w * (.5 - .5 * math.cos(t)), -d * math.sin(t) ** .7) for t in np.linspace(.12, math.pi - .12, 6)]
    o = board('valance', fillet(P, 1.5, 3), thick, mat, bevel=thick * .45, res=1, wob=0)
    u = b - a
    if np.cross(u, (0, 0, 1)) @ np.asarray(out, float) < 0:          # the board's front is u x up
        o.data.transform(Matrix.Diagonal((-1, 1, 1, 1)) @ Matrix.Translation((-L * U, 0, 0)))
        o.data.flip_normals()
        a, u = b, -u
    return on(o, a, u, (0, 0, 1))


def shingles(A, B, C, D, mats, wide=15, show=12, thick=3.2, lift=1.4, seed=1):
    """Rows of rounded candy tiles on a roof plane: eave A to B, ridge D to C, seen from outside A left, B right."""
    A, B, C, D = (np.asarray(p, float) for p in (A, B, C, D))
    u = (B - A) / np.linalg.norm(B - A)
    slope = D - A
    v = slope - u * (slope @ u)
    H = np.linalg.norm(v)
    v /= H
    nn = np.cross(u, v)
    rows = max(1, round(H / show))
    step = H / rows
    out, rnd = [], random.Random(seed)
    long = step * 1.55
    shape = [(-wide * .48, long), (-wide * .48, wide * .40)] + [(wide * .48 * -math.cos(t), wide * .40 * (1 - math.sin(t))) for t in np.linspace(.35, math.pi - .35, 6)] + [(wide * .48, wide * .40), (wide * .48, long)]
    first = {m: board('tile', shape, thick, m, bevel=1.1, res=0, r=0, wob=0, back=False) for m in set(mats)}
    for j in range(rows):
        s = j * step - 1.5
        k = (s + step * .6) / H
        l, r_ = A + (D - A) * k, B + (C - B) * k
        w = (r_ - l) @ u
        n = max(1, math.ceil(w / wide - .3 + (.0 if j % 2 else .35)))
        if w < wide * .45:
            continue
        fit = min(1.15, w / n / wide * 1.02)             # stretched a little, so that no row shows a gap
        for i in range(n):
            x = w * (i + .5) / n
            at = A + u * ((l - A) @ u + x) + v * s + nn * (lift + rnd.uniform(-.2, .3))
            o = clone(first[mats[(j if len(mats) < 3 else i + j) % len(mats)]])
            tip = v - nn * (lift + 1.0) / long
            o.data.transform(Matrix.Diagonal((fit, 1, 1, 1)))
            out.append(on(o, at, u + v * rnd.uniform(-.03, .03), tip))
    for o in first.values():
        bpy.data.objects.remove(o)
    return out


def solid(name, V, F, mat, uv=True):
    """A plain closed shape from corners in board units."""
    o = mesh(name, np.asarray(V, float) * U, F, None, M(mat), smooth=False)
    o.data.uv_layers.new(name='UVMap')
    o.data.attributes.new('auto', 'INT', 'FACE').data.foreach_set('value', [1] * len(o.data.polygons))
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return own(o)


def vault(x0, x1, w, z0, spring_, top, mat, seg=6, n=17):
    """The inside of an arched passage, seen from within."""
    a = np.linspace(0, math.pi, n)
    sec = [(w, z0)] + [(w * math.cos(t), spring_ + (top - spring_) * math.sin(t)) for t in a] + [(-w, z0)]
    P = np.array([[(x, y, z) for y, z in sec] for x in np.linspace(x0, x1, seg)]) * U
    o = loft('vault', P, np.linspace(0, 1, len(sec)), M(mat), closed=False)
    # Its faces look at the middle of the passage.
    me = o.data
    p = me.polygons[len(me.polygons) // 2]
    if p.normal.z * (spring_ * U - p.center.z) + p.normal.y * -p.center.y < 0:
        me.flip_normals()
    o.name = me.name = 'inside'
    return own(o)


def window(at, u, w=8, h=11, round_=False, bars='icing', sill=None, v=(0, 0, 1), frame=None, shutters=None):
    """A sugar-glass pane that glows, with an icing frame and bars. `u` is to the right seen from outside."""
    shape = disc_(w, 20) if round_ else arch_(w, -h, h * .35, h, n=9)
    big = disc_(w + 2.4, 24) if round_ else arch_(w + 2.4, -h - 2.4, h * .35, h + 2.4, n=11)
    nn = np.cross(np.asarray(u, float), v)
    at = np.asarray(at, float)
    out = [on(board('pane', shape, 1.6, 'glow', bevel=.5, res=0, wob=0, back=False), at, u, v),
           on(board('frame', big, 3.4, frame or bars, holes=[np.asarray(fillet(shape, 1.5) if len(shape) < 14 else shape)[::-1]], bevel=1.2, wob=0, back=False), at, u, v)]
    a = np.asarray(u, float)
    out.append(rope('bar', [at + nn * 2 + a * t for t in np.linspace(-w, w, 5)], .9, bars, 6))
    out.append(rope('bar', [at + nn * 2 + np.array(v) * t for t in np.linspace(-(w if round_ else h), w if round_ else h, 5)], .9, bars, 6, up=tuple(nn)))
    if shutters:
        for s in (-1, 1):
            x = s * (w + 7.4)
            out.append(on(board('shutter', rect_(x - 4.2, -h - .5, x + 4.2, h + .5), 2.8, shutters, bevel=1, r=1.6, wob=0, back=False), at, u, v))
            for z in (-h * .5, 0, h * .5):
                out.append(rope('slat', [at + nn * 2.8 + a * (x + t) + np.array(v) * z for t in np.linspace(-2.6, 2.6, 4)], .8, bars, 6, taper=.2))
    if sill:
        out.append(rope('sill', [at + nn * 2.5 + a * t + np.array(v) * (-h - 3) for t in np.linspace(-w - 4, w + 4, 6)], 2.6, sill, 8, taper=.12))
    return out


# ── A piece and its nodes ───────────────────────────────────────────────────

def half(img):
    """The same picture at half the size: enough for bumps and shine, a quarter of the bytes."""
    n = img.size[0]
    a = np.empty(n * n * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(n // 2, 2, n // 2, 2, 4).mean((1, 3))
    small = bpy.data.images.new(img.name + '_half', n // 2, n // 2)
    small.colorspace_settings.name = 'Non-Color'
    small.pixels.foreach_set(a.astype(np.float32).ravel())
    small.filepath_raw = path('build', 'textures', f'{small.name}.png')
    small.file_format = 'PNG'
    small.save()
    return small


def look_out(p, name):
    if not p.name.startswith('inside'):        # a vault is seen from within
        facing(p, name)


class Model:
    def __init__(self, name):
        self.name, self.nodes, self.at = name, {}, {}

    def add(self, *parts, node=None):
        for p in parts:
            if isinstance(p, (list, tuple)):
                self.add(*p, node=node)
            else:
                self.nodes.setdefault(node or self.name, []).append(p)
        return self

    def origin(self, node, at):
        self.at[node] = at
        return self

    def save(self, size=1536, quality=84, ao=.22):
        names = list(self.nodes)
        use = {}
        for p in (p for k in names for p in self.nodes[k]):
            c = use.setdefault(p.name.split('.')[0], [0, 0])
            c[0] += 1
            c[1] += sum(len(f.vertices) - 2 for f in p.data.polygons)
        print('PARTS', ', '.join(f'{k} {n} x {t // n}' for k, (n, t) in sorted(use.items(), key=lambda q: -q[1][1])[:9]))
        done = []
        if ROUGH:
            for k in names:
                for p in self.nodes[k]:
                    look_out(p, self.name)
                o = join(self.nodes[k], k) if len(self.nodes[k]) > 1 else self.nodes[k][0]
                o.name = o.data.name = k
                done.append(o)
        else:
            plain = {k: [p for p in self.nodes[k] if p.data.materials[0].get('kind') in PLAIN] for k in names}
            self.nodes = {k: [p for p in v if p not in plain[k]] for k, v in self.nodes.items()}
            baked = [k for k in names if self.nodes[k]]
            got = dict(zip(baked, self.bake(baked, size, ao))) if baked else {}
            for k in names:
                for p in plain[k]:
                    look_out(p, self.name)
                    p.data.materials[0].name = p.data.materials[0]['kind']
                    for a in [a.name for a in p.data.uv_layers if a.name != 'UVMap']:
                        p.data.uv_layers.remove(p.data.uv_layers[a])
                o = ([got[k]] if k in got else []) + plain[k]
                o = join(o, k) if len(o) > 1 else o[0]
                o.name = o.data.name = k
                done.append(o)
        for k, o in zip(names, done):
            for a in ('local', 'auto', 'node'):
                if a in o.data.attributes:
                    o.data.attributes.remove(o.data.attributes[a])
            if 'param' in o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers['param'])
            for m in o.data.materials:
                m.use_backface_culling = m.name != 'cloth'
            at = Vector(tuple(v * U for v in self.at.get(k, (0, 0, 0))))
            o.data.transform(Matrix.Translation(-at))
            o.location = at
        tris = 0
        for o in done:
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
        out = export_glb(done, f'pieces/{self.name}.glb', quality)
        print(f"PIECE {self.name}{' (rough)' if ROUGH else ''}: {tris} triangles, {os.path.getsize(out) / 1e6:.2f} MB, nodes {', '.join(names)}")

    def bake(self, names, size, ao):
        """All nodes on one atlas. They are pulled apart first, so nothing throws shade on a part that moves away."""
        wide = max(max((o.matrix_world @ Vector(c)).length for c in o.bound_box) for k in names for o in self.nodes[k]) * 2.4
        every = []
        for i, k in enumerate(names):
            for p in self.nodes[k]:
                look_out(p, self.name)
                own(p)
                p.data.transform(Matrix.Translation((wide * i, 0, 0)))
                p.data.attributes.new('node', 'INT', 'FACE').data.foreach_set('value', [i] * len(p.data.polygons))
                if not p.data.uv_layers:
                    p.data.uv_layers.new(name='UVMap')
                every.append(p)
        o = join(every, self.name) if len(every) > 1 else every[0]
        me = o.data
        # Boards and melted shapes have no UVs yet.
        select([o])
        me.uv_layers.active_index = 0
        flag_ = np.zeros(len(me.polygons), np.int32)
        if 'auto' in me.attributes:
            me.attributes['auto'].data.foreach_get('value', flag_)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.context.tool_settings.mesh_select_mode = (False, False, True)
        bpy.ops.mesh.select_all(action='DESELECT')
        bpy.ops.object.mode_set(mode='OBJECT')
        me.polygons.foreach_set('select', flag_.astype(bool))
        bpy.ops.object.mode_set(mode='EDIT')
        if flag_.any():
            bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0, area_weight=0)
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.average_islands_scale()
        bpy.ops.uv.pack_islands(rotate=True, margin=3.0 / size, margin_method='FRACTION', shape_method='AABB')
        bpy.ops.object.mode_set(mode='OBJECT')
        bpy.data.libraries.write(path('build', 'masters', f'{self.name}.blend'), {o}, compress=True)
        idx = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get('material_index', idx)
        old = [s.material for s in o.material_slots]
        kinds = [m.get('kind', 'matte') for m in old]
        bpy.context.scene.world.light_settings.distance = ao
        bake_pbr(o, self.name, size, margin=5)
        tx = {k: bpy.data.images[f'{self.name}_{k}'] for k in ('color', 'normal', 'orm')}
        for k in ('normal', 'orm'):
            tx[k] = half(tx[k])
        me = o.data
        me.materials.clear()
        order = sorted(set(kinds))
        for k in order:
            for clash in [m for m in bpy.data.materials if m.name == k]:
                clash.name = k + '_src'
            like = next(x for x in material('like', **CLASS[k]).node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
            t = textured(k, tx['color'], tx['normal'], tx['orm'], like)
            t.name = k
            if k == 'glass':
                t.surface_render_method = 'BLENDED'
            me.materials.append(t)
        me.polygons.foreach_set('material_index', np.array([order.index(k) for k in kinds], np.int32)[idx])
        me.update()
        done = []
        which = np.empty(len(me.polygons), np.int32)
        me.attributes['node'].data.foreach_get('value', which)
        for i, k in enumerate(names):
            q = clone(o) if len(names) > 1 else o
            if len(names) > 1:
                bm = bmesh.new()
                bm.from_mesh(q.data)
                lay = bm.faces.layers.int['node']
                bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != i], context='FACES')
                bm.to_mesh(q.data)
                bm.free()
                used = sorted({p.material_index for p in q.data.polygons})
                mats = [q.data.materials[j] for j in used]
                mi = [used.index(p.material_index) for p in q.data.polygons]
                q.data.materials.clear()
                for m in mats:
                    q.data.materials.append(m)
                q.data.polygons.foreach_set('material_index', mi)
            q.data.transform(Matrix.Translation((-wide * i, 0, 0)))
            done.append(q)
        if len(names) > 1:
            bpy.data.objects.remove(o)
        for k, q in zip(names, done):
            q.name = q.data.name = k
        return done


# ── Windmills ───────────────────────────────────────────────────────────────

UP = np.array([0, 0, 1.0])


def cover(A, B, C, D, k0, mat, n=7, thick=4.5, deep=9, seed=1, lift=3.2):
    """A sheet of icing or snow over the upper part of a roof plane, its lower edge in soft drips."""
    A, B, C, D = (np.asarray(p, float) for p in (A, B, C, D))
    u = (B - A) / np.linalg.norm(B - A)
    v = (D - A) - u * ((D - A) @ u)
    H = np.linalg.norm(v)
    v /= H
    l, r = (A + (D - A) * k0 - A) @ u, (B + (C - B) * k0 - A) @ u
    L = r - l
    w = L / n
    rnd = random.Random(seed)
    top = [((D - A) @ u, H + 1), ((C - A) @ u, H + 1)]
    P = [top[0]] if np.linalg.norm(C - D) < 1 else top
    P = P[::-1]
    y0 = H * k0
    for i in range(n):
        d = rnd.uniform(.5, 1) * deep if i % 2 else rnd.uniform(.15, .4) * deep
        P += [(l + w * i + w * (.5 - .5 * math.cos(t)), y0 - d * math.sin(t) ** .7) for t in np.linspace(.12, math.pi - .12, 6)]
    o = board('cover', fillet(P, 2, 3), thick, mat, bevel=thick * .46, res=1, wob=0, back=False)
    return on(o, A + np.cross(u, v) * lift, u, v)


def mill_house(name, D, W, P, hub, eave, apex, wt, lean, arch_top, tiles, snowy=False):
    m = Model(name)
    top = 'top_house'
    ice, pipe_ = ('snow', 'snowpipe') if snowy else ('icing', 'piping')
    cut = 33.0
    rnd = random.Random(4)
    # ── What stays when the top fades: two thick walls, iced along the top.
    for s in (-1, 1):
        y0, y1 = sorted((s * (P + 2), s * (W - 3)))
        m.add(put(board('wall', rect_(3, y0, D - 3, y1), cut - 1, 'ginger', bevel=2, r=4), (0, 0, 0)))
        y0, y1 = sorted((s * (P + .4), s * (W - .4)))
        m.add(put(board('cap', rect_(.6, y0, D - .6, y1), 4, ice, bevel=1.8, r=5, wob=.5, gap=7, res=2, seed=3 + s), (0, 0, cut - 2)))
        m.add(rope('cane', [(4.6, s * (P + 6), z) for z in np.linspace(-1, cut - 1, 9)], 4.1, 'cane', 12, up=(0, 1, 0), taper=0))
        # Along the sides: peppermints and gumdrops pressed into the wall, inside the shape the ball hits.
        for i, x in enumerate(np.linspace(20, D - 20, 6 if D > 140 else 5)):
            m.add(button((x, s * (W - 3), 17), 8.5 if i % 2 else 6.5, (0, s, 0), 'mint' if i % 2 else 'tint' if snowy else ['yellow', 'green', 'violet'][i // 2 % 3], .30))
        # Dark chocolate inside, so that the way in stands out from far off.
        y0, y1 = sorted((s * (P + .5), s * (P + 3)))
        m.add(put(board('lining', rect_(8, y0, D - 5, y1), cut - 2, 'choc', bevel=.6, r=0, wob=0)))
        m.add(rope('foot', [(x, s * (W - 3.2), 1.2) for x in np.linspace(3, D - 3, 14)], 2.6, pipe_, 8))
        for x, k in ((3.4, -1), (D - 3.4, 1)):
            m.add(rope('foot', [(x, y, 1.2) for y in np.linspace(s * (P + 11), s * (W - 4), 5)], 2.4, pipe_, 8))
        for y in ((P + W) / 2 + 3,):
            m.add(button((3, s * y, 17), 9 if snowy else 8, (-1, 0, 0), 'tint' if snowy else 'blue' if s < 0 else 'yellow', .32), button((D - 3, s * y, 17), 8, (1, 0, 0), 'mint', .32))
    # ── The tower.
    H = eave - cut
    wb, half0, half1 = W - 3, D / 2 - 3.5, D / 2 - 3.5 - lean
    th = 5.0
    for s in (-1, 1):                                     # -1 is the front
        u, face = np.array([0, s, 0.0]), np.array([s, 0, 0.0])
        x0, x1 = D / 2 + s * half0, D / 2 + s * half1
        v = np.array([x1 - x0, 0, H])
        L = np.linalg.norm(v)
        v /= L
        nn = np.cross(u, v)
        door = arch_(P + 1, 0, 1, (arch_top - cut), n=15)[2:][::-1]
        shape = [(-wb, 0), (-P - 1, 0)] + door[1:-1] + [(P + 1, 0), (wb, 0), (wt, L), (-wt, L)]
        o = np.array([x0, 0, cut])
        m.add(on(board('front', shape, th, 'ginger', bevel=1.2, r=0), o - nn * th, u, v), node=top)
        at = lambda a, z: o + u * a + v * ((z - cut) / v[2]) + nn * .2
        c = np.linspace(0, math.pi, 25)
        if s < 0:
            m.add(rope('arch', [(4.6, (P + 6) * math.cos(t), cut - 1 + (arch_top + 6 - cut) * math.sin(t)) for t in c], 4.1, 'cane', 12, up=(1, 0, 0), taper=0), node=top)
        else:
            m.add(rope('arch', [np.array([D - 3, 0, 0]) + np.array([-(lean * math.sin(t) * (arch_top - cut) / H), (P + 4) * math.cos(t), cut + (arch_top + 3 - cut) * math.sin(t)]) for t in c], 3.4, pipe_, 8, up=(1, 0, 0), taper=0), node=top)
        k = (hub - 14 - cut) / H
        wide = wb + (wt - wb) * k
        for y in (-1, 1):
            m.add(window(at(y * (wide - 20 if hub > 90 else wide - 17), hub - (24 if hub > 90 else 18)), u, 8 if hub > 90 else 6.2, round_=True, bars=ice, v=v, frame='tint' if snowy else None), node=top)
        # Sweets round the arch.
        for i, t in enumerate(np.linspace(.42, math.pi - .42, 5 if s < 0 else 4)):
            m.add(gem(at((P + 15) * math.cos(t), cut + (arch_top + 14 - cut) * math.sin(t)), 3.8, GEMS[i % 6], nn, 1.0), node=top)
        # Icing at the corners, up the slanting edge.
        m.add(rope('corner', [(D / 2 + s * (half0 + (half1 - half0) * t), wy * (wb + (wt - wb) * t), cut + H * t) for t in np.linspace(0, 1, 8) for wy in (1,)], 3.6, pipe_, 8, up=(0, 1, 0)), node=top)
        m.add(rope('corner', [(D / 2 + s * (half0 + (half1 - half0) * t), -(wb + (wt - wb) * t), cut + H * t) for t in np.linspace(0, 1, 8)], 3.6, pipe_, 8, up=(0, 1, 0)), node=top)
    for s in (-1, 1):                                     # the long sides
        u, y0, y1 = np.array([-s, 0, 0.0]), s * wb, s * wt
        v = np.array([0, y1 - y0, H])
        L = np.linalg.norm(v)
        v /= L
        nn = np.cross(u, v)
        o = np.array([D / 2, y0, cut])
        m.add(on(board('side', [(-half0, 0), (half0, 0), (half1, L), (-half1, L)], th, 'ginger', bevel=1.2, r=0), o - nn * th, u, v), node=top)
        for a in (-D * .24, D * .24):
            z = cut + H * .47
            m.add(window(o + u * a + v * ((z - cut) / v[2]) + nn * .2, u, 8.5 if snowy else 10, 12 if snowy else 13, bars=ice, sill=ice, v=v, shutters='tint' if snowy else None), node=top)
        z = cut + H * .52
        m.add(button(o + v * ((z - cut) / v[2]), 5 if snowy else 9, nn, 'mint', .36), node=top)
    m.add(vault(5, D - 5, P + 1, cut - 1, cut, arch_top, 'choc'), node=top)
    # ── The axle: a chocolate stub out of the front wall, ending at x -4.
    k = (hub - cut) / H
    xw = D / 2 - (half0 + (half1 - half0) * k)
    r = 8.5 if hub > 90 else 7
    m.add(put(spin('axle', curve([(0, xw + 8), (r * .8, xw + 8), (r, xw + 6), (r, 2), (r * .5, 0), (0, 0)], 22), 'choc', 24), (-4, 0, hub), (0, 90, 0)), node=top)
    a = np.linspace(0, TAU, 25)
    m.add(rope('collar', [(xw + .5, (r + 2) * math.cos(t), hub + (r + 2) * math.sin(t)) for t in a], 2.8, pipe_, 8, up=(1, 0, 0), taper=0), node=top)
    # ── The roof.
    e = 9.0
    X0, X1, Y, R0, R1 = D / 2 - half1 - e, D / 2 + half1 + e, wt + e, D / 2 - half1 * .32, D / 2 + half1 * .32
    ez = eave - 2
    c = [np.array(p, float) for p in ((X0, Y, ez), (X0, -Y, ez), (X1, -Y, ez), (X1, Y, ez))]
    p0, p1 = np.array([R0, 0, apex]), np.array([R1, 0, apex])
    m.add(solid('under', c + [p0, p1] + [q - (0, 0, 4) for q in c], [(0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (3, 0, 4, 5), (6, 7, 1, 0), (7, 8, 2, 1), (8, 9, 3, 2), (9, 6, 0, 3), (9, 8, 7, 6)], 'ginger_b'), node=top)
    planes = [(c[0], c[1], p0, p0), (c[1], c[2], p1, p0), (c[2], c[3], p1, p1), (c[3], c[0], p0, p1)]
    for i, q in enumerate(planes):
        out = [(-1, 0, 0), (0, -1, 0), (1, 0, 0), (0, 1, 0)][i]
        m.add(shingles(*q, tiles, 16 if D > 140 else 14.5, 13 if D > 140 else 12, seed=i), node=top)
        if snowy:
            m.add(cover(*q, .50, 'snow', n=5 if i % 2 == 0 else 7, thick=5.5, deep=12, seed=i + 2, lift=4.4), node=top)
        L = np.linalg.norm(q[1] - q[0])
        m.add(valance(q[0], q[1], out, ice, n=round(L / 13), deep=(6, 11), top=3.2, thick=5, seed=i + 5), node=top)
        hip = [q[0] + (q[3] - q[0]) * t + np.array([0, 0, 4.2]) for t in np.linspace(0, 1, 12)]
        m.add(rope('hip', hip, 4.2, pipe_, 9), node=top)
        for j, t in enumerate((.02, .30, .58)):
            m.add(gem(q[0] + (q[3] - q[0]) * t + np.array([0, 0, 7]), 6.2 - j * .6, GEMS[(i * 2 + j) % 6]), node=top)
    m.add(rope('ridge', [p0 + (p1 - p0) * t + np.array([0, 0, 4.5 + .6 * math.sin(t * 9)]) for t in np.linspace(-.12, 1.12, 9)], 5.2, pipe_, 10, taper=.12), node=top)
    m.add(gem((p0 + p1) / 2 + np.array([0, 0, 8]), 11 if D > 140 else 9, 'gem_green' if not snowy else 'gem_red', n=20), node=top)
    for q, col in ((p0, 'gem_yellow'), (p1, 'gem_violet')):
        m.add(gem(q + np.array([0, 0, 8]), 6.5, col), node=top)
    return m


def mill_house_0():
    mill_house('mill_house_0', 160, 76, 34, 104, 128, 200, 48, 24, 62, ('red', 'pink')).save(1792)


def mill_house_2():
    mill_house('mill_house_2', 130, 74, 32, 76, 97, 156, 50, 16, 56, ('tint', 'tint_b'), True).save(1792)


def sail(name, L, w):
    """Four blades in the y-z plane: a candy-cane spar along one edge, a wafer lattice beside it, all 6 thick."""
    m = Model(name)
    r = 3.0
    across = -w / 2 + r
    for k in range(4):
        parts = []
        spar = [(0, across, z) for z in np.linspace(2, L, 40)]
        parts.append(rope('spar', spar, r, 'cane', 12, up=(0, 1, 0), taper=.028))
        # The lattice, in its own plane: along the blade (x) and across it (y).
        a0, a1 = L * .25, L * .97
        b0, b1 = across + 1, w / 2
        n = 5 if L > 80 else 4
        bar = 2.8 if L > 80 else 2.4
        cw, ch = (a1 - a0 - bar * (n + 1)) / n, (b1 - b0 - bar * 3) / 2
        holes = [rect_(a0 + bar + i * (cw + bar), b0 + bar + j * (ch + bar), a0 + bar + i * (cw + bar) + cw, b0 + bar + j * (ch + bar) + ch) for i in range(n) for j in range(2)]
        lat = board('lattice', rect_(a0, b0, a1, b1), 3.6, 'wafer', holes=[h[::-1] for h in holes], bevel=.9, r=1.4, wob=.12, gap=12)
        parts.append(on(lat, (1.8, 0, 0), (0, 0, 1), (0, 1, 0)))
        # Icing where the lattice is tied to the spar.
        for z in np.linspace(a0 + 3, a1 - 3, n + 1):
            parts.append(put(ball_('tie', 1.0, 'icing', 8), (0, across + 1.6, z), None, (2.9, 2.3, 1.9)))
        for p in parts:
            m.add(put(p, (0, 0, 0), (90 * k, 0, 0)))
    m.add(put(spin('boss', curve([(0, 5.8), (11, 5.8), (13.2, 4), (13.2, -4), (11, -5.8), (0, -5.8)], 18), 'choc', 28), (.2, 0, 0), (0, -90, 0)))
    m.add(button((-6.6, 0, 0), 11.5, (-1, 0, 0), 'mint', .34))
    m.save(1024)


# ── Houses with a gable ─────────────────────────────────────────────────────

def gable(m, X, Y, wall, apex, tiles=('red', 'pink'), over=7, cut=31, ice='icing', pipe_='piping', windows=(), gems=True, turn=0, at=(0, 0, 0)):
    """A solid gingerbread house, X long with the ridge along it, Y deep. Splits at `cut`; the lower part keeps its own icing."""
    top = 'top_house'
    base, up_ = [], []
    hx, hy = X / 2 - 4, Y / 2 - 4
    base.append(put(board('base', rect_(-hx, -hy, hx, hy), cut - 1, 'ginger', bevel=1.8, r=3)))
    base.append(put(board('cap', rect_(-X / 2 + .3, -Y / 2 + .3, X / 2 - .3, Y / 2 - .3), 4, ice, bevel=1.8, r=5, wob=.4, gap=7, res=2), (0, 0, cut - 2)))
    base.append(rope('foot', [(x, y, 1.2) for x, y in [*[(t, -hy) for t in np.linspace(-hx, hx, 12)], *[(hx, t) for t in np.linspace(-hy, hy, 8)], *[(t, hy) for t in np.linspace(hx, -hx, 12)], *[(-hx, t) for t in np.linspace(hy, -hy, 8)]]], 2.3, pipe_, 8))
    H, th = wall - cut, 4.5
    for s in (-1, 1):
        u, nn = np.array([-s, 0, 0.0]), np.array([0, s, 0.0])
        up_.append(on(board('side', rect_(-hx, 0, hx, H), th, 'ginger', bevel=1.2, r=0), (0, s * (hy - th), cut), u, UP))
        u, nn = np.array([0, s, 0.0]), np.array([s, 0, 0.0])
        up_.append(on(board('end', [(-hy, 0), (hy, 0), (hy, H), (0, apex - cut - 3), (-hy, H)], th, 'ginger', bevel=1.2, r=0), (s * (hx - th), 0, cut), u, UP))
        for y in (-1, 1):
            up_.append(rope('corner', [(s * hx, y * hy, z) for z in np.linspace(cut, wall, 5)], 2.8, pipe_, 8, up=(1, 0, 0)))
    slope = (apex - wall) / hy
    ey, ez = hy + over, wall - over * slope
    ex = X / 2 + over * .7
    a, b, r0, r1 = np.array([-ex, -ey, ez]), np.array([ex, -ey, ez]), np.array([-ex, 0, apex]), np.array([ex, 0, apex])
    f = np.array([1, -1, 1])
    lo = np.array([0, 0, 3.5])
    up_.append(solid('under', [a, b, b * f, a * f, r0, r1, a - lo, b - lo, b * f - lo, a * f - lo, r0 - lo, r1 - lo],
                     [(0, 1, 5, 4), (3, 2, 5, 4), (6, 7, 11, 10), (9, 8, 11, 10), (0, 1, 7, 6), (3, 2, 8, 9), (0, 4, 10, 6), (3, 4, 10, 9), (1, 5, 11, 7), (2, 5, 11, 8)], 'ginger_b'))
    for i, q in enumerate(((a, b, r1, r0), (b * f, a * f, r0, r1))):
        up_ += shingles(*q, tiles, 13, 11, seed=i)
        up_.append(valance(q[0], q[1], (0, -1 if i == 0 else 1, 0), ice, n=round(X / 11), deep=(5, 9), top=3, thick=4.4, seed=i + 3))
        for e in ((q[0], q[3]), (q[1], q[2])):
            up_.append(rope('verge', [e[0] + (e[1] - e[0]) * t + np.array([0, 0, 2.6]) for t in np.linspace(0, 1, 9)], 3.8, pipe_, 8))
            if gems:
                for j, t in enumerate((.08, .5)):
                    up_.append(gem(e[0] + (e[1] - e[0]) * t + np.array([0, 0, 5]), 4.6, GEMS[(i * 3 + j + int(e[0][0] > 0) * 2) % 6]))
    up_.append(rope('ridge', [r0 + (r1 - r0) * t + np.array([0, 0, 3 + .6 * math.sin(t * 14)]) for t in np.linspace(-.02, 1.02, 14)], 4.2, pipe_, 9))
    if gems:
        for i, t in enumerate(np.linspace(.1, .9, 5)):
            up_.append(gem(r0 + (r1 - r0) * t + np.array([0, 0, 6]), 5.6, GEMS[(i * 2 + 1) % 6]))
    for side, a_, z, w, h in windows:                      # side: 's' -y, 'n' +y, 'e' +x, 'w' -x
        u, p = {'s': ((1, 0, 0), (a_, -hy, z)), 'n': ((-1, 0, 0), (a_, hy, z)), 'e': ((0, 1, 0), (hx, a_, z)), 'w': ((0, -1, 0), (-hx, a_, z))}[side]
        up_ += window(p, u, w, h or w, round_=not h, bars=ice, sill=ice if h else None)
    for node, parts in ((None, base), (top, up_)):
        for p in parts:
            m.add(put(p, at, (0, 0, turn)), node=node)
    return m


def door_(at, u, w=11, h=27, mat='choc'):
    """A closed door with a cane frame, entirely below 30."""
    u = np.asarray(u, float)
    nn = np.cross(u, UP)
    at = np.asarray(at, float)
    out = [on(board('door', arch_(w, 0, h - w, h, n=9), 2.4, mat, bevel=.9, r=1, wob=.1, back=False), at, u, UP)]
    out.append(rope('frame', [at + nn * .5 + u * x + UP * z for x, z in [(-w - 1.5, 0), (-w - 1.5, (h - w) * .5)] + [((w + 1.5) * -math.cos(t), h - w + (w + 1.5) * math.sin(t)) for t in np.linspace(0, math.pi, 12)] + [(w + 1.5, (h - w) * .5), (w + 1.5, 0)]], 2.0, 'cane', 8, up=tuple(nn)))
    out.append(put(ball_('knob', 1.7, 'gold', 10), at + nn * 2.2 + u * w * .55 + UP * h * .42))
    return out


def wheel_house():
    m = Model('wheel_house')
    gable(m, 120, 62, 50, 80, ('choc', 'milk'), windows=[('s', -32, 39, 7, 0), ('s', 32, 39, 7, 0), ('n', -30, 39, 7, 0), ('n', 30, 39, 7, 0), ('e', 0, 48, 8, 0), ('w', 0, 48, 8, 0)])
    m.add(door_((0, -27.4, 0), (1, 0, 0)))
    for x in (-42, -24, 24, 42):
        m.add(button((x, -27, 15), 5.5, (0, -1, 0), 'mint' if abs(x) < 30 else 'yellow', .3))
    m.save()


def station():
    m = Model('station')
    # The gable with the door looks at the rails, on +x.
    gable(m, 128, 90, 43, 66, ('red', 'pink'), over=5, windows=[])
    m.add(door_((60.3, 0, 0), (0, 1, 0), 13, 28))
    for s in (-1, 1):
        m.add(button((60, s * 30, 16), 7, (1, 0, 0), 'yellow' if s < 0 else 'blue', .28))
        for x in (-40, -14, 14, 40):
            m.add(button((x, s * 41, 16), 7, (0, s, 0), 'mint' if abs(x) > 20 else 'green', .3))
    # The station clock and the name board.
    m.add(put(spin('clock', pillow(9, 2.6, 0, 3, 14), 'white', 28), (63, 0, 43), (0, 90, 0)), node='top_house')
    m.add(rope('rim', [(64.5, 9 * math.cos(t), 43 + 9 * math.sin(t)) for t in np.linspace(0, TAU, 25)], 1.5, 'cane', 8, up=(1, 0, 0), taper=0), node='top_house')
    m.add(rope('hand', [(66, 0, 43), (66, 0, 46), (66, 0, 49)], .9, 'liquorice', 6, up=(1, 0, 0), taper=.2), rope('hand', [(66, 0, 43), (66, 2.2, 44.2), (66, 4.2, 45.4)], .9, 'liquorice', 6, up=(1, 0, 0), taper=.2), node='top_house')
    m.save()


# ── The gummy bear ──────────────────────────────────────────────────────────

PAWS = [(-55, 95, 26), (-55, -95, 26), (40, 95, 34), (40, -95, 34)]


def gummy_bear():
    m = Model('gummy_bear')
    top = 'top_body'
    # What the ball runs into, and all that is left when the bear fades: a low gum with the passage through it.
    for s in (-1, 1):
        a0 = math.asin(29 / 107.5) + .10                    # corners cut off: a round edge has no room in a sharp one
        shape = [(91, s * 29)] + [(107.5 * math.cos(t), s * 107.5 * math.sin(t)) for t in np.linspace(a0, math.pi - a0, 38)] + [(-91, s * 29)]
        m.add(put(board('low', np.array(shape[::s] if s > 0 else shape), 30, 'gummy', bevel=7, res=4, r=0, wob=0)))
    for x, y, r in PAWS:
        prof = curve([(0, 39), (.55 * r, 39), (.95 * r, 31), (1.0 * r, 14), (.96 * r, 3), (.86 * r, 0), (.5 * r, 0)], 20)
        m.add(put(spin('paw', prof, 'gummy', 32), (x, y, 0)))
        s = 1 if y > 0 else -1
        if x < 0:            # toe beans on the front paws
            for j, d in enumerate((-32, 0, 32)):
                b = math.radians(180 + d)
                nn = np.array([math.cos(b) * .80, math.sin(b) * .80, .6])
                m.add(put(ball_('toe', 5.2, 'tongue', 12, .5), np.array([x, y, 21]) + nn * np.array([r * .92, r * .92, 16]), Vector(nn).to_track_quat('Z', 'Y').to_matrix().to_4x4()))
    # The bear itself.
    body = [egg((6, 0, 34), (104, 106, 66)), egg((-16, 0, 82), (84, 90, 52)), egg((-78, 0, 70), (32, 46, 25)),
            egg((0, 64, 126), (15, 27, 27)), egg((0, -64, 126), (15, 27, 27))]
    for s in (-1, 1):
        body += [egg((-44, s * 82, 34), (32, 30, 30)), egg((38, s * 80, 30), (40, 34, 32))]
    mouth = [block((0, 0, 0), (400, 62, 68), 12), egg((-104, 0, 34), (40, 44, 25)), block((0, 0, -30), (400, 400, 61), 40)]
    b = melt('body', body, 'gummy', 2.6, 8, 15000, mouth)
    # The inside of the mouth and the tunnel are a darker gum.
    me = b.data
    me.materials.append(M('gulp'))
    C = np.empty(len(me.polygons) * 3)
    me.polygons.foreach_get('center', C)
    C = C.reshape(-1, 3) / U
    N = np.empty(len(me.polygons) * 3)
    me.polygons.foreach_get('normal', N)
    N = N.reshape(-1, 3)
    into = (np.abs(C[:, 1]) < 45) & (C[:, 2] < 60) & (N[:, 1] * C[:, 1] <= .02 * np.abs(C[:, 1]) + 1e-6) & (N[:, 2] < .3) & (C[:, 0] > -106) & (C[:, 0] < 104)
    me.polygons.foreach_set('material_index', into.astype(np.int32))
    m.add(b, node=top)
    # Face. Every feature sits on the melted surface: found by looking along +x from in front.
    from mathutils.bvhtree import BVHTree
    skin = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])

    def face(y, z, away=0.0):
        at, nn, *_ = skin.ray_cast(Vector((-3, y * U, z * U)), Vector((1, 0, 0)))
        return np.array(at) / U + np.array(nn) * away, np.array(nn)

    def flat(nn):
        return Vector(nn).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    for s in (-1, 1):
        # Big wide eyes, looking up a little: is that ball for me?
        at, nn = face(s * 34, 99)
        nn = nn * .5 + np.array([-.85, s * .10, .20])
        nn /= np.linalg.norm(nn)
        at = at - nn * 1.0
        m.add(put(ball_('eye', 15.5, 'liquorice', 28, .5), at, flat(nn)), node=top)
        side = np.cross(UP, nn)
        side /= np.linalg.norm(side)
        up = np.cross(nn, side)
        for a, b_, r in ((4.6, 5.6, 5.4), (-5.0, -5.4, 2.9), (6.6, -3.6, 1.6)):     # the light comes from the same side in both
            d = (a * a + b_ * b_) / 15.5 ** 2
            m.add(put(ball_('glint', r, 'white', 14, .4), at + side * a + up * b_ + nn * (7.75 * math.sqrt(1 - d) - .5), flat(nn)), node=top)
        # Small round brows, high up, the inner ends lifted.
        brow = [face(s * (34 + d), 124 - .035 * d * d - .22 * d, .6)[0] for d in np.linspace(-8, 8, 9)]
        m.add(rope('brow', brow, 2.2, 'gulp', 8, taper=.3), node=top)
        m.add(put(ball_('ear', 15, 'tongue', 24, .35), (-13, s * 64, 127), (0, -90, 0)), node=top)
        at, nn = face(s * 58, 73, -1)
        m.add(put(ball_('cheek', 11, 'tongue', 20, .3), at, flat(nn)), node=top)
        # The corners of the mouth turn up into the cheeks.
        smile = [face(s * y, z, .6)[0] for y, z in curve([(45, 41), (51, 44), (55, 50), (56, 57)], 12, 2)]
        m.add(rope('smile', smile, 3.4, 'gummy', 10, taper=.22), node=top)
    # A soft lip all the way round the opening; it also covers the edge between the light and the dark gum.
    lip = [(38, 3), (40, 14), (44, 26)] + [(47 * math.cos(t), 33 + 27 * math.sin(t)) for t in np.linspace(.05, math.pi - .05, 21)] + [(-44, 26), (-40, 14), (-38, 3)]
    lip = curve([face(y, z, -.6)[0] for y, z in lip], 48, 2)
    for _ in range(3):
        lip[1:-1] = (lip[:-2] + 2 * lip[1:-1] + lip[2:]) / 4
    m.add(rope('lip', lip, 5.2, 'gummy', 12, up=(1, 0, 0), taper=.02), node=top)
    at, nn = face(0, 84)
    m.add(put(ball_('nose', 1, 'liquorice', 24), at, None, (6.5, 11.5, 7.5)), node=top)
    m.add(put(ball_('glint', 2.6, 'white', 10, .6), at + np.array([-5.2, 3.2, 3.6]), (0, -60, 0)), node=top)
    # The jaw: a row of marshmallow teeth in dark gum. Open, its lower edge is 32 up; shut, 2.
    m.add(put(roundbox('gum', (.10, .52, .46), M('gulp'), 8, 7), (-92, 0, 62)), node='jaw')
    for y in (-8.3, 8.3):
        m.add(put(roundbox('tooth', (.115, .155, .19), M('white'), 8, 6.5), (-96, y, 41.5)), node='jaw')
    # The tongue lies flat on the turf.
    n = 26
    xs = np.concatenate([-52 - 135 * np.linspace(0, 1, n),      # from deep in the mouth out onto the lawn
                          -187 - 8 * np.sin(np.linspace(0, math.pi / 2, 9)[1:])])
    half = np.concatenate([np.full(n, 25.4), 25.4 * np.sqrt(np.cos(np.linspace(0, math.pi / 2, 9)[1:]) * .9 + .004)])
    a = np.linspace(-1, 1, 21)
    P = [[(x, h * t, .8 * (1 - t ** 8) * min(1, (195.5 + x) / 4 + .05) - .28 * math.exp(-(h * t / 2.4) ** 2)) for t in a] + [(x, h * t, -1.2) for t in (.97, -.97)] for x, h in zip(xs, half)]
    m.add(own(loft('tongue', np.array(P) * U, np.linspace(0, 1, 23), M('tongue'))), node='tongue')
    m.save()


# ── The water wheel ─────────────────────────────────────────────────────────

def water_wheel():
    """In the x-z plane, turning clockwise seen from -y (the game's +y): up on the left, over the top.
    At rest bucket 0 is at the very left (-x), and k goes on clockwise."""
    m = Model('water_wheel')
    n = 6
    for s in (-1, 1):
        rim = board('rim', disc_(87, 60), 4.6, 'wafer', holes=[disc_(76, 48)[::-1]], bevel=1.4, wob=.3, r=0)
        m.add(on(rim, (0, 26.9 if s > 0 else -22.3, 0), (1, 0, 0), (0, 0, 1)))
        hub = spin('hub', pillow(15, 4.5, 0, 3, 16), 'mint', 30)
        m.add(put(hub, (0, s * 26, 0), (90 * -s, 0, 0)))
        for k in range(n):
            a = (k + .5) / n * TAU
            m.add(rope('spoke', [(q * math.cos(a), s * 22, q * math.sin(a)) for q in np.linspace(8, 80, 8)], 2.6, 'liquorice', 8, up=(0, 1, 0), taper=0))
            m.add(gem((81.5 * math.cos(a), s * 26.6, 81.5 * math.sin(a)), 4.2, GEMS[k], (0, s, 0), .9))
        a = np.linspace(0, TAU, 49)
        m.add(rope('hoop', [(44 * math.cos(t), s * 22, 44 * math.sin(t)) for t in a], 2.0, 'cane', 8, up=(0, 1, 0), taper=0))
    m.add(put(spin('axle', [(0, 24), (7, 24), (7, 0), (7, -24), (0, -24)], 'choc', 20), (0, 0, 0), (90, 0, 0)))
    # A bucket at the left: floor under the ball, inner wall behind it, rounded where they meet.
    sec = curve([(-95.4, -9.2), (-90, -10.2), (-86.6, -9.6), (-85.2, -5), (-85, 4), (-85.4, 13)], 16, 2)
    back = curve([(-82.2, 13), (-82, 4), (-82.4, -8), (-84.6, -13), (-90, -13.4), (-95.2, -12.4)], 14, 2)
    ring_ = np.concatenate([sec, back])
    for k in range(n):
        t = np.concatenate([[-22.2], np.linspace(-22, 22, 9), [22.2]])
        P = np.array([[(x, y, z) for x, z in (ring_ if abs(y) < 22.1 else np.repeat(ring_.mean(0)[None], len(ring_), 0))] for y in t]) * U
        parts = [own(loft('bucket', P, np.linspace(0, 1, len(ring_)), M('wafer')))]
        for s in (-1, 1):
            cheek = board('cheek', [(-95.5, -12.6), (-83, -13.6), (-80, 0), (-82, 14), (-91, 7), (-95.4, 0)], 3.4, 'wafer', bevel=1, r=3, wob=.1)
            parts.append(on(cheek, (0, 26.4 if s > 0 else -23, 0), (1, 0, 0), UP))
        parts.append(rope('lip', [(-94.8, y, -10.8) for y in np.linspace(-24, 24, 6)], .9, 'icing', 6, up=(1, 0, 0)))
        for p in parts:
            m.add(put(p, (0, 0, 0), (0, 60 * k, 0)))
    m.save()


# ── The cuckoo clock ────────────────────────────────────────────────────────

def stadium(x0, x1, h, n=9):
    a = np.linspace(-math.pi / 2, math.pi / 2, n)
    return [(x1 - h + h * math.cos(t), h * math.sin(t)) for t in a] + [(x0 + h - h * math.cos(t), -h * math.sin(t)) for t in a]


def clock_hand_158():
    """The minute hand. Near the hub it passes over the hour hand, which is at most 8 high; past it, it reaches the turf."""
    m = Model('clock_hand_158')
    m.add(put(board('arm', stadium(-6, 165, 7), 3.4, 'choc', bevel=1.4, r=0, wob=0), (0, 0, 8.4)))
    m.add(put(board('foot', stadium(114, 165, 7), 8.6, 'choc', bevel=1.6, r=0, wob=0), (0, 0, .6)))
    m.add(rope('stick', [(x, 0, 11.0) for x in np.linspace(14, 146, 40)], 3.0, 'cane', 12, taper=.02))
    m.add(gem((154, 0, 11.6), 5.2, 'gem_red', h=.5))
    m.save(1024)


def clock_hand_100():
    """The hour hand: broad, low enough for the other one to pass over."""
    m = Model('clock_hand_100')
    m.add(put(board('arm', stadium(-9, 110, 10), 6.2, 'choc', bevel=1.8, r=0, wob=0), (0, 0, .6)))
    m.add(put(board('inlay', stadium(22, 92, 5.6), 1.4, 'yellowice', bevel=.6, r=0, wob=0), (0, 0, 6.3)))
    x = np.linspace(27, 86, 60)
    m.add(rope('zigzag', np.stack([x, 3.0 * np.sin(x * .5), 0 * x + 7.4], 1), .7, 'icing', 6))
    m.add(gem((100, 0, 6.6), 5.6, 'gem_orange', h=.28))
    m.save(1024)


def clock_hub():
    m = Model('clock_hub')
    m.add(spin('hub', curve([(0, 16), (13, 16), (18.5, 14.8), (20, 11), (20, 3), (19, 0), (12, 0)], 26), 'choc', 48))
    m.add(rope('ring', [(16.2 * math.cos(t), 16.2 * math.sin(t), 15.2) for t in np.linspace(0, TAU, 41)], 1.9, 'piping', 8, taper=0))
    m.add(button((0, 0, 17.5), 12, (0, 0, 1), 'mint', .3))
    m.save(1024)


def clock_bob():
    """A caramel coin lying flat, r 18."""
    m = Model('clock_bob')
    m.add(spin('coin', curve([(0, 13), (14, 13), (14.6, 14.4), (17, 14.4), (18, 12), (18, 3), (17, .6), (10, .6)], 34), 'gold', 56))
    star_ = [((9.5 if i % 2 == 0 else 4.4) * math.sin(i * math.pi / 5), (9.5 if i % 2 == 0 else 4.4) * math.cos(i * math.pi / 5)) for i in range(10)]
    m.add(put(board('star', star_, 2.4, 'icing', bevel=.55, r=2.2, wob=0), (0, 0, 12.4)))
    m.save(1024)


def cuckoo():
    """Its back is at x 0, its front at x 54. The bird rests inside behind the door; the game slides it 34 out along +x."""
    m = Model('cuckoo')
    ice, pipe_ = 'snow', 'snowpipe'
    F, hy, wall, apex, th = 52.0, 40.0, 58.0, 104.0, 4.5
    front = [(-hy, 0), (hy, 0), (hy, wall), (0, apex - 3), (-hy, wall)]
    hole = arch_(15, 30, 48, 63, n=13)
    m.add(on(board('front', front, th, 'ginger', holes=[np.array(hole)[::-1]], bevel=1.3, r=0), (F - th, 0, 0), (0, 1, 0), UP))
    m.add(on(board('back', front, th, 'ginger', bevel=1.3, r=0), (th, 0, 0), (0, -1, 0), UP))
    for s in (-1, 1):
        m.add(on(board('side', rect_(-F / 2 + 1, 0, F / 2 - 1, wall), th, 'ginger', bevel=1.3, r=0), (F / 2, s * (hy - th), 0), (-s, 0, 0), UP))
        for x in (F - .8, .8):
            m.add(rope('corner', [(x, s * hy, z) for z in np.linspace(0, wall - 4, 7)], 2.8, pipe_, 8, up=(1, 0, 0)))
        m.add(window((F / 2, s * hy, 32), (-s, 0, 0), 8, 11, bars=ice, sill=ice))
        m.add(button((F, s * 28, 18), 7, (1, 0, 0), 'mint', .34), gem((F, s * 27, 46), 4.6, 'gem_green' if s > 0 else 'gem_violet', (1, 0, 0), 1))
    # A dark room behind the door.
    room = vault(8, F - 3, 15.5, 29.5, 48, 63.5, 'gulp', 3, 13)
    m.add(room, put(solid('wall', [(8, -16, 29), (8, 16, 29), (8, 16, 64), (8, -16, 64), (6, -16, 29), (6, 16, 29), (6, 16, 64), (6, -16, 64)], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'gulp')))
    m.add(on(board('sill', rect_(-19, -4, 19, 8), 3.6, 'wafer', bevel=1.2, r=3), (F - 4, 0, 26), (0, 1, 0), (-1, 0, 0)))
    m.add(rope('frame', [(F + .6, y, z) for y, z in [(-17, 30), (-17, 38)] + [(-17 * math.cos(t), 48 + 17 * math.sin(t)) for t in np.linspace(0, math.pi, 16)] + [(17, 38), (17, 30)]], 2.5, 'cane', 10, up=(1, 0, 0)))
    # Roof, ridge along x.
    slope = (apex - wall) / hy
    ey, ez = hy + 9, wall - 9 * slope
    a, b, r0, r1 = np.array([-5, -ey, ez]), np.array([F + 9, -ey, ez]), np.array([-5, 0, apex]), np.array([F + 9, 0, apex])
    f, lo = np.array([1, -1, 1]), np.array([0, 0, 4.0])
    m.add(solid('under', [a, b, b * f, a * f, r0, r1, a - lo, b - lo, b * f - lo, a * f - lo, r0 - lo, r1 - lo],
                [(0, 1, 5, 4), (3, 2, 5, 4), (6, 7, 11, 10), (9, 8, 11, 10), (0, 1, 7, 6), (3, 2, 8, 9), (0, 4, 10, 6), (3, 4, 10, 9), (1, 5, 11, 7), (2, 5, 11, 8)], 'ginger_b'))
    for i, q in enumerate(((a, b, r1, r0), (b * f, a * f, r0, r1))):
        m.add(shingles(*q, ('blue', 'white'), 13, 11, seed=i))
        m.add(cover(*q, .62, ice, n=5, thick=5, deep=9, seed=i + 1, lift=4))
        m.add(valance(q[0], q[1], (0, -1 if i == 0 else 1, 0), ice, n=5, deep=(5, 9), top=3, thick=4.4, seed=i + 3))
        for e in ((q[0], q[3]), (q[1], q[2])):
            m.add(rope('verge', [e[0] + (e[1] - e[0]) * t + np.array([0, 0, 2.6]) for t in np.linspace(0, 1, 10)], 4.2, pipe_, 9))
            for j, t in enumerate((.12, .45, .76)):
                m.add(gem(e[0] + (e[1] - e[0]) * t + np.array([0, 0, 5.5]), 5, GEMS[(i * 3 + j) % 6]))
    m.add(gem((F + 5, 0, apex + 5), 8, 'gem_red', n=20), gem((F / 2 - 4, 0, apex + 4), 6, 'gem_yellow'))
    # The bird: a chick of yellow marzipan on a wafer finger.
    bird = [put(ball_('body', 1, 'yellowice', 24), (32, 0, 43), None, (12, 9.5, 9.5)), put(ball_('head', 8, 'yellowice', 24), (39.5, 0, 53)),
            put(ball_('tail', 1, 'yellowice', 14), (20, 0, 47), (0, 35, 0), (7, 4.5, 2.6)),
            put(spin('beak', curve([(0, 8), (1.6, 5), (3.6, 0), (1.5, -.6)], 10), 'gem_orange', 14), (46, 0, 52.5), (0, 90, 0)),
            on(board('perch', rect_(-24, -5, 14, 5), 3.4, 'wafer', bevel=1, r=2.5), (32, 0, 31.5), (1, 0, 0), (0, 1, 0))]
    for s in (-1, 1):
        bird += [put(ball_('eye', 1.8, 'liquorice', 12), (45, s * 4.1, 55.5)), put(ball_('wing', 1, 'gem_orange', 16), (30, s * 9.2, 44), (0, -14, 0), (8, 2.4, 5)),
                 rope('leg', [(33, s * 3.4, 34), (33, s * 3.4, 36), (33, s * 3.4, 38)], .9, 'gem_orange', 6, up=(1, 0, 0), taper=0)]
    bird.append(put(ball_('tuft', 2.2, 'gem_red', 10, 1.4), (38, 0, 61)))
    m.add(bird, node='bird')
    m.save()


# ── The merry-go-round ──────────────────────────────────────────────────────

HORSE = [(-22, 0), (-14.5, 0), (-12.5, 9), (-6, 15), (7, 15), (13, 9), (14.5, 0), (22, 0), (21, 14), (20, 23), (24, 30), (31, 27), (35.5, 31), (33.5, 37), (26, 43.5), (23.5, 50),
         (19.5, 44.5), (12, 41), (6, 33), (-9, 32), (-18, 34), (-26, 29), (-31, 15), (-25.5, 20), (-21.5, 24), (-22.5, 13)]


def horse(col):
    """A gingerbread cookie horse in the x-z plane, facing +x, feet at 0, iced on both sides."""
    out = [on(board('horse', HORSE, 8, 'ginger', bevel=2, res=2, r=2.6, wob=.15), (0, 4, 0), (1, 0, 0), UP)]
    for s in (-1, 1):
        y = s * 4.2
        u = (-s, 0, 0)
        flip = lambda P: [(x * -s, z) for x, z in P]
        saddle = [(-8, 34), (6, 34.5), (8, 27), (4, 19), (-6, 19), (-9, 27)]
        out.append(on(board('saddle', flip(saddle), 2, col, bevel=.8, r=2.5, wob=.1, back=False), (0, s * 3.9, 0), u, UP))
        out.append(rope('hem', [(x, s * 5.6, z) for x, z in fillet([(-8, 33.5), (-9, 27), (-6, 19), (4, 19), (8, 27), (6, 34)], 2, 4)], .9, 'icing', 6, up=(0, 1, 0)))
        out.append(rope('bridle', [(x, y, z) for x, z in ((19.5, 38), (23, 36), (27, 33), (29, 29))], .8, 'icing', 6, up=(0, 1, 0)))
        out.append(put(ball_('eye', 1.5, 'liquorice', 10), (26, y, 38.6)))
        for x in (-18.3, 18.3):
            out.append(rope('hoof', [(x - 3.6, y, 3.4), (x, y, 2.8), (x + 3.6, y, 3.4)], 1.3, 'icing', 6, up=(0, 1, 0), taper=.2))
    mane = np.array([(23.5, 48.5), (18.5, 45), (12.5, 41.5), (8, 36.5), (6, 33)])
    out.append(rope('mane', [(x, 0, z) for x, z in curve(mane, 12, 2)], 4.2, 'pinkice' if col != 'pink' else 'yellowice', 8, up=(0, 1, 0), taper=.12))
    out.append(rope('tail', [(x, 0, z) for x, z in curve([(-24, 30), (-31, 27), (-34, 18), (-31, 10)], 10, 2)], 3.4, 'pinkice' if col != 'pink' else 'yellowice', 8, up=(0, 1, 0), taper=.2))
    return out


def carousel():
    m = Model('carousel')
    R, hole = 165.0, (112.0, 17.0)
    height = lambda d: (.6 + 2.4 * (1 - (d / R) ** 2)) * math.sqrt(max(0, 1 - (1 - min(1, (R - d) / 3)) ** 2)) if d < R else 0.0
    # The floor: its plan with the cup's hole in it, every point lifted to its height.
    from mathutils import geometry
    loops = [disc_(R - .01, 144), disc_(R - 1, 144), disc_(R - 3, 144), disc_(hole[1], 48, hole[0]), disc_(20, 48)]
    pts, edges = [], []
    for l in loops:
        k = len(pts)
        pts += [tuple(p) for p in l]
        edges += [(k + i, k + (i + 1) % len(l)) for i in range(len(l))]
    for d in np.arange(28, R - 5, 8):
        for q in disc_(d, int(TAU * d / 9)):
            if math.hypot(q[0] - hole[0], q[1]) > hole[1] + 4:
                pts.append(tuple(q))
    v, _, fc, *_ = geometry.delaunay_2d_cdt([Vector(p) for p in pts], edges, [], 0, 1e-4)
    V = [(p.x, p.y, height(p.length)) for p in v]
    F = []
    for t in fc:
        c = sum((v[i] for i in t), Vector((0, 0))) / 3
        if c.length < R and c.length > 20 and math.hypot(c.x - hole[0], c.y) > hole[1]:
            F.append(t)
    o = mesh('dark', np.array(V) * U, F, None, M('floor'))
    o.data.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array([V[i][:2] for t in F for i in t], np.float32).ravel() * U)
    m.add(own(o), node='floor')
    m.add(spin('skirt', [(R, .02), (R, -2.5), (R, -5)], 'floor', 144, uv='strip', cuts=1), node='floor')
    # Horses at a board angle a: the game's y is -y here, and the floor turns towards larger a.
    for i, (a, col) in enumerate(zip((50, 110, 180, 250, 310), ('red', 'yellow', 'blue', 'pink', 'violet'))):
        t = -math.radians(a)
        c = np.array([145 * math.cos(t), 145 * math.sin(t), 0])
        z = height(145)
        parts = [put(spin('stool', curve([(0, 27), (9.5, 27), (12.6, 24.5), (13, 20), (13, 5), (12, 1), (8, 0)], 22), ['pinkice', 'yellowice'][i % 2], 32), (0, 0, z))]
        parts.append(rope('band', [(12.9 * math.cos(q), 12.9 * math.sin(q), z + 13) for q in np.linspace(0, TAU, 25)], 1.6, 'piping', 8, taper=0))
        parts.append(rope('pole', [(0, 0, h) for h in np.linspace(z + 25, 98, 24)], 2.7, 'cane', 10, up=(1, 0, 0), taper=0))
        parts.append(gem((0, 0, 97), 5, GEMS[i]))
        parts += [put(p, (0, 0, z + 31)) for p in horse(col)]
        for p in parts:
            m.add(put(p, c, (0, 0, -a - 90)), node='floor')
    # The cup rides in the hole: same shape as the course's cup.
    z = height(112)
    cu = own(lathe('inside', [(r * U, (h + z) * U) for r, h in [(18.6, -.4), (18.0, .55), (17.2, .95), (16.2, .8), (15.35, .2), (15.05, -.9), (14.9, -5), (14.6, -14), (14.2, -24), (13.2, -28), (10, -29.4), (3, -29.6), (0, -29.6)]], M('pink'), 40, uv='strip', cuts=1))
    m.add(put(cu, (112, 0, 0)), node='cup').origin('cup', (112, 0, 0))
    # The column in the middle, and the canopy on it.
    m.add(spin('foot', curve([(8, 16), (20, 16), (24, 12), (26, 9), (26, 2), (25, -1)], 20), 'choc', 48), node='column')
    m.add(rope('ring', [(22 * math.cos(q), 22 * math.sin(q), 15.5) for q in np.linspace(0, TAU, 41)], 2.4, 'piping', 8, taper=0), node='column')
    # Mirrors in gold frames all round, with little canes between them, like on the old rides.
    m.add(spin('drum', [(0, 104), (14.5, 104), (14.5, 60), (14.5, 14), (0, 14)], 'white', 32), node='column')
    for i in range(8):
        t = i / 8 * TAU
        n_, u = np.array([math.cos(t), math.sin(t), 0]), np.array([-math.sin(t), math.cos(t), 0])
        pane = arch_(4.6, 0, 58, 64, n=9)
        m.add(on(board('mirror', pane, 1.4, 'mirror', bevel=.4, r=0, wob=0, back=False), n_ * 13.9 + UP * 25, u, UP), node='column')
        edge = np.vstack([pane, pane[:1]])
        m.add(rope('gilt', [n_ * 15.2 + UP * (25 + z) + u * x for x, z in edge], 1.25, 'foil', 6, up=tuple(n_), taper=0), node='column')
        m.add(gem(n_ * 15 + UP * 94, 2.8, GEMS[i % 6], n_, 1), node='column')
        t += TAU / 16
        m.add(rope('cane', [(15.2 * math.cos(t), 15.2 * math.sin(t), z) for z in np.linspace(17, 100, 20)], 1.8, 'cane', 8, up=(1, 0, 0), taper=0), node='column')
    for r, z, q in ((17.6, 19.5, 2.6), (17.6, 100, 2.8)):
        m.add(rope('hoop', [(r * math.cos(t), r * math.sin(t), z) for t in np.linspace(0, TAU, 41)], q, 'foil', 8, taper=0), node='column')
    m.add(spin('neck', curve([(9, 118), (20, 116), (26, 109), (18, 102), (10, 100)], 14), 'foil', 40), node='column')
    m.add(canopy(90, 110, 168), node='top_canopy')
    m.add(gem((0, 0, 168), 10, 'gem_yellow', n=20), rope('pole', [(0, 0, h) for h in np.linspace(176, 206, 8)], 1.5, 'white', 8, up=(1, 0, 0), taper=0), node='top_canopy')
    m.add(on(board('flag', [(0, 0), (26, -7), (0, -15)], 2, 'red', bevel=.7, r=1.5, wob=.1), (1, 1, 206), (1, 0, 0), UP), node='top_canopy')
    m.save()


def canopy(R, z0, z1, wedges=14):
    """Striped tent of pulled sugar with a scalloped, iced hem."""
    out = []
    prof = curve([(4, z1), (14, z1 - 6), (R * .55, z0 + (z1 - z0) * .34), (R - 3, z0 + 6), (R, z0 + 1), (R - 3, z0 - 2)], 18, 3)
    for w in range(wedges):
        a = np.linspace(w, w + 1, 9) / wedges * TAU
        P = []
        for t in a:
            bulge = 1 + .035 * math.sin(np.clip(t * wedges / TAU - w, 0, 1) * math.pi)
            P.append([(r * bulge * math.cos(t), r * bulge * math.sin(t), z) for r, z in prof] + [((r - 3) * math.cos(t), (r - 3) * math.sin(t), z - 3) for r, z in prof[::-1]])
        out.append(own(loft('wedge', np.array(P) * U, np.linspace(0, 1, len(P[0])), M('white' if w % 2 else 'red'))))
        t0, t1 = a[0], a[-1]
        tm = (t0 + t1) / 2
        L = 2 * R * math.sin((t1 - t0) / 2)
        lobe = [(-L / 2, 5), (-L / 2, -2)] + [(-L / 2 * math.cos(q), -2 - 12 * math.sin(q)) for q in np.linspace(0, math.pi, 11)][1:-1] + [(L / 2, -2), (L / 2, 5)]
        c = R * math.cos((t1 - t0) / 2)
        out.append(on(board('hem', lobe, 3, 'yellowice' if w % 2 else 'pinkice', bevel=1.2, r=1, wob=0), (c * math.cos(tm), c * math.sin(tm), z0), (-math.sin(tm), math.cos(tm), 0), UP))
    out.append(rope('edge', [((R + 1.5) * math.cos(t), (R + 1.5) * math.sin(t), z0 + 2) for t in np.linspace(0, TAU, 73)], 3.0, 'piping', 8, taper=0))
    return out


# ── The candy express ───────────────────────────────────────────────────────

def wheel_(m, k, x, y, r):
    """A cookie wheel with a cream centre, its own node so it can roll."""
    s = 1 if y > 0 else -1
    node = f'wheel_{k}'
    prof = pillow(r, 2.3, 0, 3.4, 14)
    m.add(put(spin('tyre', prof, 'choc', 24), (x, y, r), (-90 * s, 0, 0)), put(spin('cream', pillow(r * .62, 1.2, 0, 3, 10), 'white', 20), (x, y + s * 2.0, r), (-90 * s, 0, 0)),
          put(ball_('pin', 1.7, 'red', 10), (x, y + s * 3.0, r)), node=node)
    for j in range(4):
        a = j * math.pi / 2 + .4
        m.add(put(ball_('dot', 1.1, 'gold', 8), (x + r * .42 * math.cos(a), y + s * 2.9, r + r * .42 * math.sin(a))), node=node)
    m.origin(node, (x, y, r))


def train_engine():
    m = Model('train_engine')
    m.add(put(board('frame', rect_(-30, -12.5, 25, 12.5), 5, 'milk', bevel=1.6, r=3, wob=0), (0, 0, 8)))
    m.add(put(spin('boiler', curve([(0, 27), (9, 27), (11, 25), (11, 0), (10, -4), (0, -4)], 22), 'choc', 32), (-1, 0, 24), (0, 90, 0)))
    for x in (4, 12, 20):
        m.add(rope('hoop', [(x, 11 * math.cos(t), 24 + 11 * math.sin(t)) for t in np.linspace(0, TAU, 25)], 1.2, 'piping' if x != 12 else 'gold', 8, up=(1, 0, 0), taper=0))
    m.add(button((26.2, 0, 24), 9.4, (1, 0, 0), 'mint', .22))
    m.add(put(spin('lamp', curve([(0, 3), (2.6, 2.4), (3.6, 0), (2.4, -2), (0, -2)], 12), 'glow', 16), (24, 0, 37.5), (0, 90, 0)))
    # The cab: a hard candy box with arched windows and a wafer roof.
    m.add(put(roundbox('cab', (.205, .29, .25), M('red'), 10, 9), (-18.5, 0, 24.5)))
    for s in (-1, 1):
        m.add(window((-18.5, s * 14.3, 27), (-s, 0, 0), 5, 5.5))
        m.add(rope('trim', [(x, s * 14.3, 15) for x in np.linspace(-29, -9, 5)], 1.3, 'piping', 6))
        m.add(rope('rail', [(x, s * 11.6, 22) for x in np.linspace(-6, 22, 6)], 1.0, 'cane', 8, taper=.05))
    m.add(window((-28.4, 0, 27), (0, -1, 0), 5, 5))
    m.add(put(board('roof', rect_(-14, -18, 13, 18), 4.6, 'yellowice', bevel=2, r=5, wob=.2), (-19, 0, 36.6)))
    m.add(gem((-19, 0, 40.6), 3.4, 'gem_red', h=.9))
    m.add(put(spin('funnel', curve([(0, 41), (4.8, 41), (5.4, 43.8), (7.2, 43.8), (7.4, 41), (3.8, 37), (3.4, 33), (4.4, 32)], 24), 'liquorice', 24), (17, 0, 0)))
    m.add(gem((4, 0, 34), 4.6, 'gem_yellow'))
    # Cow-catcher: a fan of wafer fingers.
    for i in range(5):
        y = (i - 2) * 5.6
        x1 = 32.4 - abs(i - 2) * 2.2
        m.add(rope('finger', [(23, y * .85, 11.5), ((23 + x1) / 2 + 1, y * .95, 6), (x1 - 1.6, y, 2.4)], 1.8, 'wafer', 8, up=(0, 1, 0), taper=.12))
    m.add(rope('beam', [(24.5, y, 11.5) for y in np.linspace(-13, 13, 6)], 2.2, 'red', 8, taper=.05))
    m.add(rope('hook', [(-31, 0, 10), (-29, 0, 10), (-27, 0, 10)], 1.6, 'gold', 8, taper=.1))
    for i, (x, r) in enumerate(((-19, 10), (3, 8), (18, 8))):
        for j, s in enumerate((-1, 1)):
            wheel_(m, i * 2 + j, x, s * 14.6, r)
    m.save()


def train_car():
    m = Model('train_car')
    m.add(put(board('frame', rect_(-26, -12.5, 26, 12.5), 5, 'milk', bevel=1.6, r=3, wob=0), (0, 0, 8)))
    m.add(put(roundbox('body', (.50, .34, .165), M('tint'), 12, 9), (0, 0, 19.5)))
    m.add(put(board('load', rect_(-23, -15, 23, 15), 3, 'choc', bevel=1, r=4, wob=0), (0, 0, 25.4)))
    rim = fillet(rect_(-24.3, -16.3, 24.3, 16.3), 5, 5)
    rim = resample(rim, 4)
    m.add(rope('rim', [(x, y, 27.6) for x, y in np.vstack([rim, rim[:1]])], 1.8, 'piping', 8, taper=0))
    for s in (-1, 1):
        for x in (-16, 0, 16):
            m.add(button((x, s * 17, 19), 4.4, (0, s, 0), 'mint' if x else 'gold', .3))
        m.add(rope('hook', [(s * 27, 0, 10), (s * 25.5, 0, 10), (s * 24, 0, 10)], 1.6, 'gold', 8, taper=.1))
    rnd = random.Random(8)
    spots = [(-15, -7.5), (-15, 7), (-3, -8), (-2, 7.5), (10, -7), (10, 8), (18.5, 0), (-9, 0), (4, .5)]
    for i, (x, y) in enumerate(spots):
        kind = i % 3
        if kind == 0:
            m.add(gem((x, y, 28), 6.4 if i < 7 else 7, GEMS[i % 6], (rnd.uniform(-.2, .2), rnd.uniform(-.2, .2), 1), 1.1))
        elif kind == 1:
            m.add(put(ball_('gum', 6.2, ['blue', 'yellow', 'violet'][i // 3], 18), (x, y, 32.6)))
        else:
            nn = np.array([rnd.uniform(-.4, .4), rnd.uniform(-.6, .6), 1.0])
            m.add(button((x, y, 34 if i < 7 else 38), 7, nn / np.linalg.norm(nn), 'mint', .42))
    for i, x in enumerate((-15, 15)):
        for j, s in enumerate((-1, 1)):
            wheel_(m, i * 2 + j, x, s * 14.6, 8)
    m.save()


def track_path(step=5.0):
    """Points and headings along the oval: half sizes 300 and 170, corners r 150."""
    w, h, r = 300.0, 170.0, 150.0
    P = []
    for cx, cy, a0 in ((w - r, h - r, 0), (-(w - r), h - r, 90), (-(w - r), -(h - r), 180), (w - r, -(h - r), 270)):
        P += [(cx + r * math.cos(math.radians(a0 + t)), cy + r * math.sin(math.radians(a0 + t))) for t in np.linspace(0, 90, 49)]
    P = resample(np.array(P), step)
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    return P, T / np.linalg.norm(T, axis=1, keepdims=True)


def train_track():
    """Bed 52 wide, wafer sleepers, candy-cane rails 26 apart; nothing higher than 0.6."""
    m = Model('train_track')
    P, T = track_path()
    N = np.stack([T[:, 1], -T[:, 0]], 1)
    n, parts = len(P), 16
    for k in range(parts):
        i = np.arange(k * n // parts, (k + 1) * n // parts + 1) % n
        for name, off, sec, mat in (('bed', 0, [(-26, -.1), (-25, -.75), (-12, -1.0), (12, -1.0), (25, -.75), (26, -.1), (26, -6), (-26, -6)], 'milk'),
                                    ('rail', -13, [(-2, -2), (-1.9, .1), (-1.1, .58), (1.1, .58), (1.9, .1), (2, -2)], 'red'),
                                    ('rail', 13, [(-2, -2), (-1.9, .1), (-1.1, .58), (1.1, .58), (1.9, .1), (2, -2)], 'red')):
            sec = np.array(sec, float)
            G = np.zeros((len(i), len(sec), 3))
            G[..., :2] = P[i][:, None] + N[i][:, None] * (off + sec[:, 0])[None, :, None]
            G[..., 2] = sec[None, :, 1]
            m.add(own(loft(name, G * U, np.linspace(0, 1, len(sec)), M(mat))))
    ties = resample(P, 20.3)
    for j, p in enumerate(ties):
        i = int(np.argmin(((P - p) ** 2).sum(1)))
        o = board('sleeper', rect_(-3.6, -20.5, 3.6, 20.5), 3, 'wafer', bevel=.7, res=0, r=1.6, wob=.2, seed=j, back=False)
        m.add(on(o, (p[0], p[1], -2.85), (T[i][0], T[i][1], 0), (-T[i][1], T[i][0], 0)))
    m.save()


# ── Curling ─────────────────────────────────────────────────────────────────

def curling_stone():
    m = Model('curling_stone')
    m.add(spin('stone', curve([(0, 13.2), (11, 13.2), (16, 12.6), (19.4, 10.5), (20, 8), (20, 6), (19, 3), (15.5, .8), (12, .2), (6, .4)], 34), 'granite', 56))
    m.add(rope('band', [(19.75 * math.cos(t), 19.75 * math.sin(t), 7) for t in np.linspace(0, TAU, 49)], .55, 'tint', 8, taper=0))
    m.add(spin('cap', curve([(0, 15.4), (6.4, 15.4), (8.6, 14.6), (9, 13.2), (8, 12.8)], 14), 'tint', 32))
    m.add(rope('handle', curve([(-3, 0, 14.5), (-3, 0, 18.6), (4, 0, 18.6), (12.5, 0, 17.8)], 16, 3), 1.9, 'tint', 10, up=(0, 1, 0), taper=.10))
    m.save(1024)


def curling_target():
    m = Model('curling_target')
    for r1, r0, mat in ((100, 66.6, 'blue'), (65.8, 32.4, 'white'), (31.6, 15.5, 'red')):
        m.add(spin('dark', [(r0, .05), (r0 + .3, .26), (r0 + .9, .30), (r1 - .9, .30), (r1 - .3, .26), (r1, .05)], mat, 96))
    m.save(1024)


# ── The castle ──────────────────────────────────────────────────────────────

def cone(r, z0, z1, mat, turns=2.2, ribs=9, n=72):
    """A pointed roof like whipped sugar, with ribs winding up it."""
    prof = curve([(0, z1), (r * .10, z1 - 4), (r * .52, z0 + (z1 - z0) * .42), (r * .97, z0 + 4), (r, z0), (r * .9, z0 - 3), (r * .5, z0 - 3)], 34, 3)

    def wind(P, th, t):
        a = th[None] * ribs + (P[..., 2] / U - z0) / (z1 - z0) * turns * TAU
        k = np.clip((1 - t[:, None]) * 6, 0, 1)
        P[..., :2] *= (1 + .055 * k * (np.abs(np.cos(a / 2)) ** .7 - .5))[..., None]
        return P
    return spin('cone', prof, mat, n, warp=wind, uv='polar')


def castle_tower():
    m = Model('castle_tower')
    top = 'top_tower'
    m.add(spin('wall', curve([(0, 31), (36, 31), (37.6, 30), (37.6, 12), (38.4, 10), (39.8, 8), (40, 3), (39.4, 0), (30, 0)], 30, 2), 'brick', 64, uv='strip', cuts=2))
    m.add(rope('ring', [(37 * math.cos(t), 37 * math.sin(t), 31) for t in np.linspace(0, TAU, 57)], 2.9, 'piping', 8, taper=0))
    m.add(put(spin('lid', [(0, 32.6), (20, 32.6), (36, 32), (37, 30)], 'icing', 48)))
    m.add(spin('wall', [(36.6, 86), (36.8, 60), (37.4, 31), (30, 31)], 'brick', 64, uv='strip', cuts=2), node=top)
    m.add(spin('gallery', curve([(20, 100), (41, 100), (43.5, 98), (43.5, 92), (40, 87), (36, 83)], 20), 'wafer', 64, uv='strip'), node=top)
    drops = [((43.8) * math.cos(t), 43.8 * math.sin(t)) for t in np.linspace(0, TAU, 73)]
    m.add(rope('ledge', [(x, y, 99) for x, y in drops], 2.7, 'yellowice', 8, taper=0), node=top)
    for i in range(16):
        a = i / 16 * TAU
        b = np.array([math.cos(a), math.sin(a), 0])
        m.add(put(ball_('drip', 1, 'yellowice', 12), b * 44 + UP * (95.5 if i % 2 else 94), (0, 0, math.degrees(a)), (2.4, 5.2, 7.5 if i % 2 else 5.5)), node=top)
    for i in range(4):
        a = (i + .5) / 4 * TAU
        b = np.array([math.cos(a), math.sin(a), 0])
        m.add(window(b * 36.4 + UP * 63, (-b[1], b[0], 0), 7.5, 12, bars='icing', sill='icing'), node=top)
        a = i / 4 * TAU
        b = np.array([math.cos(a), math.sin(a), 0])
        m.add(button(b * 36.8 + UP * 58, 6, b, 'mint', .4), gem(b * 36.6 + UP * 76, 4, GEMS[i], b), node=top)
    m.add(cone(42, 101, 176, 'tint'), node=top)
    m.add(rope('pole', [(0, 0, z) for z in np.linspace(172, 206, 8)], 1.6, 'cane', 8, up=(1, 0, 0), taper=0), gem((0, 0, 205), 3.6, 'gem_yellow'), node=top)
    m.add(on(board('flag', [(0, 0), (28, -8), (0, -17)], 2.2, 'yellow', bevel=.8, r=2, wob=.2), (1, 1.1, 203), (1, 0, 0), UP), node=top)
    m.save()


def castle_gate():
    """An arch from wall to wall, y -50 to 50. Below 30 only a foot on each wall's end; the way through is open."""
    m = Model('castle_gate')
    top = 'top_gate'
    for s in (-1, 1):
        y0, y1 = sorted((s * 51.2, s * 72))
        m.add(on(board('foot', rect_(-y1, 0, -y0, 28), 26, 'brick_pink', bevel=1.6, r=2), (13, 0, 0), (0, -1, 0), UP))
        m.add(put(board('cap', rect_(-13.8, y0 - .3, 13.8, y1 + .3), 3.6, 'icing', bevel=1.6, r=4, wob=.3), (0, 0, 26.6)))
    th = 26.0
    hole = [(51 * math.cos(t), 30.2 + 31 * math.sin(t)) for t in np.linspace(0, math.pi, 25)]
    top_line = [(72, 86), (58, 86), (58, 77), (44, 77), (44, 86), (30, 86), (30, 77), (24, 77), (14, 94), (-14, 94), (-24, 77), (-30, 77), (-30, 86), (-44, 86), (-44, 77), (-58, 77), (-58, 86), (-72, 86)]
    shape = [(-72, 30.2)] + hole[::-1] + [(72, 30.2)] + top_line
    m.add(on(board('arch', shape, th, 'brick_pink', bevel=2, res=2, r=0, wob=0), (th / 2, 0, 0), (0, -1, 0), UP), node=top)
    for sx in (-1, 1):
        face = sx * (th / 2)
        m.add(rope('arch', [(face, 54.8 * math.cos(t), 30.6 + 34.5 * math.sin(t)) for t in np.linspace(0, math.pi, 33)], 4.0, 'cane', 12, up=(1, 0, 0), taper=0), node=top)
        heart = [(0, -8), (9, 1), (9.5, 7), (5, 10), (0, 6.5), (-5, 10), (-9.5, 7), (-9, 1)]
        m.add(on(board('heart', heart, 3, 'red', bevel=1.3, r=2, res=2, wob=0), (face, 0, 80), (0, sx, 0), UP), node=top)
        for s in (-1, 1):
            m.add(button((face, s * 36, 69.5), 5, (sx, 0, 0), 'mint', .4), gem((face, s * 63, 64), 5, 'gem_yellow' if s > 0 else 'gem_blue', (sx, 0, 0)), node=top)
    for a, b in ((65, 0), (37, 0), (-37, 0), (-65, 0)):
        m.add(put(board('snow', rect_(-14.5, a - 8.3, 14.5, a + 8.3), 5, 'snow', bevel=2.2, r=5, wob=.4, gap=5), (0, 0, 84.5)), node=top)
    m.add(put(board('snow', rect_(-14.5, -15.5, 14.5, 15.5), 5.5, 'snow', bevel=2.4, r=6, wob=.4, gap=5), (0, 0, 92.5)), gem((0, 0, 97), 8, 'gem_green', n=20), node=top)
    m.save()


def drawbridge():
    """Hinged at the origin, reaching to x -94. The upper side is at height 1; the decorated underside shows when it is up."""
    m = Model('drawbridge')
    n = 8
    for i in range(n):
        x1 = -.6 - i * 94 / n
        x0 = x1 - 94 / n + .9
        m.add(put(board('plank', rect_(x0, -37.2, x1, 37.2), 5, 'wafer' if i % 2 else 'milk', bevel=.9, r=2, wob=.25, seed=i), (0, 0, -4)))
    for s in (-1, 1):
        m.add(put(board('beam', rect_(-93, s * 26 - 4, -2, s * 26 + 4), 3.4, 'choc', bevel=1.2, r=2), (0, 0, -7)))
        m.add(rope('edge', [(x, s * 36.3, -1.2) for x in np.linspace(-92.6, -1.4, 20)], 1.5, 'cane', 8, taper=0))
    m.add(rope('hinge', [(0, y, -1.6) for y in np.linspace(-37, 37, 12)], 2.0, 'liquorice', 10, up=(1, 0, 0), taper=.03))
    heart = [(0, -13), (15, 2), (15.5, 11), (8, 16), (0, 10.5), (-8, 16), (-15.5, 11), (-15, 2)]
    m.add(on(board('heart', heart, 3, 'pinkice', bevel=1.3, r=3, res=2, wob=0), (-47, 0, -4), (0, 1, 0), (-1, 0, 0)))
    m.save(1024)


def cannon():
    """The basket is a flat cookie, r 25, that a ball rolls onto. Node `barrel` turns about y at its trunnions."""
    m = Model('cannon')
    m.add(put(spin('cookie', curve([(0, .1), (12, .1), (21, .3), (23.5, .95), (25.4, .7), (26, -.4), (25, -2)], 24), 'ginger', 56)))
    for i in range(12):
        a = (i + .5) / 12 * TAU
        m.add(put(ball_('chip', 1, 'choc', 8), (21.8 * math.cos(a), 21.8 * math.sin(a), .5), (0, 0, 30 * i), (1.6, 1.3, .55)))
    # A dark dish inside, and a woven rim: a low lip on the side the ball comes from (-x), rising to a backrest.
    m.add(spin('dish', curve([(0, .75), (12, .75), (18, 1.1), (19.6, .9), (20, .1)], 16), 'choc', 48))
    m.add(rope('ring', [(12 * math.cos(t), 12 * math.sin(t), .8) for t in np.linspace(0, TAU, 41)], .5, 'pinkice', 6, taper=0))
    rise = lambda t: 1.2 + 11 * float(np.clip((1.95 - abs(t)) / .9, 0, 1) ** 2 * (3 - 2 * np.clip((1.95 - abs(t)) / .9, 0, 1)))
    T = np.linspace(-math.pi, math.pi, 73)
    P = [[(r * math.cos(t), r * math.sin(t), z) for r, z in ((24.6, -1), (24.8, .4), (24.8 + rise(t) * .16, rise(t) - .5), (26.2 + rise(t) * .16, rise(t)), (27.6 + rise(t) * .16, rise(t) - .6), (27.8, .4), (27.8, -1))] for t in T]
    m.add(own(loft('rim', np.array(P) * U, np.linspace(0, 1, 7), M('wafer'))))
    for k in (.3, .62):
        for q, r in ((24.6, -1), (28.0, 1)):
            t_ = np.linspace(-1.55, 1.55, 60)
            m.add(rope('weave', [((q + rise(t) * .16 * k + r * .5 * math.sin(t * 26 + k * 10)) * math.cos(t), (q + rise(t) * .16 * k + r * .5 * math.sin(t * 26 + k * 10)) * math.sin(t), rise(t) * k) for t in t_], 1.1, 'milk', 6, taper=.05))
    m.add(rope('brim', [((26.2 + rise(t) * .16) * math.cos(t), (26.2 + rise(t) * .16) * math.sin(t), rise(t) + .4) for t in np.linspace(-1.75, 1.75, 50)], 1.9, 'cane', 10, taper=.08))
    # The carriage stands ahead of the basket.
    for s in (-1, 1):
        m.add(on(board('cheek', [(22, 4), (66, 4), (68, 14), (52, 30), (40, 36), (32, 32), (26, 16)], 5, 'milk', bevel=1.5, r=4, wob=.15), (0, s * 13.5 + 2.5, 0), (1, 0, 0), UP))
        m.add(button((58, s * 20, 13), 13, (0, s, 0), 'mint', .20), put(ball_('pin', 3, 'gold', 12, .6), (58, s * 23.6, 13), (90, 0, 0)))
        m.add(put(ball_('pin', 3.2, 'gold', 12, .6), (41, s * 17, 28), (90, 0, 0)))
    m.add(rope('axle', [(58, y, 13) for y in np.linspace(-19, 19, 5)], 2.4, 'choc', 8, up=(1, 0, 0), taper=0))
    prof = curve([(0, -23), (4, -23), (5, -20), (9.5, -18.5), (13.4, -13), (13.8, -4), (12.6, 14), (11.6, 40), (14.2, 44), (14.6, 48), (13, 50), (10.4, 50), (9.8, 47), (9.6, 26), (0, 25)][::-1], 58, 2)
    barrel = [spin('barrel', prof, 'choc', 40)]
    for z, r, mat in ((-8, 13.9, 'piping'), (10, 13.0, 'gold'), (34, 12.0, 'piping')):
        barrel.append(rope('hoop', [(r * math.cos(t), r * math.sin(t), z) for t in np.linspace(0, TAU, 33)], 1.7, mat, 8, taper=0))
    barrel.append(gem((0, 0, -21), 4.6, 'gem_red', (0, 0, -1), 1))
    star_ = [((7 if i % 2 == 0 else 3.2) * math.sin(i * math.pi / 5), (7 if i % 2 == 0 else 3.2) * math.cos(i * math.pi / 5)) for i in range(10)]
    barrel.append(on(board('star', star_, 2, 'yellowice', bevel=.8, r=1, wob=0), (-11.6, 0, 22), (0, -1, 0), UP))
    for p in barrel:
        m.add(put(p, (41, 0, 28), (0, 50, 0)), node='barrel')
    m.origin('barrel', (41, 0, 28))
    m.save()


# ── The fondue fountain ─────────────────────────────────────────────────────

def fall_uv(o, flip=False):
    """u across the flow, v down it: 60 units are 1."""
    uv = o.data.uv_layers['UVMap'].data
    A = np.empty(len(uv) * 2, np.float32)
    uv.foreach_get('uv', A)
    A = A.reshape(-1, 2)
    uv.foreach_set('uv', (A[:, ::-1] / (60 * U)).ravel())
    return own(o)


def choco_fall():
    """Curtains over the arcs of both pools: from behind the middle tier's rim wall (r 155 to 173, its top 48.6 above the turf),
    over it and down to the turf, so they show from both sides. `drink_fall` has no picture; its uv runs down the fall."""
    m = Model('choco_fall')
    for a0, a1 in ((24, 56), (304, 324)):
        n = int((a1 - a0) * 3.2)
        P = []
        for i in range(n + 1):
            a = -math.radians(a0 + (a1 - a0) * i / n)
            e = min(1, min(i, n - i) / 5)
            q = math.sqrt(max(.02, 1 - (1 - e) ** 2))                  # the sides of the curtain are round
            f = 1.1 * math.sin(i * .9) + .8 * math.sin(i * .41 + 1)      # folds, deeper lower down
            g = .5 * math.sin(i * .63 + 2)
            out = np.array([(153.0 + g, 31 + 3 * g), (152.9 + g * .6, 38.5), (154.2, 44.6), (157.6, 48.9), (164, 50.6 + g * .5), (170.4, 48.9), (173.9 + f * .3, 44.6),
                            (176.6 + f * .5, 37), (180.6 + f * .6, 27), (181.6 + f * .7, 13), (182 + f * .8, 3.4), (184 + f, -.6), (184.4, -2.5)])      # clear of the frosting on the cake
            back = np.array([(155.6, 31 + 3 * g), (155.6, 38), (156.8, 42.6), (159.4, 45.8), (164, 47), (168.6, 45.8), (171.2, 42.6), (172, 36), (173, 27), (173, 13), (173, 3), (173, -.6), (173, -2.5)])
            c = (out + back) / 2
            sec = np.vstack([c + (out - c) * q, (c + (back - c) * q)[::-1]])
            P.append([(r * math.cos(a), r * math.sin(a), z) for r, z in sec])
        P = np.array(P)
        P = np.concatenate([P[:1], P, P[-1:]])
        for k, s_ in ((0, 1), (-1, -2)):                                  # close the ends along the middle of the sheet
            mid = (P[s_] + P[s_][::-1]) / 2
            P[k] = mid
        m.add(fall_uv(loft('fall', P * U, np.linspace(0, 1, P.shape[1]), M('drink_fall'))))
    m.save()


def fondue_fountain():
    """Hole 7, on the top tier: a biscuit basin r 30 and 22 high, two bells of flowing chocolate, a strawberry at 95."""
    m = Model('fondue_fountain')
    top = 'top_fountain'
    # The basin: a waisted biscuit bowl with an iced rim, on a chocolate foot.
    m.add(spin('foot', curve([(18, 7), (27, 6.4), (29.4, 4), (29.6, 1.2), (28, 0), (18, 0)], 18), 'choc', 64))
    m.add(spin('bowl', curve([(25.4, 17), (26, 20.6), (27.6, 21.6), (29.2, 20.4), (29.3, 17), (28.4, 11), (26, 6), (22, 5)], 28), 'ginger', 72))
    m.add(rope('rim', [(27.6 * math.cos(t), 27.6 * math.sin(t), 20.2) for t in np.linspace(0, TAU, 57)], 2.3, 'cane', 10, taper=0))
    m.add(rope('bead', [(27.4 * math.cos(t), 27.4 * math.sin(t), 6.6) for t in np.linspace(0, TAU, 57)], 1.7, 'piping', 8, taper=0))
    for i in range(12):
        a = i / 12 * TAU
        b = np.array([math.cos(a), math.sin(a), 0])
        nn = np.array([math.cos(a) * .95, math.sin(a) * .95, -.3])
        m.add(button(b * 27.5 + UP * 13, 3.6, nn / np.linalg.norm(nn), ['mint', 'yellow', 'pink', 'blue'][i % 4], .4))

    def folds(k, deep, z0, z1, wave=0.0, seed=0.0):
        """Folds that get deeper on the way down from z0 to z1."""
        def w(P, th, t):
            d = np.clip((z0 - P[..., 2] / U) / (z0 - z1), 0, 1)
            a = np.sin(th * k + seed) * .6 + np.sin(th * (k * 2 - 3) + seed * 2 + 1) * .4
            P[..., :2] *= (1 + deep * d * a)[..., None]
            P[..., 2] += wave * U * d ** 3 * np.sin(th * (k - 2) + seed)
            return P
        return w

    def flow(name, prof, n, warp):
        return fall_uv(lathe(name, np.asarray(prof, float) * U, M('drink_fall'), n, uv='strip', cuts=1, warp=warp))
    # The chocolate in the basin, heaped where the lower bell lands; that heap also closes the piece when the top fades.
    m.add(flow('pool', curve([(0, 28.6), (8, 28.4), (15, 26.4), (19.5, 21.6), (22, 19), (25.8, 18.4), (26.4, 17)], 26), 72, folds(9, .02, 28, 18)))
    # The column with its two golden plates.
    m.add(rope('column', [(0, 0, z) for z in np.linspace(24, 88, 22)], 5.2, 'cane', 16, up=(1, 0, 0), taper=0), node=top)
    for z, r in ((47, 19), (73, 11)):
        m.add(spin('plate', curve([(5, z + 1), (r * .8, z), (r, z - 1.6), (r * .94, z - 3), (r * .5, z - 4.4), (5, z - 7)], 18), 'foil', 40), node=top)
    # The bells: domed, swelling over the plate's edge and drawn in on the way down, like water off an umbrella.
    for z1, r1, z0, r0, k, s_ in ((52, 22.2, 25.4, 18.6, 11, .4), (78, 13.4, 49.4, 9.6, 8, 2.0)):
        out = curve([(5, z1 + 1.8), (r1 * .5, z1 + .6), (r1 * .86, z1 - 3), (r1, z1 - 7.2), (r1 - .6, z1 - 11), (r0 + (r1 - r0) * .35, z0 + 7), (r0, z0 + 2), (r0 + .8, z0)], 28, 3)
        inn = curve([(r0 - 1.2, z0 - .2), (r0 - 2, z0 + 3), (r0 + (r1 - r0) * .35 - 2, z0 + 8), (r1 - 2.6, z1 - 11.5), (r1 * .8, z1 - 7.6)], 14, 3)
        m.add(flow('bell', np.vstack([out, inn]), 72, folds(k, .05, z1 - 5, z0, .7, s_)), node=top)
    m.add(put(spin('nozzle', curve([(0, 90), (5, 89.6), (7.0, 87.6), (6.8, 85.4), (5, 84.6)], 14), 'foil', 32)), node=top)
    # A strawberry, tip down in the icing, its leaves on top.
    m.add(put(spin('berry', curve([(0, 95.4), (3.6, 95.2), (6.0, 92.8), (5.6, 89), (3.4, 86), (0, 84.6)], 22), 'gem_red', 28)), node=top)
    for i in range(6):
        a = i / 6 * TAU
        m.add(rope('leaf', [(.4 * math.cos(a), .4 * math.sin(a), 95.4), (2.6 * math.cos(a), 2.6 * math.sin(a), 96.0), (5.0 * math.cos(a), 5.0 * math.sin(a), 95.0), (6.6 * math.cos(a), 6.6 * math.sin(a), 92.8)], 1.15, 'green', 6, taper=.45), node=top)
    m.save(1024)


# ── Gumballs and decorations ────────────────────────────────────────────────

def gumball():
    """Radius 1.0 like the bumper, sunk a little: the centre is 0.72 above the turf."""
    m = Model('gumball')
    m.add(put(ball_('ball', 100, 'tint', 64), (0, 0, 72)))
    m.save(1024)


def gumball_machine():
    m = Model('gumball_machine')
    m.add(spin('foot', curve([(40, 92), (62, 90), (66, 84), (70, 40), (82, 22), (92, 14), (94, 6), (92, 0), (60, 0)], 44), 'red', 72))
    m.add(rope('ring', [(65 * math.cos(t), 65 * math.sin(t), 88) for t in np.linspace(0, TAU, 65)], 6, 'piping', 10, taper=0))
    m.add(rope('ring', [(91 * math.cos(t), 91 * math.sin(t), 11) for t in np.linspace(0, TAU, 73)], 4.5, 'gold', 10, taper=0))
    # The front looks towards -y (the game's +y): coin slot, handle and chute.
    m.add(put(spin('plate', pillow(25, 4, 0, 3, 14), 'gold', 40), (0, -70, 58), (82, 0, 0)))
    m.add(rope('handle', [(-14, -78, 58), (0, -79, 58), (14, -78, 58)], 5, 'white', 10, taper=.2), put(ball_('knob', 8, 'red', 18), (0, -80, 58)))
    m.add(on(board('chute', arch_(17, 0, 14, 28, n=11), 6, 'gulp', bevel=2, r=2, wob=0), (0, -78, 12), (1, 0, 0), (0, .25, 1)))
    m.add(rope('chute', [(17 * -math.cos(t), -84 + .24 * 14 * math.sin(t), 26 + 15 * math.sin(t)) for t in np.linspace(-.6, math.pi + .6, 16)], 3, 'white', 8, up=(0, 1, 0)))
    c, R = np.array([0, 0, 176.0]), 92.0
    rnd = np.random.default_rng(5)
    pts = []
    cols = ['red', 'yellow', 'green', 'blue', 'violet', 'pink', 'white']
    for _ in range(9000):
        d = rnd.normal(size=3)
        p = d / np.linalg.norm(d) * (R - 17) * rnd.uniform(.93, 1)
        if p[2] > 34 + 8 * math.sin(p[0] * .05) or p[2] < -78:
            continue
        if all(np.linalg.norm(p - q) > 26.5 for q in pts):
            pts.append(p)
    for x in np.arange(-60, 61, 27):
        for y in np.arange(-60, 61, 27):
            p = np.array([x + rnd.uniform(-4, 4), y + rnd.uniform(-4, 4), 24 + rnd.uniform(-3, 6)])
            if np.linalg.norm(p) < R - 20 and all(np.linalg.norm(p - q) > 24 for q in pts):
                pts.append(p)
    for i, p in enumerate(pts):
        m.add(put(ball_('gum', 14.5, cols[i % 7], 16), c + p))
    m.add(put(ball_('globe', R, 'glass', 56), c), node='globe')
    m.add(put(spin('cap', curve([(0, 22), (20, 20), (44, 10), (50, 4), (50, -4), (44, -8), (20, -8)], 30), 'red', 60), (0, 0, 268)))
    m.add(rope('ring', [(48 * math.cos(t), 48 * math.sin(t), 266) for t in np.linspace(0, TAU, 49)], 4.5, 'piping', 8, taper=0))
    m.add(put(ball_('top', 11, 'gold', 24), (0, 0, 296)))
    m.save()


def candy_bow():
    """A satin bow lying over the stick, leaning back a little so it faces up and towards -y (the game's +y)."""
    m = Model('candy_bow')
    t = np.linspace(0, 1, 44)
    parts = []
    for s in (-1, 1):
        x = s * (8 + 96 * np.sin(t * math.pi) ** .85)
        z = 34 * np.sin(t * TAU) * np.sin(t * math.pi) ** .35 + 14 * np.sin(t * math.pi)
        w = 11 + 20 * np.sin(t * math.pi) ** .8
        parts.append(own(strip('lobe', np.stack([x, 0 * t, z], 1), w, 3.2, M('pink'))))
        x = s * (6 + 80 * t)
        z = -8 - 62 * t ** 1.4 + 7 * np.sin(t * 7)
        parts.append(own(strip('tail', np.stack([x, 14 + 14 * t, z], 1), 10 + 11 * t, 3.0, M('pink'))))
    parts.append(put(ball_('knot', 1, 'pink', 28), (0, 0, 4), None, (17, 26, 19)))
    parts.append(gem((0, -24, 4), 13, 'gem_yellow', (0, -1, 0), .9, 22))
    for p in parts:
        m.add(put(p, (0, 0, 62), (-28, 0, 0)))
    lo = min((q.data.vertices[i].co.z for q in m.nodes['candy_bow'] for i in range(0, len(q.data.vertices), 7)))
    for p in m.nodes['candy_bow']:
        move(p, (0, 0, -lo - .01))
    m.save(1024)


def chocolate_lid():
    """The lid of the box, 216 wide, leaning back. Its outside looks towards -y (the game's +y)."""
    m = Model('chocolate_lid')
    parts = [board('lid', rect_(-108, 0, 108, 140), 10, 'red', bevel=3, res=3, r=12, wob=0)]
    edge = resample(fillet(rect_(-100, 8, 100, 132), 8, 6), 6)
    parts.append(rope('edge', [(x, y, 10) for x, y in np.vstack([edge, edge[:1]])], 1.7, 'gold', 8, taper=0))
    parts.append(put(board('ribbon', rect_(-9, -.5, 9, 140.5), 12, 'gold', bevel=1.2, r=1, wob=0), (-52, 0, -1)))
    parts.append(put(board('ribbon', rect_(-108.5, -9, 108.5, 9), 12, 'gold', bevel=1.2, r=1, wob=0), (0, 88, -1)))
    t = np.linspace(0, 1, 36)
    for s in (-1, 1):
        x, z = s * (3 + 32 * np.sin(t * math.pi) ** .85), 12 * np.sin(t * TAU) * np.sin(t * math.pi) ** .35 + 7 * np.sin(t * math.pi)
        parts.append(put(own(strip('lobe', np.stack([x, 0 * t, z], 1), 4 + 8 * np.sin(t * math.pi) ** .8, 1.5, M('gold'))), (-52, 88, 15)))
    parts.append(put(ball_('knot', 1, 'gold', 20), (-52, 88, 17), None, (8, 9, 6)))
    heart = [(0, -20), (22, 3), (23, 16), (12, 24), (0, 15), (-12, 24), (-23, 16), (-22, 3)]
    parts.append(put(board('heart', heart, 7, 'choc', bevel=3, r=4, res=3, wob=0), (38, 44, 9)))
    w = np.linspace(-13, 13, 30)
    parts.append(rope('squiggle', np.stack([38 + w, 50 + 4 * np.sin(w * .7), 0 * w + 16.6], 1), 1.5, 'pinkice', 8))
    for p in parts:
        m.add(put(p, (0, 0, 0), (72, 0, 0)))
    for p in m.nodes['chocolate_lid']:
        move(p, (0, 0, .015))
    m.save()


# ── Running, checking, looking ──────────────────────────────────────────────

LANDMARKS = {
    'mill_house_0': mill_house_0, 'sail_100': lambda: sail('sail_100', 100, 24), 'mill_house_2': mill_house_2, 'sail_72': lambda: sail('sail_72', 72, 20),
    'gummy_bear': gummy_bear, 'water_wheel': water_wheel, 'wheel_house': wheel_house, 'castle_tower': castle_tower, 'castle_gate': castle_gate,
    'drawbridge': drawbridge, 'cannon': cannon, 'train_engine': train_engine, 'train_car': train_car, 'train_track': train_track, 'station': station,
    'carousel': carousel, 'clock_hand_158': clock_hand_158, 'clock_hand_100': clock_hand_100, 'clock_hub': clock_hub, 'clock_bob': clock_bob, 'cuckoo': cuckoo,
    'fondue_fountain': fondue_fountain, 'choco_fall': choco_fall, 'curling_stone': curling_stone, 'curling_target': curling_target, 'gumball': gumball,
    'gumball_machine': gumball_machine, 'candy_bow': candy_bow, 'chocolate_lid': chocolate_lid,
}


def build(name):
    random.seed(1)
    np.random.seed(1)
    reset(32)
    _made.clear()
    LANDMARKS[name]()


def points(name):
    """Every node of an exported piece: name -> (corners in board units, triangles)."""
    reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, 'pieces', f'{name}.glb'))
    out = {}
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            me = o.data
            me.calc_loop_triangles()
            M_ = np.array(o.matrix_world)
            V = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get('co', V)
            V = V.reshape(-1, 3) @ M_[:3, :3].T + M_[:3, 3]
            T = np.empty(len(me.loop_triangles) * 3, int)
            me.loop_triangles.foreach_get('vertices', T)
            out[o.name] = (V / U, T.reshape(-1, 3), [s.name for s in me.materials], tuple(round(v / U, 1) for v in o.location))
    return out


def surface(V, T, step=1.5):
    """Points spread over the triangles, so that a passage is checked against faces and not only their corners."""
    A, B, C = (V[T[:, k]] for k in range(3))
    out = [V]
    size = np.maximum(np.linalg.norm(B - A, axis=1), np.linalg.norm(C - A, axis=1))
    for lo, hi, n in ((step, 6, 3), (6, 20, 9), (20, 1e9, 30)):
        k = (size >= lo) & (size < hi)
        if k.any():
            for i in range(n + 1):
                for j in range(n + 1 - i):
                    out.append(A[k] + (B - A)[k] * i / n + (C - A)[k] * j / n)
    return np.vstack(out)


# name: (what it should span: x, y, z), None where the table leaves it open. Then an open passage: (x, half y, z from, z to).
WANT = {
    'mill_house_0': (((0, 160), (-76, 76), None), ((0, 160), 33.9, 1, 34)), 'mill_house_2': (((0, 130), (-74, 74), None), ((0, 130), 31.9, 1, 34)),
    'sail_100': ((None, (-100, 100), (-100, 100)), None), 'sail_72': ((None, (-72, 72), (-72, 72)), None),
    'gummy_bear': (((-196, 112), (-129, 129), None), ((-90, 112), 26, 1, 30)), 'water_wheel': (((-97, 97), (-31, 31), (-97, 97)), None),
    'wheel_house': (((-60, 60), (-31, 31), None), None), 'station': (((-64, 64), (-45, 45), None), None),
    'castle_tower': (((-40, 40), (-40, 40), None), None), 'castle_gate': (((-14.5, 14.5), (-73, 73), None), ((-40, 40), 50, 1, 29.5)),
    'drawbridge': (((-94, 2), (-38, 38), None), None), 'train_engine': (((-31, 31), (-19, 19), (0, 44)), None), 'train_car': (((-27, 27), (-19, 19), (0, 44)), None),
    'fondue_fountain': (((-30, 30), (-30, 30), (0, 97)), None),
    'train_track': ((None, None, (-9, .6)), None), 'clock_hand_158': (((-8, 165), (-7, 7), (.5, 15)), None), 'clock_hand_100': (((-10, 110), (-10, 10), (.5, 8.2)), None),
    'clock_hub': (((-20, 20), (-20, 20), None), None), 'clock_bob': (((-18, 18), (-18, 18), None), None),
    'curling_stone': (((-20.4, 20.4), (-20.4, 20.4), (0, 20.6)), None), 'curling_target': (((-100, 100), (-100, 100), (0, .3)), None),
    'gumball_machine': (((-110, 110), (-110, 110), None), None), 'candy_bow': (((-110, 110), None, None), None), 'chocolate_lid': (((-110, 110), None, None), None),
}


def check_landmarks(names):
    for name in names:
        try:
            nodes = points(name)
        except Exception as e:
            print(f'CHECK {name}: not there ({str(e).splitlines()[-1][:80]})')
            continue
        V = np.vstack([n[0] for n in nodes.values()])
        size = os.path.getsize(os.path.join(MODELS, 'pieces', f'{name}.glb')) / 1e6
        lo, hi = V.min(0), V.max(0)
        print(f'CHECK {name}: {sum(len(n[1]) for n in nodes.values())} tris, {size:.2f} MB, ' + ', '.join(f'{a} {l:.1f}..{h:.1f}' for a, l, h in zip('xyz', lo, hi)))
        for k, (v, t, mats, at) in nodes.items():
            print(f'    {k}: at {at}, z {v[:, 2].min():.1f}..{v[:, 2].max():.1f}, {len(t)} tris, materials {", ".join(mats)}')
        span, way = WANT.get(name, (None, None))
        if span:
            low = V[V[:, 2] < 30] if name not in ('sail_100', 'sail_72', 'water_wheel', 'gumball_machine', 'candy_bow', 'chocolate_lid') else V
            for a, want in enumerate(span):
                if want:
                    got = (low if a < 2 else V)[:, a]
                    over = max(want[0] - got.min(), got.max() - want[1])
                    if over > .06:
                        print(f'    WRONG: {"xyz"[a]} goes {over:.2f} beyond {want}')
        if way:
            S = np.vstack([surface(v, t) for k, (v, t, *_) in nodes.items() if k != 'tongue'])
            (x0, x1), h, z0, z1 = way
            hit = S[(S[:, 0] > x0) & (S[:, 0] < x1) & (np.abs(S[:, 1]) < h) & (S[:, 2] > z0) & (S[:, 2] < z1)]
            print(f'    passage: {"clear" if not len(hit) else f"WRONG, {len(hit)} points inside, e.g. {hit[0].round(1)}"}')


def look(name, turn=-90, up=33, w=560, h=420, samples=14, back=1.0, ball_at=None, world=None, extra=(), aim=None, file=None, lens=42, tint='#e8294f'):
    """One piece on its lawn from the play camera: `turn` is the direction the camera looks in, in Blender's plane."""
    lo, hi = np.full(3, 1e9), np.full(3, -1e9)
    w_ = world if world is not None else {'mill_house_2': 2, 'cuckoo': 2, 'castle_tower': 2, 'castle_gate': 2, 'curling_stone': 2}.get(name, 1)
    stage(w_, samples, 9)
    for n_, at, rot, c in [(name, (0, 0, LIFT.get(name, 0)), None, tint)] + list(extra):
        root, new = load(n_, at, tint=c, rot=rot)
        bpy.context.view_layer.update()
        for o in new:
            if o.type == 'MESH':
                B = np.array([o.matrix_world @ Vector(c_) for c_ in o.bound_box])
                lo, hi = np.minimum(lo, B.min(0)), np.maximum(hi, B.max(0))
    if ball_at:
        load('ball', ball_at, rot=(.5, .3, .2))
    c = (lo + hi) / 2 if aim is None else np.array(aim) * U
    R = np.linalg.norm(hi - lo) / 2
    a, e = math.radians(turn), math.radians(up)
    d = np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), -math.sin(e)])
    camera(tuple(c - d * R * back * 2 * lens / 36 * 1.25), tuple(c), lens)
    render(file or f'landmark_{name}.png', w, h)


FRONT = {'mill_house_0': 25, 'mill_house_2': 25, 'sail_100': 25, 'sail_72': 25, 'gummy_bear': 22, 'water_wheel': 70, 'wheel_house': 65, 'castle_gate': 25, 'castle_tower': 30, 'cuckoo': 155,
         'station': 150, 'train_engine': 130, 'train_car': 130, 'cannon': 60, 'drawbridge': 40, 'choco_fall': 180}
LIFT = {'sail_100': 104, 'sail_72': 76, 'water_wheel': 97, 'drawbridge': 8}      # axle pieces, off the lawn


LOW = {'sail_100': 8, 'sail_72': 8, 'gumball_machine': 14, 'chocolate_lid': 14, 'candy_bow': 18, 'water_wheel': 12}


if __name__ == '__main__':
    todo = args()
    if todo and todo[0] == 'rough':
        ROUGH = True
        for piece in todo[1:] or LANDMARKS:
            build(piece)
    elif todo and todo[0] == 'play':
        # The two mills as a player sees them: ball in front, 33 degrees up.
        k = int(todo[1])
        name, L, hub, a = [('mill_house_0', 100, 104, .38), ('mill_house_2', 72, 76, .38)][k]
        look(name, 14, 31, 960, 720, 40, .72, (-78, 20, 9), [0, 2][k], [(f'sail_{L}', (-10, 0, hub), (a, 0, 0), None)], (20, 0, 84 if k == 0 else 74), f'landmark_play_{name}.png', tint='#24b36a')
    elif todo and todo[0] == 'fountain':
        # Hole 7's draft with its chocolate: from behind the ball, and from beside the pool.
        for k, (pos, aim) in enumerate((((330, 520, 330), (560, 330, 40)), ((760, 520, 150), (610, 385, 35)))):
            stage(1, 32, 14)
            bpy.ops.import_scene.gltf(filepath=path('build', 'drafts', '07.glb'))
            for o in list(bpy.context.selected_objects):
                if o.parent is None:
                    o.location.z += .001
            for n_, at in (('fondue_fountain', (500, 300, 56)), ('choco_fall', (500, 300, 0))):
                root, new = load(n_, at)
                for o in new:
                    for sl in o.material_slots:
                        if sl.material.name.split('.')[0] == 'drink_fall':
                            next(x for x in sl.material.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (.12, .035, .012, 1)
            camera(tuple(to3(*pos)), tuple(to3(*aim)), 40)
            render(f'landmark_fountain_{k}.png', 840, 560)
    elif todo and todo[0] == 'faded':
        # What is left when the tops fade out, with the bear's mouth shut.
        stage(1, 24, 16)
        for n_, at in (('mill_house_0', (0, 0, 0)), ('gummy_bear', (120, 260, 0)), ('castle_tower', (260, -40, 0)), ('castle_gate', (330, 120, 0)),
                       ('wheel_house', (-60, 190, 0)), ('station', (330, 330, 0)), ('fondue_fountain', (230, 60, 0)), ('gummy_bear', (640, 200, 0))):
            root, new = load(n_, at, tint='#24b36a')
            for o in new:
                if o.name.startswith('top_') and at[0] < 600:
                    o.hide_render = True
                if o.name.startswith('jaw'):
                    o.location.z -= .30
        camera(tuple(to3(-330, 560, 480)), tuple(to3(210, 160, 10)), 38)
        render('landmark_faded.png', 960, 640)
    elif todo and todo[0] == 'close':
        # close <piece> <turn> <up> <how near, 1 = all of it> <aim x,y,z in Blender's directions>
        name, turn, up, back, aim = todo[1:6]
        look(name, float(turn), float(up), 720, 540, 24, float(back), aim=tuple(float(v) for v in aim.split(',')), file=f'landmark_{name}_close.png')
    elif todo and todo[0] == 'look':
        for piece in todo[1:]:
            look(piece, FRONT.get(piece, 60), LOW.get(piece, 30))
    elif todo and todo[0] == 'check':
        check_landmarks(todo[1:] or LANDMARKS)
    else:
        for piece in todo:
            build(piece)
