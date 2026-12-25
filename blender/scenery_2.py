"""World 2, Frostbite Pop: icing drifts at dusk, lit windows and sugar lamps.
Run it through scenery.py (tools/blend blender/scenery.py 2 ...)."""
from scenery import *
from scenery import _param, _tint
from scenery_1 import along_profile, block, cone, cone_wafer, drip_cap, glaze, scoop

SNOW, ICE, INDIGO, VIOLET, ROSE, FROST = '#f6f5ff', '#4fd2ff', '#3a3fd0', '#8f5bff', '#ff5fa6', '#bfe9ff'
GINGER, GINGER_DEEP = '#c9772e', '#9c5019'


# ── Materials ───────────────────────────────────────────────────────────────

def snow_icing(name='snow'):
    """Royal icing with sugar on it: white, soft, faintly blue in the hollows."""
    def build(n, p):
        o = n.obj()
        f, g_ = n.noise(o, 3, 4), n.noise(o, 70, 3, 0.7)
        n.put(p.inputs['Base Color'], n.mix(n.range(f, 0.3, 0.7), '#e4e6ff', '#ffffff'))
        n.put(p.inputs['Roughness'], n.range(g_, 0.35, 0.65, 0.32, 0.72))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', f, 1.6), n.math('MULTIPLY', g_, 0.35)), 0.012))
    return material(name, build)


def ginger(name='ginger'):
    """Gingerbread: fine-pored, a little darker at the edges and spiced with specks."""
    def build(n, p):
        o = n.obj()
        f = n.noise(o, 3.2, 4)
        col = n.mix(n.range(f, 0.3, 0.7), GINGER_DEEP, GINGER)
        col = n.mix(n.range(n.noise(o, 44, 2), 0.63, 0.68, 0, 0.5), col, '#6b300c')
        pores = n.range(n.voronoi(o, 30), 0.04, 0.22, smooth=True)
        n.put(p.inputs['Base Color'], n.mix(pores, n.mix(0.4, col, '#6b300c'), col))
        n.put(p.inputs['Roughness'], 0.75)
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', pores, n.math('MULTIPLY', n.noise(o, 24, 4), 0.8)), 0.010))
    return material(name, build)


def frozen(name, bands=None):
    """Ice lolly in the tint colour, or in bands from the foot up: [(height, colour), ...]. Frosty patches over glassy ice."""
    def build(n, p):
        o = n.obj()
        c = _tint(n)
        if bands:
            z = n.math('ADD', n.sep(c, 2), n.math('MULTIPLY', n.math('SUBTRACT', n.noise(o, 3, 3), 0.5), 0.16))
            col = bands[0][1]
            for h, b in bands[1:]:
                col = n.mix(n.range(z, h - 0.05, h + 0.05, smooth=True), col, b)
            c = col
        f = n.noise(o, 5, 5, 0.62)
        rime = n.range(f, 0.50, 0.68, smooth=True)
        streak = n.noise(n.vmath('MULTIPLY', o, (9, 9, 1.6)), 1.4, 3)
        c = n.mix(n.range(streak, 0.35, 0.7, 0, 0.35), c, n.mix(0.55, c, '#ffffff'))
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', rime, 0.42), c, '#f2f7ff'))
        n.put(p.inputs['Roughness'], n.range(rime, 0, 1, 0.09, 0.46))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', rime, 0.5), n.math('ADD', n.math('MULTIPLY', n.noise(o, 55, 3), n.math('MULTIPLY', rime, 0.5)), n.math('MULTIPLY', streak, 0.4))), 0.012))
    return material(name, build)


def wood():
    def build(n, p):
        o = n.obj()
        g_ = n.noise(n.vmath('MULTIPLY', o, (16, 16, 1.2)), 2.0, 4)
        n.put(p.inputs['Base Color'], n.mix(n.range(g_, 0.3, 0.7), '#d9a86c', '#f4d6a4'))
        n.put(p.inputs['Roughness'], 0.7)
        n.put(p.inputs['Normal'], n.bump(g_, 0.006))
    return material('wood', build)


def lit(color='#ffb347', strength=2.6, name='lit'):
    """Something that shines by itself."""
    return material(name, Base_Color='#6b3000', Roughness=0.35, Emission_Color=color, Emission_Strength=strength)


def crystal():
    def build(n, p):
        c, o = _tint(n), n.obj()
        u, v = _param(n)
        f = n.noise(o, 4, 4, 0.6)
        crack = n.range(n.voronoi(n.vmath('ADD', o, n.vmath('MULTIPLY', n.noise(o, 5, 2, color=True), (0.25, 0.25, 0.25))), 7, 'DISTANCE_TO_EDGE'), 0.0, 0.035, 1, 0, smooth=True)
        c2 = n.mix(n.range(f, 0.3, 0.72), n.mix(0.55, c, n.mix(1.0, c, c, 'MULTIPLY')), n.mix(0.35, c, '#ffffff'))
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', crack, 0.45), c2, '#ffffff'))
        n.put(p.inputs['Roughness'], n.range(f, 0.3, 0.7, 0.06, 0.18))
        n.put(p.inputs['Normal'], n.bump(n.noise(o, 6, 3), 0.010))
    return material('crystal', build)


# ── Shapes ──────────────────────────────────────────────────────────────────

def disc_(x, z, cx, cz, r):
    return np.hypot(x - cx, z - cz) - r


def pill(x, z, a, b, r):
    """Distance to a line with round ends."""
    ax, az = a
    dx, dz = b[0] - ax, b[1] - az
    t = np.clip(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz + 1e-9), 0, 1)
    return np.hypot(x - ax - t * dx, z - az - t * dz) - r


def melt(a, b, k=0.08):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def puffy(sdf, box, step, thick, edge, mat, tint='#ffffff', flat=False):
    """A biscuit or icing shape cut from a drawing. sdf(x, z) is the distance to its outline, negative inside.
    It stands upright, faces -y and is `thick` to each side; its rim is rounded over `edge`. flat: no back."""
    x0, z0, x1, z1 = box
    X, Z = np.meshgrid(np.arange(x0, x1 + step, step), np.arange(z0, z1 + step, step), indexing='ij')
    D = sdf(X, Z)
    e = step * 0.25
    gx, gz = (sdf(X + e, Z) - sdf(X - e, Z)) / (2 * e), (sdf(X, Z + e) - sdf(X, Z - e)) / (2 * e)
    L = np.maximum(np.hypot(gx, gz), 1e-6)
    # Points close to the outline are pulled onto it, so the edge comes out clean.
    pull = (D > -step * 0.45)
    X, Z = np.where(pull, X - D * gx / L, X), np.where(pull, Z - D * gz / L, Z)
    D = np.where(pull, 0, D)
    ins = ~pull
    q = np.clip(-D / edge, 0, 1)
    T = thick * np.sqrt(1 - (1 - q) ** 2)
    cell = ins[:-1, :-1] | ins[1:, :-1] | ins[1:, 1:] | ins[:-1, 1:]
    used = np.zeros(X.shape, bool)
    for a, b in ((0, 0), (1, 0), (1, 1), (0, 1)):
        used[a:a + cell.shape[0], b:b + cell.shape[1]] |= cell
    n = used.sum()
    fid = np.full(X.shape, -1)
    fid[used] = np.arange(n)
    V = [np.stack([X[used], -T[used], Z[used]], 1)]
    bid = fid.copy()
    if not flat:
        inner = used & ins
        bid[inner] = np.arange(inner.sum()) + n
        V.append(np.stack([X[inner], T[inner], Z[inner]], 1))
    F, UV = [], []
    I, J = np.nonzero(cell)
    for ids, off, turn in ((fid, 0.0, 1), (bid, 60.0, -1))[:1 if flat else 2]:
        for i, j in zip(I, J):
            c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)][::turn]
            F.append([ids[k] for k in c])
            UV += [(X[k] + off, Z[k]) for k in c]
    o = mesh('puffy', np.vstack(V), F, np.array(UV), mat)
    o.data.uv_layers.new(name='Param').data.foreach_set('uv', np.asarray(UV, np.float32).ravel())
    paint(o, tint)
    return o


