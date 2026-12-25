"""What lies about a camp: arms put by, jars, sacks, firewood, a cooking pot, a trough
and a picket line for the horses; and the houses of the village that fed the Greeks."""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from common.dress import srgb

from .kit import BRONZE, GREY_WOOD, IRON, OAK, PINE, PITCH, ROPE, WICKER
from .kit import Piece, body, box, lathe, loft, noise, pole, sheet, tube

SOIL, STRAW, BARLEY, CRUST = 0x7D684A, 0x9C8954, 0xA38A55, 0x7A5C3E
WEATHERED, STAVES, STILL_WATER = 0x65543E, 0x7D694C, 0x302F27
PLASTER, MUDBRICK, RUBBLE, TILE, BOARD = 0xA09580, 0x856D4E, 0x877C69, 0x876549, 0x6B5A45


# ---------- helpers ----------
def unit(v):
    v = np.asarray(v, dtype=np.float64)
    return v / max(np.linalg.norm(v), 1e-9)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mixed(piece, color, where):
    """Some of its paint gone over to another colour: where(verts) in 0..1"""
    w = np.clip(np.asarray(where(piece.verts), dtype=np.float64), 0, 1)[:, None]
    piece.color = piece.color * (1 - w) + srgb(color) * w
    return piece


def worn(piece, seed=0, size=0.2, much=0.3, dirt=0.3, high=0.45):
    """Mottled all over, and dusty below: call it once the thing stands where it stands"""
    piece.shade(lambda v: 1 - much + 2 * much * noise(v, size, seed))
    return mixed(piece, SOIL, lambda v: dirt * np.clip(1 - v[:, 1] / high, 0, 1) * (0.5 + noise(v, size * 0.7, seed + 5)))


def put(pieces, x=0.0, y=0.0, z=0.0, turn=(0, 0, 0)):
    for p in pieces:
        p.turn(*turn).move(x, y, z)
    return pieces


def aim(pieces, foot, top, spin=0.0):
    """Things made standing at the origin, set with that point at `foot` and their y toward `top`"""
    w = unit(np.subtract(top, foot))
    s = unit(np.cross(w, (0, 0, 1) if abs(w[2]) < 0.9 else (1, 0, 0)))
    m = np.stack([s, w, np.cross(s, w)])
    for p in pieces:
        p.verts = p.turn(y=spin).verts @ m + np.asarray(foot, dtype=np.float64)
    return pieces


def mosaic(quads, colors):
    """Four-cornered faces, anticlockwise from outside, each with a colour (or four) of its own"""
    q = np.asarray(quads, dtype=np.float64).reshape(-1, 4, 3)
    c = np.array([np.broadcast_to(np.asarray(k, dtype=np.float64), (4, 3)) for k in colors])
    i = np.arange(len(q))[:, None] * 4
    return Piece(q.reshape(-1, 3), np.concatenate([i + (0, 1, 2), i + (0, 2, 3)]), c.reshape(-1, 3))


def faces(piece, *keep):
    """Only some sides of a box: 0 under, 1 top, 2 back, 3 right, 4 front, 5 left"""
    piece.tris = np.concatenate([piece.tris[2 * i : 2 * i + 2] for i in keep])
    return piece


def seen(pieces):
    """Leaves out what no one can see: the sides that things in a heap turn to each other"""
    verts, tris, base = [], [], 0
    for p in pieces:
        v = p.verts[p.tris]
        p.tris = p.tris[np.linalg.norm(np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]), axis=1) > 1e-9]
        verts.append(p.verts), tris.append(p.tris + base)
        base += len(p.verts)
    tree = BVHTree.FromPolygons(np.concatenate(verts).tolist(), np.concatenate(tris).tolist(), epsilon=0.0)
    k = np.arange(48) + 0.5
    up, a = k / 48 * 1.02 - 0.02, k * math.pi * (3 - math.sqrt(5))
    flat = np.sqrt(1 - up * up)
    ways = [Vector(d) for d in np.stack([flat * np.cos(a), up, flat * np.sin(a)], axis=1)]
    out = []
    for p in pieces:
        keep = []
        for t in p.tris:
            v = p.verts[t]
            n = unit(np.cross(v[1] - v[0], v[2] - v[0]))
            if v[:, 1].max() < 0.03 and n[1] < -0.5:
                keep.append(False)
                continue
            spots = [Vector(w @ v + n * s) for w in ((0.34, 0.33, 0.33), (0.86, 0.07, 0.07), (0.07, 0.86, 0.07), (0.07, 0.07, 0.86)) for s in (0.004, -0.004)]
            keep.append(any(tree.ray_cast(s, d)[0] is None for s in spots for d in ways))
        p.tris = p.tris[np.array(keep, dtype=bool)]
        if len(p.tris):
            used, p.tris = np.unique(p.tris, return_inverse=True)
            p.tris = p.tris.reshape(-1, 3)
            p.verts, p.color = p.verts[used], p.color[used]
            out.append(p)
    return out


def tidy(build):
    def built(far):
        pieces, reach = build(far)
        return seen(pieces), reach

    return built


# ---------- arms ----------
def spear(length=2.4, far=False, butt=BRONZE):
    """Ash shaft, a leaf of iron and a spike at the foot, along y from its foot"""
    if far:
        return [pole((0, 0, 0), (0, length, 0), 0.02, OAK, 3, 0.012)]
    shaft = tube([(0, 0.2, 0), (0, length - 0.27, 0)], [0.0155, 0.0125], OAK, 5, caps=False)
    leaf = tube([(0, length - 0.29, 0), (0, length - 0.18, 0), (0, length, 0)], [0.013, 0.027, 0.0], IRON, 4, caps=False)
    leaf.verts[:, 2] *= 0.42
    spike = tube([(0, 0, 0), (0, 0.22, 0)], [0.0, 0.017], butt, 4, caps=False)
    return [shaft.shade(lambda v: 0.75 + 0.5 * noise(v, 0.3, 3)), leaf.shade(lambda v: 0.85 + 0.6 * step(length - 0.2, length, v[:, 1])), spike]


def aspis(face, seed, inside=False, far=False):
    """A round shield lying on its back, y through its middle: a shallow bowl with a flat rim"""
    if far:
        s = lathe([(0.45, 0.0), (0.38, 0.04), (0.0, 0.115)], BRONZE if face is None else face, 8)
        s.tris = s.tris[: 8 * 4]
        return [s.shade(lambda v: 0.62 + 0.2 * noise(v, 0.3, seed))]
    n = 18
    if not inside:
        s = lathe([(0.0, -0.004), (0.45, -0.006), (0.45, -0.006), (0.402, 0.012), (0.402, 0.012), (0.375, 0.05), (0.235, 0.098), (0.0, 0.118)], BRONZE, n)
        s.color[2 * n : 3 * n] *= 1.35
        if face is not None:
            s.color[4 * n :] = srgb(face)
            s.color[4 * n : 5 * n] *= 0.6
        s.color[: 2 * n] = srgb(OAK) * 0.6
        # hammered bronze takes the sky unevenly
        s.shade(lambda v: 0.44 + 0.34 * noise(v, 0.16, seed) + (0.55 if face is None else 0.15) * np.cos(np.arctan2(v[:, 0], v[:, 2]) + seed) ** 4)
        # brown where it has not been rubbed, and the paint gone where it has
        mixed(s, 0x4A3826 if face is None else 0x7A6448, lambda v: 0.6 * step(0.55, 0.95, noise(v, 0.19, seed + 2)))
        return [s]
    bowl = lathe([(0.0, 0.0), (0.24, 0.02), (0.372, 0.068), (0.402, 0.108), (0.402, 0.108), (0.45, 0.12), (0.45, 0.12), (0.39, 0.06), (0.0, -0.012)], PINE, n)
    # turned over: its hollow is up, so the winding goes the other way
    bowl.tris = bowl.tris[:, ::-1]
    bowl.color[4 * n : 6 * n] = srgb(BRONZE)
    bowl.color[6 * n :] = srgb(BRONZE) * 0.8
    planks = np.floor((bowl.verts[: 4 * n, 0] + 0.45) / 0.18).astype(int)
    bowl.color[: 4 * n] *= np.array([0.85, 1.05, 0.92, 1.1, 0.9, 1.0])[planks][:, None]
    bowl.shade(lambda v: 0.75 + 0.5 * noise(v, 0.14, seed))
    band = tube([(-0.24, 0.03, 0), (-0.07, 0.05, 0), (0, 0.125, 0), (0.07, 0.05, 0), (0.24, 0.03, 0)], [0.035, 0.04, 0.05, 0.04, 0.035], BRONZE, 4, caps=False)
    band.verts[:, 1] = band.verts[:, 1] * 0.75 + 0.25 * np.repeat([0.03, 0.05, 0.125, 0.05, 0.03], 4)
    grip = tube([(0.36, 0.07, -0.09), (0.33, 0.1, 0.0), (0.36, 0.07, 0.09)], 0.009, 0x4A3226, 3, caps=False)
    return [bowl, band, grip]


def leaning(pieces, angle, foot, back, half=0.45):
    """A round thing set on its edge: which way it faces, how far out it stands, how far it leans back"""
    out = np.array([math.sin(angle), 0, math.cos(angle)])
    up = np.array([0, math.cos(back), 0]) - out * math.sin(back)
    face = out * math.cos(back) + np.array([0, math.sin(back), 0])
    middle = out * foot + up * (half - 0.015)
    return aim(pieces, middle, middle + face)


HEIGHTS = [0.0, 0.05, 0.13, 0.19, 0.25, 0.285, 0.302]
HALF_WIDE = [0.088, 0.086, 0.094, 0.1, 0.085, 0.05, 0.0]
FRONT = [0.125, 0.118, 0.118, 0.125, 0.1, 0.055, 0.0]
NAPE = [0.15, 0.128, 0.12, 0.128, 0.112, 0.065, 0.0]


