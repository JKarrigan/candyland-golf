"""The sky of a world, as light and as a picture.

    tools/blend blender/sky.py 0            public/sky/world0.hdr (1K, light and reflections) and world0.webp (4K backdrop)
    tools/blend blender/sky.py 0 draft      the same at quarter size, for trying things out

Candy-floss clouds are modelled and rendered once with Cycles into a full panorama. The backdrop is that
picture, ready for the screen (sRGB, no tone curve needed). The HDR is the same picture at the strength of
studio() in common.py plus its soft window round the sun. The sun disc itself is not in it: that is the
directional light's job.

Both are laid out the way three.js reads them (EquirectangularReflectionMapping, no rotation).
"""
import os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scenery import *
from common import _dot as dot, _world_tree

SUN_ROT = (50, 0, -52)          # as in studio(), the same for every world

SKY = {
    0: dict(
        # elevation in degrees -> colour
        stops=[(-90, '#ff9cc4'), (-12, '#ffaecb'), (-1, '#ffc4d4'), (4, '#ffdcd6'), (12, '#ffeadd'), (26, '#cfe6fb'), (46, '#93c9f8'), (90, '#5fadf2')],
        warm='#ffdcb8',          # towards the sun
        clouds=['#ffc9dc', '#fff0e6', '#ffb8d2', '#ffe4d6', '#e6d3ff'],
        seed=5,
        # azimuth and elevation in degrees (azimuth 90 is behind the course as you play), size
        banks=[(96, 15, 25), (58, 21, 17), (124, 27, 14), (150, 13, 21), (24, 13, 24), (-4, 25, 15), (-34, 13, 19), (182, 22, 19), (212, 13, 23),
               (-66, 20, 20), (-100, 13, 24), (240, 24, 16), (76, 41, 11), (108, 52, 9), (10, 46, 12), (164, 44, 12), (-48, 42, 13), (264, 43, 11),
               (40, 32, 9), (138, 40, 7), (-20, 36, 8), (-84, 35, 9), (200, 38, 9), (226, 47, 8)],
    ),
}


SKY[1] = dict(
    # A warm caramel afternoon with clouds of whipped cream and milky coffee.
    stops=[(-90, '#e2a45a'), (-12, '#f0bd78'), (-1, '#ffd9a6'), (4, '#ffe9c8'), (12, '#fff0d2'), (26, '#ffd99a'), (46, '#f7b464'), (90, '#dc8a3c')],
    warm='#fff2cf', clouds=['#fff4e2', '#ffe2b8', '#fff8ee', '#f3cfa0', '#ffeccf'], seed=9,
    fill='#dde8f6', fill_strength=0.34, light=0.30,
    banks=[(88, 14, 24), (54, 20, 18), (118, 26, 14), (146, 13, 23), (20, 14, 22), (-6, 26, 15), (-36, 13, 20), (178, 21, 19), (208, 13, 24), (-68, 21, 19), (-102, 13, 23), (238, 25, 16),
           (70, 40, 12), (104, 50, 9), (6, 45, 12), (160, 43, 11), (-50, 41, 13), (262, 44, 10), (36, 33, 9), (132, 38, 8), (-22, 36, 8), (-86, 34, 9), (198, 39, 9)],
)


SKY[2] = dict(
    # Dusk over the ice: a last band of rose on the horizon, violet above it, indigo with stars at the top.
    stops=[(-90, '#b9bdf6'), (-12, '#cfcdff'), (-1, '#f3c6f0'), (4, '#ffb9dc'), (11, '#e39af0'), (22, '#9d6fe8'), (40, '#5a3fc8'), (62, '#33249a'), (90, '#21186f')],
    warm='#ffc4d6', clouds=['#b78cf2', '#e6a6ee', '#8f78e8', '#f2b4e2', '#a48bf4'], seed=14, sun=0.55,
    stars=900, moon=(66, 33, 5.2), fill='#cfd6ec', fill_strength=0.42, light=0.42,
    banks=[(100, 12, 22), (48, 14, 20), (128, 20, 13), (152, 11, 22), (22, 11, 22), (-4, 19, 13), (-38, 11, 21), (180, 17, 16), (210, 11, 22), (-68, 16, 18), (-104, 11, 23), (240, 18, 14), (84, 27, 9), (8, 32, 9), (166, 33, 9), (-52, 30, 10)],
)


