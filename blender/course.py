"""Builds a hole: cake, frosting, rails, turf, cup, tee and every hazard; bakes its lightmap; exports it.

    tools/blend blender/course.py <hole numbers> [--no-light] [--test] [--draft] [--meshopt] [--render] [--check] [--view name ...]

--no-light  geometry only              --draft  quick, noisy lightmap
--light     bake the lightmap again for the meshes already exported
--test      build and render, but write no game files
--render    Cycles beauty renders      --check  re-import the exported GLB and render it the way the game
--view      only these cameras, or x,y,z,tx,ty,tz
                         lights it: lightmap + direct sun, shipped textures

Everything is worked out in board units (x right, y down, z up, see PLAN.md) as plain arrays (`Part`)
and turned into Blender meshes at the end. Outlines come from distance fields, so any fairway works.
"""
import copy, os, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from mathutils import Matrix, geometry
from mathutils.bvhtree import BVHTree
from surfaces import CAKE_H, LAYERS, surface
import scenery
import openvdb

LIGHT_SAMPLES = int(os.environ.get('SPP', 128))  # denoised afterwards; more than this changes nothing you can see
RAIL_R = 12.0      # candy cane; its widest point is RAIL_Z above the turf, where the ball touches it
RAIL_Z = 9.5
EDGE = 34.0        # from the fairway's outline to the side of the cake
RAMP_H = 3.2       # a hint of a rise: the physics and the game's heightAt() keep a ramp flat
SLOPE_H, MOUND_H, BOWL_H = 16.0, 30.0, -14.0
LIGHT = 2048
SHAFT_R = 19.2         # the well of a tunnel
PIPE_R, PIPE_IN = 13.5, 11.0
PIT, BED_Z = 36.0, 7.5  # depth of the pit under a ride, and of the bed of a train track
BUDGET = 151000         # triangles in one hole


# ── Parts: triangles with everything attached ───────────────────────────────

class Part:
    """V vertices (board units), T triangles, UV and L (lightmap, board units) per corner, C chart per triangle."""

    def __init__(self, V, T, UV, L=None, C=None, N=None, col=None):
        self.V, self.T = np.asarray(V, float), np.asarray(T, int)
        self.UV = np.asarray(UV, float)
        self.L = self.UV * 100 if L is None else np.asarray(L, float)
        self.C = np.zeros(len(self.T), int) if C is None else np.asarray(C, int)
        self.N = normals(self.V, self.T) if N is None else np.asarray(N, float)
        self.col = np.ones(len(self.V)) if col is None else np.asarray(col, float)

    def take(self, keep):
        """Only some triangles; unused vertices go."""
        T = self.T[keep]
        used, inv = np.unique(T, return_inverse=True)
        return Part(self.V[used], inv.reshape(-1, 3), self.UV[keep], self.L[keep], self.C[keep], self.N[used], self.col[used])


def merge(parts):
    parts = [p for p in parts if p is not None and len(p.T)]
    if not parts:
        return None
    v = np.cumsum([0] + [len(p.V) for p in parts])
    c = np.cumsum([0] + [p.C.max() + 1 for p in parts])
    cat = np.concatenate
    return Part(cat([p.V for p in parts]), cat([p.T + o for p, o in zip(parts, v)]), cat([p.UV for p in parts]),
                cat([p.L for p in parts]), cat([p.C + o for p, o in zip(parts, c)]), cat([p.N for p in parts]), cat([p.col for p in parts]))


def face_normals(V, T):
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    return np.cross(b - a, c - a)


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def normals(V, T):
    f = face_normals(V, T)
    N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, T[:, k], f)
    return unit(N)


def sheet(P, closed_i=False, closed_j=False, uv=None, light=None, flip=False, charts=None):
    """A grid of points P[i, j] as a Part. uv, light: [i, j, 2] arrays, one longer along closed axes.
    charts: lightmap chart of each row i."""
    n, m = P.shape[:2]
    ni, nj = n if closed_i else n - 1, m if closed_j else m - 1
    I, J = np.meshgrid(np.arange(ni), np.arange(nj), indexing='ij')
    I, J = I.ravel(), J.ravel()
    I2, J2 = I + 1, J + 1
    id_ = lambda i, j: (i % n) * m + (j % m)
    q = np.stack([id_(I, J), id_(I2, J), id_(I2, J2), id_(I, J2)], 1)
    at = lambda A: np.stack([A[I, J], A[I2, J], A[I2, J2], A[I, J2]], 1)
    cu, cl = at(uv), at(light if light is not None else uv * 100)
    o = [[0, 1, 2], [0, 2, 3]]
    if flip:
        o = [[0, 2, 1], [0, 3, 2]]
    T = np.concatenate([q[:, o[0]], q[:, o[1]]])
    UV = np.concatenate([cu[:, o[0]], cu[:, o[1]]])
    L = np.concatenate([cl[:, o[0]], cl[:, o[1]]])
    C = np.zeros(len(q), int) if charts is None else np.asarray(charts, int)[I]
    return Part(P.reshape(-1, 3), T, UV, L, np.concatenate([C, C]))


# ── The hole ────────────────────────────────────────────────────────────────

def clamp01(t):
    return np.clip(t, 0, 1)


def ss(a, b, x):
    t = clamp01((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def game_file(H, name):
    """Where a finished file goes. A hole that is still a draft stays out of the game, unless --final says it is one no more."""
    if H.h.get('draft') and '--final' not in args():
        os.makedirs(path('build', 'drafts'), exist_ok=True)
        return path('build', 'drafts', name)
    return path('public', 'models', 'holes', name)


def pools(polys):
    """Water drawn as several shapes that overlap is one pool: no bank may run across it."""
    left = [np.asarray(p, float)[:, :2] for p in polys]
    dense, group = [resample(p, 4.0) for p in left], list(range(len(left)))
    for i in range(len(left)):
        for j in range(i):
            if in_poly(left[i], dense[j]).any() or in_poly(left[j], dense[i]).any():
                a, b = group[i], group[j]
                group = [b if g == a else g for g in group]
    out = []
    for g in dict.fromkeys(group):
        own = [i for i in range(len(left)) if group[i] == g]
        out += [polys[own[0]]] if len(own) == 1 else [l.tolist() for l in joined([left[i] for i in own])]
    return out


class Hole:
    def __init__(self, number):
        self.n = number
        self.h = {**{k: [] for k in ('solids', 'sails', 'wheels', 'trains', 'cannons')}, 'ride': None, **holes()[number - 1]}
        self.h['passages'] = [b for b in self.h['boosts'] if b.get('hidden')]
        self.h['boosts'] = [b for b in self.h['boosts'] if not b.get('hidden')]
        self.h['gates'] = [g for g in self.h['gates'] if g.get('look') != 'mouth']      # that one comes down from above
        self.h['bumpers'] = [b[:3] for b in self.h['bumpers']]
        self.h['water'] = pools(self.h['water'])
        self.k = self.h['world']
        self.r = np.random.default_rng(1000 + number)
        self.fair = [np.asarray(p, float)[:, :2] for p in self.h['fairway']]
        self.outline()
        self.h = dict(self.h)
        for key in ('ice', 'water'):
            self.h[key] = [self.tuck(p) for p in self.h[key]]
        self.wave = smooth_noise(self.F[0].shape, self.r, 13)      # about -1..1, features ~25 units
        self.wave2 = smooth_noise(self.F[0].shape, self.r, 5)
        self.z, self.near = None, []             # set for one terrace of several: its height, and the other ones
        self.routes = [route(self, i) for i in range(len(self.h['tubes']))]

    def outline(self):
        self.F = distance_field(self.fair, 2.0, 100)
        # Where islands nearly touch, a narrow shaft down to the table can stay open between their corners: ice it over.
        f, x0, y0, st = self.F
        for l in contours(self.F, EDGE, 4.0):
            m = l.mean(0)
            area = abs((l[:, 0] * np.roll(l[:, 1], -1) - np.roll(l[:, 0], -1) * l[:, 1]).sum()) / 2
            if area < 6000 and self.d(m) > EDGE:
                Y, X = np.mgrid[:f.shape[0], :f.shape[1]] * st
                near = in_poly(m + (l - m) * 1.5, np.stack([X + x0, Y + y0], -1))
                f[near] = np.minimum(f[near], EDGE - 2)

    def tuck(self, poly):
        """An upright rectangle that ends at a rail or at a block goes on underneath it, so no strip of turf is left between."""
        p = np.asarray(poly, float)[:, :2]
        lo, hi = p.min(0), p.max(0)
        if len(p) != 4 or np.minimum(np.abs(p - lo), np.abs(p - hi)).max() > 0.01:
            return poly
        c = (lo + hi) / 2
        blocks = [np.asarray(b, float)[:, :2] for b in self.h['blocks']]
        for ax in (0, 1):
            for end, way in ((lo, -1), (hi, 1)):
                m = c.copy()
                m[ax] = end[ax]
                q = m.copy()
                q[ax] += way * 3
                if abs(self.d(m)) < 1.5:
                    end[ax] += way * 11
                elif any(in_poly(b, q) for b in blocks):
                    end[ax] += way * 6
        return [[lo[0], lo[1]], [hi[0], lo[1]], [hi[0], hi[1]], [lo[0], hi[1]]]

    def grid(self, A, P):
        """Bilinear lookup of a grid shaped like the distance field."""
        F, x0, y0, st = self.F
        x = np.clip((np.asarray(P)[..., 0] - x0) / st, 0, F.shape[1] - 1.001)
        y = np.clip((np.asarray(P)[..., 1] - y0) / st, 0, F.shape[0] - 1.001)
        i, j = x.astype(int), y.astype(int)
        u, v = x - i, y - j
        return (A[j, i] * (1 - u) + A[j, i + 1] * u) * (1 - v) + (A[j + 1, i] * (1 - u) + A[j + 1, i + 1] * u) * v

    def d(self, P):
        return self.grid(self.F[0], P)

    def out(self, P, e=2.5):
        """Unit vector away from the fairway."""
        P = np.asarray(P, float)[..., :2]
        ex, ey = np.array([e, 0]), np.array([0, e])
        return unit(np.stack([self.d(P + ex) - self.d(P - ex), self.d(P + ey) - self.d(P - ey)], -1))

    def height(self, P):
        """Same as heightAt() in src/game/height.js."""
        P = np.asarray(P, float)
        x, y = P[..., 0], P[..., 1]
        z = np.zeros(x.shape)
        for l in self.h['levels']:               # levelAt() in src/game/physics.js: the last area that has the spot counts
            here, h = in_poly(np.asarray(l['area'], float), P[..., :2]), np.full(x.shape, float(l['z']))
            if l.get('to') is not None:
                a = np.asarray(l['area'], float) @ np.asarray(l['v'], float)
                h = h + (l['to'] - l['z']) * clamp01((x * l['v'][0] + y * l['v'][1] - a.min()) / (a.max() - a.min()))
            z = np.where(here, h, z)
        for s in self.h['slopes']:
            a = np.asarray(s['area'], float) @ np.asarray(s['v'], float)
            z = z + SLOPE_H * clamp01((a.max() - (x * s['v'][0] + y * s['v'][1])) / (a.max() - a.min()))
        for m in self.h['mounds']:
            t = clamp01((m['r1'] - np.hypot(x - m['x'], y - m['y'])) / (m['r1'] - m['r0']))
            z = z + (MOUND_H if m['a'] > 0 else BOWL_H) * t * t * (3 - 2 * t)
        return z

    def level(self, P):
        """The height without the hills and bowls: that of the cake itself."""
        q = copy.copy(self)
        q.h = {**self.h, 'mounds': []}
        return q.height(P)

    def ledges(self):
        """Terraces whose edge is an open step: [Ledge]."""
        if not hasattr(self, 'steps'):
            self.steps = [Ledge(self, l) for l in self.h['levels'] if l.get('ledge')]
        return self.steps

    def brim(self, P):
        """Height for what goes round the outside: where a ledge meets the rail, that climbs the step instead of breaking off."""
        z = self.height(P)
        for l in self.ledges():
            z = z + l.jump(P) * ss(CLIMB, 0, l.area(P))
        return z

    def up(self, P, e=1.0):
        """Normal of the turf."""
        P = np.asarray(P, float)[..., :2]
        if self.ledges():
            # Next to a step, look the other way.
            h, g = self.height(P), []
            for v in (np.array([e, 0]), np.array([0, e])):
                a, b = self.height(P + v) - h, h - self.height(P - v)
                g.append(np.where(np.abs(a - b) > 1.5, np.where(np.abs(a) < np.abs(b), a, b), (a + b) / 2) / e)
            return unit(np.stack([-g[0], -g[1], np.ones_like(g[0])], -1))
        gx = (self.height(P + [e, 0]) - self.height(P - [e, 0])) / (2 * e)
        gy = (self.height(P + [0, e]) - self.height(P - [0, e])) / (2 * e)
        return unit(np.stack([-gx, -gy, np.ones_like(gx)], -1))

    def polys(self, key):
        return [np.asarray(p, float)[:, :2] for p in self.h[key]]

    def areas(self, key):
        return [np.asarray(s['area'], float) for s in self.h[key]]

    def wet(self):
        return self.polys('water')

    def belts(self):
        return [np.asarray(self.tuck(b['area']), float) for b in self.h['belts']]

    def holes(self):
        """Openings in the turf: under every disc and every gate, and the shaft of every tunnel."""
        return ([circle(d['x'], d['y'], d['r'] + 3, 128) for d in self.h['discs']] + [slot_outline(g, 1.2) for g in self.h['gates']]
                + [circle(*t['in'], SHAFT_R + 0.4, 64) for t in self.h['tubes']]
                + [circle(d['x'], d['y'], d['r'] + 3, 160) for d in self.rides()] + self.footprints() + self.beds())

    def rides(self):
        return [self.h['ride']] if self.h['ride'] else []

    def footprints(self):
        """Deep under a landmark there is no turf. It goes on well below the walls, as some are narrower at the foot than what a ball hits."""
        return [l for q in self.h['solids'] for l in contours(distance_field([np.asarray(q['poly'], float)[:, :2]], 1.0, 8), -26.0, 4.0)]

    def beds(self):
        """The ring a train track lies in, as four pieces, so that none of them encloses the green."""
        out = []
        for t in self.h['trains']:
            a, b = (track_line(t['track'], q) for q in (-BED, BED))
            m = (len(a) - 1) // 4
            out += [np.vstack([a[i * m:(i + 1) * m + 1], b[i * m:(i + 1) * m + 1][::-1]]) for i in range(4)]
        return out

    def step(self):
        """Where the ground jumps from one level to the next it does so under a wall. Distance to the nearest wall, or None."""
        if not self.h['levels'] or not self.h['blocks']:
            return None
        if not hasattr(self, 'walls'):
            f = [Lookup(distance_field([b], 1.0, 40)) for b in self.polys('blocks')]
            self.walls = lambda P: np.min([g(P) for g in f], 0)
        return self.walls

    def beside(self, P):
        """Points under the edge of a wall, moved out from under it: there the ground still has its own height."""
        g = self.step()
        P = np.asarray(P, float)[..., :2]
        if g is None:
            return P
        n = unit(np.stack([g(P + [1.5, 0]) - g(P - [1.5, 0]), g(P + [0, 1.5]) - g(P - [0, 1.5])], -1))
        return P + n * np.maximum(0.8 - g(P), 0)[..., None]

    def buried(self, P):
        """Points of this terrace that lie well inside the cake of another one."""
        P = np.asarray(P, float)
        return np.any([(o.d(P) < EDGE - 4) & (P[..., 2] < o.z - 8) for o in self.near] or [np.zeros(P.shape[:-1], bool)], 0)

    def cull(self, p):
        return p.take(~self.buried(p.V)[p.T].all(1)) if self.near and p is not None else p


CLIMB = 44.0           # over this length a rail climbs a step
BED = 26.0             # half the width of the bed a train track lies in: as wide as the piece, which is 6 deep


def track_line(t, off=0.0):
    """The middle of a train track, or a line off to its side: quarter circles and straight pieces, closed.
    The same share of every piece whatever the offset, so that lines side by side match point for point."""
    r, turns, out = t['r'] + off, [], []
    for i, (sx, sy) in enumerate(((1, -1), (1, 1), (-1, 1), (-1, -1))):
        a = np.radians(-90 + 90 * i + np.arange(25) / 24 * 90)
        turns.append(np.column_stack([t['x'] + sx * (t['w'] - t['r']) + np.cos(a) * r, t['y'] + sy * (t['h'] - t['r']) + np.sin(a) * r]))
    for q, nxt in zip(turns, turns[1:] + turns[:1]):
        n = 24
        out += [*q[:-1]] + [q[-1] + (nxt[0] - q[-1]) * k for k in np.arange(n) / n]
    return np.array(out + out[:1])


class Ledge:
    """One terrace with an open edge: a tier of cut cake. Rims that stand on its edge stand on the cake too."""

    RIM = 13.0         # a rim reaches at most this far beyond the edge

    def __init__(self, H, level):
        self.H, self.z, self.poly = H, float(level['z']), np.asarray(level['area'], float)
        b = np.vstack(H.fair)
        lo, hi = np.maximum(self.poly.min(0), b.min(0) - 70) - CLIMB - 20, np.minimum(self.poly.max(0), b.max(0) + 70) + CLIMB + 20
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        P = np.stack([X, Y], -1)
        if level.get('round'):                   # a ring: as one polygon it has a seam, which is no edge
            x, y, r0, r1 = level['round']
            r = np.hypot(X - x, Y - y)
            d = np.clip(np.maximum(r - r1, r0 - r), -100, 100)
        else:
            d = Lookup(distance_field([self.poly], 1.0, 100))(P)
        if level.get('cut'):                     # where a ramp leads up through it
            d = np.maximum(d, -Lookup(distance_field([np.asarray(level['cut'], float)], 1.0, 100))(P))
        self.area = Lookup((d, lo[0], lo[1], 1.0))
        if H.h['blocks']:
            walls = np.min([Lookup(distance_field([q], 1.0, 40))(P) for q in H.polys('blocks')], 0)
            d = np.minimum(d, np.maximum(walls, d - self.RIM))
        d = np.pad(d[1:-1, 1:-1], 1, constant_values=9.0)              # closed off where the drawing ends
        self.edge = distance_field([calm(l, 5) for l in contours((d, lo[0], lo[1], 1.0), 0.0, 1.0)], 1.0, EDGE + 60, holes=True)
        self.outline = Lookup(self.edge)

    def jump(self, P):
        """How deep the step is next to each point: from this terrace to the ground just beyond its edge."""
        P = np.asarray(P, float)[..., :2]
        g = lambda v: self.area(P + v) - self.area(P - v)
        n = unit(np.stack([g(np.array([2.0, 0])), g(np.array([0, 2.0]))], -1))
        return np.maximum(self.z - self.H.height(P + n * (1.0 - self.area(P))[..., None]), 0) * (self.area(P) > 0)

    def open(self, P):
        """Whether the ground really drops at the edge nearest to each point: at the top of a ramp it does not."""
        P, walls = np.asarray(P, float)[..., :2], self.H.step()

        def drops(f):
            g = lambda v: f(P + v) - f(P - v)
            n = unit(np.stack([g(np.array([1.5, 0])), g(np.array([0, 1.5]))], -1))
            return self.z - self.H.height(P + n * (3.0 - f(P))[..., None]) > 2.5

        return drops(self.outline) & (drops(self.area) | (walls(P) < 1.0 if walls else False))

    def cakelet(self):
        """This tier as a small cake by itself, for the makers of sides and icing: its edge lies where a cake's edge would."""
        H, q = self.H, copy.copy(self.H)
        f, x0, y0, st = self.edge
        q.F = (f + EDGE, x0, y0, st)
        q.h = {**H.h, 'levels': [dict(area=[[-9e3, -9e3], [9e3, -9e3], [9e3, 9e3], [-9e3, 9e3]], z=self.z)], 'water': [], 'slopes': [], 'mounds': []}
        q.steps, q.near, q.routes, q.z, q.trim = [], [], [], self.z, self
        q.fair = [np.vstack([l[H.d(l) < 14] for l in contours(q.F, EDGE, 2.0)])]
        q.wave, q.wave2 = smooth_noise(f.shape, H.r, 26), smooth_noise(f.shape, H.r, 10)
        return q

    def low(self, l, n, wet=True):
        """The deepest ground along the foot of the step, or the deepest that shows."""
        z = self.H.height(l + n * 3)
        return np.where(self.H.d(l) < 14, np.where(soaked(self.H, l + n * 6), z - (18 if wet else 6), z), 1e9).min()

    def side(self):
        """The cut face: sponge with cream and jam in it, whole and level, not squeezed."""
        q, out = self.cakelet(), []
        for loop in contours(q.F, EDGE, 1.0):
            loop = thin(q, loop, 2.4, 6.0)
            n = q.out(loop)
            deep = self.z - self.low(loop, n) + 1.5
            s = loop_length(loop)
            seen = self.z - np.median(np.where(self.H.d(loop) < 14, self.H.height(loop + n * 3), self.low(loop, n, False)))
            first = max(0.0, 54.75 - seen * 0.62)
            like = np.unique(np.round([first, first + deep] + [np.clip(v, first, first + deep) for a, b, k in LAYERS
                                                                 for v in np.linspace(a, b, 4 if k != 'sponge' else 5)], 3))
            rough = smooth_noise((len(loop), len(like)), q.r, 1.1) * 0.35 + smooth_noise((len(loop), len(like)), q.r, 5) * 0.5
            V = np.empty((len(loop), len(like), 3))
            V[..., :2] = loop[:, None] + n[:, None] * (layer_shape(like)[None] * 0.6 - 0.9 + rough)[..., None]
            V[..., 2] = self.z - 0.6 - (like - first)[None]
            uv = np.stack(np.broadcast_arrays((s / s[-1] * max(1, round(s[-1] / CAKE_H)))[:, None], (1 - like / CAKE_H)[None]), -1)
            light = np.stack(np.broadcast_arrays(s[:, None], -like[None]), -1)
            p = face(sheet(V, True, False, uv, light, False, chart_rows(s)), np.column_stack([n, np.zeros(len(n))]).repeat(len(like), 0))
            out.append(tidy(p.take((self.H.d(p.V)[p.T].min(1) < 11.5) & self.open(p.V[p.T].mean(1)))))
        return merge(out)

    def icing(self, voxel, per):
        """Icing along the edge, low enough for a ball to roll over, with short drips."""
        q = self.cakelet()
        p, m = frosting(q, voxel, int(sum(length_of(l) for l in contours(q.F, EDGE, 1.0)) * per))
        c = p.V[p.T].mean(1)
        n = q.out(c)
        t = np.stack([-n[:, 1], n[:, 0]], 1) * 7
        p = p.take((self.H.d(c) < 11.5) & self.open(c) & self.open(c[:, :2] + t) & self.open(c[:, :2] - t))
        who = islands(p.T)
        c = p.V[p.T].mean(1)
        size = [np.ptp(c[who == i], axis=0).max() for i in range(who.max() + 1)]
        return tidy(p.take((np.array(size) > 25)[who])), m                 # no crumbs where it was cut


def tidy(p):
    p.C = np.unique(p.C, return_inverse=True)[1]
    return p


def soaked(H, P):
    return np.any([in_poly(w, P) for w in H.wet()] or [np.zeros(np.shape(P)[:-1], bool)], 0)


SIDE_PULL = 5.0        # the sides of two terraces that face each other stand this much further in


def terraces(H):
    """Islands that lie at different heights are cakes of their own, highest first."""
    if len(H.fair) < 2 or not H.h['levels']:
        return [H]
    at = [round(float(H.level(p.mean(0))), 3) for p in H.fair]
    out = []
    for i, z in enumerate(sorted(set(at), reverse=True)):
        q = copy.copy(H)
        q.fair, q.z = [p for p, w in zip(H.fair, at) if w == z], z
        q.h = {**H.h, 'levels': [dict(area=[[-9e3, -9e3], [9e3, -9e3], [9e3, 9e3], [-9e3, 9e3]], z=z)]}
        q.r = np.random.default_rng(1000 + H.n * 10 + i)
        q.outline()
        q.wave, q.wave2 = smooth_noise(q.F[0].shape, q.r, 13), smooth_noise(q.F[0].shape, q.r, 5)
        out.append(q)
    pulled = []
    for q in out:
        q.near = [o for o in out if o is not q]
        f, x0, y0, st = q.F
        Y, X = np.mgrid[:f.shape[0], :f.shape[1]] * st
        P = np.stack([X + x0, Y + y0], -1)
        close = np.max([ss(66, 52, o.d(P)) for o in q.near], 0)
        pulled.append((f + SIDE_PULL * ss(15, 30, f) * close, x0, y0, st))
    for q, f in zip(out, pulled):
        q.F = f
    for q in out:
        q.thrift = min(1.0, max(0.5, 2430 / sum(length_of(l) for o in out for l in contours(o.F, EDGE, 4.0))))
    return out


def smooth_noise(shape, r, sigma):
    g = lambda n: np.exp(-2 * (np.pi * np.fft.fftfreq(n) * sigma) ** 2)
    a = np.fft.ifft2(np.fft.fft2(r.standard_normal(shape)) * g(shape[0])[:, None] * g(shape[1])[None]).real
    return a / (2 * a.std())


def in_poly(poly, P):
    x, y = P[..., 0], P[..., 1]
    odd = np.zeros(x.shape, bool)
    for a, b in zip(poly, np.roll(poly, -1, 0)):
        if a[1] != b[1]:
            odd ^= ((a[1] > y) != (b[1] > y)) & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
    return odd


def slot_outline(g, grow=0.0, z=None):
    """The opening under a gate, 18 wide with rounded corners; grow moves its edge outwards."""
    a, b = np.array(g['a'], float), np.array(g['b'], float)
    e, w, r = unit(b - a), np.linalg.norm(b - a) / 2 + 1.5 + grow, 2.0 + grow
    P = []
    for sx, sy, t0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for t in np.radians(t0 + np.linspace(0, 90, 6)):
            P.append((sx * (w - r) + math.cos(t) * r, sy * (9 + grow - r) + math.sin(t) * r))
    P = np.array(P)
    # Points along the straight sides too, so it can follow a slope and take a lightmap.
    P = resample(P, 3.0)
    return (a + b) / 2 + P[:, :1] * e + P[:, 1:] * [-e[1], e[0]]


def circle(x, y, r, n=48):
    a = np.arange(n) / n * 2 * np.pi
    return np.stack([x + np.cos(a) * r, y + np.sin(a) * r], 1)


def fill(loops, inner, keep, lines=()):
    """Triangulate between constraint loops (and open lines) with extra inner points. keep(centroids) -> which triangles stay."""
    P, E = [], []
    for l in loops:
        o = len(P)
        P += [tuple(p) for p in l]
        E += [(o + i, o + (i + 1) % len(l)) for i in range(len(l))]
    for l in lines:
        o = len(P)
        P += [tuple(p) for p in l]
        E += [(o + i, o + i + 1) for i in range(len(l) - 1)]
    P += [tuple(p) for p in inner]
    v, _, f, *_ = geometry.delaunay_2d_cdt([Vector(p) for p in P], E, [], 0, 1e-4)
    V = np.array([tuple(p) for p in v])
    T = np.array([tuple(t) for t in f])
    T = T[keep(V[T].mean(1))]
    c = V[T]
    neg = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]) < 0
    T[neg] = T[neg][:, ::-1]
    return V, T