def helmet(seed, crest=None, far=False):
    """A Corinthian helmet of beaten bronze standing on its cheeks: eyes, nose guard, the slit between"""
    if far:
        return [lathe([(0.095, 0.0), (0.105, 0.17), (0.0, 0.3)], BRONZE, 5).scale(0.95, 1, 1.25).shade(lambda v: np.full(len(v), 0.8))]

    def at(deg, y, out=0.0):
        a = np.radians(deg)
        w, f, b = (np.interp(y, HEIGHTS, k) + out for k in (HALF_WIDE, FRONT, NAPE))
        return np.array([w * math.sin(a), y, (f if abs(deg) < 90 else b) * math.cos(a)])

    around = [0, 9, 25, 44, 72, 105, 140, 180, 220, 255, 288, 316, 335, 351]
    brow = [0.17, 0.176, 0.19, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.19, 0.176]
    signed = [a - 360 if a > 180 else a for a in around]
    dome = [[at(a, y, 0.006) for a, y in zip(signed, brow)]] + [[at(a, y) for a in signed] for y in (0.25, 0.285, 0.302)]
    shell = [loft(dome, BRONZE, caps=False)]
    hem = {44: 0.012, 72: 0.045, 105: 0.05, 140: 0.03, 180: 0.02}
    for side in (1, -1):
        cols = [44, 72, 105, 140, 180]
        grid = [[at(side * a, 0.17) for a in cols], [at(side * a, 0.1) for a in cols], [at(side * a, hem[a], 0.004 + 0.016 * (a > 100)) for a in cols]]
        cheek = [[at(side * a, y) for a, y in zip((11, 25, 44), k)] for k in ((0.128, 0.138, 0.17), (0.07, 0.075, 0.1), (0.0, 0.004, 0.012))]
        for g in (grid, cheek):
            shell.append(sheet(np.array(g)[:, :: side], BRONZE))
    nose = [[at(a, 0.176, 0.004) for a in (-9, 0, 9)], [at(-5, 0.105, 0.012), at(0, 0.1, 0.022), at(5, 0.105, 0.012)]]
    shell.append(sheet(nose, BRONZE))
    for p in shell:
        p.shade(lambda v: 0.55 + 0.42 * noise(v, 0.07, seed) + 0.25 * step(0.17, 0.3, v[:, 1]))
        mixed(p, 0x4E5A48, lambda v: 0.4 * step(0.6, 0.95, noise(v, 0.06, seed + 4)))
    dark = lathe([(0.075, 0.01), (0.088, 0.17), (0.05, 0.27)], 0x0D0B0A, 7, smooth=True).scale(1, 1, 1.22)
    dark.tris = dark.tris[: 7 * 4]
    out = shell + [dark]
    if crest is not None:
        arc = [(0.10, 0.262, 0.05), (0.03, 0.302, 0.085), (-0.06, 0.29, 0.095), (-0.135, 0.2, 0.085), (-0.17, 0.08, 0.05)]
        rings = []
        for z, y, tall in arc:
            o = unit((0, y - 0.17, z)) if z > -0.13 else unit((0, 0.25, -1))
            foot = np.array([0, y, z])
            rings.append([foot + (-0.013, 0, 0), foot + (0.013, 0, 0), foot + o * tall + (0.017, 0, 0), foot + o * tall + (-0.017, 0, 0)])
        hair = loft(np.array(rings)[:, ::-1], crest, smooth=False)
        out.append(hair.shade(lambda v: 0.6 + 0.8 * noise(v * (1, 1, 2.0), 0.03, seed)))
    return out


def greek_arms(far):
    rng = np.random.default_rng(480)
    out = []
    n = 5 if far else 8
    for i in range(n):
        a = i / n * 2 * math.pi + rng.uniform(-0.2, 0.2)
        r, turn = rng.uniform(0.56, 0.7), rng.uniform(0.09, 0.2)
        foot = np.array([math.sin(a) * r, -0.06, math.cos(a) * r])
        # each passes the middle on the same side of its neighbour, which is what holds them up
        knot = np.array([math.cos(a) * 0.05, 1.78 + rng.uniform(-0.08, 0.08), -math.sin(a) * 0.05]) + (0.03, 0, -0.02)
        out += aim(spear(2.42 + rng.uniform(-0.08, 0.1), far), foot, knot, turn * 9)
    shields = [(0.1, 0.93, 0.55, None), (1.42, 0.9, 0.5, 0x6A3122), (2.75, 0.94, 0.56, None), (3.95, 0.9, 0.5, 0x453A30)]
    for k, (a, foot, back, face) in enumerate(shields):
        out += leaning(aspis(face, 3 + k * 5, far=far), a, foot, back)
    # the fifth leans the other way about, its wooden bowl to the view
    out += leaning(aspis(None, 21, inside=not far, far=far) if not far else [lathe([(0.0, 0.02), (0.45, 0.06)], PINE, 8)], 5.2, 0.98, 0.5)
    out += put(helmet(2, None, far), 0.62, -0.01, 1.03, (0, 0.5, 0))
    out += put(helmet(7, None if far else 0x4A2A22, far), -0.35, -0.01, 1.16, (0, -0.35, 0))
    for p in out:
        mixed(p, SOIL, lambda v: 0.45 * np.clip(1 - v[:, 1] / 0.22, 0, 1))
    return out, 0.35


def spara(seed, far=False):
    """A Persian's tall shield of rods laced through wet hide, standing on y = 0 and facing +z"""
    wide, tall = 0.4, 1.5
    bend = lambda x, y: -0.055 * (x / wide) ** 2 + 0.03 * math.sin(y * 2.1 + seed)  # noqa: E731
    if far:
        cuts = [0.0, 0.14, 0.28, 0.61, 0.75, 1.08, 1.22, tall]
        rows = [[(x, y, bend(x, y)) for x, y in ((-wide, y0), (wide, y0), (wide, y1), (-wide, y1))] for y0, y1 in zip(cuts, cuts[1:])]
        return [mosaic(rows, [srgb((0x755F3E, 0x49301F)[k % 2]) for k in range(7)])]
    rods, quads, colors = 12, [], []
    rng = np.random.default_rng(seed)
    w = 2 * wide / rods
    rod, hide = srgb(0x86714A), srgb(0x49301F)
    # the lacing steps on from rod to rod, which draws the zigzag seen on the vases
    zag = lambda i: 0.15 * abs((i / 3) % 2 - 1)  # noqa: E731
    ends = rng.uniform(-0.035, 0.035, rods)
    for i in range(rods):
        x0, x1 = -wide + i * w, -wide + (i + 1) * w
        z0, z1 = (0.0, 0.02) if i % 2 == 0 else (0.02, 0.0)
        cuts = [0.0] + [y for k in range(3) for y in (0.07 + 0.47 * k, 0.21 + 0.47 * k)] + [tall + ends[i]]
        tone = rng.uniform(0.72, 1.18)
        for k, (y0, y1) in enumerate(zip(cuts, cuts[1:])):
            a0, a1 = (0, 0) if k == 0 else (zag(i), zag(i + 1))
            b0, b1 = (0, 0) if k == len(cuts) - 2 else (zag(i), zag(i + 1))
            q = [(x0, y0 + a0, z0), (x1, y0 + a1, z1), (x1, y1 + b1, z1), (x0, y1 + b0, z0)]
            quads.append([(x, y, bend(x, y) + z) for x, y, z in q])
            c = (hide * rng.uniform(0.8, 1.25) if k % 2 else rod * tone * rng.uniform(0.9, 1.1)) * np.array([[0.7], [1.1], [1.1], [0.7]])
            colors.append(c if i % 2 == 0 else c[[1, 0, 3, 2]])
    edge = [(-wide, 0.0), (wide, 0.0), (wide, tall - 0.05), (0, tall - 0.03), (-wide, tall - 0.05), (-wide, 0.0)]
    rim = tube([(x, y, bend(x, y) + 0.004) for x, y in edge], 0.022, 0x4A3226, 3, caps=False)
    return [mosaic(quads, colors), rim.shade(lambda v: 0.7 + 0.6 * noise(v, 0.12, seed))]


def bow_case(seed, far=False):
    """Bow and arrows in one hanging case of hide, its mouth at y = 0"""
    if far:
        return [loft([[(x * w, y, z * 0.04) for x, z in ((0, 1), (1, 0), (0, -1), (-1, 0))] for y, w in ((-0.7, 0.05), (0.02, 0.14))], 0x523A28, smooth=False)]
    outline = [(-0.72, 0.045, 0.02, 0.07), (-0.6, 0.082, 0.034, 0.055), (-0.24, 0.1, 0.045, 0.015), (-0.17, 0.112, 0.045, 0.01), (-0.17, 0.114, 0.047, 0.01), (0.0, 0.15, 0.04, 0.0)]
    six = [(math.sin(a), math.cos(a)) for a in np.linspace(0, 2 * math.pi, 6, endpoint=False) + math.pi / 6]
    case = loft([[(c + x * w, y, z * d) for x, z in six] for y, w, d, c in outline], 0x553E2A)
    case.color[24:36] = srgb(0x4E2A1F)
    case.color[-1] = srgb(PITCH)
    case.shade(lambda v: 0.62 + 0.7 * noise(v, 0.09, seed))
    bow = tube([(-0.1, -0.05, 0), (-0.13, 0.14, 0), (-0.09, 0.28, 0), (0.0, 0.3, 0)], [0.018, 0.015, 0.011, 0.007], OAK, 3, caps=False)
    rng = np.random.default_rng(seed)
    quads, colors = [], []
    for k in range(6):
        x, z, lean, top = 0.0 + 0.021 * k, rng.uniform(-0.02, 0.02), rng.uniform(-0.03, 0.04), rng.uniform(0.09, 0.15)
        d = np.array([math.cos(k * 1.3), 0, math.sin(k * 1.3)]) * 0.014
        foot, tip = np.array([x, -0.02, z]), np.array([x + lean, top, z])
        quads.append([foot - d * 0.4, foot + d * 0.4, tip + d, tip - d])
        c = srgb([0x8E8672, 0x6B5B49, 0x7A6B57][k % 3])
        colors.append(np.stack([c * 0.5, c * 0.5, c, c]))
    strap = tube([(-0.12, -0.04, 0.02), (0.0, 0.32, 0.05), (0.13, -0.04, 0.02)], 0.008, 0x4A3226, 3, caps=False)
    return [case, bow, mosaic(quads, colors), strap]


def persian_arms(far):
    rng = np.random.default_rng(479)
    out = []
    for i in range(4):
        x, back, yaw = -1.62 + i * 0.87 + rng.uniform(-0.05, 0.05), rng.uniform(0.17, 0.32), rng.uniform(-0.2, 0.2)
        out += put(spara(11 + i, far), x, -0.03, 0.1 + 0.07 * (i % 2), (-back, yaw, 0))
        if not far:
            out.append(pole((x + 0.05, -0.05, -0.95 + rng.uniform(-0.1, 0.1)), (x - 0.03, 1.12, -0.2), 0.017, OAK, 4))
    spears = [(-1.2, -0.36, 0.05), (-0.36, -0.42, -0.06), (0.5, -0.4, 0.05), (1.22, -0.3, 0.1)]
    for x, z, lean in spears[:: 2 if far else 1]:
        out += aim(spear(2.15, far, 0x8E8C84), (x, -0.12, z), (x + lean, 2.0, z + 0.03 + lean * 0.6), x)
    # the stand: a pole on two forked sticks
    sides = 3 if far else 5
    a, b = (1.45, 1.26, -0.05), (2.25, 1.29, 0.2)
    out.append(tube([a, b], [0.021, 0.017], OAK, sides, caps=not far))
    for q, tilt in ((a, 0.06), (b, -0.05)):
        x, y, z = q[0] + (0.09 if q is a else -0.09), q[1], q[2]
        out.append(tube([(x + tilt, -0.08, z + tilt), (x, y - 0.12, z), (x - tilt * 0.4, y + 0.1, z + 0.05)], [0.026, 0.02, 0.014], OAK, sides, caps=False))
        if not far:
            out.append(tube([(x, y - 0.13, z), (x + tilt * 0.3, y + 0.08, z - 0.055)], [0.016, 0.012], OAK, 3, caps=False))
    for k, t in enumerate((0.33, 0.7)):
        x, y, z = (a[j] * (1 - t) + b[j] * t for j in range(3))
        out += put(bow_case(5 + k, far), x, y - 0.31, z + 0.03, (0.05, -0.3 + 0.25 * k, 0.09 - 0.14 * k))
    for p in out:
        worn(p, 9, 0.17, 0.13, 0.55, 0.4)
    return out, 0.4


