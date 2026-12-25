"""Carts and wagons: the baggage train of both armies.

Everything stands parked with its pole to the front (+z) and no animal in it.
The Greek carts are two-wheeled, the wheels of the kind seen on vases: one thick
bar from rim to rim that carries the axle, and two lighter ones across it.
"""
import math

import numpy as np

from common.dress import srgb
from gear.kit import CLAY, GOAT_HAIR, GREY_WOOD, HIDE, LINEN, MADDER, OAK, OCHRE, PINE, PURPLE, ROPE, WICKER, WOOL
from gear.kit import Piece, lathe, loft, noise, sheet, tube

DUST = srgb(0x8A7A5E)
HAY = 0x9E8B5E


# ---------- helpers ----------
def mix(a, b, t):
    a, b = (srgb(c) if np.ndim(c) == 0 else np.asarray(c) for c in (a, b))
    return a * (1 - t) + b * t


# wood that has stood out in the weather for years, heavy and light
SILL, PLANK = mix(OAK, 0x716852, 0.45), mix(PINE, 0x80775F, 0.6)


def put(pieces, x=0.0, y=0.0, z=0.0, turn=(0, 0, 0)):
    for p in pieces:
        p.turn(*turn).move(x, y, z)
    return pieces


def tipped(p, a, up):
    """Where a point of a cart goes when it tips by `a` about an axle `up` off the ground"""
    x, y, z = p
    return np.array([x, y * math.cos(a) - z * math.sin(a) + up, y * math.sin(a) + z * math.cos(a)])


def facing(piece, out):
    """Turned to look along `out`: as a whole for one direction, or each triangle to its own"""
    a, b, c = (piece.verts[piece.tris[:, k]] for k in range(3))
    along = (np.cross(b - a, c - a) * out).sum(axis=1)
    back = along < 0 if np.ndim(out) == 2 else np.full(len(along), along.sum() < 0)
    piece.tris = np.where(back[:, None], piece.tris[:, ::-1], piece.tris)
    return piece