def scatter(r, x0, y0, x1, y1, step):
    """Slightly jittered grid of points."""
    X, Y = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step * 0.87))
    X[1::2] += step / 2
    P = np.stack([X.ravel(), Y.ravel()], 1)
    return P + r.uniform(-0.12, 0.12, P.shape) * step


def far_from(P, loops, gap):
    """Points not too close to any constraint, so the triangulation has no slivers."""
    ok = np.ones(len(P), bool)
    for l in loops:
        l = resample(l, gap * 1.2)
        for a in range(0, len(P), 4000):
            ok[a:a + 4000] &= ((P[a:a + 4000, None] - l[None]) ** 2).sum(-1).min(1) > gap * gap
    return P[ok]


def along(loops, P):
    """For each point: nearest loop, arc length along it, distance to it."""
    best = np.full(len(P), 1e18)
    who, s = np.zeros(len(P), int), np.zeros(len(P))
    for i, l in enumerate(loops):
        a, e = l, np.roll(l, -1, 0) - l
        L2 = (e ** 2).sum(1)
        at = np.concatenate([[0], np.cumsum(np.sqrt(L2))])
        for c in range(0, len(P), 3000):
            q = P[c:c + 3000, None, :2] - a[None]
            t = clamp01((q * e).sum(-1) / L2)
            d2 = ((q - t[..., None] * e) ** 2).sum(-1)
            j = d2.argmin(1)
            row = np.arange(len(j))
            m = d2[row, j] < best[c:c + 3000]
            k = np.nonzero(m)[0] + c
            best[k], who[k] = d2[row, j][m], i
            s[k] = (at[j] + t[row, j] * np.sqrt(L2[j]))[m]
    return who, s, np.sqrt(best)


def thin(H, loop, bend, straight):
    """Fewer points where an outline runs straight."""
    n = H.out(loop)
    step = np.linalg.norm(np.roll(loop, -1, 0) - loop, axis=1).mean()
    k = max(1, int(round(9 / step)))
    turn = sum(((np.roll(n, i, 0) - n) ** 2).sum(-1) for i in (-k, k)) > 0.004
    keep, last = [0], 0.0
    for i in range(1, len(loop)):
        if i * step - last >= (bend if turn[i] else straight) - step / 2 and (len(loop) - i) * step > bend * 0.6:
            keep.append(i)
            last = i * step
    return loop[keep]


def thrift(H):
    """1 for most holes, less for cakes with a very long edge, whose trimmings get simpler to keep the file small."""
    if not hasattr(H, 'thrift'):
        H.thrift = min(1.0, max(0.5, 2700 / sum(length_of(l) for l in contours(H.F, EDGE, 4.0))))
    return H.thrift


def chart_rows(s, most=640):
    """Lightmap chart for each ring of a loop, given arc length s (one longer than the rings)."""
    pieces = math.ceil(s[-1] / most)
    return np.minimum(((s[:-1] + s[1:]) / 2 / s[-1] * pieces).astype(int), pieces - 1)


def length_of(l):
    return np.linalg.norm(np.roll(l, -1, 0) - l, axis=1).sum()


# ── Turf and the things set into it ─────────────────────────────────────────

MOW = 42.0
MOW_DIR = np.array([math.cos(math.radians(24)), math.sin(math.radians(24))])
SUN_WAY = np.array([-0.79, 0.62])       # where studio()'s sun stands, on the board


def mown(H, x0, y0, x1, y1):
    """Pairs of lines where one mown stripe turns into the next. Stripes change at half multiples of MOW."""
    out, w = [], np.array([-MOW_DIR[1], MOW_DIR[0]])
    q = np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)]) @ MOW_DIR
    c = np.array([(x0 + x1) / 2, (y0 + y1) / 2])
    R = math.hypot(x1 - x0, y1 - y0)
    for i in range(int(q.min() / MOW) - 1, int(q.max() / MOW) + 2):
        for e in (-1.6, 1.6):
            o = MOW_DIR * ((i + 0.5) * MOW + e) + w * (c @ w)
            l = o + w * np.arange(-R, R, 9.0)[:, None]
            l = l[H.d(l) < 10.5]
            # Only unbroken runs become lines.
            for run in np.split(l, np.nonzero(np.linalg.norm(np.diff(l, axis=0), axis=1) > 9.5)[0] + 1):
                if len(run) > 1:
                    out.append(run)
    return out


def pool_on(H, pool, ledge):
    """Whether a pool lies on top of a ledge."""
    (x0, y0), (x1, y1) = pool.min(0), pool.max(0)
    P = np.stack(np.meshgrid(np.arange(x0, x1, 5.0), np.arange(y0, y1, 5.0)), -1).reshape(-1, 2)
    P = P[in_poly(pool, P) & (H.d(P) < 0)]
    return len(P) > 0 and (ledge.area(P) < 0).mean() > 0.5


def turf(H):
    """The playing surface, cut where something else takes over. Returns {turf, slope, mound}."""
    h, r = H.h, H.r
    outer = contours(H.F, 11.0, 6.0)
    cup = circle(*h['cup'], 16.4, 48)
    cuts = H.wet() + H.polys('sand') + H.polys('ice') + H.belts() + H.holes()
    lines = outer + [cup] + [resample(p, 5.0) for p in cuts]
    tilted = []
    for s in H.areas('slopes'):
        # Widen across the lane so the whole width belongs to the slope.
        lines.append(resample(s, 8.0))
        tilted.append(s)
    for m in h['mounds']:
        for k in (0.0, 0.5, 1.0):
            lines.append(circle(m['x'], m['y'], m['r0'] * (1 - k) + m['r1'] * k, 72))
    walls = H.step()
    if walls:
        # The ground jumps under the walls, so there it stops short.
        for p in H.polys('blocks'):
            lines += contours(distance_field([p], 1.0, 8), -3.0, 5.0)
    creases = []
    for l in H.ledges():
        for q in (-0.35, 0.35):
            for c in contours(l.area.F, q, 3.0):
                c = np.vstack([c, c[:1]])
                c = c[(H.d(c) < 10) & (walls(c) > -3 if walls else True) & l.open(c)]
                creases += [run for run in np.split(c, np.nonzero(np.linalg.norm(np.diff(c, axis=0), axis=1) > 4.5)[0] + 1) if len(run) > 1]
    b = np.vstack(outer)
    for l in h['levels']:
        if l.get('to') is not None:
            v, a = np.asarray(l['v'], float), np.asarray(l['area'], float)
            w = np.array([-v[1], v[0]])
            for e in ((a @ v).min(), (a @ v).max()):
                c = v * e + w * np.arange(-2000, 2000, 8.0)[:, None]
                c = c[(H.d(c) < 10) & (np.abs(c @ w - np.clip(c @ w, (a @ w).min(), (a @ w).max())) < 0.01)]
                if walls:
                    c = c[walls(c) > 1]
                for run in np.split(c, np.nonzero(np.linalg.norm(np.diff(c, axis=0), axis=1) > 8.5)[0] + 1):
                    if len(run) > 1:
                        creases.append(run)
    P = scatter(r, *b.min(0), *b.max(0), 13.0)
    for m in h['mounds']:
        q = scatter(r, m['x'] - m['r1'], m['y'] - m['r1'], m['x'] + m['r1'], m['y'] + m['r1'], 5.0)
        inside = np.hypot(*(q - [m['x'], m['y']]).T) < m['r1']
        P = np.vstack([P[np.hypot(*(P - [m['x'], m['y']]).T) >= m['r1']], q[inside]])
    mow = mown(H, *b.min(0), *b.max(0))
    P = far_from(P[H.d(P) < 9], lines, 2.6)
    P = P[np.abs((P @ MOW_DIR) % MOW - MOW / 2) < MOW / 2 - 4]
    for l in H.ledges():
        P = P[np.abs(l.area(P)) > 2.5]

    # The ledges each pool lies at the foot of, not on.
    foot = [[l for l in H.ledges() if not pool_on(H, p, l)] for p in H.wet()]

    def keep(c):
        ok = (H.d(c) < 10.9) & (np.hypot(*(c - h['cup']).T) > 16.2)
        # Water at the foot of a ledge reaches under it, but does not cut the turf on top.
        for i, p in enumerate(cuts):
            ok &= ~in_poly(p, c) | (np.any([(l.area(c) < -0.33) & l.open(c) for l in foot[i]] or [np.zeros(len(c), bool)], 0) if i < len(foot) else False)
        if walls:
            ok &= walls(c) > -2.98
        for l in H.ledges():
            ok &= (np.abs(l.area(c)) > 0.33) | ~l.open(c)
        return ok

    V, T = fill(lines, P, keep, mow + creases)
    ground = H.beside(V)
    z = H.height(ground)
    if H.ledges():
        T = T[np.ptp(z[T], axis=1) < 12]          # under the ends of the rims a few would hang down the step
    # Mown stripes: fibres combed to and fro, so each stripe catches the light a little differently.
    lane = V @ MOW_DIR / MOW
    way = np.clip(np.abs((lane % 2) - 1) * 2 - 1, -1, 1)
    way = np.clip(way * MOW / 3.2, -1, 1)
    N = unit(H.up(ground) + np.append(SUN_WAY, 0) * way[:, None] * 0.15)
    whole = Part(np.column_stack([V, z]), T, (V * U)[T] * [1, -1], (V * [1, -1])[T], None, N)
    c = V[T].mean(1)
    kind = np.zeros(len(T), int)
    for s in H.areas('slopes'):
        kind[in_poly(s, c)] = 1
    for m in h['mounds']:
        kind[np.hypot(*(c - [m['x'], m['y']]).T) < m['r1']] = 2
    return {n: whole.take(kind == i) for i, n in enumerate(('turf', 'slope', 'mound')) if (kind == i).any()}


def patch(H, poly, step, z_of, spill=2.0, uv=None, cuts=()):
    """Something poured onto the turf inside poly: z_of(e, P) gives its height, e = distance in from its rim. cuts: left open."""
    f = distance_field([poly], 1.5, 12)
    rim = contours(f, spill, step)
    mid = contours(f, -3.0, step)
    clip = contours(H.F, 11.0, 6.0)
    cuts = [c for c in cuts if (c.max(0) > np.min(poly, 0)).all() and (c.min(0) < np.max(poly, 0)).all()]
    lines = rim + mid + clip + [resample(c, 5.0) for c in cuts]
    b = np.vstack(rim)
    P = scatter(H.r, *b.min(0), *b.max(0), step)
    g = Lookup(f)
    P = far_from(P[g(P) < spill - 1], lines, step * 0.45)
    V, T = fill(lines, P, lambda c: (g(c) < spill - 0.02) & (H.d(c) < 10.9) & ~np.any([in_poly(q, c) for q in cuts] or [np.zeros(len(c), bool)], 0))
    z = z_of(spill - g(V), V) + H.height(V)
    UV = (V * U)[T] * [1, -1] if uv is None else uv(V)[T]
    return Part(np.column_stack([V, z]), T, UV, (V * [1, -1])[T])


