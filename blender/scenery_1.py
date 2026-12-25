"""World 1, The Chocolate Works: a golden waffle flooded with caramel, and a confectioner's counter on top.
Run it through scenery.py (tools/blend blender/scenery.py 1 ...)."""
from scenery import *
from scenery import _param, _tint

DARK, MILK, WHITE = '#43190b', '#80401c', '#ffe9c9'
GOLD, CARAMEL, TEAL, CHERRY = '#ffc648', '#c9670f', '#17a893', '#d10f2f'


# ── Materials ───────────────────────────────────────────────────────────────

def chocolate(name='chocolate', rough=0.24):
    """Tempered chocolate in the tint colour: satin, with faint bloom and swirls from the spatula."""
    def build(n, p):
        c, o = _tint(n), n.obj()
        f = n.noise(o, 2.4, 4, 0.5, 1.4)
        c2 = n.mix(n.range(f, 0.35, 0.7, 0, 0.5), c, n.mix(1.0, c, '#ffd9b0', 'MULTIPLY'))
        c2 = n.mix(n.range(f, 0.62, 0.78, 0, 0.12), c2, '#ffe2c0')
        n.put(p.inputs['Base Color'], c2)
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 6, 4), 0.3, 0.7, rough * 0.75, rough * 1.5))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', f, n.math('MULTIPLY', n.noise(o, 26, 3), 0.15)), 0.010))
    return material(name, build)


def cone_wafer(name='wafer', across=9.0, along=5.0):
    """Waffle-cone biscuit: a pressed diamond grid. Param u runs along the cone."""
    def build(n, p):
        u, v = _param(n)
        a = n.math('ADD', n.math('MULTIPLY', v, across), n.math('MULTIPLY', u, along))
        b = n.math('SUBTRACT', n.math('MULTIPLY', v, across), n.math('MULTIPLY', u, along))
        rib = lambda t: n.range(n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', t), 0.5)), 0.30, 0.46, smooth=True)
        r = n.math('MAXIMUM', rib(a), rib(b))
        f = n.noise(n.obj(), 3.5, 4)
        col = n.mix(r, '#c9782b', '#f0b45c')
        col = n.mix(n.range(f, 0.4, 0.75, 0, 0.55), col, '#a8571a')
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], 0.62)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', r, n.math('MULTIPLY', n.noise(n.obj(), 40, 3), 0.12)), 0.030))
    return material(name, build)


def foil(name, color):
    """Crinkled metal foil."""
    def build(n, p):
        o = n.obj()
        a = n.voronoi(n.vmath('ADD', o, n.vmath('MULTIPLY', n.noise(o, 3, 2, color=True), (0.3, 0.3, 0.3))), 6.5, 'F1')
        b = n.voronoi(o, 14)
        n.put(p.inputs['Base Color'], n.mix(n.noise(o, 5, 3), color, n.mix(0.35, color, '#fff3c8')))
        n.put(p.inputs['Metallic'], 0.85)
        n.put(p.inputs['Roughness'], n.range(b, 0, 0.5, 0.22, 0.40))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', a, n.math('MULTIPLY', b, 0.4)), 0.030))
    return material(name, build)


def glaze(name, a, b, rough=0.10):
    """A poured, shiny coat: icing, caramel sauce, ganache."""
    def build(n, p):
        o = n.obj()
        f = n.noise(o, 2.6, 3)
        n.put(p.inputs['Base Color'], n.mix(n.range(f, 0.3, 0.7), a, b))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 8, 3), 0.3, 0.7, rough * 0.7, rough * 1.7))
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 5, 2), 0.010))
    return material(name, build)


# ── Shapes ──────────────────────────────────────────────────────────────────

def block(size, mat, tint='#ffffff', r=0.05, cells=None, dimple=0.0):
    """A rounded box, centred. cells: (nx, ny) pillowy squares pressed into the top, like a chocolate bar."""
    sx, sy, sz = (np.asarray(size, float) / 2)

    def axis(h, n_in, seams):
        edge = h - r + r * np.sin(np.linspace(0, PI / 2, 4))
        inner = np.linspace(-(h - r), h - r, n_in)
        return np.unique(np.round(np.concatenate([-edge, inner, edge]), 5))
    nx = (cells[0] * 9 if cells else 2), (cells[1] * 9 if cells else 2)
    ax, ay = axis(sx, nx[0], None), axis(sy, nx[1], None)
    # The top as a grid, wrapped down round the sides: rows run across x.
    parts = []
    X, Y = np.meshgrid(ax, ay, indexing='ij')

    def drop(d, h):
        # How far a rounded edge falls, by distance from the straight part.
        t = np.clip(np.abs(d) - (h - r), 0, r) / r
        return r * (1 - np.sqrt(np.maximum(0, 1 - t * t)))
    Zt = sz - np.maximum(drop(X, sx), drop(Y, sy))
    if cells:
        cx, cy = 2 * sx / cells[0], 2 * sy / cells[1]
        qx = np.abs(((X + sx) / cx) % 1 - 0.5) * 2
        qy = np.abs(((Y + sy) / cy) % 1 - 0.5) * 2
        q = np.maximum(qx, qy)
        Zt = Zt - dimple * smooth(0.72, 0.97, q) - dimple * 0.35 * smooth(0.60, 0.40, q) * 0.6
    top = np.stack([X, Y, Zt], -1)
    # Sides: a ring of the outline, straight down, rounded at the foot.
    rim = np.concatenate([top[:, 0], top[-1, 1:], top[::-1, -1][1:], top[0, ::-1][1:-1]])
    rows = []
    for z, inset in ((None, 0), (-sz + r, 0), (-sz + r * 0.3, r * 0.3), (-sz, r), (-sz, r * 3)):
        q = rim.copy()
        if z is not None:
            q[:, 2] = z
            q[:, :2] *= 1 - inset / np.array([sx, sy])
        rows.append(q)
    rows.append(np.repeat([[0.0, 0.0, -sz]], len(rim), 0))          # the underside, closed
    parts.append(surf(top, mat, tint, wrap=False))
    parts.append(surf(np.array(rows), mat, tint, uv=[(0, 4, 2), (4, 5, 'endpole')]))
    if sum(p.normal.z * p.area for p in parts[0].data.polygons) < 0:
        parts[0].data.flip_normals()
    o = join(parts, 'block')
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(o.data)
    bm.free()
    return o


def drip_cap(R, z_of, count, long, seed, mat, thick=0.045, tint='#ffffff', nv=84, top=0.0):
    """Sauce over a round top. z_of(s) -> (radius, height) at distance s from the middle; R is how far it always reaches."""
    g = np.random.default_rng(seed)
    a = np.arange(nv) / nv * TAU
    reach = np.full(nv, R)
    for i in range(count):
        c = (i + g.uniform(-0.3, 0.3)) / count * TAU
        w = g.uniform(0.09, 0.17)
        d = np.abs((a - c + PI) % TAU - PI)
        reach = np.maximum(reach, R + long * g.uniform(0.35, 1.0) * np.exp(-(d / w) ** 4))
    q = np.concatenate([np.linspace(0, 0.8, 9), np.linspace(0.8, 1, 9)[1:]])
    rows = []
    for t in q:
        s = reach * t
        rr, zz = z_of(s)
        e = np.sqrt(np.maximum(0, 1 - np.clip((t - 0.86) / 0.14, 0, 1) ** 2)) * thick - 0.012
        bead = 0.035 * np.exp(-((t - 0.93) / 0.05) ** 2) * smooth(R * 1.05, R * 1.4, reach)
        # Outwards is roughly away from the middle of the piece.
        r2, z2 = z_of(s + 0.01)
        tx, tz = r2 - rr, z2 - zz
        L = np.hypot(tx, tz) + 1e-9
        rr2, zz2 = rr - tz / L * (e + bead), zz + tx / L * (e + bead)
        rows.append(np.stack([np.cos(a) * rr2, np.sin(a) * rr2, zz2 + top], 1))
    P = np.array(rows)
    P[0] = P[0].mean(0)
    o = surf(P, mat, tint, uv=[(0, len(P) - 1, 'pole')])
    if sum(p.normal.z * p.area for p in o.data.polygons) < 0:
        o.data.flip_normals()
    return o