def night(D, k):
    """Stars and a big sugar moon, added to the panorama."""
    h, w = D.shape[:2]
    out = np.zeros((h, w, 3), np.float32)
    g = np.random.default_rng(k['seed'])
    q = w / 4096
    for i in range(k['stars']):
        z = g.uniform(0.18, 1.0)
        a = g.uniform(0, TAU)
        bright = g.uniform(0, 1) ** 5
        size = (1.0 + 1.7 * bright) * max(q, 0.4)
        v = (math.asin(z) / PI + 0.5) * h
        u = (0.5 - a / TAU) % 1 * w
        stretch = 1 / math.sqrt(1 - min(z, 0.98) ** 2)          # the picture widens towards the top
        r = int(size * 5 * (2 if bright > 0.82 else 1)) + 2
        ys = np.arange(max(0, int(v) - r), min(h, int(v) + r + 1))
        xs = np.arange(int(u - r * stretch), int(u + r * stretch) + 1)
        dx, dy = (xs[None, :] - u) / stretch, (ys[:, None] - v)
        s_ = np.exp(-(dx * dx + dy * dy) / (2 * size * size))
        if bright > 0.82:
            # The brightest ones twinkle with four points.
            s_ = s_ + 0.6 * np.exp(-np.abs(dx) / (size * 3.0)) * np.exp(-(dy / (size * 0.5)) ** 2) + 0.6 * np.exp(-np.abs(dy) / (size * 3.0)) * np.exp(-(dx / (size * 0.5)) ** 2)
        c = np.array(srgb(['#ffffff', '#fff0d0', '#d8e4ff', '#ffd9f2'][int(g.integers(4))])[:3])
        amount = (0.18 + 0.9 * bright ** 0.6) * smooth(0.18, 0.5, z)
        out[np.ix_(ys, xs % w)] += (s_ * amount)[..., None] * c
    if k.get('moon'):
        az, el, size = k['moon']
        a, e = math.radians(az), math.radians(el)
        m = np.array([math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)])
        side = np.cross([0, 0, 1], m)
        side /= np.linalg.norm(side)
        up = np.cross(m, side)
        c = D @ m
        x, y = np.degrees(np.arctan2(D @ side, c)), np.degrees(np.arctan2(D @ up, c))
        d = np.hypot(x, y)
        near = (d < size * 1.2) & (c > 0)
        disc = (1 - smooth(size * 0.97, size * 1.02, d)) * (c > 0)
        dents = np.zeros_like(d)
        dents[near] = fbm(np.stack([x[near] * 0.34, y[near] * 0.34, x[near] * 0 + 3], -1), 4)
        face = np.array(srgb('#fff6e2')[:3]) * (0.97 + 0.10 * dents - 0.06 * smooth(size * 0.7, size, d))[..., None]
        halo = np.exp(-np.maximum(0, d - size) / 7.0) * 0.30 * (c > 0)
        out = out * (1 - disc[..., None]) + (face * disc[..., None]) + halo[..., None] * np.array(srgb('#ffd9f0')[:3]) * (1 - disc[..., None])
        return out.astype(np.float32), disc
    return out, np.zeros((h, w))


def gradient(n, z, stops):
    """Colour by height of the view direction (z = sin of the elevation)."""
    e = n.math('DIVIDE', n.math('ARCSINE', z), PI / 2)
    f = n.range(e, -1.0, 1.0)
    return n.ramp(f, [((d / 90 + 1) / 2, c) for d, c in stops])


def floss(cloud, color):
    """Spun sugar: soft, glowing, a little stringy."""
    def build(n, p):
        o = n.obj()
        f = n.noise(o, 0.35, 5, 0.6)
        n.put(p.inputs['Base Color'], n.mix(n.range(f, 0.35, 0.7), color, '#fffaf4'))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.noise(o, 1.2, 6, 0.65), n.math('MULTIPLY', n.noise(o, 5.0, 4, 0.6), 0.25)), 0.9, 0.6))
        n.put(p.inputs['Emission Color'], color)
    return material('floss', build, Roughness=1.0, Specular_IOR_Level=0.0, Subsurface_Weight=1.0, Subsurface_Scale=2.2, Subsurface_Radius=(1.0, 0.75, 0.8), Emission_Strength=0.10)