class Lookup:
    def __init__(self, f):
        self.F = f

    def __call__(self, P, A=None):
        return Hole.grid(self, self.F[0] if A is None else A, P)


def sand(H):
    """Brown sugar in low, rippled heaps, with loose crystals spilled round the rim."""
    def z(e, P):
        ripple = np.sin((P @ [0.83, 0.56]) / 3.6 + 2.2 * H.grid(H.wave, P))
        return -0.5 + 1.5 * ss(0, 5, e) + 1.5 * ss(3, 26, e) + (0.38 * ripple + 0.4 * H.grid(H.wave2, P)) * ss(2, 10, e)

    out = [patch(H, p, 3.2, z) for p in H.polys('sand')]
    cube = np.array([(x, y, w) for x in (-1, 1) for y in (-1, 1) for w in (-1, 1)], float)
    quads = np.array([(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    for p in H.polys('sand'):
        rim = resample(p, 1.0)
        g = Lookup(distance_field([p], 1.5, 20))
        for _ in range(int(len(rim) / 3.6)):
            q = rim[H.r.integers(len(rim))] + H.r.normal(0, 3.2, 2)
            if not -1 < g(q) < 11 or H.d(q) > -2 or math.hypot(*(q - H.h['cup'])) < 24:
                continue
            Q, _ = np.linalg.qr(H.r.normal(size=(3, 3)))
            size = H.r.uniform(0.35, 0.95)
            V = cube * size * H.r.uniform(0.7, 1.1, 3) @ Q.T
            T = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
            # Hard facets: every triangle keeps its own corners.
            V, T = V[T].reshape(-1, 3), np.arange(len(T) * 3).reshape(-1, 3)
            uv = V[T][..., :2] * U + H.r.random(2)
            out.append(face(Part(V + [*q, float(H.height(q)) + size * 0.7], T, uv, V[T][..., :2] * 0.7), V))
    return merge(out)


def ice(H):
    return merge([patch(H, p, 9.0, lambda e, P: -0.4 + 0.8 * ss(0, 3.4, e), 1.0,
                        cuts=H.wet() + H.holes() + ([circle(*H.h['cup'], 16.4, 48)] if in_poly(p, np.array(H.h['cup'], float)) else [])) for p in H.polys('ice')])


def belt(H):
    """Conveyor belts: flush with the turf, u once per 60 units the way they run (the game scrolls it)."""
    out = []
    for s, a in zip(H.h['belts'], H.belts()):
        v = np.asarray(s['v'], float)
        w = np.array([-v[1], v[0]])
        t, q = np.asarray(s['area'], float) @ v, np.asarray(s['area'], float) @ w
        n = max(1, round(np.ptp(q) / 60))
        uv = lambda P: np.stack([(P @ v - t.min()) / 60, -(P @ w - q.min()) / np.ptp(q) * n], -1)
        out.append(patch(H, a, 9.0, lambda e, P: 0.4 * ss(0, 2.5, e) - 0.4, 0.5, uv, H.wet() + H.holes()))
    return merge(out)


def sweep(rows, closed, s, tile=38.0):
    """A strip of candy through rows [j, i, 3] (across, along). s: length along it, one longer when closed."""
    P = np.stack(rows, 1)
    across = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[0], axis=0), axis=1))])
    turns = max(1, round(s[-1] / tile)) / s[-1] if closed else 1 / tile
    uv = np.stack(np.broadcast_arrays((s * turns)[:, None], across[None] / tile), -1)
    return sheet(P, closed, False, uv, np.stack(np.broadcast_arrays(s[:, None], across[None]), -1), charts=chart_rows(s) if closed else None)


def loop_length(l):
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(l, -1, 0) - l, axis=1))])


def trim(H):
    """Candy-cane edging: a ring round every disc, a frame round every gate's slot, a bar across both ends of a belt.
    Low enough for the ball to roll over."""
    out = []
    up = lambda p: face(p, np.tile([0.0, 0, 1], (len(p.V), 1)))
    on = lambda P, z: np.column_stack([P, H.height(P) + z])
    for d in H.h['discs'] + H.rides():
        prof = [(0.45, -4.0), (0.5, -0.3), (0.95, 0.35), (2.0, 0.75), (3.6, 0.85), (5.2, 0.62), (6.3, 0.05), (6.6, -0.8)]
        ring = lambda o: circle(d['x'], d['y'], d['r'] + o, 128)
        out.append(up(sweep([on(ring(o), z) for o, z in prof], True, loop_length(ring(3)))))
    for g in H.h['gates']:
        prof = [(0.0, -3.0), (0.05, -0.2), (0.5, 0.35), (1.3, 0.65), (2.3, 0.55), (3.1, 0.05), (3.3, -0.7)]
        base = slot_outline(g)
        # Straight out from each point: the corners are round, so nothing crosses.
        f = Lookup(distance_field([base], 0.5, 8))
        n = unit(np.stack([f(base + [0.8, 0]) - f(base - [0.8, 0]), f(base + [0, 0.8]) - f(base - [0, 0.8])], -1))
        out.append(up(sweep([on(base + n * o, z) for o, z in prof], True, loop_length(base))))
    for s, a in zip(H.h['belts'], H.belts()):
        v = np.asarray(s['v'], float)
        w = np.array([-v[1], v[0]])
        t, q = np.asarray(s['area'], float) @ v, a @ w
        prof = [(-3.4, -0.8), (-3.1, 0.05), (-1.9, 0.62), (0.0, 0.85), (1.9, 0.62), (3.1, 0.05), (3.4, -0.8)]
        for end in (t.min(), t.max()):
            line = v * end + w * np.arange(q.min(), q.max() + 0.1, 3.0)[:, None]
            dry = ~np.any([Lookup(distance_field([p], 1.5, 12))(line) < 1.0 if len(p) else [] for p in H.wet()] or [np.zeros(len(line), bool)], 0)
            for run in np.split(np.arange(len(line)), np.nonzero(np.diff(dry.astype(int)))[0] + 1):
                if dry[run[0]] and len(run) > 1:
                    L = line[run]
                    out.append(up(sweep([on(L + v * o, z) for o, z in prof], False, np.arange(len(L)) * 3.0)))
    return merge(out)


def slot(H):
    """What lies below the openings: a dark well for each gate to sink into, and a dark ledge under the edge of each disc."""
    out = []
    dark = lambda p: Part(p.V, p.T, np.stack([p.UV[..., 0], 0.60 + 0.3 * (p.UV[..., 1] * 0.35 % 1)], -1), p.L, p.C, p.N)
    for g in H.h['gates']:
        base = slot_outline(g, 0.1)
        c = (np.array(g['a'], float) + g['b']) / 2
        z = H.height(base)
        rows = [np.column_stack([base, z + q]) for q in (-2.5, -10, -24, -40, -54)]
        p = sweep(rows, True, loop_length(base), 60.0)
        out.append(face(dark(p), np.column_stack([c - p.V[:, :2], np.zeros(len(p.V))])))
        floor = sweep([np.column_stack([c + (base - c) * k, z - 54]) for k in (1.0, 0.5, 0.02)], True, loop_length(base), 60.0)
        out.append(face(dark(floor), np.tile([0.0, 0, 1], (len(floor.V), 1))))
    for d in H.h['discs']:
        ring = [circle(d['x'], d['y'], d['r'] + o, 96) for o in (0.6, -6, -20)]
        p = sweep([np.column_stack([q, H.height(q) - 4.0]) for q in ring], True, loop_length(ring[0]), 60.0)
        out.append(face(dark(p), np.tile([0.0, 0, 1], (len(p.V), 1))))
    for d in H.rides():
        # The cup hangs below the floor and rides along, so the whole of it stands over a pit.
        c = np.array([d['x'], d['y']], float)
        z, ring = float(H.height(c)), circle(*c, d['r'] + 0.6, 128)
        p = sweep([np.column_stack([ring, np.full(128, z + q)]) for q in (-3.5, -9, -20, -PIT)], True, loop_length(ring), 60.0)
        out.append(face(dark(p), np.column_stack([c - p.V[:, :2], np.zeros(len(p.V))])))
        p = sweep([np.column_stack([c + (ring - c) * k, np.full(128, z - PIT)]) for k in (1.0, 0.75, 0.5, 0.25, 0.01)], True, loop_length(ring), 60.0)
        out.append(face(dark(p), np.tile([0.0, 0, 1], (len(p.V), 1))))
    for t in H.h['trains']:
        lines = [track_line(t['track'], q)[:-1] for q in (-BED - 0.4, -BED + 0.3, 0, BED - 0.3, BED + 0.4)]
        rows = [np.column_stack([l, H.height(l) + z]) for l, z in zip(lines, (-0.2, -BED_Z, -BED_Z, -BED_Z, -0.2))]
        p = sweep(rows, True, loop_length(lines[2]), 60.0)
        out.append(face(dark(p), np.tile([0.0, 0, 1], (len(p.V), 1))))
    return merge(out)


def boost(H):
    out = []
    for s in H.h['boosts']:
        a, v = np.asarray(H.tuck(s['area']), float), np.asarray(s['v'], float)
        w = np.array([-v[1], v[0]])
        t, q = a @ v, np.asarray(s['area'], float) @ w
        nu, nv = max(1, round(np.ptp(t) / 46)), max(1, round(np.ptp(q) / 46))
        uv = lambda P: np.stack([(P @ v - t.min()) / np.ptp(t) * nu, -(P @ w - q.min()) / np.ptp(q) * nv], -1)
        out.append(patch(H, a, 9.0, lambda e, P: -0.5 + 1.0 * ss(0, 3, e), 0.5, uv))
    return merge(out)


def ramp(H):
    """A springboard. The game keeps the ball at height 0 on it, so it may only rise a little towards the lip."""
    out = []
    for s in H.h['jumps']:
        a, v = np.asarray(H.tuck(s['area']), float), np.asarray(s['v'], float)
        t = a @ v

        def z(e, P):
            k = clamp01((P @ v - t.min()) / np.ptp(t))
            return -0.6 + (0.9 + RAMP_H * k ** 1.6) * ss(0, 2.0, e)

        q = np.asarray(s['area'], float) @ [-v[1], v[0]]
        n = max(1, round(np.ptp(q) / 65))
        uv = lambda P: np.stack([np.clip((P @ v - t.min()) / np.ptp(t), 0.004, 0.996), -(P @ [-v[1], v[0]] - q.min()) / np.ptp(q) * n], -1)
        out.append(patch(H, a, 5.0, z, 0.5, uv))
    return merge(out)


def drink(H):
    """The liquid itself, a little below the turf, creeping up where it meets the bank."""
    out = []
    for p in H.wet():
        f = distance_field([p], 1.5, 12)
        g = Lookup(f)
        lines = contours(f, 1.5, 5.0) + contours(f, -2.0, 5.0)
        b = np.vstack(lines)
        P = scatter(H.r, *b.min(0), *b.max(0), 14.0)
        P = far_from(P[g(P) < -3], lines, 4.0)
        V, T = fill(lines, P, lambda c: (g(c) < 1.48) & (H.d(c) < 10.6))
        level = H.height(V)
        if H.ledges():             # a pool at the foot of a step lies on the lower side
            n = unit(np.stack([g(V + [1.5, 0]) - g(V - [1.5, 0]), g(V + [0, 1.5]) - g(V - [0, 1.5])], -1))
            level = np.min([H.height(V - n * np.maximum(g(V) + q, 0)[:, None]) for q in (3, 9, 15)], 0)
        z = level - 6.0 + 1.3 * np.exp(-np.maximum(-g(V), 0) / 1.6)
        out.append(Part(np.column_stack([V, z]), T, (V * U)[T] * [1, -1], (V * [1, -1])[T]))
    return merge(out)


# ── Candy: rails and blocks ─────────────────────────────────────────────────

def calm(P, times):
    for _ in range(times):
        P = P * 0.5 + (np.roll(P, 1, 0) + np.roll(P, -1, 0)) * 0.25
    return P


def kinks(H):
    """Sharp corners where a wall pokes into the fairway: (corner, unit vector away from the fairway, half the turn)."""
    out = []
    for p in H.fair:
        x, y = p.T
        way = np.sign((x * np.roll(y, -1) - np.roll(x, -1) * y).sum())
        for a, b, c in zip(np.roll(p, 1, 0), p, np.roll(p, -1, 0)):
            e, f = unit(b - a), unit(c - b)
            turn = math.atan2(e[0] * f[1] - e[1] * f[0], e @ f) * way
            if turn < -0.35:
                n = unit(np.array([e[1] + f[1], -e[0] - f[0]])) * way
                out.append((b, n, -turn / 2))
    return out