# ---------- stores ----------
JAR = [(0.032, 0.0), (0.135, 0.24), (0.212, 0.5), (0.19, 0.68), (0.075, 0.8), (0.06, 0.92), (0.088, 0.965), (0.088, 0.965), (0.0, 0.88)]


def amphora(tall, color, seed, fat=1.0, sunk=False, sides=8, handles=True):
    """A transport jar with a pointed foot; `sunk`: only what shows above the sand it is set in"""
    profile = [(r * tall * (fat if 0.1 < h < 0.75 else 1), h * tall) for r, h in (JAR[1:] if sunk else JAR)]
    jar = lathe(profile, color, sides)
    # no lid on the mouth, and none under the ground
    jar.tris = jar.tris[: (len(profile) - 1) * sides * 2]
    n = (len(profile) - 1) * sides
    out = [jar]
    if handles:
        for s in (1, -1):
            h = tube([(s * 0.165 * fat, 0.71, 0), (s * 0.158, 0.85, 0), (s * 0.115, 0.935, 0), (s * 0.052, 0.905, 0)], [0.028, 0.024, 0.022, 0.024], color, 3, caps=False).scale(tall)
            out.append(h)
    for p in out:
        p.shade(lambda v: 0.72 + 0.4 * noise(v, tall * 0.3, seed) + 0.16 * noise(v * (1, 3, 1), 0.06, seed + 1))
        mixed(p, 0xA08E70, lambda v: 0.4 * step(0.5, 0.95, noise(v, tall * 0.23, seed + 2)))
    # it is dark inside from the lip on
    jar.color[n - sides : n] *= 0.35
    jar.color[n:] = srgb(PITCH)
    if seed % 3 == 0:
        mixed(jar, 0x5A3024, lambda v: 0.55 * (np.abs(v[:, 1] / tall - 0.68) < 0.01))
    return out


def pithos(sides, far=False):
    """A jar as high as a man's waist, for grain or oil"""
    big = [(0.2, 0.0), (0.4, 0.34), (0.45, 0.62), (0.36, 0.92), (0.25, 1.02), (0.3, 1.06), (0.3, 1.12), (0.23, 1.12), (0.23, 1.12), (0.0, 0.92)]
    if far:
        pot = lathe([big[0], big[2], (0.27, 1.12)], 0x8C6A4D, sides)
        pot.color[-1] = srgb(PITCH)
        return pot.shade(lambda v: np.full(len(v), 0.86))
    pot = lathe(big, 0x8C6A4D, sides)
    pot.tris = pot.tris[: 18 * sides]
    pot.shade(lambda v: 0.7 + 0.45 * noise(v, 0.3, 4) + 0.15 * noise(v * (1, 3, 1), 0.09, 6))
    mixed(pot, 0xAE9C80, lambda v: 0.45 * step(0.5, 0.9, noise(v, 0.21, 8)))
    pot.color[8 * sides : 9 * sides] *= 0.3
    pot.color[9 * sides :] = srgb(PITCH)
    return pot


def jars(far):
    rng = np.random.default_rng(12)
    clays = [0x8E6042, 0x94734F, 0x7D5540, 0x876444, 0x9B8160]
    out = []

    def one(k, x, z, sunk=True, top=None, y=0.0, tall=None):
        tall = tall or rng.uniform(0.62, 0.74)
        fat, color, lean = rng.uniform(0.9, 1.1), clays[k % 5], rng.uniform(-0.09, 0.09, 2)
        if far:
            p = lathe([(0.15 * tall, 0.24 * tall), (0.21 * tall, 0.62 * tall), (0.06 * tall, tall)], color, 4).shade(lambda v: np.full(len(v), 0.86))
            p.tris = p.tris[:16]
            made = [p]
        else:
            made = amphora(tall, color, k, fat, sunk)
        if sunk:
            put(made, y=-0.24 * tall - 0.015)
        out.extend(aim(made, (x, y, z), top or (x + lean[0], y + 1, z + lean[1]), rng.uniform(0, 3)))

    # a clump set in the sand
    for k, (x, z) in enumerate([(-0.95, 0.1), (-0.58, 0.26), (-0.82, 0.52), (-0.42, 0.62), (-0.2, 0.2)]):
        one(k, x, z)
    # three in a rack of poles behind it
    for k, x in enumerate((-0.95, -0.58, -0.22)):
        one(k + 5, x, -0.36, False, (x + rng.uniform(-0.05, 0.05), 1, -0.4), tall=0.7)
    rails = [((-1.24, 0.5, -0.2), (0.06, 0.48, -0.22)), ((-1.22, 0.47, -0.53), (0.05, 0.5, -0.52))]
    for a, b in rails:
        if not far:
            out.append(tube([a, b], [0.024, 0.02], OAK, 4))
            for x in (a[0] + 0.08, b[0] - 0.08):
                out.append(pole((x, -0.05, a[2] + 0.02), (x, 0.6, a[2] + 0.035 * (1 if a[2] > -0.4 else -1)), 0.023, OAK, 4))
    # the big one for the grain, and two that lean on it
    pot = pithos(4 if far else 11, far)
    out.extend(put([pot.scale(0.86)], 0.6, -0.04, -0.12, (0.03, 0, -0.03)))
    one(9, 0.36, 0.62, False, (0.53, 0.66, 0.16), y=-0.06)
    one(11, 1.2, 0.2, False, (0.92, 0.7, 0.04), y=-0.06)
    # and one on its side, emptied
    one(8, 0.72, 0.86, False, (1.37, 0.17, 1.12), y=0.05, tall=0.68)
    for p in out:
        mixed(p, SOIL, lambda v: 0.6 * np.clip(1 - v[:, 1] / 0.3, 0, 1))
    return out, 0.4


class Heap:
    """The top of what is piled so far, so that the next sack lies on it and not in it"""

    def __init__(self, half=1.9, cell=0.04):
        self.half, self.cell = half, cell
        self.n = int(2 * half / cell) + 1
        self.top = np.zeros((self.n, self.n))

    def under(self, v):
        i = np.clip(((v[:, 0] + self.half) / self.cell).round().astype(int), 0, self.n - 1)
        j = np.clip(((v[:, 2] + self.half) / self.cell).round().astype(int), 0, self.n - 1)
        return self.top[i, j]

    def take(self, piece):
        at = -self.half + np.arange(self.n) * self.cell
        gx, gz = np.meshgrid(at, at, indexing="ij")
        for a, b, c in piece.verts[piece.tris]:
            area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])
            if abs(area) < 1e-9:
                continue
            s = ((gx - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (gz - a[2])) / area
            t = ((b[0] - a[0]) * (gz - a[2]) - (gx - a[0]) * (b[2] - a[2])) / area
            y = np.where((s >= 0) & (t >= 0) & (s + t <= 1), a[1] + s * (b[1] - a[1]) + t * (c[1] - a[1]), -1)
            self.top = np.maximum(self.top, y)

    def settle(self, piece):
        """Down until most of it bears, then sagging into what is left"""
        h = self.under(piece.verts)
        low = piece.verts[:, 1] < np.median(piece.verts[:, 1])
        rest = np.quantile(h[low], 0.72)
        # bent along with what it lies over
        a = np.stack([np.ones(len(h)), piece.verts[:, 0], piece.verts[:, 2]], axis=1)
        tilt = a @ np.linalg.lstsq(a, h, rcond=None)[0]
        piece.move(y=0).verts[:, 1] += 0.35 * rest + 0.65 * tilt - 0.02
        piece.verts[:, 1] = np.where(low, np.maximum(piece.verts[:, 1], h - 0.03), piece.verts[:, 1])
        return piece


SACKCLOTH = [0x9A8762, 0x8A7552, 0xA5946F, 0x776449, 0x5B4A3A, 0x94805C]


def gathered(p, sides):
    """The cord round a sack's neck, and the pleats that run out from it"""
    pleat = np.where(np.arange(sides) % 2, 0.62, 1.12)[:, None]
    p.color[3 * sides : 4 * sides] *= pleat
    p.color[4 * sides : 5 * sides] = srgb(0x3D3024)
    p.color[5 * sides : 6 * sides] *= pleat[::-1]
    p.color[-1] *= 0.4
    return p


def plain(p, sides, n):
    """The same sack from far off: a lump with n corners, filled out to look as full"""
    ring = lambda k: p.verts[k * sides : (k + 1) * sides]  # noqa: E731
    some = np.linspace(0, sides, n, endpoint=False).round().astype(int)
    full = [(r[some] - r.mean(axis=0)) * (1.24 if n == 3 else 1.08) + r.mean(axis=0) for r in (ring(1), ring(3))]
    v = np.concatenate([ring(0).mean(axis=0)[None], *full, ring(4).mean(axis=0)[None]])
    tris = [t for i in range(n) for j in ((i + 1) % n,) for t in ((0, 1 + j, 1 + i), (1 + i, 1 + j, 1 + n + j), (1 + i, 1 + n + j, 1 + n + i), (1 + n + i, 1 + n + j, 1 + 2 * n))]
    return Piece(v, tris, p.color.mean(axis=0), smooth=True).shade(lambda v: np.full(len(v), 1.08))


def sack(long, wide, high, color, seed, sides=6):
    """Lying along x with its tied neck at +x"""
    rng = np.random.default_rng(seed)
    along = [(-0.5, 0.42, 0.4), (-0.38, 0.88, 0.85), (-0.02, 1.0, 1.0), (0.29, 0.82, 0.8), (0.41, 0.2, 0.26), (0.52, 0.34, 0.3)]
    rings = []
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False) + rng.uniform(0, 1)
    for t, w, h in along:
        full = 1 + rng.uniform(-0.12, 0.12, sides) * (1 if w > 0.3 else 0.4)
        z, y = np.sin(a) * wide / 2 * w * full, np.cos(a) * high / 2 * h * full
        middle = high * (0.5 if w > 0.5 else 0.42)
        rings.append(np.stack([np.full(sides, t * long), np.maximum(y + middle, 0.0) , z], axis=1))
    p = gathered(loft(rings, color), sides)
    # the mouth above the tie is open cloth: its end sinks in
    p.verts[-1] -= (0.05 * long, 0, 0)
    return p


