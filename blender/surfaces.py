"""The shared tiling surfaces: turf, candy cane, cake, frosting and every hazard.

    tools/blend blender/surfaces.py [--draft] [name ...]      e.g. turf_0 cake_0, or world0, or all
    ... --check name ...                                       render 2 x 2 tiles to look for seams

Everything is painted as a height field plus colour on a torus (periodic noise by FFT, strokes and
dents that wrap round), so every map is seamless by construction. Sizes below are board units.

Writes build/textures/<name>_*.png and public/textures/surfaces/<name>_{color,normal,orm}.webp plus
materials.json. `uv` on course meshes is in Blender units (100 board units) for the tiling surfaces
and already normalised for the shaped ones; either way: texture coordinate = uv * repeat.
"""
import os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

OUT = os.path.join(ROOT, 'public', 'textures', 'surfaces')

# The side of the cake from the top (0) to the table: (from, to, kind). course.py shapes the mesh to match.
CAKE_H = 166.0
LAYERS = [(0, 47, 'sponge'), (47, 56, 'cream'), (56, 62.5, 'jam'), (62.5, 106, 'sponge'),
          (106, 115, 'cream'), (115, 121.5, 'jam'), (121.5, 166, 'sponge')]

W = [
    dict(turf=('#1c9444', '#3ec45f', '#a4e874'), rail=('#e3163f', '#fff3e2'), sponge=('#fbdb82', '#fff2c0', '#d9983f'),
         cream=('#fff1da', '#ffe3c4'), jam=('#c4102f', '#6d0317'), frosting=('#ff80b4', '#ffa6cb', '#ef5c99'),
         drink=('#1290dd', '#36b9f4', '#0a63b4')),
    dict(turf=('#36a98a', '#62cfae', '#a9efd4'), rail=('#56260e', '#b0693a'), sponge=('#6e3a1a', '#99603a', '#3c1a08'),
         cream=('#fff0dc', '#ffe2c4'), jam=('#c86a1c', '#7d3604'), frosting=('#5e2b10', '#834620', '#431b08'),
         drink=('#7c3d1b', '#c47c46', '#57260e')),
    dict(turf=('#9ab2ef', '#bccffc', '#ebf1ff'), rail=('#22b2ea', '#f6fbff'), sponge=('#8f86d8', '#b9b0f0', '#5546a6'),
         cream=('#fffaf2', '#efe9ff'), jam=('#5a2aa8', '#2b0f63'), frosting=('#f4f2ff', '#ffffff', '#d9d6fb'),
         drink=('#8b1fae', '#b84ade', '#560a78')),
]


# ── Periodic fields ─────────────────────────────────────────────────────────

