"""Tents, and what the king brought: his pavilion, his throne on the hill and the
people round it.

Cloth is modelled as it hangs: a surface is a function of (u, v), u to the right
and v down as seen from outside, and is cut into the strips it was sewn from,
each with a tone of its own, so that the seams show without costing a triangle.
"""
import json
import math
import struct

import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

from common.build import scenery_models
from common.dress import smooth, srgb

from gear.kit import (BRONZE, GOAT_HAIR, GOLD, GREY_WOOD, HIDE, INDIGO, IRON, LINEN, OAK, PINE, ROPE,
                      WOOL, Piece, box, lathe, loft, noise, sheet, thinned, tube)

EARTH, SHADOW, BONE = 0x6B573D, 0x352C25, 0xA79C85
# the dyes after a few summers in the sun
FADED, DULL, PLUM, WHITE = 0x633A2F, 0x7F643E, 0x472C39, 0x9A8F7A
GILT = 0x937840  # gilding rubbed thin
STONES = [0x7E7565, 0x8A8070, 0x736B5D, 0x857862, 0x6C665B]
MEN = "public/thermopylae/models/soldiers.glb"


# ---------- cloth ----------
def tint(piece, color, k):
    """Some of another colour over it: `k` for the whole or for each point"""
    k = np.clip(np.broadcast_to(np.asarray(k, dtype=np.float64), (len(piece.verts),)), 0, 1)[:, None]
    piece.color = piece.color * (1 - k) + srgb(color) * k
    return piece


def weather(piece, seed=0, mottle=0.34, size=0.9, dirt=0.5, up=0.35):
    """Blotched by sun and rain, streaked downward, and brown where the ground splashes it"""
    v = piece.verts
    run = noise(v * (1, 0.22, 1), size * 0.35, seed + 3)
    k = 0.5 * noise(v, size, seed) + 0.2 * noise(v, size * 0.3, seed + 1) + 0.3 * run
    piece.shade(lambda p: 1 + mottle * 1.5 * (k - 0.5))
    return tint(piece, EARTH, dirt * np.exp(-np.maximum(v[:, 1], 0) / up) * (0.6 + 0.8 * noise(v, 0.4, seed + 2)))


def hang(f, edges, per, vs, colors, seed=0, spread=0.1, **wear):
    """The cloth f(u, v) sewn from strips between the `edges` (in u), `per` cells to each"""
    colors, tone, out = np.atleast_1d(colors), np.random.default_rng(seed), []
    for i, (a, b) in enumerate(zip(edges[:-1], edges[1:])):
        v, u = np.meshgrid(np.asarray(vs, dtype=np.float64), np.linspace(a, b, per + 1), indexing="ij")
        p = sheet(f(u, v), int(colors[i % len(colors)]))
        k = 1 + spread * tone.uniform(-1, 1)
        out.append(weather(p.shade(lambda q: np.full(len(q), k)), seed + (i % 5) * 0.1, **wear))
    return out


def creased(pieces, depth=0.2, first=0):
    """Darker down every second column of points: the inside of each fold"""
    for p in pieces:
        n = p.tris[0, 1] - p.tris[0, 0]
        p.shade(lambda v, n=n: 1 - depth * ((np.arange(len(v)) % n + first) % 2))
    return pieces


def lining(f, us, vs, color=SHADOW):
    """The same cloth from inside, dark: the light that comes through a door does not go far.
    `f` is the cloth a hand's breadth further in, so that its coarser cells stay hidden"""
    v, u = np.meshgrid(np.asarray(vs, dtype=np.float64), np.asarray(us, dtype=np.float64), indexing="ij")
    p = sheet(f(u, v), color)
    p.tris = p.tris[:, ::-1]
    return p


def mend(f, u, v, color, seed=0):
    """A patch sewn on the cloth f, inside the cell between u[0], u[1] and v[0], v[1]"""
    a, b, c, d = (f(np.array(i), np.array(j)) for i, j in ((u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])))
    g = np.array([[(a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + c * s) * t for s in (0.18, 0.86)] for t in (0.2, 0.75)])
    out = np.cross(g[1, 0] - g[0, 0], g[0, 1] - g[0, 0])
    return weather(sheet(g + out / np.linalg.norm(out) * 0.009, color), seed, dirt=0.2)


def room(x0, x1, y1, z0, z1, color=SHADOW):
    """The dark behind a doorway: walls and a ceiling that face inward, open to +z"""
    v = [(x0, 0, z1), (x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, y1, z1), (x0, y1, z0), (x1, y1, z0), (x1, y1, z1)]
    return Piece(v, [(0, 5, 1), (0, 4, 5), (1, 6, 2), (1, 5, 6), (2, 7, 3), (2, 6, 7), (4, 6, 5), (4, 7, 6)], color)


def valance(line, bands, seed=0, fringe=None):
    """What hangs from the edge of a roof: `line` is that edge, running right as seen from outside,
    `bands` are (from, to, colour) down from it, and `fringe` (from, to, colour, cells to a point)"""
    line, out = np.asarray(line, dtype=np.float64), []
    for k, (a, b, c) in enumerate(bands):
        out.append(weather(sheet(np.stack([line - (0, a, 0), line - (0, b, 0)]), c), seed + k, dirt=0))
    if fringe:  # thrums of uneven length, in strands
        a, b, c, n = fringe
        t = np.arange((len(line) - 1) * n + 1) / n
        p = np.stack([np.interp(t, np.arange(len(line)), line[:, k]) for k in range(3)], axis=1)
        low = b + (b - a) * 0.35 * (noise(p * 7, 1.0, seed) - 0.5)
        out += creased([weather(sheet(np.stack([p - (0, a, 0), p - low[:, None] * (0, 1, 0)]), c), seed + 9, dirt=0)], 0.35)
    return out


def quads(points, color):
    """Flat four-cornered patches, corners anticlockwise"""
    points = np.asarray(points, dtype=np.float64).reshape(-1, 4, 3)
    base = np.arange(len(points))[:, None] * 4
    return Piece(points.reshape(-1, 3), np.concatenate([base + (0, 1, 2), base + (0, 2, 3)]), color)


def rug(w, d, field, border, at=(0, 0, 0), cells=4, seed=0, edge=0.16, other=None):
    """A carpet on the floor: inside its border a field of squares in two dyes, as on the one
    from Pazyryk; `cells` = 0 leaves the border alone, to lie on another"""
    x, z, y, t = w / 2, d / 2, 0.022, edge
    ring = [((-x, z), (x, z), (x - t, z - t), (-x + t, z - t)), ((x, z), (x, -z), (x - t, -z + t), (x - t, z - t)),
            ((x, -z), (-x, -z), (-x + t, -z + t), (x - t, -z + t)), ((-x, -z), (-x, z), (-x + t, z - t), (-x + t, -z + t))]
    out = [quads([[(a, y, b) for a, b in q] for q in ring], border)]
    if cells:
        gx, gz = np.linspace(-x + t, x - t, cells + 1), np.linspace(z - t, -z + t, max(1, round(cells * d / w)) + 1)
        for odd, dye in enumerate((field, other or field)):
            squares = [[(gx[i], y, gz[j]), (gx[i + 1], y, gz[j]), (gx[i + 1], y, gz[j + 1]), (gx[i], y, gz[j + 1])]
                       for i in range(len(gx) - 1) for j in range(len(gz) - 1) if (i + j) % 2 == odd]
            out.append(quads(squares, dye).shade(lambda v, k=0.92 + 0.16 * odd: np.full(len(v), k)))
    for p in out:
        p.shade(lambda v: 0.7 + 0.6 * noise(v, 0.45, seed)).move(*at)
    return out


# ---------- poles, ropes and what lies about ----------
def stake(a, b, r, color, sides=4, tip=None):
    """A pole that stands in the ground: no end where nobody sees it, and a blunt one on top"""
    p = tube([a, b], [r, r if tip is None else tip], color, sides, caps=False)
    n = len(p.verts)
    p.verts = np.concatenate([p.verts, np.asarray(b, dtype=np.float64)[None]])
    p.color = np.concatenate([p.color, p.color[-1:]])
    p.tris = np.concatenate([p.tris, [(n, n - sides + j, n - sides + (j + 1) % sides) for j in range(sides)]])
    return p.shade(lambda v: 0.78 + 0.45 * noise(v * (3, 0.7, 3), 0.35, 5))


def rope(a, b, sag=0.06, r=0.013, points=3):
    t = np.linspace(0, 1, points)[:, None]
    line = np.asarray(a) * (1 - t) + np.asarray(b) * t - np.array([0, 1, 0]) * sag * 4 * t * (1 - t)
    return tube(line, r, ROPE, 3, caps=False)


def guy(a, foot, sag=0.08, r=0.013, points=3):
    """A rope to a peg driven in aslant, away from the pull"""
    a, foot = np.asarray(a, dtype=np.float64), np.asarray(foot, dtype=np.float64)
    out = (foot - a) * (1, 0, 1)
    out /= max(np.linalg.norm(out), 1e-9)
    head = foot + out * 0.05 + (0, 0.17, 0)
    return [rope(a, head - (0, 0.05, 0), sag, r, points), stake(foot - out * 0.06 - (0, 0.04, 0), head, 0.022, GREY_WOOD, 3)]