def along_profile(prof):
    """Turns (radius, height) points into a function of the distance along them, for drip_cap."""
    P = np.asarray(prof, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    return lambda s: (np.interp(s, d, P[:, 0]), np.interp(s, d, P[:, 1]))


def crumbs_foot(r, seed=1):
    """A puddle of caramel round the foot of something stuck into the waffle."""
    return foot(glaze('caramel', '#b9560a', '#e58a1c'), r, 0.06, seed, 2.0)


# ── Props ───────────────────────────────────────────────────────────────────

def choc_bar(name):
    """A slab standing in the table, its gold foil and paper sleeve peeled halfway down."""
    ch = chocolate()
    bar = block((1.34, 2.55, 0.24), ch, MILK, 0.045, cells=(3, 6), dimple=0.07)
    # A bite out of the top corner.
    bm = bmesh.new()
    bm.from_mesh(bar.data)
    for v in bm.verts:
        for c, r in (((0.68, 1.30), 0.34), ((0.36, 1.42), 0.27), ((0.80, 0.98), 0.20)):
            d = Vector((v.co.x - c[0], v.co.y - c[1]))
            if d.length < r:
                k = d.normalized() * r
                v.co.x, v.co.y = c[0] + k.x, c[1] + k.y
    bm.to_mesh(bar.data)
    bm.free()

    def sleeve(h0, h1, grow, mat, jag, seed, tint='#ffffff'):
        """An open tube round the bar with a torn upper edge."""
        n = 96
        a = np.arange(n) / n * TAU
        c, s_ = np.cos(a), np.sin(a)
        x = np.sign(c) * np.abs(c) ** 0.22 * (0.67 + grow)
        z = np.sign(s_) * np.abs(s_) ** 0.35 * (0.12 + grow)
        g = np.random.default_rng(seed)
        tear = sum(np.sin(a * f + g.uniform(0, TAU)) / f ** 0.6 for f in (2, 5, 9, 17)) * jag
        rows = []
        for t in np.linspace(0, 1, 14):
            flare = 1 + 0.10 * smooth(0.8, 1.0, t) * (1 if jag > 0.03 else 0)
            wob = 1 + 0.02 * np.sin(a * 7 + t * 5 + seed) * (1 if jag > 0.03 else 0)
            rows.append(np.stack([x * flare * wob, h0 + (h1 + tear - h0) * t, z * (1 + (flare - 1) * 3.5) * wob], 1))
        for t in (0.97, 0.7):
            rows.append(np.stack([x * 0.985, h0 + (h1 + tear - h0) * t, z * 0.93], 1))
        o = surf(np.array(rows), mat, tint, uv=[(0, 15, 2)])
        co = np.array([v.co for v in o.data.vertices]) / 4 + 0.5
        paint(o, np.column_stack([co, np.ones(len(co))]))
        return o

    def paper(n, p):
        o = n.vmath('MULTIPLY', n.vmath('SUBTRACT', _tint(n), (0.5, 0.5, 0.5)), (4, 4, 4))
        y = n.sep(o, 1)
        band = n.math('MULTIPLY', n.range(y, -0.42, -0.40, smooth=True), n.range(y, -0.34, -0.36, smooth=True))
        band2 = n.math('MULTIPLY', n.range(y, -1.02, -1.00, smooth=True), n.range(y, -0.94, -0.96, smooth=True))
        col = n.mix(n.math('MAXIMUM', band, band2), '#c4122f', GOLD)
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], 0.5)
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 6, 4), 0.012))
    parts = [bar, sleeve(-1.40, 0.22, 0.022, foil('foil', '#f5b62e'), 0.055, 3), sleeve(-1.42, -0.12, 0.040, material('paper', paper), 0.006, 5)]

    # The label is modelled, not painted, so its edges stay sharp however close the camera comes.
    def button(rx, ry, h, mat, tint='#ffffff', nv=56):
        """A low oval dome facing +z."""
        a = np.arange(nv) / nv * TAU
        rows = [np.stack([np.cos(a) * rx * q, np.sin(a) * ry * q, np.full(nv, h * math.sqrt(max(0, 1 - q ** 4)) - (0.012 if q == 1 else 0))], 1) for q in (0, 0.3, 0.6, 0.8, 0.92, 0.98, 1)]
        o = surf(np.array(rows), mat, tint, uv=[(0, 6, 'pole')])
        if sum(f.normal.z * f.area for f in o.data.polygons) < 0:
            o.data.flip_normals()
        return o
    a = np.linspace(0, TAU, 65)
    gold, enamel, bean_ = foil('foil_ring', '#f7b92f'), gloss('enamel', 0.28), gloss('bean', 0.18)
    hoop = surf(tube(np.stack([np.cos(a) * 0.225, np.sin(a) * 0.225, np.full(65, 0.012)], 1), 0.020, nv=10, up=(0, 0, 1), round_ends=(False, False)), gold)
    t = np.linspace(-1, 1, 22)
    seam = np.stack([0.026 * np.sin(t * PI), t * 0.118, 0.030 + 0.034 * np.sqrt(np.maximum(0, 1 - (t * 0.90) ** 4))], 1)
    bean = move([button(0.088, 0.132, 0.034, bean_, '#5a260f', 40), surf(tube(seam - (0, 0, 0.030), 0.011, nv=8, up=(1, 0, 0)), enamel, '#fff0d4')], (0, 0, 0.018), (0, 0, -28))
    label = [button(0.225, 0.225, 0.020, enamel, '#fff0d4'), hoop] + bean
    parts += move(label, (0, -0.68, 0.160))
    move(parts, (0, 0, 1.16), (76, 0, 0))
    move(parts, rot=(0, 7, 0))
    parts.append(move(crumbs_foot(0.40, 3), k=(1.15, 0.55, 1)))
    finish(parts, name, 1, 1280, glow=0.02)


def choc_stack(name):
    """Broken slabs of dark, milk and white chocolate, piled up."""
    ch = chocolate()
    parts = [move(block((1.30, 0.90, 0.20), ch, DARK, 0.04, (3, 2), 0.05), (0, 0, 0.10), (0, 0, 8)),
             move(block((0.88, 0.88, 0.20), ch, WHITE, 0.04, (2, 2), 0.05), (-0.12, 0.05, 0.305), (0, 0, -20)),
             move(block((1.24, 0.46, 0.19), ch, MILK, 0.04, (3, 1), 0.05), (0.05, 0.02, 0.505), (1, 2, 34)),
             move(block((0.44, 0.44, 0.19), ch, DARK, 0.04, (1, 1), 0.05), (-0.05, 0.03, 0.70), (3, -4, 70)),
             move(block((0.46, 0.86, 0.19), ch, MILK, 0.04, (1, 2), 0.05), (0.80, -0.20, 0.36), (0, 62, -14))]
    finish(parts, name, 1, 1024, glow=0.02)