class Field:
    """N x N maps of a tile `size` board units wide; rows go up (v), columns right (u)."""

    def __init__(self, N, size, seed):
        self.N, self.size, self.px = N, size, N / size
        self.r = np.random.default_rng(seed)
        f = np.fft.fftfreq(N) * N
        self.K = np.sqrt(f[:, None] ** 2 + np.fft.rfftfreq(N)[None, :] ** 2 * N * N).astype(np.float32)
        self.fx, self.fy = (np.fft.rfftfreq(N) * N)[None, :], f[:, None]

    def grid(self):
        a = (np.arange(self.N, dtype=np.float32) + 0.5) / self.px
        return np.meshgrid(a, a)

    def noise(self, wave, octaves=4, gain=0.5, stretch=(1, 1)):
        """Smooth noise, about -1..1, with features `wave` units across. stretch: per-axis length factor."""
        spec = np.fft.rfft2(self.r.standard_normal((self.N, self.N)).astype(np.float32))
        K = np.sqrt((self.fx * stretch[0]) ** 2 + (self.fy * stretch[1]) ** 2)
        k0 = self.size / wave
        filt = np.zeros_like(K)
        for o in range(octaves):
            k = k0 * 2 ** o
            filt += gain ** o * np.exp(-((K - k) / (0.45 * k + 0.4)) ** 2) / k
        filt[0, 0] = 0
        a = np.fft.irfft2(spec * filt, s=(self.N, self.N))
        return (a / (2.2 * a.std())).astype(np.float32)

    def blur(self, a, sigma):
        """Gaussian, sigma in units."""
        g = np.exp(-2 * (np.pi * self.K * sigma / self.size) ** 2)
        return np.fft.irfft2(np.fft.rfft2(a) * g, s=a.shape).astype(np.float32)

    def line(self, wave, octaves=3, gain=0.5):
        """Periodic noise along u only, about -1..1."""
        n = np.arange(self.N) / self.N * 2 * np.pi
        k0 = max(1, self.size / wave)
        a = np.zeros(self.N)
        for o in range(octaves):
            for _ in range(4):
                k = max(1, round(k0 * 2 ** o * self.r.uniform(0.7, 1.4)))
                a += gain ** o * np.sin(n * k + self.r.uniform(0, 6.28))
        return (a / (2 * a.std())).astype(np.float32)

    def dabs(self, count, radius, fn, target, power=2.0, squash=0.35, op=np.minimum, where=None):
        """Stamp small round marks. radius: (min, max), power-law. fn(rho) -> height / r, for rho < 1."""
        N, r = self.N, self.r
        rad = radius[0] * (radius[1] / radius[0]) ** (r.random(count) ** power)
        for R in rad:
            x, y = r.random(2) * N
            if where is not None and not where[int(y), int(x)]:
                continue
            k, a = 1 + r.uniform(-squash, squash), r.uniform(0, 3.14)
            R_ = R * self.px
            m = int(R_ * max(k, 1 / k)) + 2
            ys, xs = np.arange(int(y) - m, int(y) + m + 1), np.arange(int(x) - m, int(x) + m + 1)
            dx, dy = np.meshgrid(xs - x, ys - y)
            u = (dx * math.cos(a) + dy * math.sin(a)) * k / R_
            v = (-dx * math.sin(a) + dy * math.cos(a)) / k / R_
            rho = np.sqrt(u * u + v * v)
            ix = np.ix_(ys % N, xs % N)
            h = np.where(rho < 1, fn(np.minimum(rho, 1), u, v) * R, target[1] if isinstance(target, tuple) else 0)
            t = target[0] if isinstance(target, tuple) else target
            t[ix] = np.where(rho < 1, op(t[ix], h), t[ix])

    def warp(self, a, amp, wave):
        """Push a map about by noise, so round marks turn irregular. amp, wave in units."""
        n = np.arange(self.N, dtype=np.float32)
        X, Y = np.meshgrid(n, n)
        x, y = (X + self.noise(wave, 3) * amp * self.px) % self.N, (Y + self.noise(wave, 3) * amp * self.px) % self.N
        i, j = x.astype(int) % self.N, y.astype(int) % self.N
        u, v = x - np.floor(x), y - np.floor(y)
        i2, j2 = (i + 1) % self.N, (j + 1) % self.N
        return (a[j, i] * (1 - u) + a[j, i2] * u) * (1 - v) + (a[j2, i] * (1 - u) + a[j2, i2] * u) * v

    def strokes(self, root, ang, length, width, bend, paint, batch=1500):
        """Paint curved strokes in order, later ones on top.
        paint(i, t, w, ix): t 0..1 along, w -1..1 across, ix the flat pixel indices."""
        N, px = self.N, self.px
        for a in range(0, len(root), batch):
            i = np.arange(a, min(a + batch, len(root)))
            T = int(length[i].max() * px * 1.25) + 2
            S = int(width[i].max() * px * 1.4) + 2
            t = np.linspace(0, 1, T, dtype=np.float32)[None, :, None]
            w = np.linspace(-1, 1, S, dtype=np.float32)[None, None, :]
            L, B, A = (q[i][:, None, None].astype(np.float32) for q in (length, bend, ang))
            th = A + B * (t - 0.5)
            # Integrate the bend: position along an arc.
            x = np.cumsum(np.cos(th), 1) * L / T
            y = np.cumsum(np.sin(th), 1) * L / T
            wd = width[i][:, None, None].astype(np.float32) / 2 * w
            X = ((root[i, 0][:, None, None] + x - np.sin(th) * wd) * px).astype(np.int64) % N
            Y = ((root[i, 1][:, None, None] + y + np.cos(th) * wd) * px).astype(np.int64) % N
            paint(i, np.broadcast_to(t, X.shape), np.broadcast_to(w, X.shape), Y * N + X)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rgb(hex_):
    return np.array([int(hex_.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def lerp(a, b, t):
    a, b = (rgb(c) if isinstance(c, str) else c for c in (a, b))
    t = np.clip(t, 0, 1)[..., None]
    return a * (1 - t) + b * t


def half(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def to_normal(h, px):
    """OpenGL tangent normals from heights in the same unit as 1/px."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * px / 2
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * px / 2
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def cavity(f, h, radii, k):
    """Cheap ambient occlusion: how far each point lies below its surroundings."""
    ao = np.ones_like(h)
    for r in radii:
        ao *= np.exp(-k * np.maximum(f.blur(h, r) - h, 0) / r)
    return ao


def write(name, color, normal, ao, rough, metal=0.0, q=(88, 90, 80), small=0, **mat):
    """Three maps and an entry in materials.json. small: ship the normal map at this size."""
    N = color.shape[0]
    full = lambda a: np.broadcast_to(np.asarray(a, np.float32), (N, N))
    maps = dict(color=color, normal=normal * 0.5 + 0.5, orm=np.stack([full(ao), full(rough), full(metal)], -1))
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for (key, a), quality in zip(maps.items(), q):
        img = bpy.data.images.new(f'{name}_{key}', N, N)
        px = np.ones((N, N, 4), np.float32)
        px[..., :3] = np.clip(a, 0, 1)
        img.pixels.foreach_set(px.ravel())
        png = path('build', 'textures', f'{name}_{key}.png')
        img.filepath_raw, img.file_format = png, 'PNG'
        img.save()
        bpy.data.images.remove(img)
        webp = os.path.join(OUT, f'{name}_{key}.webp')
        shrink = ['-resize', str(small), str(small)] if small and key == 'normal' and small < N else []
        subprocess.run(['cwebp', '-quiet', '-q', str(quality), '-m', '6', '-sharp_yuv', *shrink, png, '-o', webp], check=True)
        total += os.path.getsize(webp)
    file = os.path.join(OUT, 'materials.json')
    table = json.load(open(file)) if os.path.exists(file) else {}
    table[name] = dict(dict(repeat=[1, 1], roughness=1, coat=0, coatRoughness=0, sheen=0, sheenColor='#ffffff', normalScale=1), **mat)
    with open(file, 'w') as fp:
        json.dump(dict(sorted(table.items())), fp, indent=1)
    print(f'SURFACE {name} {N}px {total / 1e6:.2f} MB')


# ── Surfaces ────────────────────────────────────────────────────────────────

def turf(k, N):
    """Short soft fibres, thousands of them, laid down from the roots up."""
    size = 90.0
    f = Field(N * 2, size, 10 + k)
    r, M = f.r, N * 2
    H = np.zeros(M * M, np.float32)
    S = np.zeros(M * M, np.float32)      # 0 root .. 1 tip
    V = np.zeros(M * M, np.float32)      # per-fibre tint
    swirl = f.noise(34, 2)
    n = 74000
    root = r.random((n, 2)) * size
    c = (root * f.px).astype(int) % M
    layer = np.linspace(0, 1, n)
    ang = r.uniform(0, 6.283, n) * 0.55 + swirl[c[:, 1], c[:, 0]] * 2.6 + 0.8
    length = r.uniform(2.0, 4.4, n)
    width = r.uniform(0.24, 0.46, n)
    tint = r.normal(0, 1, n).clip(-2, 2)
    tilt = r.uniform(0.5, 1.0, n)

    def paint(i, t, w, ix):
        e = lambda a: a[i][:, None, None]
        taper = np.sqrt(np.clip(1 - np.maximum(t - 0.55, 0) ** 2 / 0.2025, 0, 1))
        ok = np.abs(w) <= taper
        ww = np.where(ok, w / np.maximum(taper, 1e-3), 0)
        round_ = np.sqrt(np.clip(1 - ww * ww, 0, 1))
        h = e(layer) * 1.1 + e(tilt) * (np.sin(t * 2.2) * 1.15) + round_ * e(width) * 0.62
        ix = ix[ok]
        H[ix] = h[ok].astype(np.float32)
        S[ix] = (t * 0.75 + round_ * 0.25)[ok]
        V[ix] = np.broadcast_to(e(tint), t.shape)[ok]

    f.strokes(root, ang, length, width, r.normal(0, 0.9, n), paint, 1200)
    H, S, V = (a.reshape(M, M) for a in (H, S, V))
    clump = f.noise(13, 3) * 0.35 + f.noise(40, 2) * 0.2
    H = H + clump * 0.8
    ao = cavity(f, H, (0.22, 0.7, 2.0), 0.75)
    nor = to_normal(f.blur(H, 0.035), f.px)
    nor[..., :2] *= 0.62
    a, b, c_ = W[k]['turf']
    lit = np.clip(0.36 + 0.42 * S + 0.12 * V + 0.16 * clump, 0, 1)
    col = lerp(a, b, lit * 1.35)
    col = lerp(col, c_, ss(0.62, 1.05, lit) * 0.75)
    # A few fibres lean yellow, a few blue, the way dyed wool does.
    warm = np.stack([V * 0.030, V * 0.008, -V * 0.022], -1)
    # Between the fibres it gets deep and saturated, never black.
    root = rgb(a) * (0.80 if k == 2 else 0.62)      # the game lights world 2 softly, so its gaps stay lighter
    col = lerp(np.broadcast_to(root, col.shape), (col + warm) * 1.07, 0.12 + 0.88 * ao)
    if k == 1:   # mint chocolate chip
        chip = np.zeros((M, M), np.float32)
        f.dabs(95, (0.45, 1.45), lambda q, u, v: (1 - q ** 4) / 1.45, chip, 1.0, 0.6, np.maximum)
        m = ss(0.02, 0.12, chip)
        col = lerp(col, '#4a2110', m)
        H = np.where(m > 0.5, H.max() * 0.8 + chip, H)
    small = lambda q: np.stack([half(q[..., i]) for i in range(q.shape[-1])], -1)
    nn = small(nor)
    nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    write(f'turf_{k}', small(col), nn, 0.45 + 0.55 * half(ao), 0.86 - 0.12 * half(S), q=(76, 78, 45), small=1024,
          repeat=[100 / size] * 2, sheen=0.55, sheenColor=['#c4f08c', '#c8ffe8', '#b8ccff'][k], normalScale=1.0)
    # Fibre height, for a game that draws the turf as a few stacked shells close to the ball.
    h = half(H)
    h = np.clip((h - np.percentile(h, 1)) / np.ptp(np.percentile(h, [1, 99.5])), 0, 1)
    img = bpy.data.images.new('h', N, N)
    img.pixels.foreach_set(np.dstack([h, h, h, np.ones_like(h)]).astype(np.float32).ravel())
    png = path('build', 'textures', f'turf_{k}_height.png')
    img.filepath_raw, img.file_format = png, 'PNG'
    img.save()
    subprocess.run(['cwebp', '-quiet', '-q', '70', '-m', '6', '-resize', '1024', '1024', png, '-o', os.path.join(OUT, f'turf_{k}_height.webp')], check=True)


def rail(k, N):
    """Pulled sugar: broad stripes with a fine companion line, wobbling, under a thick glaze.
    One tile is a full twist (75 units) both ways; stripes run along u + v."""
    size = 75.4
    f = Field(N, size, 20 + k)
    X, Y = f.grid()
    a, b = (rgb(c) for c in W[k]['rail'])
    t = (X + Y) / size + f.noise(30, 2) * 0.010 + f.noise(6, 2) * 0.0025
    p = (t * 2) % 1                       # two stripes a turn
    band = lambda c, w, s: ss(w + s, w - s, np.abs((p - c + 0.5) % 1 - 0.5))
    wide, thin = band(0.28, 0.215, 0.012), band(0.735, 0.036, 0.012)
    m = np.maximum(wide, thin)
    halo = np.maximum(band(0.28, 0.23, 0.07), band(0.735, 0.04, 0.06)) * (1 - m)
    depth = band(0.28, 0.12, 0.13)
    cream = b * (1 + f.noise(18, 3)[..., None] * 0.012)
    col = lerp(cream, lerp(b, a, np.full_like(m, 0.55)), halo * (0.30 if k == 0 else 0.22))
    deep = a * (0.80 if k != 1 else 0.86)
    red = lerp(a * 1.03, deep, depth * 0.55 + f.noise(12, 3) * 0.10 + 0.12)
    # Pull marks: fine streaks along the twist, as in stretched sugar.
    streak = np.interp(((X + Y) * 6.0 / size) % 1, np.linspace(0, 1, 256), np.r_[f.r.normal(0, 1, 255), 0])
    col = lerp(col, red, m) * (1 + 0.010 * f.blur(streak.astype(np.float32), 0.18)[..., None])
    swell = band(0.28, 0.17, 0.12) * 0.34 + band(0.735, 0.02, 0.05) * 0.10
    H = swell + f.noise(17, 2) * 0.10 + f.noise(5, 2) * 0.012
    nick = np.zeros((N, N), np.float32)
    f.dabs(130, (0.12, 0.42), lambda q, u, v: -(1 - q * q) * 0.45, nick, 1.5)
    H = f.blur(H + nick, 0.07)
    rough = 0.20 + 0.07 * f.noise(9, 4) + 0.10 * (nick < -0.02) + (0.10 if k == 1 else 0)
    write(f'rail_{k}', col, to_normal(H, f.px), cavity(f, H, (0.6,), 0.5), np.clip(rough, 0.08, 0.6), q=(90, 90, 80),
          coat=[1.0, 0.45, 1.0][k], coatRoughness=[0.05, 0.22, 0.05][k], normalScale=1.0)


def cake(k, N):
    """The cut side of the cake. u runs along the side, v from the table up to the top edge."""
    size = CAKE_H
    f = Field(N, size, 30 + k)
    X, Y = f.grid()
    D = size - Y                          # depth below the top edge
    w = W[k]
    kinds = {q: np.full((N, N), -99.0, np.float32) for q in ('sponge', 'cream', 'jam')}   # signed distance, + inside
    edges = {}
    for z0, z1, kind in LAYERS:
        for z in (z0, z1):
            if z not in edges:
                amp = 0 if z in (0, 166) else 1
                base = f.line(38, 3) * 1.1 + f.line(9, 2) * 0.35
                if any(q[1] == z and q[2] == 'jam' for q in LAYERS):   # jam runs down the sponge here and there
                    base = base + 5.5 * np.maximum(f.line(21, 2) - 0.42, 0) ** 0.8 * 1.5
                edges[z] = z + amp * base[None, :]
        lo = edges[z0] if z0 else np.full((1, N), -50.0)
        hi = edges[z1] if z1 != 166 else np.full((1, N), 250.0)
        kinds[kind] = np.maximum(kinds[kind], np.minimum(D - lo, hi - D))
    # Sponge: an open crumb of holes in many sizes, with fine crumbs on the walls between them.
    pores = np.zeros((N, N), np.float32)
    dent = lambda q, u, v: -(1 - q ** 2.2) * 0.78
    f.dabs(15000, (0.26, 0.8), dent, pores, 1.3)
    f.dabs(3000, (0.7, 1.9), dent, pores, 2.0, 0.5)
    f.dabs(70, (1.9, 3.2), dent, pores, 1.2, 0.5)
    pores = f.warp(f.warp(pores, 0.75, 4.5), 0.22, 1.4)
    crumb = f.noise(1.3, 3, 0.7) * 0.16 + f.noise(5, 3) * 0.22
    bits = np.zeros((N, N), np.float32)
    f.dabs(5200, (0.25, 0.85), lambda q, u, v: np.sqrt(1 - q * q) * 0.7, bits, 1.5, 0.4, np.maximum)
    H_s = f.blur(pores, 0.05) + crumb + bits * 0.8 + f.noise(26, 2) * 0.5
    ao_s = cavity(f, H_s, (0.35, 1.1, 2.8), 0.85)
    a, b, crust = w['sponge']
    col_s = lerp(a, b, 0.5 + 0.35 * f.noise(16, 4) + 0.35 * bits + 0.5 * crumb)
    near = np.exp(-np.maximum(kinds['sponge'], 0) / 2.6)      # a thin baked skin where each layer ends
    col_s = lerp(col_s, crust, near * 0.55)
    hole = np.clip(-f.blur(pores, 0.10) / 0.9, 0, 1)     # light sinks into the holes and comes back amber
    col_s = lerp(col_s, crust, hole * 0.55 + (1 - ao_s) * 0.30) * (0.88 + 0.12 * ao_s[..., None])
    # Cream: squeezed out, smooth, slightly folded.
    fold = f.noise(9, 3, stretch=(2.2, 0.7))
    d = kinds['cream']
    H_c = 2.3 * np.sqrt(np.clip(d / 4.4, 0, 1)) + fold * 0.30
    col_c = lerp(w['cream'][0], w['cream'][1], 0.35 - 0.5 * fold)
    # Jam: wet, dark where it is thick, a few seeds.
    d_j = kinds['jam']
    seeds = np.zeros((N, N), np.float32)
    f.dabs(1500, (0.32, 0.55), lambda q, u, v: (1 - q ** 2) * 0.8, seeds, 1, 0.5, np.maximum)
    H_j = 1.9 * np.sqrt(np.clip(d_j / 3.0, 0, 1)) + f.noise(7, 2) * 0.2 + seeds * 0.35
    col_j = lerp(w['jam'][0], w['jam'][1], ss(0.4, 3.4, d_j) * 0.55 + f.noise(6, 3) * 0.18 + 0.05)
    col_j = lerp(col_j, '#e8a23c' if k == 0 else w['jam'][0], ss(0.10, 0.25, seeds) * 0.5)
    mc, mj = ss(-0.12, 0.12, d), ss(-0.12, 0.12, d_j)
    stain = np.exp(-np.maximum(-d_j, 0) / 1.6) * (1 - mj)
    col_s = lerp(col_s, w['jam'][0], stain * 0.42)
    col = lerp(lerp(col_s, col_c, mc), col_j, mj)
    H = np.where(mj > 0.5, H_j, np.where(mc > 0.5, H_c, H_s * 0.95 - 0.35))
    H = f.blur(H, 0.06)
    ao = np.where((mj > 0.5) | (mc > 0.5), cavity(f, H, (0.8, 2.0), 0.35), ao_s * cavity(f, H, (1.6,), 0.35))
    rough = lerp_s(lerp_s(0.93, 0.42 + 0.05 * fold, mc), 0.10 + 0.04 * f.noise(5, 2), mj)
    write(f'cake_{k}', col, to_normal(H, f.px), ao, rough, q=(80, 60, 66), small=1024, normalScale=0.8,
          sheen=0.15, sheenColor=w['sponge'][1])


def lerp_s(a, b, t):
    return a * (1 - t) + b * t


def frosting(k, N):
    """Buttercream worked with a palette knife: broad overlapping strokes, each with a soft lip."""
    size = 130.0
    f = Field(N, size, 40 + k)
    r = f.r
    H = np.zeros(N * N, np.float32)
    n = 230
    root = r.random((n, 2)) * size
    ang = r.normal(0.25, 0.55, n) + np.pi * (r.random(n) < 0.5)
    length, width = r.uniform(34, 70, n), r.uniform(8, 17, n)
    tilt, lift = r.uniform(-0.55, 0.55, n), r.uniform(0, 0.5, n)
    lines = r.normal(0, 1, (n, 48)).astype(np.float32)
    lines = np.cumsum(lines - lines.mean(1, keepdims=True), 1) * 0.022

    def paint(i, t, w, ix):
        e = lambda a: a[i][:, None, None]
        ends = np.sqrt(np.clip(1 - (np.abs(t - 0.5) * 2) ** 6, 0, 1))
        ok = np.abs(w) < ends * (0.96 + 0.04 * np.sin(t * 40 + i[:, None, None]))
        lip = np.exp(-((np.abs(w) - 0.90) / 0.10) ** 2)
        cut = np.take_along_axis(np.broadcast_to(lines[i][:, None, :], (len(i), t.shape[1], 48)),
                                 np.broadcast_to(((w + 1) * 23.4).astype(int), t.shape), 2)
        h = e(lift) + e(tilt) * w + 0.42 * lip + cut + 0.5 * ss(0.86, 0.97, t)
        H[ix[ok]] = h[ok]

    f.strokes(root, ang, length, width, r.normal(0, 0.8, n), paint, 40)
    H = f.blur(H.reshape(N, N), 0.95)
    H = H + f.noise(36, 2) * 0.35 + f.noise(3.0, 3) * 0.022
    pits = np.zeros((N, N), np.float32)
    f.dabs(420, (0.18, 0.6), lambda q, u, v: -np.sqrt(1 - q * q) * 0.5, pits, 2.0, 0.3)
    H += f.blur(pits, 0.06)
    a, light, deep = W[k]['frosting']
    rel = H - f.blur(H, 4.0)
    col = lerp(a, light, 0.18 + 0.62 * np.clip(rel, 0, 1.2) + 0.16 * f.noise(22, 3))
    col = lerp(col, deep, np.clip(-rel, 0, 1) * 0.75)
    grit = np.zeros((N, N), np.float32)
    if k == 2:   # sanding sugar, each crystal its own little mirror
        X, Y = f.grid()
        f.dabs(9000, (0.13, 0.36), lambda q, u, v: (1.0 + 0.7 * u + 0.5 * v) * (1 - q ** 4) * 0.8, grit, 1.5, 0.3, np.maximum)
        H = H + grit
        col = lerp(col, '#ffffff', np.clip(grit * 3, 0, 1) * 0.8)
    rough = np.clip(0.36 - 0.10 * np.clip(rel, -1, 1) + 0.05 * f.noise(4, 4), 0.24, 0.6)
    if k == 1:
        rough -= 0.20
    rough = np.where(grit > 0.04, 0.12, rough)
    q = dict(coat=0.4, coatRoughness=0.26)
    if k == 1:
        q = dict(coat=0.7, coatRoughness=0.14)
    write(f'frosting_{k}', col, to_normal(H, f.px), cavity(f, H, (0.7, 2.0), 0.28), rough, q=(88, 90, 80),
          repeat=[100 / size] * 2, sheen=0.3, sheenColor=W[k]['frosting'][1], normalScale=[0.7, 0.45, 0.8][k], **q)


def cream(N):
    """Whipped cream for the piping round the foot of the cake."""
    size = 60.0
    f = Field(N, size, 45)
    fold = f.noise(14, 4, stretch=(1.8, 0.6))
    H = fold * 0.22 + f.noise(2.0, 3) * 0.02
    col = lerp('#fff4e2', '#ffe2c2', 0.30 - 0.45 * fold + 0.1 * f.noise(20, 2))
    write('cream', col, to_normal(H, f.px), 1.0, 0.40 + 0.05 * fold, q=(88, 88, 78), repeat=[100 / size] * 2,
          coat=0.25, coatRoughness=0.3, sheen=0.2, sheenColor='#fff0dc')


def drink(k, N):
    size = 200.0
    f = Field(N, size, 50 + k)
    a, light, deep = W[k]['drink']
    s = f.noise(60, 3)
    s = np.sin(s * 5 + f.noise(90, 2) * 3) * 0.5 + 0.5
    if k == 1:   # melted chocolate folds over itself in long ribbons
        X, Y = f.grid()
        fold = f.noise(75, 3, 0.45) * 26 + f.noise(22, 2) * 2.5
        s = np.sin((Y + fold) * 2 * np.pi * 7 / size) * 0.5 + 0.5
        s = s * (0.6 + 0.4 * ss(-0.5, 0.7, f.noise(70, 2)))
    col = lerp(lerp(a, deep, 0.55 * (1 - s)), light, ss(0.72, 1.0, s) * 0.45)
    bub = np.zeros((N, N), np.float32)
    f.dabs(150, (0.5, 1.7), lambda q, u, v: np.exp(-((q - 0.8) / 0.16) ** 2) * 0.5, bub, 1.6, 0.05, np.maximum)
    col = lerp(col, light, np.clip(bub * 1.1, 0, 0.7))
    H = f.noise(34, 2) * 0.55 + f.noise(12, 2) * 0.05 + bub * 0.5
    write(f'drink_{k}', col, to_normal(f.blur(H, 0.1), f.px), 1.0, 0.06, q=(86, 92, 80), repeat=[100 / size] * 2,
          coat=1.0, coatRoughness=0.03)


def sugar(N):
    """Brown sugar: damp crystals of every size, some of them catching the light."""
    size = 40.0
    f = Field(N, size, 60)
    H = f.noise(9, 3) * 0.5
    base = H.copy()
    tone = np.zeros((N, N), np.float32)
    r = f.r
    n = 15000
    for i in range(n):
        R = 0.17 * (0.60 / 0.17) ** (r.random() ** 1.5)
        x, y = r.random(2) * N
        m = int(R * f.px * 1.5) + 1
        ys, xs = np.arange(int(y) - m, int(y) + m + 1), np.arange(int(x) - m, int(x) + m + 1)
        dx, dy = np.meshgrid((xs - x) / f.px / R, (ys - y) / f.px / R)
        a = r.uniform(0, 3.14)
        u, v = dx * math.cos(a) + dy * math.sin(a), dy * math.cos(a) - dx * math.sin(a)
        q = np.maximum(np.maximum(np.abs(u), np.abs(v) * r.uniform(1, 1.4)), (np.abs(u) + np.abs(v)) * 0.75)
        top = i / n * 0.9 + base[int(y), int(x)] + (0.6 - 0.5 * np.maximum(q - 0.55, 0) * 2 + r.normal(0, 0.28) * u + r.normal(0, 0.28) * v) * R
        ix = np.ix_(ys % N, xs % N)
        ok = (q < 1) & (top > H[ix])
        H[ix] = np.where(ok, top, H[ix])
        tone[ix] = np.where(ok, r.normal(0.5, 0.24), tone[ix])
    ao = cavity(f, H, (0.3, 0.9), 0.6)
    col = lerp('#8f5418', lerp('#d08f3e', '#ffdb9a', tone), 0.15 + 0.85 * ao)
    ao = 0.5 + 0.5 * ao
    rough = np.where(tone > 0.78, 0.16, 0.55)
    write('sugar', col, to_normal(f.blur(H, 0.04), f.px), ao, rough, q=(80, 66, 60), repeat=[100 / size] * 2, normalScale=0.7)


def ice(N):
    """A sheet of clear sugar glaze: frosty blue, with cracks and bubbles frozen in."""
    size = 160.0
    f = Field(N, size, 70)
    n1, n2 = f.noise(48, 4, 0.45), f.noise(30, 4, 0.5)
    crack = np.exp(-np.abs(n1) / 0.010) * ss(-0.2, 0.5, n2) + 0.6 * np.exp(-np.abs(n2) / 0.009) * ss(0.0, 0.5, n1)
    veil = np.exp(-np.abs(n1) / 0.12) * 0.35
    cloud = f.noise(60, 5, 0.6)
    col = lerp('#7fd0f3', '#c9f0ff', 0.5 + 0.5 * cloud)
    bub = np.zeros((N, N), np.float32)
    f.dabs(700, (0.25, 1.0), lambda q, u, v: (1 - q ** 3) * 1.0, bub, 2.0, 0.1, np.maximum)
    col = lerp(col, '#ffffff', np.clip(crack * 0.85 + veil + np.clip(bub, 0, 1) * 0.5, 0, 1))
    H = f.noise(40, 2) * 0.22 - crack * 0.10
    rough = np.clip(0.09 + 0.12 * np.clip(cloud, 0, 1) + 0.3 * crack, 0.05, 0.5)
    write('ice', col, to_normal(f.blur(H, 0.12), f.px), 1 - 0.15 * crack, rough, q=(86, 90, 80), repeat=[100 / size] * 2,
          coat=1.0, coatRoughness=0.04)


def wafer(N):
    """Ice-cream wafer: a fine embossed lattice, toasted unevenly."""
    size = 48.0
    f = Field(N, size, 80)
    X, Y = f.grid()
    c = 6.0
    wob = f.noise(20, 2) * 0.12
    g = np.minimum(np.abs((X + wob) % c - c / 2), np.abs((Y + wob) % c - c / 2))
    rib = ss(1.15, 0.45, np.minimum(np.abs((X + wob + c / 2) % c - c / 2), np.abs((Y + wob + c / 2) % c - c / 2)))
    H = f.blur(rib, 0.16) * 0.55 + f.noise(1.2, 3) * 0.05 + f.noise(16, 2) * 0.12
    pits = np.zeros((N, N), np.float32)
    f.dabs(1600, (0.1, 0.42), lambda q, u, v: -np.sqrt(1 - q * q) * 0.6, pits, 1.6)
    H = f.blur(H + pits, 0.07)
    ao = cavity(f, H, (0.5, 1.4), 0.6)
    col = lerp('#e2a354', '#f6cd8a', 0.35 + 0.45 * rib + 0.3 * f.noise(15, 4))
    col = lerp(col, '#b86f28', ss(0.25, 1.1, f.noise(24, 3)) * 0.4 + (1 - ao) * 0.6)
    write('wafer', col, to_normal(H, f.px), 0.4 + 0.6 * ao, 0.66 - 0.08 * rib, q=(86, 84, 74), repeat=[100 / size] * 2, normalScale=0.8)


def boost(N):
    """Fizzy pink jelly with raised chevrons. u points the way it pushes; one tile per chevron."""
    size = 46.0
    f = Field(N, size, 90)
    X, Y = f.grid()
    d = (X + np.abs(Y - size / 2) * 0.9) % size
    e = np.abs(d - size * 0.62)
    m = ss(6.4, 5.4, e) * ss(20.5, 19.0, np.abs(Y - size / 2))
    puff = np.sqrt(np.clip(1 - (e / 6.4) ** 2, 0, 1)) * m
    H = f.blur(puff * 1.6 + f.noise(14, 2) * 0.12, 0.2)
    col = lerp(lerp('#ff2f92', '#ff5cab', 0.5 + 0.4 * f.noise(12, 3)), '#fff2b0', m)
    write('boost', col, to_normal(H, f.px), cavity(f, H, (1.2,), 0.4), 0.16, q=(88, 90, 80), coat=1.0, coatRoughness=0.06)


def ramp(N):
    """A springboard of honeycomb toffee: cream chevrons along it and a cream lip at the far end.
    u runs 0..1 from the foot to the lip, v tiles across."""
    size = 80.0
    f = Field(N, size, 85)
    X, Y = f.grid()
    bub = np.zeros((N, N), np.float32)
    f.dabs(2600, (0.3, 1.5), lambda q, u, v: -(1 - q ** 2.2) * 0.35, bub, 2.0, 0.2)
    y = np.abs(Y - size / 2)
    m = np.zeros((N, N), np.float32)
    for c in (20.0, 44.0):
        e = np.abs(X + y * 0.75 - c - 9)
        m = np.maximum(m, ss(4.6, 3.9, e) * ss(24.5, 23.5, y))
    lip = ss(70.5, 71.3, X)
    cr = np.maximum(m, lip)
    H = np.where(cr > 0.5, 1.0, bub) + f.noise(9, 3) * 0.06
    H = f.blur(H, 0.28)
    col = lerp('#ffb01f', '#ffd25e', 0.5 + 0.35 * f.noise(18, 3))
    col = lerp(col, '#d97f0e', np.clip(-bub / 0.4, 0, 1) * 0.7)
    col = lerp(col, '#fffbe2', cr)
    write('ramp', col, to_normal(H, f.px), cavity(f, H, (0.8,), 0.4), 0.30 + 0.05 * f.noise(6, 3), q=(88, 84, 78), coat=0.6, coatRoughness=0.15)


def belt(N):
    """A conveyor of ribbed licorice with piped chevrons. One tile is 60 x 60 units; u is the way it travels."""
    size = 60.0
    f = Field(N, size, 97)
    X, Y = f.grid()
    rib = np.abs(np.sin(np.pi * X / 5.0)) ** 0.7
    d = (X + np.abs(Y - size / 2) * 0.8) % size
    e = np.abs(d - size * 0.6)
    arm = ss(25.0, 23.4, np.abs(Y - size / 2))
    edge, core = ss(7.6, 6.9, e) * arm, ss(4.9, 4.3, e) * ss(23.0, 21.6, np.abs(Y - size / 2))
    puff = np.sqrt(np.clip(1 - (e / 7.6) ** 2, 0, 1)) * edge
    H = f.blur(np.where(edge > 0.5, 0.9 + puff * 0.9, rib * 0.8) + f.noise(9, 3) * 0.05, 0.22)
    col = lerp('#2a0b26', '#5e1d50', rib * 0.8 + 0.15 * f.noise(20, 3))
    col = lerp(lerp(col, '#ff3d7e', edge), '#fff3dc', core)
    ao = np.minimum(cavity(f, H, (0.8,), 0.5), 0.55 + 0.45 * np.maximum(rib, edge))
    write('belt', col, to_normal(H, f.px), ao, 0.24 - 0.04 * edge, q=(88, 84, 78), coat=1.0, coatRoughness=0.08)


def tubes(N):
    """The pipes of a hole with more than three: five colours in five bands of v, the same ones as the pipes' mouths."""
    f = Field(N, 100, 98)
    X, Y = f.grid()
    cols = np.stack([rgb(c) for c in ('#ff3d6e', '#ffc21f', '#a24dff', '#24c26a', '#2aa7ff')])
    col = lerp(cols[np.minimum((Y / 20).astype(int), 4)], '#fff6ea', ss(0.36, 0.42, np.abs((X / 12.5) % 1 - 0.5)) * 0.9)
    write('tubes', col, to_normal(f.noise(20, 2) * 0.12, f.px), 1.0, 0.14, q=(90, 88, 80), coat=1.0, coatRoughness=0.05)


def well(N):
    """The dark inside of tunnels. Eight columns of u: the five pipe colours, chocolate sponge, blueberry sponge, black.
    v is how far in: 0 at the mouth, 1 where no light comes."""
    f = Field(N, 100, 99)
    X, Y = f.grid()
    cols = np.stack([rgb(c) for c in ('#ff3d6e', '#ffc21f', '#a24dff', '#24c26a', '#2aa7ff', '#8a4a22', '#6556d8', '#050204')])
    col = cols[np.minimum((X / 12.5).astype(int), 7)] * (0.93 + 0.12 * f.noise(6, 3))[..., None]
    col = lerp(col, '#050204', ss(0.0, 0.82, Y / 100) ** 0.8)
    write('well', col, to_normal(f.noise(5, 3) * 0.10, f.px), 1.0, 0.55 + 0.4 * ss(0.2, 0.7, Y / 100), q=(90, 80, 80), coat=0.0)


def plain(N):
    """Small shaped sets: cup, tee mat, pipes and sprinkles."""
    f = Field(N, 100, 95)
    X, Y = f.grid()
    # Cup: v < .5 cream icing for the lip, v > .5 dark chocolate for the well.
    m = (Y > 50).astype(np.float32)
    col = lerp(lerp('#fff6e6', '#ffe9cc', 0.4 + 0.4 * f.noise(20, 3)), lerp('#3a160b', '#54250f', 0.4 + 0.4 * f.noise(12, 3)), m)
    H = f.noise(12, 3) * 0.12
    write('cup', col, to_normal(H, f.px), 1.0, 0.26 + 0.12 * m, q=(88, 88, 80), coat=0.6, coatRoughness=0.12)
    # Tee: a fondant mat pressed with a quilted pattern. The whole mat is 40 x 52 inside 0..1.
    x, y = (X - 50) * 0.40, (Y - 50) * 0.52
    q = lambda a: np.abs((a / 7.4) % 1 - 0.5) * 2
    groove = np.minimum(1 - q(x + y * 0.8), 1 - q(x - y * 0.8))
    inner = np.minimum(20 - np.abs(x), 26 - np.abs(y))
    inside = ss(3.6, 4.4, inner)
    H = (ss(0.0, 0.42, groove) * inside + (1 - inside) * 1.15) * 0.55
    pearl = np.zeros_like(H)
    H = f.blur(H * 1.5, 0.7) + f.noise(8, 3) * 0.015
    ao = np.clip(0.72 + 0.28 * ss(0.0, 0.5, groove) + (1 - inside), 0, 1)
    col = lerp(lerp('#ffb8d2', '#f47fae', (1 - ao) * 1.8 + 0.12 * f.noise(18, 3)), '#fff6e4', 1 - inside)
    write('tee', col, to_normal(H, f.px * 100 / 46), ao, 0.42, q=(88, 90, 80), sheen=0.2, sheenColor='#fff0f4', coat=0.15, coatRoughness=0.3)
    # Pipes: three candy colours in three bands of v.
    band = np.minimum((Y / 100 * 3).astype(int), 2)
    cols = np.stack([rgb(c) for c in ('#ff3d6e', '#ffc21f', '#a24dff')])
    stripe = ss(0.40, 0.44, np.abs((X / 25) % 1 - 0.5))
    col = lerp(cols[band], '#fff6ea', stripe * 0.9)
    write('pipe', col, to_normal(f.noise(20, 2) * 0.12, f.px), 1.0, 0.14, q=(88, 88, 80), coat=1.0, coatRoughness=0.05)
    # Sprinkles: six colours, one per sixth of u; a row for each world in thirds of v.
    pal = np.stack([[rgb(c) for c in row] for row in (
        ('#ff2f63', '#ffc21f', '#22c268', '#22a4ff', '#9b48ff', '#fff6ea'),
        ('#fff0d6', '#f2b247', '#c87b3c', '#fff0d6', '#e8923a', '#f7d9a0'),
        ('#ffffff', '#7fd8ff', '#c9b6ff', '#ffffff', '#ff9fd0', '#4fc3f7'))])
    write('sprinkle', pal[np.minimum((Y / 100 * 3).astype(int), 2), np.minimum((X / 100 * 6).astype(int), 5)], to_normal(f.noise(10, 2) * 0.02, f.px), 1.0, 0.30,
          q=(92, 88, 80), coat=0.35, coatRoughness=0.2)


def surface(name):
    """A material that shows a finished set the way the game does, from the shipped files."""
    old = bpy.data.materials.get(name)
    if old:
        return old
    spec = json.load(open(os.path.join(OUT, 'materials.json'))).get(name)
    if not spec:
        print(f'  no surface {name} yet: plain stand-in')
        kind, _, k = name.rpartition('_')
        c = W[int(k)]['sponge' if kind == 'cake' else kind][0] if kind else '#cccccc'
        return material(name, Base_Color=c, Roughness=0.5)

    def nodes(n, p):
        uv = n.add('ShaderNodeUVMap', {'uv_map': 'UVMap'}).outputs[0]
        uv = n.add('ShaderNodeMapping', Vector=uv, Scale=(*spec['repeat'], 1)).outputs[0]
        def tex(key):
            img = bpy.data.images.load(os.path.join(OUT, f'{name}_{key}.webp'), check_existing=True)
            img.colorspace_settings.name = 'sRGB' if key == 'color' else 'Non-Color'
            return n.add('ShaderNodeTexImage', {'image': img}, Vector=uv).outputs[0]
        sep = n.add('ShaderNodeSeparateColor', Color=tex('orm'))
        n.put(p.inputs['Base Color'], tex('color'))
        n.put(p.inputs['Roughness'], n.math('MULTIPLY', sep.outputs[1], spec['roughness']))
        n.put(p.inputs['Metallic'], sep.outputs[2])
        n.put(p.inputs['Normal'], n.add('ShaderNodeNormalMap', {'uv_map': 'UVMap'}, Strength=spec['normalScale'], Color=tex('normal')).outputs[0])

    return material(name, nodes, Coat_Weight=spec['coat'], Coat_Roughness=spec['coatRoughness'],
                    Sheen_Weight=spec['sheen'], Sheen_Tint=spec['sheenColor'], Sheen_Roughness=0.5)


def check(names):
    """Render each set as a 2 x 2 tile: any seam would run through the middle."""
    for name in names:
        reset(64)
        spec = json.load(open(os.path.join(OUT, 'materials.json')))[name]
        a, b = 2 / spec['repeat'][0], 2 / spec['repeat'][1]
        size = 2.0
        mesh('tile', [(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [(0, 1, 2, 3)],
             [(0, 0), (a, 0), (a, b), (0, b)], surface(name))
        studio()
        camera((0, -1.5, 3.2), (0, 0, 0), 60)
        render(f'tile_{name}.png', 900, 800)


def build(name, draft=False):
    big, small = (1024, 512) if draft else (2048, 1024)
    if name in ('sugar', 'ice', 'wafer', 'boost', 'cream', 'ramp', 'belt', 'tubes', 'well'):
        globals()[name](small)
    elif name == 'plain':
        plain(1024)
    else:
        kind, k = name.rsplit('_', 1)
        globals()[kind](int(k), small if kind in ('rail', 'drink') else big)


if __name__ == '__main__':
    a = args()
    draft = '--draft' in a
    names = [x for x in a if not x.startswith('--')] or ['world0']
    out = []
    for x in names:
        ks = range(3) if x == 'all' else [int(x[5:])] if x.startswith('world') else []
        out += [f'{s}_{k}' for k in ks for s in ('turf', 'rail', 'cake', 'frosting', 'drink')]
        out += ['sugar', 'ice', 'wafer', 'boost', 'cream', 'ramp', 'belt', 'tubes', 'well', 'plain'] if ks else [x]
    if '--check' in a:
        check(dict.fromkeys(out))
    else:
        reset()
        for x in dict.fromkeys(out):
            build(x, draft)