def line(pts, r, mat, tint='#ffffff', nv=8, up=(0, 1, 0), n=None):
    """A piped line of icing."""
    P = curve(pts, n or max(8, len(pts) * 6)) if len(pts) > 2 else np.linspace(pts[0], pts[1], n or 8)
    return surf(tube(P, r, nv=nv, up=up), mat, tint)


def beads(a, b, r, mat, gap=1.5, tint='#ffffff'):
    """A row of piped pearls."""
    a, b = np.array(a, float), np.array(b, float)
    n = max(2, int(np.linalg.norm(b - a) / (r * gap)) + 1)
    return [move(ball(mat, tint, r, 6, 9), tuple(a + (b - a) * i / (n - 1))) for i in range(n)]


def drift(mat, r, h=0.10, seed=1, stretch=(1, 1, 1)):
    """Snow heaped against a foot."""
    o = foot(mat, r, h, seed, 2.3)
    return move(o, k=stretch)


# ── Props ───────────────────────────────────────────────────────────────────

def ice_pop(name):
    """A bar of three-coloured ice on a stick, with a bite out of it."""
    def bar(x, z):
        d = np.maximum(np.abs(x) - 0.26, np.abs(z - 0.80) - 0.62)
        q = np.hypot(np.maximum(np.abs(x) - 0.26, 0), np.maximum(np.abs(z - 0.76) - 0.50, 0)) + np.minimum(np.maximum(np.abs(x) - 0.26, np.abs(z - 0.76) - 0.50), 0) - 0.24
        for cx, cz, r in ((0.56, 1.52, 0.24), (0.30, 1.62, 0.20), (0.66, 1.24, 0.16)):
            q = np.maximum(q, -(np.hypot(x - cx, z - cz) - r))
        return q
    ice = puffy(bar, (-0.6, -0.1, 0.6, 1.6), 0.032, 0.20, 0.15, frozen('ice', [(0, ICE), (0.60, VIOLET), (1.08, ROSE)]))
    co = np.array([v.co for v in ice.data.vertices])
    # Two grooves down each face.
    for gx in (-0.17, 0.17):
        k = np.exp(-((co[:, 0] - gx) / 0.055) ** 2) * smooth(0.12, 0.32, co[:, 2]) * smooth(1.42, 1.18, co[:, 2]) * 0.055
        co[:, 1] -= np.sign(co[:, 1]) * k
    ice.data.vertices.foreach_set('co', co.ravel())
    paint(ice, np.column_stack([co, np.ones(len(co))]))
    stick = puffy(lambda x, z: pill(x, z, (0, -0.95), (0, 0.3), 0.105), (-0.16, -1.1, 0.16, 0.45), 0.030, 0.038, 0.03, wood())
    sn = snow_icing()
    parts = move([ice, stick], (0, 0, 0.72), (4, -9, 0), 1.25)
    parts.append(drift(sn, 0.17, 0.12, 3))
    finish(parts, name, 2, 1024, glow=0.14)


def rocket_pop(name):
    """The fluted three-stage rocket every ice-cream van sells."""
    t = np.concatenate([np.linspace(0, 0.16, 12) ** 1.0, np.linspace(0.19, 0.94, 14), [0.965, 0.985, 0.995, 1.0]])
    nv = 60
    a = np.arange(nv) / nv * TAU
    rows = []
    for q in t:
        r = 0.36 * (math.sin(min(1, q / 0.17) * PI / 2) ** 0.75) * (0.80 + 0.20 * q)
        if q > 0.955:
            r *= [0.985, 0.93, 0.80, 0.0][int(np.searchsorted([0.965, 0.985, 0.995, 1.0], q))]
        fl = 1 - 0.20 * (1 - np.abs(np.sin(a * 3)) ** 0.7) * smooth(0.10, 0.24, q)
        rows.append(np.stack([np.cos(a) * r * fl, np.sin(a) * r * fl, np.full(nv, 1.75 * (1 - q))], 1))
    P = np.array(rows)
    ice = surf(P, frozen('ice', [(0, '#2d6bff'), (0.58, '#f4f6ff'), (1.12, '#ff3f86')]), uv=[(0, 12, 'pole'), (12, len(P) - 1, 2)])
    co = np.array([v.co for v in ice.data.vertices])
    paint(ice, np.column_stack([co, np.ones(len(co))]))
    stick = puffy(lambda x, z: pill(x, z, (0, -0.85), (0, 0.2), 0.10), (-0.16, -1.0, 0.16, 0.35), 0.030, 0.038, 0.03, wood())
    parts = move([ice, stick], (0, 0, 0.62), (-3, 8, 0), 1.12)
    parts.append(drift(snow_icing(), 0.16, 0.11, 6))
    finish(parts, name, 2, 1024, glow=0.12)