def upright(tall, wide, color, seed, sides=7):
    """A full one standing, tied, its weight in its foot"""
    rng = np.random.default_rng(seed)
    rings = []
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    for h, r in ((0.0, 0.86), (0.2, 1.06), (0.52, 0.97), (0.74, 0.7), (0.84, 0.2), (0.97, 0.36)):
        r = r * wide / 2 * (1 + rng.uniform(-0.08, 0.08, sides))
        rings.append(np.stack([np.sin(a) * r, np.full(sides, h * tall), np.cos(a) * r * 0.86], axis=1))
    p = gathered(loft(rings, color), sides)
    p.verts[-1] -= (0, 0.07 * tall, 0)
    return p


def heap_of_sacks():
    rng = np.random.default_rng(15)
    heap, out = Heap(), []
    # x, z, which way the neck points
    laid = [(-0.72, -0.28, 2.9), (-0.1, -0.42, 0.25), (0.6, -0.33, -0.2), (-0.56, 0.24, 3.5), (0.12, 0.2, -1.2), (0.66, 0.28, -0.5),
            (-0.4, -0.12, 2.5), (0.26, -0.18, 0.1), (0.05, 0.14, -2.2), (0.42, 0.1, -0.75), (-0.08, -0.1, 3.3), (0.2, 0.02, 0.5)]
    for k, (x, z, yaw) in enumerate(laid):
        s = sack(rng.uniform(0.78, 0.92), rng.uniform(0.46, 0.54), rng.uniform(0.27, 0.32), SACKCLOTH[k * 5 % 6], 40 + k)
        s.turn(y=yaw + rng.uniform(-0.15, 0.15)).move(x + rng.uniform(-0.04, 0.04), 0, z)
        heap.take(heap.settle(s))
        out.append(s)
    for k, (x, z, lean, yaw) in enumerate([(-0.42, 0.78, 0.16, 0.0), (0.98, 0.62, 0.2, -0.6), (1.16, -0.1, 0.18, 1.3)]):
        s = upright(rng.uniform(0.7, 0.78), rng.uniform(0.44, 0.5), SACKCLOTH[(k * 2 + 1) % 6], 70 + k)
        s.turn(x=-lean, y=yaw).move(x, 0, z)
        s.verts[:, 1] = np.maximum(s.verts[:, 1], 0)
        heap.take(s)
        out.append(s)
    for k, s in enumerate(out):
        s.shade(lambda v: 0.62 + 0.45 * noise(v, 0.16, k) + 0.35 * noise(v, 0.05, k + 30))
        mixed(s, SOIL, lambda v: 0.5 * np.clip(1 - v[:, 1] / 0.25, 0, 1))
    return out


def basket(r, tall, seed, far=False):
    """Wickerwork: rods over and under, light and dark by turns"""
    if far:
        return lathe([(r * 0.75, 0), (r, tall)], WICKER, 4).shade(lambda v: np.full(len(v), 0.8))
    n, rows, rng = 12, 3, np.random.default_rng(seed)
    a = np.linspace(0, 2 * math.pi, n + 1)
    grid = np.array([[(math.sin(k) * r * (0.74 + 0.26 * j / rows) , tall * j / rows, math.cos(k) * r * (0.74 + 0.26 * j / rows)) for k in a] for j in range(rows + 1)])
    quads = [(grid[j, i], grid[j, i + 1], grid[j + 1, i + 1], grid[j + 1, i]) for j in range(rows) for i in range(n)]
    tones = [srgb(WICKER) * (0.98 if (i + j) % 2 else 0.72) * rng.uniform(0.8, 1.12) for j in range(rows) for i in range(n)]
    rim = loft([[(math.sin(k) * r * f, h, math.cos(k) * r * f) for k in a[:-1]] for f, h in ((1.06, tall - 0.035), (0.95, tall + 0.012))], WICKER, caps=False, smooth=False).shade(lambda v: 0.55 + 0.7 * noise(v, 0.06, seed))
    return [mosaic(quads, tones), rim]


def sacks(far):
    pile = heap_of_sacks()
    places = [(0.32, 0.98, 0.25), (0.98, 1.12, 0.22)]
    if far:
        out = [plain(p, 7, 4) if len(p.verts) == 44 else plain(p, 6, 3) for k, p in enumerate(pile) if k not in (5, 10)]
        return out + [basket(r, 0.3, 0, True).move(x, 0, z) for x, z, r in places], 0.35
    out = pile
    for k, (x, z, r) in enumerate(places):
        made = basket(r, 0.3 - 0.04 * k, k)
        if k == 0:
            for i, (u, w, y) in enumerate([(-0.1, 0.05, 0.28), (0.1, 0.06, 0.29), (0.0, -0.1, 0.28), (0.02, 0.03, 0.35)]):
                loaf = lathe([(0.115, 0.0), (0.09, 0.055), (0.0, 0.075)], CRUST, 7)
                loaf.tris = loaf.tris[: 7 * 4]
                loaf.shade(lambda v: 0.8 + 0.5 * noise(v, 0.05, i) + 2.2 * np.clip(v[:, 1] - 0.03, 0, 1))
                made.append(loaf.turn(0.25 * math.sin(i * 2), 0, 0.25 * math.cos(i * 2.6)).move(u, y - 0.02, w))
        else:
            corn = lathe([(r * 0.96, 0.225), (r * 0.6, 0.285), (0.0, 0.31)], BARLEY, 9)
            corn.tris = corn.tris[: 9 * 4]
            made.append(corn.shade(lambda v: 0.7 + 0.6 * noise(v, 0.03, 3)))
        for p in put(made, x, 0, z, (0, k, 0)):
            out.append(mixed(p, SOIL, lambda v: 0.4 * np.clip(1 - v[:, 1] / 0.15, 0, 1)))
    return out, 0.35


def split_log(long, r, seed, far=False):
    """A cleft quarter or half of a trunk along x: bark outside, pale wood within"""
    rng = np.random.default_rng(seed)
    sweep = rng.choice([1.6, 2.1, 3.0])
    a = np.linspace(0, sweep, 3)
    ring = [(0.0, 0.0)] + [(math.sin(k) * r * f, math.cos(k) * r * f) for k, f in zip(a, rng.uniform(0.92, 1.08, 3))]
    twist = rng.uniform(-0.12, 0.12)
    ends = []
    for x, turn in ((-long / 2, 0), (long / 2, twist)):
        c, s = math.cos(turn), math.sin(turn)
        ends.append([(x + rng.uniform(-0.015, 0.015), y * c - z * s, y * s + z * c) for z, y in ring])
    bark, wood = srgb(0x5A4A39) * rng.uniform(0.8, 1.2), srgb(rng.choice([0x9A7A52, 0x8B6C48, 0xA58A62, 0x7F6B50])) * rng.uniform(0.85, 1.1)
    e, f = np.array(ends[0]), np.array(ends[1])
    # the ring runs clockwise about x, so the faces are taken the other way
    quads = [(e[j], e[(j + 1) % 4], f[(j + 1) % 4], f[j]) for j in range(4)] + [(e[3], e[2], e[1], e[0]), (f[0], f[1], f[2], f[3])]
    colors = [wood, bark, bark * 0.92, wood * 0.93, wood * 1.12, wood * 1.12]
    p = mosaic(quads, colors)
    middle = np.concatenate([e, f]).mean(axis=0)
    p.verts -= middle
    return p


def firewood(far):
    rng = np.random.default_rng(31)
    out = []
    if far:
        stack = loft([[(x, y, z) for z, y in ((0.27, 0), (0.24, 0.42), (0.0, 0.6), (-0.26, 0.45), (-0.27, 0))] for x in (-0.72, -0.1, 0.55)], 0x86694A, smooth=False)
        out.append(stack.shade(lambda v: 0.7 + 0.35 * noise(v, 0.3, 1)))
        out.append(lathe([(0.24, 0), (0.22, 0.44)], 0x685540, 6).move(1.12, 0, 0.3))
        out[-1].color[-1] = srgb(0x97805C)
        out.append(loft([[(x, 0.16 + 0.17 * math.cos(a), z + 0.2 * math.sin(a)) for a in (0, 1.6, 3.14, 4.7)] for x, z in ((-0.7, 0.75), (0.35, 0.62))], 0x54432F, smooth=False))
        return out, 0.3
    # stacked rows, each sunk into the gaps of the one below
    row, y = 6, 0.075
    k = 0
    while row > 1:
        for i in range(row):
            k += 1
            r = rng.uniform(0.085, 0.115)
            log = split_log(rng.uniform(0.44, 0.56), r, 100 + k)
            log.turn(x=rng.uniform(0, 6.28)).turn(y=math.pi / 2 + rng.uniform(-0.1, 0.1), z=rng.uniform(-0.05, 0.05))
            out.append(log.move((i - (row - 1) / 2) * 0.2 - 0.12 + rng.uniform(-0.02, 0.02), y + rng.uniform(-0.01, 0.01), rng.uniform(-0.05, 0.05)))
        y += 0.135
        row -= 1
    for x, z, yaw in ((0.72, 0.62, 0.5), (1.42, 0.78, 2.0), (0.62, 0.12, 1.2)):
        k += 1
        out.append(split_log(0.5, 0.1, 100 + k).turn(x=k * 1.3).turn(y=yaw).move(x, 0.055, z))
    block = lathe([(0.27, -0.02), (0.235, 0.1), (0.225, 0.42), (0.225, 0.42), (0.0, 0.43)], 0x5F4E3B, 11)
    block.tris = block.tris[: 11 * 8]
    block.color[3 * 11 :] = srgb(0x97805C)
    block.shade(lambda v: 0.7 + 0.6 * noise(v * (1, 0.3, 1), 0.07, 5))
    block.color[: 3 * 11] *= np.tile(rng.uniform(0.65, 1.15, 11), 3)[:, None]
    block.move(1.12, 0, 0.3)
    haft = tube([(1.1, 0.53, 0.28), (1.26, 0.72, 0.46), (1.44, 0.9, 0.66)], [0.016, 0.014, 0.018], PINE, 4)
    head = box(0.045, 0.19, 0.075, IRON).move(0, -0.13, 0)
    head.verts[:4] *= (0.15, 1, 1.35)
    out += [block, haft] + put([head], 1.09, 0.53, 0.27, (-0.55, 0.72, 0))
    # brushwood in a loose bundle
    for i in range(20):
        a, s = rng.uniform(0, 6.28), math.sqrt(rng.uniform(0, 1)) * 0.13
        z, y = 0.7 + math.sin(a) * s * 1.3, 0.13 + math.cos(a) * s * 0.85
        x0, x1, fan = rng.uniform(-0.95, -0.7), rng.uniform(0.2, 0.5), rng.uniform(1.4, 2.0)
        bow = rng.uniform(-0.05, 0.05)
        out.append(tube([(x0, 0.13 + (y - 0.13) * 1.2, 0.8 + (z - 0.7) * 1.2), (-0.3, y + bow * 0.3, z + bow), (x1, max(0.02, 0.15 + (y - 0.13) * fan), 0.6 + (z - 0.7) * fan)], [0.018, 0.013, 0.004], 0x54432F, 3, caps=False).shade(lambda v: np.full(len(v), rng.uniform(0.6, 1.25))))
    out.append(tube([(-0.3, 0.13 + 0.125 * math.cos(a), 0.7 + 0.18 * math.sin(a)) for a in np.linspace(0, 6.28, 7)], 0.012, ROPE, 3, caps=False))
    for p in out:
        mixed(p.shade(lambda v: 0.85 + 0.3 * noise(v, 0.09, 6)), SOIL, lambda v: 0.4 * np.clip(1 - v[:, 1] / 0.12, 0, 1))
    return out, 0.25