def cloud(at, size, color, seed):
    """A heap of puffs melted into one, flat underneath."""
    g = np.random.default_rng(seed)
    balls = []
    n = 26
    for i in range(n):
        x = g.normal() * 0.62
        top = max(0.12, 0.62 * math.exp(-(x / 0.75) ** 2) + g.uniform(-0.12, 0.12))
        z = g.uniform(0.0, 1.0) ** 0.8 * top
        balls.append((x, g.normal() * 0.22, z, g.uniform(0.17, 0.34) * (1 - 0.35 * abs(x))))
    parts = []
    for x, y, z, r in balls:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r, location=(x, y, z))
        parts.append(bpy.context.object)
    o = join(parts, 'cloud')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    m = o.modifiers.new('melt', 'REMESH')
    m.mode = 'VOXEL'
    m.voxel_size = 0.022
    m = o.modifiers.new('soften', 'SMOOTH')
    m.iterations = 12
    apply_modifiers(o)
    me = o.data
    V = np.empty(len(me.vertices) * 3)
    N = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', V)
    me.vertices.foreach_get('normal', N)
    V, N = V.reshape(-1, 3), N.reshape(-1, 3)
    puff = np.abs(fbm(V * 4.2 + seed, 4, 0.55))
    V = V + N * ((puff - 0.25) * 0.13)[:, None]
    low = V[:, 2] < 0
    V[low, 2] *= 0.35
    me.vertices.foreach_set('co', V.ravel())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.clear()
    me.materials.append(floss(o, color))
    o.scale = (size,) * 3
    o.visible_shadow = False         # clouds that shade each other look dirty
    o.location = at
    # Turn the broad side to the middle of the world.
    o.rotation_euler.z = math.atan2(at[1], at[0]) + PI / 2
    return o


def sky_only(D, k):
    """The gradient without clouds, as Blender mixes it (used to find where the clouds are)."""
    e = np.degrees(np.arcsin(np.clip(D[..., 2], -1, 1)))
    at = [s_[0] for s_ in k['stops']]
    c = np.stack([np.interp(e, at, [srgb(s_[1])[i] for s_ in k['stops']]) for i in range(3)], -1)
    to_sun = np.array(Euler([math.radians(a) for a in SUN_ROT]).to_matrix().col[2])
    near = 0.40 * smooth(0.2, 1.0, D @ to_sun) * smooth(-0.05, 0.12, D[..., 2]) * (1 - smooth(0.20, 0.62, D[..., 2]))
    return c + (np.array(srgb(k['warm'])[:3]) - c) * near[..., None]


def directions(w, h):
    """Unit vectors (Blender axes) for every pixel of a panorama, bottom row first."""
    u, v = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    a, e = (0.5 - u) * TAU, (v - 0.5) * PI
    return np.stack([np.cos(e) * np.cos(a), np.cos(e) * np.sin(a), np.sin(e)], -1)


def window(D, strength, color):
    """The pane of light in studio(), same shape and strength."""
    m = np.array(Euler([math.radians(a) for a in SUN_ROT]).to_matrix())
    d = D @ m[:, 2]
    x, y = np.abs(D @ m[:, 0] / np.maximum(d, 0.01)), np.abs(D @ m[:, 1] / np.maximum(d, 0.01))
    pane = (1 - smooth(0.36, 0.50, x)) * (1 - smooth(0.46, 0.62, y)) * (0.35 + 0.65 * smooth(0.015, 0.045, x)) * (0.35 + 0.65 * smooth(0.015, 0.045, y))
    return (pane * np.clip(d / 0.2, 0, 1) * strength)[..., None] * np.array(srgb(color)[:3])