def truffles(name):
    """Three truffles in frilled paper cases."""
    def case(a, b):
        c = paper_cup('case', a, b, pleats=22, r0=0.27, r1=0.37, h=0.24)
        return c

    def orb(mat, tint, r=0.33, rough=0.02, seed=1):
        s = np.linspace(0, PI, 23)
        P = revolve(np.stack([np.sin(s) * r * (np.sin(s) > 1e-6), np.cos(s) * r], 1), 40)
        P[1:-1] *= (1 + fbm(P[1:-1] * 5 + seed, 3) * rough / r * 0.7)[..., None]
        return surf(P, mat, tint, uv=[(0, 11, 'pole'), (11, 22, 'endpole')])
    cocoa = powder('cocoa', rough=0.92, grain=34, tone=0.0, bump=0.022)
    ch = chocolate()
    parts = move([case('#7a3a1a', '#5b2811'), move(orb(cocoa, '#7b3f1d', 0.34, 0.035, 2), (0, 0, 0.36))], (-0.42, 0.10, 0))
    dark = [case('#ffd66b', '#f0b02e'), move(orb(ch, DARK, 0.33, 0.0), (0, 0, 0.36))]
    # White threads piped back and forth over the dark one.
    w = np.linspace(-1, 1, 150)
    zig = np.stack([w * 0.27, 0.27 * np.sin(w * 26) * np.sqrt(np.maximum(0.05, 1 - w * w))], 1)
    h = np.sqrt(np.maximum(0.0, 0.333 ** 2 - (zig ** 2).sum(1)))
    dark.append(surf(tube(np.stack([zig[:, 0], zig[:, 1], 0.36 + h], 1), 0.019, nv=6), chocolate('thread'), WHITE, uv=[(0, 157, 8)]))
    parts += move(dark, (0.36, 0.16, 0), (0, 0, 30))
    white = [case('#17a893', '#0f8f7c'), move(orb(ch, WHITE, 0.32, 0.0), (0, 0, 0.35))]
    white += sprinkle_on([white[1]], 26, gloss('nib', 0.35), ['#6b3014', '#8f4a20', '#e8a33c'], 3, zmin=0.40, L=0.075, r=0.021, gap=0.07)
    parts += move(white, (-0.02, -0.44, 0))
    finish(parts, name, 1, 1024, glow=0.02)


def cone(R, H, mat, nv=60, lip=True):
    """A waffle cone, tip down at the origin, rolled with a visible overlap."""
    t = np.linspace(0.03, 1, 22)
    a = np.arange(nv) / nv * TAU
    rows = [np.zeros((nv, 3))]
    for q in t:
        r = R * q
        seam = 0.03 * smooth(0.0, 0.05, (a / TAU - q * 0.28) % 1) * (1 - ((a / TAU - q * 0.28) % 1))
        rows.append(np.stack([np.cos(a) * (r + seam), np.sin(a) * (r + seam), np.full(nv, q * H) + (0.05 * np.sin(a - 1.2) * smooth(0.8, 1, q))], 1))
    if lip:
        for k, dz in ((0.96, 0.012), (0.90, -0.01), (0.84, -0.14)):
            q = rows[22].copy()
            q[:, :2] *= k
            q[:, 2] += dz
            rows.append(q)
    return surf(np.array(rows), mat, uv=[(0, 8, 'pole'), (8, 22, 2)] + ([(22, 25, 'strip')] if lip else []))


def scoop(mat, tint, r=0.5, seed=1):
    """Ice cream: a rough ball with the ragged skirt a scoop leaves."""
    s = np.linspace(0, PI, 30)
    P = revolve(np.stack([np.sin(s) * r * (np.sin(s) > 1e-6), np.cos(s) * r * 0.94], 1), 56)
    a = np.arctan2(P[..., 1], P[..., 0])
    skirt = np.exp(-((s - 1.95) / 0.20) ** 2)[:, None] * (0.075 + 0.022 * np.sin(a * 5 + seed) + 0.020 * np.sin(a * 9 + seed * 2) + 0.018 * np.sin(a * 17 + seed))
    n = fbm(P * [4, 4, 7] / r * 0.5 + seed * 7, 4)
    P[1:-1] *= (1 + skirt / r + n * 0.022)[1:-1, :, None]
    return surf(P, mat, tint, uv=[(0, 14, 'pole'), (14, 29, 'endpole')])


def ice_cream():
    def build(n, p):
        c, o = _tint(n), n.obj()
        f = n.noise(o, 4, 5, 0.6)
        ice = n.voronoi(o, 24)
        c2 = n.mix(n.range(f, 0.35, 0.7), n.mix(0.6, c, n.mix(1.0, c, c, 'MULTIPLY')), c)
        n.put(p.inputs['Base Color'], n.mix(n.range(ice, 0.25, 0.1, 0, 0.18), c2, '#fff6e6'))
        n.put(p.inputs['Roughness'], n.range(f, 0.3, 0.7, 0.36, 0.55))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.noise(o, 13, 6, 0.65, 0.6), n.math('MULTIPLY', ice, 0.35)), 0.028))
    return material('icecream', build)


def cone_scoops(name, flavours=('#f3c98b', '#8a4a24', '#fff0d6'), sauce=('#43190b', '#5d2611'), turn=0):
    """Three scoops in a cone stuck into the table like a tree, with ganache and a cherry."""
    ic = ice_cream()
    c = cone(0.50, 1.75, cone_wafer(across=8, along=4.2))
    parts = [move(c, (0, 0, -0.42))]
    a = move(scoop(ic, flavours[0], 0.56, 1), (0, 0, 1.56))
    b = move(scoop(ic, flavours[1], 0.50, 4), (0.05, 0.02, 2.16))
    d = move(scoop(ic, flavours[2], 0.42, 8), (-0.02, 0, 2.70))
    s = np.linspace(0, PI, 40)
    cap = drip_cap(0.42, along_profile(np.stack([np.sin(s) * 0.42, np.cos(s) * 0.40], 1)), 7, 0.36, 3, glaze('ganache', *sauce), top=2.71)
    move(cap, (-0.02, 0, 0))
    parts += [a, b, d, cap]
    parts += sprinkle_on([cap], 22, gloss('sugar', 0.25), [GOLD, CREAM, '#ff6f7f', TEAL], 4, zmin=2.75, L=0.11, r=0.02, gap=0.1)
    parts += cherry((-0.02, 0, 3.22), 0.15)
    move(parts, rot=(2, -5 if not turn else 4, turn))
    parts.append(crumbs_foot(0.17, 2))
    finish(parts, name, 1, 1280, glow=0.03)


def cone_fir(name):
    """A waffle cone upside down and dipped: the fir tree of this world."""
    H, R = 2.15, 0.66
    c = cone(R, H, cone_wafer(across=10, along=4.6), lip=False)
    move(c, (0, 0, H), (180, 0, 0))
    line = along_profile([(0, H + 0.02), (0.045, H - 0.02), (R * 0.5, H * 0.5), (R, 0.0)])
    cap = drip_cap(1.05, line, 9, 0.62, 6, glaze('dip', '#3d1609', '#5a2510'), thick=0.05)
    parts = [c, cap] + sprinkle_on([cap], 60, gloss('sugar', 0.22), [GOLD, CREAM, '#ff5d73', '#ffd9a0', TEAL], 5, zmin=0.75, L=0.13, r=0.023, pearls=0.45, gap=0.12)
    star = puffy_star(gloss('star', 0.28), GOLD, 0.24)
    parts.append(move(star, (0, 0, H + 0.19), (0, -5, 0)))
    move(parts, rot=(0, 3, 0))
    finish(parts, name, 1, 1280, glow=0.02)


