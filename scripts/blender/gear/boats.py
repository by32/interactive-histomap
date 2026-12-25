"""The vessels: the thirty-oared galley that lay ready at Thermopylae to carry
news to the fleet (Herodotus 8.21), and two small boats drawn up on the sand.

A hull is a table of stations from the stern to the bow. Everything on it (the
wales, the ribs, the thwarts, the eye) asks the hull where its surface is, so
it all follows the same lines. The bow points to +z.
"""
import math

import numpy as np

from common.dress import srgb
from gear.kit import CLAY, GREY_WOOD, OAK, OCHRE, PINE, PITCH, ROPE, WICKER, WOOL, Piece, lathe, loft, noise, tube

STAGING = 0x75603F
FADED_RED = 0x7E3D29
SAIL = 0xC4B797
EYE_WHITE = 0xB5A98C


def unit(v):
    v = np.asarray(v, dtype=np.float64)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def ease(a, b, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def spline(rows, t):
    """A smooth curve through `rows` (its first axis), t counted in rows"""
    rows, t = np.asarray(rows, dtype=np.float64), np.asarray(t, dtype=np.float64)
    n = len(rows)
    i = np.clip(np.floor(t).astype(int), 0, n - 2)
    f = (t - i)[(...,) + (None,) * (rows.ndim - 1)]
    slope = np.gradient(rows, axis=0)
    a, b, da, db = rows[i], rows[i + 1], slope[i], slope[i + 1]
    return a * (2 * f**3 - 3 * f**2 + 1) + b * (3 * f**2 - 2 * f**3) + da * (f**3 - 2 * f**2 + f) + db * (f**3 - f**2)


def mix(colour, other, k):
    """From one hex colour toward another, as linear rgb"""
    return srgb(colour) * (1 - k) + srgb(other) * k


# ---------- timber ----------
def strakes(grid, colours, closed=False, flip=False, seam=0.0):
    """Boards laid edge to edge: `grid` is points along x edges across x 3. Each board has its own
    edges, so it is smooth along its length and the seams between boards stay crisp; `seam`
    darkens the first edge of each, where dirt and caulking gather."""
    grid = np.asarray(grid, dtype=np.float64)
    n, k = grid.shape[:2]
    boards = k if closed else k - 1
    if not isinstance(colours, list):
        colours = [colours]
    verts, tris, paint = [], [], []
    for j in range(boards):
        base = j * n * 2
        verts.append(np.stack([grid[:, j], grid[:, (j + 1) % k]], axis=1).reshape(-1, 3))
        c = colours[j % len(colours)]
        c = srgb(c) if np.ndim(c) == 0 else c
        paint.append(np.tile([c * (1 - seam), c * (1 + seam * 0.35)], (n, 1)))
        for i in range(n - 1):
            a = base + i * 2
            tris += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
    tris = np.array(tris)
    return Piece(np.concatenate(verts), tris[:, ::-1] if flip else tris, np.concatenate(paint), smooth=True)


def beam(path, w, h, colour, up=(0, 1, 0), ends=True):
    """A squared timber along some points: w across, h along `up`; both may change along it"""
    p = np.asarray(path, dtype=np.float64)
    n = len(p)
    way = unit(np.gradient(p, axis=0))
    side = unit(np.cross(np.broadcast_to(np.asarray(up, dtype=np.float64), (n, 3)), way))
    top = np.cross(way, side)
    w, h = (np.broadcast_to(np.asarray(k, dtype=np.float64), (n,))[:, None] / 2 for k in (w, h))
    ring = np.stack([p + side * w - top * h, p + side * w + top * h, p - side * w + top * h, p - side * w - top * h], axis=1)
    piece = strakes(ring, colour, closed=True)
    if ends:
        m = len(piece.verts)
        c = piece.color[0]
        piece.verts = np.concatenate([piece.verts, ring[0], ring[-1]])
        piece.color = np.concatenate([piece.color, np.tile(c, (8, 1))])
        piece.tris = np.concatenate([piece.tris, np.array([(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7)]) + m])
    return piece


def mirrored(piece):
    out = piece.copy()
    out.verts[:, 0] *= -1
    out.tris = out.tris[:, ::-1]
    return out


def both(piece):
    return [piece, mirrored(piece)]


def worn(piece, seed=0, amount=0.4, size=0.5, along=2):
    """Mottled by weather, the blotches drawn out along the grain (axis `along`)"""
    k = np.ones(3)
    k[along] = 0.3
    return piece.shade(lambda v: 1 - amount / 2 + amount * noise(v * k, size, seed))


def rope(a, b, r=0.016, sag=0.0, n=2, colour=ROPE, sides=3):
    t = np.linspace(0, 1, n)[:, None]
    p = np.asarray(a, dtype=np.float64) * (1 - t) + np.asarray(b, dtype=np.float64) * t
    p[:, 1] -= sag * np.sin(t[:, 0] * math.pi)
    return tube(p, r, colour, sides, caps=False)


def oar(grip, tip, wide=0.095, r=0.036, blade=0.85, colour=PINE, roll=0.0, far=False):
    """From the grip to the blade's tip; the blade lies flat, `roll` radians off"""
    grip, tip = np.asarray(grip, dtype=np.float64), np.asarray(tip, dtype=np.float64)
    long = np.linalg.norm(tip - grip)
    way = (tip - grip) / long
    side = unit(np.cross((0, 1, 0), way))
    top = np.cross(way, side)
    side, top = side * math.cos(roll) + top * math.sin(roll), top * math.cos(roll) - side * math.sin(roll)
    if far:
        at = [(0, r, r), (long - blade, r, r), (long - blade * 0.2, wide, 0.014)]
        turn = np.array([0, 2.4, 3.9])
    else:
        at = [(0, r * 0.6, r * 0.6), (0.45, r * 1.2, r * 1.2), (long - blade, r * 0.85, r * 0.85), (long - blade * 0.6, wide * 0.85, 0.015), (long - 0.06, wide, 0.011), (long, wide * 0.7, 0.008)]
        turn = np.arange(4) * math.pi / 2
    rings = np.array([[grip + way * s + side * a * math.cos(t) + top * b * math.sin(t) for t in turn] for s, a, b in at])
    n, k = rings.shape[:2]
    tris = [t for i in range(n - 1) for j in range(k) for q, w in ((i * k + j, i * k + (j + 1) % k),) for t in ((q, w, w + k), (q, w + k, q + k))]
    last = (n - 1) * k
    tris += [(last, last + 1, last + 2)] + ([(last, last + 2, last + 3)] if k == 4 else [])
    piece = Piece(rings.reshape(-1, 3), tris, colour, smooth=True)
    # hands blacken the grip, water darkens the blade
    s = (piece.verts - grip) @ way / long
    piece.color *= (0.72 + 0.28 * ease(0.02, 0.2, s) - 0.3 * ease(0.86, 1.0, s))[:, None]
    return piece


# ---------- hulls ----------
#: cross-sections from the keel (0, 0) to the gunwale (1, 1), as breadth and height: round amidships, sharp at the ends
ROUND = np.array([(0, 0), (0.30, 0.045), (0.58, 0.13), (0.78, 0.27), (0.89, 0.46), (0.955, 0.72), (1, 1)])
SHARP = np.array([(0, 0), (0.10, 0.14), (0.22, 0.29), (0.37, 0.45), (0.55, 0.62), (0.77, 0.81), (1, 1)])


class Hull:
    """`table`: for each station from the stern to the bow, the keel's z and y, the gunwale's z and y,
    the half breadth, and how round it is (0..1). `beak`: how far the forefoot stands out ahead."""

    def __init__(self, table, beak=0.0, keel=0.04):
        self.table, self.beak, self.keel = np.asarray(table, dtype=np.float64), beak, keel
        self.last = len(self.table) - 1
        self.fine_u = np.linspace(0, self.last, 800)
        self.fine_v = np.linspace(0, 1, 121)
        self.rail_z = self.at(self.fine_u, 1.0)[:, 2]

    def at(self, u, v):
        """The skin on the +x side: u in stations, v from the keel 0 to the gunwale 1"""
        u, v = np.broadcast_arrays(np.asarray(u, dtype=np.float64), np.asarray(v, dtype=np.float64))
        kz, ky, gz, gy, b, full = np.moveaxis(spline(self.table, np.clip(u, 0, self.last)), -1, 0)
        full = np.clip(full, 0, 1)[..., None]
        shape = spline(ROUND, v * 6) * full + spline(SHARP, v * 6) * (1 - full)
        w, h = shape[..., 0], shape[..., 1]
        x = self.keel + (np.maximum(b, self.keel) - self.keel) * w
        z = kz + (gz - kz) * h
        if self.beak:
            near = np.clip((u - self.last + 2) / 2, 0, 1) ** 2.6
            z = z + self.beak * near * np.exp(-(((h - 0.2) / np.where(h < 0.2, 0.17, 0.13)) ** 2))
            x = x + 0.03 * near * np.exp(-(((h - 0.2) / 0.1) ** 2))
        return np.stack([x, ky + (gy - ky) * h, z], axis=-1)

    def out(self, u, v):
        """Which way the skin faces there"""
        e = 1e-3
        v0, v1 = np.clip(v - e, 0, 1), np.clip(v + e, 0, 1)
        u0, u1 = np.clip(u - e, 0, self.last), np.clip(u + e, 0, self.last)
        return unit(np.cross(self.at(u, v1) - self.at(u, v0), self.at(u1, v) - self.at(u0, v)))

    def inside(self, u, v, thick=0.05):
        p, n = self.at(u, v), self.out(u, v)
        t = np.minimum(thick, p[..., 0] * 0.45)[..., None]
        q = p - n * t
        q[..., 1] = np.where(np.asarray(v) >= 1, p[..., 1], q[..., 1])
        q[..., 0] = np.maximum(q[..., 0], 0.004)
        return q

    def level(self, u, y):
        """v where the skin of station u stands y high"""
        return np.array([np.interp(h, self.at(k, self.fine_v)[:, 1], self.fine_v) for k, h in zip(np.atleast_1d(u), np.broadcast_to(y, np.shape(np.atleast_1d(u))))])

    def station(self, z):
        """u where the gunwale passes z"""
        return np.interp(z, self.rail_z, self.fine_u)

    def find(self, y, z):
        """u, v of the points of the side seen at (y, z)"""
        want = np.stack([y, z], axis=-1)
        u, v = self.station(z), np.full(np.shape(z), 0.7)
        for _ in range(25):
            e = 1e-3
            p = self.at(u, v)[..., 1:]
            du, dv = (self.at(u + e, v)[..., 1:] - p) / e, (self.at(u, v + e)[..., 1:] - p) / e
            d = want - p
            det = du[..., 0] * dv[..., 1] - du[..., 1] * dv[..., 0]
            u = np.clip(u + 0.8 * (d[..., 0] * dv[..., 1] - d[..., 1] * dv[..., 0]) / det, 0, self.last - e * 2)
            v = np.clip(v + 0.8 * (du[..., 0] * d[..., 1] - du[..., 1] * d[..., 0]) / det, 0, 1 - e * 2)
        return u, v

    # ----- what a shipwright makes on it -----
    def breadth(self, y, z, thick=0.05):
        """How far the inside of the hull stands from the middle there"""
        y, z = np.broadcast_arrays(np.asarray(y, dtype=np.float64), np.asarray(z, dtype=np.float64))
        return self.inside(*self.find(y, z), thick)[..., 0]

    def skin(self, us, vs, colours, seam=0.35):
        return both(strakes(self.at(us[:, None], np.asarray(vs)[None, :]), colours, seam=seam))

    def lining(self, us, floor, steps, colours, thick=0.05):
        """The inside, from v = `floor` (one for each station) up to the rail; `steps`: how many
        boards, or how far up each of them ends"""
        steps = np.linspace(0, 1, steps + 1) if np.ndim(steps) == 0 else np.asarray(steps)
        v = floor[:, None] + (1 - floor[:, None]) * steps[None, :]
        return both(strakes(self.inside(us[:, None], v, thick), colours, flip=True, seam=0.35))

    def boards(self, us, floor, count, colours, lift=0.0, thick=0.05):
        """Floor boards or a deck from side to side at v = `floor`"""
        side = self.inside(us, floor, thick)
        t = np.linspace(1, -1, count + 1)[None, :, None]
        return strakes(side[:, None, :] * np.concatenate([t, t * 0 + 1, t * 0 + 1], axis=-1) + (0, lift, 0), colours)

    def rail(self, us, colour, wide=0.1, high=0.055, over=0.025, far=False):
        p = self.at(us, 1.0)
        way = unit(np.gradient(p, axis=0))
        out = unit(np.stack([way[:, 2], 0 * way[:, 0], -way[:, 0]], axis=1))
        # where the sides come together the two rails close to one
        inner = np.minimum(wide - over, p[:, 0] - 0.002)[:, None]
        top = unit(np.cross(way, out))
        ring = np.stack([p + out * over - top * high * 0.5, p + out * over + top * high * 0.5, p - out * inner + top * high * 0.5, p - out * inner - top * high * 0.5], axis=1)
        return both(strakes(ring[:, 1:3] if far else ring, colour))  # its underside is never seen

    def wale(self, us, v, wide, proud, colour):
        """A heavier strake standing proud of the skin"""
        lo, hi = v - wide / 2, v + wide / 2
        a, b, n = self.at(us, lo), self.at(us, hi), self.out(us, np.full(len(us), v))
        thin = np.minimum(proud, a[:, 0] * 0.5 + 0.01)[:, None]
        return both(strakes(np.stack([a + n * thin, b + n * thin, b], axis=1), colour))

    def rib(self, u, v0, v1, steps, colour, wide=0.075, deep=0.06, thick=0.05):
        v = np.linspace(v0, v1, steps + 1)
        half = wide / 2 / max(np.linalg.norm(self.at(u + 0.05, 0.9) - self.at(u - 0.05, 0.9)) / 0.1, 1e-3)
        a, b = self.inside(np.full(len(v), u - half), v, thick), self.inside(np.full(len(v), u + half), v, thick)
        n = -self.out(np.full(len(v), u), v) * deep
        return both(strakes(np.stack([a, a + n, b + n, b], axis=1), colour))

    def backbone(self, us, vs, wide, deep, colour, above=(), before=()):
        """The keel with the posts it rises into: down from the stern, along and up the stem.
        `before` and `above`: more (z, y) points past either end"""
        line = [self.at(us, 0.0)[:, 1:], self.at(np.full(len(vs), self.last), np.asarray(vs))[:, 1:]]
        line = np.concatenate([np.array(before).reshape(-1, 2)[:, ::-1], *line, np.array(above).reshape(-1, 2)[:, ::-1]])
        way = unit(np.gradient(line, axis=0))
        down = np.stack([0 * way[:, 0], -way[:, 1], way[:, 0]], axis=1)
        thin = np.concatenate([np.linspace(0.6, 1, len(before)), np.ones(len(line) - len(before) - len(above)), np.linspace(0.92, 0.6, len(above))])
        path = np.stack([0 * line[:, 0], line[:, 0], line[:, 1]], axis=1) + down * (deep * 0.32 * thin)[:, None]
        return beam(path, wide * thin, deep * thin, colour, up=down)


# ---------- the galley ----------
GALLEY = Hull(
    [
        (-10.72, 3.00, -10.36, 3.10, 0.055, 0.0),
        (-10.82, 2.25, -10.16, 2.60, 0.10, 0.0),
        (-10.48, 1.30, -9.62, 2.08, 0.25, 0.0),
        (-9.72, 0.45, -8.80, 1.70, 0.52, 0.1),
        (-8.55, -0.22, -7.70, 1.41, 0.86, 0.3),
        (-7.00, -0.58, -6.35, 1.21, 1.13, 0.6),
        (-5.00, -0.69, -4.70, 1.08, 1.34, 0.85),
        (-2.50, -0.70, -2.40, 1.01, 1.44, 1.0),
        (0.30, -0.70, 0.30, 1.00, 1.46, 1.0),
        (3.00, -0.70, 3.00, 1.05, 1.41, 0.95),
        (5.40, -0.69, 5.40, 1.15, 1.22, 0.75),
        (7.40, -0.66, 7.40, 1.30, 0.87, 0.45),
        (8.80, -0.58, 8.85, 1.47, 0.45, 0.15),
        (9.55, -0.45, 9.70, 1.62, 0.05, 0.0),
    ],
    beak=1.2,
)
ROOM = 0.95  # from one oarsman to the next: two cubits
TARRED, TARRED_WORN = mix(PITCH, OAK, 0.05), mix(PITCH, OAK, 0.16)


def _tarred(piece, seed):
    """Pitch gone brown where it has worn, with a line of salt and weed along the water"""
    def fn(v):
        k = 0.7 + 1.0 * noise(v * (1, 2.5, 0.35), 0.6, seed) + 0.5 * noise(v * (1, 1, 0.8), 0.23, seed + 3) ** 2
        salt = np.exp(-(((v[:, 1] - 0.06) / 0.09) ** 2)) * (0.5 + noise(v, 0.7, seed + 5))
        return k[:, None] * (1 + salt[:, None] * np.array([0.9, 1.05, 0.85]))
    return piece.shade(fn)


def _eye(hull, z, y, long, high):
    """Painted on the bow so that the ship can see her way: the white, a ring of red, the pupil"""
    n = 16
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    almond = np.stack([np.sin(a) * high * (1 - 0.35 * np.abs(np.cos(a)) ** 3), np.cos(a) * long], axis=1)
    almond[:, 0] += 0.18 * almond[:, 1]  # it follows the sheer, a little raised to the front
    out = []
    ring = lambda r: np.stack([np.sin(a) * r, np.cos(a) * r], axis=1)  # noqa: E731
    r = high * 0.8
    for outer, inner, colour, lift in ((almond, ring(r), EYE_WHITE, 0.012), (ring(r), ring(r * 0.72), FADED_RED, 0.013), (ring(r * 0.72), None, PITCH, 0.013)):
        rows = [outer, inner if inner is not None else outer * 0.02]
        pts = np.stack([np.stack([y + q[:, 0], z + q[:, 1]], axis=1) for q in rows], axis=1)
        u, v = hull.find(pts[..., 0], pts[..., 1])
        p = hull.at(u, v) + hull.out(u, v) * lift
        out += both(strakes(np.concatenate([p, p[:1]]), colour))
    return out


def _curl(start, heading, length, turn, wide, thick, colour, n=8, lean=0.0):
    """One board of the aphlaston: it rises from the stern post and curls in over the helmsman"""
    s = np.linspace(0, 1, n + 1)
    angle = heading - turn * (0.35 * s + 0.65 * s**2)
    step = np.stack([0 * s, np.sin(angle), np.cos(angle)], axis=1) * length / n
    p = np.asarray(start) + np.concatenate([[(0, 0, 0)], np.cumsum((step[:-1] + step[1:]) / 2, axis=0)])
    p[:, 0] += lean * s**1.5
    up = np.stack([0 * s, np.cos(angle), -np.sin(angle)], axis=1)
    return beam(p, np.interp(s, [0, 0.6, 1], [thick, thick, thick * 0.6]), wide * np.interp(s, [0, 0.35, 0.85, 1], [0.8, 1, 0.75, 0.35]), colour, up=up)


def _furled(a, b, ties, n, sides, seed=0):
    """A sail hauled up to its yard by the brails: it bags unevenly between them, the cloth in long folds"""
    a, b = np.asarray(a, dtype=np.float64), np.asarray(b, dtype=np.float64)
    rng = np.random.default_rng(seed)
    knots = np.linspace(0, 1, ties + 1)
    knots[1:-1] += rng.uniform(-0.22, 0.22, ties - 1) / ties
    s = np.sort(np.concatenate([knots, np.linspace(0, 1, n - ties + 1)[1:-1]])) if n > ties * 2 else np.linspace(0, 1, 7)
    bay = np.clip(np.searchsorted(knots, s, side="right") - 1, 0, ties - 1)
    t = (s - knots[bay]) / (knots[bay + 1] - knots[bay])
    skew = rng.uniform(0.75, 1.35, ties)[bay]
    bag = np.clip(4 * t**skew * (1 - t**skew), 0, 1) ** 0.75
    full = rng.uniform(0.35, 1.15, ties)[bay] * bag
    if n < ties * 2:
        bag, full = bag * 0 + 0.8, full * 0 + 0.75
    end = 0.55 + 0.45 * np.minimum(1, 5 * np.minimum(s, 1 - s))
    deep, wide = (0.13 + 0.07 * full) * end, (0.088 + 0.035 * full) * end
    side = unit(np.cross((0, 1, 0), unit(b - a)))
    turn = np.linspace(0, 2 * math.pi, sides, endpoint=False) + 0.3
    fold = np.sin(turn[None, :] * 3 + 5 * noise(np.stack([s * 7, s * 0, s * 0], axis=1), 1.0, seed)[:, None] + 1.0)
    puff = 1 + (0.05 + 0.13 * bag[:, None]) * fold
    mid = a + (b - a) * s[:, None] - np.array([0, 1, 0]) * (deep * 0.95 + 0.02)[:, None]
    rings = mid[:, None] + side * (np.cos(turn) * wide[:, None] * puff)[..., None] + np.array([0, 1, 0]) * (np.sin(turn) * deep[:, None] * puff)[..., None]
    p = loft(rings, SAIL)
    tone = np.append(((0.88 + 0.17 * fold) * (0.84 + 0.16 * np.minimum(1, bag * 2.5))[:, None]).ravel(), [0.7, 0.7])
    p.color *= (tone * (0.78 + 0.4 * noise(p.verts * (1.6, 1, 1.6), 0.45, seed + 2)))[:, None]
    return p, [(a + (b - a) * k, side) for k in knots]


def _coil(at, r, turns=2.6, thick=0.034, n=21):
    """A rope coiled down flat, from the outside in"""
    a = np.linspace(0, 2 * math.pi * turns, n)
    k = r - thick * 1.9 * a / (2 * math.pi)
    path = np.stack([np.cos(a) * k, thick * (0.7 + 0.35 * np.sin(a * 0.8)), np.sin(a) * k * 0.92], axis=1) + np.asarray(at)
    # smooth shading alone would melt the turns into one plate
    return tube(path, thick, ROPE, 3, caps=False).shade(lambda v: np.where(v[:, 1] < at[1] + thick * 0.6, 0.4, 1.0) * (0.7 + 0.4 * noise(v, 0.08, 2)))


def _jar(at, high, tilt=(0, 0, 0), sides=7):
    """A plain transport jar with its neck and pointed foot"""
    shape = [(0.03, 0), (0.15, 0.22), (0.225, 0.56), (0.08, 0.82), (0.095, 1.0)]
    p = lathe([(r * high, y * high) for r, y in shape], mix(CLAY, WICKER, 0.6) * 0.8, sides)
    return p.shade(lambda v: 0.75 + 0.45 * noise(v, 0.12, 5)).turn(*tilt).move(*at)


def galley(far):
    hull = GALLEY
    rng = np.random.default_rng(480)
    out = []
    last = hull.last
    us = np.linspace(0, last, 11) if far else np.concatenate([np.linspace(0, 4, 11)[:-1], np.linspace(4, last, 20)])
    # the skin: tarred strakes under one of red ochre
    vs = [0, 0.2, 0.55, 0.93, 1] if far else [0, 0.30, 0.55, 0.69, 0.80, 0.93, 1]
    dark = [mix(PITCH, OAK, k) for k in (0.03, 0.12, 0.05, 0.16, 0.08, 0.14)]
    for seed, p in enumerate(hull.skin(us, vs, dark[: len(vs) - 2] + [FADED_RED], 0.12 if far else 0.35)):
        red = p.color[:, 0] > 0.1
        old = p.color.copy()
        _tarred(p, seed)
        p.color[red] = old[red] * (0.8 if far else 1) * (0.72 + 0.6 * noise(p.verts[red] * (1, 1, 0.5), 0.5, 9))[:, None]
        out.append(p)
    if not far:
        for v, seed in ((0.69, 2), (0.885, 5)):
            out += [_tarred(p, seed) for p in hull.wale(us[1:], v, 0.052, 0.04, TARRED_WORN)]
    stem = [0.2, 0.55, 1.0] if far else [0.08, 0.16, 0.24, 0.30, 0.36, 0.45, 0.6, 0.8, 1.0]
    ends = us[(us < 4.5) | (us > last - 1.5)]  # the keel between them is under water
    out.append(_tarred(hull.backbone(ends, stem, 0.13, 0.17, TARRED, above=[(9.64, 2.34)] if far else [(9.75, 1.86), (9.74, 2.1), (9.64, 2.34), (9.42, 2.52)]), 7))

    # inside: a floor of loose boards over the bilge, which also keeps the sea out of the picture
    inner = us[us > 1.2] if not far else us[1:]
    inner = inner[inner < last - 0.25]
    low = np.maximum(0.17, hull.at(inner, 0.0)[:, 1] + 0.22)
    floor = hull.level(inner, low)
    wood = [mix(OAK, GREY_WOOD, k) * t for k, t in ((0.35, 0.72), (0.1, 1.05), (0.6, 0.85), (0.2, 1.0))]
    out += [worn(p, 11 + i, 0.5) for i, p in enumerate(hull.lining(inner, floor, 1 if far else 3, wood, 0.09 if far else 0.05))]
    out.append(worn(hull.boards(inner, floor, 1 if far else 6, [mix(STAGING, GREY_WOOD, k) * t for k, t in ((0.1, 0.62), (0.6, 0.85), (0.3, 0.7), (0.7, 0.9), (0.2, 0.6), (0.5, 0.8))]), 13, 0.7))
    out += [worn(p, 15, 0.45) for p in hull.rail(us, mix(OAK, PITCH, 0.35), 0.11, 0.06, far=far)]

    seats = -6.4 + ROOM * np.arange(15)
    for i, z in enumerate(seats + 0.34):
        y = 0.6 + max(0, (abs(z) - 4) * 0.03)
        x = hull.breadth(y, [z - 0.12, z + 0.12]).min() * (0.9 if far else 1) + 0.02
        w = strakes(np.array([[(-x, y, z - 0.13), (-x, y, z + 0.13)], [(x, y, z - 0.13), (x, y, z + 0.13)]]), mix(PINE, GREY_WOOD, 0.35)) if far else beam([(-x, y, z), (x, y, z)], 0.25, 0.05, mix(PINE, GREY_WOOD, rng.uniform(0, 0.9)) * rng.uniform(0.75, 1.15), ends=False)
        out.append(worn(w, 20 + i, 0.4, along=0))
    if not far:
        for i, z in enumerate(seats - 0.12):
            u = hull.station(z)
            out += [worn(p, 40 + i, 0.4, along=1) for p in hull.rib(u, hull.level(u, 0.17)[0], 0.97, 2, mix(OAK, GREY_WOOD, 0.25) * 0.85)]
        out.append(worn(beam([(0, 0.24, -7.0), (0, 0.24, 7.6)], 0.2, 0.16, mix(OAK, GREY_WOOD, 0.35) * 0.85), 60))

    # the oars, blades resting on the water
    for side in (1, -1):
        for i, z in enumerate(seats):
            u = hull.station(z)
            x, y, _ = hull.at(u, 1.0)
            thole = np.array([(x - 0.03) * side, y + 0.075, z])
            reach = 3.15 + rng.normal(0, 0.03)
            yaw = 0.05 * np.sign(rng.uniform(-1, 1)) * rng.uniform(0.2, 1) + 0.03
            drop = thole[1] - 0.015 + rng.normal(0, 0.012)
            flat = math.sqrt(reach**2 - drop**2)
            way = np.array([side * flat * math.cos(yaw), -drop, -flat * math.sin(yaw)]) / reach
            inboard = min(1.12, x - 0.12) + rng.normal(0, 0.03)
            out.append(oar(thole - way * inboard, thole + way * reach, colour=srgb(mix(PINE, GREY_WOOD, rng.uniform(0, 0.45))) * rng.uniform(0.95, 1.3), roll=rng.normal(0, 0.12), r=0.045 if far else 0.038, wide=0.11, far=far))
            if not far:
                out.append(tube([(x * side - 0.03 * side, y, z - 0.07), (x * side - 0.03 * side, y + 0.19, z - 0.07)], [0.023, 0.012], OAK, 3, caps=False))

    # the platform in the stern, where the helmsman stands, and a short one in the bow
    for a, b, y, count in ((-8.75, -6.85, 0.98, 5), (7.45, 9.0, 1.02, 3)):
        span = np.linspace(hull.station(a), hull.station(b), 3 if far else 5)
        v = hull.level(span, y)
        out.append(worn(hull.boards(span, v, 1 if far else count, [mix(PINE, GREY_WOOD, k) for k in (0.2, 0.55, 0.35, 0.65, 0.3)]), 63, 0.45))
        edge = hull.inside(span, v)[-1 if b < 0 else 0]
        out.append(beam([(-edge[0], y - 0.06, edge[2]), (edge[0], y - 0.06, edge[2])], 0.07, 0.13, OAK, ends=False))

    if not far:
        nook = np.array([last - 0.75, last - 0.3, last - 0.02])
        out.append(worn(hull.boards(nook, np.full(3, 0.95), 2, mix(OAK, GREY_WOOD, 0.4)), 66))

    # the aphlaston
    foot, crown = hull.at(0.0, 0.0), hull.at(0.0, 1.0)
    if far:
        out.append(_tarred(_curl((0, 2.85, foot[2] + 0.17), math.radians(92), 1.75, math.radians(165), 0.42, 0.13, TARRED_WORN, 5), 70))
    for i in range(0 if far else 5):
        k = i / 4
        start = foot * (1 - k) + crown * k
        out.append(_tarred(_curl((0, start[1] - 0.12, start[2]), math.radians(97 - 14 * k), 2.0 - k, math.radians(165 - 25 * k), 0.13, 0.06, TARRED_WORN, 9, lean=0.05 * (i % 3 - 1)), 70 + i))
    if not far:
        out.append(_tarred(beam([(-0.16, 3.02, -10.55), (0.16, 3.02, -10.55)], 0.36, 0.05, TARRED_WORN, up=(0, 1, 0.1)), 77))

    out += _eye(hull, 8.62, 0.98, 0.29, 0.125) if not far else []

    # the mast, a little forward of the middle, and the sail brailed up to its yard
    foot, head = np.array([0, 0.1, 0.86]), np.array([0, 8.6, 0.62])
    on = lambda h: foot + (head - foot) * (h - 0.1) / 8.5  # noqa: E731
    out.append(worn(tube([on(0.1), on(8.6)] if far else [on(0.1), on(3), on(6), on(8.42), on(8.6)], [0.105, 0.06] if far else [0.105, 0.1, 0.085, 0.062, 0.03], mix(PINE, OAK, 0.4), 4 if far else 8), 80, 0.4, along=1))
    yaw = math.radians(9)
    arm = np.array([math.cos(yaw), 0.035, math.sin(yaw)])
    slung = on(7.75) + (0, 0, 0.17)
    s = np.array([-1, 0, 1]) if far else np.array([-1, -0.6, -0.14, 0.14, 0.6, 1])
    spar = slung + arm * (s * 3.75)[:, None] + np.array([0, 0.13, 0]) * (np.abs(s) ** 2)[:, None]
    out.append(tube(spar, np.interp(np.abs(s), [0, 1], [0.068, 0.032]), mix(PINE, OAK, 0.3), 3 if far else 5))
    lift = np.array([0, 0.09, 0])
    sail, ties = _furled(slung - arm * 3.45 + lift, slung + arm * 3.45 + lift, 9, 11 if far else 36, 4 if far else 7, seed=6)
    out.append(sail)
    if not far:
        # the gaskets round yard and sail
        for p, side in ties[1:-1]:
            a = np.linspace(0, 2 * math.pi, 9)
            hoop = [p + side * math.cos(k) * 0.092 + np.array([0, 1, 0]) * (0.15 * math.sin(k) - 0.14) for k in a]
            hoop = np.array(hoop)
            along = np.cross(side, (0, 1, 0)) * 0.022
            out.append(strakes(np.stack([hoop - along, hoop + along], axis=1), srgb(ROPE) * 0.6))

    # rigging
    r = 0.02 if far else 0.017
    peak = on(8.35)
    out.append(rope(peak, (0, 1.72, 9.3), r, 0.12, 3 if far else 6))
    out.append(rope(peak, (0, 1.95, -9.1), r, 0.15, 3 if far else 6))
    for side in (1, -1):
        for z in () if far else (0.1, -0.75):
            x, y, _ = hull.at(hull.station(z), 1.0)
            out.append(rope(on(7.95), (side * (x - 0.05), y, z), r, 0.0, 2))
        if not far:
            out.append(rope(spar[0 if side < 0 else -1], (side * 0.62, 1.68, -8.3), 0.012, 0.35, 6))
            out.append(rope(slung + arm * side * 1.7 - (0, 0.25, 0), (side * 0.35, 1.0, 0.1), 0.01, 0.0, 2))

    # two steering oars, tilted up a little in the shallows
    for side in (1, -1):
        top, blade = np.array([side * 0.72, 2.12, -6.95]), np.array([side * 1.16, -0.32, -9.55])
        out.append(worn(oar(top, blade, 0.21, 0.05, 1.55, mix(PINE, OAK, 0.45), roll=side * 1.35, far=far), 90))
        if not far:
            out.append(tube([top + (blade - top) * 0.07, top + (blade - top) * 0.07 + (-side * 0.5, 0.05, 0.1)], 0.02, OAK, 4))
    x = hull.at(hull.station(-7.9), 1.0)[0]
    if not far:
        out.append(_tarred(beam([(-x - 0.22, 1.36, -7.95), (x + 0.22, 1.36, -7.95)], 0.10, 0.11, OAK), 93))

    if not far:
        out += [_jar(at, 0.62, tilt) for at, tilt in (((0.40, 0.2, -6.50), (0.06, 0, -0.1)), ((0.07, 0.2, -6.56), (-0.05, 0, 0.1)), ((-0.30, 0.2, -6.48), (0.05, 0, 0.12)))]
        out += [_coil((-0.4, 0.98, -7.3), 0.28), _coil((0.05, 1.02, 8.0), 0.24)]

    # ashore: the ladder from the quarter, and the stern cable to its stake
    high, low = np.array([0.80, 1.86, -8.75]), np.array([1.4, 0.15, -14.5])
    t = np.linspace(0, 1, 2 if far else 5)[:, None]
    line = high * (1 - t) + low * t - np.array([0, 0.09, 0]) * np.sin(t * math.pi)
    across = unit(np.cross((0, 1, 0), low - high)) * 0.21
    for k in (1, -1):
        out.append(worn(beam(line + across * k, 0.045, 0.075, mix(PINE, GREY_WOOD, 0.4)), 95 + k, 0.4))
    if not far:
        for k in np.linspace(0.05, 0.96, 15):
            c = high * (1 - k) + low * k - np.array([0, 0.09 * math.sin(k * math.pi), 0])
            out.append(tube([c - across * 1.1, c + across * 1.1], 0.02, mix(PINE, OAK, 0.4), 3, caps=False))
    stake = np.array([-2, 0.98, -19.95])
    out.append(rope((-0.42, 1.72, -9.0), stake, 0.026, 0.42, 3 if far else 14, sides=3 if far else 4))
    out.append(worn(tube([(-1.97, 0.3, -19.8), (-2.03, 1.2, -20.1)], [0.065, 0.05], OAK, 3 if far else 6), 97, along=1))
    return out, 1.4


# ---------- small boats ----------
def drawn_up(pieces, lean, sink=0.05):
    """Heeled over on the sand, the keel sunk a little in; damp and sandy toward the ground"""
    for p in pieces:
        p.turn(z=lean)
    low = min(p.verts[:, 1].min() for p in pieces)
    sand = srgb(0x9A8560)
    for p in pieces:
        p.move(y=-low - sink)
        damp = ease(0.0, 0.32, p.verts[:, 1] + 0.1 * (noise(p.verts, 0.3, 8) - 0.5))[:, None]
        p.color = p.color * (0.68 + 0.32 * damp) + sand * 0.10 * (1 - damp)
    return pieces


def _posts(hull, us, far, wide, deep, colour, stern, bow):
    """The keel and the posts it rises into; from far off only the posts are seen"""
    if far:
        return [beam([(0, y0, z0), (0, y1, z1)], wide, deep, colour, up=(0, 0, 1), ends=False) for (z1, y1), (y0, z0) in ((stern[0], hull.at(0.0, 0.45)[1:]), (bow[-1], hull.at(hull.last, 0.45)[1:]))]
    middle = hull.last / 2
    # fewer stations along the flat than where it curves up
    line = np.array([u for i, u in enumerate(us) if abs(u - middle) > middle * 0.6 or i % 5 == 0])
    return [hull.backbone(line, [0.4, 1.0], wide, deep, colour, above=bow, before=stern)]


def _shell(hull, us, vs, colours, inner, keel, rail, seeds, far, ribs=(), wide=0.07):
    """What both boats have: skin, lining, keel and posts, rail and ribs"""
    out = [worn(p, seeds + i, 0.55, 0.45) for i, p in enumerate(hull.skin(us, vs, colours, 0.12 if far else 0.35))]
    span = us[1:-1]
    # far off the skin is flat from the keel to the bilge, and a floor would come through it
    floor = np.full(len(span), 0.0 if far else 0.12)
    out += [worn(p, seeds + 2 + i, 0.5, 0.45) for i, p in enumerate(hull.lining(span, floor, [0, vs[1], 1] if far else 3, inner, thick=0.035))]
    if not far:
        out.append(worn(hull.boards(span, floor, 1, [inner[0] * 0.8], thick=0.035), seeds + 4))
    # the ends are decked where the sides close in
    for a, b in ((0.03, 1.02), (hull.last - 1.02, hull.last - 0.03)):
        ends = np.linspace(a, b, 2 if far else 3)
        out.append(worn(hull.boards(ends, np.full(len(ends), 0.93), 1 if far else 2, [inner[1], inner[3] * 1.1], thick=0.035), seeds + 8))
    out += [worn(p, seeds + 5, 0.5) for p in hull.rail(us, rail, wide, 0.045, 0.02, far)]
    out += [worn(p, seeds + 6, 0.5) for p in keel]
    for z in ribs:
        out += [worn(p, seeds + 7, 0.4, along=1) for p in hull.rib(hull.station(z), 0.2, 0.96, 2, inner[1] * 0.85, 0.06, 0.045, 0.035)]
    return out


def _thwart(hull, z, y, colour, far, wide=0.22):
    x = hull.breadth(y, [z - wide / 2, z + wide / 2], 0.035).min() + 0.01
    if far:
        x *= 0.82
        return strakes(np.array([[(-x, y, z - wide / 2), (-x, y, z + wide / 2)], [(x, y, z - wide / 2), (x, y, z + wide / 2)]]), colour)
    return beam([(-x, y, z), (x, y, z)], wide, 0.04, colour, ends=False)


TENDER = Hull(
    [
        (-3.98, 0.42, -4.22, 1.20, 0.04, 0.0),
        (-3.62, 0.17, -3.60, 1.02, 0.40, 0.2),
        (-2.75, 0.04, -2.65, 0.87, 0.73, 0.65),
        (-1.20, 0.00, -1.15, 0.78, 0.91, 0.95),
        (0.40, 0.00, 0.40, 0.75, 0.93, 1.0),
        (1.80, 0.01, 1.85, 0.80, 0.84, 0.85),
        (3.00, 0.07, 3.10, 0.92, 0.55, 0.45),
        (3.70, 0.20, 3.88, 1.05, 0.23, 0.1),
        (3.96, 0.38, 4.20, 1.16, 0.04, 0.0),
    ],
    keel=0.03,
)


def boat1(far):
    hull = TENDER
    rng = np.random.default_rng(81)
    us = np.linspace(0, hull.last, 9 if far else 15)
    pitch = [mix(PITCH, OAK, k) for k in (0.05, 0.18, 0.10, 0.24)]
    bare = [mix(PINE, GREY_WOOD, 0.35) * 0.95, mix(OAK, GREY_WOOD, 0.4) * 1.1]
    vs = [0, 0.62, 1] if far else [0, 0.24, 0.44, 0.62, 0.82, 1]
    colours = [sum(pitch[:3]) / 3, sum(bare) / 2] if far else pitch[:3] + bare
    inner = [mix(OAK, GREY_WOOD, k) * t for k, t in ((0.3, 0.7), (0.5, 0.95), (0.2, 0.8), (0.6, 1.05))]
    keel = _posts(hull, us, far, 0.075, 0.12, mix(PITCH, OAK, 0.3), [(-4.20, 1.58), (-4.27, 1.38)], [(4.26, 1.28), (4.27, 1.44)])
    out = _shell(hull, us, vs, colours, inner, keel, mix(OAK, GREY_WOOD, 0.3), 100, far, () if far else (-2.4, -1.45, -0.5, 0.45, 1.4, 2.35))
    for i, z in enumerate((-2.0, -1.0, 0.0, 1.0, 2.0)):
        out.append(worn(_thwart(hull, z, 0.52, mix(PINE, GREY_WOOD, rng.uniform(0, 0.8)) * rng.uniform(0.8, 1.1), far), 120 + i, 0.4, along=0))
    # the oars shipped along the thwarts, half with their blades forward
    if far:
        for side in (1, -1):
            out.append(oar((side * 0.3, 0.6, -1.7 * side), (side * 0.42, 0.6, 1.7 * side), 0.12, 0.07, 0.8, mix(PINE, GREY_WOOD, 0.2), far=True))
    else:
        for side in (1, -1):
            for i in range(5):
                x, y = side * (0.25 + 0.085 * (i if i < 3 else i - 2.5)), 0.572 + (0.0 if i < 3 else 0.062)
                slip = rng.uniform(-0.22, 0.22)
                a, b = np.array([x + rng.uniform(-0.05, 0.05), y, -1.65 * side + slip]), np.array([x + side * 0.05 + rng.uniform(-0.07, 0.07), y + 0.01, 1.7 * side + slip])
                out.append(oar(a, b, 0.075, 0.029, 0.75, srgb(mix(PINE, GREY_WOOD, rng.uniform(0, 0.6))) * rng.uniform(0.9, 1.25), roll=rng.uniform(-0.3, 0.3)))
    if not far:
        for z in (-1.75, -0.75, 0.25, 1.25, 2.2):
            p = hull.at(hull.station(z), 1.0) - (0.02, 0, 0)
            out += both(tube([p, p + (0, 0.15, 0)], [0.022, 0.015], OAK, 3, caps=False))
        out.append(_coil((0.02, 0.30, -2.95), 0.2, 1.8, 0.03, 14))
    return drawn_up(out, math.radians(9)), 0.7


COBLE = Hull(
    [
        (-2.55, 0.42, -2.74, 1.08, 0.035, 0.0),
        (-2.28, 0.16, -2.30, 0.88, 0.36, 0.25),
        (-1.55, 0.03, -1.50, 0.71, 0.66, 0.75),
        (-0.45, 0.00, -0.42, 0.62, 0.79, 1.0),
        (0.65, 0.01, 0.68, 0.64, 0.75, 0.9),
        (1.65, 0.06, 1.72, 0.77, 0.50, 0.5),
        (2.28, 0.19, 2.42, 0.95, 0.20, 0.1),
        (2.50, 0.38, 2.72, 1.10, 0.035, 0.0),
    ],
    keel=0.028,
)


def _net(hull, z0, z1, far, seed=5):
    """A net hung over the rail to dry, the rest of it heaped inside, corks along its head rope.
    The mesh shows as a lattice of light and dark"""
    x, y, _ = hull.at(hull.station((z0 + z1) / 2), 1.0)
    fall = np.array([(x + 0.07, y - 0.40), (x + 0.075, y - 0.20), (x + 0.035, y + 0.075), (x - 0.13, y + 0.03), (x - 0.34, y - 0.12), (x - 0.55, y + 0.0), (x - 0.78, y - 0.05), (x - 1.0, y - 0.22), (x - 1.12, y - 0.42)])
    if far:
        fall = fall[[0, 2, 5, 8]]
    n, k = len(fall), 3 if far else 11
    u, v = np.meshgrid(np.linspace(0, 1, k), np.linspace(0, 1, n))
    grid = np.stack([np.repeat(fall[:, :1], k, axis=1), np.repeat(fall[:, 1:], k, axis=1), z0 + (z1 - z0) * (0.5 + (u - 0.5) * (1 + 0.16 * np.cos(v * 7)))], axis=-1)
    ruck = noise(grid, 0.17, seed) - 0.5
    hung = ease(0.35, 0.0, v)
    grid[..., 0] += hung * 0.03 * np.sin(u * 19)
    # it slopes away at the edges of the heap, and hangs in scallops
    grid[..., 1] += (1 - hung) * (0.2 * ruck - 0.55 * np.abs(u - 0.5) ** 2.5 * 2) + hung * (0.12 * np.abs(np.sin(u * 8)) - 0.05)
    tris = []
    for i, j in np.ndindex(n - 1, k - 1):
        a, b, c, d = i * k + j, i * k + j + 1, i * k + k + j, i * k + k + j + 1
        # split so that light corner joins light corner: those lines are the mesh
        tris += [(a, c, d), (a, d, b)] if (i + j) % 2 else [(a, c, b), (b, c, d)]
    p = Piece(grid.reshape(-1, 3), tris, mix(OAK, GREY_WOOD, 0.45), smooth=True)
    if far:
        return [p]
    knots = np.where(np.indices((n, k)).sum(axis=0) % 2, 1.3, 0.4).ravel()
    p.color *= (knots * (0.75 + 0.5 * noise(p.verts, 0.2, seed + 1)))[:, None]
    line = grid[0] + (0.012, 0, 0)
    out = [p, tube(line[::2], 0.014, srgb(ROPE) * 0.8, 3, caps=False)]
    for i in (1, 4, 6, 9):
        out.append(tube([line[i] - (0.01, 0.01, 0.045), line[i] + (0.01, 0.0, 0.045)], 0.028, mix(PINE, GREY_WOOD, 0.4), 3))
    return out


def _basket(at, r, high, far, tilt=(0, 0, 0), sides=8):
    """Wicker: the weave goes in and out round the stakes; it is dark inside"""
    if far:
        p = lathe([(r * 0.75, 0), (r, high)], srgb(WICKER) * 0.8, 5)
        return p.turn(*tilt).move(*at)
    shape = [(0.74, 0), (0.92, 0.35), (1.0, 0.84), (1.08, 0.93), (0.92, 1.0), (0.7, 0.3)]
    p = lathe([(r * k, high * h) for k, h in shape], mix(WICKER, GREY_WOOD, 0.35), sides)
    p.tris = p.tris[(p.tris != len(shape) * sides).all(axis=1)]  # nobody sees it from below
    odd = np.array([(i + j) % 2 for i in range(len(shape)) for j in range(sides)] + [0, 0])
    band = np.append(np.repeat([0.55, 0.95, 0.8, 1.05, 1.0, 0.28], sides), [0.5, 0.25])
    p.verts[:, [0, 2]] *= (1 + 0.035 * odd * (p.verts[:, 1] < high * 0.8))[:, None]
    p.color *= (band * (0.78 + 0.3 * odd) * (0.8 + 0.4 * noise(p.verts, 0.1, 3)))[:, None]
    return p.turn(*tilt).move(*at)


def boat2(far):
    hull = COBLE
    us = np.linspace(0, hull.last, 6 if far else 11)
    bare = [mix(OAK, GREY_WOOD, k) * t for k, t in ((0.55, 0.75), (0.8, 0.95), (0.5, 0.88), (0.9, 1.05))]
    ochre = mix(OCHRE, GREY_WOOD, 0.4)
    vs = [0, 0.84, 1] if far else [0, 0.27, 0.48, 0.66, 0.82, 1]
    inner = [mix(OAK, GREY_WOOD, k) * t for k, t in ((0.5, 0.65), (0.8, 0.9), (0.4, 0.78), (0.9, 1.0))]
    keel = _posts(hull, us, far, 0.065, 0.10, mix(OAK, GREY_WOOD, 0.5) * 0.7, [(-2.78, 1.42), (-2.80, 1.25)], [(2.79, 1.24), (2.80, 1.38)])
    out = _shell(hull, us, vs, ([sum(bare) / 4] if far else bare) + [ochre], inner, keel, mix(OAK, GREY_WOOD, 0.65), 200, far, () if far else (0.35, 1.55), wide=0.06)
    for i, z in enumerate((-0.05, 1.2) if far else (-1.45, -0.05, 1.2)):
        out.append(worn(_thwart(hull, z, 0.44, mix(PINE, GREY_WOOD, 0.3 + 0.3 * i), far, 0.24), 220 + i, 0.4, along=0))
    foot, head = np.array([0, 0.06, 0.30]), np.array([0.02, 3.15, 0.12])
    out.append(worn(tube([foot, head], [0.05, 0.03], mix(PINE, GREY_WOOD, 0.5), 3 if far else 6), 230, along=1))
    # the yard cockbilled against the mast with the sail rolled round it
    low, high = np.array([0.11, 0.36, 0.44]), np.array([0.09, 3.36, 0.20])
    t = np.array([0, 0.5, 1]) if far else np.array([0, 0.09, 0.22, 0.26, 0.42, 0.54, 0.58, 0.74, 0.78, 1])
    pull = np.array([0.7, 0.95, 0.45]) if far else np.array([0.5, 1.0, 1.1, 0.72, 1.1, 0.96, 0.64, 0.86, 0.55, 0.36])
    way = low + (high - low) * (0.07 + 0.86 * t)[:, None] + np.stack([0.012 * np.sin(t * 9), 0 * t, 0.014 * np.sin(t * 7)], axis=1)
    roll = tube(way, pull * 0.084, mix(SAIL, WOOL, 0.3), 3 if far else 6)
    turn = np.append(np.tile(np.arange(3 if far else 6), len(t)), [0, 0])
    # the edge of the cloth winds round the roll
    wound = 0.75 + 0.3 * np.cos((turn / 6 * 2 * math.pi) - roll.verts[:, 1] * 2.6) if not far else 0.8
    out.append(roll.shade(lambda v: wound * (0.72 + 0.5 * noise(v * (2.5, 0.7, 2.5), 0.12, 6))))
    if not far:
        out.append(tube([low, high], [0.034, 0.022], mix(PINE, OAK, 0.4), 3))
        for i in (3, 6, 8):
            out.append(tube([way[i] - (0, 0.022, 0), way[i] + (0, 0.022, 0)], 0.074, srgb(ROPE) * 0.55, 5, caps=False).move(-0.02, 0, -0.02))
        out.append(rope(head - (0, 0.1, 0), (0, 1.02, 2.62), 0.01))
    out += _net(hull, -1.4, -0.2, far)
    out.append(_basket((-0.20, 0.12, 0.74), 0.20, 0.36, far, (0, 0, 0.05)))
    if not far:
        out.append(_basket((0.05, 0.455, 1.2), 0.15, 0.25, far, (0, 0, -0.04), 7))
    return drawn_up(out, math.radians(-10)), 0.55


MODELS = {"galley": galley, "boat1": boat1, "boat2": boat2}