def kettle(far):
    """Over somebody else's fire: nothing of it stands within 0.85 m, or hangs below 0.75"""
    out = []
    for k, a in enumerate((0.35, 2.5, 4.55)):
        foot, knot = np.array([math.sin(a) * 1.08, -0.08, math.cos(a) * 1.08]), np.array([math.cos(a) * 0.035, 1.92, -math.sin(a) * 0.035])
        end = foot + (knot - foot) * (1.13 + 0.03 * k)
        side = np.array([math.cos(a), 0, -math.sin(a)])
        # cut from the hedge: crooked, and knotted where the branches were
        at = [foot, foot + (knot - foot) * 0.36 + side * 0.035, foot + (knot - foot) * 0.68 - side * 0.02, end]
        out.append(tube(at[:: 3 if far else 1], [0.036, 0.022] if far else [0.04, 0.032, 0.034, 0.02], GREY_WOOD, 3 if far else 5, caps=not far).shade(lambda v: 0.55 + 0.7 * noise(v, 0.16, k)))
    if far:
        out.append(lathe([(0.12, 0.79), (0.27, 0.95), (0.23, 1.13)], BRONZE, 6).shade(lambda v: 0.2 + 1.3 * np.clip(v[:, 1] - 0.8, 0, 0.3)))
        out[-1].color[-1] = srgb(0x3A2A1C)
        out.append(pole((0, 1.1, 0), (0, 1.9, 0), 0.015, IRON, 3))
        out.append(lathe([(0.06, 0), (0.1, 0.13), (0.05, 0.28)], 0x4A382E, 4).move(1.5, 0, 0.14))
        return out, 0.3
    out.append(tube([(math.sin(a) * 0.06, 1.9 + 0.02 * math.cos(a * 2), math.cos(a) * 0.06) for a in np.linspace(0, 6.28, 6)], 0.022, ROPE, 3, caps=False))
    pot = lathe([(0.0, 0.785), (0.13, 0.8), (0.245, 0.9), (0.27, 1.0), (0.235, 1.09), (0.235, 1.09), (0.268, 1.115), (0.268, 1.115), (0.225, 1.105), (0.22, 1.06), (0.0, 1.06)], BRONZE, 14)
    pot.color[8 * 14 :] = srgb(0x4A3420)
    pot.color[6 * 14 : 8 * 14] *= 1.25
    pot.shade(lambda v: 0.55 + 0.5 * noise(v, 0.09, 2))
    # soot, thickest underneath and licked up its sides
    mixed(pot, 0x14110F, lambda v: step(1.2, 0.98, v[:, 1] + 0.14 * noise(v, 0.1, 5)) * np.where(v[:, 1] < 1.1, 0.95, 0.4))
    out.append(pot)
    bail = [(-0.262, 1.1, 0.0), (-0.2, 1.3, 0.0), (0.0, 1.42, 0.0), (0.2, 1.3, 0.0), (0.262, 1.1, 0.0)]
    out.append(tube(bail, 0.011, IRON, 3, caps=False))
    links = [(0, 1.4 + 0.5 * i / 6, 0) for i in range(7)]
    chain = tube(links, [0.018, 0.009] * 3 + [0.018], IRON, 3, caps=False)
    out.append(chain.shade(lambda v: 0.6 + 0.5 * noise(v, 0.05, 1)))
    # what is eaten and drunk from
    for x, z, r, c in ((1.36, 0.42, 0.13, 0x7B4A36), (1.2, 0.86, 0.115, 0x6A5138)):
        bowl = lathe([(0.045, 0.0), (r * 0.8, 0.045), (r, 0.085), (r * 0.9, 0.082), (0.0, 0.035)], c, 9)
        bowl.tris = bowl.tris[: 9 * 8]
        out.append(bowl.shade(lambda v: 0.75 + 0.5 * noise(v, 0.06, 3)).move(x, 0, z))
    jug = lathe([(0.06, 0.0), (0.105, 0.1), (0.1, 0.18), (0.045, 0.245), (0.05, 0.3), (0.0, 0.27)], 0x3A2E28, 9)
    jug.tris = jug.tris[: 9 * 10]
    jug.color[4 * 9 : 5 * 9] = srgb(0x8E5A40)
    # pinched to a lip for pouring
    jug.verts[4 * 9] += (0, 0.018, 0.03)
    ear = tube([(0, 0.17, -0.095), (0, 0.27, -0.12), (0, 0.315, -0.075), (0, 0.29, -0.042)], 0.013, 0x3A2E28, 3, caps=False)
    out += put([jug, ear], 1.52, 0, 0.12, (0, -1.0, 0))
    ladle = tube([(1.36, 0.1, 0.42), (1.45, 0.115, 0.55), (1.6, 0.13, 0.75)], [0.011, 0.009, 0.007], PINE, 3, caps=False)
    out.append(ladle)
    for p in out:
        mixed(p, SOIL, lambda v: 0.5 * np.clip(1 - v[:, 1] / 0.12, 0, 1))
    return out, 0.3


def trough(far):
    """Hollowed from one trunk and set on chocks; two goatskins of water hang behind"""
    long, out = 2.7, []
    outer = [(0.2, 0.06), (0.27, 0.2), (0.25, 0.42), (-0.25, 0.42), (-0.28, 0.2), (-0.2, 0.06)]
    if far:
        log = loft([[(x, y, z) for z, y in outer[1:5]] for x in (long / 2, -long / 2)], WEATHERED, smooth=False)
        out += [log.shade(lambda v: np.full(len(v), 0.95)), faces(box(2.38, 0.01, 0.34, STILL_WATER), 1).move(0, 0.418, 0)]
        out.append(tube([(-0.75, 1.32, -0.72), (0.75, 1.3, -0.75)], 0.022, OAK, 3, caps=False))
        for x in (-0.66, 0.66):
            out.append(tube([(x, 0, -0.74), (x, 1.4, -0.74)], 0.028, OAK, 3, caps=False))
        for x in (-0.3, 0.3):
            out.append(lathe([(0.0, -0.17), (0.18, 0.0), (0.0, 0.17)], 0x5B4434, 4).turn(y=math.pi / 4).scale(1.9, 1, 1).move(x, 1.06, -0.74))
        for x, z in ((1.72, 0.3), (0.45, 0.72)):
            out.append(lathe([(0.12, 0), (0.15, 0.27)], STAVES, 4).move(x, 0, z))
        return out, 0.4
    xs = np.linspace(long / 2, -long / 2, 5)
    rng = np.random.default_rng(5)
    wob = rng.uniform(0.94, 1.06, (5, 6))
    bark = loft([[(x, y * (0.97 + 0.03 * w), z * w) for (z, y), w in zip(outer, k)] for x, k in zip(xs, wob)], WEATHERED, smooth=False)
    # open above: the top of the log goes, but for its two ends and its lips
    top = [i for i, t in enumerate(bark.tris) if (bark.verts[t][:, 1] > 0.39).all() and np.ptp(bark.verts[t][:, 0]) > 0.1]
    bark.tris = np.delete(bark.tris, top, axis=0)
    lip = lambda s, inner: [(x, 0.415, s * (0.17 if inner else 0.25 * wob[i, 2 if s > 0 else 3])) for i, x in enumerate(xs)]  # noqa: E731
    out += [bark, sheet([lip(-1, False), lip(-1, True)], GREY_WOOD, False), sheet([lip(1, True), lip(1, False)], GREY_WOOD, False)]
    for s in (1, -1):
        x = s * long / 2
        out.append(faces(box(0.16, 0.01, 0.34, GREY_WOOD), 1).move(x - s * 0.08, 0.405, 0))
        side = [(xs[0] - 0.16, 0.415, s * 0.17), (xs[-1] + 0.16, 0.415, s * 0.17), (xs[-1] + 0.16, 0.2, s * 0.12), (xs[0] - 0.16, 0.2, s * 0.12)]
        out.append(sheet([side[:2], side[3:1:-1]] if s > 0 else [side[1::-1], side[2:]], 0x4A3A2A, False))
        end = [(x - s * 0.16, 0.415, -0.17), (x - s * 0.16, 0.415, 0.17), (x - s * 0.16, 0.2, 0.12), (x - s * 0.16, 0.2, -0.12)]
        out.append(sheet([end[:2], end[3:1:-1]], 0x4A3A2A, False))
    water = sheet([[(x, 0.335, z) for x in np.linspace(-1.2, 1.2, 5)] for z in (-0.16, 0.16)], STILL_WATER)
    out.append(water.shade(lambda v: 0.8 + 0.5 * noise(v, 0.4, 2)))
    for x in (-0.85, 0.8):
        out.append(box(0.2, 0.1, 0.62, 0x6F6455, 0.8).turn(y=0.1 * x).move(x, -0.03, 0))
    # pails: staves, two hoops of withy, a rope to carry them by
    for x, z, tip in ((1.72, 0.3, 0.0), (0.45, 0.72, 0.0)):
        pail = lathe([(0.115, 0.0), (0.15, 0.27), (0.15, 0.27), (0.13, 0.27), (0.12, 0.2), (0.0, 0.2)], STAVES, 10, smooth=False)
        pail.tris = pail.tris[: 10 * 10]
        pail.color[4 * 10 :] = srgb(STILL_WATER)
        pail.color[: 2 * 10] *= np.tile(rng.uniform(0.7, 1.1, 10), 2)[:, None]
        rope = tube([(-0.145, 0.25, 0), (-0.11, 0.37, 0.05), (0.02, 0.42, 0.08), (0.12, 0.35, 0.05), (0.145, 0.25, 0)], 0.009, ROPE, 3, caps=False)
        out += put([pail, rope], x, 0, z, (0, x, 0))
    out.append(tube([(-0.85, 1.33, -0.7), (0.0, 1.29, -0.74), (0.85, 1.32, -0.76)], [0.026, 0.024, 0.02], OAK, 5))
    for x in (-0.7, 0.7):
        out.append(tube([(x * 1.1, -0.08, -0.7), (x, 1.24, -0.73), (x * 0.97, 1.42, -0.68)], [0.032, 0.026, 0.017], OAK, 5, caps=False))
        out.append(tube([(x, 1.2, -0.74), (x * 1.04, 1.4, -0.81)], [0.02, 0.014], OAK, 3, caps=False))
    for k, x in enumerate((-0.32, 0.33)):
        # a whole hide, legs tied off and slung from the pole, the neck its spout
        bones = [((-0.14, -0.01, 0), (0.09, -0.06, 0), 0.12, 0.15), ((0.12, -0.01, 0), (0.31, 0.06, 0), 0.085, 0.034), ((-0.2, 0.05, 0), (-0.3, 0.22, 0.0), 0.05, 0.026), ((0.09, 0.05, 0), (0.17, 0.22, 0), 0.045, 0.024), ((-0.2, -0.05, 0.05), (-0.28, -0.13, 0.07), 0.05, 0.028)]
        made = [body([(b[0], b[1], b[2], b[3]) for b in bones], 0x5B4434, 120, cell=0.03, blend=0.045, mirror=False)]
        made[0].shade(lambda v: 0.6 + 0.8 * noise(v, 0.1, k))
        for a in ((-0.29, 0.2, 0), (0.165, 0.2, 0)):
            made.append(tube([a, (a[0] * 0.92, 0.26, 0.0)], 0.009, ROPE, 3, caps=False))
        out += put(made, x, 1.05, -0.735, (0, (0.1, 3.0)[k], 0))
    for p in out:
        worn(p, 4, 0.18, 0.16, 0.5, 0.2)
    return out, 0.4