def fir(name, H, tiers, lights, seed=1, res=1024):
    """A tree of piped icing skirts with sugar snow on every branch tip."""
    def needles(n, p):
        o = n.obj()
        u, v = _param(n)
        up = n.sep(n.add('ShaderNodeNewGeometry').outputs['Normal'], 2)
        f = n.noise(o, 5, 4)
        col = n.mix(n.range(f, 0.3, 0.7), '#0b7f86', '#25b9a4')
        out = n.sep(_tint(n), 0)                                # 0 at the trunk, 1 at the tips
        snow = n.math('ADD', n.math('MULTIPLY', out, 0.62), n.math('MULTIPLY', n.noise(o, 6, 4, 0.6), 0.75))
        snow = n.math('MULTIPLY', n.range(snow, 0.78, 0.92, smooth=True), n.range(up, 0.0, 0.35, smooth=True))
        ribs = n.noise(n.comb(n.math('MULTIPLY', v, 90.0), n.math('MULTIPLY', u, 1.5), 0), 1.0, 3)
        n.put(p.inputs['Base Color'], n.mix(snow, col, '#fafaff'))
        n.put(p.inputs['Roughness'], n.range(snow, 0, 1, 0.42, 0.62))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.math('MULTIPLY', snow, 1.6), n.math('ADD', n.math('MULTIPLY', ribs, 0.9), n.math('MULTIPLY', n.noise(o, 60, 3), 0.35))), 0.014))
    m = material('needles', needles)
    g = np.random.default_rng(seed)
    parts, tips = [], []
    base = 0.34
    for i in range(tiers):
        f = i / (tiers - 1)
        R = (0.92 * (1 - f) ** 0.85 + 0.20) * H / 2.7
        ztop = base + (H - base) * ((i + 1.25) / (tiers + 0.25)) ** 0.92
        h = (H - base) / tiers * 1.55
        lobes = 11 - int(f * 4)
        nv = lobes * 8
        a = np.arange(nv) / nv * TAU
        ph = g.uniform(0, TAU)
        wave = np.abs(np.cos((a + ph) * lobes / 2)) ** 0.8
        rows, tone = [], []
        for q in np.linspace(0, 1, 9):
            r = R * (0.05 + 0.95 * q ** 0.85) * (1 - 0.26 * q ** 2 * (1 - wave)) if q > 0 else 0 * a
            z = ztop - h * (0.15 * q + 0.85 * q ** 1.5) - 0.06 * R * q ** 3 * wave
            rows.append(np.stack([np.cos(a) * r, np.sin(a) * r, np.broadcast_to(z, a.shape)], 1))
            tone.append(q)
        for q, dz in ((0.97, -0.05), (0.80, -0.02), (0.35, 0.05)):
            e = rows[8].copy()
            e[:, :2] *= q
            e[:, 2] += dz * R
            rows.append(e)
            tone.append(0.5)
        P = np.array(rows)
        o = surf(P, m, uv=[(0, 11, 'pole')])
        co = np.array([v.co for v in o.data.vertices])
        t_ = np.clip(np.hypot(co[:, 0], co[:, 1]) / R, 0, 1)
        paint(o, np.stack([t_, t_, t_, np.ones_like(t_)], 1))
        parts.append(o)
        for j in range(lobes):
            c = (j + 0.5 + 0.5) / lobes * TAU - ph
            if (j + i) % 2 == 0:
                tips.append((math.cos(c) * R * 0.97, math.sin(c) * R * 0.97, ztop - h - 0.085 * R))
    trunk = surf(tube([(0, 0, -0.2), (0, 0, 0.2), (0, 0, base + 0.3)], 0.13 * H / 2.7, nv=14, up=(0, 1, 0)), crumb('bark', '#a8602a', '#7a3d16', 14, 0.75, 0.014, 0.3))
    parts += [trunk, drift(snow_icing(), 0.20 * H / 2.7, 0.12, seed)]
    extra = []
    if lights:
        glow_ = lit('#ffb62e', 1.15)
        extra = [move(ball(glow_, '#ffffff', 0.042, 6, 8), t_) for t_ in tips]
        extra.append(move(puffy_star(glow_, '#ffffff', 0.25, 0.08), (0, 0, H + 0.12), (0, 4, 0)))
    else:
        parts.append(move(ball(snow_icing(), '#ffffff', 0.10, 8, 12), (0, 0, H - 0.02)))
    finish(parts, name, 2, res, glow=0.04, extra=extra)


def house(name):
    """A gingerbread cottage: piped seams, snow on the roof, light in the windows."""
    gb, sn = ginger(), snow_icing()
    W, D_, Hw, Hg = 0.72, 0.56, 0.80, 1.52          # half width, half depth, eaves, gable

    def gable(x, z):
        slope = (Hg - Hw) / W
        k = 1 / math.hypot(1, slope)
        roof_ = (z - (Hg - np.abs(x) * slope)) * k
        return np.maximum(np.maximum(np.abs(x) - W, -z), roof_)
    parts = []
    for sgn in (-1, 1):
        f = puffy(gable, (-W - 0.05, -0.05, W + 0.05, Hg + 0.05), 0.06, 0.055, 0.05, gb)
        parts.append(move(f, (0, sgn * D_, 0)))
        parts.append(move(block((0.11, D_ * 2, Hw), gb, r=0.03), (sgn * (W - 0.055), 0, Hw / 2)))
    # Roof slabs with a thick coat of snow that hangs over in scallops.
    ang = math.degrees(math.atan2(Hg - Hw, W))
    L = math.hypot(W, Hg - Hw) + 0.24
    for sgn in (-1, 1):
        slab = block((L, D_ * 2 + 0.34, 0.08), gb, r=0.03)
        a = np.linspace(0, 1, 40)
        q = np.linspace(0, 1, 16)
        y = (a - 0.5) * (D_ * 2 + 0.38)
        hang = 0.055 + 0.065 * np.abs(np.sin(a * PI * 5 + sgn)) + 0.03 * np.sin(a * 21 + sgn)
        rows = []
        for t in q:
            e = min(t / 0.10, 1.0)
            top = 0.10 * np.sqrt(1 - (1 - e) ** 2) * (1 - 0.25 * (1 - t))
            x = -L / 2 + (L + 0.02) * (1 - t) if sgn < 0 else L / 2 - (L + 0.02) * (1 - t) * 1
            # t = 0 is the hanging edge, t = 1 the ridge.
            s_ = L / 2 + 0.03 - (L + 0.05) * t
            z = 0.045 + top - (hang * np.exp(-t / 0.045))
            side = np.minimum(1, np.minimum(a, 1 - a) / 0.045)
            z = z - 0.10 * (1 - np.sqrt(1 - (1 - side) ** 2))
            rows.append(np.stack([np.full(40, s_), y, z + 0.012 * np.sin(y * 9 + t * 5)], 1))
        coat = surf(np.array(rows), sn, wrap=False)
        if sum(p.normal.z * p.area for p in coat.data.polygons) < 0:
            coat.data.flip_normals()
        both = [slab, coat]
        if sgn < 0:
            move(both, rot=(0, 0, 180))
        move(both, rot=(0, sgn * ang, 0))
        cx, cz = sgn * (W / 2 + 0.05), (Hg + Hw) / 2 + 0.03
        parts += move(both, (cx, 0, cz))
    parts.append(surf(tube([(0, -D_ - 0.18, Hg + 0.10), (0, 0, Hg + 0.11), (0, D_ + 0.18, Hg + 0.10)], 0.085, nv=12), sn))
    sweets = gloss('sweets', 0.16)
    for i, y in enumerate(np.linspace(-D_ - 0.08, D_ + 0.08, 6)):
        parts.append(move(ball(sweets, [ROSE, ICE, '#ffd34d', VIOLET][i % 4], 0.075, 8, 12), (0, y, Hg + 0.20)))
    # Chimney
    parts += [move(block((0.24, 0.24, 0.55), gb, r=0.03), (0.40, 0.18, 1.42)), move(block((0.32, 0.32, 0.12), sn, r=0.055), (0.40, 0.18, 1.72))]
    # Piped seams
    y0 = -D_ - 0.055
    for x in (-W, W):
        parts += beads((x, y0 + 0.02, 0.05), (x, y0 + 0.02, Hw - 0.02), 0.050, sn, 1.7)
    for sgn in (-1, 1):
        parts += beads((sgn * W * 1.02, y0 - 0.02, Hw + 0.01), (sgn * 0.05, y0 - 0.02, Hg - 0.02), 0.045, sn, 1.8)
    # Door, with a heart-red icing panel and a pearl handle
    arch = lambda w, h: lambda x, z: np.where(z < h - w, np.maximum(np.abs(x) - w, -z), np.hypot(x, z - (h - w)) - w)
    parts.append(move(puffy(arch(0.19, 0.58), (-0.22, -0.03, 0.22, 0.62), 0.035, 0.05, 0.04, glaze('door', '#e8356f', '#ff5a8f', 0.2), flat=True), (0, y0 + 0.012, 0.02)))
    arc = [(-0.21, y0 - 0.02, 0.03), (-0.21, y0 - 0.02, 0.40), (-0.15, y0 - 0.02, 0.55), (0, y0 - 0.02, 0.62), (0.15, y0 - 0.02, 0.55), (0.21, y0 - 0.02, 0.40), (0.21, y0 - 0.02, 0.03)]
    parts.append(line(arc, 0.032, sn, n=34))
    parts.append(move(ball(sweets, '#ffd34d', 0.032, 6, 9), (0.11, y0 - 0.05, 0.28)))
    glow_ = lit('#ffae26', 1.15)
    extra = []

    def window_(at, rot, r):
        """Glowing sugar pane with an icing frame and cross bars."""
        pane = puffy(lambda x, z: np.maximum(np.abs(x) - r, np.abs(z) - r), (-r - 0.03, -r - 0.03, r + 0.03, r + 0.03), 0.05, 0.012, 0.02, glow_, flat=True)
        k = r + 0.012
        fr = [line([(-k, -0.018, -k), (k, -0.018, -k)], 0.027, sn), line([(-k, -0.018, k), (k, -0.018, k)], 0.027, sn), line([(-k, -0.018, -k), (-k, -0.018, k)], 0.027, sn, up=(1, 0, 0)), line([(k, -0.018, -k), (k, -0.018, k)], 0.027, sn, up=(1, 0, 0)),
              line([(-k, -0.018, 0), (k, -0.018, 0)], 0.016, sn, nv=6), line([(0, -0.018, -k), (0, -0.018, k)], 0.016, sn, nv=6, up=(1, 0, 0)), line([(-k - 0.05, -0.035, -k - 0.02), (k + 0.05, -0.035, -k - 0.02)], 0.040, sn)]
        move([pane] + fr, at, rot)
        extra.append(pane)
        parts.extend(fr)
    for x in (-0.45, 0.45):
        window_((x, y0 + 0.004, 0.42), (0, 0, 0), 0.115)
    window_((0, y0 + 0.004, 1.02), (0, 0, 0), 0.105)
    for sgn in (-1, 1):
        for y in (-0.24, 0.24):
            window_((sgn * (W + 0.004), y, 0.44), (0, 0, sgn * 90), 0.115)
    # A path of sweets and snow heaped against the walls
    for x, y, c in ((-0.24, -0.86, ROSE), (0.24, -0.86, ICE), (-0.30, -1.06, '#ffd34d'), (0.30, -1.06, VIOLET)):
        parts.append(move(ball(sweets, c, 0.075, 8, 12), (x, y, 0.05)))
    parts.append(move(drift(sn, 0.70, 0.13, 5), k=(0.72, 0.62, 1)))
    finish(parts, name, 2, 1536, glow=0.04, extra=extra)


