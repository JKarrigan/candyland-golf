"""Shared toolkit for every Blender script in this project.

Run scripts with:  blender -b --factory-startup -P blender/<script>.py -- <args>

Scale: 1 board unit (see src/game/holes.js) = 0.01 Blender units.
Axes:  board (x, y) -> Blender (x*.01, -y*.01, height) -> glTF / three.js (x*.01, height, y*.01).
"""
import bpy, json, math, os, sys
import numpy as np
from mathutils import Euler, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, 'build')
MODELS = os.path.join(ROOT, 'public', 'models')
U = 0.01


def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def path(*p):
    full = os.path.join(ROOT, *p)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    return full


def to3(x, y, z=0.0):
    """Board units (with height z, also in board units) to Blender space."""
    return Vector((x * U, -y * U, z * U))


def holes():
    """All holes, corners already rounded. Written by `node tools/holes-to-json.mjs`."""
    with open(os.path.join(BUILD, 'holes.json')) as f:
        return json.load(f)


def srgb(hex_, a=1.0):
    """'#rrggbb' to the linear RGBA that Blender sockets want."""
    c = [int(hex_.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c) + (a,)


# ── Scene ───────────────────────────────────────────────────────────────────

def reset(samples=96):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    # The processor, not the graphics card: baking on Metal with memory short crashed the whole Mac.
    s.cycles.device = 'CPU'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.denoising_use_gpu = False
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    if s.world is None:
        s.world = bpy.data.worlds.new('World')
    return s


def link(obj, collection=None):
    (collection or bpy.context.scene.collection).objects.link(obj)
    return obj


def select(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def apply_modifiers(obj):
    select([obj])
    bpy.ops.object.convert(target='MESH')
    return obj


def join(objs, name):
    select(objs)
    bpy.ops.object.join()
    objs[0].name = objs[0].data.name = name
    return objs[0]


def studio(sun=3.4, sky='#6fb4f5', horizon='#ffd2b8', sky_strength=0.62, sun_rot=(50, 0, -52), angle=7.0):
    """The project's standard light: a big soft window at the upper left behind the camera (warm sun
    plus a glowing pane that shows up in glossy candy), peach-to-blue sky and pink bounce from the table.

    The sun shines from Euler((50, 0, -52)) @ +Z = (-0.60, -0.47, 0.64) in Blender,
    which is (-0.60, 0.64, 0.47) in three.js. blender/sky.py paints the same light into the HDRs.
    """
    s = bpy.context.scene
    # Keeps candy colours clean instead of greying them; three.js has the same curve as NeutralToneMapping.
    s.view_settings.view_transform = 'Khronos PBR Neutral'
    s.view_settings.look = 'None'
    s.view_settings.exposure = 0.0
    n = Nodes(s.world.node_tree if s.world.node_tree else _world_tree(s.world))
    n.clear()
    geo = n.add('ShaderNodeTexCoord').outputs['Generated']
    z = n.range(n.sep(geo, 2), -1.0, 1.0)
    bounce = n.mix(0.5, horizon, '#ffb3cc')
    col = n.mix(n.range(z, 0.36, 0.52, smooth=True), bounce, horizon)
    col = n.mix(n.range(z, 0.50, 0.80, smooth=True), col, sky)
    # The camera sees the sky a little brighter than it shines, so backdrops stay clean.
    seen = n.add('ShaderNodeLightPath').outputs['Is Camera Ray']
    bg = n.add('ShaderNodeBackground', Color=col, Strength=n.range(seen, 0, 1, sky_strength, max(sky_strength, 1.0)))
    # The window: a soft-edged pane centred on the sun, with a hint of glazing bars.
    turn = Euler([math.radians(a) for a in sun_rot]).to_matrix()
    side, up, to_sun = (turn.col[i] for i in range(3))

    d = _dot(n, geo, to_sun)
    x = n.math('ABSOLUTE', n.math('DIVIDE', _dot(n, geo, side), n.math('MAXIMUM', d, 0.01)))
    y = n.math('ABSOLUTE', n.math('DIVIDE', _dot(n, geo, up), n.math('MAXIMUM', d, 0.01)))
    pane = n.math('MULTIPLY', n.range(x, 0.50, 0.36, smooth=True), n.range(y, 0.62, 0.46, smooth=True))
    bars = n.math('MULTIPLY', n.range(x, 0.015, 0.045, 0.35, 1.0, smooth=True), n.range(y, 0.015, 0.045, 0.35, 1.0, smooth=True))
    pane = n.math('MULTIPLY', n.math('MULTIPLY', pane, bars), n.range(d, 0.0, 0.2))
    glow = n.add('ShaderNodeBackground', {'name': 'Window'}, Color='#fff0dc', Strength=n.math('MULTIPLY', pane, sun))
    both = n.add('ShaderNodeAddShader')
    n.link(bg.outputs[0], both.inputs[0])
    n.link(glow.outputs[0], both.inputs[1])
    out = n.add('ShaderNodeOutputWorld')
    n.link(both.outputs[0], out.inputs[0])
    lamp = bpy.data.lights.new('Sun', 'SUN')
    lamp.energy = sun
    lamp.angle = math.radians(angle)
    lamp.color = srgb('#fff0d9')[:3]
    o = link(bpy.data.objects.new('Sun', lamp))
    o.rotation_euler = [math.radians(a) for a in sun_rot]
    return o


def _dot(n, v, axis):
    d = n.add('ShaderNodeVectorMath', {'operation': 'DOT_PRODUCT'})
    n.put(d.inputs[0], v)
    n.put(d.inputs[1], tuple(axis))
    return d.outputs[1]


def _world_tree(w):
    w.use_nodes = True
    return w.node_tree


def camera(pos, target, lens=50, fstop=None):
    cam = bpy.data.cameras.new('Camera')
    cam.lens = lens
    o = link(bpy.data.objects.new('Camera', cam))
    o.location = pos
    d = Vector(target) - Vector(pos)
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if fstop:
        cam.dof.use_dof = True
        cam.dof.focus_distance = d.length
        cam.dof.aperture_fstop = fstop
    bpy.context.scene.camera = o
    return o


def render(file, w=1280, h=720, samples=None):
    s = bpy.context.scene
    if samples:
        s.cycles.samples = samples
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.image_settings.file_format = 'PNG'
    s.render.filepath = file if os.path.isabs(file) else path('build', 'renders', file)
    bpy.ops.render.render(write_still=True)
    print('RENDERED', s.render.filepath)


# ── Shader nodes, tersely ───────────────────────────────────────────────────

class Nodes:
    """n.noise(vec, scale=8), n.mix(f, a, b), ... each returns an output socket.
    Arguments may be sockets, numbers, tuples or '#rrggbb'."""

    def __init__(self, tree):
        self.t = tree

    def clear(self):
        self.t.nodes.clear()

    def link(self, a, b):
        self.t.links.new(a, b)

    def put(self, socket, v):
        if v is None:
            return
        if isinstance(v, bpy.types.NodeSocket):
            self.link(v, socket)
        elif isinstance(v, str) and v.startswith('#'):
            socket.default_value = srgb(v)
        else:
            socket.default_value = v

    def add(self, kind, props=None, **inputs):
        node = self.t.nodes.new(kind)
        for k, v in (props or {}).items():
            setattr(node, k, v)
        for k, v in inputs.items():
            self.put(node.inputs[k.replace('_', ' ')], v)
        return node

    def obj(self):
        return self.add('ShaderNodeTexCoord').outputs['Object']

    def uv(self):
        return self.add('ShaderNodeTexCoord').outputs['UV']

    def sep(self, v, axis):
        return self.add('ShaderNodeSeparateXYZ', Vector=v).outputs[axis]

    def comb(self, x=0.0, y=0.0, z=0.0):
        return self.add('ShaderNodeCombineXYZ', X=x, Y=y, Z=z).outputs[0]

    def noise(self, vec, scale=5.0, detail=4.0, rough=0.5, distort=0.0, color=False):
        n = self.add('ShaderNodeTexNoise', Vector=vec, Scale=scale, Detail=detail, Roughness=rough, Distortion=distort)
        return n.outputs['Color' if color else 0]

    def voronoi(self, vec, scale=5.0, feature='F1', random=1.0, out='Distance'):
        return self.add('ShaderNodeTexVoronoi', {'feature': feature}, Vector=vec, Scale=scale, Randomness=random).outputs[out]

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.add('ShaderNodeMath', {'operation': op, 'use_clamp': clamp})
        for i, v in enumerate((a, b, c)):
            self.put(n.inputs[i], v)
        return n.outputs[0]

    def vmath(self, op, a, b=None):
        n = self.add('ShaderNodeVectorMath', {'operation': op})
        self.put(n.inputs[0], a)
        self.put(n.inputs[1], b)
        return n.outputs[0]

    def range(self, v, a, b, c=0.0, d=1.0, smooth=False):
        n = self.add('ShaderNodeMapRange', {'interpolation_type': 'SMOOTHSTEP' if smooth else 'LINEAR'})
        for i, x in enumerate((v, a, b, c, d)):
            self.put(n.inputs[i], x)
        return n.outputs[0]

    def mix(self, f, a, b, mode='MIX'):
        n = self.add('ShaderNodeMix', {'data_type': 'RGBA', 'blend_type': mode})
        self.put(n.inputs[0], f)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def ramp(self, f, stops):
        n = self.add('ShaderNodeValToRGB')
        r = n.color_ramp
        while len(r.elements) < len(stops):
            r.elements.new(0.5)
        for e, (p, c) in zip(r.elements, stops):
            e.position = p
            e.color = srgb(c) if isinstance(c, str) else c
        self.put(n.inputs[0], f)
        return n.outputs[0]

    def bump(self, height, distance=0.01, strength=1.0, normal=None):
        return self.add('ShaderNodeBump', Height=height, Distance=distance, Strength=strength, Normal=normal).outputs[0]


def material(name, build=None, **principled):
    """A Principled material. `build(n, p)` may add nodes: n is a Nodes, p the Principled node."""
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    n = Nodes(m.node_tree)
    n.clear()
    p = n.add('ShaderNodeBsdfPrincipled')
    out = n.add('ShaderNodeOutputMaterial')
    n.link(p.outputs[0], out.inputs[0])
    for k, v in principled.items():
        n.put(p.inputs[k.replace('_', ' ')], v)
    if build:
        build(n, p)
    return m


# ── Meshes ──────────────────────────────────────────────────────────────────

def mesh(name, verts, faces, uvs=None, mat=None, smooth=True):
    """uvs: one (u, v) per face corner, in face order."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    if uvs is not None:
        layer = me.uv_layers.new(name='UVMap')
        layer.data.foreach_set('uv', np.asarray(uvs, dtype=np.float32).ravel())
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if mat:
        me.materials.append(mat)
    me.validate()
    me.update()
    return link(bpy.data.objects.new(name, me))


def sweep(name, points, profile, closed=False, twist=0.0, scale=None, caps=True, up=(0, 0, 1), mat=None, u_per_unit=1.0):
    """Drag a closed 2D profile [(side, up), ...], listed counter-clockwise like ring(), along 3D points.

    twist: turns over the whole length. scale: f(t in 0..1) -> size.
    UV: u = length along the path * u_per_unit, v = 0..1 round the profile.
    """
    P = np.asarray(points, float)
    Q = np.asarray(profile, float)
    n, m = len(P), len(Q)
    nxt = np.roll(P, -1, 0) if closed else np.vstack([P[1:], P[-1:] * 2 - P[-2:-1]])
    prv = np.roll(P, 1, 0) if closed else np.vstack([P[:1] * 2 - P[1:2], P[:-1]])
    T = nxt - prv
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    up = np.asarray(up, float)
    side = np.cross(T, up)
    bad = np.linalg.norm(side, axis=1) < 1e-4
    side[bad] = np.cross(T[bad], (0.0, 1.0, 1e-3))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    top = np.cross(side, T)
    seg = np.linalg.norm(nxt - P, axis=1)
    dist = np.concatenate([[0], np.cumsum(seg)])
    total = dist[-1] if closed else dist[-2]
    V = np.empty((n * m, 3))
    for i in range(n):
        t = dist[i] / total
        a = twist * 2 * math.pi * t
        k = scale(t) if scale else 1.0
        x = (Q[:, 0] * math.cos(a) - Q[:, 1] * math.sin(a)) * k
        y = (Q[:, 0] * math.sin(a) + Q[:, 1] * math.cos(a)) * k
        V[i * m:(i + 1) * m] = P[i] + np.outer(x, side[i]) + np.outer(y, top[i])
    F, UV = [], []
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        u0, u1 = dist[i] * u_per_unit, dist[i + 1] * u_per_unit
        for k in range(m):
            l = (k + 1) % m
            # Wound so normals point outward: the game culls back faces, Cycles would hide a mistake.
            F.append((i * m + k, j * m + k, j * m + l, i * m + l))
            UV += [(u0, k / m), (u1, k / m), (u1, (k + 1) / m), (u0, (k + 1) / m)]
    if caps and not closed:
        F.append(tuple(range(m)))
        F.append(tuple(range(n * m - 1, (n - 1) * m - 1, -1)))
        UV += [(0.0, 0.0)] * (2 * m)
    return mesh(name, V, F, UV, mat)


def ring(r, n=24, squash=1.0):
    return [(math.cos(2 * math.pi * i / n) * r, math.sin(2 * math.pi * i / n) * r * squash) for i in range(n)]


# ── Outlines (board units) ──────────────────────────────────────────────────

def distance_field(polys, step=2.0, pad=90, holes=False):
    """Signed distance to a set of polygons on a grid (negative inside). Returns (field, x0, y0, step).
    holes: a polygon inside another one is a hole in it."""
    pts = np.vstack([np.asarray(p, float)[:, :2] for p in polys])
    x0, y0 = pts.min(0) - pad
    x1, y1 = pts.max(0) + pad
    X, Y = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step))
    d2 = np.full(X.shape, 1e18)
    inside = np.zeros(X.shape, bool)
    for p in polys:
        p = np.asarray(p, float)[:, :2]
        odd = np.zeros(X.shape, bool)
        for a, b in zip(p, np.roll(p, -1, 0)):
            e = b - a
            L = e @ e
            if L < 1e-12:
                continue
            t = np.clip(((X - a[0]) * e[0] + (Y - a[1]) * e[1]) / L, 0, 1)
            d2 = np.minimum(d2, (X - a[0] - t * e[0]) ** 2 + (Y - a[1] - t * e[1]) ** 2)
            if a[1] != b[1]:
                odd ^= ((a[1] > Y) != (b[1] > Y)) & (X < (b[0] - a[0]) * (Y - a[1]) / (b[1] - a[1]) + a[0])
        inside = inside ^ odd if holes else inside | odd
    return np.where(inside, -1, 1) * np.sqrt(d2), x0, y0, step


def contours(field, level=0.0, spacing=4.0):
    """Closed outlines where the field equals level, evenly spaced points, board units.
    Works for any union of shapes and any offset, so use it for every rail, edge and drip line."""
    F, x0, y0, st = field
    G = F - level
    edges = {}

    def cross(j, i, horiz):
        a = G[j, i]
        b = G[j, i + 1] if horiz else G[j + 1, i]
        t = a / (a - b)
        return (x0 + (i + (t if horiz else 0)) * st, y0 + (j + (0 if horiz else t)) * st)

    S = G < 0
    J, I = np.nonzero((S[:-1, :-1] != S[:-1, 1:]) | (S[:-1, :-1] != S[1:, :-1]) | (S[1:, 1:] != S[:-1, 1:]) | (S[1:, 1:] != S[1:, :-1]))
    links = {}
    for j, i in zip(J.tolist(), I.tolist()):
        a, b, c, d = S[j, i], S[j, i + 1], S[j + 1, i + 1], S[j + 1, i]
        cut = []
        if a != b: cut.append((j, i, True))
        if b != c: cut.append((j, i + 1, False))
        if c != d: cut.append((j + 1, i, True))
        if d != a: cut.append((j, i, False))
        pairs = [(cut[0], cut[1])] if len(cut) == 2 else [(cut[0], cut[1]), (cut[2], cut[3])]
        for p, q in pairs:
            links.setdefault(p, []).append(q)
            links.setdefault(q, []).append(p)
            for e in (p, q):
                if e not in edges:
                    edges[e] = cross(*e)
    loops, seen = [], set()
    for start in links:
        if start in seen:
            continue
        loop, cur, prev = [], start, None
        while cur not in seen:
            seen.add(cur)
            loop.append(edges[cur])
            step = [k for k in links[cur] if k != prev and k not in seen]
            if not step:
                break
            prev, cur = cur, step[0]
        if len(loop) > 8:
            loops.append(resample(np.array(loop), spacing))
    return loops


def resample(P, spacing):
    P = np.asarray(P, float)
    C = np.vstack([P, P[:1]])
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))])
    n = max(8, int(round(d[-1] / spacing)))
    s = np.linspace(0, d[-1], n, endpoint=False)
    return np.stack([np.interp(s, d, C[:, 0]), np.interp(s, d, C[:, 1])], 1)


# ── Baking and export ───────────────────────────────────────────────────────

def bake_pbr(obj, name, size=2048, ao=True, margin=8):
    """Bake every procedural material on obj into one texture set and swap it in.

    Needs a non-overlapping UV map as the active one (or a tiling one when the object is a
    tile sample). Normal detail from Bump nodes is baked. Constant Principled values such as
    coat, sheen, transmission and subsurface are kept from the first material.
    Writes build/textures/<name>_{color,normal,orm}.png. Returns the new material.
    """
    s = bpy.context.scene
    old = [sl.material for sl in obj.material_slots]
    select([obj])
    s.render.bake.margin = margin
    s.render.bake.use_selected_to_active = False
    samples = s.cycles.samples

    def pas(key, bake_type, non_color, rewire=None, spp=8):
        img = bpy.data.images.new(f'{name}_{key}', size, size, float_buffer=False)
        img.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
        undo = []
        for m in {m.name: m for m in old}.values():
            n = Nodes(m.node_tree)
            tex = n.add('ShaderNodeTexImage', {'image': img})
            m.node_tree.nodes.active = tex
            extra = [tex]
            if rewire:
                p = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
                out = next(x for x in m.node_tree.nodes if x.type == 'OUTPUT_MATERIAL')
                sock = p.inputs[rewire]
                v = sock.links[0].from_socket if sock.links else sock.default_value
                if not isinstance(v, bpy.types.NodeSocket):
                    v = tuple(v) if hasattr(v, '__len__') else (v, v, v, 1.0)
                em = n.add('ShaderNodeEmission', Color=v)
                n.link(em.outputs[0], out.inputs[0])
                extra.append(em)
                undo.append((m, p, out, extra))
            else:
                undo.append((m, None, None, extra))
        s.cycles.samples = spp
        bpy.ops.object.bake(type=bake_type)
        for m, p, out, extra in undo:
            if p:
                m.node_tree.links.new(p.outputs[0], out.inputs[0])
            for e in extra:
                m.node_tree.nodes.remove(e)
        return img

    color = pas('color', 'EMIT', False, 'Base Color')
    normal = pas('normal', 'NORMAL', True, spp=16)
    rough = pas('rough', 'EMIT', True, 'Roughness')
    metal = pas('metal', 'EMIT', True, 'Metallic', 1)
    occ = pas('ao', 'AO', True, spp=48) if ao else None
    s.cycles.samples = samples

    def px(img):
        a = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(a)
        return a.reshape(-1, 4)

    orm = bpy.data.images.new(f'{name}_orm', size, size)
    orm.colorspace_settings.name = 'Non-Color'
    A = np.ones((size * size, 4), np.float32)
    if occ:
        A[:, 0] = px(occ)[:, 0]
    A[:, 1] = px(rough)[:, 0]
    A[:, 2] = px(metal)[:, 0]
    orm.pixels.foreach_set(A.ravel())
    for key, img in (('color', color), ('normal', normal), ('orm', orm)):
        img.filepath_raw = path('build', 'textures', f'{name}_{key}.png')
        img.file_format = 'PNG'
        img.save()
    for img in (rough, metal, occ):
        if img:
            bpy.data.images.remove(img)

    src = next(x for x in old[0].node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    new = textured(name, color, normal, orm, src)
    obj.data.materials.clear()
    obj.data.materials.append(new)
    return new


def textured(name, color, normal=None, orm=None, like=None):
    """A glTF-friendly material from baked images (image datablocks or file paths)."""
    def img(x, non_color):
        if isinstance(x, str):
            x = bpy.data.images.load(x, check_existing=True)
        x.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
        return x

    def build(n, p):
        if like:
            for i in like.inputs:
                if i.name in p.inputs and not i.links and i.name not in ('Base Color', 'Roughness', 'Metallic', 'Normal', 'Coat Normal', 'Tangent', 'Weight'):
                    # Some sockets only exist for certain settings (Subsurface IOR), hence the check above.
                    p.inputs[i.name].default_value = i.default_value
        n.link(n.add('ShaderNodeTexImage', {'image': img(color, False)}).outputs[0], p.inputs['Base Color'])
        if normal:
            t = n.add('ShaderNodeTexImage', {'image': img(normal, True)})
            n.link(n.add('ShaderNodeNormalMap', Color=t.outputs[0]).outputs[0], p.inputs['Normal'])
        if orm:
            t = n.add('ShaderNodeTexImage', {'image': img(orm, True)})
            sep = n.add('ShaderNodeSeparateColor', Color=t.outputs[0])
            n.link(sep.outputs[1], p.inputs['Roughness'])
            n.link(sep.outputs[2], p.inputs['Metallic'])
            g = bpy.data.node_groups.get('glTF Material Output')
            if not g:
                g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
                g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
            gn = n.add('ShaderNodeGroup', {'node_tree': g})
            n.link(sep.outputs[0], gn.inputs[0])
    return material(name + '_pbr', build)


def export_glb(objs, file, webp_quality=88):
    """Write a GLB (Y up, WebP textures). `file` is relative to public/models unless absolute."""
    select(objs)
    out = file if os.path.isabs(file) else path('public', 'models', file)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
        export_image_format='WEBP', export_image_quality=webp_quality, export_tangents=False,
        export_animations=False, export_extras=True, export_cameras=False, export_lights=False)
    print('EXPORTED', out, f'{os.path.getsize(out) / 1e6:.2f} MB')
    return out