def hay(x, z, r, high, seed, far=False):
    """Forked down for a beast to pull at: a low, trodden heap, stalks astray round it"""
    rng = np.random.default_rng(seed)
    if far:
        heap = lathe([(r * 1.05, 0.0), (r * 0.5, high * 0.95)], STRAW, 4).turn(y=rng.uniform(0, 1)).scale(1.35, 1, 0.8)
        return [heap.move(x, -0.02, z).shade(lambda v: 0.62 + 0.3 * v[:, 1] / high)]
    n = 6
    a = np.linspace(0, 2 * math.pi, n, endpoint=False) + rng.uniform(0, 1)
    rings = []
    for f, h in ((0.95, -0.03), (0.6, 0.62)):
        q = f * r * rng.uniform(0.85, 1.15, n)
        rings.append(np.stack([np.sin(a) * q * 1.3, h * high * rng.uniform(0.8, 1.2, n), np.cos(a) * q * 0.75], axis=1))
    heap = loft(rings, STRAW)
    heap.tris = heap.tris[(heap.tris != 2 * n).all(axis=1)]
    heap.verts[-1] = (rng.uniform(-0.08, 0.08), high * 0.92, rng.uniform(-0.04, 0.04))
    out = [heap.shade(lambda v: 0.36 + 0.3 * noise(v, 0.06, seed) + 0.25 * np.clip(v[:, 1] / high, 0, 1))]
    # wisps laid over it every way, and some that fell beside it
    points, colors = [], []
    for k in range(38):
        b, start = rng.uniform(0, 2 * math.pi), 0.85 * math.sqrt(rng.uniform(0, 1)) if k % 6 else rng.uniform(1.0, 1.2)
        away = np.array([math.sin(b) * 1.3, 0, math.cos(b) * 0.75])
        lie = lambda f: high * np.interp(f, (0, 0.6, 0.95), (0.95, 0.64, 0.0)) + 0.012  # noqa: E731
        foot = away * r * start
        way = away * rng.uniform(0.15, 1.0) + (away[2] * rng.uniform(-1.2, 1.2), 0, -away[0] * rng.uniform(-0.7, 0.7))
        tip = foot + way * rng.uniform(0.16, 0.3)
        f = math.hypot(tip[0] / 1.3, tip[2] / 0.75) / r
        foot[1], tip[1] = lie(start) + 0.022, lie(f) + (rng.uniform(0.01, 0.09) if k % 6 else 0.0)
        tip[2] = np.clip(tip[2], -0.4, 0.38)
        side = unit(np.cross(tip - foot, (0, 1, 0))) * (rng.uniform(0.018, 0.034) if k % 6 else 0.012)
        points += [foot - side, foot + side, tip]
        c = srgb(STRAW) * rng.uniform(0.5, 1.15)
        colors += [c * 0.8, c * 0.8, c * 1.25]
    return put(out + [Piece(points, np.arange(len(points)), np.array(colors))], x, 0.004, z)


def picket(far):
    out = []
    high = 0.9
    for k, x in enumerate((-4.5, 0.0, 4.5)):
        lean = (0.05, -0.02, -0.06)[k]
        post = [(x, -0.3, 0), (x - lean, high + 0.02, 0.01), (x - lean * 1.2, high + 0.2, 0.01)]
        out.append(tube(post[:: 2 if far else 1], [0.045, 0.035] if far else [0.045, 0.04, 0.035], GREY_WOOD, 3 if far else 5, caps=not far).shade(lambda v: 0.7 + 0.5 * noise(v, 0.2, k)))
    for x0, x1 in ((-4.45, 0.0), (0.0, 4.45)):
        t = np.linspace(0, 1, 3 if far else 7)
        rope = np.stack([x0 + (x1 - x0) * t, high + 0.02 - 0.17 * 4 * t * (1 - t), 0.03 + 0.0 * t], axis=1)
        out.append((sheet([rope + (0, 0.015, 0), rope - (0, 0.015, 0)], ROPE) if far else tube(rope, 0.014, ROPE, 3, caps=False)).shade(lambda v: 0.75 + 0.4 * noise(v, 0.3, 2)))
    if not far:
        for x in (-4.54, 0.01, 4.55):
            a = np.linspace(0, 2 * math.pi, 5)
            out.append(tube(np.stack([x + np.sin(a) * 0.052, high + 0.012 + 0.012 * np.cos(a), 0.01 + np.cos(a) * 0.052], axis=1), [0.022, 0.017, 0.022, 0.017, 0.022], ROPE, 3, caps=False))
    for k, (x, r, h) in enumerate([(-3.55, 0.38, 0.2), (-1.8, 0.42, 0.27), (0.12, 0.36, 0.17), (1.95, 0.42, 0.25), (3.55, 0.37, 0.21)]):
        out += hay(x, 0.62 + 0.03 * math.sin(k * 2.2), r, h, 20 + k, far)
    for p in out:
        mixed(p, SOIL, lambda v: 0.55 * np.clip(1 - v[:, 1] / 0.14, 0, 1))
    return out, 0.4