def cherries(name):
    """A pair on one stalk, one of them dipped in chocolate."""
    def fruit(at, r, seed):
        a = np.linspace(0, PI, 23)
        prof = np.stack([np.sin(a) * r * (1 + 0.06 * np.cos(a)), np.cos(a) * r * 0.94 - r * 0.32 * np.exp(-(a / 0.36) ** 2)], 1)
        prof[0, 0] = prof[-1, 0] = 0
        return move(surf(revolve(prof, 40), gloss('cherry', 0.06), CHERRY, uv=[(0, 11, 'pole'), (11, 22, 'endpole')]), at), prof
    A, prof = fruit((-0.40, 0, 0.36), 0.38, 1)
    B, _ = fruit((0.42, -0.10, 0.33), 0.35, 2)
    # The dip covers the lower half: a skin a little outside the fruit.
    s = np.linspace(PI, 0, 60)
    low = along_profile(np.stack([np.sin(s) * 0.352, -np.cos(s) * 0.352 * 0.94], 1))
    dip = drip_cap(0.50, low, 8, 0.10, 2, glaze('dip', '#3d1609', '#5a2510'), thick=0.035)
    dip.data.transform(Matrix.Rotation(PI, 4, 'X'))
    move(dip, (0.42, -0.10, 0.33))
    stem = gloss('stem', 0.4)
    top = (0.10, 0.10, 1.35)
    parts = [A, B, dip]
    for x, y, z in ((-0.40, 0, 0.58), (0.42, -0.10, 0.53)):
        parts.append(surf(tube(curve([(x, y, z), (x * 0.95, y, z + 0.25), (x * 0.45 + 0.06, 0.05, 1.08), top], 20), np.linspace(0.02, 0.026, 20), nv=8, up=(0, 1, 0)), stem, '#6f9a2e'))

    def leaf(n, p):
        u, v = _param(n)
        o = n.obj()
        n.put(p.inputs['Base Color'], n.mix(n.noise(o, 5, 3), '#3f9a3a', '#7cc24a'))
        n.put(p.inputs['Roughness'], 0.38)
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 12, 3), 0.01))
    t = np.linspace(0, 1, 18)
    rows = []
    b = np.arange(14) / 14 * TAU
    for q in t:
        w = 0.17 * math.sin(q * PI) ** 0.8 * (1 - 0.3 * q)
        rows.append(np.stack([np.full(14, q * 0.62), np.cos(b) * w, 0.05 * np.abs(np.cos(b)) * w * 5 - 0.16 * q * q + np.sin(b) * 0.018 * math.sin(q * PI)], 1))
    parts.append(move(surf(np.array(rows), material('leaf', leaf)), top, (0, -18, 28)))
    finish(parts, name, 1, 1024, glow=0.05)


def cinnamon_roll(name):
    """A fat spiral bun under dripping cream icing, propped up to show its swirl."""
    turns, r0, r1 = 3.1, 0.06, 0.62
    n_ = 150
    t = np.linspace(0, 1, n_)
    a = t * turns * TAU
    r = r0 + (r1 - r0) * t
    prof = []
    for q in np.arange(18) / 18 * TAU:
        c, s_ = math.cos(q), math.sin(q)
        prof.append((np.sign(c) * abs(c) ** 0.7 * 0.108, np.sign(s_) * abs(s_) ** 0.6 * 0.235))
    prof = np.array(prof)
    rows = []
    for i in range(n_):
        k = smooth(-0.01, 0.02, t[i]) * (1 - 0.75 * smooth(0.96, 1, t[i]))
        top = 1 + 0.14 * (1 - t[i])
        rad = r[i] + prof[:, 0] * k
        rows.append(np.stack([np.cos(a[i]) * rad, np.sin(a[i]) * rad, prof[:, 1] * top * (0.6 + 0.4 * k)], 1))
    rows = [np.repeat(rows[0].mean(0)[None], 18, 0)] + rows + [np.repeat(rows[-1].mean(0)[None], 18, 0)]
    P = np.array(rows)
    P[1:-1] += (fbm(P[1:-1] * 4, 3) * 0.014)[..., None]

    def bun(n, p):
        u, v = _param(n)
        o = n.obj()
        f = n.noise(o, 4, 4)
        side = n.math('ABSOLUTE', n.math('COSINE', n.math('MULTIPLY', v, TAU)))
        col = n.mix(n.range(f, 0.3, 0.7), '#dc9440', '#f3be72')
        col = n.mix(n.range(n.sep(o, 2), 0.10, 0.26, 0, 0.75, smooth=True), col, '#b5621f')
        col = n.mix(n.math('MULTIPLY', n.range(side, 0.80, 0.97, smooth=True), 0.9), col, '#5e2609')       # the cinnamon between the turns
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], n.range(f, 0.3, 0.7, 0.45, 0.65))
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 18, 5), 0.014))
    body = surf(P, material('bun', bun), uv=[(0, len(P) - 1, 6)])
    ice = glaze('icing', '#fff4e2', '#fffaf0', 0.2)
    top = along_profile([(0, 0.285), (0.25, 0.275), (0.5, 0.25), (0.66, 0.20), (0.735, 0.08), (0.745, -0.05), (0.745, -0.22)])

    def rim(c):
        # The bun is a spiral, not a circle: how far it reaches at angle c, as a share of the widest place.
        f = (np.asarray(c) / TAU) % 1
        return (r0 + (r1 - r0) * (2 + f + (f < turns % 1)) / turns + 0.108) / (r1 + 0.108)
    # Icing in two pours, so the swirl shows between them.
    parts = [body]
    g = np.random.default_rng(5)
    w = np.linspace(-1, 1, 230)
    x = w * 0.62
    y = (0.56 * np.sin(w * 15.5) + 0.05 * np.sin(w * 37)) * np.sqrt(np.maximum(0.05, 1 - w * w))
    x, y = x * 0.8 - y * 0.6, x * 0.6 + y * 0.8
    rr = np.hypot(x, y)
    k = np.minimum(1, 0.72 / np.maximum(rr, 1e-6))
    x, y, rr = x * k, y * k, rr * k
    z = np.interp(rr, [0, 0.25, 0.5, 0.66, 0.735], [0.285, 0.275, 0.25, 0.20, 0.10])
    fit = 1 + (rim(np.arctan2(y, x)) - 1) * smooth(0.1, 0.5, rr)
    fit = np.convolve(np.pad(fit, 4, 'edge'), np.ones(9) / 9, 'valid')
    x, y = x * fit, y * fit
    pour = tube(np.stack([x, y, z], 1), 0.034 * (1 + 0.45 * np.sin(w * 31) ** 3), nv=7)
    parts.append(surf(pour, ice, uv=[(0, len(pour) - 1, 7)]))
    for i in range(7):
        c = g.uniform(0, TAU)
        L = g.uniform(0.14, 0.32)
        q = np.linspace(0.66, 0.66 + 0.13 + L, 9)
        rr_, zz_ = top(q)
        rr_ = rr_ * float(rim(c))
        parts.append(surf(tube(np.stack([np.cos(c) * rr_, np.sin(c) * rr_, zz_], 1), np.linspace(0.034, 0.050, 9), nv=8, up=(-math.sin(c), math.cos(c), 0)), ice))
    move(parts, (0, 0.10, 0.62), (58, 0, 8))
    parts.append(move(crumbs_foot(0.40, 4), (0, 0.05, 0), k=(1.3, 0.9, 1)))
    finish(parts, name, 1, 1280, glow=0.03)