def write(world, draft):
    k = SKY[world]
    W = 1024 if draft else 4096
    s = reset(48 if draft else 160)
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    n = Nodes(_world_tree(s.world))
    n.clear()
    D = n.add('ShaderNodeTexCoord').outputs['Generated']
    col = gradient(n, n.sep(D, 2), k['stops'])
    to_sun = Euler([math.radians(a) for a in SUN_ROT]).to_matrix().col[2]
    near = n.range(dot(n, D, to_sun), 0.2, 1.0, 0.0, 0.40, smooth=True)
    col = n.mix(n.math('MULTIPLY', near, n.math('MULTIPLY', n.range(n.sep(D, 2), -0.05, 0.12, smooth=True), n.range(n.sep(D, 2), 0.62, 0.20, smooth=True))), col, k['warm'])
    n.link(n.add('ShaderNodeBackground', Color=col, Strength=1.0).outputs[0], n.add('ShaderNodeOutputWorld').inputs[0])
    lamp = bpy.data.lights.new('Sun', 'SUN')
    lamp.energy, lamp.angle, lamp.color = k.get('sun', 1.05), 0.35, srgb(LIGHT[world]['key'])[:3]
    link(bpy.data.objects.new('Sun', lamp)).rotation_euler = [math.radians(a) for a in SUN_ROT]
    g = np.random.default_rng(k['seed'])
    for i, (az, el, size) in enumerate(k['banks']):
        a, e = math.radians(az), math.radians(el - (4 if el < 18 else 0) + g.uniform(-2, 2))
        d = 62.0
        cloud((math.cos(e) * math.cos(a) * d, math.cos(e) * math.sin(a) * d, math.sin(e) * d - size * 0.3), size, k['clouds'][i % len(k['clouds'])], k['seed'] * 100 + i)
    cam = bpy.data.cameras.new('Pano')
    cam.type = 'PANO'
    cam.panorama_type = 'EQUIRECTANGULAR'
    o = link(bpy.data.objects.new('Pano', cam))
    o.rotation_euler = (PI / 2, 0, -PI / 2)      # the middle of the picture looks along +x
    s.camera = o
    s.render.resolution_x, s.render.resolution_y = W, W // 2
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_depth = '32'
    s.render.image_settings.color_mode = 'RGBA'
    raw = path('build', 'masters', f'world{world}', 'sky.exr')
    s.render.filepath = raw
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(raw)
    A = np.empty(W * W // 2 * 4, np.float32)
    im.pixels.foreach_get(A)
    A = A.reshape(W // 2, W, 4)[..., :3]

    def soften(A, k_):
        # A lens focused on the cake leaves the sky slightly out of focus.
        kern = np.exp(-np.linspace(-2.2, 2.2, 2 * k_ + 1) ** 2 / 2)
        kern /= kern.sum()
        B = sum(w * np.roll(A, i - k_, 1) for i, w in enumerate(kern))
        P = np.pad(B, ((k_, k_), (0, 0), (0, 0)), 'edge')
        return sum(w * P[i:i + A.shape[0]] for i, w in enumerate(kern))
    A = soften(A, max(2, W // 580))
    if k.get('stars'):
        # Clouds hide the stars: they show only where the picture is as dark as clear sky.
        D_ = directions(W, W // 2)
        lights, disc = night(D_, k)
        clear = sky_only(D_, k)
        veil = smooth(0.10, 0.02, np.abs(A - clear).max(-1))[..., None]
        A = A * (1 - disc[..., None] * veil) + lights * veil

    # Backdrop
    S = np.clip(A, 0, 1)
    S = np.where(S <= 0.0031308, S * 12.92, 1.055 * np.maximum(S, 1e-6) ** (1 / 2.4) - 0.055)
    S = S + np.random.default_rng(1).uniform(-0.5, 0.5, S.shape[:2])[..., None] / 255       # hides banding
    png = path('build', 'renders', f'sky_world{world}.png')
    save(S, png, 'PNG', 'sRGB')
    if not draft:
        webp = path('public', 'sky', f'world{world}.webp')
        subprocess.run(['cwebp', '-quiet', '-q', '98', '-m', '6', '-sns', '0', '-f', '0', '-sharp_yuv', png, '-o', webp], check=True)
        print('SKY', webp, f'{os.path.getsize(webp) / 1e6:.2f} MB')

    # Light
    q = W // 1024
    L = A.reshape(512, q, 1024, q, 3).mean((1, 3)) * k.get('light', LIGHT[world].get('sky_strength', 0.62)) + (np.array(srgb(k['fill'])[:3]) * k.get('fill_strength', 0.35) if k.get('fill') else 0) + window(directions(1024, 512), LIGHT[world].get('sun', 3.4), LIGHT[world]['key'])
    hdr = path('public', 'sky', f'world{world}.hdr') if not draft else path('build', 'renders', f'sky_world{world}.hdr')
    save(L, hdr, 'HDR', 'Linear Rec.709')
    D = directions(1024, 512)
    w = np.cos(np.arcsin(D[..., 2:3])) * (TAU / 1024) * (PI / 512)
    print('SKY', hdr, f'{os.path.getsize(hdr) / 1e6:.2f} MB, brightest towards', np.round((D * (L.sum(-1, keepdims=True) > 6) * w).sum((0, 1)) / max(1e-6, ((L.sum(-1, keepdims=True) > 6) * w).sum()), 2),
          'light on a level table', np.round((L * np.maximum(D[..., 2:3], 0) * w).sum((0, 1)), 2))


def save(A, file, kind, space):
    h, w = A.shape[:2]
    im = bpy.data.images.new(os.path.basename(file), w, h, float_buffer=kind == 'HDR')
    im.colorspace_settings.name = space
    im.pixels.foreach_set(np.concatenate([A, np.ones((h, w, 1))], 2).astype(np.float32).ravel())
    im.filepath_raw = file
    im.file_format = kind
    im.save()


if __name__ == '__main__':
    join_worlds()
    a = args()
    write(int(a[0]) if a else 0, 'draft' in a)