# ---------- houses ----------
def tiled(e0, e1, r0, r1, covers, courses, seed, bump=0.075, verge=(True, True), even=0.0):
    """A slope of clay tiles: flat ones laid in courses, their joints under rows of rounded covers.
    e0, e1 are its eaves from left to right as seen from in front, r0, r1 the ridge above them."""
    e0, e1, r0, r1 = (np.asarray(p, dtype=np.float64) for p in (e0, e1, r0, r1))
    out = unit(np.cross(e1 - e0, r0 - e0))
    long = np.linalg.norm(e1 - e0)

    def at(u, v, h):
        p = (e0 * (1 - u) + e1 * u) * (1 - v) + (r0 * (1 - u) + r1 * u) * v + out * h
        # old rafters give between the walls that carry them
        p[1] -= 0.05 * math.sin(math.pi * u) * math.sin(math.pi * min(v, 1.0)) + 0.035 * (noise(p, 1.7, seed) - 0.5)
        return p

    us, hs = [0.0], [bump]
    for i in range(covers):
        us += [(i + 0.17) / covers, (i + 0.83) / covers, (i + 1) / covers]
        hs += [0.0, 0.0, bump]
    rng = np.random.default_rng(seed)
    pans, tops = rng.uniform(0.78, 1.16, (covers, courses)), rng.uniform(0.84, 1.24, (covers + 1, courses))
    pans, tops = pans + (0.9 - pans) * even, tops + (0.98 - tops) * even
    warm = rng.uniform(-0.06, 0.06, (covers + 1, courses))
    lift = rng.uniform(0.025, 0.05, (covers + 1, courses))
    quads, colors = [], []
    clay, moss = srgb(TILE), srgb(0x6F634E)
    for c in range(courses):
        v0, v1 = c / courses - (0.03 if c else 0.0), (c + 1) / courses
        for j in range(3 * covers):
            i, part = divmod(j, 3)
            tile = i + (part == 2)
            tone = pans[i, c] * 0.86 if part == 1 else tops[tile, c]
            # neighbours share their edges, or the sun comes through the cracks
            q = [at(us[j], v0, hs[j] + lift[(j + 1) // 3, c]), at(us[j + 1], v0, hs[j + 1] + lift[(j + 2) // 3, c]), at(us[j + 1], v1, hs[j + 1]), at(us[j], v1, hs[j])]
            col = clay * tone * (1 + np.array([1, 0, -1]) * warm[tile, c])
            stain = [0.7 * step(0.42, 0.85, float(noise(p, 1.0, seed + 3))) for p in q]
            quads.append(q)
            colors.append([(col * (1 - s) + moss * s) * k for s, k in zip(stain, (1.08, 1.08, 0.86, 0.86))])
    made = [mosaic(quads, colors)]
    # its ends are closed with a board
    for u, on in zip((0.0, 1.0), verge):
        if on:
            a, b = at(u, 0.0, bump + 0.03), at(u, 1.0, bump)
            down = np.array([0, 0.2, 0])
            made.append(mosaic([(a - down, a, b, b - down) if u else (b - down, b, a, a - down)], [srgb(BOARD) * 0.8]))
    return made


def ridge(a, b, n, seed):
    """The half-round tiles along the top"""
    a, b = np.asarray(a, dtype=np.float64), np.asarray(b, dtype=np.float64)
    side = unit(np.cross(b - a, (0, 1, 0)))
    rng = np.random.default_rng(seed)
    quads, colors = [], []
    for i in range(n):
        p, q = a + (b - a) * i / n, a + (b - a) * ((i + 1) / n + 0.005)
        p, q = (k + (0, -0.05 * math.sin(math.pi * np.clip((i + j) / n, 0, 1)), 0) for j, k in enumerate((p, q)))
        c = srgb(TILE) * rng.uniform(0.85, 1.2)
        prof = [(0.17, -0.06), (0.0, 0.07), (-0.17, -0.06)]
        for (s0, h0), (s1, h1) in zip(prof, prof[1:]):
            quads.append((p + side * s0 + (0, h0 + 0.02, 0), q + side * s0 + (0, h0, 0), q + side * s1 + (0, h1, 0), p + side * s1 + (0, h1 + 0.02, 0)))
            colors.append(c)
    return mosaic(quads, colors)


def plaster(v, seed, eaves):
    """Lime wash over mud brick: streaked by the rain, splashed at the foot, gone in places"""
    c = srgb(PLASTER) * (0.72 + 0.5 * noise(v, 0.8, seed))[:, None]
    c = c * (1 - 0.42 * step(0.45, 0.85, noise(v * (1, 0.15, 1), 0.5, seed + 1)) * np.clip(v[:, 1] / eaves, 0.2, 1))[:, None]

    def over(c, color, w):
        return c * (1 - w[:, None]) + srgb(color) * w[:, None]

    c = over(c, SOIL, 0.8 * np.clip(1.2 - v[:, 1] / 1.0, 0, 1) * (0.4 + 0.8 * noise(v, 0.6, seed + 2)).clip(0, 1))
    return over(c, MUDBRICK, 0.85 * step(0.58, 0.7, noise(v, 1.15, seed + 3) + 0.1 * np.clip(1 - v[:, 1] / 1.3, 0, 1)))


def wall(a, b, eaves, cols, rows, seed, holes=(), rise=0.0, footed=False):
    """From a to b, (x, z), left to right as seen from outside. `holes`: (from, to, sill, head) in metres
    along and up it; `rise`: how far a gable's peak stands above the eaves; `footed`: its stones are only painted on."""
    a, b = np.array([a[0], 0, a[1]], dtype=np.float64), np.array([b[0], 0, b[1]], dtype=np.float64)
    long = np.linalg.norm(b - a)
    way = (b - a) / long
    out = np.cross(way, (0, 1, 0))
    sides, sills = {round(h[k], 4) for h in holes for k in (0, 1)}, {round(h[k], 4) for h in holes for k in (2, 3)}
    grid = lambda lo, hi, n, must, near: sorted(must | {lo, hi} | {t for t in np.linspace(lo, hi, n + 1)[1:-1] if all(abs(t - m) > near for m in must)})  # noqa: E731
    us = grid(0.0, long, cols, sides | ({long / 2} if rise else set()), 0.42 * long / cols)
    ys = grid(-1.0 if footed else 0.0, eaves, rows, {0.4, 0.5} if footed else {s for s in sills if 0 < s < eaves}, 0.3 * eaves / rows)
    if footed:
        a, long, us = a - way * 0.05 + out * 0.04, long + 0.1, [u * (long + 0.1) / long for u in us]
    pts = []
    for y in ys + (["peak"] if rise else []):
        for u in us:
            h = eaves + rise * (1 - abs(2 * u / long - 1)) if y == "peak" else y
            p = a + way * u + np.array([0, h, 0])
            loose = min(1.0, u * 2, (long - u) * 2) * (0 if round(u, 4) in sides else 1)
            pts.append(p + out * 0.05 * loose * (noise(p, 0.8, seed + 7) - 0.5))
    n, tris = len(us), []
    for j in range(len(ys) - 1 + bool(rise)):
        for i in range(n - 1):
            mu, my = (us[i] + us[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2 if j < len(ys) - 1 else eaves + 1e-3
            if any(h[0] < mu < h[1] and h[2] < my < h[3] for h in holes):
                continue
            k = j * n + i
            tris += [(k, k + 1, k + n + 1), (k, k + n + 1, k + n)]
    v = np.array(pts)
    p = Piece(v, tris, PLASTER, smooth=True)
    p.color = plaster(v, seed, eaves)
    return mixed(p, RUBBLE, lambda v: 0.8 * (v[:, 1] < 0.45)) if footed else p


def fallen(a, b, start, heights, seed, foot=0.5, stride=0.42):
    """Where the plaster has come off the lower wall from a to b and the bricks show: it begins `start`
    metres along, and stands `heights` high at every `stride` after that"""
    a, b = np.array([a[0], 0, a[1]], dtype=np.float64), np.array([b[0], 0, b[1]], dtype=np.float64)
    way = unit(b - a)
    out = np.cross(way, (0, 1, 0))
    at = lambda x, y, d: a + way * (start + x) + np.array([0, foot + y, 0]) + out * d  # noqa: E731
    xs = np.arange(len(heights)) * stride
    # round the corner without a gap
    xs[0] -= 0.03 * (start == 0)
    xs[-1] += 0.03 * (abs(start + xs[-1] - np.linalg.norm(b - a)) < 0.02)
    bed = sheet([[at(x, h, 0.03) for x, h in zip(xs, heights)], [at(x, -0.05, 0.03) for x in xs]], srgb(MUDBRICK) * 0.78, smooth=False)
    rng = np.random.default_rng(seed)
    quads, colors = [], []
    w, h, g = 0.4, 0.13, 0.012
    for j in range(int(max(heights) / h)):
        for i in range(int(xs[-1] / w) + 1):
            x0, x1 = max(xs[0], (i - 0.5 * (j % 2)) * w), min(xs[-1], (i + 1 - 0.5 * (j % 2)) * w)
            if x1 - x0 < 0.12 or (j + 0.8) * h > min(np.interp((x0, x1), xs, heights)) or rng.random() < 0.12:
                continue
            quads.append([at(x, j * h + y, 0.046) for x, y in ((x0 + g, g), (x1 - g, g), (x1 - g, h - g), (x0 + g, h - g))])
            colors.append(srgb(MUDBRICK) * rng.uniform(0.82, 1.16))
    return [bed, mosaic(quads, colors)] if quads else [bed]


STONES = [RUBBLE, 0x8F8470, 0x766D5F, 0x877860, 0x7F7665]


def rubble(a, b, heights, n, out_by, seed):
    """Field stones laid in clay under a wall from a to b, and a coarse footing on down into the ground"""
    a, b = np.array([a[0], 0, a[1]], dtype=np.float64), np.array([b[0], 0, b[1]], dtype=np.float64)
    way = unit(b - a)
    long = np.linalg.norm(b - a) + 2 * out_by
    out = np.cross(way, (0, 1, 0))
    at = lambda x, y, d: a + way * (x - out_by) + np.array([0, y, 0]) + out * (out_by + d)  # noqa: E731
    rng = np.random.default_rng(seed)
    top, m = heights[-1], max(2, n // 4)
    quads, colors = [], []
    for i in range(m):
        x0, x1 = long * i / m, long * (i + 1) / m
        quads += [(at(x0, -1, 0), at(x1, -1, 0), at(x1, 0.02, 0), at(x0, 0.02, 0)), (at(x0, 0.02, 0), at(x1, 0.02, 0), at(x1, top, -out_by * 0.9), at(x0, top, -out_by * 0.9))]
        colors += [srgb(RUBBLE) * rng.uniform(0.62, 0.8), srgb(SOIL) * 0.82]
    for j, (y0, y1) in enumerate(zip(heights, heights[1:])):
        x = np.linspace(0, long, n + 1 - j)
        x[1:-1] += rng.uniform(-0.38, 0.38, len(x) - 2) * long / n
        x[0], x[-1] = -0.04, long + 0.04
        for x0, x1 in zip(x, x[1:]):
            g, tall = 0.013, y1 - y0
            low, high = y0 + rng.uniform(-0.04, 0.02), y1 - rng.uniform(-0.03, 0.05)
            lie = lambda y: 0.018 - out_by * 0.9 * max(y, 0) / top  # noqa: E731
            q = [(x0 + g, low + rng.uniform(0, 0.12) * tall), (x1 - g, low + rng.uniform(0, 0.12) * tall), (x1 - g - rng.uniform(0, 0.05), high - rng.uniform(0, 0.2) * tall), (x0 + g + rng.uniform(0, 0.05), high - rng.uniform(0, 0.2) * tall)]
            quads.append([at(px, py, lie(py) + rng.uniform(0, 0.02)) for px, py in q])
            c = srgb(rng.choice(STONES)) * rng.uniform(0.75, 1.08)
            colors.append(np.stack([c * 0.75, c * 0.75, c, c]))
    return mosaic(quads, colors)


def opening(a, b, hole, deep, seed, kind="door"):
    """What fills a hole in the wall from a to b: its sides, planks set back in it, a beam over it"""
    a, b = np.array([a[0], 0, a[1]], dtype=np.float64), np.array([b[0], 0, b[1]], dtype=np.float64)
    way = unit(b - a)
    out = np.cross(way, (0, 1, 0))
    u0, u1, y0, y1 = hole
    at = lambda u, y, d: a + way * u + np.array([0, y, 0]) + out * d  # noqa: E731
    shade = srgb(PLASTER) * 0.72
    quads = [(at(u0, y0, 0), at(u0, y0, -deep), at(u0, y1, -deep), at(u0, y1, 0)), (at(u1, y0, -deep), at(u1, y0, 0), at(u1, y1, 0), at(u1, y1, -deep)), (at(u0, y0, 0), at(u1, y0, 0), at(u1, y0, -deep), at(u0, y0, -deep))]
    colors = [shade, shade, srgb(RUBBLE) * 0.85]
    rng = np.random.default_rng(seed)
    n = 5 if kind == "door" else 4
    for i in range(n):
        x0, x1 = u0 + (u1 - u0) * i / n + 0.008, u0 + (u1 - u0) * (i + 1) / n - 0.008
        d = -deep + 0.02 + rng.uniform(0, 0.012)
        c = srgb(BOARD) * rng.uniform(0.75, 1.2)
        quads.append((at(x0, y0 + 0.02, d), at(x1, y0 + 0.02, d), at(x1, y1, d), at(x0, y1, d)))
        colors.append(np.stack([c * 0.7, c * 0.7, c * 1.05, c * 1.05]))
    # behind the cracks between them it is dark
    quads.append((at(u0, y0, -deep), at(u1, y0, -deep), at(u1, y1, -deep), at(u0, y1, -deep)))
    colors.append(srgb(PITCH))
    for y in ((y0 + 0.4, y1 - 0.42) if kind == "door" else (y0 + (y1 - y0) * 0.5,)):
        d, h = -deep + 0.055, 0.055
        quads += [(at(u0 + 0.03, y - h, d), at(u1 - 0.03, y - h, d), at(u1 - 0.03, y + h, d), at(u0 + 0.03, y + h, d)), (at(u0 + 0.03, y + h, d), at(u1 - 0.03, y + h, d), at(u1 - 0.03, y + h, d - 0.03), at(u0 + 0.03, y + h, d - 0.03))]
        colors += [srgb(BOARD) * 0.72, srgb(BOARD) * 0.95]
    beam = faces(box(u1 - u0 + 0.5, 0.17, 0.2, BOARD), 0, 1, 3, 4, 5)
    beam.verts = beam.verts[:, [0]] * way + beam.verts[:, [1]] * (0, 1, 0) + beam.verts[:, [2]] * out + at((u0 + u1) / 2, y1 - 0.02, -0.055)
    return [mosaic(quads, colors), beam.shade(lambda v: 0.65 + 0.6 * noise(v, 0.3, seed))]


def gabled(x0, x1, z0, z1, eaves, rise, covers, courses, seed, over=(0.38, 0.22), n=8, verge=(True, True), rafters=6, back=True, even=0.0, behind=0):
    """A roof with its ridge along x over walls x0..x1, z0..z1"""
    zm, half = (z0 + z1) / 2, (z1 - z0) / 2
    drop = rise / half * over[0]
    lo, up = eaves + 0.09 - drop, eaves + 0.09 + rise
    a, b = x0 - over[1], x1 + over[1]
    if not courses:
        # too far off for tiles
        out = [sheet([[(x, up, zm) for x in np.linspace(a, b, covers)], [(x, lo, zm + s * (half + over[0])) for x in np.linspace(a, b, covers)]][::s], TILE) for s in (1, -1)]
        return [p.shade(lambda v: 0.6 + 0.4 * noise(v, 1.5, seed)) for p in out]
    out = tiled((a, lo, z1 + over[0]), (b, lo, z1 + over[0]), (a, up, zm), (b, up, zm), covers, courses, seed, verge=verge, even=even)
    out += tiled((b, lo, z0 - over[0]), (a, lo, z0 - over[0]), (b, up, zm), (a, up, zm), covers, max(1, courses - behind), seed + 1, verge=verge[::-1], even=even)
    out.append(ridge((a - 0.02, up + 0.05, zm), (b + 0.02, up + 0.05, zm), n, seed + 2))
    slope = math.atan2(rise, half)
    for s in (1, -1) if back else (1,):
        for i in range(rafters):
            x = x0 + 0.25 + (x1 - x0 - 0.5) * i / max(rafters - 1, 1)
            r = faces(box(0.1, 0.12, over[0] + 0.12, BOARD), 0, 3, 4 if s > 0 else 2, 5).shade(lambda v: np.full(len(v), 0.75))
            out.append(r.turn(x=s * slope).move(x, eaves - drop * 0.5 - 0.03, (z1 if s > 0 else z0) + s * (over[0] * 0.5 - 0.09)))
    return out


def corners(x0, x1, z0, z1):
    """Front, right, back and left, each from left to right as seen from outside"""
    return [((x0, z1), (x1, z1)), ((x1, z1), (x1, z0)), ((x1, z0), (x0, z0)), ((x0, z0), (x0, z1))]


def house1(far):
    x, z, eaves, rise = 4.0, 3.0, 2.55, 0.95
    f, r, b, le = corners(-x, x, -z, z)
    door, window = (4.55, 5.65, 0.12, 2.02), (1.35, 2.0, 1.55, 2.1)
    if far:
        out = [wall(*p, eaves, n, 1, 3, rise=k, footed=True) for p, n, k in ((f, 4, 0), (r, 2, rise), (b, 3, 0), (le, 2, rise))]
        for h in (door, window):
            q = [(-x + h[i], h[j], z + 0.05) for i, j in ((0, 2), (1, 2), (1, 3), (0, 3))]
            out.append(mosaic([q], [srgb(BOARD) * 0.62]))
        return out + gabled(-x, x, -z, z, eaves, rise, 5, 1, 60, n=1, rafters=0, even=0.85), 0.8
    out = [wall(*f, eaves, 9, 4, 3, [door, window]), wall(*r, eaves, 6, 3, 3, rise=rise), wall(*b, eaves, 7, 3, 3), wall(*le, eaves, 6, 3, 3, rise=rise)]
    for k, ((p, q), n) in enumerate(zip((f, r, b, le), (14, 10, 13, 10))):
        out.append(rubble(p, q, [0.0, 0.27, 0.52], n, 0.1, 5 + k))
    out += opening(*f, door, 0.2, 1) + opening(*f, window, 0.12, 2, "window")
    # the rain has had one corner, and a bit of the weather side
    out += fallen(*f, 5.9, [0.0, 0.35, 0.28, 0.75, 0.8, 1.42], 4) + fallen(*r, 0.0, [1.42, 0.55, 0.62, 0.0], 9) + fallen(*le, 2.4, [0.0, 0.5, 0.85, 0.6, 0.1], 6)
    step_ = box(1.35, 0.16, 0.5, 0x8C8272, 0.93).move(1.1, -0.03, z + 0.3)
    out.append(step_.shade(lambda v: 0.8 + 0.4 * noise(v, 0.3, 1)))
    return out + gabled(-x, x, -z, z, eaves, rise, 14, 3, 60), 0.8


def yard_wall(path, seed, tall=1.35, far=False):
    """Mud brick rounded over at the top, along some points (x, z), left to right as seen from outside"""
    path = np.array([(x, 0.0, z) for x, z in path])
    ways = np.diff(path, axis=0)
    outs = np.array([unit(np.cross(w, (0, 1, 0))) for w in ways])
    points, sides = [path[0]], [outs[0]]
    for i, w in enumerate(ways):
        n = 1 if far else max(1, round(np.linalg.norm(w) / 1.3))
        points += [path[i] + w * k / n for k in range(1, n + 1)]
        # square at the corners
        sides += [outs[i]] * (n - 1) + [outs[i] + outs[i + 1] if i + 1 < len(ways) else outs[i]]
    section = [(-0.19, -0.3), (-0.17, 1.0), (0.18, 1.0), (0.24, -1.0)] if far else [(-0.19, -0.6), (-0.19, 1.0), (0.02, 1.08), (0.2, 0.95), (0.25, 0.25), (0.25, -1.0)]
    grid = np.array([[p + o * (d + 0.06 * (noise(p + (0, h * 3, 0), 0.7, seed) - 0.5)) + (0, h * tall * (1 - 0.2 * noise(p, 1.3, seed)) if h > 0 else h, 0) for p, o in zip(points, sides)] for d, h in section])
    fan = [(0, k, k + 1) for k in range(1, len(section) - 1)]
    ends = [Piece(grid[::-1, 0], fan, PLASTER), Piece(grid[:, -1], fan, PLASTER)]
    made = [sheet(grid, PLASTER)] + ends
    for p in made:
        p.color = plaster(p.verts, seed, 1.5)
        mixed(p, 0x79644A, lambda v: 0.55 + 0.45 * noise(v, 0.9, seed + 4)).shade(lambda v: 0.75 + 0.4 * noise(v, 0.5, seed + 6))
    return made


def house2(far):
    out = []
    # the dwelling; the store beside it, lower and turned the other way; the yard before them
    x0, x1, x2, z0, z1, z2 = -5.2, 2.0, 5.2, -4.3, 0.5, 2.6
    f, r, b, le = corners(x0, x1, z0, z1)
    sf, sr, sb, sl = corners(x1, x2, z0 + 1.1, z2)
    door, window = (3.55, 4.65, 0.1, 2.0), (5.7, 6.4, 1.75, 2.35)
    store = (1.05, 2.25, 0.05, 1.75)
    n = (lambda near, away: away) if far else (lambda near, away: near)
    for (p, q), cols, rows, seed, tall, rise, holes in (
        (f, n(6, 2), 3, 13, 2.9, 0, [door, window]), (r, n(4, 1), 3, 13, 2.9, 0.85, []), (b, n(5, 2), 2, 13, 2.9, 0, []), (le, n(4, 1), 3, 13, 2.9, 0.85, []),
        (sf, n(4, 1), 3, 17, 2.2, 0.65, [store]), (sr, n(5, 2), 3, 17, 2.2, 0, []), (sb, n(3, 1), 2, 17, 2.2, 0.65, []), (sl, n(5, 1), 2, 17, 2.2, 0, [])):
        out.append(wall(p, q, tall, cols, n(rows, 1), seed, () if far else holes, rise, far))
    if not far:
        for k, ((p, q), m) in enumerate(((f, 7), (b, 8), (le, 6), (sf, 5), (sr, 7), (sb, 4))):
            out.append(rubble(p, q, [0.0, 0.24, 0.46], m, 0.09, 25 + k))
    if far:
        for (p, q), h in ((f, door), (f, window), (sf, store)):
            out.append(mosaic([[(p[0] + h[i], h[j], p[1] + 0.05) for i, j in ((0, 2), (1, 2), (1, 3), (0, 3))]], [srgb(BOARD) * 0.62]))
    else:
        out += opening(*f, door, 0.2, 31) + opening(*f, window, 0.12, 32, "window") + opening(*sf, store, 0.2, 33)
        out += fallen(*sr, 0.0, [0.75, 0.9, 0.4, 0.0], 5, 0.44)
    out += gabled(x0, x1, z0, z1, 2.9, 0.85, n(10, 3), n(3, 0), 70, n=n(7, 1), rafters=n(4, 0), back=False, behind=1, even=n(0, 0.85))
    # built along x like the other, then turned to run front to back
    wing = gabled(-z2, -(z0 + 1.1), x1, x2, 2.2, 0.65, n(8, 3), n(2, 0), 80, n=n(5, 1), rafters=0, back=False, even=n(0, 0.85))
    out += put(wing, turn=(0, math.pi / 2, 0))
    # an open shed against the front of the house: poles, and brushwood laid on them
    top = [[(x, y - 0.05 * math.sin(x * 2) + 0.06 * noise((x, y, z), 0.5, 3), z) for x in np.linspace(x0 - 0.15, x0 + 2.35, n(6, 2))] for y, z in ((2.35, z1 + 0.02), (2.1, z1 + 1.0), (1.8, z1 + 2.05), (1.68, z1 + 2.07))[:: n(1, 2)]]
    out.append(sheet(top, 0x75603F, smooth=False).shade(lambda v: 0.6 + 0.65 * noise(v * (1, 1, 0.3), 0.22, 4)))
    for x in (x0 + 0.05, x0 + 1.15, x0 + 2.2)[:: n(1, 2)]:
        post = [(x, -0.6, z1 + 1.85), (x + 0.03, 1.0, z1 + 1.88), (x, 1.76, z1 + 1.84)][:: n(1, 2)]
        out.append(tube(post, [0.07, 0.06, 0.055][:: n(1, 2)], GREY_WOOD, n(4, 3), caps=False))
    # the yard, its gate standing ajar
    y0, y1, g0, g1 = x0 - 0.1, x1 + 0.35, -0.95, 0.45
    zf = 4.3
    out += yard_wall([(y0, z1), (y0, zf), (g0, zf)], 41, far=far) + yard_wall([(g1, zf), (y1, zf), (y1, z2)], 43, far=far)
    for x in (g0 + 0.02, g1 - 0.02):
        out.append(faces(box(0.16, 2.6, 0.18, GREY_WOOD, 0.9), 2, 3, 4, 5).move(x, -0.6, zf))
    if not far:
        out.append(box(1.95, 0.15, 0.2, GREY_WOOD).move((g0 + g1) / 2, 1.96, zf))
        rng = np.random.default_rng(9)
        planks = []
        for i in range(5):
            planks.append(faces(box(0.23, 1.62 + rng.uniform(-0.06, 0.06), 0.03, BOARD), 1, 2, 4).shade(lambda v: np.full(len(v), rng.uniform(0.7, 1.15))).move(0.13 + i * 0.245, 0.08, 0))
        for y in (0.4, 1.3):
            planks.append(faces(box(1.2, 0.1, 0.04, BOARD), 1, 2).move(0.62, y, -0.035))
        out += put(planks, g0 + 0.1, 0, zf - 0.05, (0, 1.05, 0))
        out += put([pithos(9).scale(0.9)], 0.2, -0.05, 1.1)
    else:
        out += put([pithos(4, True).scale(0.9)], 0.2, -0.05, 1.1)
    return out, 0.8


MODELS = {
    name: tidy(build)
    for name, build in {
        "arms1": greek_arms,
        "arms2": persian_arms,
        "jars": jars,
        "sacks": sacks,
        "wood": firewood,
        "kettle": kettle,
        "trough": trough,
        "picket": picket,
        "house1": house1,
        "house2": house2,
    }.items()
}