def mug(name):
    """Cocoa with marshmallows in a stoneware mug."""
    R, H = 0.60, 1.05
    out = [(0, 0.0), (R * 0.82, 0.0), (R * 0.93, 0.03), (R * 0.99, 0.12), (R * 1.02, 0.35), (R * 1.0, 0.7), (R * 1.0, H - 0.05), (R * 1.0, H), (R * 0.985, H + 0.025), (R * 0.95, H + 0.028), (R * 0.92, H), (R * 0.90, H - 0.1), (R * 0.88, H - 0.28)]
    P = revolve(out, 64)

    def ware(n, p):
        o = n.obj()
        z = n.sep(o, 2)
        ang = n.math('ARCTAN2', n.sep(o, 1), n.sep(o, 0))
        wave = n.math('MULTIPLY', n.math('SINE', n.math('MULTIPLY', ang, 9.0)), 0.045)
        zz = n.math('ADD', z, wave)
        col = n.mix(n.range(n.noise(o, 60, 2), 0.66, 0.70, 0, 0.5), '#fff2dc', '#c98a4a')
        band = lambda a, b: n.math('MULTIPLY', n.range(zz, a, a + 0.012, smooth=True), n.range(zz, b, b - 0.012, smooth=True))
        col = n.mix(band(0.30, 0.52), col, TEAL)
        col = n.mix(band(0.58, 0.63), col, '#e58a1c')
        col = n.mix(n.range(z, 0.13, 0.10, smooth=True), col, '#c07a40')
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], n.range(z, 0.09, 0.13, 0.7, 0.16))
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 5, 2), 0.012))
    w = material('ware', ware)
    body = surf(P, w, uv=[(0, 2, 'pole'), (2, 8, 2), (8, 12, 'strip')])
    grip = surf(tube(curve([(R * 0.95, 0, 0.84), (R * 1.32, 0, 0.90), (R * 1.62, 0, 0.70), (R * 1.52, 0, 0.38), (R * 0.98, 0, 0.24)], 26), 0.085, nv=14, up=(0, 1, 0)), w)
    s = np.linspace(0, 1, 10)
    cocoa = surf(revolve(np.stack([s * R * 0.92, np.full(10, H - 0.10) + 0.012 * np.sin(s * 9)], 1), 40), glaze('cocoa', '#5e2a10', '#8a4a22', 0.14), uv=[(0, 9, 'pole')])
    if sum(q.normal.z for q in cocoa.data.polygons) < 0:
        cocoa.data.flip_normals()
    parts = [body, grip, cocoa]
    for i, (x, y, z, r, c, e) in enumerate([(-0.22, 0.10, 1.03, 0.19, '#fff4e6', (12, 8, 0)), (0.20, 0.18, 1.03, 0.18, '#ffc0cf', (80, 0, 40)), (0.08, -0.26, 1.02, 0.18, '#fff4e6', (15, -14, 0)), (-0.02, 0.06, 1.24, 0.17, '#fff4e6', (30, 24, 0))]):
        parts.append(move(marshmallow(c, r, r * 1.6, i + 1), (x, y, z), e))
    # A cinnamon stick to stir with.
    stick = tube([(0, 0, 0), (0, 0, 0.5), (0, 0, 1.1)], 0.06, prof=lambda q: 1 - 0.35 * math.exp(-((q - 1.6) / 0.35) ** 2), nv=16, up=(0, 1, 0))
    parts.append(move(surf(stick, crumb('bark', '#a9561f', '#7a3511', 14, 0.7, 0.012, 0.3)), (0.24, -0.02, 0.92), (6, 22, 0)))
    move(parts, rot=(0, 0, -28))
    finish(parts, name, 1, 1280, glow=0.03)


def pretzel(name):
    """A chocolate-dipped pretzel with coarse salt, standing up."""
    t = np.linspace(0, 1, 170)
    k = np.array([(-0.40, -0.52), (-0.18, -0.30), (0.10, 0.02), (0.44, 0.28), (0.70, 0.36), (0.88, 0.10), (0.74, -0.34), (0.36, -0.62), (0, -0.70),
                  (-0.36, -0.62), (-0.74, -0.34), (-0.88, 0.10), (-0.70, 0.36), (-0.44, 0.28), (-0.10, 0.02), (0.18, -0.30), (0.40, -0.52)], float)
    k[:, 1] *= -1
    p2 = curve(np.column_stack([k, np.zeros(len(k))]), 170)
    # Over and under where the arms cross and where they land on the loop.
    over = 0.13 * (np.exp(-((t - 0.13) / 0.05) ** 2) - np.exp(-((t - 0.87) / 0.05) ** 2)) + 0.15 * (np.exp(-(t / 0.05) ** 2) + np.exp(-((t - 1) / 0.05) ** 2))
    pts = np.stack([p2[:, 0], -over, p2[:, 1]], 1)
    rad = 0.125 + 0.035 * np.exp(-((t - 0.5) / 0.22) ** 2) - 0.03 * (np.exp(-(t / 0.06) ** 2) + np.exp(-((t - 1) / 0.06) ** 2))
    P = tube(pts, rad, nv=16, up=(0, 1, 0))

    def bake(n, p):
        o = n.obj()
        f = n.noise(o, 4, 4)
        crust = n.mix(n.range(f, 0.3, 0.7), '#a34a12', '#cf7a28')
        edge = n.math('ADD', n.sep(o, 0), n.math('ADD', n.math('MULTIPLY', n.sep(o, 2), 0.45), n.math('MULTIPLY', n.noise(o, 3.2, 2), 0.35)))
        dip = n.range(edge, 0.16, 0.18, smooth=True)
        col = n.mix(dip, crust, n.mix(n.noise(o, 5, 2), '#43190b', '#5d2611'))
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], n.range(dip, 0, 1, 0.38, 0.16))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', dip, 1.2), n.math('MULTIPLY', n.noise(o, 16, 4), n.range(dip, 0, 1, 0.35, 0.08))), 0.014))
    body = surf(P, material('pretzel', bake), uv=[(0, len(P) - 1, 9)])
    salt = sprinkle_on([body], 60, gloss('salt', 0.2), ['#fffaf0'], 6, L=0.062, r=0.022, gap=0.07, facing=(0, -1, 0))
    parts = [body] + salt
    move(parts, (0, 0, 0.74), (-14, 0, 0), 1.15)
    finish(parts, name, 1, 1024, glow=0.02)