def gingerbread_man(name):
    def body(x, z):
        d = melt(disc_(x, z, 0, 1.30, 0.36), pill(x, z, (0, 0.62), (0, 0.84), 0.30), 0.10)
        for s_ in (-1, 1):
            d = melt(d, pill(x, z, (0, 0.88), (s_ * 0.56, 0.86 + 0.10 * s_), 0.165), 0.10)
            d = melt(d, pill(x, z, (s_ * 0.10, 0.52), (s_ * 0.28, 0.17), 0.185), 0.10)
        return d
    t = 0.10
    o = puffy(body, (-0.8, -0.1, 0.8, 1.75), 0.042, t, 0.085, ginger())
    sn = snow_icing()
    sw = gloss('sweets', 0.14)
    y = -t - 0.008
    parts = [o]
    q = np.linspace(-0.95, 0.95, 9)
    parts.append(line([(math.sin(a) * 0.19, y, 1.30 - math.cos(a) * 0.17) for a in q], 0.022, sn, n=20))
    for x in (-0.13, 0.13):
        parts.append(move(ball(sw, '#3a1a10', 0.042, 7, 10), (x, y, 1.38)))
        parts.append(move(ball(sw, '#ff8fb8', 0.050, 6, 10), (x * 1.75, y + 0.022, 1.25)))
    # A curl of icing hair, buttons, cuffs
    parts.append(line([(-0.20, y, 1.54), (-0.10, y, 1.61), (-0.03, y, 1.55), (0.05, y, 1.62), (0.12, y, 1.55), (0.20, y, 1.57)], 0.022, sn, n=30))
    for z, c in ((0.94, ROSE), (0.78, ICE), (0.62, '#ffd34d')):
        parts.append(move(ball(sw, c, 0.052, 7, 11), (0, y, z)))
    for s_ in (-1, 1):
        zz = 0.86 + 0.10 * s_ * 0.80
        parts.append(line([(s_ * (0.50 + 0.03 * (-1) ** i), y + 0.004, zz - 0.13 + i * 0.043) for i in range(7)], 0.018, sn, n=30, up=(0, 1, 0)))
        parts.append(line([(s_ * 0.235 - 0.135 + i * 0.045, y + 0.004, 0.24 + 0.03 * (-1) ** i + s_ * (i - 3) * 0.02) for i in range(7)], 0.018, sn, n=30))
    # An icing scarf
    parts.append(line([(-0.24, y - 0.01, 1.03), (-0.08, y - 0.03, 0.985), (0.10, y - 0.03, 0.985), (0.24, y - 0.01, 1.04)], 0.055, gloss('scarf', 0.4), '#2f8bff', n=18))
    parts.append(line([(0.12, y - 0.02, 0.98), (0.19, y - 0.03, 0.86), (0.17, y - 0.015, 0.72)], 0.05, gloss('scarf', 0.4), '#2f8bff', n=12))
    move(parts, (0, 0.10, 0.0), (-10, 0, 0))
    move(parts, rot=(0, 5, 0), k=1.05)
    parts.append(drift(sn, 0.26, 0.13, 8, (1.5, 0.9, 1)))
    finish(parts, name, 2, 1024, glow=0.03)


def snowflake(name):
    """An iced snowflake biscuit standing in a drift."""
    def flake(x, z):
        d = disc_(x, z, 0, 0, 0.20)
        for i in range(6):
            a = i * PI / 3 + PI / 6
            c, s_ = math.cos(a), math.sin(a)
            d = np.minimum(d, pill(x, z, (0, 0), (c * 0.80, s_ * 0.80), 0.085))
            for q, L in ((0.42, 0.24), (0.64, 0.17)):
                for w in (-1, 1):
                    b = a + w * PI / 3.2
                    d = np.minimum(d, pill(x, z, (c * q, s_ * q), (c * q + math.cos(b) * L, s_ * q + math.sin(b) * L), 0.070))
        return d
    base = puffy(flake, (-1, -1, 1, 1), 0.036, 0.085, 0.06, ginger())
    ice = puffy(lambda x, z: flake(x, z) + 0.026, (-1, -1, 1, 1), 0.036, 0.05, 0.035, glaze('blue', '#6cc4ff', '#9adcff', 0.16), flat=True)
    move(ice, (0, -0.070, 0))
    sn, sw = snow_icing(), gloss('pearl', 0.12)
    parts = [base, ice]
    for i in range(6):
        a = i * PI / 3 + PI / 6
        c, s_ = math.cos(a), math.sin(a)
        parts.append(line([(c * 0.12, -0.125, s_ * 0.12), (c * 0.76, -0.125, s_ * 0.76)], 0.017, sn, nv=6, n=7))
        for q, L in ((0.42, 0.22), (0.64, 0.15)):
            for w in (-1, 1):
                b = a + w * PI / 3.2
                parts.append(line([(c * q, -0.122, s_ * q), (c * q + math.cos(b) * L, -0.122, s_ * q + math.sin(b) * L)], 0.013, sn, nv=5, n=4))
        parts.append(move(ball(sw, '#eef2ff', 0.036, 6, 9), (c * 0.81, -0.125, s_ * 0.81)))
    parts.append(move(ball(sw, ROSE, 0.075, 8, 12), (0, -0.13, 0)))
    move(parts, (0, 0.06, 0.78), (-12, 0, 0))
    move(parts, rot=(0, 9, 0))
    parts.append(drift(sn, 0.26, 0.15, 9, (1.4, 0.9, 1)))
    finish(parts, name, 2, 1024, glow=0.04)