def timber(points, wide, deep, color, caps=True):
    """Squared timber along some points: `wide` across it, `deep` upward (one size, or one a point).
    An upright one is `wide` along x and `deep` along z. `caps`: both ends, neither, or "far end" """
    p = np.asarray(points, dtype=np.float64)
    way = np.gradient(p, axis=0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    side = np.cross((0.0, 0.0, 1.0) if abs(way[0][1]) > 0.9 else (0.0, 1.0, 0.0), way)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    up = np.cross(way, side)
    w = np.broadcast_to(np.asarray(wide, dtype=np.float64), (len(p),))[:, None] / 2
    d = np.broadcast_to(np.asarray(deep, dtype=np.float64), (len(p),))[:, None] / 2
    rings = np.stack([p - side * w - up * d, p + side * w - up * d, p + side * w + up * d, p - side * w + up * d], axis=1)
    t = loft(rings, color, caps=False, smooth=False)
    if caps:
        # end grain, which weathers darker
        e = len(p) * 4
        t.verts = np.concatenate([t.verts, rings[0], rings[-1]])
        t.color = np.concatenate([t.color, np.repeat(t.color[:1] * 0.66, 8, axis=0)])
        ends = [(e + 4, e + 5, e + 6), (e + 4, e + 6, e + 7), (e, e + 2, e + 1), (e, e + 3, e + 2)]
        t.tris = np.concatenate([t.tris, ends[:2] if caps == "far end" else ends])
    return t


def tint(rng, color, by=0.18):
    """No two boards are cut from the same tree"""
    return (srgb(color) if np.ndim(color) == 0 else color) * rng.uniform(1 - by, 1 + by) * (1 + rng.uniform(-0.03, 0.03, 3))


def worn(pieces, seed, dust=0.62, high=0.8, tone=1.0):
    """Mottled all over, and the colour of the road from the ground up to `high`. `tone` darkens the
    far ones, which lack the gaps and shadows that the near ones are full of"""
    for i, p in enumerate(pieces):
        p.shade(lambda v, i=i: 0.64 + 0.4 * noise(v, 0.21, seed + i % 7) + 0.32 * noise(v, 0.045, seed + i % 5))
        k = dust * np.clip(1 - p.verts[:, 1] / high, 0, 1) ** 0.8 * (0.55 + 0.9 * noise(p.verts, 0.13, seed + 3))
        k = np.clip(k + 0.05, 0, 0.85)[:, None]
        p.color = (p.color * (1 - k) + DUST * k) * tone
    return pieces


# ---------- wheels: about the x axis, their middle at the origin ----------
def _ring(r, x, a):
    return np.stack([np.full(len(a), x), np.cos(a) * r, np.sin(a) * r], axis=1)


def rim(r, deep, wide, color, segments, felloes, seed):
    """Bent or sawn pieces end to end: crisp edges, a round tread, each its own colour"""
    rng, out, n = np.random.default_rng(seed), [], segments // felloes
    for f in range(felloes):
        a = (f * n + np.arange(n + 1)) * 2 * math.pi / segments
        mid = np.repeat((a[:-1] + a[1:]) / 2, 2)
        away = np.stack([mid * 0, np.cos(mid), np.sin(mid)], axis=1)
        c, o, i = tint(rng, color, 0.16), r - rng.uniform(0, 0.008), r - deep - rng.uniform(-0.006, 0.006)
        # the tread is worn narrower than the rim
        for (r0, x0), (r1, x1), look in (((o, -0.4), (o, 0.4), away), ((i, -0.5), (i, 0.5), -away), ((i, 0.5), (o, 0.4), (1, 0, 0)), ((i, -0.5), (o, -0.4), (-1, 0, 0))):
            p = facing(sheet(np.stack([_ring(r0, x0 * wide, a), _ring(r1, x1 * wide, a)]), c), look)
            # dark where one felloe meets the next
            p.color[[0, n, n + 1, 2 * n + 1]] *= 0.62
            out.append(p)
    return out


def far_wheel(r, deep, wide, color, bars, sides=8):
    """bars: how many go from rim to rim through the middle"""
    a = np.linspace(0, 2 * math.pi, sides + 1)
    mid = np.repeat((a[:-1] + a[1:]) / 2, 2)
    out = [facing(sheet(np.stack([_ring(r, -wide / 2, a), _ring(r, wide / 2, a)]), color), np.stack([mid * 0, np.cos(mid), np.sin(mid)], axis=1)),
           facing(sheet(np.stack([_ring(r - deep, 0, a), _ring(r, 0, a)]), color), (1, 0, 0))]
    for k in range(bars):
        t, w = k * math.pi / bars, wide * 0.45
        way, across = np.array([0, math.cos(t), math.sin(t)]) * (r - deep), np.array([0, -math.sin(t), math.cos(t)]) * w
        out.append(facing(sheet([[-way - across, -way + across], [way - across, way + across]], color, smooth=False), (1, 0, 0)))
    return out


def barred_wheel(r, seed, far=False, color=SILL):
    if far:
        return far_wheel(r, 0.1, 0.09, color, 2)
    rng = np.random.default_rng(seed + 50)
    inner = r - 0.085
    out = rim(r, 0.1, 0.085, color, 20, 5, seed)
    out.append(timber([(0, -inner, 0), (0, -0.13, 0), (0, 0.13, 0), (0, inner, 0)], [0.06, 0.1, 0.1, 0.06], [0.11, 0.17, 0.17, 0.1], tint(rng, color), caps=False))
    d = r * 0.36
    long = math.sqrt(inner**2 - d**2)
    for s in (-1, 1):
        out.append(timber([(0, s * d, -long), (0, s * (d + 0.012), long)], [0.045, 0.045], [0.06, 0.052], tint(rng, PLANK), caps=False))
    return out


def spoked_wheel(r, spokes, seed, far=False, color=SILL, segments=16, felloes=4, spoke=0.026, hub=0.1):
    if far:
        return far_wheel(r, 0.09, 0.09, color, 3, 8)
    rng = np.random.default_rng(seed + 50)
    out = rim(r, 0.085, 0.08, color, segments, felloes, seed)
    for k in range(spokes):
        t = (k + 0.5) * 2 * math.pi / spokes + rng.uniform(-0.02, 0.02)
        way = np.array([0, math.cos(t), math.sin(t)])
        out.append(tube([way * hub * 0.8, way * (r - 0.08)], [spoke, spoke * 0.72], tint(rng, PLANK), 3, caps=False))
    out.append(lathe([(hub * 0.62, -0.15), (hub, -0.05), (hub, 0.05), (hub * 0.62, 0.15)], tint(rng, color) * 0.85, 7).turn(z=math.pi / 2))
    return out


def plank_wheel(r, seed, far=False, color=SILL):
    """Three planks pegged side by side, held by two battens"""
    if far:
        a = np.linspace(0, 2 * math.pi, 9)[:-1]
        return [loft([_ring(r, -0.05, a), _ring(r, 0.05, a)], color, smooth=False)]
    rng = np.random.default_rng(seed)
    lo, hi = math.asin(-0.37), math.asin(0.35)
    out = []
    for arcs, n in (([(lo, hi), (math.pi - hi, math.pi - lo)], 4), ([(hi + 0.012, math.pi - hi - 0.012)], 9), ([(math.pi - lo + 0.012, 2 * math.pi + lo - 0.012)], 9)):
        a = np.concatenate([np.linspace(s, e, n) for s, e in arcs])
        thick, rr = 0.045 + rng.uniform(-0.004, 0.004), r - rng.uniform(0, 0.012)
        p = loft([_ring(rr, -thick, a), _ring(rr, thick, a)], tint(rng, color, 0.2), smooth=False)
        out.append(p)
    # an odd seed is the wheel on the right: battens on its outer side only
    x = 0.062 if seed % 2 else -0.062
    for s in (-1, 1):
        y = s * r * 0.5
        out.append(timber([(x, y + rng.uniform(-0.02, 0.02), -r * 0.8), (x, y, r * 0.8)], 0.05, 0.075, tint(rng, PLANK)))
    # the boss the axle goes through, left thick when the middle plank was dressed
    out.append(timber([(-0.1, 0, 0), (0.1, 0, 0)], 0.2, 0.24, tint(rng, color) * 0.85))
    return out


def on_axle(wheel, gauge, r, z=0.0, turns=(0.5, 1.9), far=False, seed=0, pins=True):
    """A pair of wheels, their axle and its pins; `wheel(seed)` makes one"""
    out = []
    for s, t in zip((-1, 1), turns):
        out += put(put(wheel(seed + (s > 0)), turn=(t, 0, 0)), s * gauge, r, z)
    out.append(timber([(-gauge - 0.17, r, z), (gauge + 0.17, r, z)], 0.08, 0.08, srgb(GREY_WOOD) * 0.8))
    if pins and not far:
        out += [timber([(s * (gauge + 0.135), r - 0.09, z), (s * (gauge + 0.13), r + 0.1, z + 0.01)], 0.022, 0.03, PINE) for s in (-1, 1)]
    return out


# ---------- what is on them ----------
def sack(long, wide, tall, color, seed, far=False):
    """A tied grain sack on its side, its mouth toward +z, settled under its own weight"""
    rows = [(-0.5, 0.55, 0.5), (0.0, 1.05, 1.0), (0.42, 0.5, 0.5)] if far else [(-0.5, 0.5, 0.42), (-0.4, 0.94, 0.88), (0.05, 1.0, 1.0), (0.32, 0.86, 0.84), (0.43, 0.24, 0.3), (0.53, 0.42, 0.2)]
    a = np.linspace(0, 2 * math.pi, 5 if far else 7, endpoint=False) + 0.3
    c, s = np.cos(a), np.sin(a)
    ring = np.stack([np.sign(c) * np.abs(c) ** 0.72, np.where(s < 0, 0.75, 1.0) * np.sign(s) * np.abs(s) ** 0.72], axis=1)
    p = loft([np.stack([ring[:, 0] * w * wide / 2, ring[:, 1] * h * tall / 2, np.full(len(a), t * long)], axis=1) for t, w, h in rows], color, smooth=True)
    bump = (noise(p.verts, 0.17, seed) - 0.5) * 0.3 + 1
    p.verts[:, :2] *= bump[:, None]
    p.verts[:, 1] -= 0.16 * tall * (p.verts[:, 2] / long * 2) ** 2
    p.verts[:, 1] -= p.verts[:, 1].min()
    p.shade(lambda v: 0.68 + 0.56 * noise(v, 0.12, seed + 5))
    if not far:
        # creased where the cord draws it in
        n = np.arange(len(p.verts))
        crease = (n // 7 == 3) & (n % 7 % 2 == 0)
        p.verts[crease, :2] *= 0.93
        p.color[crease] *= 0.8
        p.color[(n // 7 == 4)] *= 0.55
    return p


def amphora(seed, far=False):
    """A transport amphora, 0.7 high, stopped with clay and pitch"""
    c = mix(CLAY, 0x9A8866, 0.6)
    if far:
        return [lathe([(0.05, 0.02), (0.18, 0.38), (0.06, 0.6), (0.07, 0.7)], c, 4)]
    body = lathe([(0.034, 0), (0.14, 0.18), (0.188, 0.38), (0.165, 0.49), (0.06, 0.58), (0.056, 0.655), (0.074, 0.665), (0.07, 0.7)], c, 8)
    body.shade(lambda v: (0.72 + 0.5 * noise(v, 0.13, seed)) * np.where(v[:, 1] > 0.695, 0.35, 1.0))
    ears = [tube([(s * 0.05, 0.635, 0), (s * 0.115, 0.645, 0), (s * 0.135, 0.59, 0), (s * 0.115, 0.5, 0)], 0.016, c * 0.9, 3, caps=False) for s in (-1, 1)]
    return [body, *ears]


def cord(points, r=0.013, color=ROPE, sides=3):
    """Rope; its lay shows as light and dark along it"""
    t = tube(points, r, color, sides, caps=False)
    return t.shade(lambda v: np.where((np.arange(len(v)) // sides + np.arange(len(v)) % sides) % 2, 1.08, 0.78))


def basket(r, tall, seed, far=False):
    """Coils of straw sewn one on another, each a little proud of the one above"""
    if far:
        return [lathe([(r * 0.7, 0), (r, tall)], WICKER, 6)]
    rng, a = np.random.default_rng(seed), np.linspace(0, 2 * math.pi, 10)
    ring = lambda k, y: np.stack([np.sin(a) * r * k, np.full(len(a), y * tall), np.cos(a) * r * k], axis=1)  # noqa: E731
    size = lambda t: 0.7 + 0.32 * math.sin(t * 1.9)  # noqa: E731
    out = []
    for t in np.arange(5) / 5:
        p = sheet([ring(size(t) + 0.035, t), ring(size(t + 0.2) - 0.02, t + 0.21)], tint(rng, WICKER, 0.2))
        p.color[:10] *= 1.2
        p.color[10:] *= 0.62
        out.append(facing(p, p.verts[p.tris].mean(axis=1) * (1, 0, 1)))
    out.append(facing(sheet([ring(size(1) + 0.05, 1), ring(size(1) - 0.09, 0.97)], srgb(WICKER) * 1.05), (0, 1, 0)))
    out.append(facing(Piece(np.concatenate([ring(size(0), 0.04)[:-1], [(0, 0.04 * tall, 0)]]), [(k, (k + 1) % 9, 9) for k in range(9)], srgb(WICKER) * 0.6), (0, 1, 0)))
    return out


def yoke(span, far=False, r=0.04):
    """For two animals: hollowed over each neck, bound to the pole at its middle"""
    n = 5 if far else 9
    x = np.linspace(-0.5, 0.5, n)
    y = 0.085 * np.abs(np.sin(x * 2 * math.pi)) + 0.05 * (np.abs(x) > 0.49)
    return tube(np.stack([x * span, y, 0.02 * np.cos(x * 6)], axis=1), r * (1.15 - 0.6 * np.abs(x) * 1.4), SILL, 3 if far else 4)


def lashing(tip):
    """What binds a yoke to the end of its pole at `tip` (y, z)"""
    y, z = tip
    return cord([(-0.05, y - 0.05, z - 0.16), (-0.05, y + 0.1, z - 0.1), (0.05, y + 0.1, z - 0.16), (0.05, y - 0.05, z - 0.1)], 0.018)


def prop(x, z, high, far=False, seed=0):
    """A forked stick standing under a pole"""
    c = srgb(GREY_WOOD) * 0.9
    if far:
        return [tube([(x + 0.05, 0, z + 0.05), (x, high, z)], 0.03, c, 3, caps=False)]
    neck = (x, high - 0.09, z)
    return [tube([(x + 0.07, 0, z + 0.1), (x + 0.02, high * 0.5, z + 0.03), neck], [0.034, 0.03, 0.03], c, 5, caps=False)] + [tube([neck, (x + s * 0.085, high + 0.05, z - 0.01)], [0.028, 0.02], c, 3) for s in (-1, 1)]


# ---------- the Greek cart, its axle at the origin ----------
def cart_bed(rng, back, front, half, tip, planks=6, far=False, color=SILL):
    """Two sills over the axle, planks on them, and one pole from under the bed out to `tip` (y, z)"""
    top = 0.17
    pole = [(0.0, 0.085, back + 0.25), (0.01, 0.085, front), (0.0, 0.085 + (tip[0] - 0.085) * 0.4, front + (tip[1] - front) * 0.55), (-0.01, tip[0], tip[1])]
    if far:
        return [timber([(0, top - 0.05, back), (0, top - 0.05, front)], half * 2, 0.11, PLANK), tube([pole[1], pole[3]], [0.055, 0.04], color, 3, caps=False)]
    out = [timber([(s * (half - 0.1), 0.09, back - 0.1), (s * (half - 0.09), 0.09, front + 0.08)], 0.075, 0.1, tint(rng, color)) for s in (-1, 1)]
    out += [timber([(-half - 0.04, 0.1, z), (half + 0.03, 0.1, z)], 0.07, 0.07, tint(rng, color)) for z in (back + 0.06, front - 0.05)]
    w = 2 * half / planks
    for k in range(planks):
        x = -half + w * (k + 0.5)
        out.append(timber([(x, top + rng.uniform(-0.006, 0.006), back - rng.uniform(0, 0.05)), (x + rng.uniform(-0.006, 0.006), top + rng.uniform(-0.006, 0.006), front + rng.uniform(-0.01, 0.05))], w - rng.uniform(0.01, 0.022), 0.032, tint(rng, PLANK, 0.26)))
    out.append(tube(pole, [0.052, 0.056, 0.048, 0.036], tint(rng, color), 6))
    return out


def cart1(far):
    """Loaded, nose down on a prop"""
    rng = np.random.default_rng(11)
    r, a, up = 0.625, 0.115, 0.625
    half, back, front = 0.5, -0.92, 0.8
    out = cart_bed(rng, back, front, half, (0.17, 2.78), 5, far)
    stakes = np.linspace(back + 0.05, front - 0.05, 6)
    for s in (-1, 1):
        rail = [(s * (half + 0.1), 0.66, back - 0.08), (s * (half + 0.11), 0.65, front + 0.1)]
        if far:
            out.append(tube(rail, 0.03, PLANK, 3, caps=False))
            out += [facing(sheet([[(s * half, 0.12, z - 0.03), (s * half, 0.12, z + 0.03)], [(s * (half + 0.12), 0.72, z - 0.025), (s * (half + 0.12), 0.72, z + 0.025)]], GREY_WOOD), (s, 0, 0)) for z in stakes[::4]]
            continue
        for z in stakes:
            out.append(timber([(s * (half - 0.01), 0.1, z + rng.uniform(-0.02, 0.02)), (s * (half + 0.12), 0.72 + rng.uniform(-0.04, 0.05), z + rng.uniform(-0.03, 0.03))], [0.045, 0.034], [0.045, 0.034], tint(rng, GREY_WOOD, 0.2), "far end"))
        out.append(tube(rail, 0.026, tint(rng, PLANK), 3))
        out.append(tube([(s * (half + 0.035), 0.4, back - 0.04), (s * (half + 0.045), 0.41, front + 0.05)], 0.022, tint(rng, PLANK), 3))
    rows = [(0.57, 0.185, 0), (0.17, 0.185, 1), (-0.24, 0.185, 0), (0.36, 0.42, 1), (-0.05, 0.42, 0), (0.18, 0.65, 0)]
    cloths = [LINEN, WOOL, LINEN, 0xA8946E, LINEN, WOOL]
    if far:
        side = ((0.46, 0.18), (0.5, 0.5), (0.32, 0.88), (-0.32, 0.88), (-0.5, 0.5), (-0.46, 0.18))
        size = ((-0.46, 0.9, 0.38), (-0.02, 1, 0.98), (0.33, 0.97, 1), (0.8, 0.9, 0.35))
        load = loft([[(x * w, 0.18 + (y - 0.18) * h, z) for x, y in side] for z, w, h in size], mix(LINEN, WOOL, 0.45))
        out.append(load.shade(lambda v: 0.75 + 0.45 * noise(v, 0.22, 3)))
    else:
        for k, (z, y, flip) in enumerate(rows):
            s = sack(rng.uniform(0.8, 0.88), rng.uniform(0.42, 0.46), rng.uniform(0.27, 0.3), cloths[k], 20 + k)
            out.append(s.turn(y=(math.pi / 2 if flip else -math.pi / 2) + rng.uniform(-0.12, 0.12)).move(rng.uniform(-0.05, 0.05), y, z))
    for k, (x, z, lean) in enumerate(((-0.23, -0.68, 0.1), (0.21, -0.7, 0.14))):
        out += put(amphora(30 + k, far), x, 0.19, z, (lean, rng.uniform(0.3, 1.2) if k else -0.5, 0.05 - 0.1 * k))
    if not far:
        for z in (0.42, -0.02):
            out.append(cord([(-0.61, 0.62, z), (-0.49, 0.72, z + 0.01), (-0.24, 0.925 - abs(z - 0.18) * 0.3, z), (0.05, 0.955 - abs(z - 0.18) * 0.3, z + 0.02), (0.3, 0.9 - abs(z - 0.18) * 0.3, z), (0.61, 0.62, z)]))
    out = put(out, 0, up, 0, (a, 0, 0))
    out += on_axle(lambda k: barred_wheel(r, k, far), 0.66, r, 0, (0.45, 1.2), far, 40)
    p = tipped((0, 0.12, 2.35), a, up)
    out += prop(p[0], p[2], p[1] - 0.02, far)
    return put(worn(out, 1, tone=0.78 if far else 1), z=-0.9), 0.4


def wicker(path, lean, strips, tall, color, seed):
    """Split withies woven through stakes, over one and under the next. `path` is the foot of each
    stake, `lean` the way it leans out"""
    rng, out, n = np.random.default_rng(seed), [], len(path)
    path, lean = np.asarray(path, dtype=np.float64), np.asarray(lean, dtype=np.float64)
    for i in range(strips):
        weave = np.where((np.arange(n) + i) % 2, 1.0, -1.0)
        edge = lambda t, w=weave: path + lean * (0.12 * t + 0.017 * w)[:, None] + np.stack([t * 0, t * tall, t * 0], axis=1)  # noqa: E731
        wander = rng.uniform(-0.012, 0.012, n)
        p = sheet([edge(i / strips + wander), edge((i + 0.96) / strips + wander)], tint(rng, color, 0.24))
        p.color *= np.tile(np.where(weave > 0, 1.12, 0.66), 2)[:, None]
        out.append(facing(p, np.repeat(lean[1:], 2, axis=0)))
    return out


def cart2(far):
    """Empty, back on its tail with the pole in the air"""
    rng = np.random.default_rng(12)
    r = 0.62
    half, back, front = 0.5, -1.12, 0.72
    # tipped until the ends of the sills touch the ground
    a = -math.asin((r + 0.04) / (-back + 0.1)) + 0.04
    out = cart_bed(rng, back, front, half, (0.2, 2.55), 6, far)
    tall = 0.42
    if far:
        withy = mix(WICKER, GREY_WOOD, 0.35) * 0.8
        for s in (-1, 1):
            out.append(facing(sheet([[(s * half, 0.17, back), (s * half, 0.17, front)], [(s * (half + 0.12), 0.17 + tall, back), (s * (half + 0.12), 0.17 + tall, front + 0.1)]], withy, smooth=False), (s, 0, 0)))
        out.append(facing(sheet([[(-half, 0.17, front), (half, 0.17, front)], [(-half - 0.12, 0.17 + tall, front + 0.1), (half + 0.12, 0.17 + tall, front + 0.1)]], withy, smooth=False), (0, 0, 1)))
    else:
        side = np.linspace(back + 0.06, front - 0.12, 8)
        path = [(-half, 0.17, z) for z in side] + [(x, 0.17, front - 0.02) for x in np.linspace(-half + 0.1, half - 0.1, 5)] + [(half, 0.17, z) for z in side[::-1]]
        lean = [(-1, 0, 0)] * 8 + [(-0.6, 0, 0.8), (0, 0, 1), (0, 0, 1), (0, 0, 1), (0.6, 0, 0.8)] + [(1, 0, 0)] * 8
        out += wicker(path, lean, 8, tall, mix(WICKER, GREY_WOOD, 0.35), 4)
        top = [np.array(p) + np.array(q) * 0.13 + (0, tall, 0) for p, q in zip(path, lean)]
        out.append(tube([top[k] for k in (0, 3, 7, 8, 12, 13, 17, 20)], 0.026, tint(rng, GREY_WOOD), 4))
        for k in (0, 2, 5, 9, 11, 15, 18, 20):
            out.append(timber([np.array(path[k]) + np.array(lean[k]) * 0.02 - (0, 0.05, 0), top[k] + np.array(lean[k]) * 0.012 + (0, rng.uniform(0.02, 0.1), 0)], 0.034, 0.034, tint(rng, GREY_WOOD, 0.2), "far end"))
    out = put(out, 0, r, 0, (a, 0, 0))
    out += on_axle(lambda k: barred_wheel(r, k, far, GREY_WOOD), 0.66, r, 0, (1.0, 0.2), far, 60)
    if far:
        out += put(basket(0.24, 0.3, 1, True), 0.98, 0, 0.72)
        out += put(basket(0.2, 0.24, 2, True), 0.62, 0.17, 1.12, (1.75, 0.7, 0))
        out.append(lathe([(0.24, 0), (0.2, 0.1)], srgb(ROPE) * 0.8, 6).move(-0.85, 0, 0.95))
    else:
        out += put(basket(0.24, 0.3, 1), 0.98, 0, 0.72)
        out += put(basket(0.2, 0.24, 2), 0.62, 0.19, 1.12, (1.75, 0.7, 0))
        t = np.linspace(0, 1, 28)
        turns, rad = t * 3 * 2 * math.pi, 0.2 + 0.035 * np.sin(t * 21) - 0.02 * t
        out.append(cord(np.stack([np.cos(turns) * rad, 0.02 + 0.075 * t + 0.008 * np.sin(turns * 1.3), np.sin(turns) * rad], axis=1), 0.021).move(-0.85, 0, 0.95))
    return worn(out, 2), 0.4


# ---------- the ox cart ----------
def heap(cols, far):
    """Hay forked up over the wheels: rows x `cols` points, the way out at each, and which of them
    the net's cords run over"""
    side = np.array([(-0.47, 0.2), (-0.64, 0.46), (-0.79, 0.76), (-0.74, 1.07), (-0.47, 1.31), (0, 1.41), (0.44, 1.33), (0.71, 1.05), (0.8, 0.74), (0.66, 0.46), (0.47, 0.2)])
    side = np.stack([np.interp(np.linspace(0, 10, cols), np.arange(11), side[:, k]) for k in (0, 1)], axis=1)
    z = np.array([-1.3, -1.12, -0.6, 0.3, 1.02, 1.24]) if far else np.array([-1.3, -1.19, -0.9, -0.55, -0.2, 0.16, 0.52, 0.86, 1.13, 1.24])
    size = np.interp(z, (-1.3, -1.19, -0.88, 0.8, 1.13, 1.24), (0.4, 0.8, 0.99, 1.0, 0.8, 0.42))
    mid = np.array([0, 0.3])
    i, j = np.ogrid[: len(z), :cols]
    corded = ((i + j) % 4 == 0) | ((i - j) % 4 == 0)
    g = np.array([[(*(mid + (p - mid) * k), q) for p in side] for q, k in zip(z, size)])
    out = g - (0, 0.62, 0)
    out[..., 2] *= np.abs(z)[:, None] ** 3
    out /= np.linalg.norm(out, axis=-1, keepdims=True)
    lump = (noise(g, 0.45, 8) - 0.55) * 0.3 + (0.02 if far else (noise(g, 0.13, 3) - 0.5) * 0.09 + np.where(corded, -0.035, 0.03))
    g = g + out * lump[..., None]
    if not far:
        # a net thrown on by hand does not hang square
        g[1:-1] += np.stack([noise(g[1:-1], 0.3, k) - 0.5 for k in (4, 5, 6)], axis=-1) * (0.09, 0.09, 0.17)
    return g, out, corded


def straws(rng, hay, tufts, each, long, wide, lift):
    """Loose stalks all over the heap in tufts of `each`, combed downward, their tips clear of it"""
    a, b, c = (hay.verts[hay.tris[:, k]] for k in range(3))
    area = np.cross(b - a, c - a)
    size = np.linalg.norm(area, axis=1)
    # evenly all over, but few underneath
    room = np.cumsum(size * np.where(area[:, 1] < -0.3 * size, 0.35, 1.0))
    t = np.searchsorted(room, (np.arange(tufts) + rng.uniform(0, 1, tufts)) / tufts * room[-1] * 0.999)
    t = np.repeat(t, each)
    n = len(t)
    up = area[t] / size[t][:, None]
    w = np.repeat(rng.dirichlet((1, 1, 1), tufts), each, axis=0)
    root = (hay.verts[hay.tris[t]] * w[..., None]).sum(axis=1)
    comb = np.repeat(rng.normal(size=(tufts, 3)) * 0.55 + (0, -0.6, 0), each, axis=0) + rng.normal(size=(n, 3)) * 0.27
    comb -= up * (comb * up).sum(axis=1, keepdims=True)
    comb /= np.linalg.norm(comb, axis=1, keepdims=True)
    side = np.cross(up, comb)
    root = root + up * 0.004 + side * rng.uniform(-0.1, 0.1, (n, 1)) - comb * rng.uniform(0, 0.16, (n, 1))
    across = side * rng.uniform(wide * 0.4, wide, (n, 1))
    tip = root + comb * rng.uniform(long * 0.5, long, (n, 1)) + up * (0.02 + rng.uniform(0, 1, (n, 1)) ** 3 * lift)
    v = np.stack([root - across, root + across, tip], axis=1).reshape(-1, 3)
    shade = np.repeat(rng.uniform(0.6, 1.35, (n, 1)), 3, axis=0) * np.tile([[0.75], [0.75], [1.25]], (n, 1))
    return facing(Piece(v, np.arange(n * 3).reshape(-1, 3), srgb(HAY) * shade), up)


def cart3(far):
    """Hay for the oxen under a net, level on a prop with the yoke still bound to the pole"""
    rng = np.random.default_rng(13)
    r, half, back, front = 0.56, 0.5, -1.08, 1.05
    tip = (0.6, 2.75)
    out = cart_bed(rng, back, front, half, tip, 3, far, GREY_WOOD)
    g, away, corded = heap(7 if far else 13, far)
    n, k = g.shape[:2]
    # each square is cut along the cord that crosses it
    tris = []
    for i in range(n - 1):
        for j in range(k - 1):
            a, b, c, d = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            tris += [(a, c, b), (a, d, c)] if (i + j) % 2 == 0 else [(a, d, b), (b, d, c)]
    pts = np.concatenate([g.reshape(-1, 3), [g[i].mean(axis=0) + (0, 0, s * 0.06) for i, s in ((0, -1), (-1, 1))]])
    for e, i in enumerate((0, n - 1)):
        tris += [(i * k + j, i * k + (j + 1) % k, n * k + e) for j in range(k)]
    hay = Piece(pts, tris, HAY, smooth=True)
    facing(hay, pts[hay.tris].mean(axis=1) - (0, 0.7, 0))
    hay.shade(lambda v: (0.86 if far else rng.uniform(0.5, 1.3, len(v))) * np.clip(0.55 + 0.5 * v[:, 1], 0.6, 1.05))
    if not far:
        # dark where the cords cut in
        hay.color[: n * k] *= np.where(corded, 0.7, 1.1).reshape(-1, 1)
    out.append(hay)
    if not far:
        for i in range(n - 1):
            for j in range(k - 1):
                p, q = ((i, j), (i + 1, j + 1)) if (i + j) % 2 == 0 else ((i, j + 1), (i + 1, j))
                if (i - j if (i + j) % 2 == 0 else i + j + 1) % 4:
                    continue
                p, q = (g[c] + away[c] * 0.028 for c in (p, q))
                way = np.cross(q - p, away[i, j])
                way *= 0.013 / max(np.linalg.norm(way), 1e-6)
                out.append(facing(sheet([[p - way, q - way], [p + way, q + way]], srgb(ROPE) * rng.uniform(0.45, 0.65)), away[i, j]))
        out.append(straws(rng, hay, 165, 3, 0.46, 0.026, 0.13))
    for z, s in ((back, -1), (front, 1)):
        # the ladders that keep the load off the oxen and off the road
        feet = [np.array((x, 0.1, z)) for x in (-0.36, 0.36)]
        tops = [np.array((x * 1.25, 1.06, z + s * 0.36)) for x in (-0.36, 0.36)]
        if far:
            out += [tube([p, q], 0.03, GREY_WOOD, 3, caps=False) for p, q in zip(feet, tops)] if s > 0 else []
            continue
        out += [timber([p, q], 0.045, 0.045, tint(rng, GREY_WOOD)) for p, q in zip(feet, tops)]
        out += [tube([feet[0] * (1 - t) + tops[0] * t - (0.08, 0, 0), feet[1] * (1 - t) + tops[1] * t + (0.08, 0, 0)], 0.02, tint(rng, PLANK), 3, caps=False) for t in (0.6, 0.92)]
    out.append(yoke(1.5, far, 0.045).move(0, tip[0] + 0.035, tip[1] - 0.12))
    if not far:
        out.append(lashing(tip))
    out = put(out, 0, r + 0.03, 0)
    out += on_axle(lambda k: plank_wheel(r, k, far), 0.68, r, 0, (0.3, 1.25), far, 80)
    out += prop(0, 2.1, r + 0.39, far)
    return put(worn(out, 3, tone=0.79 if far else 1), z=-0.75), 0.4


# ---------- four wheels ----------
def undercarriage(rng, back, front, floor, axles, radii, far, color=SILL):
    """Sills, bolsters down to the axles and the forks that the pole is pinned between"""
    if far:
        return []
    out = [timber([(s * 0.42, floor - 0.1, back), (s * 0.42, floor - 0.1, front)], 0.08, 0.12, tint(rng, color)) for s in (-1, 1)]
    for z, r in zip(axles, radii):
        out.append(timber([(0, r, z), (0, floor - 0.12, z)], 0.95, 0.13, tint(rng, color), caps=False))
    out += [timber([(s * 0.36, radii[1], axles[1] - 0.25), (s * 0.07, radii[1] + 0.02, front + 0.28)], 0.06, 0.07, tint(rng, color)) for s in (-1, 1)]
    return out


def hanging(a, b, out, top, foot, color, seed, tied=None, folds=0.03, cols=8, band=None):
    """A curtain from a to b (x, z), its folds pushed toward `out`; `tied` gathers it to a at that height"""
    a, b, out = np.array([a[0], 0, a[1]], dtype=np.float64), np.array([b[0], 0, b[1]], dtype=np.float64), np.array([out[0], 0, out[1]], dtype=np.float64)
    rng = np.random.default_rng(seed)
    u = np.linspace(0, 1, cols + 1) + np.pad(rng.uniform(-0.25, 0.25, cols - 1) / cols, 1)
    fold = np.where(np.arange(cols + 1) % 2, 1.0, -1.0) * rng.uniform(0.55, 1.1, cols + 1)
    heights = [(top, 1.0, 0.5), (tied, 0.2, 0.9), (foot + 0.12, 0.42, 1.1), (foot, 0.46, 1.2)] if tied else [(top, 1.0, 0.5), (foot + 0.12, 0.98, 1.15), (foot, 0.98, 1.25)]
    grid = np.array([[a + (b - a) * (k * w) + out * f * folds * d + (0, y + (rng.uniform(-0.012, 0.012) if y == foot else 0), 0) for k, f in zip(u, fold)] for y, w, d in heights])
    pieces = []
    for part, c in ((grid[:-1], color), (grid[-2:], band if band is not None else color)):
        p = facing(sheet(part, c), out)
        p.color *= np.tile(0.88 + 0.26 * fold, len(part))[:, None]
        pieces.append(p)
    return pieces


def wagon1(far):
    """A harmamaxa: the Great King's women, or his treasure, rode in these, shut in by curtains"""
    rng = np.random.default_rng(14)
    roof, trim, veil = mix(MADDER, HIDE, 0.22) * 0.72, mix(OCHRE, WOOL, 0.45), mix(LINEN, WOOL, 0.4)
    back, front, floor, wall, eave, ridge = -1.45, 1.25, 0.95, 1.36, 2.2, 2.86
    half, axles, radii = 0.7, (-0.92, 0.86), (0.6, 0.5)
    hoops = np.linspace(back + 0.04, front - 0.12, 5)
    span = half + 0.07
    out = undercarriage(rng, back, front, floor, axles, radii, far)

    def arch(z, k=1.0, sides=10):
        t = np.linspace(0, math.pi, sides + 1)
        return np.stack([np.cos(t) * span * k, eave + np.sin(t) ** 0.85 * (ridge - eave) * k, np.full(sides + 1, z)], axis=1)

    # the cloth is tight over the hoops and sinks between them
    zs = [hoops[0] - 0.1, hoops[-1] + 0.1] if far else sorted([hoops[0] - 0.1, hoops[-1] + 0.1, *hoops, *((hoops[1:] + hoops[:-1]) / 2)])
    sides = 6 if far else 10
    skin = np.array([arch(z, 1.0 if far or np.abs(hoops - z).min() < 0.01 else 0.945 if k not in (0, len(zs) - 1) else 0.985, sides) for k, z in enumerate(zs)])
    skin = sheet(skin, roof)
    facing(skin, skin.verts[skin.tris].mean(axis=1) - (0, eave, 0))
    if not far:
        # bordered at both ends
        skin.color[: sides + 1] = skin.color[-sides - 1 :] = trim
    skin.shade(lambda v: (0.6 + 0.55 * noise(v, 0.42, 5)) * (0.86 + 0.22 * np.clip((v[:, 1] - eave) / (ridge - eave), 0, 1)))
    out.append(skin)
    if far:
        for s in (-1, 1):
            out.append(facing(sheet([[(s * span, wall - 0.1, zs[0]), (s * span, wall - 0.1, zs[1])], [(s * span, eave, zs[0]), (s * span, eave, zs[1])]], veil * 0.8), (s, 0, 0)))
            # where a curtain is drawn back it is dark inside
            x, m, open_to = s * (span + 0.008), hoops[2], 0.42
            out.append(facing(sheet([[(x, wall + 0.02, m - (open_to if s < 0 else 0)), (x, wall + 0.02, m + open_to)], [(x, eave - 0.14, m - (0.2 if s < 0 else 0)), (x, eave - 0.14, m + 0.2)]], srgb(PURPLE) * 0.25), (s, 0, 0)))
            out.append(facing(sheet([[(s * (span + 0.02), eave - 0.12, zs[0]), (s * (span + 0.02), eave - 0.12, zs[1])], [(s * span, eave + 0.02, zs[0]), (s * span, eave + 0.02, zs[1])]], trim * 0.9), (s, 0, 0)))
        for z, s in ((zs[0] + 0.1, -1), (zs[1] - 0.2, 1)):
            end = arch(z, 0.97, 6)
            c = veil * (0.75 if s < 0 else 0.4)
            out.append(facing(Piece(np.concatenate([end, [(-span, floor, z), (span, floor, z)]]), [(0, k, k + 1) for k in range(1, 7)] + [(0, 6, 7), (0, 7, 8)], c), (0, 0, s)))
        out.append(timber([(0, (floor + wall) / 2 - 0.04, back), (0, (floor + wall) / 2 - 0.04, front)], half * 2, wall - floor + 0.1, mix(OAK, MADDER, 0.35)))
    else:
        for z in (hoops[0], hoops[-1]):
            out.append(tube(arch(z, 0.95), 0.024, tint(rng, PLANK), 3, caps=False))
        out.append(timber([(0, floor, back), (0, floor, front + 0.12)], half * 2 + 0.06, 0.06, tint(rng, SILL)))
        for s in (-1, 1):
            for y, h, c in ((floor + 0.12, 0.17, OAK), (floor + 0.295, 0.16, mix(OAK, MADDER, 0.6))):
                out.append(timber([(s * half, y, back), (s * half, y, front - 0.06)], 0.035, h, tint(rng, c)))
            out.append(timber([(s * (half + 0.01), wall, back - 0.05), (s * (half + 0.01), wall, front)], 0.065, 0.055, trim * 0.8))
            for z in hoops:
                out.append(timber([(s * (half + 0.02), floor - 0.06, z), (s * (span - 0.02), eave + 0.03, z)], 0.05, 0.055, tint(rng, PLANK), caps=False))
            for k in range(4):
                a, b = (s * (span + 0.012), hoops[k] + 0.01), (s * (span + 0.012), hoops[k + 1] - 0.01)
                shut = (k != 2) if s > 0 else (k not in (1, 2))
                ends = (a, b) if k != 2 else (b, a)
                out += hanging(*ends, (s, 0), eave, wall - 0.12, tint(rng, veil, 0.08), 70 + k + (s > 0) * 7, None if shut else 1.72, band=roof * 0.8)
            # the valance, cut in tongues
            z = np.linspace(zs[0], zs[-1], 15)
            x = s * (span + 0.05)
            out.append(facing(sheet([[(s * (span + 0.018), eave + 0.035, k) for k in z], [(x, eave - 0.075, k) for k in z]], trim), (s, 0, 0)))
            tongues = np.array([[(x, eave - 0.075, p), (x, eave - 0.075, q), (x + s * 0.012, eave - 0.17, (p + q) / 2)] for p, q in zip(z[:-1], z[1:])])
            out.append(facing(Piece(tongues, np.arange(14 * 3).reshape(-1, 3), mix(PURPLE, GOAT_HAIR, 0.45)), (s, 0, 0)))
        for z, s, tied in ((hoops[0] - 0.02, -1, None), (hoops[-1] + 0.02, 1, 1.75)):
            for x in (-1, 1):
                out += hanging((x * (half - 0.0), z), (x * 0.01, z + s * 0.01 * x), (0, s), eave + 0.2, wall - 0.12 if s < 0 else floor + 0.05, veil * 0.95, 90 + x + s, tied, cols=5, band=roof * 0.8)
        # what can be made out inside: rugs over a bench, and a bolster
        out.append(timber([(0, floor + 0.17, back + 0.3), (0, floor + 0.17, front - 0.55)], half * 1.75, 0.3, srgb(PURPLE) * 0.8))
        out.append(sack(1.1, 0.34, 0.26, mix(OCHRE, MADDER, 0.4), 9, True).turn(y=1.5).move(0, floor + 0.31, -0.15))
        for z in (back + 0.05, front - 0.1):
            out.append(timber([(-half, floor + 0.2, z), (half, floor + 0.2, z)], 0.035, 0.34, mix(OAK, MADDER, 0.5)))
    tip = (1.22, front + 1.9)
    out.append(tube([(0, radii[1] + 0.03, front + 0.1), (0, 0.82, front + 0.95), (0, tip[0], tip[1])] if not far else [(0, 0.55, front), (0, tip[0], tip[1])], [0.055, 0.05, 0.036] if not far else [0.055, 0.04], OAK, 3 if far else 6))
    out.append(yoke(1.35, far, 0.036).move(0, tip[0] + 0.035, tip[1] - 0.12))
    if not far:
        out.append(lashing(tip))
    out += prop(0, front + 1.35, 1.0, far)
    for z, r, segs, k in zip(axles, radii, (20, 16), (100, 104)):
        out += on_axle(lambda s, r=r, segs=segs: spoked_wheel(r, 10, s, far, segments=segs), 0.83, r, z, (0.2, 0.55), far, k)
    return put(worn(out, 4, 0.6, 1.2, 0.95 if far else 1), z=-0.75), 0.45


def bundle(long, r, color, seed, straps=2, far=False):
    """Tent cloth or hides rolled up and strapped, lying along z"""
    a = np.linspace(0, 2 * math.pi, 6 if far else 8, endpoint=False)
    rows = [(-0.5, 0.86), (-0.3, 0.87), (0.02, 1.06), (0.3, 0.86), (0.5, 0.93)] if straps else [(-0.5, 0.9), (0.02, 1.02), (0.5, 0.95)]
    p = loft([np.stack([np.cos(a) * r * k, np.sin(a) * r * 0.86 * k, np.full(len(a), t * long)], axis=1) for t, k in rows], color)
    p.verts[:, :2] *= (1 + 0.24 * (noise(p.verts, 0.2, seed) - 0.5))[:, None]
    p.shade(lambda v: 0.66 + 0.58 * noise(v, 0.14, seed))
    # the hollow at the end of the roll
    p.color[-2:] *= 0.35
    b = np.linspace(0, 2 * math.pi, 9)
    out = [p]
    for t in (-0.3, 0.3)[:straps]:
        ring = lambda z: np.stack([np.cos(b) * r * 0.96, np.sin(b) * r * 0.83, np.full(9, t * long + z)], axis=1)  # noqa: B023, E731
        band = sheet([ring(-0.02), ring(0.02)], srgb(HIDE) * 0.4)
        out.append(facing(band, band.verts[band.tris].mean(axis=1) * (1, 1, 0)))
    return out


def draped(pieces, xs, zs, slack=0.03):
    """How high cloth lies at xs by zs when it is thrown over these pieces"""
    pts = []
    for p in pieces:
        a, b, c = (p.verts[p.tris[:, k]] for k in range(3))
        for u, v in ((0, 0), (1, 0), (0, 1), (0.5, 0), (0, 0.5), (0.5, 0.5), (0.33, 0.33)):
            pts.append(a + (b - a) * u + (c - a) * v)
    pts = np.concatenate(pts)
    low = np.array([[pts[(np.abs(pts[:, 0] - x) < 0.13) & (np.abs(pts[:, 2] - z) < 0.15)][:, 1].max(initial=0.0) + 0.025 for x in xs] for z in zs])
    y = low.copy()
    for _ in range(60):
        around = np.pad(y, 1, mode="edge")
        y = np.maximum(low, (around[2:, 1:-1] + around[:-2, 1:-1] + around[1:-1, 2:] + around[1:-1, :-2]) / 4 - slack)
    return y


def wagon2(far):
    """An open wagon of tents and rations, its cloth pulled back off the front half"""
    rng = np.random.default_rng(15)
    back, front, floor, half, r = -1.5, 1.35, 0.76, 0.62, 0.48
    axles = (-0.95, 0.85)
    out = undercarriage(rng, back, front, floor, axles, (r, r), far, GREY_WOOD)
    high = 0.5
    if far:
        out.append(timber([(0, floor + 0.21, back), (0, floor + 0.21, front)], half * 2 + 0.12, high + 0.05, PLANK * 0.8))
    else:
        out.append(timber([(0, floor, back), (0, floor, front)], half * 2, 0.05, tint(rng, PLANK)))
        for s in (-1, 1):
            for k in range(3):
                y, x = floor + 0.1 + k * 0.163, s * (half + 0.028 + 0.034 * k + rng.uniform(-0.004, 0.004))
                out.append(timber([(x, y + rng.uniform(-0.012, 0.012), back - rng.uniform(0, 0.07)), (x, y + rng.uniform(-0.012, 0.012), front + rng.uniform(0, 0.07))], 0.032, rng.uniform(0.138, 0.152), tint(rng, PLANK, 0.26)))
            for z in (back + 0.2, -0.45, 0.42, front - 0.2):
                out.append(timber([(s * (half + 0.02), floor - 0.1, z), (s * (half + 0.135), floor + high + rng.uniform(0.04, 0.1), z + rng.uniform(-0.02, 0.02))], 0.045, 0.06, tint(rng, GREY_WOOD, 0.2), "far end"))
        for z in (back + 0.03, front - 0.03):
            for k in range(3 if z > 0 else 2):
                y, x = floor + 0.1 + k * 0.163, half + 0.01 + 0.034 * k
                out.append(timber([(-x, y + rng.uniform(-0.008, 0.008), z), (x, y + rng.uniform(-0.008, 0.008), z)], 0.032, rng.uniform(0.138, 0.152), tint(rng, PLANK, 0.26)))
    c = mix(LINEN, WOOL, 0.5)
    if far:
        # the load as one hummock, cloth over the back of it
        zs, tall = (back, -0.9, -0.1, 0.4, front - 0.05), (0.5, 0.72, 0.76, 0.68, 0.46)
        g = np.array([[(x * w, floor + (h if w else 0.5) - 0.06 * (w == 1) + 0.03, z) for x, w in ((-0.7, 1), (-0.35, 1.05), (0.35, 1.05), (0.7, 1))] for z, h in zip(zs, tall)])
        g[:, (0, 3), 1] = floor + 0.47
        out.append(facing(sheet(g[:3], c), (0, 1, 0)))
        out.append(facing(sheet(g[2:], mix(GOAT_HAIR, LINEN, 0.35)), (0, 1, 0)))
        for s in (-1, 1):
            x = s * (half + 0.08)
            out.append(facing(sheet([[(x, floor + 0.28, back - 0.05), (x, floor + 0.28, -0.1)], [(s * 0.7, floor + 0.5, back - 0.05), (s * 0.7, floor + 0.5, -0.1)]], c), (s, 0, 0)))
        out.append(timber([(0.06, floor + 0.58, 0.95), (0.56, floor + 0.58, 0.98)], 0.46, 0.24, SILL * 0.8))
        out.append(tube([(-0.38, floor + 0.66, back - 0.5), (-0.36, floor + 0.78, front + 0.1)], 0.05, GREY_WOOD, 3, caps=False))
    else:
        load = []
        for k, (x, y, z, turn) in enumerate(((-0.27, 0.05, 0.82, 0.1), (-0.24, 0.29, 0.86, 0.3), (0.3, 0.04, 0.2, 3.0))):
            load.append(sack(0.8, 0.46, 0.3, (LINEN, 0xA8946E, WOOL)[k], 40 + k).turn(y=turn).move(x, floor + y, z))
        for x, y, z, color, rr, k in ((-0.02, 0.47, 0.27, mix(GOAT_HAIR, WOOL, 0.25), 0.2, 1), (0.03, 0.46, -0.24, mix(MADDER, WOOL, 0.35), 0.19, 2), (0.0, 0.4, -1.05, mix(GOAT_HAIR, HIDE, 0.4), 0.24, 3)):
            load += put(bundle(1.12, rr, color, 50 + k, 2 if k < 3 else 0), x, floor + y, z, (0, math.pi / 2 + 0.1 * (k - 2), 0))
        # the chest, its lid proud of it
        at = (0.3, floor + 0.3, 0.92)
        load.append(timber([(at[0] - 0.24, at[1] + 0.13, at[2]), (at[0] + 0.26, at[1] + 0.13, at[2] + 0.04)], 0.44, 0.3, mix(OAK, MADDER, 0.2)))
        load.append(timber([(at[0] - 0.27, at[1] + 0.3, at[2]), (at[0] + 0.29, at[1] + 0.3, at[2] + 0.04)], 0.5, 0.06, SILL * 0.8))
        load += [timber([(at[0] + x, at[1] + 0.31, at[2] - 0.25), (at[0] + x, at[1] + 0.31, at[2] + 0.28)], 0.035, 0.07, srgb(HIDE) * 0.4) for x in (-0.14, 0.17)]
        # tent poles, too long for the bed
        for x, y in ((-0.42, 0.6), (-0.33, 0.64), (-0.37, 0.7), (0.43, 0.62), (0.36, 0.67)):
            e = rng.uniform(-0.14, 0.14)
            load.append(tube([(x, floor + y - 0.05, back - 0.55 + e), (x * 0.9, floor + y + 0.06, front + 0.12 + e)], [0.034, 0.026], tint(rng, GREY_WOOD, 0.2), 3))
        out += load
        xs, zs = np.linspace(-0.58, 0.58, 7), np.linspace(back - 0.05, -0.05, 8)
        grid = np.array([[(x, h, z) for x, h in zip(xs, row)] for z, row in zip(zs, draped(out, xs, zs))])
        grid[..., 1] += 0.014 * np.sin(np.add.outer(np.arange(8) * 2.1, np.arange(7) * 1.7))

        def flank(s, drop):
            """Its edge over the side boards, and where it hangs to"""
            wave = 0.5 * noise(np.stack([zs * 3, zs * 0 + s, zs * 0], axis=1), 1.0, 6)
            return np.stack([s * (0.8 + drop * (0.1 + 0.25 * np.sin(zs * 11 + s))), floor + high + 0.07 - drop * (0.8 + wave), zs + drop * 0.1 * np.sin(zs * 17)], axis=1)

        cover = np.stack([flank(-1, 0.27), flank(-1, 0.0), *np.moveaxis(grid, 1, 0), flank(1, 0.0), flank(1, 0.27)], axis=1)
        out.append(facing(sheet(cover, c), (0, 1, 0)).shade(lambda v: 0.66 + 0.52 * noise(v, 0.2, 12)))
        # and lies in a roll where it was pulled back to
        edge = (cover[-1] + (0, 0.03, 0.02))[1:-1]
        out.append(tube(edge, 0.06 + 0.012 * np.sin(np.arange(len(edge)) * 2.3), c * 0.85, 4))
    out.append(tube([(0, r + 0.02, front + 0.05), (0, 0.27, front + 1.05), (0.02, 0.045, front + 2.0)] if not far else [(0, r, front), (0, 0.05, front + 2.0)], [0.052, 0.048, 0.036] if not far else [0.05, 0.04], OAK, 3 if far else 6))
    for z, k in zip(axles, (120, 124)):
        out += on_axle(lambda s: plank_wheel(r, s, far, mix(GREY_WOOD, OAK, 0.3)), 0.86, r, z, (0.2 + z, 0.9 - z), far, k, False)
    return put(worn(out, 5, 0.55, 0.8, 0.96 if far else 1), z=-0.65), 0.4


MODELS = {"cart1": cart1, "cart2": cart2, "cart3": cart3, "wagon1": wagon1, "wagon2": wagon2}