def rail(H):
    """One twisted candy cane round every outline, its inner side on the outline at ball height."""
    out = []
    M = 20 if H.near else 22
    for loop in contours(H.F, RAIL_R, 1.0):
        loop = thin(H, calm(loop, 6), 3.6, 7.5)
        # Sharp corners become a clean mitre: one ring exactly on the corner of the path.
        sharp = np.zeros(len(loop))
        n = H.out(loop)
        for c, o, h in kinks(H):
            C = c + o * RAIL_R / math.cos(h)
            d = np.hypot(*(loop - C).T)
            if d.min() > 6:
                continue
            i = int(d.argmin())
            order = np.roll(np.arange(len(loop)), -i - len(loop) // 2)       # start far from this corner
            loop, n, sharp, d = loop[order], n[order], sharp[order], d[order]
            near = np.nonzero((d < 5) & (sharp == 0))[0]
            i = int(d.argmin()) if not len(near) else near[0]
            keep = np.ones(len(loop), bool)
            keep[near] = False
            k = keep[:i].sum()
            loop, n, sharp = (np.insert(A[keep], k, v, 0) for A, v in ((loop, C), (n, o), (sharp, h)))
        # Where a divider ends, its two corners are close together: there the cane turns round smoothly instead.
        hinge = np.zeros(len(loop), bool)
        tips = np.nonzero(sharp)[0]
        for i in tips:
            hinge[i] = any(j != i and np.hypot(*(loop[i] - loop[j])) < 40 for j in tips)
        for i in np.nonzero(hinge)[0]:
            # A round turn leaves the very corner of the wall bare; leaning out a little halves that.
            loop = loop - n[i] * 2.2 * np.exp(-((loop - loop[i]) ** 2).sum(1) / 90)[:, None]
        # Where two lanes run close together, both canes get a little thinner so they lie side by side.
        room = np.max([H.d(loop + n * k) for k in range(0, 15, 2)], 0)
        R = np.minimum(RAIL_R, room / 2 - 0.15)
        R = np.minimum(R, calm(R, 30))
        P = loop - n * ((RAIL_R - R) / np.cos(sharp))[:, None]
        N = len(P)
        ahead, behind = unit(np.roll(P, -1, 0) - P), unit(P - np.roll(P, 1, 0))
        # Tangents never look across a corner, except on the corner itself.
        T = np.where((np.roll(sharp, -1) > 0)[:, None], behind, np.where((np.roll(sharp, 1) > 0)[:, None], ahead, ahead + behind))
        T = unit(np.where((sharp > 0)[:, None], ahead + behind, T))
        side = np.stack([-T[:, 1], T[:, 0]], 1)
        seg = np.linalg.norm(np.roll(P, -1, 0) - P, axis=1)
        FAN = 9
        seg = seg + np.where(hinge, 14.0, 0)                # room for the stripes to wind round the turn
        s = np.concatenate([[0], np.cumsum(seg)])
        turns = max(1, round(s[-1] / 75.4))
        u = s / s[-1] * turns
        a = np.arange(M) / M
        th = a * 2 * np.pi - np.pi / 2                    # the seam lies underneath
        t = np.arange(N) / N * 2 * np.pi
        wob = sum(np.sin(t * k + q) for k, q in zip(H.r.integers(3, 14, 5), H.r.uniform(0, 6.3, 5))) / 5
        lobe = 1 + 0.022 * np.cos(2 * np.pi * (2 * (u[:N, None] + a[None]) - 0.28)) - 0.004 + 0.012 * wob[:, None]
        rr = R[:, None] * lobe
        X = np.cos(th)[None] * rr
        # Mitre: stretch across the tube in bends so the walls keep their distance.
        nxt = ahead
        mitre = 1 / np.where(sharp > 0, np.cos(sharp), np.clip((nxt * T).sum(1), 0.8, 1))
        V = np.empty((N, M, 3))
        V[..., :2] = P[:, None] + side[:, None] * (X * mitre[:, None])[..., None]
        V[..., 2] = (H.brim(P) + RAIL_Z + 0.25 * np.roll(wob, 40))[:, None] + np.sin(th)[None] * rr
        if H.ledges():
            # Where it climbs a step the cane leans back, so that it stays as thick as it is.
            h = H.brim(P)
            lean = np.arctan(calm((np.roll(h, -1) - np.roll(h, 1)) / np.maximum(np.linalg.norm(np.roll(P, -1, 0) - np.roll(P, 1, 0), axis=1), 0.1), 2))
            V[..., :2] -= T[:, None] * (np.sin(th)[None] * rr * np.sin(lean)[:, None])[..., None]
            V[..., 2] -= np.sin(th)[None] * rr * (1 - np.cos(lean))[:, None]
        for q in np.nonzero(sharp)[0]:
            for way in (-1, 1):
                for j in range(1, 40):
                    i = (q + way * j) % N
                    if sharp[i] or np.hypot(*(P[i] - P[q])) > 34:
                        break
                    past = ((V[i, :, :2] - P[q]) @ T[q]) * -way
                    move = np.maximum(past, 0) / max(T[i] @ T[q], 0.2)
                    V[i, :, :2] += T[i] * (move * way)[:, None]
        # On the inside of tight bends rings overtake each other; close them up into a crease.
        for _ in range(60):
            e = np.roll(V, -1, 0) - V
            bad = (e[..., :2] * nxt[:, None]).sum(-1) < 0
            if not bad.any():
                break
            mid = (V + np.roll(V, -1, 0)) / 2
            hit = bad | np.roll(bad, 1, 0)
            V = np.where(bad[..., None], mid, V)
            V = np.where((np.roll(bad, 1, 0) & ~bad)[..., None], np.roll(mid, 1, 0), V)
        # A round turn: the outer half of the ring swings about the corner, the inner half stays in the crease.
        rings, at, mids = [], [], []
        for i in range(N):
            if not hinge[i]:
                rings.append(V[i]); at.append(s[i]); mids.append(P[i])
                continue
            o = n[i]
            inner = X[i] * (side[i] @ o) > 0
            a0, a1 = (math.atan2(e[1], e[0]) for e in (behind[i], ahead[i]))
            a1 = a0 + (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
            for j in range(FAN):
                w = a0 + (a1 - a0) * j / (FAN - 1)
                ring = V[i].copy()
                ring[:, :2] = P[i] + np.where(inner[:, None], o * (np.abs(X[i]) / np.cos(sharp[i]))[:, None], np.array([-math.sin(w), math.cos(w)]) * X[i][:, None])
                rings.append(ring); at.append(s[i] + 14.0 * j / (FAN - 1)); mids.append(P[i])
        V, P = np.array(rings), np.array(mids)
        s = np.array(at + [s[-1]])
        u = s / s[-1] * turns
        uv = np.stack(np.broadcast_arrays(u[:, None], np.arange(M + 1)[None] / M), -1)
        light = np.stack(np.broadcast_arrays(s[:, None], np.arange(M + 1)[None] / M * 66), -1)
        p = sheet(V, True, True, uv, light, False, chart_rows(s))
        middle = np.column_stack([P, H.brim(P) + RAIL_Z])
        out.append(face(p, p.V - middle.repeat(M, 0)))
    return merge(out)


def sparse(l, most=9.0):
    """An outline with fewer points where it runs straight; its bends keep them all."""
    k = 4
    a, b = unit(l - np.roll(l, k, 0)), unit(np.roll(l, -k, 0) - l)
    bend = (a * b).sum(1) < 0.9992
    bend = np.any([np.roll(bend, i) for i in range(-3, 4)], 0)
    step = np.linalg.norm(np.roll(l, -1, 0) - l, axis=1)
    keep, run = [], most
    for i in range(len(l)):
        if bend[i] or run >= most:
            keep.append(i)
            run = 0.0
        run += step[i]
    return l[keep]


def joined(polys):
    """One outline round shapes that overlap, without the edges inside."""
    if len(polys) < 2:
        return polys
    f = distance_field(polys, 1.0, 14)
    Y, X = np.mgrid[:f[0].shape[0], :f[0].shape[1]] * f[3]
    P = np.stack([X + f[1], Y + f[2]], -1)
    each = [Lookup(distance_field([q], 1.0, 14)) for q in polys]
    return contours((np.min([g(P) for g in each], 0), *f[1:]), 0.0, 1.0)


def blocks(H):
    """Walls inside the lane: solid pieces of the same pulled candy, thick and rounded, stripes running right over them."""
    out, tucked, curved = [], [], []
    for poly in H.polys('blocks'):
        poly = poly.copy()
        if len(poly) > 20 and len(poly) % 2 == 0:
            # strip() makes a curved wall of two lines side by side, there and back.
            m = len(poly) // 2
            wide = np.linalg.norm(poly[:m] - poly[m:][::-1], axis=1)
            if np.ptp(wide) < 1.0 and wide.mean() < 40 and length_of(poly) > 6 * wide.mean():
                c = resample_open((poly[:m] + poly[m:][::-1]) / 2, 1.0)
                c = np.vstack([c[0] + (c[0] - c[1]) * np.arange(12, 0, -1)[:, None], c, c[-1] + (c[-1] - c[-2]) * np.arange(1, 13)[:, None]])
                curved.append((Lookup(distance_field([poly], 1.0, 20)), c, unit(np.gradient(c, axis=0)), np.arange(len(c)) * 1.0 + 200 * len(curved)))
        d = H.d(poly)
        edge = np.abs(d) < 3
        poly[edge] += H.out(poly[edge]) * 11        # tuck the end under the rail
        tucked.append(poly)
    bars = []
    for q in tucked if H.ledges() else []:
        side = np.roll(q, -1, 0) - q
        a = unit(side[np.linalg.norm(side, axis=1).argmax()])
        w = np.array([-a[1], a[0]])
        area = abs((q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]).sum()) / 2
        if area > 0.9 * np.ptp(q @ w) * np.ptp(q @ a):
            bars.append((Lookup(distance_field([q], 1.0, 20)), w, (q @ w).min() + 0.5, (q @ w).max() - 0.5))
    # Walls that hold up a hill are one piece: a slit where two of them meet would be deep and black.
    for poly in [tucked] if H.step() is not None and tucked else [[q] for q in tucked]:
        # Round the corners a little: open the shape by a disc.
        core = distance_field(joined(poly), 1.0, 14)
        f = distance_field(contours(core, -4.5, 1.0), 1.0, 20)
        f = (f[0] - 4.5, *f[1:])
        g = Lookup(f)
        deep = -f[0].min()
        W = min(11.0, deep * 0.94)
        top = 11.0
        insets = [q for q in (0.0, 0.5, 1.3, 2.5, 4.2, 6.5, 9.5) if q < deep - 0.8]
        # Very long walls get by with fewer triangles.
        wide = float(np.clip(sum(length_of(l) for l in contours(f, 0.0, 4.0)) / 1800, 1, 1.8))
        # Closely spaced where it bends tightly, or neighbouring lines would cross.
        lines = [sparse(l) for q in insets for l in contours(f, -q - 0.02, (1.7 if q < 1 else 2.6) * wide)]
        b = np.vstack(lines)
        P = scatter(H.r, *b.min(0), *b.max(0), 7.0 * wide)
        P = far_from(P[g(P) < -insets[-1] - 1], lines, 2.5)
        V, T = fill(lines, P, lambda c: g(c) < 0.4)
        q = clamp01((-g(V) - 0.1) / W)          # exactly 0 on the rim, where the sides join
        dome = (1 - (1 - q) ** 2.5) ** (1 / 2.5)
        z = RAIL_Z + top * dome + 0.35 * H.grid(H.wave2, V) * q
        slope = lambda P: unit(np.stack([g(P + [1.5, 0]) - g(P - [1.5, 0]), g(P + [0, 1.5]) - g(P - [0, 1.5])], -1))
        steps = H.step() is not None
        # A wall between two levels belongs to the higher one.
        def over(P):
            if not steps:
                return H.height(P)
            z = H.height(P - slope(P) * np.clip(g(P) + 2, 0, 3)[:, None])
            if H.ledges():
                # A straight wall stands as high as the highest ground across its width, a rim as high as its tier.
                for q, across, lo_, hi_ in bars:
                    for k in np.linspace(lo_, hi_, 7):
                        z = np.where(q(P) < 0.6, np.maximum(z, H.height(P + across * (k - P @ across)[:, None])), z)
                for e in H.ledges():
                    z = np.where(e.outline(P) < 0.9, np.maximum(z, e.z), z)
            return z

        if H.ledges():
            # Where a wall on a ramp meets one on the terrace the last bit of height comes gradually.
            rough_ = over
            ring = np.array([(0, 0)] + [(math.cos(a) * q, math.sin(a) * q) for q in (5, 10) for a in np.arange(8) * math.pi / 4])

            def over(P):
                w = np.stack([g(P + o) < 0.5 for o in ring]) | (np.arange(len(ring)) == 0)[:, None]
                return (np.stack([rough_(P + o) for o in ring]) * w).sum(0) / w.sum(0)

        lid = np.column_stack([V, z + over(V)])
        # Below the widest line the sides curve in a little and disappear into the turf.
        side = []
        for l in map(sparse, contours(f, -0.02, 1.7 * wide)):
            n = unit(np.stack([g(l + [1.5, 0]) - g(l - [1.5, 0]), g(l + [0, 1.5]) - g(l - [0, 1.5])], -1))
            rows = [(0.0, RAIL_Z), (0.1, 6.0), (0.55, 2.6), (1.4, -0.4), (2.4, -2.0)]
            if steps:
                hi, lo = over(l), H.height(l + n * 3)
                if H.ledges():
                    lo = np.where(soaked(H, l + n * 3), lo - 8, lo)          # down into the stream
                    for e in H.ledges():                                     # below a rim there is cake
                        lo = np.where((e.outline(l) < 0.9) & (np.abs(e.z - hi) < 5), hi, lo)
                lo = np.minimum(lo, hi)
                tall = [hi + RAIL_Z] + [hi + RAIL_Z + (lo + 6.0 - hi - RAIL_Z) * k for k in (0.25, 0.5, 0.75, 1.0)]
                rows = list(zip((0.0, 0.03, 0.06, 0.08, 0.1), tall)) + [(i, lo + zz) for i, zz in rows[2:]]
                side.append(np.stack([np.column_stack([l - n * i, zz]) for i, zz in rows], 1))
                continue
            side.append(np.stack([np.column_stack([l - n * i, H.height(l) + zz]) for i, zz in rows], 1))

        def stripes(p):
            x, y, zz = p[..., 0].copy(), -p[..., 1], p[..., 2]
            for f_, c, t, s_ in curved:
                # Along a curved wall the stripes wind round it as they do round a straight one.
                here = f_(p) < 1.5
                q = p[..., :2][here]
                i = np.concatenate([((e[:, None] - c[None]) ** 2).sum(-1).argmin(1) for e in np.array_split(q, len(q) // 2000 + 1)]) if len(q) else np.zeros(0, int)
                off = q - c[i]
                x[here], y[here] = s_[i] + (off * t[i]).sum(1), off[:, 1] * t[i, 0] - off[:, 0] * t[i, 1]
            return np.stack([x + 0.5 * zz - 0.3 * y, 1.3 * y + 0.5 * zz], -1) / 75.4

        a = Part(lid, T, stripes(lid)[T], (V * [1, -1])[T])
        walls = []
        for S in side:
            C = np.concatenate([S, S[:1]])
            s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C[:, 0], axis=0), axis=1))])
            light = np.stack(np.broadcast_arrays(s[:, None], C[..., 2]), -1)
            n = unit(np.stack([g(S[:, 0, :2] + [1.5, 0]) - g(S[:, 0, :2] - [1.5, 0]), g(S[:, 0, :2] + [0, 1.5]) - g(S[:, 0, :2] - [0, 1.5])], -1))
            walls.append(face(sheet(S, True, False, stripes(C), light, False, chart_rows(s)), np.column_stack([n, np.zeros(len(n))]).repeat(S.shape[1], 0)))
        whole = merge([a] + walls)
        # One smooth surface: share normals across the seam between lid and side.
        whole.N = weld_normals(whole)
        # Walls have no bottom and may climb a hill, so inside_out() can't judge them: every single face has to look up or out.
        f, c = face_normals(whole.V, whole.T), whole.V[whole.T].mean(1)[:, :2]
        away = np.stack([g(c + [1.5, 0]) - g(c - [1.5, 0]), g(c + [0, 1.5]) - g(c - [0, 1.5])], -1)
        flat = np.abs(f[:, 2]) > 0.7 * np.linalg.norm(f, axis=1)
        wrong = np.where(flat, f[:, 2] < 0, ((f[:, :2] * away).sum(1) < 0) & (g(c) > -3))
        assert wrong.mean() < 0.002, f'a wall is inside out: {wrong.sum()} of {len(wrong)} faces'
        out.append(whole)
    return merge(out)


def weld_normals(p, eps=0.05):
    key = np.unique(np.round(p.V / eps).astype(int), axis=0, return_inverse=True)[1].ravel()
    T = p.T
    N = np.zeros((key.max() + 1, 3))
    f = face_normals(p.V, T)
    for k in range(3):
        np.add.at(N, key[T[:, k]], f)
    return unit(N)[key]


# ── Cake and frosting ───────────────────────────────────────────────────────

def layer_shape(depth):
    """How far the cake's side stands out at each depth: cream and jam squeeze out a little."""
    o = np.zeros_like(depth)
    for a, b, kind in LAYERS:
        q = clamp01((depth - a) / (b - a))
        if kind == 'cream':
            o = np.where((depth >= a) & (depth <= b), 2.1 * np.sqrt(np.maximum(1 - (2 * q - 1) ** 2, 0)) - 0.4, o)
        elif kind == 'jam':
            o = np.where((depth > a) & (depth <= b), 1.5 * np.sqrt(np.maximum(1 - (2 * q - 1) ** 2, 0)) - 0.5, o)
        else:
            o = np.where((depth >= a) & (depth <= b), 1.1 * np.maximum(1 - (2 * q - 1) ** 6, 0), o)
    return o


def cake(H):
    out = []
    fine = 0 if H.ledges() else 1            # with tiers on top there is more cake to pay for
    rows = np.unique(np.concatenate([np.linspace(a, b, 4 + fine if k != 'sponge' else 5 + fine) for a, b, k in LAYERS]))
    for loop in contours(H.F, EDGE, 1.0):
        loop = thin(H, loop, 5.0 / thrift(H), 9.0 / thrift(H))
        n = H.out(loop)
        N = len(loop)
        C = np.concatenate([loop, loop[:1]])
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))])
        rough = smooth_noise((N, len(rows)), H.r, 1.1) * 0.55 + smooth_noise((N, len(rows)), H.r, 5) * 0.9
        sponge = np.isin(np.searchsorted([l[1] for l in LAYERS], rows - 1e-6), [i for i, l in enumerate(LAYERS) if l[2] == 'sponge'])
        off = layer_shape(rows)[None] + rough * np.where(sponge, 1.0, 0.5)
        if H.z is not None:
            out.append(H.cull(tier(H, loop, n, s)))
            continue
        top = H.brim(loop)
        V = np.empty((N, len(rows), 3))
        V[..., :2] = loop[:, None] + n[:, None] * off[..., None]
        V[..., 2] = top[:, None] - (rows / CAKE_H)[None] * (CAKE_H + top[:, None])
        u = s / s[-1] * max(1, round(s[-1] / CAKE_H))
        v = 1 - rows / CAKE_H
        uv = np.stack(np.broadcast_arrays(u[:, None], v[None]), -1)
        light = np.stack(np.broadcast_arrays(s[:, None], v[None] * CAKE_H), -1)
        p = sheet(V, True, False, uv, light, False, chart_rows(s))
        out.append(face(p, np.column_stack([n, np.zeros(N)]).repeat(len(rows), 0)))
    # The banks of the drink are cake too.
    for poly in H.wet():
        if H.z is not None and not any(in_poly(p, poly.mean(0)) for p in H.fair):
            continue                         # in another of the cakes
        l = resample(poly, 4.0)
        f = Lookup(distance_field([poly], 1.5, 12))
        n = unit(np.stack([f(l + [2, 0]) - f(l - [2, 0]), f(l + [0, 2]) - f(l - [0, 2])], -1))
        z = np.array([0.0, -3.0, -9.0, -16.0])
        V = np.stack([np.column_stack([l, H.height(l) + q]) for q in z], 1)
        C = np.concatenate([l, l[:1]])
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))])
        uv = np.stack(np.broadcast_arrays((s / s[-1] * max(1, round(s[-1] / CAKE_H)))[:, None], (1 + (z - 6) / CAKE_H)[None]), -1)
        light = np.stack(np.broadcast_arrays(s[:, None], z[None]), -1)
        if H.ledges():
            at = np.min([e.outline(l) for e in H.ledges()], 0) > 3            # at the foot of a step the step is the bank
            strip = face(sheet(V, True, False, uv, light, False, chart_rows(s)), -np.column_stack([n, np.zeros(len(l))]).repeat(4, 0))
            out.append(tidy(strip.take(np.repeat(at, 4)[strip.T].all(1))))
            continue
        out.append(face(sheet(V, True, False, uv, light, False, chart_rows(s)), -np.column_stack([n, np.zeros(len(l))]).repeat(4, 0)))
    return merge(out)


def tier(H, loop, n, s):
    """The side of a terrace. Layers keep their thickness: a tall cake gets another one, a low one goes without its last."""
    whole, out = CAKE_H + H.z, []
    first = LAYERS[1][0]                 # a second helping starts with cream
    for start, skip in ((0.0, 0.0), (CAKE_H, CAKE_H - first)):
        end = min(whole, start + (CAKE_H if start == 0 else CAKE_H - first))
        if end - start < 1:
            continue
        cuts = [start, end] + [np.clip(q, start, end) for a, b, k in LAYERS for q in np.linspace(a, b, 4 if k != 'sponge' else 5) + skip]
        rows = np.unique(np.round(cuts, 3))
        like = rows - skip               # the depth this has on the texture
        rough = smooth_noise((len(loop), len(rows)), H.r, 1.1) * 0.55 + smooth_noise((len(loop), len(rows)), H.r, 5) * 0.9
        rough[:, [0, -1]] = 0
        sponge = np.isin(np.searchsorted([l[1] for l in LAYERS], like - 1e-6), [i for i, l in enumerate(LAYERS) if l[2] == 'sponge'])
        off = layer_shape(like)[None] + rough * np.where(sponge, 1.0, 0.5)
        V = np.empty((len(loop), len(rows), 3))
        V[..., :2] = loop[:, None] + n[:, None] * off[..., None]
        V[..., 2] = H.z - rows[None]
        u = s / s[-1] * max(1, round(s[-1] / CAKE_H))
        uv = np.stack(np.broadcast_arrays(u[:, None], (1 - like / CAKE_H)[None]), -1)
        light = np.stack(np.broadcast_arrays(s[:, None], -rows[None]), -1)
        out.append(face(sheet(V, True, False, uv, light, False, chart_rows(s)), np.column_stack([n, np.zeros(len(n))]).repeat(len(rows), 0)))
    return merge(out)


def face(p, ref):
    """Turn a part inside out if its normals point against ref (one vector per vertex)."""
    if (p.N * ref).sum() < 0:
        p.T, p.UV, p.L, p.N = p.T[:, ::-1], p.UV[:, ::-1], p.L[:, ::-1], -p.N
    return p


def inside_out(p):
    """How many separate pieces of a part face inwards. The game culls back faces, Cycles would hide it."""
    key = np.unique(np.round(p.V / 0.02).astype(int), axis=0, return_inverse=True)[1].ravel()
    comp = islands(key[p.T])
    c = p.V[p.T].mean(1)
    n = np.bincount(comp)
    mid = np.stack([np.bincount(comp, c[:, i]) / n for i in range(3)], 1)
    side = ((c - mid[comp]) * p.N[p.T].sum(1) * np.linalg.norm(face_normals(p.V, p.T), axis=1)[:, None]).sum(1)
    return int((np.bincount(comp, side) < 0).sum())


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