def rock_candy(name, colors, seed, tall):
    """Sugar crystals grown into a cluster."""
    m = crystal()
    g = np.random.default_rng(seed)
    parts = []
    spots = [(0, 0, 1.0, 0.0)] + [(0.24, i / 5 * TAU + 0.3, g.uniform(0.58, 0.82), 15) for i in range(5)] + [(0.42, i / 6 * TAU, g.uniform(0.30, 0.52), 30) for i in range(6)]
    for i, (d, a, k, tilt) in enumerate(spots):
        r, h = (0.105 + 0.10 * k) * g.uniform(0.9, 1.1), tall * k
        ang = np.arange(6) / 6 * TAU + g.uniform(0, 1)
        off = g.uniform(-0.25, 0.25, 2) * r
        rows = [np.stack([np.cos(ang) * r * q, np.sin(ang) * r * q, np.full(6, z)], 1) for q, z in ((0.80, -0.2), (0.96, h * 0.3), (1.0, h * 0.78))]
        rows[-1][:, 2] += 0.10 * r * np.cos(ang - 1) * 3
        rows.append(np.stack([np.cos(ang) * r * 0.12 + off[0], np.sin(ang) * r * 0.12 + off[1], np.full(6, h * 0.78 + r * 1.5)], 1))
        rows.append(np.repeat(np.array([[off[0], off[1], h * 0.78 + r * 1.62]]), 6, 0))
        o = surf(np.array(rows), m, colors[i % len(colors)])
        o.data.polygons.foreach_set('use_smooth', [False] * len(o.data.polygons))
        move(o, (math.cos(a) * d, math.sin(a) * d, 0), (0, tilt * g.uniform(0.8, 1.2), math.degrees(a)))
        parts.append(o)
    parts.append(drift(snow_icing(), 0.42, 0.14, seed))
    finish(parts, name, 2, 1024, glow=0.22)


def snowman(name):
    """Three scoops of ice cream in a waffle hat."""
    def cream(n, p):
        o = n.obj()
        f = n.noise(o, 4, 5, 0.6)
        n.put(p.inputs['Base Color'], n.mix(n.range(f, 0.32, 0.68), '#e3e3ff', '#ffffff'))
        n.put(p.inputs['Roughness'], n.range(n.noise(o, 60, 3), 0.35, 0.65, 0.34, 0.7))
        n.put(p.inputs['Normal'], n.bump(n.math('ADD', n.noise(o, 12, 6, 0.65), n.math('MULTIPLY', n.noise(o, 70, 2), 0.25)), 0.022))
    m = material('scoops', cream)
    sw = gloss('sweets', 0.14)
    parts = [move(scoop(m, '#ffffff', 0.62, 2), (0, 0, 0.50)), move(scoop(m, '#ffffff', 0.46, 5), (0.01, 0, 1.25)), move(scoop(m, '#ffffff', 0.35, 9), (0, 0, 1.84))]
    for z, y in ((0.52, -0.65), (0.78, -0.58), (1.20, -0.485), (1.42, -0.44)):
        parts.append(move(ball(sw, '#4a1f10', 0.055, 7, 11), (0, y, z)))
    for x in (-0.12, 0.12):
        parts.append(move(ball(sw, '#2a120a', 0.040, 7, 10), (x, -0.325, 1.94)))
        parts.append(move(ball(sw, '#ff9cc4', 0.052, 6, 10), (x * 1.75, -0.30, 1.82)))
    parts.append(line([(math.sin(a) * 0.13, -0.345 + 0.02 * abs(math.sin(a)), 1.80 - math.cos(a) * 0.075) for a in np.linspace(-1.1, 1.1, 7)], 0.014, sw, '#2a120a', nv=6, n=14))
    nose = surf(tube([(0, -0.31, 1.88), (0, -0.44, 1.875), (0.01, -0.62, 1.855)], [0.052, 0.036, 0.008], nv=10), crumb('carrot', '#ff8a1f', '#ec6a10', 20, 0.45, 0.006, 0.1))
    parts.append(nose)

    def knit(n, p):
        u, v = _param(n)
        t = n.math('FRACT', n.math('MULTIPLY', u, 3.4))
        k = n.math('MULTIPLY', n.range(t, 0.0, 0.05), n.range(t, 0.5, 0.45))
        n.put(p.inputs['Base Color'], n.mix(k, '#ff4d8d', '#ffe0ee'))
        n.put(p.inputs['Roughness'], 0.5)
        n.put(p.inputs['Normal'], n.bump(n.noise(n.obj(), 40, 2), 0.004))
    kn = material('scarf', knit)
    a = np.linspace(0, TAU, 40)
    ring_ = tube(np.stack([np.cos(a) * 0.36, np.sin(a) * 0.36, 1.575 + 0.02 * np.sin(a * 2)], 1), 0.095, nv=12, round_ends=(False, False))
    parts.append(surf(ring_, kn))
    parts.append(line([(0.16, -0.38, 1.56), (0.24, -0.50, 1.40), (0.26, -0.52, 1.18), (0.30, -0.52, 1.02)], 0.085, kn, n=16, up=(0, 1, 0)))
    hat = cone(0.29, 0.66, cone_wafer(across=6, along=9), nv=40, lip=False)
    move(hat, (0, 0, 0.66), (180, 0, 0))
    hat = [hat, move(ball(sw, ROSE, 0.075, 8, 12), (0, 0, 0.68))]
    parts += move(hat, (0.03, 0.02, 2.10), (4, 9, 0))
    # Biscuit-stick arms
    ch = gloss('arm', 0.3)
    parts.append(line([(-0.38, -0.05, 1.32), (-0.66, -0.10, 1.48), (-0.86, -0.12, 1.72)], 0.034, ch, '#6b3014', n=12))
    parts.append(line([(0.38, -0.05, 1.32), (0.68, -0.10, 1.38), (0.92, -0.14, 1.32)], 0.034, ch, '#6b3014', n=12))
    parts.append(drift(snow_icing(), 0.40, 0.12, 4))
    finish(parts, name, 2, 1280, glow=0.05)