def wafer_stack(name):
    """Filled wafers laid crosswise."""
    def wafer_mat(n, p):
        o = n.add('ShaderNodeTexCoord').outputs['Object']
        layer = n.sep(n.add('ShaderNodeAttribute', {'attribute_name': 'tint'}).outputs['Color'], 0)
        f = n.noise(o, 5, 4)
        cream = n.range(layer, 0.4, 0.6)
        col = n.mix(n.range(f, 0.3, 0.7), '#dc9a4a', '#f6cc85')
        col = n.mix(cream, col, n.mix(n.noise(o, 6, 2), '#4d1f0d', '#6e3216'))
        n.put(p.inputs['Base Color'], col)
        n.put(p.inputs['Roughness'], n.range(cream, 0, 1, 0.72, 0.36))
        up = n.sep(n.add('ShaderNodeNewGeometry').outputs['Normal'], 2)
        pu, pv = _param(n)
        press = n.math('MAXIMUM', n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('MULTIPLY', pu, 9.0)), 0.5)), n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('MULTIPLY', pv, 4.0)), 0.5)))
        press = n.math('MULTIPLY', n.range(press, 0.34, 0.44, smooth=True), n.range(up, 0.6, 0.8))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', press, 3.0), n.math('ADD', n.voronoi(o, 26), n.noise(o, 40, 3))), 0.007))
    m = material('wafers', wafer_mat)

    def one(L=1.35, w=0.46):
        out = []
        for i, z in enumerate((0, 0.052, 0.104, 0.156, 0.208)):
            c = i % 2
            b = block((L - 0.03 * c, w - 0.03 * c, 0.055), m, '#ffffff' if c else '#000000', 0.018)
            out.append(move(b, (0, 0, z + 0.03)))
        return out
    parts = []
    g = np.random.default_rng(2)
    for lv in range(4):
        for sgn in (-1, 1):
            q = one()
            turn = 90 * (lv % 2) + g.uniform(-5, 5)
            off = 0.36 * sgn + g.uniform(-0.03, 0.03)
            at = (0, off, lv * 0.245) if lv % 2 == 0 else (off, 0, lv * 0.245)
            parts += move(q, at, (0, 0, turn))
    parts += move(one(), (0.10, -0.03, 0.98), (0, 0, 28))
    finish(parts, name, 1, 1280, glow=0.03)


def toffee(tint, stripe, L=0.30, r=0.20):
    """A sweet in a twisted wrapper, lying along x."""
    x = np.concatenate([[-0.66, -0.655], np.linspace(-0.64, -0.36, 7), np.linspace(-0.33, 0.33, 13), np.linspace(0.36, 0.64, 7), [0.655, 0.66]])
    nv = 40
    a = np.arange(nv) / nv * TAU
    rows = []
    for q in x:
        d = abs(q)
        if d < 0.335:
            rad, pleat = r * (1 - 0.12 * (d / 0.33) ** 4) * smooth(0.36, 0.27, d) ** 0.4 + 0.045, 0.02 + 0.12 * smooth(0.18, 0.33, d)
        else:
            rad, pleat = 0.05 + 0.27 * smooth(0.34, 0.66, d), 0.32
        k = 1 + pleat * np.sin(a * 10 + q * 5)
        flat = 0.35 + 0.65 * smooth(0.62, 0.34, d)
        rows.append(np.stack([np.full(nv, q) + 0.03 * np.sin(a * 5) * (d > 0.6), np.cos(a) * rad * k, np.sin(a) * rad * k * flat], 1))
    rows[0], rows[-1] = np.repeat(rows[1].mean(0)[None], nv, 0) + [0.05, 0, 0], np.repeat(rows[-2].mean(0)[None], nv, 0) - [0.05, 0, 0]

    def wrap(n, p):
        u, v = _param(n)
        c = _tint(n)
        o = n.obj()
        t = n.math('FRACT', n.math('MULTIPLY', u, 7.0))
        k = n.math('MULTIPLY', n.range(t, 0.02, 0.08, smooth=True), n.range(t, 0.42, 0.36, smooth=True))
        n.put(p.inputs['Base Color'], n.mix(k, c, stripe))
        n.put(p.inputs['Metallic'], 0.35)
        n.put(p.inputs['Roughness'], n.range(n.voronoi(o, 12), 0, 0.5, 0.2, 0.34))
        n.put(p.inputs['Normal'], n.bump(n.voronoi(n.vmath('ADD', o, n.vmath('MULTIPLY', n.noise(o, 4, 2, color=True), (0.3, 0.3, 0.3))), 9), 0.016))
    return surf(np.array(rows), material('wrap', wrap), tint)


def toffees(name):
    parts = [move(toffee(TEAL, '#ffe7b0'), (-0.30, 0.16, 0.24), (0, 4, 24)), move(toffee(CHERRY, '#ffcf6b'), (0.36, -0.14, 0.24), (40, 0, -38)), move(toffee('#ffbf3a', '#fff3d8'), (0.02, 0.10, 0.58), (80, 10, 78))]
    finish(parts, name, 1, 1024, glow=0.03)


def pudding(name):
    """A wobbly custard with caramel running down its flutes."""
    nv = 96
    a = np.arange(nv) / nv * TAU
    base = [(0, 0.86), (0.18, 0.862), (0.36, 0.855), (0.46, 0.83), (0.52, 0.77), (0.56, 0.66), (0.61, 0.48), (0.66, 0.28), (0.70, 0.10), (0.715, 0.03), (0.69, -0.01), (0.60, -0.02)]
    P = revolve(base, nv)
    fl = 1 + 0.035 * np.cos(a * 12)[None, :, None] * smooth(0.40, 0.58, np.array(base)[:, 0])[:, None, None]
    P[..., :2] *= fl
    parts = [surf(P, glaze('custard', '#ffd987', '#ffe6a6', 0.22), uv=[(0, 4, 'pole'), (4, 11, 2)])]
    line = along_profile(base)
    cap = drip_cap(0.55, line, 9, 0.52, 9, glaze('caramel', '#8a3506', '#c8690f', 0.07), thick=0.035)
    parts.append(cap)
    # A plate of sauce it sits in, a rosette and a cherry on top.
    parts.append(move(foot(glaze('sauce', '#9a3f07', '#c8690f', 0.08), 0.62, 0.05, 3, 1.38)))
    coil, fill = piped_swirl(frosting('cream', '#fff4e2', '#ffe3bd', lobes=8), 0.15, 0.93, 1.17, 1.7, 0.10, seed=1)
    parts += [coil, fill] + cherry((0.0, 0, 1.24), 0.12)
    finish(parts, name, 1, 1024, glow=0.05)


def choc_drops(name):
    """Oversized chocolate drops."""
    def drop(r, h, seed):
        t = np.linspace(0, 1, 26)
        prof = np.stack([r * np.sin(np.minimum(1, t * 1.02) * PI / 2) ** 0.9 * (0.28 + 0.72 * t ** 1.1), h * (1 - t) ** 0.8 * (1 - 0.0 * t)], 1)
        prof[0, 0] = 0
        P = revolve(np.vstack([prof, [(r * 0.93, -0.02)]]), 40)
        w = (P[..., 2] / h) ** 3
        P[..., 0] += 0.06 * w
        return P
    ch = chocolate(rough=0.18)
    parts = []
    for at, r, h, c, e in (((-0.28, 0.08, 0), 0.38, 0.50, DARK, 0), ((0.40, 0.16, 0), 0.32, 0.44, WHITE, 120), ((0.12, -0.36, 0), 0.29, 0.40, MILK, 230)):
        P = drop(r, h, 1)
        parts.append(move(surf(P, ch, c, uv=[(0, len(P) - 1, 'pole')]), at, (0, 0, e)))
    finish(parts, name, 1, 640, glow=0.02)