class Icing:
    """The frosting as one solid: a thick ledge outside the rail, drips down the cake, lips round the drink.
    Kept as a signed distance on a 3D grid, so everything melts together."""

    PROFILE = [(8, -5), (9, -1.6), (13, -0.8), (18, 0.6), (23, 3.2), (27.5, 5.0), (32, 4.6), (35.6, 2.2), (37.8, -2.5),
               (38.6, -8), (38.2, -13), (36.8, -16.5), (34.5, -18), (30, -18), (20, -12)]

    # The same for a ledge inside the course: small, and hardly higher than the turf, as balls roll over it.
    EDGING = [(27.5, -6), (28.5, -0.6), (30, 0.35), (33, 0.55), (35.2, -0.2), (36.5, -2.4), (36.9, -5), (36.3, -7.6), (34.6, -8.6), (30, -8.6)]

    def __init__(self, H, voxel):
        self.H, self.v = H, voxel
        self.small = getattr(H, 'trim', None)
        b = np.vstack(H.fair)
        lo, hi = b.min(0) - EDGE - 20, b.max(0) + EDGE + 20
        self.x = np.arange(lo[0], hi[0], voxel)
        self.y = np.arange(lo[1], hi[1], voxel)
        self.z = np.arange(H.z - 48.0 if self.small else -108.0 + (H.z or 0), (5.0 if self.small else 13.0) + H.brim(np.vstack(contours(H.F, 20, 6))).max(), voxel)
        X, Y = np.meshgrid(self.x, self.y, indexing='ij')
        Q = np.stack([X, Y], -1)
        d = H.d(Q).astype(np.float32)
        top = H.brim(Q).astype(np.float32)
        wave, fine = H.grid(H.wave, Q).astype(np.float32), H.grid(H.wave2, Q).astype(np.float32)
        P, d0, z0, st = distance_field([np.array(self.EDGING if self.small else self.PROFILE, float)], 0.5, 30)
        P = P.astype(np.float32)
        g = np.full((len(self.x), len(self.y), len(self.z)), 9.0, np.float32)
        near = (d > 2) & (d < EDGE + 22)
        i, j = np.nonzero(near)
        # The ledge, uneven: thicker here, thinner there, its lower edge wandering up and down.
        dd = d[i, j][:, None] + 0.8 * wave[i, j][:, None]
        zz = self.z[None].astype(np.float32) - top[i, j][:, None]
        zz = zz - (0.3 if self.small else 1.0) * (0.9 * wave[i, j] + 0.28 * fine[i, j])[:, None] * ss(-6, 2, zz) + ((1.6 if self.small else 3.5) * wave[i, j][:, None]) * ss(-4, -8 if self.small else -14, zz)
        a = np.clip((dd - d0) / st, 0, P.shape[1] - 1.01)
        c = np.clip((zz - z0) / st, 0, P.shape[0] - 1.01)
        ai, ci = a.astype(int), c.astype(int)
        fa, fc = a - ai, c - ci
        g[i, j] = (P[ci, ai] * (1 - fa) + P[ci, ai + 1] * fa) * (1 - fc) + (P[ci + 1, ai] * (1 - fa) + P[ci + 1, ai + 1] * fa) * fc
        self.g, self.d0 = g, d
        self.drips()
        self.lips()

    def stroke(self, A, B, r0, r1, k, bulb=0.0):
        """Melt in a tapering capsule from A to B, optionally with a heavy drop at the end."""
        A, B = np.asarray(A, float), np.asarray(B, float)
        pad = max(r0, r1) * (1 + bulb) + k + 2
        s = []
        for ax, a, b in zip((self.x, self.y, self.z), A, B):
            i0, i1 = np.searchsorted(ax, min(a, b) - pad), np.searchsorted(ax, max(a, b) + pad)
            s.append(slice(i0, i1))
        if any(q.stop <= q.start for q in s):
            return
        X, Y, Z = np.meshgrid(self.x[s[0]], self.y[s[1]], self.z[s[2]], indexing='ij')
        e = B - A
        q = [X - A[0], Y - A[1], Z - A[2]]
        t = clamp01(sum(a * b for a, b in zip(q, e)) / max(e @ e, 1e-6))
        dist = np.sqrt(sum((a - t * b) ** 2 for a, b in zip(q, e)))
        R = r0 + (r1 - r0) * t + bulb * r1 * np.exp(-((1 - t) * np.linalg.norm(e) / (1.5 * r1)) ** 2) - (0.10 * r0 * np.sin(np.pi * t) if bulb else 0)
        s = tuple(s)
        self.g[s] = smin(self.g[s], (dist - R).astype(np.float32), k)

    def drips(self):
        H, r = self.H, self.H.r
        if self.small:
            return self.little_drips()
        tubes = [C[::8, :2] for C, _ in H.routes]
        for loop in contours(H.F, EDGE, 2.0):
            L = length_of(loop)
            n = H.out(loop)
            turn = np.abs(((n - np.roll(n, 8, 0)) ** 2).sum(-1)) + np.abs(((n - np.roll(n, -8, 0)) ** 2).sum(-1))
            s, mood = r.uniform(0, 12), 0.0
            while s < L - 9:
                i = int(s / L * len(loop)) % len(loop)
                p, o = loop[i], n[i]
                kind = r.random()
                rad = r.uniform(4.6, 8.4)
                run = r.uniform(4, 16) if kind < 0.36 else r.uniform(18, 40) if kind < 0.80 else r.uniform(44, 70)
                if kind >= 0.8:
                    rad = r.uniform(5.8, 8.2)
                if any(np.min(np.hypot(*(P - p).T)) < 27 for P in tubes):
                    run = min(run, r.uniform(3, 9))
                if any(o.d(p) < 48 for o in H.near):          # the next cake is close by
                    rad = min(rad, 5.8)
                if turn[i] < 0.9 or run < 16:
                    side = np.array([-o[1], o[0]]) * r.normal(0, 1.1)
                    h = float(H.brim(p))
                    a = (*(p + o * rad * 0.40), h - 8)
                    b = (*(p + o * rad * 0.48 + side), h - 15 - run)
                    self.stroke(a, b, rad * 1.12, rad * 0.86, 6.5, 0.24)
                s += rad * r.uniform(1.9, 3.1) + (r.uniform(6, 20) if r.random() < 0.28 else 0)

    def little_drips(self):
        """Along a ledge: short and thin, so that a ball rolling against the step stays clear of them."""
        H, r = self.H, self.H.r
        for loop in contours(H.F, EDGE, 1.0):
            n, L, s = H.out(loop), len(loop), r.uniform(0, 6)
            room = H.z - self.small.low(loop, n)
            while s < L - 5:
                p, o = loop[int(s)], n[int(s)]
                rad = r.uniform(2.1, 3.7)
                run = r.uniform(0, 3) if r.random() < 0.4 else r.uniform(0.2, 0.75) * max(room - 20, 5)
                self.stroke((*(p + o * rad * 0.35), H.z - 5), (*(p + o * rad * 0.35), H.z - 8 - run), rad * 1.1, rad * 0.86, 3.0, 0.2)
                s += rad * r.uniform(1.9, 3.0) + (r.uniform(3, 11) if r.random() < 0.3 else 0)

    def lips(self):
        """A soft rope of icing along every bank, so the turf never ends in a bare edge."""
        for poly in self.H.wet():
            l = resample(poly, 6.0)
            f = Lookup(distance_field([poly], 1.5, 12))
            for a, b in zip(l, np.roll(l, -1, 0)):
                if self.H.d((a + b) / 2) > 2 or any(in_poly(q, (a + b) / 2) for q in self.H.polys('bridges')):
                    continue
                if any(e.outline((a + b) / 2) < 4 for e in self.H.ledges()):
                    continue
                w = [2.8 + 0.45 * float(self.H.grid(self.H.wave, q)) for q in (a, b)]
                za, zb = (float(self.H.height(q)) - 1.8 for q in (a, b))
                self.stroke((*a, za), (*b, zb), *w, 0.05)     # no blending, or every joint would swell into a bead

    def sample(self, P):
        q = [(P[:, i] - ax[0]) / self.v for i, ax in enumerate((self.x, self.y, self.z))]
        i = [np.clip(a.astype(int), 0, n - 2) for a, n in zip(q, self.g.shape)]
        f = [clamp01(a - b) for a, b in zip(q, i)]
        out = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (f[0] if a else 1 - f[0]) * (f[1] if b else 1 - f[1]) * (f[2] if c else 1 - f[2])
                    out = out + w * self.g[i[0] + a, i[1] + b, i[2] + c]
        return out

    def normal(self, P):
        e = self.v * 0.9
        return unit(np.stack([self.sample(P + d) - self.sample(P - d) for d in np.eye(3) * e], -1))

    def mesh(self):
        grid = openvdb.FloatGrid(self.v * 6)
        grid.copyFromArray(np.minimum(self.g, self.v * 6))
        V, Q = grid.convertToQuads(0.0)
        V = V * self.v + [self.x[0], self.y[0], self.z[0]]
        T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]).astype(int)
        c = V[T].mean(1)
        d, top = self.H.d(c), self.H.brim(c)
        hidden = (d < 9.5) | ((d < EDGE - 0.4) & (c[:, 2] < top - 3.5))
        lip = np.zeros(len(c), bool)
        for p in self.H.wet():        # keep the lips
            near = np.abs(Lookup(distance_field([p], 1.5, 12))(c)) < 7
            lip |= near & (d < 3.5) & (c[:, 2] - top > -7.5)
        hidden &= ~lip
        if self.H.near:
            hidden |= self.H.buried(V)[T].all(1)
        T, lip = T[~hidden], lip[~hidden]
        who = islands(T)
        return V, T[((np.bincount(who) > 400) | (np.bincount(who, lip) > 80))[who]]     # crumbs left inside by the cut


def frosting(H, voxel, target):
    ice_ = Icing(H, voxel)
    V, T = ice_.mesh()
    used, inv = np.unique(T, return_inverse=True)
    V, T = V[used], inv.reshape(-1, 3)
    me = bpy.data.meshes.new('frosting_master')
    me.from_pydata((V * [U, -U, U]).tolist(), [], T.tolist())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    master = link(bpy.data.objects.new('frosting_master', me))
    low = link(master.copy())
    low.data = me.copy()
    mod = low.modifiers.new('d', 'DECIMATE')
    mod.ratio = min(1, target / len(T))
    apply_modifiers(low)
    V, T = arrays(low.data)
    bpy.data.objects.remove(low)
    master.hide_render = True
    N = ice_.normal(V)
    f = face_normals(V, T)
    if (f * N[T[:, 0]]).sum() < 0:
        T = T[:, ::-1]

    # Texture and lightmap coordinates: along the cake's edge, and across the ledge then down the side.
    ref = contours(H.F, EDGE, 4.0)
    who, s, dist = along(ref, V)
    d = H.d(V)
    total = np.array([length_of(l) for l in ref])
    out3 = np.column_stack([H.out(V), np.zeros(len(V))])
    tang = np.stack([-out3[:, 1], out3[:, 0]], 1)
    # Which way arc length runs relative to the tangent.
    way = np.array([np.sign(np.sum((np.roll(l, -1, 0) - l) * np.stack([-H.out(l)[:, 1], H.out(l)[:, 0]], 1))) for l in ref])
    top = H.brim(V)
    tile = 130.0
    k = np.maximum(1, np.round(total / tile)) / total
    c = V[T].mean(1)
    # Between two lanes, and round the drink, the frosting lies flat: map it from above.
    flat = (np.abs(dist - np.abs(EDGE - d)) > 5)[T].any(1) | (d[T] < 7).any(1)
    S = s[T]
    tot = total[who[T[:, 0]]]
    S = S + np.round((S[:, :1] - S) / tot[:, None]) * tot[:, None]
    lean = np.arctan2((N[:, :2] * tang).sum(1), np.maximum((N[:, :2] * out3[:, :2]).sum(1), -0.3) + np.maximum(N[:, 2], 0)) * way[who]
    drop = np.minimum(d, EDGE + 3) - np.minimum(V[:, 2] - top, 3.0)
    UV = np.stack([S * k[who[T[:, 0]]][:, None] * tile * U, -drop[T] * U], -1)
    L = np.stack([S + 2.6 * lean[T] * (drop[T] > 40), -(drop - 2.0 * np.minimum(N[:, 2], 0))[T]], -1)
    pieces = np.ceil(tot / 640)
    chart = np.minimum((np.mod(S.mean(1), tot) / tot * pieces).astype(int), pieces.astype(int) - 1) + 1000 * who[T[:, 0]]
    # A face near the wrap belongs with its own piece.
    L[..., 0] -= (np.floor(S.mean(1) / tot) * tot)[:, None]
    plan = (V[:, :2] * [1, -1])[T]
    UV[flat], L[flat] = plan[flat] * U, plan[flat]
    chart[flat] = 1000 * len(ref) + 1 + islands(T[flat])
    return Part(V, T, UV, L, np.unique(chart, return_inverse=True)[1], N), master


def islands(T):
    """Connected component number of each triangle."""
    if not len(T):
        return np.zeros(0, int)
    _, t = np.unique(T, return_inverse=True)
    t = t.reshape(-1, 3)
    lab = np.arange(t.max() + 1)
    while True:
        m = lab[t].min(1)
        new = lab.copy()
        for k in range(3):
            np.minimum.at(new, t[:, k], m)
        new = new[new]
        if (new == lab).all():
            break
        lab = new
    return np.unique(lab[t[:, 0]], return_inverse=True)[1].ravel()


def arrays(me):
    V = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', V)
    me.calc_loop_triangles()
    T = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', T)
    # Mirrored back to board space, so the winding turns too.
    return V.reshape(-1, 3).astype(float) * [100, -100, 100], T.reshape(-1, 3)[:, ::-1].astype(int)


def pearls(H):
    """Piped kisses of frosting where the cake meets the table."""
    out = []
    rings = [(0.0, 1.28), (0.10, 1.16), (0.24, 0.98), (0.42, 0.74), (0.66, 0.40), (0.88, -0.02), (0.98, -0.5)]
    M = max(9, round(14 * thrift(H)))
    for loop in contours(H.F, EDGE + 5.5, 1.0):
        L = length_of(loop)
        count = max(3, int(L / 18.5))
        for q in range(count):
            i = int((q + H.r.uniform(-0.05, 0.05)) / count * len(loop)) % len(loop)
            if any(o.d(loop[i]) < EDGE + 20 for o in H.near):      # down in the slit between two cakes nobody sees them
                continue
            R = 11.5 * H.r.uniform(0.93, 1.07)
            a0, lean = H.r.uniform(0, 6.3), H.r.normal(0, 0.10, 2)
            a = np.arange(M + 1) / M * 2 * np.pi
            V = np.empty((len(rings), M, 3))
            for j, (rr, zz) in enumerate(rings):
                t = a[:M] + a0 + zz * 0.9
                rib = 1 + 0.07 * np.cos(t * 7 - zz * 6) * min(1, rr * 2)
                V[j, :, 0] = loop[i, 0] + np.cos(t) * rr * R * rib + lean[0] * (zz + 0.5) * R
                V[j, :, 1] = loop[i, 1] + np.sin(t) * rr * R * rib + lean[1] * (zz + 0.5) * R
                V[j, :, 2] = -157.0 + zz * R * 0.86
            uv = np.empty((len(rings), M + 1, 2))
            for j, (rr, zz) in enumerate(rings):
                uv[j] = np.stack([q * 0.37 + a / 6.3 * 0.72, np.full(M + 1, zz * 0.10)], 1)
            fan = np.array([[rr + (0.3 if zz < 0 else 0) - min(zz, 0) * 0.35, 0] for rr, zz in rings])
            light = np.stack([np.stack([np.cos(a) * r0 * 11, np.sin(a) * r0 * 11], 1) for r0 in fan[:, 0]])
            p = sheet(V, False, True, uv, light)
            out.append(face(p, p.V - np.array([loop[i, 0], loop[i, 1], -160.0])))
    return merge(out)


def rings(H):
    """Mounds and bowls are hard to see from above, so dots of icing follow their contours, smaller towards the foot
    of the slope. They are under a unit high: the ball rolls over them as if they were not there."""
    out, M = [], 8
    a = np.arange(M + 1) / M * 2 * np.pi
    prof = [(0.0, 1.0), (0.58, 0.76), (0.95, 0.12), (1.0, -0.6)]
    for m in H.h['mounds']:
        high = m['a'] > 0
        radii = [m['r1'] - (m['r1'] - m['r0']) * t for t in ((0.03, 0.36, 0.69) if m['r1'] > 90 else (0.05, 0.5))]
        for j, R in enumerate(radii):
            size = [2.0, 2.6, 3.2][j] if high else [3.2, 2.6, 2.0][j]
            count = int(round(2 * np.pi * R / (size * 5.2)))
            for q in range(count):
                t = (q + 0.5 * (j % 2)) / count * 2 * np.pi
                c = np.array([m['x'] + R * math.cos(t), m['y'] + R * math.sin(t)])
                # Whole dots only: clear of the rail, the cup and anything that lies on the turf.
                if H.d(c) > -size - 2.5 or math.hypot(*(c - H.h['cup'])) < 22 or any(in_poly(w, c) for k in ('water', 'sand', 'ice', 'blocks') for w in H.polys(k)):
                    continue
                V = np.empty((len(prof), M, 3))
                for i, (rr, zz) in enumerate(prof):
                    V[i, :, 0], V[i, :, 1] = c[0] + np.cos(a[:M]) * rr * size, c[1] + np.sin(a[:M]) * rr * size
                    V[i, :, 2] = H.height(V[i, :, :2]) + zz * 0.85
                flat = np.stack([np.stack([np.cos(a), np.sin(a)], 1) * rr * size for rr, _ in prof])
                p = sheet(V, False, True, (flat + c) * U, flat)
                out.append(face(p, p.V - [*c, float(H.height(c)) - 4]))
    return merge(out)


def sprinkles(H, top):
    """Sugar strands scattered on the ledge, one colour each."""
    r = H.r
    bvh = BVHTree.FromPolygons(top.V.tolist(), top.T.tolist())
    out, P = [], []
    M = 6
    prof = [(-1.0, 0.0), (-0.93, 0.62), (-0.74, 1.0), (0.74, 1.0), (0.93, 0.62), (1.0, 0.0)]
    if H.k == 2:
        prof = [(math.sin(t), math.cos(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, 6)]
    a = np.arange(M + 1) / M * 2 * np.pi
    ref = contours(H.F, 29.0, 1.0)
    for loop in ref:
        n = H.out(loop)
        for _ in range(int(length_of(loop) / 6.2 * thrift(H))):
            i = r.integers(len(loop))
            clump = 0.5 + 0.5 * float(H.grid(H.wave, loop[i]))
            if r.random() > 0.25 + 0.9 * clump:
                continue
            p = loop[i] + n[i] * r.normal(0, 2.8)
            if any((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < 14 for q in P[-60:]):
                continue
            if any(o.d(p) < EDGE + 5 for o in H.near if o.z > H.z):
                continue
            hit, nor, _, _ = bvh.ray_cast(Vector((*p, 40.0 + float(H.brim(p)))), Vector((0, 0, -1)))
            if hit is None:
                continue
            P.append(p)
            nor = np.array(nor) * (1 if nor[2] > 0 else -1)
            t = np.array([math.cos(q := r.uniform(0, 6.3)), math.sin(q), r.normal(0, 0.12)])
            t = unit(t - nor * (t @ nor) * 0.95)
            b = np.cross(nor, t)
            half_, rad = r.uniform(2.6, 3.5), r.uniform(0.85, 1.05)
            if H.k == 2:                  # sugar pearls
                rad = r.uniform(1.0, 1.7)
                half_ = rad
            c = np.array(hit) + nor * rad * 0.55
            V = np.stack([c + t * x * half_ + np.outer(np.cos(a[:M]) * w * rad, b) + np.outer(np.sin(a[:M]) * w * rad, nor) for x, w in prof])
            colour = (r.integers(6) + 0.5) / 6
            uv = np.stack(np.broadcast_arrays(colour + (a[None] - 3) * 0.004, (H.k + 0.5) / 3 + np.array(prof)[:, :1] * 0.03), -1)
            light = np.stack(np.broadcast_arrays(a[None] * 1.1, np.array(prof)[:, :1] * 3.4), -1)
            p_ = sheet(V, False, True, uv, light)
            out.append(face(p_, p_.V - c))
    return merge(out)


# ── Cup, tee, bridge, pipes ─────────────────────────────────────────────────

def cup(H):
    if H.h['ride']:
        return None              # it comes with the ride
    x, y = H.h['cup']
    lip = [(19.0, -1.2), (18.9, -0.1), (18.3, 0.65), (17.3, 0.95), (16.2, 0.8), (15.35, 0.2), (15.05, -0.9), (15.0, -4.5)]
    well = [(14.9, -4.5), (14.6, -6.0), (14.4, -14), (14.2, -24), (13.2, -28), (10, -29.4), (0.02, -29.6)]
    M = 48
    out = []
    for prof, v0, sign in ((lip, 0.05, 1), (well, 0.56, -1)):
        a = np.arange(M + 1) / M * 2 * np.pi
        P = np.empty((len(prof), M, 3))
        for j, (r, z) in enumerate(prof):
            wob = 1 + 0.008 * np.sin(a[:M] * 3 + 1) * (sign > 0)
            P[j, :, 0], P[j, :, 1] = x + np.cos(a[:M]) * r * wob, y + np.sin(a[:M]) * r * wob
            base = H.height(P[j, :, :2]) if r > 10 else H.height(np.array([x, y]))
            P[j, :, 2] = base + z
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.array(prof), axis=0), axis=1))])
        uv = np.stack(np.broadcast_arrays((a / 6.283 * 3)[None], (v0 + d / d[-1] * 0.38)[:, None]), -1)
        light = np.stack(np.broadcast_arrays((a * 15)[None], d[:, None]), -1)
        p = sheet(P, False, True, uv, light)
        up = p.V - np.array([x, y, 0])
        ref = np.column_stack([-up[:, :2] * (0.2 if sign > 0 else 1), np.full(len(up), 15.0)])
        out.append(face(p, ref))
    return merge(out)