def lamp(name):
    """A candy-cane post with a glowing sugar globe."""
    H = 2.05
    pole = surf(tube([(0, 0, z) for z in np.linspace(-0.25, H, 40)], 0.075, nv=16, up=(0, 1, 0)), rope_candy('pole', ['#2f8bff', '#f4f6ff', '#8ec9ff', '#f4f6ff'], 1.9, groove=0.008), uv=[(0, 47, 4)])
    sn = snow_icing()
    gold = material('gold', lambda n, p: n.put(p.inputs['Normal'], n.bump(n.noise(n.obj(), 8, 2), 0.006)), Base_Color='#ffc85a', Metallic=0.9, Roughness=0.24)
    cup = surf(revolve([(0, H - 0.03), (0.13, H - 0.02), (0.20, H + 0.05), (0.235, H + 0.13), (0.215, H + 0.14), (0.17, H + 0.08), (0, H + 0.06)], 28), gold)
    z = H + 0.33
    cap = surf(revolve([(0, z + 0.36), (0.05, z + 0.35), (0.13, z + 0.30), (0.24, z + 0.21), (0.285, z + 0.15), (0.27, z + 0.12), (0.16, z + 0.15), (0, z + 0.17)], 28), sn)
    parts = [pole, cup, cap]
    a = np.linspace(0, TAU, 5)[:-1] + PI / 4
    for c in a:
        parts.append(line([(math.cos(c) * 0.22, math.sin(c) * 0.22, H + 0.10), (math.cos(c) * 0.295, math.sin(c) * 0.295, z), (math.cos(c) * 0.24, math.sin(c) * 0.24, z + 0.17)], 0.016, gold, nv=6, n=9, up=(-math.sin(c), math.cos(c), 0)))
    parts += move(ribbon_bow(ROSE), (0, -0.10, H - 0.22), k=0.52)
    parts.append(drift(sn, 0.15, 0.13, 3))
    globe_ = move(ball(lit('#ffbe45', 1.15), '#ffffff', 0.235, 14, 22), (0, 0, z))
    parts = move(parts, rot=(0, 3, 0))
    move(globe_, rot=(0, 3, 0))
    finish(parts, name, 2, 1024, glow=0.04, extra=[globe_])


def snow_globe(name):
    """A glass ball with a tiny snowy wood and cottage inside."""
    R, zc = 0.72, 1.02
    stand = surf(revolve([(0, 0), (0.62, 0), (0.70, 0.04), (0.71, 0.12), (0.655, 0.20), (0.60, 0.30), (0.585, 0.38), (0.55, 0.43), (0.30, 0.45), (0, 0.45)], 56), glaze('stand', '#5a35c4', '#7a52e6', 0.16), uv=[(0, 2, 'pole'), (2, 7, 2), (7, 9, 'endpole')])
    sn = snow_icing()
    parts = [stand]
    parts += [move(ball(gloss('stud', 0.14), [ROSE, '#ffd34d', ICE, '#f4f6ff'][i % 4], 0.055, 7, 11), (math.cos(a) * 0.645, math.sin(a) * 0.645, 0.235)) for i, a in enumerate(np.arange(14) / 14 * TAU)]
    s = np.linspace(0, 1, 9)
    r = math.sqrt(R * R - (0.62 - zc) ** 2) * 0.985
    P = revolve(np.stack([s * r, 0.62 + 0.10 * (1 - s ** 2) + 0.0 * s], 1), 36)
    P[1:-1, :, 2] += fbm(P[1:-1] * 3, 2) * 0.04
    parts.append(surf(P, sn, uv=[(0, 8, 'pole')]))

    def tree(at, h):
        out = []
        for i in range(4):
            k = 1 - i / 4.6
            prof = [(0, h * (0.42 + 0.21 * i)), (h * 0.17 * k, h * (0.26 + 0.2 * i)), (h * 0.33 * k, h * (0.10 + 0.2 * i)), (h * 0.28 * k, h * (0.08 + 0.2 * i)), (0, h * (0.14 + 0.2 * i))]
            out.append(surf(revolve(prof, 16), powder('tiny', 0.5, 20, 0.16, 0.01), '#1fae9c'))
        out.append(move(ball(sn, '#ffffff', h * 0.07, 6, 9), (0, 0, h * 1.06)))
        return move(out, at)
    parts += tree((-0.24, 0.10, 0.68), 0.66) + tree((0.02, 0.28, 0.68), 0.50) + tree((-0.40, -0.14, 0.64), 0.34)
    gb = ginger()
    w = 0.17
    parts.append(move(block((w * 2, 0.30, 0.24), gb, r=0.02), (0.26, 0.0, 0.80)))
    gab = puffy(lambda x, z: np.maximum(np.maximum(np.abs(x) - w, -z), (z - (0.18 - np.abs(x) * 1.0)) * 0.7071), (-0.2, -0.03, 0.2, 0.22), 0.03, 0.15, 0.02, gb)
    parts.append(move(gab, (0.26, 0.0, 0.91)))
    for sgn in (-1, 1):
        parts.append(move(block((0.30, 0.38, 0.055), sn, r=0.025), (0.26 + sgn * 0.105, 0, 1.03), (0, sgn * 45, 0)))
    pane = lit('#ffae26', 1.15)
    extra = [move(puffy(lambda x, z: np.maximum(np.abs(x) - 0.045, np.abs(z) - 0.05), (-0.07, -0.08, 0.07, 0.08), 0.03, 0.01, 0.01, pane, flat=True), (0.26 + x, -0.155, 0.81)) for x in (-0.075, 0.075)]
    # Falling flakes
    g = np.random.default_rng(3)
    for _ in range(46):
        d = g.normal(size=3)
        d = d / np.linalg.norm(d) * R * g.uniform(0.35, 0.90)
        if d[2] > -0.15:
            parts.append(move(ball(sn, '#ffffff', g.uniform(0.012, 0.02), 4, 6), (d[0], d[1], zc + d[2])))
    a = np.linspace(0, PI * 0.80, 22)
    glass = material('glass', Base_Color='#dfeaff', Roughness=0.03, Alpha=0.16)
    glass.surface_render_method = 'BLENDED'
    shell = surf(revolve(np.stack([np.sin(a) * R * (np.sin(a) > 1e-6), zc + np.cos(a) * R], 1), 48), glass)
    finish(parts, name, 2, 1280, glow=0.05, cull=False, extra=extra + [shell])


def macarons(name):
    parts = move(macaron('#5c7dff', '#f0e4ff', 2), (-0.18, 0.05, 0), (0, 0, 10))
    parts += move(macaron('#9a6bff', '#ffe3f2', 6), (-0.14, 0.07, 0.555), (2, -4, 90))
    parts += move(macaron('#7fd0ff', '#f0e4ff', 4), (0.42, -0.20, 0.42), (0, 62, -20))
    sn = snow_icing()
    s = np.linspace(0, PI / 2, 12)
    top = along_profile(np.stack([np.sin(s) ** 0.8 * 0.47, 0.075 + 0.175 * np.cos(s) ** 0.75], 1))
    cap = drip_cap(0.30, top, 7, 0.16, 4, sn, thick=0.05)
    parts.append(move(cap, (-0.14, 0.07, 0.555 + 0.292 + 0.045), (2, -4, 0)))
    parts += sprinkle_on([cap], 12, gloss('sugar', 0.2), [ICE, '#ffffff', ROSE], 2, zmin=0.9, L=0.09, r=0.018, gap=0.1, pearls=0.5)
    finish(parts, name, 2, 1024, glow=0.05)