def strawberries(name):
    """Strawberries dipped in chocolate, one with white threads."""
    def berry(seed, coat, thread=None):
        t = np.linspace(0, 1, 34)
        r = 0.36 * np.sin(np.clip(t * 1.02, 0, 1) * PI) ** 0.62 * (1.10 - 0.55 * t)
        prof = np.stack([r, 0.92 * (1 - t)], 1)
        prof[0, 0] = prof[-1, 0] = 0
        P = revolve(prof, 44)
        P[1:-1] += (fbm(P[1:-1] * 2 + seed, 2) * 0.02)[..., None]

        def skin(n, p):
            o = n.obj()
            u, v = _param(n)
            row = n.math('MULTIPLY', u, 11.0)
            odd = n.math('MULTIPLY', n.math('FRACT', n.math('MULTIPLY', n.math('FLOOR', row), 0.5)), 1.0)
            cx = n.math('SUBTRACT', n.math('FRACT', n.math('ADD', n.math('MULTIPLY', v, 13.0), odd)), 0.5)
            cy = n.math('SUBTRACT', n.math('FRACT', row), 0.5)
            d = n.vmath_len(n.comb(n.math('MULTIPLY', cx, 1.5), cy, 0))
            pit, pip = n.range(d, 0.38, 0.14, smooth=True), n.range(d, 0.16, 0.12, smooth=True)
            z = _tint(n)
            h_ = n.sep(z, 0)
            line = n.math('ADD', h_, n.math('MULTIPLY', n.noise(o, 2.4, 2), 0.18))
            dip = n.range(line, 0.60, 0.585, smooth=True)
            red = n.mix(n.noise(o, 3, 2), '#e0142c', '#f5324a')
            red = n.mix(n.range(h_, 0.80, 0.98, 0, 0.7, smooth=True), red, '#ffd0a8')
            red = n.mix(n.math('MULTIPLY', pit, 0.45), red, '#a00a1e')
            red = n.mix(pip, red, '#ffd05c')
            n.put(p.inputs['Base Color'], n.mix(dip, red, coat))
            n.put(p.inputs['Roughness'], n.range(dip, 0, 1, 0.24, 0.15))
            relief = n.math('ADD', n.math('MULTIPLY', n.range(dip, 0, 1, 1, 0), n.math('SUBTRACT', n.math('MULTIPLY', pip, 0.6), pit)), n.math('MULTIPLY', dip, 0.9))
            n.put(p.inputs['Normal'], n.bump(relief, 0.018))
        o = surf(P, material('berry', skin), uv=[(0, 8, 'pole'), (8, 24, 'strip'), (24, 33, 'endpole')])
        z = np.array([v.co.z for v in o.data.vertices]) / 0.92
        paint(o, np.stack([z, z, z, np.ones_like(z)], 1))
        out = [o]

        def leaf(n, p):
            n.put(p.inputs['Base Color'], n.mix(n.noise(n.obj(), 6, 3), '#2f8a34', '#6fbf45'))
            n.put(p.inputs['Roughness'], 0.5)
        m = material('leaf', leaf)
        b = np.arange(8) / 8 * TAU
        for i in range(7):
            rows = []
            for q in np.linspace(0, 1, 9):
                w = 0.075 * math.sin(min(1, q * 1.1 + 0.12) * PI) ** 0.8
                rows.append(np.stack([np.full(8, 0.02 + q * 0.30), np.cos(b) * w, 0.95 + np.sin(b) * 0.012 + 0.07 * math.sin(q * PI) - 0.10 * q + 0.05 * q ** 3], 1))
            out.append(move(surf(np.array(rows), m), rot=(0, 0, i * 51.4 + seed * 9)))
        out.append(surf(tube([(0, 0, 0.90), (0.01, 0, 1.0), (0.05, 0, 1.10)], 0.025, nv=7, up=(0, 1, 0)), m))
        if thread:
            for i in range(5):
                z0 = 0.12 + i * 0.085
                q = np.linspace(0, TAU, 36)
                z_ = z0 + 0.05 * np.sin(q + i)
                rad = np.interp(1 - z_ / 0.92, t, r) + 0.012
                out.append(surf(tube(np.stack([np.cos(q) * rad, np.sin(q) * rad, z_], 1), 0.013, nv=5, round_ends=(False, False)), gloss('thread', 0.25), thread))
        return out
    parts = move(berry(1, '#43190b', '#fff0d6'), (-0.62, 0.10, 0.31), (0, 100, 24))
    parts += move(berry(4, '#6e3216'), (0.46, 0.05, 0.90), (180, 8, 0))
    finish(parts, name, 1, 1024, glow=0.05)


PROPS = {
    'choc_bar': lambda w: choc_bar('choc_bar'), 'cone_scoops': lambda w: cone_scoops('cone_scoops'), 'cone_fir': lambda w: cone_fir('cone_fir'),
    'cone_berry': lambda w: cone_scoops('cone_berry', ('#a5e0b0', '#ff86a6', '#fff0dc'), ('#d4123c', '#f02a55'), 40),
    'mug': lambda w: mug('mug'), 'pretzel': lambda w: pretzel('pretzel'), 'wafer_stack': lambda w: wafer_stack('wafer_stack'), 'cinnamon_roll': lambda w: cinnamon_roll('cinnamon_roll'),
    'cherries': lambda w: cherries('cherries'), 'pudding': lambda w: pudding('pudding'), 'truffles': lambda w: truffles('truffles'), 'choc_stack': lambda w: choc_stack('choc_stack'),
    'strawberries': lambda w: strawberries('strawberries'), 'toffees': lambda w: toffees('toffees'), 'choc_drops': lambda w: choc_drops('choc_drops'),
}

LIGHT = dict(key='#fff2e0', sun=3.4, sky='#e6ecf2', horizon='#fff0e2', sky_strength=0.60)


# ── The table: a waffle ─────────────────────────────────────────────────────

def waffle(X, Y, g):
    big = g['big']
    wob = coarse(X, Y, 16, lambda x, y: fbm(np.stack([x * 0.25, y * 0.25, x * 0], -1), 3))
    soft = coarse(X, Y, 4, lambda x, y: fbm(np.stack([x * 1.3, y * 1.3, x * 0 + 5], -1), 3))
    a, b = (X + Y) * 0.7071 + wob * 0.10, (X - Y) * 0.7071 - wob * 0.10
    pitch = 1.05
    rib = lambda t: smooth(0.52, 0.84, np.abs((t / pitch) % 1 - 0.5) * 2)
    ra, rb = rib(a), rib(b)
    r = np.maximum(ra, rb)
    H = 0.125 * r + 0.018 * ra * rb + 0.010 * soft
    # Toasted unevenly: paler ribs, browner pockets, darker patches.
    C = np.clip(0.55 * r - 0.25 + 0.8 * wob, -1, 1)
    # Caramel poured over the waffle: it fills the pockets, and only the crests of the ribs show through.
    pool = np.zeros_like(H)
    for x, y, s in g['pools']:
        pool = np.maximum(pool, 1.25 - np.hypot(X - x, (Y - y) * 1.15) / s)
    edge = pool + 0.30 * wob - 0.13 * r + 0.04 * soft
    wet = smooth(0.24, 0.29, edge)
    level = 0.135 * np.sqrt(smooth(0.22, 0.50, edge))
    H = np.maximum(H, level) * wet + H * (1 - wet) + 0.012 * r * wet
    thin = np.clip(r * 0.55 + smooth(0.40, 0.25, edge) * 0.5, 0, 1)
    dark, light = (np.array(srgb(c)[:3]) for c in ('#8f4204', '#cf7a14'))
    amber = dark + (light - dark) * thin[..., None]
    # Chocolate over the tops of the hills, running down in tongues.
    ang = np.arctan2(Y, X)
    line = big - 2.05 - 0.50 * np.sin(ang * 23 + 3 * wob) - 0.30 * np.sin(ang * 41 + 1) - 0.25 * wob
    choc = smooth(0.0, 0.10, line)
    H = H * (1 - 0.85 * choc) + 0.22 * np.sqrt(smooth(0.0, 0.40, line))
    return H.astype(np.float32), C, [(wet * (1 - choc), amber.astype(np.float32), 0.09), (choc, '#4d1f0d', 0.16)]