def tee(H):
    x, y = H.h['tee']
    w, h, r = 20.0, 26.0, 8.0

    def ring(inset, z):
        q = max(r - inset, 0.5)
        P = []
        for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
            for t in np.linspace(0, 90, 9):
                a = math.radians(a0 + t)
                P.append((cx * (w - inset - q) + math.cos(a) * q, cy * (h - inset - q) + math.sin(a) * q, z))
        return np.array(P)

    R = [ring(-0.5, -1.0), ring(0.0, 0.0), ring(0.5, 0.45), ring(1.4, 0.65), ring(4.2, 0.45), ring(7.9, 0.42)]
    R.append(R[-1] * [0.02, 0.02, 1])
    P = np.stack(R)
    uvp = np.concatenate([P, P[:, :1]], 1)
    uv = np.stack([0.5 + uvp[..., 0] / 41.0, 0.5 - uvp[..., 1] / 53.0], -1)
    p = sheet(P + [x, y, 0], False, True, uv, uvp[..., :2] * [1, -1])
    p.V[:, 2] += H.height(p.V)
    return face(p, np.tile([0.0, 0, 1], (len(p.V), 1)))


def quay(H):
    """Wafer boards flush with the turf on both banks, where a bucket wheel takes balls on and lets them off."""
    out = []
    for q in H.h['wheels']:
        for (x, y), way in ((q['from'], -1), (q['to'], 1)):
            pool = min(H.wet(), key=lambda p: np.linalg.norm(p.mean(0) - [q['x'], q['y']]))
            x = pool[:, 0].min() if way < 0 else pool[:, 0].max()
            for i in range(3):
                # The icing on the brink stays in sight.
                at = np.array([x + way * ((5.5 if way > 0 else 4.0) + 4.6 + 9.4 * i), y + H.r.normal(0, 0.3)])
                out.append(board(H, 8.7, q['dock'] - 2.0 - H.r.uniform(0, 2.0), 4.0, H.r.normal(0, 0.35), [*at, float(H.height(at)) - 1.55 + H.r.uniform(-0.12, 0.12)]))
    return merge(out)


def board(H, lx, ly, lz, turn, at):
    """One wafer board."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.data.transform(__import__('mathutils').Matrix.Diagonal((lx, ly, lz, 1)))
    m = o.modifiers.new('b', 'BEVEL')
    m.width, m.segments = 1.0, 2
    apply_modifiers(o)
    V, T = arrays(o.data)
    V, T = V / [100, -100, 100], T[:, ::-1]
    bpy.data.objects.remove(o)
    f = unit(face_normals(V, T))
    ax = np.abs(f).argmax(1)
    UV = np.take_along_axis(V[T], np.array([[1, 2], [0, 2], [0, 1]])[ax][:, None, :].repeat(3, 1), 2)
    C = ax * 2 + (np.take_along_axis(f, ax[:, None], 1)[:, 0] > 0)
    a = math.radians(turn)
    R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
    return face(Part(V @ R.T + at, T, UV * U + H.r.random(2), UV.copy(), np.unique(C, return_inverse=True)[1]), V @ R.T)


def bridge(H):
    """Wafer planks laid across the drink, none of them quite straight."""
    out = []
    for poly in H.polys('bridges'):
        # It runs along the side that lies nearest to the x direction, at the height of the turf at its ends.
        sides = np.roll(poly, -1, 0) - poly
        along = sides[np.argmax(np.abs(sides[:, 0]) / np.linalg.norm(sides, axis=1))]
        along = unit(along * np.sign(along[0]))
        M = np.column_stack([along, [-along[1], along[0]]])
        lo, hi = (poly @ M).min(0), (poly @ M).max(0)
        n = max(2, round((hi[0] - lo[0]) / 20))
        w = (hi[0] - lo[0]) / n
        for i in range(n):
            bpy.ops.mesh.primitive_cube_add(size=1)
            o = bpy.context.object
            lx, ly, lz = w - 1.3, hi[1] - lo[1] + H.r.uniform(-1.5, 1.5), 6.0
            o.data.transform(__import__('mathutils').Matrix.Diagonal((lx, ly, lz, 1)))
            m = o.modifiers.new('b', 'BEVEL')
            m.width, m.segments = 1.5, 3
            apply_modifiers(o)
            V, T = arrays(o.data)
            V, T = V / [100, -100, 100], T[:, ::-1]
            bpy.data.objects.remove(o)
            f = unit(face_normals(V, T))
            ax = np.abs(f).argmax(1)
            pick = np.array([[1, 2], [0, 2], [0, 1]])[ax]
            c = V[T]
            UV = np.take_along_axis(c, pick[:, None, :].repeat(3, 1), 2)
            L = UV.copy()
            C = ax * 2 + (np.take_along_axis(f, ax[:, None], 1)[:, 0] > 0)
            a = math.radians(H.r.normal(0, 0.7))
            R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
            at = M @ [lo[0] + (i + 0.5) * w, (lo[1] + hi[1]) / 2 + H.r.normal(0, 0.5)]
            R = np.array([[along[0], -along[1], 0], [along[1], along[0], 0], [0, 0, 1]]) @ R
            W_ = V @ R.T + [*at, float(H.height(at)) - 2.0 + H.r.uniform(-0.15, 0.2)]
            p = Part(W_, T, UV * U + H.r.random(2), L, np.unique(C, return_inverse=True)[1])
            out.append(face(p, V @ R.T))
    return merge(out)


# Holes whose pipes cross in the open or have to turn back sharply: for each pipe how far it runs on along the shaft's way out and back along the
# spout before it bends, and the part of its length over which it dives. The same for one that would come up through a
# lower cake on its way. Others are hidden and bend as they like.
BENDS = {4: {0: (0, 100, 0.0, 0.3)}, 17: {0: (0, 60, 0.0, 0.3)}, 25: {0: (0, 220, 0.0, 0.3)}, 23: {1: (330, 330, 0.0, 0.27)}, 33: {0: (200, 100, 0.1, 0.95)}, 34: {0: (20, 280, 0.1, 0.95)}}      # build/check_pipes.py --search, build/bend_try.py


def route(H, i):
    """The middle line of pipe i, a point per unit, from the foot of its shaft down to the open end: (points, tangents)."""
    t = H.h['tubes'][i]
    a, b, u, v = (np.array(t[k], float) for k in ('in', 'out', 'u', 'v'))
    edge = np.array(t['spout'][2:], float)
    z0, z1 = float(H.height(a)) - t['depth'] + 11.0, float(H.height(b)) + 12.5
    # Straight and level from the far side of the rail (or a little way inside the wall) to 10 before the ball comes free.
    walled = any(in_poly(p, edge - v * 6) for p in H.polys('blocks'))
    S, E = edge - v * (14.0 if walled else 25.0), b - v * 10.0
    gap = np.linalg.norm(S - a)
    k0, k1, d0, d1 = BENDS.get(H.n, {}).get(i, (gap * 0.55, gap * 0.55, 0.1, 0.95))
    q = np.linspace(0, 1, 600)[:, None]
    P = (1 - q) ** 3 * a + 3 * (1 - q) ** 2 * q * (a + u * k0) + 3 * (1 - q) * q ** 2 * (S - v * k1) + q ** 3 * S
    P = resample_open(P, 1.0)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    f = s / s[-1]
    # Always a little downhill; most of the way down in one dive.
    easy = min(0.05, 2.0 / max(z0 - z1, 1e-6))
    z = z0 + (z1 - z0) * (easy * f + (1 - easy) * ss(d0, d1, f))
    n = int(np.linalg.norm(E - S))
    P = np.vstack([P[:-1], S + (E - S) * np.linspace(0, 1, n + 1)[:, None]])
    C = np.column_stack([P, np.concatenate([z[:-1], np.full(n + 1, z1)])])
    return C, unit(np.gradient(C, axis=0))


def frame(T):
    side = unit(np.stack([-T[:, 1], T[:, 0], np.zeros(len(T))], -1))
    up = np.cross(T, side)
    return side, np.where(up[:, 2:] < 0, -up, up)


def tube_sheet(C, T, R, M, uv, light, inward=False):
    """Rings of radius R round the points C."""
    side, up = frame(T)
    th = np.arange(M) / M * 2 * np.pi - np.pi / 2
    V = C[:, None] + side[:, None] * (np.cos(th)[None] * R[:, None])[..., None] + up[:, None] * (np.sin(th)[None] * R[:, None])[..., None]
    p = sheet(V, False, True, uv, light)
    return face(p, (p.V - C.repeat(M, 0)) * (-1 if inward else 1))


def first_seen(H, C):
    """From which point on a pipe can be seen: a little before it leaves the higher cake, or the wall."""
    z = float(H.level(C[0]))
    for q in terraces_of(H):
        if q.z is not None and abs(q.z - z) < 0.01:
            return max(0, int(np.argmax(q.d(C) > EDGE - 12)))
    # One cake that winds about: the pipe shows from where it last leaves the cake, across the gap to its next part.
    out = H.d(C) > EDGE - 12
    if not out.any():
        return max(0, len(C) - 48)
    last = len(C) - 1 - int(np.argmax(out[::-1]))
    inside = np.nonzero(~out[:last])[0]
    return min(int(inside[-1]) + 1 if len(inside) else 0, max(0, len(C) - 48))


def terraces_of(H):
    if not hasattr(H, 'tiers'):
        H.tiers = terraces(H)
    return H.tiers


def pipe_from(H, i):
    """From which point on pipe i is drawn, and whether it comes out of a wall or a rail: then from inside that, see route()."""
    C, t = H.routes[i][0], H.h['tubes'][i]
    edge, v = np.array(t['spout'][2:], float), np.array(t['v'], float)
    if any(in_poly(p, edge - v * 6) for p in H.polys('blocks')):
        return len(C) - 1 - int(np.linalg.norm(C[-1, :2] - edge + v * 14)), True
    if not (H.d(C) > EDGE - 12).any() and len(terraces_of(H)) == 1:      # never leaves the cake: out of the rail
        return len(C) - 1 - int(np.linalg.norm(C[-1, :2] - edge + v * 25)), True
    return first_seen(H, C), False


def pipes(H):
    """Candy tubes that run downhill from the shafts to where they lie on the lower turf, open at the end."""
    out, M = [], 32
    for i, (C, T) in enumerate(H.routes):
        k, walled = pipe_from(H, i)
        C, T = C[k:], T[k:]
        E, way = C[-1], T[-1]
        n = len(C)
        back = (n - 1) - np.arange(n)
        R = np.full(n, PIPE_R)
        keep = np.unique(np.append(np.arange(0, n, 6), n - 1))
        keep = keep[back[keep] >= 7]
        lip = [(6.0, 13.5), (4.4, 14.1), (2.4, 14.4), (0.8, 14.1), (0.0, 13.2), (0.1, 12.2), (0.9, 11.3), (2.4, PIPE_IN)]
        C_ = np.vstack([C[keep], [E - way * a for a, _ in lip]])
        T_ = np.vstack([T[keep], np.tile(way, (len(lip), 1))])
        R_ = np.concatenate([R[keep], [r for _, r in lip]])
        if walled:                           # it is higher than the wall it comes out of, so its back is closed: a round end
            q = np.array([5.0, 4.8, 4.0, 2.6, 1.2])
            C_, T_ = np.vstack([C[0] - T[0] * q[:, None], C_]), np.vstack([np.tile(T[0], (len(q), 1)), T_])
            R_ = np.concatenate([np.maximum(PIPE_R * np.sqrt(1 - (q / 5) ** 2), 0.05), R_])
        step = np.concatenate([[0], np.cumsum(np.hypot(np.linalg.norm(np.diff(C_, axis=0), axis=1), np.diff(R_)))])
        v = np.arange(M + 1) / M
        uv = np.stack(np.broadcast_arrays((step / 100)[:, None], (((i % 5) + 0.08 + 0.84 * v) / 5)[None]), -1)
        out.append(lipped(tube_sheet(C_, T_, R_, M, uv, np.stack(np.broadcast_arrays(step[:, None], v[None] * 80), -1)), C_, T_, R_, M))
    return merge(out)


def lipped(p, C, T, R, M):
    """Normals of a tube whose last rings turn inwards."""
    p.N = normals(p.V, p.T)
    return p


def wells(H):
    """The dark insides: the shaft under each tunnel with its doorway, and the last stretch of each pipe."""
    out = []
    dark = 5 if H.k < 2 else 6
    col = lambda c, q: (c + 0.5 + 0.25 * q) / 8            # q -1..1 across a column of the texture
    for i, t in enumerate(H.h['tubes']):
        o, u, D = np.array(t['in'], float), np.array(t['u'], float), float(t['depth'])
        w = np.array([-u[1], u[0]])
        top = float(H.height(o))
        r = PIPE_IN + 0.4
        zc = -D + r
        # The wall unrolled: s runs round it from opposite the doorway, z down.
        half_ = math.pi * SHAFT_R
        ss_ = np.linspace(-half_, half_, 41)
        zz = np.linspace(0, -D - 1.5, max(5, int(D / 6)))
        box = np.vstack([np.column_stack([ss_[:-1], np.zeros(40)]), np.column_stack([np.full(len(zz) - 1, half_), zz[:-1]]),
                         np.column_stack([ss_[:0:-1], np.full(40, zz[-1])]), np.column_stack([np.full(len(zz) - 1, -half_), zz[:0:-1]])])
        a = np.arange(28) / 28 * 2 * np.pi
        side, high = np.sin(a) * r, zc + np.cos(a) * r
        door = np.column_stack([np.arcsin(side / SHAFT_R) * SHAFT_R, high])
        S, Z = np.meshgrid(ss_[1:-1], zz[1:-1])
        inner = far_from(np.column_stack([S.ravel(), Z.ravel()]), [door], 2.5)
        V, T = fill([box, door], inner, lambda c: ~in_poly(door, c))
        th = V[:, 0] / SHAFT_R
        out_ = np.cos(th)[:, None] * u + np.sin(th)[:, None] * w
        P = np.column_stack([o + out_ * SHAFT_R, top + V[:, 1]])
        depth = -V[:, 1] / D
        uv = np.stack([col(dark, np.sin(th * 3)), 0.02 + 0.60 * depth], -1)
        out.append(face(Part(P, T, uv[T], V[T], None, np.column_stack([-out_, np.zeros(len(P))])), np.column_stack([-out_, np.zeros(len(P))])))
        # The floor, a shallow dish.
        a = np.arange(41) / 40 * 2 * np.pi
        prof = [(SHAFT_R + 0.3, 0.5), (SHAFT_R - 2.5, 0.0), (SHAFT_R * 0.5, 0.0), (0.02, 0.0)]
        P = np.stack([np.column_stack([o[0] + np.cos(a[:40]) * q, o[1] + np.sin(a[:40]) * q, np.full(40, top - D + z)]) for q, z in prof])
        uv = np.stack(np.broadcast_arrays(col(dark, np.sin(a))[None], np.array([0.64, 0.62, 0.58, 0.56])[:, None]), -1)
        light = np.stack([np.stack([np.cos(a) * q, np.sin(a) * q], -1) for q, _ in prof])
        p = sheet(P, False, True, uv, light)
        out.append(face(p, np.tile([0.0, 0, 1], (len(p.V), 1))))
        # Through the doorway into the dark.
        a = np.arange(28) / 28 * 2 * np.pi
        away = np.sqrt(SHAFT_R ** 2 - side ** 2)
        rows = [away, np.full(28, 26.0), np.full(28, 36.0)]
        P = np.stack([np.column_stack([o + u * q[:, None] + w * side[:, None], top + high]) for q in rows])
        P = np.concatenate([P, np.broadcast_to(np.array([*(o + u * 36.0), top + zc]), (1, 28, 3))])
        q = np.arange(29) / 28
        uv = np.stack(np.broadcast_arrays(col(dark, np.sin(q * 6.283))[None], np.array([0.80, 0.93, 0.98, 0.98])[:, None]), -1)
        light = np.stack(np.broadcast_arrays((q * 70)[None], np.array([0.0, 9, 19, 30])[:, None]), -1)
        p = sheet(P, False, True, uv, light)
        mid = np.column_stack([o + np.outer((p.V[:, :2] - o) @ u, u), np.full(len(p.V), top + zc)])
        ref = mid - p.V
        ref[-28:] = [*-u, 0]
        out.append(face(p, ref))
        # The end of the pipe: its own colour at the mouth, black forty deep.
        C, T = H.routes[i]
        room = min(1.0, (len(C) - 4 - pipe_from(H, i)[0]) / 43)      # a short one has less inside
        k = len(C) - 1 - (np.array([0, 5, 10, 16, 22, 29, 36, 43]) * room).astype(int)
        k = np.maximum(k, 0)
        Q, W = C[k], T[k]
        Q[0] = C[-1] - T[-1] * 2.4
        R = np.append(np.full(len(k), PIPE_IN), 0.05)
        Q, W = np.vstack([Q, Q[-1:]]), np.vstack([W, W[-1:]])
        deep = np.array([2.4, 5, 10, 16, 22, 29, 36, 43, 54])
        M = 36
        q = np.arange(M + 1) / M
        uv = np.stack(np.broadcast_arrays(col(i % 5, np.sin(q * 6.283))[None], np.clip(deep / 40, 0, 0.98)[:, None]), -1)
        light = np.stack(np.broadcast_arrays((q * 70)[None], deep[:, None]), -1)
        out.append(tube_sheet(Q, W, R, M, uv, light, True))
    return merge(out)


def bored(H, p, r=12.2):
    """Cut the pipes' way out of the rails and walls they pass through; without it candy would show inside the open end."""
    if p is None:
        return p
    for C, _ in H.routes:
        C = C[-90:]
        near = lambda V: np.sqrt(((V[:, None] - C[None, ::2]) ** 2).sum(-1).min(1)) - r
        lo, hi = C.min(0) - 25, C.max(0) + 25
        box = ((p.V > lo) & (p.V < hi)).all(1)[p.T].all(1)
        if not box.any():
            continue
        rest, A = p.take(~box), [p.V[p.T[box]], p.N[p.T[box]], p.UV[box], p.L[box]]
        chart = p.C[box]
        for _ in range(2):                        # smaller triangles where the cut runs, for a round edge
            m_ = A[0].mean(1)
            hit = np.abs(near(m_)) < np.linalg.norm(A[0] - m_[:, None], axis=-1).max(1)
            B, whole, c = [a[hit] for a in A], [a[~hit] for a in A], chart[hit]
            mid = [(a + np.roll(a, -1, 1)) / 2 for a in B]        # middles of 01, 12, 20
            A = [np.concatenate([w, np.stack([a[:, 0], m[:, 0], m[:, 2]], 1), np.stack([m[:, 0], a[:, 1], m[:, 1]], 1),
                                 np.stack([m[:, 2], m[:, 1], a[:, 2]], 1), m]) for w, a, m in zip(whole, B, mid)]
            chart = np.concatenate([chart[~hit], np.tile(c, 4)])
        f = near(A[0].reshape(-1, 3)).reshape(-1, 3)
        done = [[a[(f > 0).all(1)] for a in A] + [chart[(f > 0).all(1)]]]
        for count in (1, 2):
            pick = (f > 0).sum(1) == count
            g, B, c = f[pick], [a[pick] for a in A], chart[pick]
            # Turn each so the odd corner comes first.
            j = np.argmax((g > 0) if count == 1 else (g <= 0), 1)
            row = np.arange(len(g))
            turn = lambda a: np.stack([a[row, (j + q) % 3] for q in range(3)], 1)
            g, B = turn(g), [turn(a) for a in B]
            t1, t2 = (g[:, 0] / (g[:, 0] - g[:, q]) for q in (1, 2))
            on1, on2 = ([b[:, 0] + (b[:, q] - b[:, 0]) * t[:, None] for b in B] for q, t in ((1, t1), (2, t2)))
            if count == 1:
                done.append([np.stack([b[:, 0], x, y], 1) for b, x, y in zip(B, on1, on2)] + [c])
            else:
                done.append([np.stack([x, b[:, 1], b[:, 2]], 1) for b, x in zip(B, on1)] + [c])
                done.append([np.stack([x, b[:, 2], y], 1) for b, x, y in zip(B, on1, on2)] + [c])
        V, N, UV, L, c = (np.concatenate([d[q] for d in done]) for q in range(5))
        flat = np.concatenate([V, N], -1).reshape(-1, 6)
        _, one, back = np.unique(np.round(flat, 3), axis=0, return_index=True, return_inverse=True)
        T = back.reshape(-1, 3)
        ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])
        p = Part(np.concatenate([rest.V, flat[one, :3]]), np.concatenate([rest.T, T[ok] + len(rest.V)]), np.concatenate([rest.UV, UV[ok]]),
                 np.concatenate([rest.L, L[ok]]), np.concatenate([rest.C, c[ok]]), np.concatenate([rest.N, unit(flat[one, 3:])]))
    p.C = np.unique(p.C, return_inverse=True)[1]
    return p