def mochi(name):
    m = powder('mochi', 0.75, 34, 0.12, 0.006)
    parts = []
    for tint, at, r, e in (('#ffc2dc', (-0.36, 0.08, 0.27), 0.38, 0), ('#c9f0ee', (0.36, 0.16, 0.25), 0.35, 40), ('#d9c6ff', (0.04, -0.36, 0.22), 0.31, 80)):
        s = np.linspace(0, PI, 23)
        prof = np.stack([np.abs(np.sin(s)) ** 0.75 * r, np.sign(np.cos(s)) * np.abs(np.cos(s)) ** 0.8 * r * 0.72], 1)
        prof[0, 0] = prof[-1, 0] = 0
        P = revolve(prof, 36)
        P[1:-1] += (fbm(P[1:-1] * 1.2 + e, 2) * 0.012)[..., None]
        parts.append(move(surf(P, m, tint, uv=[(0, 11, 'pole'), (11, 22, 'endpole')]), at, (0, 0, e)))
    finish(parts, name, 2, 640, glow=0.08)


def blueberries(name):
    """Sugared blueberries with a mint leaf."""
    def skin(n, p):
        o, c = n.obj(), _tint(n)
        f = n.noise(o, 5, 4)
        bloom = n.range(f, 0.38, 0.68)
        gr = n.voronoi(o, 46)
        sugar = n.math('MULTIPLY', n.range(gr, 0.42, 0.2, smooth=True), n.range(n.sep(n.voronoi(o, 46, out='Color'), 0), 0.55, 0.65))
        col = n.mix(bloom, c, n.mix(0.30, c, '#dfe4ff'))
        n.put(p.inputs['Base Color'], n.mix(n.math('MULTIPLY', sugar, 0.8), col, '#ffffff'))
        n.put(p.inputs['Roughness'], n.range(sugar, 0, 1, 0.42, 0.16))
        n.put(p.inputs['Normal'], n.bump(sugar, 0.012))
    m = material('berry', skin)
    parts = []
    for tint, at, r, e in (('#2f3fc0', (-0.34, 0.08, 0.31), 0.34, (24, -14, 0)), ('#4a38c8', (0.34, 0.14, 0.29), 0.32, (34, 30, 0)), ('#3a4ad8', (0.02, -0.38, 0.26), 0.29, (60, 0, 20)), ('#3040b8', (0.02, 0.06, 0.76), 0.28, (-10, 12, 0))):
        s = np.linspace(0, PI, 26)
        nv = 40
        P = revolve(np.stack([np.sin(s) * r * (np.sin(s) > 1e-6), np.cos(s) * r * 0.92], 1), nv)
        a = np.arange(nv) / nv * TAU
        crown = 0.5 + 0.5 * np.cos(a * 5)
        for i, q in enumerate(s):
            P[i, :, 2] += r * (0.16 * np.exp(-((q - 0.42) / 0.10) ** 2) * (0.3 + crown) - 0.30 * np.exp(-(q / 0.27) ** 4))
        P[0] = P[0].mean(0)
        parts.append(move(surf(P, m, tint, uv=[(0, 12, 'pole'), (12, 25, 'endpole')]), at, e))

    def leaf(n, p):
        n.put(p.inputs['Base Color'], n.mix(n.noise(n.obj(), 6, 3), '#25a98a', '#7fe0b8'))
        n.put(p.inputs['Roughness'], 0.45)
    lf = material('leaf', leaf)
    b = np.arange(12) / 12 * TAU
    for e in (20, 75):
        rows = [np.stack([np.full(12, q * 0.46), np.cos(b) * 0.13 * math.sin(q * PI) ** 0.8, np.sin(b) * 0.014 * math.sin(q * PI) + 0.10 * math.sin(q * 2.6) + np.abs(np.cos(b)) * 0.035 * math.sin(q * PI)], 1) for q in np.linspace(0, 1, 14)]
        parts.append(move(surf(np.array(rows), lf), (0.10, -0.02, 0.98), (0, 0, -e)))
    finish(parts, name, 2, 768, glow=0.06)


PROPS = {
    'house': lambda w: house('house'), 'snow_globe': lambda w: snow_globe('snow_globe'), 'snowman': lambda w: snowman('snowman'),
    'fir_big': lambda w: fir('fir_big', 2.75, 5, True, 2, 1280), 'fir_small': lambda w: fir('fir_small', 1.75, 4, False, 5, 1024),
    'ice_pop': lambda w: ice_pop('ice_pop'), 'rocket_pop': lambda w: rocket_pop('rocket_pop'), 'lamp': lambda w: lamp('lamp'),
    'gingerbread_man': lambda w: gingerbread_man('gingerbread_man'), 'snowflake': lambda w: snowflake('snowflake'),
    'rock_blue': lambda w: rock_candy('rock_blue', [ICE, '#2f8bff', '#8fe6ff'], 3, 1.45), 'rock_pink': lambda w: rock_candy('rock_pink', [ROSE, VIOLET, '#ff9cd0'], 8, 1.1),
    'macarons': lambda w: macarons('macarons'), 'mochi': lambda w: mochi('mochi'), 'blueberries': lambda w: blueberries('blueberries'),
}

LIGHT = dict(key='#eef3ff', sun=3.4, sky='#a9b2ee', horizon='#e8dcf8', sky_strength=0.68)


# ── The table: icing drifts ─────────────────────────────────────────────────

def drifts(X, Y, g):
    """Wind-blown royal icing: long soft waves with a crisp lee side, and fine ripples between them."""
    f = lambda sx, sy, z, o: coarse(X, Y, 8, lambda x, y: fbm(np.stack([x * sx, y * sy, x * 0 + z], -1), o))
    warp_ = f(0.16, 0.16, 1, 3)
    t = (X * 0.34 + Y * 0.94) * 0.42 + warp_ * 1.5
    s = t % 1
    amp = 0.5 + 0.5 * f(0.22, 0.22, 7, 2)
    wave = np.where(s < 0.76, smooth(0, 0.76, s), 1 - smooth(0.76, 1.0, s))
    H = 0.17 * wave * np.clip(amp, 0.15, 1.1)
    t2 = (X * -0.25 + Y * 0.97) * 1.9 + warp_ * 5 + f(0.5, 0.5, 3, 3) * 1.2
    r2 = np.abs(np.sin(t2 * PI)) ** 1.4
    calm = np.clip(0.5 + 0.8 * f(0.3, 0.3, 12, 2), 0, 1)
    H = H + 0.020 * r2 * calm + 0.022 * f(1.1, 1.1, 4, 3)
    C = np.clip(wave * 1.3 - 0.55 + 0.5 * f(0.4, 0.4, 20, 3), -1, 1)
    return np.maximum(H, 0).astype(np.float32), C.astype(np.float32), []


GROUND = dict(base='#f1f1fc', deep='#b3b8f0', pale='#ffffff', cream='#fbf8ff', bits=['#5fc8ff', '#ffffff', '#9a7bff', '#ff8fc4', '#dfe6ff'], pearls='#eef1ff', count=1000, seed=33, crisp=1.2, steep=1.0,
              haze='#e6d4ff', relief=drifts, rough=0.42, spiral=0.10, glow=0.05, quality=80)