def bedroll(length, r, color, sides=6, tied=True):
    """A blanket rolled up along x and tied twice, lying on the ground"""
    at = [0, 0.24, 0.29, 0.34, 0.66, 0.71, 0.76, 1] if tied else [0, 1]
    wide = [0.9, 1, 0.82, 1, 1, 0.82, 1, 0.9] if tied else [0.95, 0.95]
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    rings = [np.stack([np.full(sides, (t - 0.5) * length), r * 0.92 + np.cos(a) * r * k * 0.92, np.sin(a) * r * k * 1.06], axis=1) for t, k in zip(at, wide)]
    p = loft(rings, color)
    if tied:
        ties = np.isin(np.arange(len(p.verts)) // sides, (2, 5)) & (np.arange(len(p.verts)) < len(at) * sides)
        tint(p, ROPE, ties * 0.8)
    p.color[-2:] *= 0.45  # down the middle of the roll
    return weather(p, int(length * 100), dirt=0.35, up=0.08)


def pallet(length, w, color, seed=0):
    """Bedding spread on the ground along z, rumpled"""
    v, u = np.meshgrid([0, 0.03, 0.3, 0.62, 0.97, 1], [0, 0.07, 0.93, 1], indexing="ij")
    p = np.stack([(u - 0.5) * w, 0 * u, (v - 0.5) * length], axis=-1)
    inner = (np.abs(u - 0.5) < 0.45) & (np.abs(v - 0.5) < 0.48)
    p[..., 1] = 0.01 + inner * (0.07 + 0.09 * noise(p, 0.3, seed))
    p[..., 0] += 0.06 * (noise(p, 0.5, seed + 1) - 0.5)
    return weather(sheet(p, color), seed, dirt=0.3, up=0.05)


def sack(r, h, color, seed=0, sides=6, squash=1.0):
    """A tied bundle or bag, slumped"""
    p = lathe([(r * 0.75, 0), (r, h * 0.22), (r * 0.92, h * 0.52), (r * 0.22, h * 0.85), (r * 0.38, h)], color, sides)
    p.scale(1, 1, squash)
    p.verts += (noise(p.verts, r * 0.9, seed)[:, None] - 0.5) * (0.35 * r, 0.1 * r, 0.35 * r) * (p.verts[:, 1:2] > 0.001)
    return weather(p, seed, dirt=0.4, up=0.12)


def waterskin(h, color, sides=6):
    """A goat's skin hung by its neck, legs tied off, sagging with the water; its neck at the origin"""
    p = lathe([(0.12 * h, -h), (0.24 * h, -0.74 * h), (0.19 * h, -0.4 * h), (0.05 * h, -0.1 * h), (0.055 * h, 0)], color, sides)
    p.scale(1, 1, 0.72).shade(lambda v: 0.7 + 0.5 * noise(v, 0.12, 4) + 0.15 * (v[:, 1] < -0.8 * h))
    stubs = [tube([(s * 0.13 * h, y * h, 0), (s * 0.3 * h, (y - 0.05) * h, 0.03)], [0.05 * h, 0.022 * h], color, 3, caps=False) for s in (-1, 1) for y in (-0.36, -0.86)]
    return [p, *stubs]


def spear(at, lean, length, color=OAK):
    """A soldier's spear stood up as a tent pole"""
    foot = np.asarray(at, dtype=np.float64)
    way = np.array([lean[0], 1.0, lean[1]])
    way /= np.linalg.norm(way)
    neck = foot + way * length
    a = np.linspace(0, 2 * math.pi, 4, endpoint=False)
    x, z = np.array([1.0, 0, 0]), np.array([0, 0, 1.0])
    head = [neck + way * h + (x * np.cos(a)[:, None] * r + z * np.sin(a)[:, None] * r * 0.35) for h, r in ((0, 0.015), (0.07, 0.03), (0.25, 0.002))]
    return [stake(foot, neck, 0.017, color, 4), loft(head, IRON, caps=False, smooth=False)]


# ---------- the armies' tents ----------
def tent1(far):
    """A ridge tent of heavy linen"""
    tall, long, wide = 2.06, 2.1, 1.55

    def side(s, inset=0.0):
        def f(u, v):
            z = -s * (2 * u - 1) * long
            bay = np.sin(u * math.pi)
            pegged = np.abs(np.sin(u * 4 * math.pi))
            slack = (0.11 + 0.09 * bay) * np.sin(v * math.pi) + 0.035 * (noise(np.stack([z, v * 2.2, 0 * z + s], axis=-1), 0.6, 2) - 0.5) * (v > 0) + inset
            x = wide * v - slack * 0.79 + 0.13 * smooth(0.82, 1, v) - 0.08 * pegged * v**5
            y = (tall - 0.08 * bay) * (1 - v) - slack * 0.6 + 0.09 * pegged * v**6 + 0.015
            return np.stack([s * np.maximum(x, 0), np.maximum(y, 0.012), z], axis=-1)

        return f

    right, left = side(1), side(-1)
    edge = lambda v: right(np.zeros_like(v), v)  # noqa: E731  the front end of the cloth, x > 0

    def back(u, v):
        e = edge(v)
        k = 1 - 2 * u
        belly = 0.16 * np.sin(np.clip(v, 0, 1) * math.pi * 0.85) * (1 - k**2)
        return np.stack([k * e[..., 0], e[..., 1] + 0.05 * v**5 * (1 - k**2), -long - belly - 0.05 * np.sin(u * 19) * v], axis=-1)

    def curtain(u, v):
        """The flap that still hangs, drawn a little aside"""
        e = edge(v)
        inner = -0.03 - 0.36 * np.sin(np.clip(v * 1.25, 0, 1) * math.pi / 2)
        x = -e[..., 0] * (1 - u) + inner * u
        return np.stack([x, e[..., 1] + 0.04 * v**4 * np.sin(u * math.pi), long + 0.03 + 0.09 * np.sin(u * 15 + 0.6) * v * (0.4 + 0.6 * u)], axis=-1)

    def folded(u, v):
        """The flap thrown back over the side of the tent"""
        wide_here = 0.12 + 0.95 * np.clip(v, 0, 0.93)
        lie = np.clip(v, 0, 0.93)
        p = right(u * wide_here / (2 * long), lie)
        off = 0.06 + 0.06 * np.sin(np.clip(u * 3, 0, 1) * math.pi) + 0.03 * np.sin(u * 9 + v * 5) * v
        return p + np.stack([off * 0.8, off * 0.62, 0.05 * (1 - u)], axis=-1)

    if far:
        out = hang(right, [0, 1], 4, [0, 0.45, 1], LINEN, 1) + hang(left, [0, 1], 4, [0, 0.45, 1], LINEN, 1)
        out += hang(back, [0, 1], 2, [0, 0.5, 1], LINEN, 3) + hang(curtain, [0, 1], 1, [0, 0.5, 1], LINEN, 4) + hang(folded, [0, 1], 1, [0, 0.5, 1], LINEN, 5)
        out += [lining(side(s, 0.12), [0.02, 0.98], [0, 0.45, 1]) for s in (1, -1)]
        out += [tube([(0, 0, z), (0, tall + 0.12, z)], 0.045, GREY_WOOD, 3, caps=False) for z in (-1.95, 1.95)]
        return out + [bedroll(0.8, 0.13, WOOL, 4, tied=False).turn(y=1.4).move(0.75, 0, 0.9)]
    vs = [0, 0.16, 0.36, 0.58, 0.78, 0.92, 1]
    seams = np.arange(7) / 6
    out = hang(right, seams, 2, vs, LINEN, 11, 0.13, dirt=0.75) + hang(left, seams, 2, vs, LINEN, 23, 0.13, dirt=0.75)
    out += hang(back, [0, 0.5, 1], 3, [0, 0.3, 0.6, 0.88, 1], LINEN, 31, 0.07, dirt=0.75)
    out += hang(curtain, [0, 1], 5, [0, 0.3, 0.65, 1], LINEN, 41, dirt=0.75)
    out += [p.shade(lambda v: np.full(len(v), 0.86)) for p in hang(folded, [0, 1], 4, [0.02, 0.3, 0.6, 0.85, 1], LINEN, 51)]
    out += [lining(side(s, 0.07), [0.01, 0.34, 0.67, 0.97], [0, 0.33, 0.67, 1]) for s in (1, -1)]
    out += [lining(lambda u, v: back(u, v) * (0.96, 0.96, 0.985), [0, 0.5, 1], [0, 0.5, 1])]
    out += [mend(right, (7 / 12, 8 / 12), (0.36, 0.58), 0xA39168, 3), mend(left, (3 / 12, 4 / 12), (0.58, 0.78), 0x9C8558, 4), mend(left, (9 / 12, 10 / 12), (0.36, 0.58), 0xC2B596, 5)]
    out += [stake((0.02, 0, z), (0, tall + 0.14, z), 0.038, PINE, 5, 0.03) for z in (-1.93, 1.93)]
    out += [tube([(0, tall - 0.07, -long - 0.24), (0, tall - 0.155, 0), (0, tall - 0.07, long + 0.24)], 0.028, PINE, 4)]
    for z, x in ((1, 0.95), (1, -0.95), (-1, 0.12)):
        out += guy((0, tall + 0.03, z * 1.96), (x, 0, z * 3.45), 0.07)
    for f in (right, left):
        for u in (0.02, 0.25, 0.5, 0.75, 0.98):
            p = f(np.array(u), np.array(1.0))
            foot = p * (1, 0, 1) + (math.copysign(0.2, p[0]), 0, 0)
            out += [stake(foot - (0, 0.04, 0), foot + (math.copysign(0.05, p[0]), 0.13, 0), 0.02, GREY_WOOD, 3), rope(p, foot + (0, 0.09, 0), 0, 0.012, 2)]
    out += [bedroll(0.75, 0.13, WOOL).turn(y=1.35).move(0.8, 0, 1.15), pallet(1.8, 0.7, WOOL, 3).turn(y=0.06).move(-0.62, 0, 0.35)]
    return out + [sack(0.17, 0.34, HIDE, 7).move(0.42, 0, 0.1)]


def hipped(ends, deep, ridge, tall, eave, curve=1.35, sag=0.1, droop=0.07):
    """A roof from a ridge pole of half-length `ridge` out to eaves at (+-ends, +-deep), as f(i, v):
    i counts round the points of the eaves from the front left corner, to the right"""

    def f(points):
        points = np.asarray(points, dtype=np.float64)

        def at(i, v):
            i = np.asarray(i, dtype=np.float64)
            low = np.stack([np.interp(i, np.arange(len(points)), points[:, k]) for k in range(2)], axis=-1)
            rx = np.clip(low[..., 0], -ridge, ridge)
            top = tall - sag * np.cos(rx / ridge * math.pi / 2)
            g = 1 - (1 - v) ** curve
            loose = np.interp(i, np.arange(len(points)), points[:, 2]) * droop
            x = rx * (1 - v) + low[..., 0] * v
            z = low[..., 1] * v
            return np.stack([x, top * (1 - g) + (eave - loose) * g, z], axis=-1)

        return at

    return f


def tent2(far):
    """An officer's tent: hides over wool walls, its doorway under an awning"""
    a, b, tall, eave, ridge, half = 3.0, 2.25, 2.8, 1.22, 1.3, 0.66
    # x, z of the eaves, and 1 where they droop between ropes
    front = [(-a, b, 0), (-2.2, b + 0.04, 1), (-1.45, b + 0.06, 0), (-half, b, 0.6), (half, b, 0.6), (1.45, b + 0.06, 0), (2.2, b + 0.04, 1)]
    right = [(a, b, 0), (a + 0.05, 1.1, 1), (a + 0.08, 0, 0), (a + 0.05, -1.1, 1)]
    back = [(a, -b, 0), (2.2, -b, 1), (1.45, -b, 0), (0.7, -b, 1), (0, -b, 0), (-0.7, -b, 1), (-1.45, -b, 0), (-2.2, -b, 1)]
    left = [(-a, -b, 0), (-a - 0.05, -1.1, 1), (-a - 0.08, 0, 0), (-a - 0.05, 1.1, 1), (-a, b, 0)]
    loop = front + right + back + left
    roof = hipped(a, b, ridge, tall, eave)(loop)
    door = 1 - ((1.98 - eave) / (tall - 0.1 - eave)) ** (1 / 1.35)  # where the roof is cut away for the door
    at = lambda i, v: roof(np.array(float(i)), np.array(float(v)))  # noqa: E731

    def awning(u, v):
        x = (2 * u - 1) * (half * (1 - v) + 1.25 * v)
        z = b * door * (1 - v) + 3.75 * v
        y = 1.98 + 0.07 * v - 0.2 * np.sin(v * math.pi) * (0.65 + 0.35 * np.sin(u * math.pi)) - 0.07 * np.sin(u * math.pi) * v
        return np.stack([x, y, z], axis=-1)

    def cheek(s):
        """Cloth between the cut roof and the awning, at either side of the door"""
        def f(u, v):
            u = u if s < 0 else 1 - u
            low = roof(np.full_like(u, 3.0 if s < 0 else 4.0), door + (1 - door) * u)
            t = (low[..., 2] - b * door) / (3.75 - b * door)
            high = awning(np.full_like(u, 0.0 if s < 0 else 1.0), t)
            return high * (1 - v)[..., None] + low * v[..., None]

        return f

    def wall(points, waves):
        points = np.asarray(points, dtype=np.float64)

        def f(u, v):
            i = u * (len(points) - 1)
            x, z = (np.interp(i, np.arange(len(points)), points[:, k]) for k in range(2))
            fold = 0.05 * np.sin(u * waves * 2 * math.pi) * (0.35 + 0.65 * v) + 0.12 * v**2
            nx, nz = np.sign(x) * (np.abs(x) > 2.69), np.sign(z) * (np.abs(z) > 1.95)
            return np.stack([x + nx * fold, (eave + 0.06) * (1 - v) - 0.06 * v, z + nz * fold], axis=-1)

        return f

    w, d = 2.7, 1.96
    round_ = [wall([(half, d), (w, d), (w, -d), (0, -d)], 9), wall([(0, -d), (-w, -d), (-w, d), (-half, d)], 9)]
    n = len(loop) - 1
    if far:
        thin = [0, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23]
        out = []
        for i, j in zip(thin[:-1], thin[1:]):
            out += hang(lambda u, v: roof(u, v), [i, j], 1, [0, door] if i == 3 else [0, 0.4, 1], HIDE, 60, 0.0)
        out += [weather(p, 4) for f in round_ for p in [sheet(f(*np.meshgrid(np.array([0, 1 / 3, 2 / 3, 1]), [0.0, 1.0])[::1]), WOOL)]]
        out += hang(awning, [0, 1], 2, [0, 0.5, 1], WOOL, 70) + [room(-1.2, 1.2, 1.85, -0.8, 1.0)]
        out += [Piece(np.stack([cheek(s)(np.array(u), np.array(v)) for u, v in ((0.0, 0.0), (0.0, 1.0), (1.0, 1.0), (1.0, 0.0))]), [(0, 1, 2), (0, 2, 3)], HIDE) for s in (-1, 1)]
        return out + [tube([(x, 0, 3.7), (x, 2.12, 3.7)], 0.04, GREY_WOOD, 3, caps=False) for x in (-1.22, 1.22)]
    tone, out = np.random.default_rng(6), []
    for i in range(n):  # one hide sewn to another, no two of a colour
        rows = [0, door / 2, door, 0.58, 0.74, 0.88, 1]
        cuts = [0, 2] if i == 3 else [(0, 2, 4, 6), (0, 1, 3, 6), (0, 3, 5, 6)][i % 3]
        for top, foot in zip(cuts[:-1], cuts[1:]):
            shade, color = tone.uniform(0.74, 1.06), tone.choice([HIDE, 0x7B6248, 0x85694A, 0x6E5A45])
            out += [p.shade(lambda v, s=shade: np.full(len(v), s)) for p in hang(roof, [i, i + 1], 2 if i == 3 else 1, rows[top : foot + 1], color, 80 + i, 0, mottle=0.5, size=0.6)]
    # the eaves hang down in a strip of wool with a dark hem
    drop = lambda u, v: roof(u, np.ones_like(u)) - np.stack([0 * v, (0.17 + 0.05 * np.sin(u * math.pi) ** 2) * v, 0 * v], axis=-1)  # noqa: E731
    out += hang(drop, [0, 3], 6, [0, 1], FADED, 91) + hang(drop, [4, n], 2 * (n - 4), [0, 1], FADED, 92)
    for k, f in enumerate(round_):
        out += hang(f, [0, 1], 22, [0, 0.8], WOOL, 100 + k) + hang(f, [0, 1], 22, [0.8, 1], INDIGO, 102 + k, dirt=0.65)
    out += hang(awning, [0, 0.5, 1], 3, [0, 0.25, 0.5, 0.75, 1], WOOL, 110)
    out += [p for s in (-1, 1) for p in hang(cheek(s), [0, 1], 3, [0, 1], HIDE, 112)]
    out += [room(-1.2, 1.2, 1.86, -0.8, 1.0), *rug(1.7, 1.5, FADED, DULL, (0, 0, 1.2), 3, 2, 0.16, 0x4A2B2E)]

    def curtain(u, v):
        gather = 1 - 0.55 * np.sin(np.clip(v * 1.5, 0, 1) * math.pi) * u
        return np.stack([-half + 0.62 * u * gather, 1.72 * (1 - v) + 0.02, 1.98 + 0.07 * np.sin(u * 13) * (0.4 + v)], axis=-1)

    out += hang(curtain, [0, 1], 6, [0, 0.3, 0.6, 1], FADED, 115)
    out += [stake((x, 0, 3.72), (x, 2.17, 3.72), 0.035, PINE, 5, 0.028) for x in (-1.22, 1.22)]
    out += [stake((x, tall - 0.5, 0), (x, tall + 0.24, 0), 0.04, PINE, 5, 0.03) for x in (-ridge, ridge)]
    for i in (0, 2, 5, 7, 9, 11, 13, 15, 17, 19, 21):
        p = at(i, 1)
        way = np.array([np.sign(p[0]) * (abs(p[0]) > a - 0.1), 0, np.sign(p[2]) * (abs(p[2]) > b - 0.1)])
        out += guy(p, p * (1, 0, 1) + way / max(np.linalg.norm(way), 1) * 1.35, 0.04)
    for s in (-1, 1):
        out += guy((s * 1.22, 2.08, 3.74), (s * 1.95, 0, 4.7), 0.04)
    return out + [box(0.62, 0.42, 0.4, OAK, 0.96).shade(lambda v: 0.7 + 0.5 * noise(v, 0.2, 3)).turn(y=0.3).move(0.62, 0, 0.75)]


def tent3(far):
    """A herdsman's long black tent of goat hair, open along its front"""
    posts = [-2.75, -0.95, 0.95, 2.75]
    rows = [(2.05, 1.62), (0.0, 1.98), (-2.05, 1.12)]  # z of each row of poles, and how high they stand
    crowns = np.array([(x, z) for z, _ in rows for x in posts])

    def roof(x, z, inset=0.0):
        x, z = np.broadcast_arrays(np.asarray(x, dtype=np.float64), np.asarray(z, dtype=np.float64))
        d = np.min([np.hypot(x - cx, (z - cz) * 1.15) for cx, cz in crowns], axis=0)
        tight = 1 - np.clip(d / 1.25, 0, 1)
        y = np.interp(z, [r[0] for r in rows][::-1], [r[1] for r in rows][::-1])
        fall = np.clip(np.abs(x) - 2.75, 0, None)
        return y - 0.34 * (1 - tight**2.1) - 0.36 * fall + 0.03 * noise(np.stack([x, z, 0 * x], axis=-1), 0.5, 4) - inset

    def strip(z0, z1, inset=0.0):
        """One woven length, sewn to the next along x"""
        def f(u, v):
            x = np.interp(u * (len(xs) - 1), np.arange(len(xs)), xs)
            z = z0 * (1 - v) + z1 * v
            bow = 0.16 * (1 - np.minimum(1, np.min([np.abs(x - p) for p in posts], axis=0) / 0.9)) * np.sign(z) * (np.abs(z) > 1.9)
            return np.stack([x * (1 - inset * 0.3), roof(x, z, inset), z + bow - 0.08 * np.sign(z) * (np.abs(z) > 1.9)], axis=-1)

        return f

    xs = np.array([-3.75, -2.75, -1.85, -0.95, 0, 0.95, 1.85, 2.75, 3.75]) if far else np.array([-3.75, -3.25, -2.75, -2.3, -1.85, -1.4, -0.95, -0.45, 0, 0.45, 0.95, 1.4, 1.85, 2.3, 2.75, 3.25, 3.75])

    def behind(u, v):
        x = np.interp(1 - u, [0, 1], [-3.75, 3.75])
        top = strip(-2.05, -2.05)(np.interp(x, xs, np.arange(len(xs)) / (len(xs) - 1)), 0 * u)
        return np.stack([x * (1 + 0.065 * v), top[..., 1] * (1 - v) - 0.06 * v, top[..., 2] - 0.02 - 0.22 * v - 0.05 * np.sin(u * 47) * v], axis=-1)

    def end(s):
        def f(u, v):
            z = s * np.interp(u, [0, 1], [2.05, -2.05])
            y = roof(s * 3.75, z)
            return np.stack([s * (3.74 + 0.24 * v + 0.05 * np.sin(u * 21) * v), y * (1 - v) - 0.06 * v, z * (1 + 0.13 * v * (z < 0))], axis=-1)

        return f

    zs = [2.05, 0.95, 0, -1.0, -2.05] if far else [2.05, 1.5, 0.95, 0.42, 0, -0.42, -1.0, -1.55, -2.05]
    tones = [0x463C34, 0x3B332D, 0x4E443A, 0x3F3630, 0x423932, 0x6B5D4C, 0x3D352E, 0x473D35]
    out = []
    for k, (z0, z1) in enumerate(zip(zs[1:], zs[:-1])):
        out += hang(strip(z0, z1), [0, 1], len(xs) - 1, [0, 1], tones[(k * 2 if far else k) % 8], 120 + k, 0, mottle=0.42, dirt=0)
    walls = [0x54493D, 0x453B33]
    if far:
        out += hang(behind, [0, 1], 4, [0, 1], walls[0], 130) + hang(end(1), [0, 1], 2, [0, 1], walls[0], 131) + hang(end(-1), [0, 1], 2, [0, 1], walls[0], 132)
        out += [tube([(x, 0, z), (x, h - 0.03, z)], 0.045, GREY_WOOD, 3, caps=False) for z, h in rows[:1] for x in posts]
        return out + rug(2.6, 1.6, FADED, 0x4A3B2E, (-1.6, 0, 0.5), 1)
    out += hang(behind, [0, 1], 18, [0, 0.55], walls[0], 130) + hang(behind, [0, 1], 18, [0.55, 0.75], 0x7C6C56, 131) + hang(behind, [0, 1], 18, [0.75, 1], walls[1], 132)
    for s in (1, -1):
        out += hang(end(s), [0, 1], 7, [0, 0.6, 1], walls[0], 134 + s)
    out.append(lining(strip(-1.97, 1.97, 0.07), np.linspace(0, 1, 8), [0, 0.3, 0.7, 1], 0x2A231E))

    def divide(u, v):
        """The curtain between the two halves of the house, the one thing in it with a pattern"""
        z = 1.75 - 3.6 * u
        return np.stack([0.95 + 0.05 * np.sin(u * 24) * (0.4 + v), (roof(0.95, z) - 0.05) * (1 - v) - 0.03 * v, z], axis=-1)

    for k, (v0, v1, c) in enumerate(((0, 0.45, 0x4A4038), (0.45, 0.62, FADED), (0.62, 0.7, BONE), (0.7, 1, 0x4A4038))):
        out += hang(divide, [0, 1], 6, [v0, v1], c, 140 + k)
    for z, h in rows:
        for x in posts:
            lean = 0.1 * np.sign(z)
            out.append(stake((x, 0, z + lean), (x, h + (0.05 if z == 0 else 0.02), z), 0.032, GREY_WOOD, 4, 0.026))
            if z:
                out += guy((x, h - 0.02, z + np.sign(z) * 0.06), (x * 1.13, 0, z + np.sign(z) * (2.5 if z > 0 else 1.9)), 0.12, points=3 if z > 0 else 2)
    for s in (-1, 1):
        for z in (0.9, -1.0):
            out += guy((s * 3.74, float(roof(3.75, z)), z), (s * 5.3, 0, z * 1.25), 0.07, points=2)
    out += rug(2.4, 1.5, FADED, 0x4A3B2E, (-1.55, 0, 0.55), 3, 5, 0.14, 0x54382F) + [pallet(1.7, 0.75, WOOL, 8).turn(y=1.5).move(-1.6, 0, -1.2)]
    return out + [sack(0.24, 0.5, HIDE, 9).move(2.0, 0, 0.2)]


def awning(far):
    """A soldiers' bivouac: a cloth over two spears and a pole"""
    def f(u, v):
        x = (2 * u - 1) * (1.8 - 0.1 * v)
        z = 1.4 - 2.95 * v
        held = np.abs(np.sin(u * 2 * math.pi))  # by the spears at the corners and the pole between
        belly = 0.3 * np.sin(v * math.pi * 0.92) * (0.45 + 0.55 * held)
        y = 1.92 * (1 - v) + 0.36 * v - belly - 0.17 * held * (1 - v) ** 3 + 0.05 * (noise(np.stack([x, v * 3, 0 * x], axis=-1), 0.5, 3) - 0.5)
        return np.stack([x, y, z - 0.13 * held * (1 - v) ** 4 + 0.1 * np.sin(u * math.pi) * v**4], axis=-1)

    if far:
        out = hang(f, [0, 1], 4, [0, 0.4, 1], 0x9A8A6B, 150, 0)
        out += [tube([(x, 0, z), (x, 2.25 if x else 1.8, 1.4)], 0.03, OAK, 3, caps=False) for x, z in ((-1.76, 1.5), (1.76, 1.5))]
        out += [bedroll(1.0, 0.14, WOOL, 4, tied=False).move(0.6, 0, -0.35), bedroll(1.0, 0.13, HIDE, 4, tied=False).move(-0.65, 0, -0.45)]
        return out + [box(0.4, 0.35, 0.35, HIDE, 0.6).move(1.1, 0, 0.35)]
    out = hang(f, np.arange(5) / 4, 2, [0, 0.14, 0.34, 0.56, 0.8, 1], [0x9A8A6B, 0x8C7D62, 0x9A8A6B, 0xA2926F], 150, 0.05, dirt=0.15)
    out += spear((-1.7, 0, 1.52), (-0.025, -0.05), 2.1) + spear((1.72, 0, 1.5), (0.02, -0.04), 2.05)
    out += [stake((0.03, 0, 1.5), (0, 1.96, 1.4), 0.03, GREY_WOOD, 4, 0.024)]
    for u, v, foot in ((0, 0, (-2.3, 0, 2.7)), (1, 0, (2.35, 0, 2.65)), (0, 1, (-2.0, 0, -2.2)), (0.5, 1, (0, 0, -2.2)), (1, 1, (2.0, 0, -2.15))):
        out += guy(f(np.array(float(u)), np.array(float(v))), foot, 0.04, points=2)
    out += [bedroll(1.05, 0.14, WOOL).turn(y=0.15).move(0.55, 0, -0.35)]
    out += [pallet(1.75, 0.7, GOAT_HAIR, 5).turn(y=-0.1).move(-0.85, 0, -0.1), sack(0.19, 0.36, WOOL, 3).move(1.25, 0, 0.35)]
    return out + [p.turn(y=0.6).move(-1.66, 1.3, 1.36) for p in waterskin(0.6, 0x5E4632)]


def screen(far):
    """A length of the wall of cloth round the king's tents. Everything along it repeats in 8 m,
    so that one length runs on into the next, and its foot goes under uneven ground"""
    posts, tall, cols = [-3.2, -1.6, 0, 1.6, 3.2], 2.3, 24

    def f(u, v):
        x = 8 * u - 4
        held = np.abs(np.cos((x / 1.6) * math.pi))  # 1 at each post
        uneven = 1 + 0.45 * np.cos(u * 6 * math.pi + 1) + 0.3 * np.cos(u * 10 * math.pi + 2)
        fold = np.cos(u * cols * math.pi) * uneven * (0.05 + 0.055 * v) * (1.15 - 0.7 * held * (1 - v))
        return np.stack([x, (tall - 0.12 * (1 - held)) * (1 - v) - 0.12 * v, 0.1 + fold + 0.06 * np.cos(u * 4 * math.pi) * v], axis=-1)

    bands = [([0, 0.09], DULL), ([0.09, 0.88] if far else [0.09, 0.5, 0.88], FADED), ([0.88, 1], DULL)]
    out = [p for k, (vs, c) in enumerate(bands) for p in hang(f, [0, 1] if far else [0, 0.25, 0.5, 0.75, 1], 1 if far else cols // 4, vs, c, 160 + k, 0 if far else 0.07, dirt=0.75, up=0.3, mottle=0.45)]
    if far:
        for p in out:
            p.verts[:, 2] = 0.1
        return out + [tube([(x, -0.1, 0), (x, tall + 0.17, 0)], 0.04, OAK, 3, caps=False) for x in posts]
    return creased(out) + [stake((x, -0.15, -0.14), (x, tall + 0.17, -0.02), 0.036, OAK, 4, 0.03) for x in posts]


def standard(far):
    """A nation's sign: a square of woven work on a tall pole, a gilded bird over it"""
    tall, half, mid = 5.5, 0.5, 4.35
    sides = 3 if far else 6
    out = [tube([(0, 0, 0), (0, tall * 0.5, 0), (0, tall - 0.35, 0)], [0.045, 0.038, 0.03], OAK, sides, caps=False).shade(lambda v: 0.75 + 0.5 * noise(v * (3, 0.8, 3), 0.4, 1))]

    def panel(x, y):
        x, y = np.asarray(x, dtype=np.float64), np.asarray(y, dtype=np.float64)
        d = (half - y) / (2 * half)
        return np.stack([x * (1 - 0.05 * np.sin(d * math.pi)), mid + y - 0.03 * (1 - (x / half) ** 2) * d, 0.055 + 0.05 * np.sin(x * 7 + 1) * d], axis=-1)

    def patch(x0, x1, y0, y1, color, n=1, m=1, lift=0.0, seed=0):
        y, x = np.meshgrid(np.linspace(y1, y0, m + 1), np.linspace(x0, x1, n + 1), indexing="ij")
        return weather(sheet(panel(x, y) + (0, 0, lift), color), 170 + seed, dirt=0)

    t = half - 0.11
    if far:
        out += [patch(-t, t, -t, t, FADED), patch(-half, half, t, half, DULL), patch(-half, half, -half, -t, DULL), patch(-half, -t, -t, t, DULL), patch(t, half, -t, t, DULL)]
        wings = [(-0.34, 5.42, 0), (0, 5.2, 0), (0.34, 5.42, 0), (0, 5.52, 0)]
        return out + [quads([wings], GOLD), tube([(-0.56, mid + half + 0.02, 0.03), (0.56, mid + half + 0.02, 0.03)], 0.025, OAK, 3, caps=False)]
    under, over = t + 0.03, 0.012  # the border is sewn over the edge of the field
    out += [patch(-under, under, -under, under, FADED, 4, 3), patch(-half, half, t, half, DULL, 4, 1, over), patch(-half, half, -half, -t, DULL, 4, 1, over, 1)]
    out += [patch(-half, -t, -t, t, DULL, 1, 3, over), patch(t, half, -t, t, DULL, 1, 3, over)]
    # the winged ring of the reliefs, in undyed wool
    a = np.linspace(0, 2 * math.pi, 9)[:-1] + math.pi / 8
    ring = [(math.cos(t) * k, 0.03 + math.sin(t) * k) for k in (0.1, 0.06) for t in a]
    wool = [Piece(panel(*np.array(ring).T) + (0, 0, 0.016), [t for i in range(8) for t in ((i, (i + 1) % 8, 8 + (i + 1) % 8), (i, 8 + (i + 1) % 8, 8 + i))], 0x95815E)]
    coverts, quills, tail = [(0.08, -0.05), (0.21, -0.03), (0.21, 0.09), (0.08, 0.09)], [(0.21, -0.03), (0.36, 0.025), (0.37, 0.1), (0.21, 0.09)], [(-0.12, -0.25), (0.12, -0.25), (0.05, -0.06), (-0.05, -0.06)]
    twin = lambda q: [(-x, y) for x, y in q[::-1]]  # noqa: E731
    for shapes, dye in (((coverts, twin(coverts)), 0x8C7857), ((quills, twin(quills), tail), 0x77644A)):
        wool.append(quads([[panel(*c) + (0, 0, 0.013) for c in q] for q in shapes], dye))
    out += [weather(p, 7, dirt=0) for p in wool]
    # a fringe along the foot, and the bar it hangs from
    foot = panel(np.linspace(-half, half, 5), np.full(5, -half)) + (0, 0, over)
    out += valance(foot, [], 3, (0, 0.13, FADED, 2))
    out += [tube([(-0.58, mid + half + 0.02, 0.035), (0.58, mid + half + 0.02, 0.035)], 0.02, OAK, 4)]
    out += [lathe([(0.03, 5.1), (0.062, 5.15), (0.03, 5.2)], GOLD, 6)]
    # the bird: body, tail and lifted wings
    out += [tube([(0, 5.2, 0.0), (0, 5.33, 0.03), (0, 5.43, 0.05), (0, 5.47, 0.12)], [0.03, 0.06, 0.032, 0.008], GOLD, 5)]
    for s in (-1, 1):
        w = np.array([(0.03, 5.38, 0.03), (0.22, 5.52, 0), (0.4, 5.5, -0.03), (0.33, 5.34, -0.03), (0.15, 5.27, 0), (0.03, 5.24, 0.0)]) * (s, 1, 1)
        fan = [(0, 5, 4), (0, 4, 1), (1, 4, 3), (1, 3, 2)]
        out.append(Piece(w, fan if s > 0 else [t[::-1] for t in fan], GOLD))
    # wedged with stones
    for k in range(3):
        a = k * 2.1 + 0.3
        s = box(0.2, 0.13, 0.15, 0x857C6C, 0.7).turn(y=a).move(math.sin(a) * 0.17, -0.02, math.cos(a) * 0.17)
        out.append(s.shade(lambda v, k=k: 0.8 + 0.1 * k * noise(v, 0.2, k)))
    return out


# ---------- the king's things ----------
def turned(profile, color=GILT, sides=8, seed=0):
    """Work off a lathe, gilded: rubbed on the swellings and dark in the grooves"""
    p = lathe(profile, color, sides)
    p.tris, p.verts, p.color = p.tris[: -2 * sides], p.verts[:-2], p.color[:-2]  # its ends are never seen
    r = np.hypot(p.verts[:, 0], p.verts[:, 2])
    k = np.interp(p.verts[:, 1], [h for _, h in profile], [q for q, _ in profile])
    wide = np.array([k[np.abs(p.verts[:, 1] - y) < 0.09].max() for y in p.verts[:, 1]])
    return p.shade(lambda v: (0.5 + 0.5 * np.clip(r / np.maximum(wide, 1e-6), 0, 1)) * (0.8 + 0.4 * noise(v, 0.25, seed)))


def gilt_post(x, z, foot, top, r=0.06, sides=6, seed=0):
    """A slender post on a bell-shaped foot, with a capital of falling leaves"""
    h = top - foot
    profile = [(r * 2.2, 0), (r * 1.9, 0.07), (r * 1.05, 0.2), (r * 1.4, 0.25), (r, 0.31), (r * 0.8, h - 0.42), (r * 1.25, h - 0.38), (r * 0.85, h - 0.33), (r * 1.9, h - 0.2), (r * 1.0, h - 0.13), (r * 1.7, h)]
    return turned(profile, GILT, sides, seed).move(x, foot, z)


def finial(x, y, z, size=1.0, sides=6):
    """A gilded bud on the end of a pole"""
    return turned([(0.05, 0), (0.1, 0.07), (0.05, 0.14), (0.13, 0.33), (0.045, 0.56), (0.012, 0.78)], GILT, sides).scale(size).move(x, y, z)


def pavilion(far):
    """Xerxes' travelling tent: five poles in a row under one sweep of dyed wool, walls in stripes,
    and a canopied porch. After Esther 1:6 and the coverings of the Persepolis reliefs: plum,
    madder and white, faded by a summer's march from Sardis"""
    mid, deep, wide, eave = -1.75, 5.35, 11.6, 3.35
    crowns, tall = [-6.6, -3.3, 0, 3.3, 6.6], [7.5, 8.05, 8.5, 8.05, 7.5]
    xs, zs = np.linspace(-wide, wide, 25), np.linspace(deep, -deep, 9)[1:-1]
    low = [(x, deep) for x in xs] + [(wide + 0.12, z) for z in zs] + [(x, -deep) for x in xs[::-1]] + [(-wide - 0.12, z) for z in zs[::-1]]
    low = np.array(low + low[:1])
    corner = (np.abs(low[:, 0]) > wide - 0.01) & (np.abs(low[:, 1]) > deep - 0.01)
    low[corner] *= 0.975
    n = len(low) - 1

    def roof(i, v):
        x, z = (np.interp(i, np.arange(n + 1), low[:, k]) for k in range(2))
        slack = np.abs(np.sin(i * math.pi / 4))  # held at every fourth point by a rope
        rx = np.clip(x * 6.6 / wide, -6.6, 6.6)
        top = np.interp(rx, crowns, tall) - 0.42 * np.abs(np.sin(rx / 3.3 * math.pi))
        g = 1 - (1 - v) ** 1.75
        y = top * (1 - g) + (eave - 0.2 * slack) * g - 0.14 * slack * np.sin(v * math.pi)
        return np.stack([rx * (1 - v) + x * v, y, mid + z * v], axis=-1)

    # the walls, from the right of the door round to the left of it
    path = np.array([(2.2, 3.0), (11, 3.0), (11, -6.5), (-11, -6.5), (-11, 3.0), (-2.2, 3.0)])
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    cell = run[-1] / 180

    def wall(u, v):
        s = u * cell
        x, z = (np.interp(s, run, path[:, k]) for k in range(2))
        side = np.clip(np.searchsorted(run, s, side="right") - 1, 0, 4)
        way = np.array([(0, 1), (1, 0), (0, -1), (-1, 0), (0, 1)], dtype=np.float64)[side]
        fold = np.cos(u * math.pi) * (0.06 + 0.07 * v) * (0.6 + 0.9 * noise(np.stack([s, 0 * s, 0 * s], axis=-1), 1.3, 2)) + 0.12 * v**2
        fold = np.where(far, 0.12 * v**2, fold)
        return np.stack([x + way[..., 0] * fold, (eave - 0.25) * (1 - v) - 0.12 * v, z + way[..., 1] * fold], axis=-1)

    stripes = [(0, 4, FADED), (4, 6, WHITE), (6, 10, PLUM), (10, 12, WHITE)]

    def porch(u, v):
        x = (2 * u - 1) * (4.95 + 0.3 * v)
        slack = np.abs(np.sin(u * 5 * math.pi))
        y = 4.38 * (1 - v) + 4.05 * v - 0.32 * np.sin(v * math.pi) - 0.17 * slack * v
        return np.stack([x, y, 1.55 + 5.4 * v], axis=-1)

    down, across = np.linspace(0, 1, 2 if far else 5), np.linspace(0, 1, 3 if far else 21)
    edge = np.concatenate([porch(0 * down, down)[:-1], porch(across, 0 * across + 1), porch(0 * down + 1, down[::-1])[1:]])
    out = []
    if far:
        cells = np.array([*range(0, 24, 3), 24, 28, *range(32, 56, 3), 56, 60, 64])  # each pole and each corner has its point
        for k, (a, b) in enumerate(zip(cells[:-1], cells[1:])):
            out += [tint(p, BONE, 0.1) for p in hang(roof, [a, b], 1, [0, 0.35, 0.93], (0x5B3329, 0x523028, 0x58322D)[k % 3], 200, 0, dirt=0)] + hang(roof, [a, b], 1, [0.93, 1], DULL, 200, 0)
        out += valance(roof(cells.astype(float), np.ones(len(cells))), [(0, 0.5, PLUM)], 210)
        turns = [0, 27, 56, 124, 153, 180]  # the corners
        for k in range(15):
            for a, b, c in stripes:
                edges = sorted({k * 12 + a, k * 12 + b, *(t for t in turns if k * 12 + a < t < k * 12 + b)})
                out += hang(wall, edges, 1, [0, 0.9], c, 220, 0)
        out += hang(wall, turns, 1, [0.9, 1], DULL, 221, 0)
        out += [tube([(x, t - 0.3, mid), (x, t + 0.4, mid)], 0.07, OAK, 3, caps=False) for x, t in zip(crowns, tall)]
        out += hang(porch, [0, 1], 4, [0, 0.5, 1], 0x8F8167, 230) + valance(edge, [(0, 0.45, PLUM)], 231)
        out += [finial(x, t + 0.35, mid, 1, 3) for x, t in zip(crowns, tall)]
        out += [tube([(x, 0, 6.75), (x, 4.0, 6.75)], 0.08, GILT, 3, caps=False) for x in (-5.25, -3.15, -1.05, 1.05, 3.15, 5.25)]
        return out + [room(-2.6, 2.6, 3.1, 0.5, 2.98), *rug(9.4, 3.3, FADED, DULL, (0, 0, 5.0), 1, edge=0.5)], 1.2

    # ten lengths of cloth to a side, no two dyed in the same vat
    for i in range(0, n, 2):
        c = (0x5E382E, 0x54332B, 0x593430)[(i // 2) % 3]
        for p in hang(roof, [i, i + 2], 2, [0, 0.07, 0.2, 0.4, 0.65, 0.92], c, 200 + i, 0.1, dirt=0, size=1.6, mottle=0.5):
            y = p.verts[:, 1]
            out.append(tint(p, WHITE, 0.24 * noise(p.verts * (1, 0.4, 1), 1.1, 3) * smooth(3.6, 7.5, y)))  # bleached along the top
    ring = np.arange(n + 1.0)
    out += hang(roof, [0, n], n, [0.92, 1], DULL, 260, 0, dirt=0)
    out += valance(roof(ring, 0 * ring + 1), [(0, 0.3, PLUM), (0.3, 0.42, DULL)], 262, (0.42, 0.54, 0x6E5636, 4))
    for k in range(15):
        for a, b, c in stripes:
            out += creased(hang(wall, [k * 12 + a, k * 12 + b], b - a, [0, 0.45, 0.9], c, 270 + k * 4 + a, 0.09, dirt=0.7, up=0.5, size=1.2, mottle=0.45), 0.22)
    out += creased(hang(wall, [0, 180], 180, [0.9, 1], DULL, 350, 0, dirt=0.75), 0.22)
    # the porch: undyed wool between plum borders
    bands = [(0, 0.1, PLUM), (0.1, 0.9, 0x978A6F), (0.9, 1, PLUM)]
    for a, b, c in bands:
        out += hang(porch, [a, b], round((b - a) * 20), [0, 0.25, 0.6, 1], c, 360, 0, dirt=0, size=1.4, mottle=0.45)
    out += valance(edge, [(0, 0.09, DULL), (0.09, 0.36, PLUM), (0.36, 0.45, DULL)], 364, (0.45, 0.56, 0x6E5636, 3))
    for k, x in enumerate((-5.25, -3.15, -1.05, 1.05, 3.15, 5.25)):
        out.append(gilt_post(x, 6.75, 0, 4.02, 0.068, seed=k))
    out += [gilt_post(x, 3.95, 0, 3.98, 0.068, seed=8) for x in (-5.0, 5.0)]
    # the way in, its curtains caught back
    def drape(s):
        def f(u, v):
            u = u if s < 0 else 1 - u
            pull = 1 - 0.62 * np.exp(-(((v - 0.62) / 0.3) ** 2)) - 0.12 * v
            return np.stack([s * (2.3 - 1.75 * u * pull), 3.2 * (1 - v) + 0.02, 2.9 + 0.09 * np.cos(u * 8 * math.pi) * (0.4 + 0.6 * v)], axis=-1)

        return f

    for s in (-1, 1):
        out += hang(drape(s), [0, 1], 8, [0, 0.25, 0.45, 0.62, 0.85, 1], PLUM, 370 + s)
    out += [room(-4.5, 4.5, 3.15, -4.0, 2.88), gilt_post(-1.5, -0.6, 0, 3.1, 0.06), gilt_post(1.5, -0.6, 0, 3.1, 0.06)]
    out += rug(9.8, 3.4, 0x59322B, DULL, (0, 0, 5.05), 14, 1, 0.24, 0x4A2B2E) + rug(8.7, 2.3, PLUM, 0x7D725D, (0, 0.012, 5.05), 0, 2, 0.09)
    out += rug(2.3, 6.6, 0x614034, PLUM, (0, 0.026, 5.0), 3, 3, 0.24, 0x563C32) + rug(3.4, 2.6, 0x614034, DULL, (0, 0, 1.4), 3, 4)
    out += [q for x, t in zip(crowns, tall) for q in (tube([(x, t - 0.15, mid), (x, t + 0.42, mid)], 0.06, OAK, 5, caps=False), finial(x, t + 0.36, mid))]
    for i in range(0, n, 4):
        p = roof(np.array(float(i)), np.array(1.0))
        way = np.array([np.sign(p[0]) * (abs(p[0]) > wide - 0.4), 0, np.sign(p[2] - mid) * (abs(p[2] - mid) > deep - 0.3)])
        if way[2] > 0 and abs(p[0]) < 7:
            continue  # the porch stands there
        foot = p * (1, 0, 1) + way / np.linalg.norm(way) * 2.4
        head = foot + way * 0.06 + (0, 0.3, 0)
        out += [rope(p, head - (0, 0.08, 0), 0.12, 0.02), stake(foot - way * 0.08 - (0, 0.05, 0), head, 0.035, GREY_WOOD, 3)]
    return out, 1.2


def drystone(a, b, top, bottom, seed, proud=0.9):
    """A wall face of laid stones from a to b (x, z), to the right as seen from outside, leaning
    in as it rises. The upper `proud` metres have stones with sides; below, where the hill mostly
    hides them, they are faces before a dark wall"""
    rng = np.random.default_rng(seed)
    a, b = np.array([a[0], 0, a[1]], dtype=np.float64), np.array([b[0], 0, b[1]], dtype=np.float64)
    long = np.linalg.norm(b - a)
    way = (b - a) / long
    out = np.array([-way[2], 0, way[0]])

    def at(x, y, off=0.0):
        lean = 0.1 * (top - y)  # the corners lean too, so that two walls meet all the way down
        return a + way * ((x / long - 0.5) * (long + 2 * lean) + long / 2) + out * (lean + off) + (0, y, 0)

    verts, tris, colours, y = [at(0, bottom), at(long, bottom), at(long, top), at(0, top)], [(0, 1, 2), (0, 2, 3)], [srgb(0x2C2721)] * 4, top
    while y > bottom + 0.01:
        deep = y < top - proud
        great = 1.6 if y < top - 2 else 1
        h = rng.uniform(0.3, 0.55) * great if deep else rng.uniform(0.2, 0.36)
        low = y - h if y - h - bottom > 0.25 else bottom
        x = 0.0
        while x < long - 1e-6:
            w = rng.uniform(0.5, 1.4) * great if deep else rng.uniform(0.4, 1.15)
            end = long if long - x - w < 0.35 else x + w
            base, off = len(verts), rng.uniform(0.03, 0.05) if deep else rng.uniform(0.05, 0.13)
            tone = srgb(int(rng.choice(STONES))) * rng.uniform(0.62, 1.1)
            corners = [(x, low), (end, low), (end, y), (x, y)]
            if not deep:
                for px, py in corners:
                    verts.append(at(px, py))
                    colours.append(tone * 0.3)
            for px, py in corners:  # no stone is square, and each lies at its own tilt
                ix = px + (1 if px == x else -1) * rng.uniform(0.01, 0.07) * (px not in (0, long))
                iy = py + rng.uniform(0.01, 0.06) if py == low else py - rng.uniform(0.005, 0.035)
                verts.append(at(ix, iy, off + rng.uniform(-0.02, 0.025)))
                colours.append(tone * rng.uniform(0.85, 1.1))
            f = len(verts) - 4
            tris += [(f, f + 1, f + 2), (f, f + 2, f + 3)]
            if not deep:
                tris += [t for i in range(4) for j in ((i + 1) % 4,) for t in ((base + i, base + j, f + j), (base + i, f + j, f + i))]
            x = end
        y = low
    return Piece(verts, tris, np.array(colours))


FLOOR = 0.5


def throne(far):
    """The king's chair of the Persepolis reliefs, and its footstool, standing on y = 0 with the
    seat's middle at the origin: a tall straight back, legs turned in bells and rings on lion's feet"""
    w, d, seat, back = 0.36, 0.32, 0.72, 1.62
    if far:
        out = [box(2 * w, 0.1, 2 * d, GILT).move(0, seat - 0.1, 0), box(2 * w, back - seat, 0.07, 0x7A5C36).move(0, seat, -d)]
        out += [box(0.08, seat - 0.1, 0.08, GILT).move(x, 0, z) for x in (-w, w) for z in (-d, d)]
        return out + [box(0.56, 0.2, 0.34, GILT).move(0, 0, 0.68)]
    leg = [(0.05, 0.04), (0.028, 0.15), (0.066, 0.24), (0.03, 0.29), (0.062, 0.36), (0.028, 0.41), (0.046, 0.55), (0.04, seat - 0.08)]
    out = [turned(leg, GILT, 6, k).move(x, 0, z) for k, (x, z) in enumerate(((-w, d), (w, d), (-w, -d), (w, -d)))]
    out += [box(0.075, 0.055, 0.13, GILT, 0.8).move(x, 0, z + 0.035) for x in (-w, w) for z in (d, -d)]  # paws
    out += [tube([(-w, 0.2, z), (w, 0.2, z)], 0.02, GILT, 4, caps=False) for z in (d, -d)] + [tube([(x, 0.2, -d), (x, 0.2, d)], 0.02, GILT, 4, caps=False) for x in (-w, w)]
    out += [box(2 * w + 0.09, 0.09, 2 * d + 0.09, GILT).move(0, seat - 0.09, 0)]
    # a cushion, with a cloth of plum under it that shows at the edge
    v, u = np.meshgrid([0, 0.08, 0.5, 0.92, 1], [0, 0.08, 0.5, 0.92, 1], indexing="ij")
    soft = 0.09 * (np.minimum(u, 1 - u) > 0) * (np.minimum(v, 1 - v) > 0) + 0.03 * np.sin(u * math.pi) * np.sin(v * math.pi)
    out.append(weather(sheet(np.stack([(u - 0.5) * (2 * w + 0.03), seat + soft, (v - 0.5) * 2 * d + 0.02], axis=-1), FADED), 4, dirt=0))
    out += [tube([(x, seat, -d), (x, back + 0.05, -d - 0.05)], [0.032, 0.026], GILT, 5) for x in (-w, w)]
    out += [turned([(0.03, 0), (0.048, 0.05), (0.004, 0.1)], GILT, 5).move(x, back + 0.03, -d - 0.05) for x in (-w, w)]
    out += [box(2 * w - 0.02, 0.09, 0.05, GILT).move(0, back - 0.1, -d - 0.045), box(2 * w - 0.04, 0.05, 0.04, GILT).move(0, seat + 0.08, -d)]
    out += [weather(box(2 * w - 0.06, back - seat - 0.21, 0.035, PLUM).move(0, seat + 0.12, -d - 0.025), 6, dirt=0)]
    # a throw over the back, as the reliefs show
    out += [weather(quads([[(-0.2, back - 0.42, -d + 0.02), (0.2, back - 0.42, -d + 0.02), (0.2, back + 0.0, -d - 0.005), (-0.2, back + 0.0, -d - 0.005)]], DULL), 8, dirt=0)]
    stool = [box(0.6, 0.06, 0.36, GILT).move(0, 0.17, 0), box(0.52, 0.03, 0.28, FADED, 0.92).move(0, 0.23, 0)]
    stool += [turned([(0.035, 0), (0.022, 0.06), (0.04, 0.11), (0.024, 0.17)], GILT, 4).move(x, 0, z) for x in (-0.25, 0.25) for z in (-0.13, 0.13)]
    return out + [p.move(0, 0, 0.72) for p in stool]


def dais(far):
    """The seat set up on the hillside to watch the fighting (Herodotus 7.212: he leapt from it
    three times). Its floor is at y = 0.5; the footings go down 4 m for the slope to bury"""
    w, d, base, z0, z1, px, head = 3.0, 2.5, -4.0, -2.0, 0.75, 1.75, FLOOR + 3.15
    loop = [(-w, d), (w, d), (w, -d), (-w, -d), (-w, d)]
    line = [(-px - 0.12, z1 + 0.12), (px + 0.12, z1 + 0.12), (px + 0.12, z0 - 0.12), (-px - 0.12, z0 - 0.12), (-px - 0.12, z1 + 0.12)]

    def canopy(x, z):
        a, b = x / (px + 0.12), (z - (z0 + z1) / 2) / ((z1 - z0) / 2 + 0.12)
        return head + 0.02 + 0.24 * (1 - a**2) * (1 - b**2) - 0.09 * (1 - a**2) * (np.abs(b) > 0.99) - 0.07 * (1 - b**2) * (np.abs(a) > 0.99)

    def edge(per):
        t = np.linspace(0, 4, 4 * per + 1)
        x, z = (np.interp(t, np.arange(5), np.array(line)[:, k]) for k in range(2))
        return np.stack([x, canopy(x, z), z], axis=1)

    seat = [p.move(0, FLOOR + 0.03, -0.75) for p in throne(far)]
    steps = [(FLOOR - 0.18 * (k + 1), -w - 0.36 * k, -w - 0.36 * (k + 1)) for k in range(5)]
    if far:
        out = [quads([[(a[0] * 1.0, base, a[1]), (b[0], base, b[1]), (b[0], FLOOR, b[1]), (a[0], FLOOR, a[1])] for a, b in zip(loop[:-1], loop[1:])], 0x5A5449)]
        out += [quads([[(-w, FLOOR, d), (w, FLOOR, d), (w, FLOOR, -d), (-w, FLOOR, -d)]], 0x776D5C)]
        for y, x1, x0 in steps[::2]:
            out.append(box(0.72, y + 1.2, 1.6, 0x6A6254).move((x1 + x0) / 2 - 0.18, -1.2, -0.1))
        out += rug(3.4, 4.2, FADED, DULL, (0, FLOOR, 0.3), 1, edge=0.3) + seat
        x, z = np.meshgrid(np.array([-px - 0.12, 0, px + 0.12]), np.array([z0 - 0.12, (z0 + z1) / 2, z1 + 0.12]))
        out += [sheet(np.stack([x, canopy(x, z), z], axis=-1), 0x55302A)] + valance(edge(2), [(0, 0.1, DULL), (0.1, 0.4, PLUM)], 400)
        out += [tube([(x, FLOOR, z), (x, head, z)], 0.06, GILT, 3, caps=False) for x in (-px, px) for z in (z0, z1)]
        return out + [quads([[(-px, FLOOR + 0.1, z0), (px, FLOOR + 0.1, z0), (px, head - 0.2, z0), (-px, head - 0.2, z0)]], FADED)], 0.7
    out = [drystone(a, b, FLOOR - 0.1, base, 410 + k, 0 if k == 2 else 0.85) for k, (a, b) in enumerate(zip(loop[:-1], loop[1:]))]
    # a floor of slabs with a worn edge
    rng = np.random.default_rng(44)
    gx, gz = np.linspace(-w - 0.09, w + 0.09, 8), np.linspace(-d - 0.09, d + 0.09, 6)
    slabs = [quads([[(x0, FLOOR, y1), (x1, FLOOR, y1), (x1, FLOOR, y0), (x0, FLOOR, y0)]], int(rng.choice(STONES))).shade(lambda v, k=rng.uniform(0.8, 1.05): k * (0.85 + 0.3 * noise(v, 0.5, 3)))
             for x0, x1 in zip(gx[:-1], gx[1:]) for y0, y1 in zip(gz[:-1], gz[1:])]
    rim = np.array([(-w - 0.09, d + 0.09), (w + 0.09, d + 0.09), (w + 0.09, -d - 0.09), (-w - 0.09, -d - 0.09), (-w - 0.09, d + 0.09)])
    for a, b in zip(rim[:-1], rim[1:]):
        t = np.linspace(0, 1, 4)[:, None]
        p = a * (1 - t) + b * t
        top = np.stack([p[:, 0], np.full(4, FLOOR), p[:, 1]], axis=1)
        slabs.append(sheet(np.stack([top, top - (0, 0.13, 0)]), 0x7E7565, smooth=False).shade(lambda v: 0.65 + 0.4 * noise(v, 0.6, 8)))
    out += slabs
    # steps up from the left, on footings of their own
    for k, (y, x1, x0) in enumerate(steps):
        out.append(box(0.4, 0.14, 1.7, STONES[k % 5]).shade(lambda v: 0.7 + 0.45 * noise(v, 0.4, 2)).turn(y=0.02 * (k % 3 - 1)).move((x0 + x1) / 2, y - 0.14, -0.1))
        out.append(quads([[(x0, base, 0.7), (x1, base, 0.7), (x1, y - 0.1, 0.7), (x0, y - 0.1, 0.7)], [(x1, base, -0.9), (x0, base, -0.9), (x0, y - 0.1, -0.9), (x1, y - 0.1, -0.9)]], STONES[(k * 2 + 1) % 5]).shade(lambda v: 0.62 + 0.4 * noise(v, 0.45, 6)))
    y, _, x0 = steps[-1]
    out.append(quads([[(x0, base, -0.9), (x0, base, 0.7), (x0, y - 0.1, 0.7), (x0, y - 0.1, -0.9)]], STONES[2]).shade(lambda v: 0.62 + 0.4 * noise(v, 0.45, 6)))
    # carpets, one of them down over the edge
    out += rug(3.9, 4.0, 0x59322B, DULL, (0, FLOOR, 0.1), 5, 1, 0.2, 0x4A2B2E) + rug(3.2, 3.3, PLUM, 0x7D725D, (0, FLOOR + 0.01, 0.1), 0, 2, 0.07)
    out += rug(1.5, 2.7, 0x614034, PLUM, (0, FLOOR + 0.02, 1.27), 3, 3, 0.16, 0x563C32)
    def drop(u, v):
        return np.stack([(u - 0.5) * 1.5, FLOOR + 0.04 - 0.62 * np.maximum(v - 0.05, 0), 2.62 + 0.05 * np.minimum(v * 12, 1) + 0.02 * np.sin(u * 14) * v], axis=-1)
    out += hang(drop, [0, 1], 4, [0, 0.08, 0.86], PLUM, 5, dirt=0) + hang(drop, [0, 1], 4, [0.86, 1], DULL, 5, dirt=0)
    out += seat
    # the canopy, and a cloth hung behind the chair
    x, z = np.meshgrid(np.linspace(-px - 0.12, px + 0.12, 6), np.linspace(z0 - 0.12, z1 + 0.12, 6))
    out.append(weather(sheet(np.stack([x, canopy(x, z), z], axis=-1), 0x5E382E), 12, dirt=0))
    out += valance(edge(4), [(0, 0.08, DULL), (0.08, 0.3, PLUM), (0.3, 0.38, DULL)], 420, (0.38, 0.48, 0x6E5636, 4))
    out += [gilt_post(x, z, FLOOR, head, 0.044, 6, int(x * 2 + z)) for x in (-px, px) for z in (z0, z1)]
    out += [finial(x * 1.05, head + 0.0, z + (0.08 if z > 0 else -0.08), 0.42, 4) for x in (-px, px) for z in (z0, z1)]

    def behind(u, v):
        return np.stack([(2 * u - 1) * px * 0.97, (head - 0.05 - 0.1 * np.sin(u * math.pi)) * (1 - v) + (FLOOR + 0.12) * v, z0 + 0.05 * np.cos(u * 10 * math.pi) * (0.5 + 0.5 * v)], axis=-1)

    out += creased(hang(behind, [0, 1], 10, [0, 0.9], FADED, 430, 0, dirt=0) + hang(behind, [0, 1], 10, [0.9, 1], DULL, 431, 0, dirt=0))
    return out, 0.7


# ---------- the court ----------
class Figure:
    """An Immortal of the army taken apart into the pieces he is made of, to be dressed again"""

    loaded = {}

    def __init__(self, far):
        name = "immortals_LOD1" if far else "immortals_LOD0"
        if name not in self.loaded:
            m = scenery_models(MEN)[name]
            self.loaded[name] = self.apart(m["p"].astype(np.float64), m["c"].astype(np.float64), m["i"], self.gait(name))
        self.parts = {k: [p.copy() for p in v] for k, v in self.loaded[name].items()}

    @staticmethod
    def gait(name):
        """The rig's label for each point, which common.build's reader leaves out"""
        raw = open(MEN, "rb").read()
        size = struct.unpack_from("<I", raw, 12)[0]
        doc, blob = json.loads(raw[20 : 20 + size]), raw[28 + size :]
        prim = next(m for m in doc["meshes"] if m["name"] == name)["primitives"][0]
        a = doc["accessors"][prim["attributes"]["_GAIT"]]
        return np.frombuffer(blob, np.float32, a["count"], doc["bufferViews"][a["bufferView"]]["byteOffset"])

    @staticmethod
    def apart(p, c, tris, gait):
        """Its connected shells, each told by where it is and what the rig calls it"""
        _, first, same = np.unique(np.round(p, 4), axis=0, return_index=True, return_inverse=True)
        same = same.ravel()
        owner = np.arange(len(first))

        def root(k):
            while owner[k] != k:
                owner[k] = owner[owner[k]]
                k = owner[k]
            return k

        for t in same[tris]:
            a = root(t[0])
            owner[root(t[1])] = a
            owner[root(t[2])] = root(a)
        shell = np.array([root(k) for k in range(len(first))])[same]
        parts = {}
        for s in np.unique(shell):
            t = tris[shell[tris[:, 0]] == s]
            used, new = np.unique(t, return_inverse=True)
            q, g, dark = p[used], np.median(gait[used]), c[used].max()
            lo, hi = q.min(axis=0), q.max(axis=0)
            if g > 3.5:
                kind = "sword"
            elif g > 2.5:
                kind = "spear"
            elif hi[1] < 0.12:
                kind = "shoes"
            elif hi[1] < 0.5 and lo[1] < 0.07:
                kind = "shins"
            elif lo[1] < 0.3:
                kind = "skirt"
            elif len(t) > 90 and lo[1] < 1.0 and hi[1] > 1.4:
                kind = "robe"
            elif abs(g) > 1.5:
                kind = ("right" if g > 0 else "left") + (" cuff" if c[used, 2].mean() > c[used, 0].mean() else " hand")
            elif lo[1] > 1.4:
                kind = "fillet" if lo[1] > 1.64 else "hair" if hi[1] > 1.7 else "head" if len(t) > 60 and lo[1] < 1.44 else "beard" if len(t) > 12 else "mouth"
            elif hi[2] < -0.05 and hi[1] > 1.4:
                kind = "quiver"
            elif lo[0] > 0.1 and hi[1] < 1.1 and lo[1] < 0.7:
                kind = "bowcase"
            elif dark < 0.12 and len(t) >= 40:
                kind = "belt"
            else:
                kind = "scraps"
            parts.setdefault(kind, []).append(Piece(q, new.reshape(-1, 3), c[used], smooth=True))
        return parts

    def take(self, kind, keep=1.0, color=None, usual=None):
        """Those pieces with a share of their triangles, dyed `color` in the light and shade they
        had; `usual` is the colour they were (else the brightest they show)"""
        out = []
        for p in self.parts.get(kind, []):
            q = p.copy()
            if keep < 1 and len(p.tris) > 8:
                _, first, same = np.unique(np.round(p.verts, 4), axis=0, return_index=True, return_inverse=True)
                q = Piece(*thinned(p.verts[first], same.ravel()[p.tris], max(6, int(len(p.tris) * keep))), 0, smooth=True)
                tree = KDTree(len(p.verts))
                for k, v in enumerate(p.verts):
                    tree.insert(v, k)
                tree.balance()
                q.color = p.color[[tree.find(v)[1] for v in q.verts]]
            if color is not None:
                light = q.color @ (0.2126, 0.7152, 0.0722)
                full = np.quantile(p.color @ (0.2126, 0.7152, 0.0722), 0.9) if usual is None else srgb(usual) @ (0.2126, 0.7152, 0.0722)
                q.color = np.clip(light / full, 0.25, 1.15)[:, None] * srgb(color)
            out.append(q)
        return out


def gown(color, border, cols=20, rows=(0, 0.25, 0.93), stripe=None, seed=0, hem=0.05):
    """The Persian robe from the belt down, in long pleats that open toward the hem"""
    def f(u, v):
        a = u * 2 * math.pi
        spread = np.interp(v, [0, 0.12, 0.4, 1], [0, 0.35, 0.62, 1])
        pleat = np.cos(u * cols * math.pi) * (0.003 + 0.024 * v) * (0.7 + 0.6 * noise(np.stack([np.sin(a), np.cos(a), 0 * a], axis=-1), 0.5, seed))
        x = np.sin(a) * (0.163 + 0.115 * spread + pleat)
        z = 0.03 + np.cos(a) * (0.135 + 0.085 * spread + pleat)
        return np.stack([x, 1.0 * (1 - v) + (hem + 0.02 * np.cos(a * 3 + seed)) * v, z], axis=-1)

    s = 0.045
    edges, dyes = ([-s, s, 1 - s], [stripe, color]) if stripe else ([-0.5, 0.5], [color])
    out = []
    for a, b, c in zip(edges[:-1], edges[1:], dyes):
        n = max(1, round((b - a) * cols))
        out += hang(f, [a, b], n, rows, c, seed, 0, mottle=0.3, size=0.4, dirt=0.35, up=0.12)
        out += hang(f, [a, b], n, [rows[-1], 1], border, seed, 0, mottle=0.2, dirt=0.4, up=0.1)
    return out


def sleeve(elbow, wrist, color, border, drop=0.3, rings=4, sides=8):
    """The wide sleeve of the robe, hanging open under the forearm"""
    elbow, wrist = np.asarray(elbow, dtype=np.float64), np.asarray(wrist, dtype=np.float64)
    way = (wrist - elbow) / np.linalg.norm(wrist - elbow)
    side = np.cross(way, (0, 1, 0))
    side /= np.linalg.norm(side)
    down = np.cross(way, side)
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)[:, None]
    skin = []
    for t in np.linspace(0, 1, rings):
        fall = 0.1 + (drop - 0.1) * np.sin(min(1, t * 1.25) * math.pi / 2)
        c, s = np.cos(a), np.sin(a)
        skin.append(elbow + (wrist - elbow) * (t * 0.93) + side * c * (0.062 - 0.012 * t) * np.where(s > 0, 1 - 0.3 * s, 1) + down * np.where(s > 0, np.abs(s) ** 0.45 * fall, s * 0.056) - way * np.where(s > 0, s, 0) * 0.09 * t)
    p = loft(skin, color, smooth=True)
    last = np.arange(len(p.verts)) >= (rings - 1) * sides
    tint(p, border, last * 0.75)
    p.color[-1] = srgb(SHADOW) * 0.6
    p.verts[-1] -= way * 0.06
    return p.shade(lambda v: 0.8 + 0.35 * noise(v, 0.12, 2))


RIGHT, LEFT = ((-0.265, 1.1, 0.02), (-0.345, 1.15, 0.28)), ((0.215, 1.12, 0.05), (-0.09, 1.11, 0.245))
GRIP, ALONG = np.array([-0.372, 1.17, 0.362]), np.array([0.0, 1.0, 0.05])  # where the right hand holds, and which way


def common_man(far, robe, border, seed):
    """What a servant and a guard share: the man himself, his robe and its sleeves"""
    f = Figure(far)
    keep = lambda near, away: away if far else near  # noqa: E731
    out = f.take("head", keep(0.62, 0.4)) + f.take("beard", keep(0.34, 0.6)) + f.take("shoes", keep(0.3, 0.45)) + f.take("mouth")
    out += f.take("right hand", keep(0.3, 0.3)) + f.take("left hand", keep(0.28, 0.3))
    out += [folded(p) for p in f.take("robe", keep(0.33, 0.46), robe)]
    if far:
        return f, out + gown(robe, border, 6, (0, 0.9), seed=seed)
    return f, out + gown(robe, border, seed=seed) + [sleeve(*RIGHT, robe, border, 0.25, 3, 6), sleeve(*LEFT, robe, border, 0.23, 3, 6)]


def folded(p):
    """The creases of a robe drawn in at the belt"""
    return p.shade(lambda v: 0.76 + 0.44 * noise(v * (1, 0.3, 1), 0.055, 3))


def servant(far, robe, border, cap, seed=0):
    """A man of the household: robe, belt and a soft cap drawn round the chin"""
    f, out = common_man(far, robe, border, seed)
    for p in f.take("hair", 0.5 if far else 0.32, cap):  # its crown stands off the head
        p.verts = p.verts + (p.verts - (0, 1.6, 0.03)) * (0.06, 0.16, 0.08) * (p.verts[:, 1:2] > 1.6)
        out.append(p)
    return out if far else out + f.take("belt", 0.5, border)


def guard(far, robe, border, seed=0):
    """One of the thousand with the silver pomegranates, his spear's butt on the floor"""
    f, out = common_man(far, robe, border, seed)
    out += f.take("hair", 0.4 if far else 0.3) + f.take("fillet", 0.5) + f.take("quiver", 0.7 if far else 1)
    out += [p.move(0, -0.4, -0.02) for p in f.take("spear", 0.4)]
    return out if far else out + f.take("bowcase") + f.take("belt", 0.5)


def xerxes(far):
    """The king on his feet: purple with the white stripe down it, the tall upright tiara no one
    else might wear, a long squared beard, and his staff"""
    f = Figure(far)
    keep = lambda near, away: away if far else near  # noqa: E731
    dye, border = 0x4A2933, 0x7F6338
    out = f.take("head", keep(1, 0.6)) + f.take("beard", keep(0.5, 0.6)) + f.take("shoes", 0.45, 0x7A5E38) + f.take("mouth") + f.take("hair", keep(0.4, 0.5))
    out += f.take("right hand", keep(0.45, 0.4)) + f.take("left hand", keep(0.45, 0.4))
    robe = [folded(p) for p in f.take("robe", keep(0.9, 0.6), dye)]
    out += robe + (gown(dye, border, 10, (0, 0.9), WHITE, 5) if far else gown(dye, border, 36, (0, 0.1, 0.3, 0.6, 0.92), WHITE, 5))
    # the tiara: stiff felt, a little wider at the top, over the diadem
    sides = 5 if far else 12

    def drum(profile, color):
        a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
        return loft([np.stack([np.sin(a) * r, h + np.cos(a) * 0.012, 0.042 + np.cos(a) * r * 1.13], axis=1) for r, h in profile], color)

    if far:
        out.append(drum([(0.1, 1.65), (0.106, 1.88)], 0x857152))
    else:
        out.append(drum([(0.095, 1.7), (0.095, 1.74), (0.099, 1.8), (0.104, 1.885), (0.094, 1.897)], 0x8C7550))
        out += [drum([(0.093, 1.648), (0.1, 1.655), (0.1, 1.668), (0.096, 1.672)], WHITE), drum([(0.094, 1.67), (0.098, 1.674), (0.098, 1.702), (0.094, 1.705)], PLUM)]
    beard = [(1.56, 0.066, 0.095, 0.05), (1.51, 0.078, 0.118, 0.05), (1.475, 0.071, 0.136, 0.04), (1.44, 0.074, 0.146, 0.038), (1.405, 0.067, 0.155, 0.031), (1.37, 0.07, 0.16, 0.029), (1.335, 0.062, 0.166, 0.02)]
    b = np.linspace(0, 2 * math.pi, 4 if far else 8, endpoint=False)
    curls = loft([np.stack([np.sin(b) * w, np.full(len(b), h), z + np.cos(b) * d], axis=1) for h, w, z, d in (beard[::3] if far else beard)][::-1], 0x2A1E17)
    out.append(curls.shade(lambda v: 0.7 + 0.9 * noise(v, 0.03, 4)))
    if far:
        return out + [tube([(-0.372, 0, 0.3), (-0.372, 1.85, 0.395)], 0.02, GILT, 3, caps=False)]
    out.append(lathe([(0.02, -0.07), (0.06, -0.045), (0.075, 0.0), (0.055, 0.05), (0.01, 0.07)], 0x1B1410, 7).move(0, 1.52, -0.085))  # the hair rolled at the neck
    out += [folded(p) for p in (sleeve(*RIGHT, dye, border, 0.34, 5, 8), sleeve(*LEFT, dye, border, 0.32, 5, 8))] + f.take("belt", 1, border)
    # the white stripe goes on up the breast, laid on the robe where it is
    skin, grid = BVHTree.FromPolygons(robe[0].verts.tolist(), robe[0].tris.tolist()), []
    for y in np.linspace(1.42, 0.985, 8):
        hits = [skin.ray_cast((x, y, 0.2), (0, 0, -1))[0] for x in (-0.042, 0, 0.042)]
        grid.append([(x, y, (hit[2] if hit else 0.12) + 0.013) for x, hit in zip((-0.042, 0, 0.042), hits)])
    out.append(weather(sheet(grid, WHITE), 6, dirt=0))
    # a torque, and the staff
    out.append(tube([(math.sin(t) * 0.083, 1.462 - 0.03 * math.cos(t), 0.03 + math.cos(t) * 0.098) for t in np.linspace(0.35, 2 * math.pi - 0.35, 8)], 0.008, GILT, 3))
    staff = turned([(0.013, 0), (0.013, 1.72), (0.026, 1.76), (0.03, 1.79), (0.012, 1.85)], GILT, 6)
    return out + [staff.turn(x=0.05).move(-0.372, 0.0, 0.302)]


def parasol(foot, top, far):
    """The king's sunshade on its long pole, from the bearer's hands to over the king"""
    foot, top = np.asarray(foot, dtype=np.float64), np.asarray(top, dtype=np.float64)
    gores = 6 if far else 12
    a = np.linspace(0, 2 * math.pi, gores + 1)
    grid = [np.stack([np.sin(a) * r, np.full(len(a), h), np.cos(a) * r], axis=1) for r, h in (((0.0, 0.0), (0.68, -0.26)) if far else ((0.0, 0.0), (0.22, -0.035), (0.48, -0.13), (0.68, -0.26)))]
    shade = weather(sheet(np.array(grid), PLUM), 9, dirt=0)
    if not far:
        ribs = np.arange(len(shade.verts)) % (gores + 1) % 2
        shade.verts[:, 1] += 0.02 * ribs * np.hypot(shade.verts[:, 0], shade.verts[:, 2]) / 0.68
        shade.shade(lambda v: 0.85 + 0.25 * ribs)
    out = [shade] + valance(grid[-1], [(0, 0.05, DULL)] if far else [(0, 0.045, DULL)], 440, None if far else (0.045, 0.115, 0x6E5636, 3))
    for p in out:
        p.move(*top)
    way = (top - foot) / np.linalg.norm(top - foot)
    out.append(tube([foot, top + way * 0.02], 0.018, OAK if far else 0x7A5A34, 3 if far else 6, caps=not far))
    return out if far else out + [turned([(0.02, 0), (0.045, 0.05), (0.02, 0.09), (0.006, 0.16)], GILT, 6).move(*top)]


def court(far):
    """The people round the throne of `dais`, to stand on the same spot"""
    out = []

    def stand(pieces, x, z, heading=0.0, size=1.0, mirror=False):
        for p in pieces:
            if mirror:
                p.scale(-1, 1, 1)
                p.tris = p.tris[:, ::-1]
            out.append(p.scale(size).turn(y=heading).move(x, FLOOR + 0.046, z))

    def placed(p, x, z, heading, size):
        return Piece([p], [], 0).scale(size).turn(y=heading).move(x, FLOOR + 0.046, z).verts[0]

    stand(xerxes(far), 0.05, 1.2, 0.0, 1.05)
    stand(servant(far, 0x756A54, PLUM, 0x6B5A44, 3), 0.66, 0.4, -0.12, 0.98)
    grip, over = placed(GRIP, 0.66, 0.4, -0.12, 0.98), np.array([0.06, FLOOR + 2.62, 1.13])
    out.extend(parasol(grip - (over - grip) * 0.42, over, far))
    fan = servant(far, 0x55524E, DULL, 0x5A4A3A, 5)
    towel = servant(far, 0x66453A, 0x4A4038, 0x7C6C54, 8)
    if not far:
        # a whisk to keep the flies off the king, and a cloth over the other's arm
        lash = [GRIP + np.array(q) for q in ((0, 0.3, 0.02), (0, 0.42, 0.05), (0, 0.5, 0.14), (0, 0.46, 0.25), (0, 0.34, 0.31))]
        fan += [tube([GRIP - ALONG * 0.1, GRIP + ALONG * 0.3], 0.011, GILT, 5), tube(lash, [0.014, 0.03, 0.036, 0.028, 0.008], 0x8E8268, 5)]
        v, u = np.meshgrid([0, 0.12, 0.2, 0.6, 1], [0, 0.34, 0.67, 1], indexing="ij")
        fall = np.stack([-0.0 + 0.13 * u, 1.175 - 0.4 * np.maximum(v - 0.14, 0), 0.24 - 0.13 * u + 0.055 * np.clip(v * 8 - 0.6, 0, 1) + 0.012 * np.sin(u * 9 + 1) * v], axis=-1)
        towel += [weather(sheet(fall, 0x9A907A), 5, dirt=0)]
        jug = turned([(0.03, 0), (0.06, 0.05), (0.066, 0.1), (0.03, 0.16), (0.022, 0.2), (0.035, 0.23)], BRONZE, 7)
        towel += [jug.move(-0.372, 0.93, 0.37), tube([(-0.372, 1.15, 0.33), (-0.372, 1.17, 0.4), (-0.372, 1.05, 0.44)], 0.01, BRONZE, 4)]
    stand(fan, 1.12, -0.95, -0.2, 0.99)
    stand(towel, -1.12, -0.95, 0.2, 0.97, mirror=True)
    for k, (x, z, turn, size) in enumerate(((-2.5, 2.0, -0.25, 1.03), (2.55, 1.95, 0.25, 1.0), (-2.5, -1.9, -0.5, 1.01), (2.55, -1.95, 0.5, 1.04))):
        stand(guard(far, (0x8E7850, 0x867049, 0x937E58, 0x8A7450)[k], (PLUM, 0x5A3140, PLUM, 0x43303E)[k], k), x, z, turn, size)
    return out, 0.3


# the near models are darker by their folds and seams, which the far ones leave out
FAR_TONE = {"tent1": 0.88, "tent2": 0.82, "tent3": 1.28, "awning": 0.74, "screen": 0.88, "standard": 0.96, "dais": 0.86, "court": 0.88}


def sewn(build):
    """A builder whose pieces have lost the slivers and stray points where cloth gathers to a tip"""
    def made(far):
        pieces = build(far)
        pieces, reach = pieces if isinstance(pieces, tuple) else (pieces, None)
        for p in pieces:
            a, b, c = (p.verts[p.tris[:, k]] for k in range(3))
            p.tris = p.tris[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-7]
            used, tris = np.unique(p.tris, return_inverse=True)
            p.verts, p.color, p.tris = p.verts[used], p.color[used] * (FAR_TONE.get(build.__name__, 1) if far else 1), tris.reshape(-1, 3)
        return pieces if reach is None else (pieces, reach)

    return made


MODELS = {f.__name__: sewn(f) for f in (tent1, tent2, tent3, awning, screen, standard, pavilion, dais, court)}