def collars(H):
    """A piped ring of icing wherever a pipe comes out of a cake or a wall, or goes through a rail."""
    out = []
    N, M = 75, 8
    for i, (C, T) in enumerate(H.routes):
        t = H.h['tubes'][i]
        edge = np.array([*t['spout'][2:], C[-1][2]])
        at = [int(np.linalg.norm(C - edge, axis=1).argmin())]
        for q in terraces_of(H):
            if q.z is not None and abs(q.z - float(H.level(C[0]))) < 0.01:
                at.append(int(np.argmax(q.d(C) > EDGE + 1.5)))
                at[0] += 2
        for k in at:
            side, up = (x[0] for x in frame(T[k:k + 1]))
            a = np.arange(N + 1) / N * 2 * np.pi
            b = np.arange(M + 1) / M * 2 * np.pi
            fat = 3.6 * (1 + 0.20 * np.sin(a[:N] * 15)) * (1 + 0.10 * np.sin(a[:N] * 3 + i))
            big = PIPE_R + 3.4                  # clear of the inside of the pipe, however fat
            ring = side * np.cos(a[:N])[:, None] + up * np.sin(a[:N])[:, None]
            tw = b[None, :M] + 0.5 * np.sin(a[:N] * 15)[:, None]
            V = C[k] + ring[:, None] * (big + np.cos(tw) * fat[:, None])[..., None] + T[k] * (np.sin(tw) * fat[:, None])[..., None]
            uv = np.stack(np.broadcast_arrays((a * big / 40)[:, None], (b * 0.09)[None]), -1)
            light = np.stack(np.broadcast_arrays((a * big)[:, None], (b * 3.6)[None]), -1)
            p = sheet(V, True, True, uv, light)
            out.append(face(p, p.V - (C[k] + ring * big).repeat(M, 0)))
    return merge(out)


def resample_open(P, step):
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    s = np.linspace(0, d[-1], max(4, int(d[-1] / step)))
    return np.stack([np.interp(s, d, P[:, 0]), np.interp(s, d, P[:, 1])], 1)


# ── Lightmap layout ─────────────────────────────────────────────────────────

WEIGHT = dict(piping=0.6, turf=1.0, slope=1.0, mound=1.0, cake=0.72, frosting=1.0, rail=0.72, sprinkles=0.55, sand=0.9, cup=1.3, tee=1.0, blocks=1.0)


def pack(parts, size=LIGHT, gap=5):
    """Lay every chart of every part into one square, all at the same scale (times WEIGHT)."""
    boxes = []
    for name, p in parts.items():
        w = WEIGHT.get(name, 0.8)
        n = p.C.max() + 1
        lo, hi = np.full((n, 2), 1e18), np.full((n, 2), -1e18)
        for k in range(3):
            np.minimum.at(lo, p.C, p.L[:, k])
            np.maximum.at(hi, p.C, p.L[:, k])
        for c in range(n):
            e = (hi[c] - lo[c]) * w
            boxes.append((name, c, lo[c], e[0], e[1], w))

    def place(scale):
        items = []
        for i, (_, _, _, a, b, _) in enumerate(boxes):
            a, b = a * scale + gap, b * scale + gap
            turn = b > a
            items.append((min(a, b), max(a, b), i, turn))
        items.sort(key=lambda t: (-t[0], -t[1]))
        spots, shelves, y = {}, [], gap
        for h, w, i, turn in items:
            if w > size - gap:
                return None
            for s in shelves:
                if s[0] + w <= size and h <= s[2]:
                    spots[i] = (s[0], s[1], turn)
                    s[0] += w
                    break
            else:
                if y + h > size:
                    return None
                shelves.append([gap + w, y, h])
                spots[i] = (gap, y, turn)
                y += h
        return spots

    lo, hi = 0.05, 40.0
    for _ in range(40):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if place(mid) else (lo, mid)
    spots = place(lo)
    for i, (name, c, o, a, b, w) in enumerate(boxes):
        p = parts[name]
        x, y, turn = spots[i]
        m = p.C == c
        q = (p.L[m] - o) * w * lo
        p.L[m] = ((q[..., ::-1] if turn else q) + [x, y]) / size
    print(f'LIGHTMAP {len(boxes)} charts, {1 / lo:.2f} units per pixel')


# ── To Blender, bake, export ────────────────────────────────────────────────

def to_object(name, p, mat):
    V = p.V * [U, -U, U]
    N = p.N * [1, -1, 1]
    # Every triangle faces the way its normals say.
    T, UV, L = p.T.copy(), p.UV.copy(), p.L.copy()
    f = face_normals(V, T)
    bad = (f * N[T].sum(1)).sum(1) < 0
    for A in (T, UV, L):
        A[bad] = A[bad][:, ::-1].copy()
    ok = np.linalg.norm(f, axis=1) > 1e-10
    T, UV, L = T[ok], UV[ok], L[ok]
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    me.loops.add(len(T) * 3)
    me.loops.foreach_set('vertex_index', T.astype(np.int32).ravel())
    me.polygons.add(len(T))
    me.polygons.foreach_set('loop_start', np.arange(len(T), dtype=np.int32) * 3)
    me.polygons.foreach_set('use_smooth', np.ones(len(T), bool))
    for key, A in (('UVMap', UV), ('uv1', L)):
        me.uv_layers.new(name=key).data.foreach_set('uv', A.astype(np.float32).ravel())
    me.update(calc_edges=True)
    me.normals_split_custom_set_from_vertices(N.astype(np.float32).tolist())
    me.uv_layers.active = me.uv_layers['UVMap']
    me.materials.append(mat)
    if not me.validate(verbose=False) is False:
        print('  repaired', name)
    return link(bpy.data.objects.new(name, me))


def build(H, quick=False):
    """All parts of a hole, then its Blender objects."""
    t0 = time.time()
    k = H.k
    tiers = terraces(H)
    share = np.array([sum(length_of(l) for l in contours(q.F, EDGE, 4.0)) for q in tiers])
    share = share / share.sum()
    masters = []

    def iced(total):
        """The frosting of every terrace, with about so many triangles in all, and what is strewn on it."""
        for m in masters:
            bpy.data.objects.remove(m)
        masters.clear()
        edging = [l.icing(1.5 if quick else 0.9, 7) for l in H.ledges()]
        total = max(26000, total - sum(len(p.T) for p, _ in edging))
        made = [frosting(q, 2.2 if quick else 1.25, int(total * k)) for q, k in zip(tiers, share)]
        masters.extend(m for _, m in made + edging)
        return merge([f for f, _ in made + edging]), merge([sprinkles(q, f) for q, (f, _) in zip(tiers, made)])

    grounds = [turf(q) for q in tiers]
    parts = {n: merge([g.get(n) for g in grounds]) for n in ('turf', 'slope', 'mound')}
    if len(tiers) == 1:
        fr, strewn = iced(30000 if quick else 50000 if thrift(H) > 0.95 else 42000)
    parts.update(rail=merge([rail(q) for q in tiers]), cake=merge([cake(q) for q in tiers] + [l.side() for l in H.ledges()]),
                 piping=merge([pearls(q) for q in tiers] + [rings(H), collars(H)]), cup=cup(H), tee=tee(H), blocks=blocks(H),
                 sand=sand(H), ice=ice(H), drink=drink(H), bridge=merge([bridge(H), quay(H)]), ramp=ramp(H), boost=boost(H), belt=belt(H), trim=trim(H), slot=slot(H),
                 pipes=pipes(H), pipes_well=wells(H))
    assert not inside_out(parts['rail']), 'rail is inside out'
    for n in ('rail', 'blocks'):
        was = len(parts[n].T) if parts[n] else 0
        parts[n] = bored(H, parts[n])
        if was:
            print('BORED', n, was, '->', len(parts[n].T))
    if len(tiers) > 1:
        fr, strewn = iced(30000 if quick else 50000 if thrift(tiers[0]) > 0.95 else 42000)
    parts['frosting'], parts['sprinkles'] = fr, strewn
    # A file has to stay under 4 MB with its lightmap, about 23 bytes per triangle: the frosting gives up what is too much.
    over = sum(len(p.T) for p in parts.values() if p is not None) - BUDGET
    if over > 0 and not quick:
        print('FROSTING', len(fr.T), '->', max(34000, len(fr.T) - over))
        parts['frosting'], parts['sprinkles'] = iced(max(34000, len(fr.T) - over))
    master = masters[0]
    parts = {n: p for n, p in parts.items() if p is not None and len(p.T)}
    for n, p in parts.items():
        assert np.isfinite(p.V).all() and np.isfinite(p.UV).all() and np.isfinite(p.L).all() and np.isfinite(p.N).all(), n
    for n in ('piping', 'bridge', 'pipes', 'sprinkles', 'cake'):
        if n in parts and (n != 'cake' or not H.wet() and len(tiers) == 1 and not H.ledges()):
            assert not inside_out(parts[n]), f'{n} is inside out'
    pack(parts)
    mats = dict(turf=f'turf_{k}', slope=f'turf_{k}', mound=f'turf_{k}', rail=f'rail_{k}', blocks=f'rail_{k}', cake=f'cake_{k}',
                frosting=f'frosting_{k}', piping='cream' if k < 2 else 'frosting_2', drink=f'drink_{k}', sand='sugar', ice='ice', bridge='wafer', ramp='ramp',
                boost='boost', belt='belt', trim=f'rail_{k}', slot='cup', pipes='tubes', pipes_well='well', cup='cup', tee='tee', sprinkles='sprinkle')
    objs = [to_object(n, p, surface(mats[n])) for n, p in parts.items()]
    print(f'THRIFT {thrift(H):.2f}')
    print(f'HOLE {H.n:02d}', {o.name: len(o.data.polygons) for o in objs}, f'{time.time() - t0:.0f}s')
    return objs, master


def dummy_props(H):
    """Plain shapes where the game puts fixed pieces, so they leave their mark in the lightmap."""
    out = []
    for x, y, r in H.h['posts'] + H.h['bumpers']:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r * U, location=to3(x, y, float(H.height(np.array([x, y]))) + r * 0.45))
        out.append(bpy.context.object)
    for q in H.h['rotors']:
        bpy.ops.mesh.primitive_cylinder_add(radius=q['hub'] * U * 0.9, depth=0.3, location=to3(q['x'], q['y'], float(H.height(np.array([q['x'], q['y']], float))) + 15))
        out.append(bpy.context.object)
    for q in H.h['springs']:
        bpy.ops.mesh.primitive_cylinder_add(radius=q['r'] * U, depth=0.18, location=to3(q['x'], q['y'], float(H.height(np.array([q['x'], q['y']])))))
        out.append(bpy.context.object)
    for q in H.h['tubes']:                   # the rope round a tunnel
        bpy.ops.mesh.primitive_torus_add(major_radius=23.5 * U, minor_radius=4.3 * U, location=to3(*q['in'], float(H.height(np.array(q['in'], float))) + 0.6))
        out.append(bpy.context.object)
    for q in H.h['discs']:
        bpy.ops.mesh.primitive_cylinder_add(radius=q['r'] * U, depth=0.03, vertices=96, location=to3(q['x'], q['y'], float(H.height(np.array([q['x'], q['y']], float)))))
        out.append(bpy.context.object)
    for q in H.h['loops']:
        bpy.ops.mesh.primitive_torus_add(major_radius=(q['r'] + 3) * U, minor_radius=0.03, location=to3(q['x'], q['y'], float(H.height(np.array([q['x'], q['y']]))) + q['r']))
        o = bpy.context.object
        o.scale = (1, 1, 4)
        o.rotation_euler = (math.pi / 2, 0, -math.radians(q['dir']))
        out.append(o)
    m = material('prop', Base_Color='#f3b9c6', Roughness=0.5)
    for o in out:
        o.data.materials.append(m)
    return out + landmarks(H, True)


def piece(name, x, y, z, turn=0.0, tilt=0.0, skip=()):
    """A piece of the game where it will stand, or [] if there is no such file yet. turn: clockwise from above, tilt: about its own x."""
    file = path('public', 'models', 'pieces', f'{name}.glb')
    if not os.path.exists(file):
        print('NO PIECE', name)
        return []
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.import_scene.gltf(filepath=file)
    new = list(bpy.context.selected_objects)
    M = Matrix.Translation(to3(x, y, z)) @ Matrix.Rotation(-math.radians(turn), 4, 'Z') @ Matrix.Rotation(math.radians(tilt), 4, 'X')
    for o in new:
        if o.parent is None:
            o.matrix_world = M @ o.matrix_world
    bpy.context.view_layer.update()
    out = []
    for o in new:
        if o.type != 'MESH' or o.name.split('.')[0] in skip:
            continue
        at = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = at
        out.append(o)
    for o in new:
        if o not in out:
            bpy.data.objects.remove(o)
    return out


def landmarks(H, plain=False):
    """The big pieces where they will stand, for the shade they give. What drives or slides about leaves none.
    plain: in one simple colour each."""
    out = []
    ground = lambda x, y: float(H.height(np.array([x, y], float)))
    solid = [(np.asarray(q['poly'], float)[:, :2], q['h']) for q in H.h['solids']]
    middle = lambda p: tuple((p.min(0) + p.max(0)) / 2)

    def put(colour, name, x, y, up=0.0, **more):
        new = piece(name, x, y, ground(x, y) + up, **more)
        if plain:
            m = material('prop_' + colour.strip('#'), Base_Color=colour, Roughness=0.6)
            for o in new:
                o.data.materials.clear()
                o.data.materials.append(m)
                o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons))
        out.extend(new)

    if H.h.get('places'):                    # the hole says itself what stands where
        colour = dict(mill_house_2='#c67b3c', wheel_house='#c67b3c', gummy_bear='#e8294f', fondue_fountain='#6b3a1e')
        for p in H.h['places']:
            put(colour.get(p['name'], '#c67b3c'), p['name'], p['x'], p['y'], p.get('up', 0), turn=p.get('dir', 0))
        for q in H.h['sails']:
            put('#f3d9c4', f"sail_{q['len']}", q['x'], q['y'], q['hub'], turn=q['dir'], tilt=45)
        for q in H.h['wheels']:
            put('#d9a566', 'water_wheel', q['x'], q['y'], q['axle'] - ground(q['x'], q['y']))
        for q in H.h['cannons']:
            if not q.get('hidden'):
                put('#5a2c17', 'cannon', q['x'], q['y'], turn=math.degrees(math.atan2(q['to'][1] - q['y'], q['to'][0] - q['x'])))
        return out
    for q in H.h['sails']:
        front = min(p[:, 0].min() for p, _ in solid if abs(middle(p)[1] - q['y']) < 90)
        put('#c67b3c', f'mill_house_{H.k}', front, q['y'])
        put('#f3d9c4', f"sail_{q['len']}", q['x'], q['y'], q['hub'], tilt=45)
    for q in H.rides():
        put('#f3b9c6', 'carousel', q['x'], q['y'], skip=('cup', 'floor'))
        bpy.ops.mesh.primitive_cylinder_add(radius=q['r'] * U, depth=3 * U, vertices=96, location=to3(q['x'], q['y'], ground(q['x'], q['y']) - 1.5))
        out.append(bpy.context.object)
        out[-1].data.materials.append(material('prop_floor', Base_Color='#f3d9c4', Roughness=0.6))
    for q in H.h['trains']:
        put('#8a5a34', 'train_track', q['track']['x'], q['track']['y'])
        for p, _ in solid:
            put('#c67b3c', 'station', *middle(p))
    for q in H.h['cannons']:
        way = np.array(q['to'], float) - [q['x'], q['y']]
        put('#5a2c17', 'cannon', q['x'], q['y'], turn=math.degrees(math.atan2(way[1], way[0])))
        for p, h in solid:
            if h > 60:                 # the low one is the cannon itself
                put('#ff9dc4', 'castle_tower', *middle(p))
    for q in H.h.get('drawbridges', []):
        put('#ff9dc4', 'castle_gate', q['x'], q['y'])
    return out