# ── What stands where ───────────────────────────────────────────────────────

FOOT = dict(house=112, snow_globe=74, snowman=70, fir_big=86, fir_small=58, ice_pop=52, rocket_pop=46, lamp=36, gingerbread_man=66, snowflake=76, rock_blue=66, rock_pink=62, macarons=84, mochi=74, blueberries=66)

CLUSTERS = {
    'cottage': [('house', 0, 0, 14, 1.15), ('fir_big', -185, -45, 0, 1.1), ('gingerbread_man', 195, 85, -10, 0.95), ('lamp', 150, -70, 0, 1.15), ('fir_small', -160, 85, 40, 0.8)],
    'wood': [('fir_big', 0, 0, 20, 1.25), ('fir_small', 140, 40, 0, 1.15), ('fir_small', -130, 30, 70, 0.95), ('snowman', 60, 125, -6, 0.75), ('blueberries', -60, 120, 0, 0.7)],
    'pops_ice': [('ice_pop', 0, 0, -8, 1.2), ('rocket_pop', 125, -45, 10, 1.2), ('rock_pink', 120, 80, 0, 0.85), ('mochi', -40, 115, 0, 0.75), ('rock_blue', -130, 25, 0, 0.9)],
    'globe': [('snow_globe', 0, 0, 0, 1.2), ('lamp', -125, -40, 0, 1.1), ('snowflake', 165, 10, -12, 0.95), ('macarons', 70, 130, 0, 0.75)],
    'party': [('snowman', 0, 0, 8, 1.15), ('gingerbread_man', -150, 25, 14, 1.0), ('ice_pop', 125, -60, 8, 1.1), ('blueberries', 110, 80, 0, 0.8)],
    'crystal': [('rock_blue', 0, 0, 0, 1.25), ('rock_pink', 125, 45, 50, 1.0), ('snowflake', -150, 10, 14, 1.0), ('mochi', 20, 125, 60, 0.7)],
    'lane': [('lamp', 0, 0, 0, 1.2), ('fir_small', 100, -30, 0, 1.1), ('macarons', 95, 85, 30, 0.85), ('rocket_pop', -95, -10, -8, 1.05)],
    'low_mochi': [('mochi', 0, 0, 0, 0.75), ('blueberries', 115, 10, 0, 0.62)],
    'low_rock': [('blueberries', 0, 0, 50, 0.7), ('macarons', -120, 10, 160, 0.6)],
    'low_mac': [('macarons', 0, 0, 0, 0.68), ('mochi', 120, 15, 120, 0.6)],
}

SETS = {
    13: [('cottage', 'back', 0.72, 120, 1, 0), ('wood', 'back', 0.10, 205, 1, 0), ('pops_ice', 'back', 0.42, 200, 1, 1), ('globe', 'back', 0.99, 180, 1, 0), ('party', 'left', 0.2, 240, 1, 1), ('lane', 'right', 0.3, 200, 1, 0), ('crystal', 'back', 0.27, 470, 1.2, 0),
         ('low_mochi', 'inside', (260, 480), 0, 1.1, 0), ('low_rock', 'inside', (1190, 390), 0, 1.0, 1), ('low_mac', 'front', 0.5, 160, 1, 0)],
    14: [('party', 'back', 0.07, 195, 1, 0), ('cottage', 'back', 0.42, 230, 1, 1), ('globe', 'back', 0.76, 200, 1, 0), ('wood', 'back', 1.0, 260, 1, 1), ('crystal', 'left', 0.3, 230, 1, 1), ('pops_ice', 'right', 0.35, 230, 1, 0), ('lane', 'back', 0.60, 470, 1.2, 0),
         ('low_rock', 'front', 0.05, 165, 1, 0), ('low_mochi', 'front', 0.94, 165, 1, 1)],
    15: [('wood', 'back', 0.06, 195, 1, 1), ('pops_ice', 'back', 0.36, 190, 1.05, 0), ('cottage', 'back', 0.70, 225, 1, 0), ('party', 'back', 1.0, 220, 1, 1), ('globe', 'left', 0.3, 240, 1, 1), ('crystal', 'right', 0.3, 230, 1, 0), ('lane', 'back', 0.20, 470, 1.25, 1),
         ('low_mac', 'front', 0.05, 165, 1, 1), ('low_rock', 'front', 0.95, 165, 1, 0)],
    16: [('globe', 'back', 0.06, 190, 1, 1), ('cottage', 'back', 0.40, 220, 1, 0), ('crystal', 'back', 0.72, 185, 1, 0), ('wood', 'back', 1.0, 210, 1.05, 0), ('lane', 'left', 0.3, 200, 1, 1), ('party', 'right', 0.4, 230, 1, 0), ('pops_ice', 'back', 0.58, 480, 1.25, 1),
         ('low_mochi', 'front', 0.05, 165, 1, 0), ('low_mac', 'front', 0.94, 165, 1, 1)],
    17: [('cottage', 'back', 0.10, 225, 1, 0), ('crystal', 'back', 0.42, 190, 1, 1), ('party', 'back', 0.70, 200, 1, 0), ('pops_ice', 'back', 0.98, 200, 1.05, 0), ('wood', 'left', 0.3, 245, 1, 1), ('globe', 'right', 0.35, 235, 1, 0), ('lane', 'back', 0.55, 470, 1.3, 0),
         ('low_rock', 'front', 0.04, 165, 1, 1), ('low_mochi', 'front', 0.95, 165, 1, 0)],
    18: [('pops_ice', 'back', 0.05, 190, 1.05, 1), ('globe', 'back', 0.34, 200, 1, 0), ('wood', 'back', 0.62, 205, 1.05, 0), ('cottage', 'back', 0.95, 235, 1, 1), ('crystal', 'left', 0.3, 230, 1, 0), ('party', 'right', 0.35, 235, 1, 1), ('lane', 'back', 0.48, 480, 1.3, 1), ('cottage', 'back', 0.18, 520, 1.15, 0),
         ('low_mac', 'front', 0.06, 160, 1, 0), ('low_rock', 'front', 0.94, 160, 1, 1)],
}

SKYLINE = [('fir_big', -480, -740, 0, 1.5), ('house', -260, -920, 24, 1.3), ('fir_big', -30, -1010, 40, 1.7), ('fir_small', 110, -960, 0, 1.6), ('lamp', 250, -900, 0, 1.6), ('rocket_pop', 440, -1000, -6, 1.6), ('fir_big', 640, -1010, 80, 1.6),
           ('house', 880, -980, -14, 1.35), ('fir_small', 1060, -900, 0, 1.6), ('ice_pop', 1220, -880, -10, 1.6), ('fir_big', 1430, -700, 0, 1.6), ('rock_blue', 1560, -470, 0, 1.6), ('fir_small', 1620, -220, 0, 1.5), ('snowman', 1620, 90, -30, 1.3),
           ('fir_big', -700, -420, 0, 1.5), ('rock_pink', -720, -140, 0, 1.5), ('fir_small', -760, 120, 30, 1.6), ('snow_globe', -650, 380, 20, 1.2)]