GROUND = dict(base='#e9b56c', deep='#b06a28', pale='#ffe0a6', cream='#f7cf8d', bits=['#43190b', '#7d3d1a', '#ffe9c9', '#a9561f', '#43190b'], pearls='#ffd978', count=900, seed=21, crisp=1.15, steep=1.1,
              haze='#ffe6c8', relief=waffle, rough=0.52, spiral=0.0, glow=0.03, quality=62,
              pools=[(-6.2, 2.0, 2.4), (6.8, 4.6, 2.2), (1.2, 6.6, 1.7), (-3.6, -5.2, 1.9), (5.4, -5.6, 2.1), (10.5, -0.5, 2.3), (-10.5, -3.0, 2.2), (-9.0, 7.5, 2.6), (12.0, 7.0, 2.4)])


# ── What stands where ───────────────────────────────────────────────────────

FOOT = dict(choc_bar=74, cone_scoops=52, cone_berry=52, cone_fir=70, mug=80, pretzel=80, wafer_stack=78, cinnamon_roll=80, cherries=80, pudding=88, truffles=84, choc_stack=88, strawberries=82, toffees=86, choc_drops=70)

CLUSTERS = {
    'counter': [('choc_bar', 0, -10, 10, 1.25), ('truffles', 150, 55, 0, 0.85), ('choc_stack', -165, 45, 20, 0.9), ('cherries', 10, 110, 0, 0.7)],
    'parlour': [('cone_scoops', 0, 0, 0, 1.15), ('cone_berry', 130, -60, 0, 1.0), ('strawberries', 130, 75, 0, 0.85), ('cherries', -115, 60, 20, 0.85), ('choc_drops', 25, 120, 0, 0.7)],
    'forest': [('cone_fir', 0, 0, 0, 1.25), ('cone_fir', 150, -45, 80, 0.95), ('cone_fir', -135, 30, 200, 0.8), ('choc_drops', 85, 85, 0, 0.8), ('toffees', -50, 125, 30, 0.7)],
    'warm': [('mug', 0, 0, 0, 1.15), ('cinnamon_roll', 180, 25, 0, 1.0), ('wafer_stack', -175, 15, 20, 0.95), ('toffees', 75, 125, 0, 0.75)],
    'bakes': [('pretzel', 0, 0, 0, 1.2), ('pudding', 165, 50, 0, 0.95), ('choc_stack', -150, 60, -15, 0.8), ('strawberries', 20, 130, 40, 0.7)],
    'tea': [('pudding', 0, 0, 0, 1.0), ('mug', -170, -30, -30, 0.95), ('truffles', 125, 85, 60, 0.75)],
    'snack': [('wafer_stack', 0, 0, 0, 1.05), ('cone_berry', -120, -60, 20, 1.1), ('pretzel', 160, -10, -14, 1.0), ('cherries', 70, 120, 0, 0.75)],
    'low_choc': [('choc_drops', 0, 0, 0, 0.8), ('toffees', 125, 10, 60, 0.62)],
    'low_berry': [('strawberries', 0, 0, 180, 0.7), ('choc_drops', -115, 15, 90, 0.6)],
    'low_box': [('truffles', 0, 0, 90, 0.72), ('cherries', 120, 0, 0, 0.55)],
}

SETS = {
    7: [('counter', 'back', 0.07, 190, 1, 0), ('forest', 'back', 0.42, 210, 1, 0), ('warm', 'back', 0.85, 215, 1, 1), ('parlour', 'left', 0.3, 230, 1, 1), ('bakes', 'right', 0.3, 230, 1, 0), ('snack', 'back', 0.24, 470, 1.2, 0), ('parlour', 'back', 0.65, 480, 1.25, 1),
        ('low_choc', 'front', 0.03, 165, 1, 0), ('low_box', 'front', 0.93, 165, 1, 0)],
    8: [('warm', 'back', 0.10, 200, 1, 0), ('parlour', 'back', 0.46, 180, 1, 1), ('counter', 'back', 0.90, 210, 1, 1), ('forest', 'left', 0.25, 240, 1, 1), ('tea', 'right', 0.4, 230, 1, 0), ('bakes', 'back', 0.28, 480, 1.2, 1), ('forest', 'back', 0.72, 480, 1.25, 0),
        ('low_berry', 'front', 0.04, 165, 1, 1), ('low_choc', 'front', 0.95, 170, 1, 1)],
    9: [('forest', 'back', 0.08, 190, 1.05, 1), ('bakes', 'back', 0.40, 200, 1, 0), ('parlour', 'back', 0.72, 190, 1.05, 0), ('snack', 'back', 0.99, 260, 1, 0), ('counter', 'left', 0.2, 240, 1, 0), ('warm', 'right', 0.35, 250, 0.95, 0), ('tea', 'back', 0.55, 480, 1.25, 0),
        ('low_box', 'front', 0.05, 165, 1, 1), ('low_berry', 'front', 0.94, 165, 1, 0)],
    10: [('parlour', 'back', 0.08, 60, 1.05, 0), ('counter', 'back', 0.40, 170, 1, 0), ('warm', 'back', 0.90, 180, 1, 1), ('forest', 'right', 0.3, 200, 1, 0), ('snack', 'left', 0.25, 220, 1, 1), ('bakes', 'back', 0.62, 440, 1.25, 1),
         ('low_choc', 'front', 0.10, 40, 1, 0), ('low_box', 'front', 0.92, 130, 1, 0)],
    11: [('bakes', 'back', 0.06, 200, 1, 1), ('warm', 'back', 0.38, 215, 1, 0), ('forest', 'back', 0.70, 200, 1.05, 1), ('counter', 'back', 0.98, 230, 1, 0), ('tea', 'left', 0.3, 230, 1, 0), ('parlour', 'right', 0.3, 230, 1, 1), ('parlour', 'back', 0.53, 480, 1.25, 0), ('snack', 'back', 0.20, 480, 1.2, 0),
         ('low_berry', 'front', 0.03, 165, 1, 0), ('low_choc', 'front', 0.95, 165, 1, 1)],
    12: [('forest', 'back', 0.05, 180, 1.05, 0), ('counter', 'back', 0.36, 190, 1.05, 1), ('parlour', 'back', 0.66, 190, 1.05, 0), ('bakes', 'back', 0.97, 200, 1, 0), ('warm', 'left', 0.35, 250, 1, 1), ('snack', 'right', 0.35, 230, 1, 0), ('forest', 'back', 0.52, 480, 1.3, 1),
         ('low_box', 'front', 0.05, 160, 1, 0), ('low_berry', 'front', 0.95, 160, 1, 1)],
}

SKYLINE = [('cone_berry', -470, -760, 10, 1.4), ('cone_fir', -300, -880, 0, 1.6), ('mug', -60, -980, 0, 1.4), ('choc_bar', 230, -1010, -8, 1.5), ('cone_fir', 470, -960, 0, 1.7), ('cone_fir', 620, -1010, 60, 1.35), ('cone_berry', 860, -1000, 0, 1.6),
           ('cone_scoops', 1120, -930, 0, 1.5), ('wafer_stack', 1370, -760, 20, 1.4), ('cone_fir', 1560, -540, 0, 1.6), ('pretzel', 1620, -240, -30, 1.4), ('cone_scoops', 1660, 120, 0, 1.4), ('pudding', -640, -450, 0, 1.3), ('choc_bar', -740, -140, 30, 1.35),
           ('cone_fir', -750, 180, 0, 1.4), ('choc_stack', -640, 420, 0, 1.2)]