GROUND = ['#ff9fc4', '#e9b56c', '#f1f1fc']       # the tables of scenery*.py, for the light they bounce


def bake_light(H, objs, samples):
    """Sky (direct and bounced) plus the bounced part of the sun, without surface colour."""
    s = bpy.context.scene
    copies = []
    for o in objs:
        c = link(o.copy())
        c.data = o.data.copy()
        copies.append(c)
    big = join(copies, 'bake')
    big.data.uv_layers.active = big.data.uv_layers['uv1']
    for o in objs:
        o.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=60, location=(5, -3, -1.6))
    floor = bpy.context.object
    floor.data.materials.append(material('floor', Base_Color=GROUND[H.k], Roughness=0.8))
    props = dummy_props(H)
    sun = scenery.world_light(H.k)
    world = s.world.node_tree
    img = bpy.data.images.new('light', LIGHT, LIGHT, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    for m in {sl.material.name: sl.material for sl in big.material_slots}.values():
        t = m.node_tree.nodes.new('ShaderNodeTexImage')
        t.name, t.image = 'bake_target', img
        m.node_tree.nodes.active = t
    s.render.bake.margin = 6
    s.render.bake.margin_type = 'EXTEND'
    s.cycles.samples = samples
    s.cycles.diffuse_bounces = s.cycles.max_bounces = 6
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.cycles.sample_clamp_indirect = 6
    select([big])

    def run(parts):
        bpy.ops.object.bake(type='DIFFUSE', pass_filter=parts)
        a = np.empty(LIGHT * LIGHT * 4, np.float32)
        img.pixels.foreach_get(a)
        return a.reshape(LIGHT, LIGHT, 4)[..., :3].copy()

    sun.hide_render = True
    light = run({'DIRECT', 'INDIRECT'})
    sun.hide_render = False
    dark = [n for n in world.nodes if n.type == 'BACKGROUND']
    keep = []
    for n in dark:
        sock = n.inputs['Strength']
        keep.append((sock, sock.links[0].from_socket if sock.links else None, sock.default_value))
        for l in list(sock.links):
            world.links.remove(l)
        sock.default_value = 0
    light += run({'INDIRECT'})
    for sock, src, v in keep:
        sock.default_value = v
        if src:
            world.links.new(src, sock)
    for m in {sl.material.name: sl.material for sl in big.material_slots}.values():
        m.node_tree.nodes.remove(m.node_tree.nodes['bake_target'])
    cover = coverage(objs)
    light = finish(light, cover, coverage([o for o in objs if o.name.startswith('pipes_well')]))
    for o in [big, floor, sun] + props:
        bpy.data.objects.remove(o)
    for o in objs:
        o.hide_render = False
    print('LIGHT mean', light[cover].mean(0).round(3), 'max', light[cover].max().round(2), 'min', light[cover].min().round(4))
    png = path('build', 'textures', f'light_{H.n:02d}.png')
    out = bpy.data.images.new('lm', LIGHT, LIGHT)
    out.colorspace_settings.name = 'Non-Color'
    px = np.ones((LIGHT, LIGHT, 4), np.float32)
    px[..., :3] = np.sqrt(np.clip(light / 4, 0, 1))
    out.pixels.foreach_set(px.ravel())
    out.filepath_raw, out.file_format = png, 'PNG'
    out.save()
    webp = game_file(H, f'{H.n:02d}_light.webp')
    subprocess.run(['cwebp', '-quiet', '-q', '92', '-m', '6', '-sharp_yuv', png, '-o', webp], check=True)
    print('LIGHTMAP', webp, f'{os.path.getsize(webp) / 1e6:.2f} MB')


def coverage(objs):
    """Which lightmap pixels lie on a chart."""
    m = np.zeros((LIGHT, LIGHT), bool)
    for o in objs:
        me = o.data
        a = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers['uv1'].data.foreach_get('uv', a)
        t = a.reshape(-1, 3, 2) * LIGHT
        n = np.ceil(np.maximum(np.ptp(t, axis=1).max(1), 1)).astype(int)
        for size in np.unique(n):
            q = t[n == size]
            g = np.linspace(0, 1, size + 2)
            A, B = np.meshgrid(g, g)
            k = A + B <= 1.0001
            A, B = A[k][None, :, None], B[k][None, :, None]
            for c in range(0, len(q), 4000):
                z = q[c:c + 4000]
                p = z[:, :1] * (1 - A - B) + z[:, 1:2] * A + z[:, 2:] * B
                i = np.clip(p.astype(int), 0, LIGHT - 1).reshape(-1, 2)
                m[i[:, 1], i[:, 0]] = True
    return m


def finish(light, cover, deep):
    """Denoise inside the charts, then let their edges bleed outwards so filtering never meets black.
    Parts buried in something else (turf under the rail, cake behind a drip) count as outside too.
    deep: pixels that are dark because no light gets there, as in a shaft, and have to stay so."""
    seen = light.max(-1)
    lit = (cover & (seen > 0.03)).astype(np.float32)
    f = [np.exp(-2 * (np.pi * np.fft.fftfreq(LIGHT) * 7) ** 2), np.exp(-2 * (np.pi * np.fft.rfftfreq(LIGHT) * 7) ** 2)]
    blur = lambda a: np.fft.irfft2(np.fft.rfft2(a) * f[0][:, None] * f[1][None], s=a.shape)
    around = blur(seen * lit) / np.maximum(blur(lit), 1e-3)
    buried = cover & ((seen < 0.03) | (seen < 0.38 * around))
    for x in (0, 1):                 # pixels half inside go too
        buried = buried | np.roll(buried, 1, x) | np.roll(buried, -1, x)
    cover = cover & (~buried | deep)
    light = denoise(light, cover)
    a, w = light * cover[..., None], cover.astype(np.float32)
    out, done = light.copy(), cover.copy()
    for _ in range(48):
        sa = sum(np.roll(np.roll(a, i, 0), j, 1) for i in (-1, 0, 1) for j in (-1, 0, 1))
        sw = sum(np.roll(np.roll(w, i, 0), j, 1) for i in (-1, 0, 1) for j in (-1, 0, 1))
        new = (~done) & (sw > 0)
        out[new] = sa[new] / sw[new][:, None]
        done |= new
        a, w = out * done[..., None], done.astype(np.float32)
    out[~done] = light[cover].mean(0)
    return out


def denoise(light, cover):
    """Open Image Denoise through the compositor; falls back to the raw bake."""
    s = bpy.context.scene
    fill = finish_fill(light, cover)
    img = bpy.data.images.new('noisy', LIGHT, LIGHT, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(np.dstack([fill, np.ones((LIGHT, LIGHT))]).astype(np.float32).ravel())
    img.pack()
    tree = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
    a = tree.nodes.new('CompositorNodeImage')
    a.image = img
    d = tree.nodes.new('CompositorNodeDenoise')
    for sock in d.inputs:
        if sock.name == 'HDR':
            sock.default_value = True
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    o = tree.nodes.new('NodeGroupOutput')
    tree.links.new(a.outputs[0], d.inputs[0])
    tree.links.new(d.outputs[0], o.inputs[0])
    view = bpy.data.scenes.new('denoise')
    view.compositing_node_group = tree
    view.render.engine = 'BLENDER_WORKBENCH'
    view.camera = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    view.collection.objects.link(view.camera)
    view.render.resolution_x = view.render.resolution_y = LIGHT
    view.render.resolution_percentage = 100
    view.view_settings.view_transform = 'Raw'
    view.render.image_settings.file_format = 'OPEN_EXR'
    view.render.image_settings.color_depth = '32'
    view.render.filepath = path('build', 'textures', 'denoised.exr')
    bpy.ops.render.render(write_still=True, scene=view.name)
    res = bpy.data.images.load(view.render.filepath)
    res.colorspace_settings.name = 'Non-Color'
    out = np.empty(LIGHT * LIGHT * 4, np.float32)
    res.pixels.foreach_get(out)
    out = out.reshape(LIGHT, LIGHT, 4)[..., :3]
    bpy.data.scenes.remove(view)
    bpy.data.images.remove(res)
    bpy.data.images.remove(img)
    err = np.abs(out[cover].mean() / max(light[cover].mean(), 1e-6) - 1)
    print(f'DENOISED mean shift {err:.3%}')
    return np.maximum(out, 0) if err < 0.05 else light


def finish_fill(light, cover):
    out, w = light * cover[..., None], cover.astype(np.float32)
    for _ in range(12):
        sa = sum(np.roll(out, i, x) for x in (0, 1) for i in (-1, 1))
        sw = sum(np.roll(w, i, x) for x in (0, 1) for i in (-1, 1))
        new = (w == 0) & (sw > 0)
        out[new] = sa[new] / sw[new][:, None]
        w[new] = 1
    out[w == 0] = light[cover].mean(0)
    return out


def export(H, objs):
    """Only names travel: each material is an empty shell called after its texture set.
    Then whole numbers replace floats (KHR_mesh_quantization, which every loader reads by itself).
    --meshopt packs it to a third of the size, but then the game must give its loader a MeshoptDecoder."""
    keep = {}
    for o in objs:
        m = o.data.materials[0]
        if m.name not in keep:
            keep[m.name] = m
    shells = {}
    for name, m in keep.items():
        m.name = name + '__full'
        shells[m] = bpy.data.materials.new(name)
    for o in objs:
        o.data.materials[0] = shells[o.data.materials[0]]
    raw, out = path('build', 'masters', f'{H.n:02d}_raw.glb'), game_file(H, f'{H.n:02d}.glb')
    select(objs)
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                              export_image_format='NONE', export_tangents=False, export_animations=False, export_extras=False,
                              export_cameras=False, export_lights=False, export_vertex_color='NONE')
    for o in objs:
        m = next(m for m, s in shells.items() if s == o.data.materials[0])
        o.data.materials[0] = m
    for m, s in shells.items():
        n = s.name
        bpy.data.materials.remove(s)
        m.name = n
    subprocess.run(['npx', '--yes', '@gltf-transform/cli@4.5.1', 'meshopt' if '--meshopt' in args() else 'quantize', raw, out, '--quantize-position', '15',
                    '--quantize-texcoord', '14', '--quantize-normal', '10'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print('EXPORTED', out, f'raw {os.path.getsize(raw) / 1e6:.2f} MB, packed', f'{os.path.getsize(out) / 1e6:.2f} MB')
    return out


# ── Looking at it ───────────────────────────────────────────────────────────

def views(H):
    """name -> (camera, target, lens, f-stop), board units."""
    b = np.vstack(H.fair)
    c, w = (b.min(0) + b.max(0)) / 2, np.ptp(b, axis=0)
    t, q = np.array(H.h['tee'], float), np.array(H.h['cup'], float)
    a = unit(q - t)
    s = max(w[0] / 820, w[1] / 420)
    # The first thing on the hole worth a close look.
    spot = next((np.mean(p, 0) for key in ('bridges', 'ice', 'sand', 'blocks', 'water') for p in H.polys(key)), None)
    for key in ('jumps', 'boosts', 'slopes'):
        if H.h[key]:
            spot = H.areas(key)[0].mean(0) + (H.wet()[0].mean(0) if H.wet() and key == 'jumps' else H.areas(key)[0].mean(0))
            spot = spot / 2
    if len(H.fair) > 1:
        spot = c
    for key in ('discs', 'gates', 'springs', 'loops', 'belts'):
        for g in H.h[key][:1]:
            spot = np.array([g['x'], g['y']], float) if 'x' in g else np.mean(g['area'], 0) if 'area' in g else (np.array(g['a'], float) + g['b']) / 2
    if H.h['mounds']:
        spot = np.array([H.h['mounds'][0]['x'], H.h['mounds'][0]['y']])
    spot = c if spot is None else spot
    return {
        'spot': ((spot[0] - 170, spot[1] + 300, 210), (spot[0], spot[1], -6), 46, None),
        'play': ((c[0] - 420 * s, c[1] + 760 * s, 640 * s), (c[0] - 10, c[1] + 40, -30), 46, None),
        'putt': ((*(t - a * 215 + [0, 55]), 120), (*(t + a * 150), 5), 34, None),
        'top': ((c[0], c[1] + 1, 1500 * s), (c[0], c[1], 0), 50, None),
        'drip': ((c[0] - 150, b[:, 1].max() + 215, 62), (c[0] - 100, b[:, 1].max() + 30, -34), 62, 16),
        'rail': ((t[0] + 62, t[1] + 30, 30), (t[0] - 10, t[1] - 140, 6), 50, 22),
        'turf': ((t[0] - 58, t[1] + 72, 21), (t[0] + 6, t[1] - 6, 4), 50, 26),
        'cup': ((q[0] - 90, q[1] + 60, 62), (q[0], q[1], 0), 60, 26),
    }


def stage(H, fake_pieces=True):
    """The world's light, a stand-in table and stand-in pieces."""
    scenery.world_light(H.k)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(5, -3, -1.6))
    floor = bpy.context.object
    floor.name = 'table'
    floor.data.materials.append(material('table', lambda n, p: (
        n.put(p.inputs['Normal'], n.bump(n.noise(n.obj(), 0.8, 4, 0.5, 1.5), 0.25, 0.6)),
        n.put(p.inputs['Base Color'], n.mix(n.noise(n.obj(), 0.5), '#ff9cc2', '#ffc0d8' if H.k == 0 else GROUND[H.k]))), Roughness=0.5))
    if not fake_pieces:
        return
    if '--bare' not in args():
        landmarks(H)
    x, y = H.h['tee']
    z = float(H.height(np.array([x, y])))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=9 * U, location=to3(x, y, 9 + z))
    b = bpy.context.object
    b.data.polygons.foreach_set('use_smooth', [True] * len(b.data.polygons))
    b.data.materials.append(material('ball', Base_Color='#fff6ec', Roughness=0.25, Coat_Weight=1.0))
    for i, (px, py, r) in enumerate(H.h['posts'] + H.h['bumpers']):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=r * U, location=to3(px, py, float(H.height(np.array([px, py]))) + r * 0.4))
        o = bpy.context.object
        o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
        o.data.materials.append(material('gum', Base_Color=['#ff7a1f', '#a24dff', '#ffc21f'][i % 3], Roughness=0.5))


def shoot(H, tag, names, samples=160, w=1600, h=900):
    if '--draft' in args():
        samples, w, h = 32, 960, 540
    free = {f'look{i}': (v[:3], v[3:6], 45, None) for i, v in enumerate([float(q) for q in n.split(',')] for n in names if ',' in n)}
    names = [n for n in names if ',' not in n] + list(free)
    for name, (pos, at, lens, stop) in {**views(H), **free}.items():
        if names and name not in names:
            continue
        lift = float(H.height(np.array(at[:2])))
        camera(to3(*pos[:2], pos[2] + lift), to3(*at[:2], at[2] + lift), lens, stop and stop / 14)
        render(f'course_{H.n:02d}_{tag}_{name}.png', w, h, samples)


def game_light(H):
    """Swap in the shipped lightmap for everything but the direct sun, as the game does."""
    img = bpy.data.images.load(game_file(H, f'{H.n:02d}_light.webp'))
    img.colorspace_settings.name = 'Non-Color'
    done = set()
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH' or 'uv1' not in o.data.uv_layers:
            continue
        o.visible_diffuse = False                      # its bounces are in the map already
        m = o.data.materials[0]
        if m.name in done:
            continue
        done.add(m.name)
        n = Nodes(m.node_tree)
        p = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
        out = next(x for x in m.node_tree.nodes if x.type == 'OUTPUT_MATERIAL')
        t = n.add('ShaderNodeTexImage', {'image': img}, Vector=n.add('ShaderNodeUVMap', {'uv_map': 'uv1'}).outputs[0]).outputs[0]
        lit = n.vmath('MULTIPLY', n.vmath('MULTIPLY', t, t), (4.0, 4.0, 4.0))
        col = p.inputs['Base Color'].links[0].from_socket
        glow = n.add('ShaderNodeEmission', Color=n.vmath('MULTIPLY', col, lit))
        both = n.add('ShaderNodeAddShader')
        n.link(p.outputs[0], both.inputs[0])
        n.link(glow.outputs[0], both.inputs[1])
        n.link(both.outputs[0], out.inputs[0])
    s = bpy.context.scene
    s.world.cycles_visibility.diffuse = False
    s.cycles.diffuse_bounces = 0


def reimport(H):
    """The shipped GLB with the shipped textures."""
    bpy.ops.import_scene.gltf(filepath=game_file(H, f'{H.n:02d}.glb'))
    objs = [o for o in bpy.context.selected_objects if o.type == 'MESH']
    for o in objs:
        name = o.data.materials[0].name.split('__')[0].split('.')[0]
        for l, key in zip(list(o.data.uv_layers), ('UVMap', 'uv1')):
            l.name = key
        bpy.data.materials[o.data.materials[0].name].name = name + '__shell'
        o.data.materials[0] = surface(name)
    print('REIMPORTED', sorted((o.name, len(o.data.polygons), len(o.data.vertices)) for o in objs))
    return objs


if __name__ == '__main__':
    scenery.join_worlds()
    a = args()
    cut = a.index('--view') if '--view' in a else len(a)
    names = a[cut + 1:]
    flags = [x for x in a[:cut] if x.startswith('--')]
    for number in [int(x) for x in a[:cut] if not x.startswith('--')]:
        H = Hole(number)
        if '--light' in flags:
            # The exported meshes stay as they are: bake from the master saved with them.
            bpy.ops.wm.open_mainfile(filepath=path('build', 'masters', f'hole_{number:02d}.blend'))
            bake_light(H, [o for o in bpy.context.scene.objects if o.type == 'MESH' and 'uv1' in o.data.uv_layers and not o.hide_render], LIGHT_SAMPLES)
        elif '--check' not in flags or '--render' in flags:
            reset()
            objs, master = build(H, '--draft' in flags)
            if '--no-light' not in flags and '--test' not in flags:
                bake_light(H, objs, 48 if '--draft' in flags else LIGHT_SAMPLES)
            if '--test' not in flags:
                export(H, objs)
                bpy.ops.wm.save_as_mainfile(filepath=path('build', 'masters', f'hole_{number:02d}.blend'), compress=True)
            if '--render' in flags:
                stage(H)
                shoot(H, 'cycles', names)
        if '--check' in flags:
            reset()
            reimport(H)
            stage(H)
            game_light(H)
            shoot(H, 'game', names)
