"""The beasts: horses, mules, camels and oxen, and what they carry."""
import math

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

from common.dress import srgb, vertex_normals
from gear.kit import (BRONZE, GOAT_HAIR, INDIGO, MADDER, OAK, PINE, ROPE, WICKER, WOOL,
                      Piece, box, flesh, loft, noise, sheet, tube)

DUST, LEATHER, BLACK, HORN = 0x8A7C62, 0x3E2C1E, 0x17120F, 0x3B332A
#: how much a kept edge is worth against how flat the skin is there, when it is thinned
KEEP_FACTOR = 0.002


# ---------- helpers ----------
def ease(a, b, x):
    """0 below a, 1 above b (or the other way round when a > b)"""
    t = np.clip((np.asarray(x, dtype=np.float64) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def dye(piece, color, much):
    """Towards another colour, by `much` (0..1) at each point"""
    much = np.asarray(much, dtype=np.float64)[:, None]
    piece.color = piece.color * (1 - much) + srgb(color) * much
    return piece


def both(bones):
    """Each limb and its twin on the other side"""
    return [b for a in bones for b in (a, ((-a[0][0], *a[0][1:]), (-a[1][0], *a[1][1:]), *a[2:]))]


def thin(verts, tris, target, keep):
    """Fewer triangles, spending them where `keep` (0..1) is high: heads and legs, not flanks"""
    me = bpy.data.meshes.new("thin")
    me.from_pydata(verts.tolist(), [], tris.tolist())
    obj = bpy.data.objects.new("thin", me)
    bpy.context.scene.collection.objects.link(obj)
    group = obj.vertex_groups.new(name="keep")
    level = np.round((1 - np.clip(keep, 0, 1)) * 10).astype(int)
    for k in np.unique(level):
        group.add(np.flatnonzero(level == k).tolist(), k / 10, "REPLACE")
    mod = obj.modifiers.new("d", "DECIMATE")
    mod.ratio, mod.vertex_group, mod.vertex_group_factor = target / len(tris), "keep", KEEP_FACTOR
    ev = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = ev.to_mesh()
    out.calc_loop_triangles()
    v, t = np.array([p.co[:] for p in out.vertices]), np.array([p.vertices[:] for p in out.loop_triangles])
    ev.to_mesh_clear()
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(me)
    return v, t


class Hide(Piece):
    """An animal's skin, and rays onto it, so that straps, cloths and hair lie where the body is"""

    def __init__(self, bones, color, tris, keep, cell=0.02):
        v, t = flesh(bones, cell, 0.05, mirror=False)
        super().__init__(*thin(v, t, tris, keep(v)), color, smooth=True)
        self.tree = BVHTree.FromPolygons(self.verts.tolist(), self.tris.tolist())

    def relief(self, much=0.9):
        """Hollows darker and swellings lighter, so that muscle and bone show in a flat light"""
        n, t = vertex_normals(self.verts, self.tris), self.tris
        a = np.concatenate([t[:, 0], t[:, 1], t[:, 2], t[:, 1], t[:, 2], t[:, 0]])
        b = np.concatenate([t[:, 1], t[:, 2], t[:, 0], t[:, 0], t[:, 1], t[:, 2]])
        e = self.verts[b] - self.verts[a]
        long = np.maximum(np.linalg.norm(e, axis=1), 1e-6)
        count = np.maximum(np.bincount(a, minlength=len(n)), 1)
        bend = np.bincount(a, (n[a] * e).sum(axis=1) / long, len(n)) / count
        bend = 0.5 * bend + 0.5 * np.bincount(a, bend[b], len(n)) / count
        self.color = self.color * (1 - much * np.clip(bend + 0.12, -0.22, 0.38))[:, None]
        return self

    def out(self, start, way, lift=0.0):
        """From inside the body to its skin, and `lift` beyond"""
        way = np.asarray(way, dtype=np.float64)
        way = way / np.linalg.norm(way)
        hit = self.tree.ray_cast(tuple(start), tuple(way), 3.0)
        d = hit[3] if hit[0] is not None else 0.05
        return np.asarray(start, dtype=np.float64) + way * (d + lift)

    def side(self, x, y, z, lift=0.0):
        """The skin at (y, z) seen from the side x (+1 or -1); None where there is none"""
        hit = self.tree.ray_cast((x * 3.0, y, z), (-x, 0, 0), 3.0)
        return None if hit[0] is None else np.array([hit[0][0] + x * lift, y, z])


def band(hide, centre, axis, width, color, arc=(0, 360), steps=12, lift=0.012, up=(0, 1, 0)):
    """A strap round the body in the plane across `axis`; angles run from `up`"""
    axis = np.asarray(axis, dtype=np.float64)
    axis = axis / np.linalg.norm(axis)
    up = np.asarray(up, dtype=np.float64)
    up = up - axis * (up @ axis)
    up /= np.linalg.norm(up)
    across = np.cross(axis, up)
    rows = []
    for a in np.radians(np.linspace(*arc, steps + 1)):
        p = hide.out(centre, up * math.cos(a) + across * math.sin(a), lift)
        rows.append([p - axis * width / 2, p + axis * width / 2])
    return sheet(rows, color)


def ribbon(points, wide, width, color):
    """A flat strap through some points, `wide` the way its width runs"""
    p, w = np.asarray(points, dtype=np.float64), np.asarray(wide, dtype=np.float64)
    w = w / np.linalg.norm(w) * width / 2
    return sheet(np.stack([p - w, p + w], axis=1), color)


def patch(at, out, along, long, tall, bulge, color, sides=6, hide=None):
    """A small dome on the skin: an eye, a nostril. With `hide` its rim follows the skin"""
    at, out, along = (np.asarray(k, dtype=np.float64) for k in (at, out, along))
    out = out / np.linalg.norm(out)
    along = along - out * (along @ out)
    along /= np.linalg.norm(along)
    up = np.cross(out, along)
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)[:, None]
    v = np.concatenate([at + along * np.cos(a) * long + up * np.sin(a) * tall, [at]])
    if hide is not None:
        v = np.array([np.array(q) + np.array(n) * 0.0035 for q, n, *_ in (hide.tree.find_nearest(tuple(p)) for p in v)])
    v[-1] += out * bulge
    return Piece(v, [(k, (k + 1) % sides, sides) for k in range(sides)], color, smooth=True)


# ---------- equids ----------
class Head:
    """Where things are on a head: u from the poll (0) to the lips (1), v out of the face, x aside"""

    def __init__(self, poll, down, size):
        self.poll, self.size = np.array([0, *poll], dtype=np.float64), size
        self.along = np.array([0, -math.sin(down), math.cos(down)])
        self.face = np.array([0, math.cos(down), math.sin(down)])

    def at(self, u, v, x=0.0):
        return tuple(self.poll + (self.along * u + self.face * v + np.array([x, 0, 0])) * self.size)


def horse_head(h, heavy=1.0):
    s = h.size
    k = lambda u, v, x, u2, v2, x2, r, r2, flat, soft: (h.at(u, v, x), h.at(u2, v2, x2), r * s, r2 * s, flat, soft * s)  # noqa: E731
    return [
        k(0.05, -0.03, 0, 0.34, -0.02, 0, 0.135, 0.155, 0.86, 0.08),
        k(0.34, -0.02, 0, 0.62, -0.055, 0, 0.145 * heavy, 0.115 * heavy, 0.76, 0.08),
        k(0.62, -0.05, 0, 0.90, -0.085, 0, 0.11 * heavy, 0.085, 0.78, 0.06),
        k(0.20, -0.19, 0, 0.40, -0.20, 0, 0.155, 0.12, 0.62, 0.07),
        k(0.40, -0.21, 0, 0.88, -0.155, 0, 0.085, 0.055, 0.72, 0.06),
        *both([k(0.32, 0.03, 0.105, 0.38, 0.015, 0.10, 0.045, 0.04, 1.0, 0.04), k(0.92, -0.05, 0.035, 0.94, -0.06, 0.035, 0.062, 0.058, 0.9, 0.04)]),
        k(0.96, -0.13, 0, 0.97, -0.14, 0, 0.055, 0.05, 1.1, 0.04),
    ]


def ear(root, tip, front, width, color, inner, blunt=0.06):
    """A leaf rolled into a cup, open to `front`"""
    root, tip, front = (np.asarray(k, dtype=np.float64) for k in (root, tip, front))
    up = tip - root
    side = np.cross(up, front)
    side /= np.linalg.norm(side)
    fore = np.cross(side, up)
    fore /= np.linalg.norm(fore)
    rings = []
    for t, w in ((0, 0.55), (0.35, 1.0), (0.72, max(0.7, blunt * 1.6)), (1, blunt)):
        c = root + up * t - fore * width * 0.25 * math.sin(t * math.pi)
        w *= width / 2
        rings.append([c + side * w, c - fore * w * 0.2, c - side * w, c - fore * w * 1.1])
    ear_ = loft(rings, color, caps=False)
    if (np.cross(rings[1][1] - rings[1][0], up) @ fore) < 0:
        ear_.tris = ear_.tris[:, ::-1]
    return dye(ear_, inner, np.tile([0.15, 0.9, 0.15, 0.0], 4))


def hoof(at, size, tip=0.0, turn=0.0):
    a = np.linspace(0, 2 * math.pi, 8, endpoint=False)
    rings = [np.stack([np.sin(a) * rx, np.full(8, y), z + np.cos(a) * rz], axis=1) for y, z, rx, rz in ((0, 0.012, 0.062, 0.07), (0.075, -0.014, 0.046, 0.05))]
    p = loft(rings, HORN, caps=tip != 0, smooth=True)
    p.shade(lambda v: 1.25 - 5 * v[:, 1])
    dye(p, DUST, 0.55 * ease(0.06, 0, p.verts[:, 1]))
    return p.scale(size).turn(x=tip, y=turn).move(*at)


def fore(x, step=0.0, s=1.0, out=0.0):
    """A foreleg of a 1.5 m horse and its hoof's place; the foot `step` ahead of the leg at rest"""
    e, k, f, c = (x + 0.012, 0.90, 0.42), (x, 0.485, 0.462 + step * 0.55), (x + out, 0.205, 0.45 + step * 0.96), (x + out, 0.075, 0.51 + step)
    m = lambda p, dy=0, dz=0: (p[0] * s, (p[1] + dy) * s, (p[2] + dz) * s)  # noqa: E731
    r = lambda *a: [q * s for q in a]  # noqa: E731
    i = 1 if x > 0 else -1
    return [
        ((i * 0.075 * s, 1.34 * s, 0.36 * s), (i * 0.15 * s, 1.06 * s, 0.58 * s), *r(0.13, 0.115), 0.5, 0.06 * s),
        ((i * 0.15 * s, 1.05 * s, 0.57 * s), m(e, 0.03), *r(0.115, 0.105), 0.55, 0.05 * s),
        (m(e, 0.02, 0.01), m(k, 0.06, 0.004), *r(0.10, 0.049), 0.72, 0.04 * s),
        (m(k, 0.03, 0.008), m(k, -0.025, 0.008), *r(0.05, 0.044), 0.9, 0.025 * s),
        (m(k, -0.02, -0.006), m(f, 0.02, -0.008), *r(0.038, 0.036), 0.68, 0.02 * s),
        (m(f, 0, -0.006), m(f, -0.01, -0.004), *r(0.046, 0.044), 0.82, 0.02 * s),
        (m(f, -0.01), m(c, 0, -0.01), *r(0.036, 0.042), 0.95, 0.02 * s),
    ], ((c[0] * s, 0, (c[2] + 0.02) * s), s, 0.0)


def hind(x, step=0.0, s=1.0, rest=False):
    """A hind leg; `rest`: the weight off it, the hoof on its toe"""
    i = 1 if x > 0 else -1
    drop = -0.025 if rest else 0.0
    if rest:
        st, h, f, c = (i * 0.185, 0.90, -0.30), (x, 0.575, -0.60), (x, 0.235, -0.53), (x, 0.105, -0.485)
    else:
        st, h, f, c = (i * 0.18, 0.93, -0.36), (x, 0.565, -0.715 + step * 0.5), (x, 0.215, -0.70 + step), (x, 0.075, -0.635 + step)
    m = lambda p, dy=0, dz=0: (p[0] * s, (p[1] + dy) * s, (p[2] + dz) * s)  # noqa: E731
    r = lambda *a: [q * s for q in a]  # noqa: E731
    return [
        ((i * 0.13 * s, (1.20 + drop) * s, -0.52 * s), m(st, 0.04, -0.02), *r(0.23, 0.135), 0.5, 0.06 * s),
        ((i * 0.105 * s, (1.17 + drop) * s, -0.70 * s), m((i * 0.14, 0.84, h[2] + 0.075)), *r(0.12, 0.075), 0.72, 0.06 * s),
        ((i * 0.13 * s, (1.08 + drop) * s, -0.60 * s), m((i * 0.155, 0.86, (st[2] + h[2]) / 2 + 0.03)), *r(0.14, 0.085), 0.62, 0.06 * s),
        (m(st, 0, 0), m(h, 0.05, 0.02), *r(0.115, 0.05), 0.7, 0.045 * s),
        (m((x, 0.80, h[2] + 0.05)), m(h, 0.045, -0.052), *r(0.034, 0.03), 0.8, 0.03 * s),
        (m(h, 0.03, -0.022), m(h, -0.04, 0.0), *r(0.052, 0.046), 0.72, 0.025 * s),
        (m(h, -0.03, -0.004), m(f, 0.02, -0.006), *r(0.041, 0.037), 0.68, 0.02 * s),
        (m(f, 0, -0.006), m(f, -0.01, -0.004), *r(0.047, 0.045), 0.82, 0.02 * s),
        (m(f, -0.01), m(c, 0, -0.01), *r(0.037, 0.042), 0.95, 0.02 * s),
    ], ((c[0] * s, 0.052 * s if rest else 0, (c[2] + 0.02) * s), s, 0.75 if rest else 0.0)


def horse_trunk(s=1.0, withers=1.0, belly=1.0):
    k = lambda a, b, ra, rb, flat, soft=0.06: (tuple(q * s for q in a), tuple(q * s for q in b), ra * s, rb * s, flat, soft * s)  # noqa: E731
    return [
        k((0, 1.10, 0.42), (0, 1.095, 0.15), 0.315, 0.335, 0.62),
        k((0, 1.10, 0.15), (0, 1.13, -0.22), 0.325 * belly, 0.275 * belly, 0.80),
        k((0, 1.36, 0.44), (0, 1.33, 0.14), 0.12 * withers, 0.09, 0.62, 0.08),
        k((0, 1.27, -0.05), (0, 1.29, -0.40), 0.13, 0.17, 1.1, 0.08),
        *both([
            k((0.10, 1.28, -0.42), (0.085, 1.22, -0.68), 0.185, 0.125, 0.82),
            k((0.19, 1.32, -0.33), (0.18, 1.28, -0.37), 0.055, 0.06, 0.9, 0.07),
            k((0.075, 1.06, 0.60), (0.07, 0.95, 0.54), 0.12, 0.10, 0.8, 0.05),
        ]),
        k((0, 1.33, -0.70), (0, 1.29, -0.82), 0.055, 0.04, 0.8, 0.05),
    ]


def neck_of(points):
    """(y, z, half its depth, width for depth) from the shoulders to the poll"""
    return [((0, a[0], a[1]), (0, b[0], b[1]), a[2], b[2], (a[3] + b[3]) / 2, 0.08) for a, b in zip(points, points[1:])]


def face(hide, h, eye=(0.35, -0.015), nose=(0.93, -0.075), lids=0x1E1611, wide=1.0):
    """Eyes in the shade of their sockets, and nostrils"""
    out, k = [], h.size / 0.6
    for x in (1, -1):
        way = h.face * 0.25 + (x, 0, 0) + h.along * 0.1
        e = hide.out(h.at(*eye), (x, 0, 0))
        dye(hide, lids, 0.55 * ease(0.085 * k, 0.02 * k, np.linalg.norm(hide.verts - e, axis=1)))
        out.append(patch(e, way, h.along + h.face * 0.25, 0.026 * k, 0.018 * k, 0.009, 0x120B08, hide=hide))
        way = h.face * 0.45 + (x, 0, 0) + h.along * 0.35
        n = hide.out(h.at(*nose), way)
        out.append(patch(n, way, h.face + h.along * 0.6, 0.021 * k * wide, 0.011 * k, -0.002, 0x0B0807, 5, hide))
    return out


def crest_line(hide, points, lo, hi, n):
    """Along the top of the neck: places and the way up out of it"""
    p = np.array([(0, y, z) for y, z, *_ in points])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    out = []
    for t in np.linspace(lo, hi, n) * along[-1]:
        c = np.array([np.interp(t, along, p[:, k]) for k in range(3)])
        d = np.array([np.interp(t + 0.05, along, p[:, k]) - np.interp(t - 0.05, along, p[:, k]) for k in range(3)])
        d /= np.linalg.norm(d)
        up = np.array([0, d[2], -d[1]])
        out.append((hide.out(c, up), up))
    return out


def mane(hide, crest, fall, color, x=1, seed=3):
    """Hair thrown to one side of the neck, in locks of uneven length"""
    rng = np.random.default_rng(seed)
    rows = []
    for i, (c, up) in enumerate(crest):
        drop = fall * (0.7 + 0.6 * rng.random()) * (0.65 + 0.35 * math.sin(math.pi * (i + 1) / (len(crest) + 1)))
        row = [c - up * 0.04 - (x * 0.05, 0, 0), c + up * (0.016 + 0.012 * rng.random())]
        out = 0.0
        for t in (0.22, 0.55, 1.0):
            y, z = c[1] - drop * t, c[2] - 0.02 * t - 0.015 * rng.random()
            seen = [hide.side(x, y + k, z + j) for k in (-0.02, 0.03) for j in (-0.03, 0.03)]
            out = max([abs(q[0]) for q in seen if q is not None] + [out * 0.92])
            row.append(np.array([x * (out + 0.014 + 0.012 * rng.random()), y, z]))
        rows.append(row)
    m = sheet(rows, color)
    return m.shade(lambda v: 0.65 + 0.8 * noise(v * (1, 0.3, 1), 0.03, seed))


def hair_tail(path, radii, color, sides=6, seed=5):
    """A tail of hair down a path, ragged where it ends"""
    t = tube(path, radii, color, sides)
    k = noise(t.verts, 0.05, seed) - 0.5
    t.verts[:, 0] += k * 0.03
    t.verts[:, 2] += k * 0.03
    return t.shade(lambda v: 0.7 + 0.7 * noise(v * (1, 0.15, 1), 0.02, seed))


def outward(pieces):
    """Straps, cloths and hair facing away from the skin (the first piece), or they shade as if lit from within"""
    tree = pieces[0].tree
    for p in pieces[1:]:
        edges = {(int(t[k]), int(t[k - 1])) for t in p.tris for k in range(3)}
        if all((b, a) in edges for a, b in edges):
            continue  # a solid knows its own outside
        gap = p.verts - np.array([tree.find_nearest(tuple(v))[0][:] for v in p.verts])
        if ((gap * vertex_normals(p.verts, p.tris)).sum(axis=1) > 0).mean() < 0.4:
            p.tris = p.tris[:, ::-1]
    return pieces


def posed(pieces, pivot, yaw, reach, spare=None):
    """The neck and head swung aside: from the pivot (y, z) on, more the further along. `spare`
    says which points stay put although they are as far forward: the forelegs"""
    for p in outward(pieces):
        d = np.hypot(p.verts[:, 1] - pivot[0], p.verts[:, 2] - pivot[1])
        w = ease(0, reach, d) * (p.verts[:, 2] > pivot[1])
        if spare is not None:
            w = w * ~spare(p.verts)
        a = yaw * w
        x, z = p.verts[:, 0].copy(), p.verts[:, 2] - pivot[1]
        p.verts[:, 0], p.verts[:, 2] = x * np.cos(a) + z * np.sin(a), pivot[1] - x * np.sin(a) + z * np.cos(a)
    return pieces


def kept(*places):
    """How dearly triangles are held: `places` are (centre, radius, weight); legs count by themselves"""
    def keep(v):
        out = np.full(len(v), 0.02)
        for c, r, w in places:
            out = np.maximum(out, w * ease(r, r * 0.6, np.linalg.norm(v - np.asarray(c), axis=1)))
        return out
    return keep


def horse_keep(h, s=1.0):
    """Triangles go to the legs below the body and to the head"""
    nose = np.array(h.at(0.5, -0.05))
    return lambda v: np.maximum(0.9 * ease(0.80 * s, 0.62 * s, v[:, 1]), 0.75 * ease(0.62 * h.size, 0.42 * h.size, np.linalg.norm(v - nose, axis=1))) + 0.02


def equid_coat(p, h, s, light, points, sock=0.93, muzzle=0.75, mottle=0.28, size=0.16):
    """The coat: mottled, paler under the belly, dark below the knee and at the lips"""
    v = p.verts
    p.relief().shade(lambda v: 1 - mottle / 2 + mottle * noise(v, size, 2))
    p.shade(lambda v: 1 - 0.16 * ease(0.10, 0.0, np.abs(v[:, 0])) * (v[:, 1] > 1.2 * s))
    dye(p, DUST, 0.20 * ease(0.4, 0.95, noise(v, 0.22 * s, 11)) * (v[:, 1] > 0.6 * s))
    dye(p, light, 0.5 * ease(1.0 * s, 0.80 * s, v[:, 1]) * ease(0.66 * s, 0.78 * s, v[:, 1]))
    leg = ease(0.66 * s, 0.50 * s, v[:, 1] + 0.05 * noise(v, 0.05, 4)) * (np.linalg.norm(v - np.array(h.at(0.5, -0.05)), axis=1) > h.size * 0.62)
    dye(p, points, sock * leg)
    dye(p, DUST, leg * (0.04 + 0.42 * ease(0.28, 0.03, v[:, 1])) * (0.5 + noise(v, 0.06, 9)))
    u = (v - h.poll) @ h.along / h.size
    near = np.linalg.norm(v - np.array(h.at(0.5, -0.05)), axis=1) < h.size * 0.62
    dye(p, points, muzzle * near * ease(0.60, 0.88, u))
    return p


def draped(hide, mid, zs, drop, angles=(22, 42, 60, 78), lift=0.014, falls=2):
    """A cloth over the back, hanging clear where the ribs turn under: rows by z, columns from
    its right edge over the spine to its left. `mid`: the height the ribs are widest at"""
    half = []
    for x in (1, -1):
        cols = []
        for z in zs:
            line, far = [hide.out((0, mid, z), (0, 1, 0), lift)], 0
            for a in np.radians(angles):
                line.append(hide.out((0, mid, z), (x * math.sin(a), math.cos(a), 0), lift))
                far = max(far, abs(line[-1][0]))
            low = line[-1].copy()
            for f in np.linspace(0, 1, falls + 1)[1:]:
                y = low[1] + (drop - low[1]) * f
                at = hide.side(x, y, z)
                far = max(far * 0.995, abs(at[0]) + lift - 0.002 if at is not None else 0)
                line.append(np.array([x * far, y + 0.008 * math.sin(z * 40), z]))
            cols.append(line)
        half.append(np.array(cols))
    return np.concatenate([half[0][:, ::-1], half[1][:, 1:]], axis=1)


def worn(seed, size=0.05, much=0.5):
    return lambda v: 1 - much / 2 + much * noise(v, size, seed)


def saddle_cloth(hide, mid, z0, z1, drop, color, edge, fringe):
    """A bordered, fringed cloth"""
    zs = np.linspace(z0, z1, 6)
    grid = draped(hide, mid, zs, drop)
    base = sheet(grid, color).shade(worn(7))
    # woven in bands, sun-faded over the back and dirty along the hem
    line = np.tile(np.arange(grid.shape[1]), grid.shape[0])
    base.color *= (1 - 0.22 * (line % 2))[:, None]
    dye(base, DUST, 0.22 * ease(1.25, 1.45, base.verts[:, 1]) + 0.3 * ease(drop + 0.18, drop, base.verts[:, 1]) * noise(base.verts, 0.08, 4))
    out = [base]
    lift = lambda g, k=0.005: g + np.array([0, 0.4, 0]) * k + np.sign(g[..., :1]) * np.array([k, 0, 0])  # noqa: E731
    for g in (grid[:, ::-1], grid):
        e, up = g[:, -1:], g[:, -2:-1]
        out.append(sheet(lift(np.concatenate([e + (up - e) * 0.42, e], axis=1)), edge).shade(worn(3, 0.03)))
        # the fringe: a tooth to every hand's breadth, thin enough to read as threads
        n = 13
        t = np.linspace(0, len(zs) - 1, n * 2 + 1)
        low = np.stack([np.interp(t, np.arange(len(zs)), g[:, -1, k]) for k in range(3)], axis=1)
        low[1::2, 1] -= 0.06
        out.append(Piece(low, [(2 * k, 2 * k + 1, 2 * k + 2) for k in range(n)], fringe).shade(worn(1, 0.02)))
    for a, b in ((0, 1), (-1, -2)):
        out.append(sheet(lift(np.stack([grid[a], grid[a] + (grid[b] - grid[a]) * 0.35])), edge).shade(worn(3, 0.03)))
    return out


def sack(length, r, color, seed, sides=8, far=False, tied=True):
    """A full sack lying along z, settled and lumpy, nipped where the ropes go (a fifth and seven
    tenths along), its mouth gathered and tied at the front"""
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    out = []
    for k, w in ((0, 0.5), (0.2, 0.9), (0.7, 0.93), (1, 0.4)) if far else ((0, 0.42), (0.055, 0.82), (0.2, 0.92), (0.45, 1.05), (0.7, 0.90), (0.88, 0.84), (1, 0.42)):
        q = np.full(sides, w * r)
        if k == 0.88:
            q = q * (1 + 0.14 * np.cos(a * 3 + seed))
        out.append(np.stack([np.cos(a) * q, np.sin(a) * q * 0.92, np.full(sides, (k - 0.5) * length)], axis=1))
    if tied and not far:
        c = out[-1].mean(axis=0) + (0, 0, 0.03)
        out[-1] = c + (out[-1] * (1, 1, 0) - c * (1, 1, 0)) * 0.34 * (1, 1, 0)
        flare = (out[-1] - c) * (2.4 + 0.8 * np.cos(a * 2 + seed))[:, None]
        out.append(c + flare + (0, 0, r * 0.32))
    p = loft(out, color)
    n = noise(p.verts, r * 0.7, seed) - 0.5
    p.verts = p.verts * (1 + 0.5 * n[:, None] * (1, 1, 0.12))
    # it hangs: fuller below, flatter above
    p.verts[:, 1] -= 0.14 * r * (1 - (p.verts[:, 0] / r) ** 2)
    ring = np.minimum(np.arange(len(p.verts)) // sides, len(out) - 1)
    p.shade(lambda v: 1 + 0.9 * n)
    if not far:
        p.shade(lambda v: np.where((ring == 6) | (ring == 2) | (ring == 4), 0.8, 1.0))
    dye(p, DUST, 0.5 * noise(p.verts, 0.12, seed + 2) * ease(r * 0.4, -r, p.verts[:, 1]))
    return p.shade(worn(seed + 1, 0.07, 0.4)).shade(lambda v: 0.8 + 0.2 * ease(-r, r * 0.3, v[:, 1]))


def roll(length, r, color, stripe, seed, sides=7, far=False, droop=0.0):
    """Cloth rolled up, along z, nipped by its cords, the ends hanging by `droop`"""
    z = np.array([-0.5, 0, 0.5] if far else [-0.5, -0.47, -0.27, 0.0, 0.22, 0.47, 0.5]) * length
    path = [(0.10 * r * math.sin(9 * q + seed), -droop * (2 * q / length) ** 2, q) for q in z]
    p = tube(path, r * np.array([0.9, 1, 0.9] if far else [0.74, 0.98, 0.86, 1.04, 0.86, 1.0, 0.72]), color, sides)
    n = noise(p.verts, r * 0.9, seed) - 0.5
    p.verts[:, :2] += (p.verts[:, :2] - [(0, 0)]) * n[:, None] * 0.35
    k = np.arange(len(p.verts)) % sides
    dye(p, stripe, np.where(np.arange(len(p.verts)) < sides * len(z), 0.55 * (k % 3 == 0), 0.6) * (0 if far else 1))
    return p.shade(lambda v: 1 + 0.7 * n).shade(worn(seed, 0.06, 0.5))


def lash(parts, centre, axis, r=0.011, sides=3, rays=72, color=ROPE):
    """A rope drawn tight round some pieces, in the plane across `axis`"""
    v, t, base = [], [], 0
    for p in parts:
        v.append(p.verts), t.append(p.tris + base)
        base += len(p.verts)
    tree = BVHTree.FromPolygons(np.concatenate(v).tolist(), np.concatenate(t).tolist())
    axis = np.asarray(axis, dtype=np.float64) / np.linalg.norm(axis)
    e1 = np.cross(axis, (0, 1, 0))
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(axis, e1)
    pts = []
    for a in np.linspace(0, 2 * math.pi, rays, endpoint=False):
        way = e1 * math.cos(a) + e2 * math.sin(a)
        hit = tree.ray_cast(tuple(np.asarray(centre) + way * 3), tuple(-way), 3.0)
        if hit[0] is not None:
            d = (3 - hit[3]) + r * 0.8
            pts.append((d * math.cos(a), d * math.sin(a)))
    pts = sorted(pts)

    def half(line):
        out = []
        for p in line:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]) <= 0.002:
                out.pop()
            out.append(p)
        return out[:-1]

    loop = half(pts) + half(pts[::-1])
    path = [np.asarray(centre) + e1 * x + e2 * y for x, y in [*loop, loop[0]]]
    return tube(path, r, color, sides, caps=False)


def halter(hide, h, color, brow=0.15, nose=0.62, width=0.024, chin=-0.07):
    """Noseband, cheek straps and a strap behind the ears"""
    w = width * h.size / 0.6
    out = [band(hide, h.at(nose, chin), h.along, w, color, steps=9, lift=0.011, up=h.face)]
    for x in (1, -1):
        line = [hide.out(h.at(u, v), (x, 0, 0), 0.010) for u, v in ((nose, chin - 0.01), (0.40, -0.10), (0.20, -0.06), (0.05, 0.0))]
        out.append(ribbon(line, h.face, w, color))
    out.append(band(hide, h.at(0.03, -0.05), h.along * 0.9 + h.face * 0.3, w, color, (-75, 75), 4, 0.012, h.face))
    if brow:
        out.append(band(hide, h.at(brow, -0.03), h.along, w, color, (-85, 85), 6, 0.012, h.face))
    return out


# ---------- the horses ----------
def horse(far, coat, light, points, neck, h, legs, tris, hair, *, heavy=1.0, s=1.0, trunk=(), cell=0.0165, ears=(0.15, 0.075), back=0.0, mane_=0.2,
          sock=0.93, muzzle=0.75, mottle=0.28, size=0.16, tail=None):
    """The beast without its harness: its hide first, then all the rest of it"""
    bones = horse_trunk(s, *trunk) + neck_of(neck) + horse_head(h, heavy) + [b for leg, _ in legs for b in leg]
    if far:
        for _, (at, size_, _) in legs:
            bones.append(((at[0], 0.045, at[2] - 0.02), (at[0], 0.03, at[2] + 0.03), 0.052 * size_, 0.05 * size_, 0.95, 0.02))
    hide = Hide(bones, coat, tris, horse_keep(h, s), 0.03 if far else cell)
    hide.verts[:, 1] = np.maximum(hide.verts[:, 1], 0)
    equid_coat(hide, h, s, light, points, sock, muzzle, mottle, size)
    out = [hide]
    tail = tail or ([(0, 1.31, -0.79), (0, 1.25, -0.86), (0, 1.10, -0.885), (0, 0.88, -0.88), (0.01, 0.66, -0.87), (0.02, 0.46, -0.86)], [0.035, 0.045, 0.055, 0.066, 0.055, 0.012])
    path, radii = [tuple(k * s for k in p) for p in tail[0]], [r * s for r in tail[1]]
    if far:
        out.append(hair_tail(path[1::2], radii[1::2], hair, 3))
    else:
        out += face(hide, h)
        out += [hoof(*foot) for _, foot in legs]
        out.append(hair_tail(path, radii, hair))
    crest = crest_line(hide, neck, 0.16, 0.98, 5 if far else 11)
    if mane_ > 0:
        if far:
            rows = []
            for c, up in crest:
                row = [c + up * 0.03 - (0.05, 0, 0)]
                for y in (c[1] - mane_ * 0.3, c[1] - mane_ * 0.8):
                    at = hide.side(1, y, c[2])
                    row.append(np.array([(at[0] if at is not None else 0.05) + 0.045, y, c[2] - 0.02]))
                rows.append(row)
            out.append(sheet(rows, hair))
        else:
            out.append(mane(hide, crest, mane_, hair))
            out.append(forelock(hide, h, hair))
    else:
        out.append(roach(crest, -mane_, hair))
    long, wide = ears
    for x in (1, -1):
        r = np.array(h.at(0.03, 0.07, x * 0.085))
        up = -h.along * (0.75 + back) + h.face * (0.65 - back) + (x * 0.3, 0, 0)
        tip = r + up / np.linalg.norm(up) * long
        if far:
            side = np.cross(up, (0, 0, 1.0)) * wide * 0.5
            out.append(Piece([r - side, r + side, tip], [(0, 1, 2)], coat))
        else:
            out.append(dye(ear(r, tip, (x * 0.6, 0.1, 1), wide, coat, points), points, np.repeat([0, 0, 0.3, 0.8], 4)))
    return out, hide


def roach(crest, tall, color):
    """A short mane standing up, as a mule's is clipped"""
    rows = []
    for i, (c, up) in enumerate(crest):
        k = tall * (0.45 + 0.55 * math.sin(math.pi * min(1, (i + 0.7) / (len(crest) - 0.5))))
        rows.append([c - up * 0.012 + (0.02, 0, 0), c + up * k + (0.004, 0, 0), c - up * 0.012 - (0.02, 0, 0)])
    return sheet(rows, color).shade(lambda v: 0.75 + 0.6 * noise(v, 0.02, 4))


def forelock(hide, h, color):
    rows = []
    for u, w, lift in ((-0.03, 0.05, 0.02), (0.10, 0.062, 0.024), (0.24, 0.045, 0.02), (0.34, 0.006, 0.012)):
        c = np.array(hide.out(h.at(u + 0.03, -0.03), h.face, lift))
        sway = np.array([0.10 * max(u, 0) * h.size, 0, 0])
        rows.append([c + sway + (-w * h.size, 0, 0) - h.face * 0.014, c + sway, c + sway + (w * 0.8 * h.size, 0, 0) - h.face * 0.014])
    return sheet(rows, color).shade(lambda v: 0.75 + 0.6 * noise(v, 0.02, 4))


def horse1(far):
    neck = [(1.20, 0.46, 0.30, 0.58), (1.42, 0.70, 0.225, 0.58), (1.635, 0.875, 0.178, 0.60), (1.815, 1.00, 0.125, 0.68)]
    h = Head((1.87, 1.02), math.radians(52), 0.63)
    legs = [fore(0.14, 0.0), fore(-0.14, 0.08), hind(0.145, 0.06), hind(-0.145, -0.05)]
    # the tail bound up halfway, as the reliefs have it
    tail = ([(0, 1.31, -0.79), (0, 1.25, -0.86), (0, 1.10, -0.89), (0, 0.95, -0.89), (0, 0.84, -0.89), (0.005, 0.70, -0.885), (0.01, 0.54, -0.875)], [0.035, 0.045, 0.058, 0.055, 0.032, 0.056, 0.010])
    out, hide = horse(far, 0x5A3824, 0x80593A, BLACK, neck, h, legs, 235 if far else 1530, BLACK, heavy=1.06, trunk=(1.0, 1.04), tail=tail)
    if far:
        out.append(sheet(draped(hide, 1.15, np.linspace(0.30, -0.27, 2), 0.95, (35, 70), 0.05, 1), 0x62382F))
    else:
        out += saddle_cloth(hide, 1.15, 0.30, -0.27, 0.98, 0x6E362B, 0x353E4B, 0x8E7040)
        out.append(band(hide, (0, 1.12, 0.10), (0, 0, 1), 0.07, LEATHER, (112, 248), 8))
        out.append(band(hide, (0, 1.14, 0.35), (0, 1, 0.12), 0.045, LEATHER, (-100, 100), 16, 0.018, up=(0, 0, 1)))
        out.append(tube([(0, 0.86, -0.892), (0, 0.82, -0.888)], 0.041, MADDER, 6, caps=False))
        out += halter(hide, h, LEATHER)
        for x in (1, -1):
            bit = hide.out(h.at(0.80, -0.13), (x, 0, 0), 0.004)
            out.append(patch(bit, (x, 0, 0), h.along, 0.028, 0.028, 0.012, BRONZE))
            lie = [hide.side(x, 1.49, 0.80, 0.022), hide.side(x, 1.50, 0.70, 0.024), hide.side(x, 1.52, 0.60, 0.024)]
            out.append(ribbon([bit, bit * 0.5 + lie[0] * 0.5 - (0, 0.05, 0), *lie, crest_line(hide, neck, 0.2, 0.3, 2)[0][0]], (0, 0.8, 0.5), 0.018, LEATHER))
    return posed(out, (1.25, 0.55), 0.22, 0.7), 0.25


def horse2(far):
    neck = [(1.16, 0.46, 0.29, 0.56), (1.04, 0.70, 0.21, 0.54), (0.89, 0.86, 0.15, 0.56), (0.72, 0.94, 0.115, 0.68)]
    h = Head((0.69, 0.98), math.radians(68), 0.62)
    legs = [fore(0.135, 0.17), fore(-0.135, -0.09), hind(0.14, -0.05), hind(-0.14, 0.12)]
    tail = ([(0, 1.31, -0.79), (0, 1.25, -0.86), (0.0, 1.10, -0.885), (0.02, 0.88, -0.88), (0.045, 0.66, -0.86), (0.08, 0.40, -0.84)], [0.035, 0.045, 0.055, 0.066, 0.058, 0.012])
    out, hide = horse(far, 0x6C4F36, 0x8C7052, 0x36251A, neck, h, legs, 250 if far else 1690, 0x4E3220, sock=0.55, muzzle=0.55, tail=tail, trunk=(1.0, 1.08))
    # a white sock behind and a blaze
    v = hide.verts
    dye(hide, 0xA89C88, 0.8 * ease(0.34, 0.24, v[:, 1] + 0.05 * noise(v, 0.05, 5)) * (v[:, 0] < 0) * (v[:, 2] < 0))
    d = (v - h.poll) / h.size
    dye(hide, 0xA89C88, 0.8 * ease(0.08, 0.015, np.abs(v[:, 0]) / h.size + 0.03 * noise(v, 0.06, 8)) * ease(0.2, 0.32, d @ h.along) * ease(0.02, 0.06, d @ h.face + 0.14 * ease(0.4, 0.9, d @ h.along)) * (np.linalg.norm(d, axis=1) < 1.2))
    return posed(out, (1.2, 0.55), -0.25, 0.75, lambda v: (v[:, 2] < 0.80) & (v[:, 1] < 0.80) & (np.abs(v[:, 0]) > 0.06)), 0.25


def horse3(far):
    neck = [(1.18, 0.46, 0.29, 0.56), (1.24, 0.76, 0.215, 0.54), (1.29, 0.98, 0.155, 0.56), (1.34, 1.14, 0.115, 0.68)]
    h = Head((1.38, 1.18), math.radians(60), 0.62)
    legs = [fore(0.135, 0.02), fore(-0.135, -0.03), hind(0.14, 0.0), hind(-0.14, rest=True)]
    out, _ = horse(far, 0x777065, 0x8B8274, 0x302C28, neck, h, legs, 250 if far else 1682, 0x4A4642, sock=0.75, muzzle=0.85, mottle=0.8, size=0.075)
    return posed(out, (1.2, 0.55), 0.42, 0.75), 0.25


# ---------- the mules ----------
def longears(hide, h, s, cream):
    """A pale muzzle and rings round the eyes, as nearly every donkey and many mules have"""
    d = (hide.verts - h.poll) / h.size
    u, near = d @ h.along, np.linalg.norm(d - (h.along * 0.5 - h.face * 0.05), axis=1) < 0.65
    dye(hide, cream, 0.75 * near * ease(0.70, 0.82, u))
    for x in (1, -1):
        eye = np.linalg.norm(hide.verts - hide.out(h.at(0.35, -0.015), (x, 0, 0)), axis=1) / h.size
        dye(hide, cream, 0.6 * ease(0.13, 0.06, eye))
    return hide


def sawbuck(z0, z1, ridge, wide, low, color=OAK):
    """A wooden pack saddle: two crossed trees over the spine, pegged to boards along the ribs"""
    out = []
    for z in (z0, z1):
        for x in (1, -1):
            out.append(tube([(x * wide, low, z), (-x * 0.17, ridge + 0.10, z + x * 0.018)], [0.026, 0.021], color, 4))
    for x in (1, -1):
        for y, w in ((low + 0.07, 0.12),):
            k = (y - low) / (ridge + 0.10 - low)
            b = box(0.02, w, z0 - z1 + 0.18, PINE)
            out.append(b.move(0, -w / 2, (z0 + z1) / 2).turn(z=x * 0.72).move(x * (wide * (1 - k) - 0.17 * k + 0.004), y, 0))
    return [p.shade(worn(6, 0.04, 0.7)) for p in out]


def pannier(at, r, tall, seed, far=False):
    """A deep basket, its weave told by bands of light and dark, with a cloth-wrapped load standing out of it"""
    prof = [(0.62, 0), (0.80, 0.11), (0.88, 0.25), (0.96, 0.40), (0.98, 0.55), (1.03, 0.70), (1.02, 0.84), (1.10, 0.94), (1.06, 1.0), (0.9, 0.94)]
    if far:
        prof = [prof[0], prof[4], prof[8]]
    n = 5 if far else 9
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    p = loft([np.stack([np.sin(a) * r * q * 0.72, np.full(n, y * tall), np.cos(a) * r * q * 1.2], axis=1) for q, y in prof], WICKER, caps=far)
    ring = np.repeat(np.arange(len(prof)), n)
    if not far:
        p.color *= (0.62 + 0.42 * (ring % 2) + 0.14 * (np.tile(np.arange(n), len(prof)) % 2))[:, None]
        p.shade(worn(seed, 0.04, 0.4))
    top = []
    if not far:
        b = sack(r * 1.9, r * 0.62, 0x9A8A6A, seed, 6, tied=False).scale(1, 0.8, 1).move(0, tall * 0.99, 0)
        top = [b]
    return [q.move(*at) for q in (p, *top)]


def mule1(far):
    s = 0.9
    neck = [(1.05, 0.42, 0.255, 0.54), (1.21, 0.66, 0.185, 0.54), (1.38, 0.83, 0.138, 0.58), (1.54, 0.94, 0.105, 0.70)]
    h = Head((1.60, 0.965), math.radians(52), 0.60)
    legs = [fore(0.14, 0.05, s), fore(-0.14, -0.03, s), hind(0.14, -0.03, s), hind(-0.14, 0.06, s)]
    tail = ([(0, 1.30, -0.79), (0, 1.24, -0.86), (0, 1.08, -0.875), (0, 0.88, -0.87), (-0.01, 0.62, -0.855), (-0.02, 0.44, -0.85)], [0.03, 0.03, 0.034, 0.055, 0.05, 0.010])
    out, hide = horse(far, 0x44342A, 0x725A42, 0x1D1612, neck, h, legs, 175 if far else 1000, 0x1D1612, s=s, trunk=(0.75, 0.97), ears=(0.27, 0.085), back=-0.2, mane_=-0.05, tail=tail, sock=0.85, muzzle=0.0)
    longears(hide, h, s, 0x9A8462)
    load = []
    if far:
        load.append(sheet(draped(hide, 1.03, np.linspace(0.33, -0.33, 2), 0.95, (50,), 0.03, 1), 0x76694F))
        load += pannier((0.40, 0.74, 0.02), 0.25, 0.44, 1, True)
        load.append(sack(0.74, 0.21, 0x93866A, 4, 5, True).move(-0.40, 1.02, 0.0))
        load.append(roll(0.90, 0.12, GOAT_HAIR, GOAT_HAIR, 3, 4, True).move(0, 1.43, 0.0))
        return posed(out + load, (1.1, 0.5), -0.15, 0.7), 0.25
    pad = sheet(draped(hide, 1.03, np.linspace(0.33, -0.33, 4), 0.95, (32, 66), 0.022, 1), 0x76694F).shade(worn(3, 0.06, 0.6))
    trees = sawbuck(0.20, -0.18, 1.46, 0.27, 1.12)
    load += pannier((0.42, 0.74, 0.02), 0.25, 0.44, 1)
    load.append(sack(0.80, 0.185, 0xA39371, 4).scale(0.88, 1, 1).move(-0.39, 0.92, -0.01))
    load.append(sack(0.72, 0.165, 0x7E715B, 8, 7).scale(0.88, 1, 1).turn(y=math.pi).move(-0.37, 1.20, -0.05))
    load.append(roll(0.92, 0.105, GOAT_HAIR, 0x6A5A46, 3, droop=0.05).turn(y=0.06).move(0.0, 1.525, -0.02))
    out += [pad, *trees, *load]
    out += [lash([hide, *load], (0, 1.1, z), (0, 0, 1)) for z in (0.15, -0.23)]
    out.append(band(hide, (0, 1.05, 0.33), (0, 1, 0.1), 0.05, LEATHER, (-95, 95), 11, 0.02, up=(0, 0, 1)))
    out.append(band(hide, (0, 0.98, -0.48), (0, 1, 0.05), 0.05, LEATHER, (-100, 100), 11, 0.024, up=(0, 0, -1)))
    out += halter(hide, h, ROPE, brow=0, width=0.02)
    chin = np.array(h.at(0.62, -0.26))
    # the lead thrown back over the neck and made fast to the saddle
    line = [hide.side(-1, y, z, 0.016) for y, z in ((1.36, 0.80), (1.33, 0.68), (1.33, 0.54), (1.33, 0.42))]
    out.append(tube([chin, (chin + line[0]) / 2 - (0.02, 0.07, 0), *line, (-0.24, 1.24, 0.21)], 0.009, ROPE, 3, caps=False))
    return posed(out, (1.1, 0.5), -0.15, 0.7), 0.25


def mule2(far):
    s = 0.76
    neck = [(0.86, 0.36, 0.205, 0.54), (0.88, 0.58, 0.145, 0.54), (0.88, 0.75, 0.11, 0.58), (0.87, 0.88, 0.088, 0.74)]
    h = Head((0.89, 0.92), math.radians(62), 0.52)
    legs = [fore(0.15, -0.04, s), fore(-0.15, 0.08, s), hind(0.15, 0.06, s), hind(-0.15, -0.05, s)]
    tail = ([(0, 1.30, -0.79), (0, 1.22, -0.855), (0, 1.00, -0.87), (0.01, 0.80, -0.865), (0.02, 0.62, -0.855), (0.03, 0.44, -0.85)], [0.028, 0.022, 0.018, 0.02, 0.042, 0.010])
    out, hide = horse(far, 0x786B5B, 0xA39682, 0x4A4138, neck, h, legs, 215 if far else 1590, 0x2C2620, s=s, trunk=(0.5, 1.1), ears=(0.25, 0.085), back=-0.05, mane_=-0.045, tail=tail, sock=0.35, muzzle=0.0, mottle=0.35)
    longears(hide, h, s, 0xB5A892)
    v = hide.verts
    # the dark cross: down the spine and over the shoulders
    if far:
        dye(hide, 0x3E362D, 0.5 * ease(0.06, 0.015, np.abs(v[:, 0])) * (v[:, 1] > 0.92) * (v[:, 2] < 0.4))
    else:
        spine = [hide.out((0, 0.85, z), (0, 1, 0), 0.004) for z in np.linspace(0.32, -0.60, 9)]
        out.append(ribbon(spine, (1, 0, 0), 0.028, 0x3E362D).shade(worn(2, 0.05, 0.6)))
        out.append(band(hide, (0, 0.85, 0.25), (0, 0, 1), 0.034, 0x3E362D, (-62, 62), 8, 0.004).shade(worn(2, 0.05, 0.6)))
    return posed(out, (0.9, 0.42), 0.35, 0.6, lambda v: (v[:, 2] < 0.62) & (v[:, 1] < 0.62)), 0.2


# ---------- the camels ----------
def lowered(bones, dy):
    return [((a[0], a[1] + dy, a[2]), (b[0], b[1] + dy, b[2]), *rest) for a, b, *rest in bones]


def camel_trunk():
    return [
        ((0, 1.42, 0.34), (0, 1.41, 0.05), 0.385, 0.375, 0.62, 0.07),
        ((0, 1.42, 0.05), (0, 1.50, -0.42), 0.37, 0.215, 0.74, 0.07),
        ((0, 1.56, -0.32), (0, 1.50, -0.68), 0.185, 0.12, 0.95, 0.08),
        ((0, 1.72, 0.38), (0, 1.74, 0.16), 0.13, 0.15, 0.62, 0.08),
        ((0, 1.76, 0.12), (0, 1.80, -0.30), 0.20, 0.17, 0.66, 0.10),
        ((0, 1.90, -0.04), (0, 1.95, -0.12), 0.165, 0.135, 0.62, 0.10),
        ((0, 1.03, 0.36), (0, 1.02, 0.28), 0.075, 0.075, 1.3, 0.05),
        *both([((0.07, 1.42, 0.60), (0.06, 1.28, 0.54), 0.14, 0.11, 0.8, 0.06), ((0.16, 1.62, -0.38), (0.13, 1.58, -0.52), 0.06, 0.08, 0.9, 0.06)]),
        ((0, 1.56, -0.72), (0, 1.52, -0.80), 0.05, 0.035, 0.9, 0.05),
    ]


def camel_fore(x, step=0.0):
    i = 1 if x > 0 else -1
    k, f, c = (x, 0.69, 0.43 + step * 0.5), (x, 0.20, 0.415 + step * 0.95), (x, 0.08, 0.465 + step)
    return [
        ((i * 0.085, 1.70, 0.36), (i * 0.165, 1.36, 0.54), 0.13, 0.12, 0.5, 0.06),
        ((i * 0.165, 1.35, 0.53), (i * 0.175, 1.19, 0.37), 0.12, 0.105, 0.6, 0.05),
        ((i * 0.175, 1.21, 0.38), (k[0], 0.76, k[2]), 0.105, 0.052, 0.75, 0.04),
        ((k[0], 0.73, k[2] + 0.008), (k[0], 0.655, k[2] + 0.01), 0.071, 0.062, 0.95, 0.025),
        ((k[0], 0.65, k[2] - 0.004), (f[0], 0.22, f[2] - 0.005), 0.043, 0.039, 0.8, 0.02),
        (f, (f[0], 0.185, f[2] + 0.004), 0.052, 0.050, 0.95, 0.025),
        (f, c, 0.040, 0.044, 1.0, 0.02),
        ((c[0], 0.036, c[2] - 0.045), (c[0], 0.030, c[2] + 0.075), 0.038, 0.034, 2.5, 0.022),
    ], (c[0], c[2] + 0.105)


def camel_hind(x, step=0.0):
    i = 1 if x > 0 else -1
    h, f, c = (x, 0.77, -0.74 + step * 0.5), (x, 0.20, -0.71 + step), (x, 0.08, -0.65 + step)
    return [
        ((i * 0.115, 1.54, -0.52), (i * 0.18, 1.22, -0.40), 0.175, 0.125, 0.55, 0.06),
        ((i * 0.095, 1.50, -0.66), (i * 0.14, 1.10, -0.60), 0.115, 0.075, 0.7, 0.06),
        ((i * 0.18, 1.22, -0.41), (h[0], 0.82, h[2] + 0.02), 0.115, 0.055, 0.68, 0.045),
        ((x, 1.02, h[2] + 0.07), (h[0], 0.83, h[2] - 0.05), 0.036, 0.032, 0.85, 0.03),
        ((h[0], 0.80, h[2] - 0.022), (h[0], 0.73, h[2]), 0.064, 0.054, 0.8, 0.025),
        ((h[0], 0.74, h[2] - 0.002), (f[0], 0.22, f[2] - 0.005), 0.044, 0.039, 0.78, 0.02),
        (f, (f[0], 0.185, f[2] + 0.004), 0.052, 0.050, 0.95, 0.025),
        (f, c, 0.040, 0.044, 1.0, 0.02),
        ((c[0], 0.036, c[2] - 0.045), (c[0], 0.030, c[2] + 0.065), 0.037, 0.033, 2.35, 0.022),
    ], (c[0], c[2] + 0.095)


def camel_head(h):
    s = h.size
    k = lambda u, v, x, u2, v2, x2, r, r2, flat, soft: (h.at(u, v, x), h.at(u2, v2, x2), r * s, r2 * s, flat, soft * s)  # noqa: E731
    return [
        k(0.02, -0.05, 0, 0.30, -0.02, 0, 0.13, 0.145, 0.88, 0.08),
        k(0.30, -0.03, 0, 0.72, -0.075, 0, 0.125, 0.105, 0.78, 0.07),
        k(0.72, -0.07, 0, 0.93, -0.10, 0, 0.105, 0.088, 0.82, 0.05),
        k(0.93, -0.12, 0, 0.955, -0.17, 0, 0.07, 0.06, 1.0, 0.04),
        k(0.12, -0.17, 0, 0.42, -0.185, 0, 0.125, 0.095, 0.66, 0.07),
        k(0.42, -0.19, 0, 0.84, -0.215, 0, 0.08, 0.06, 0.8, 0.05),
        *both([k(0.27, 0.065, 0.105, 0.36, 0.045, 0.10, 0.055, 0.05, 1.0, 0.04)]),
    ]


def camel_coat(p, h, lie=0.0, wool=0x5A4735):
    """Sand, paler inside and below, with the darker long hair of the hump, shoulders and throat"""
    v = p.verts + (0, lie, 0)
    p.relief().shade(lambda v: 0.82 + 0.36 * noise(v, 0.12, 2))
    dye(p, 0xAA9675, 0.45 * ease(1.25, 1.05, v[:, 1]) * ease(0.9, 1.05, v[:, 1]))
    dye(p, wool, 0.75 * ease(1.86, 1.99, v[:, 1] + 0.05 * noise(v, 0.08, 4)) * (v[:, 2] < 0.3))
    dye(p, wool, 0.55 * ease(1.45, 1.62, v[:, 1] + 0.1 * noise(v, 0.08, 4)) * ease(0.22, 0.34, v[:, 2]) * ease(0.66, 0.52, v[:, 2]))
    # the beard down the front of the neck
    n = vertex_normals(p.verts, p.tris)
    dye(p, wool, 0.6 * ease(0.1, 0.8, n[:, 2]) * ease(0.62, 0.75, v[:, 2]) * ease(2.05, 1.85, v[:, 1]) * (0.6 + 0.6 * noise(v, 0.06, 7)))
    d = (p.verts - h.poll) / h.size
    near = np.linalg.norm(d - (h.along * 0.5 - h.face * 0.05), axis=1) < 0.62
    dye(p, 0x4A3828, 0.55 * near * ease(0.84, 0.97, d @ h.along))
    return p


def tufted(path, radii, color, tuft):
    t = tube(path, radii, color, 5)
    ring = np.minimum(np.arange(len(t.verts)) // 5, len(path) - 1)
    return dye(t, tuft, ease(0.45, 0.7, ring / (len(path) - 1)))


def camel_parts(hide, h, coat):
    """Eyes under their heavy lids, nostrils, small round ears, a split lip"""
    out = face(hide, h, (0.33, 0.0), (0.90, -0.05), 0x4A3826)
    for x in (1, -1):
        r = np.array(h.at(0.05, 0.04, x * 0.10))
        up = -h.along * 0.5 + h.face * 0.75 + (x * 0.55, 0, 0)
        out.append(ear(r, r + up / np.linalg.norm(up) * 0.095, (x * 0.8, 0.2, 0.9), 0.07, coat, 0x5A4430, 0.55))
    return out


def toes(x, z):
    """The two nails at the front of a camel's pad"""
    return [patch((x + k * 0.034, 0.028, z - 0.004), (k * 0.35, 0.5, 1), (1, 0, 0), 0.02, 0.02, 0.012, 0x2A231C, 4) for k in (1, -1)]


def camel_pad(hide, mid, zs, drop, color, falls=1, lift=0.03):
    """The cloths under the frame, one each side: the hump stands up between them"""
    out = []
    for k, g in enumerate(np.split(draped(hide, mid, zs, drop, (36, 52, 68, 84), lift, falls), [4 + falls], axis=1)):
        out.append(sheet(g if k == 0 else g[:, 1:], color).shade(worn(3 + k, 0.07, 0.6)))
    return out


def camel_frame(low, zs, top, dy=0.0):
    """The pack saddle: a stuffed roll either side of the hump, trees before and behind it, poles along"""
    out = []
    for x in (1, -1):
        for z, lean in zip(zs, (0.10, -0.10)):
            out.append(tube([(x * 0.36, low + dy, z + lean * 0.3), (-x * 0.07, top + 0.12 + dy, z + lean + x * 0.02)], [0.03, 0.024], OAK, 4))
        for y, r in ((low + 0.05, 0.028), (low + 0.36, 0.024)):
            k = (y - low) / (top + 0.12 - low)
            out.append(tube([(x * (0.36 - 0.43 * k + 0.02), y + dy, zs[0] + 0.14), (x * (0.36 - 0.43 * k + 0.02), y + dy, zs[1] - 0.14)], r, PINE, 4))
    return [p.shade(worn(6, 0.05, 0.7)) for p in out]


def camel1(far):
    neck = [(1.50, 0.46, 0.27, 0.56), (1.42, 0.74, 0.205, 0.58), (1.45, 0.98, 0.160, 0.62), (1.66, 1.19, 0.130, 0.66), (1.93, 1.29, 0.106, 0.70), (2.11, 1.33, 0.095, 0.80)]
    h = Head((2.16, 1.33), math.radians(14), 0.50)
    legs = [camel_fore(0.17, 0.03), camel_fore(-0.17, -0.05), camel_hind(0.155, 0.10), camel_hind(-0.155, -0.02)]
    coat = 0x8F7A5D
    bones = camel_trunk() + neck_of(neck) + camel_head(h) + [b for leg, _ in legs for b in leg]
    keep = kept((h.at(0.5, -0.05), 0.42, 0.7), ((0, 0.2, 0.4), 0.62, 0.8), ((0, 0.25, -0.65), 0.66, 0.8), ((0, 1.6, 1.1), 0.4, 0.3))
    hide = Hide(bones, coat, 200 if far else 1430, keep, 0.034 if far else 0.0165)
    hide.verts[:, 1] = np.maximum(hide.verts[:, 1], 0)
    camel_coat(hide, h)
    tail = [(0, 1.53, -0.78), (0, 1.44, -0.835), (0, 1.25, -0.84), (0.01, 1.08, -0.825), (0.015, 0.98, -0.82), (0.02, 0.86, -0.815)]
    out = [hide]
    faded = 0x5E392E
    side = [
        (sack(0.95, 0.235, GOAT_HAIR, 4, 5 if far else 8, far), 0.46, 1.36, 0.02),
        (sack(0.90, 0.235, 0xA08F6E, 8, 5 if far else 8, far).turn(y=math.pi), -0.46, 1.36, -0.04),
        (roll(1.05, 0.125, faded, 0x3E2822, 3, 4 if far else 7, far, 0.05), 0.40, 1.68, -0.02),
        (roll(1.12, 0.115, WOOL, INDIGO, 6, 4 if far else 7, far, 0.05), -0.39, 1.68, -0.02),
    ]
    load = [p.move(*at) for p, *at in side]
    if far:
        out += load + [tube([(x * 0.36, 1.42, z), (-x * 0.07, 2.10, z + (0.1 if z > 0 else -0.1))], [0.03, 0.024], OAK, 3, caps=False) for x in (1, -1) for z in (0.27, -0.36)]
        out.append(tube([tail[0], tail[2], tail[-1]], [0.03, 0.02, 0.03], 0x6B5030, 3, caps=False))
        return posed(out, (1.45, 0.62), 0.2, 0.9), 0.3
    out += [*camel_parts(hide, h, coat), *camel_pad(hide, 1.45, np.linspace(0.36, -0.46, 6), 1.40, 0x5C4030), *camel_frame(1.42, (0.27, -0.36), 1.98), *load]
    for _, foot in legs:
        out += toes(*foot)
    out.append(tufted(tail, [0.03, 0.022, 0.017, 0.022, 0.034, 0.008], coat, 0x3A2A1C))
    for x, pair in ((0.43, (0, 2)), (-0.43, (1, 3))):
        out += [lash([load[k] for k in pair], (x, 1.5, z), (0, 0, 1), 0.013) for z in (0.21, -0.27)]
    out.append(band(hide, (0, 1.40, 0.10), (0, 0, 1), 0.07, 0x5A2E24, (95, 265), 9, 0.016))
    out += halter(hide, h, 0x5A2E24, brow=0, nose=0.60, width=0.026, chin=-0.12)
    chin = np.array(h.at(0.60, -0.27))
    line = [hide.side(1, y, z, 0.018) for y, z in ((1.72, 1.24), (1.55, 1.08), (1.52, 0.86), (1.62, 0.62), (1.70, 0.44))]
    out.append(tube([chin, *line, (0.19, 1.80, 0.27)], 0.010, ROPE, 3, caps=False))
    return posed(out, (1.45, 0.62), 0.2, 0.9), 0.3


def camel2(far):
    """Couched: down on its breastbone and its folded legs"""
    drop = -0.94
    neck = [(0.56, 0.46, 0.27, 0.56), (0.52, 0.74, 0.205, 0.58), (0.60, 0.98, 0.160, 0.62), (0.84, 1.14, 0.130, 0.66), (1.13, 1.20, 0.108, 0.74), (1.33, 1.23, 0.098, 0.85)]
    h = Head((1.38, 1.23), math.radians(8), 0.50)
    legs = []
    for x, dz in ((0.2, 0.0), (-0.2, 0.05)):
        i = 1 if x > 0 else -1
        legs += [
            ((i * 0.085, 0.76, 0.36), (i * 0.18, 0.42, 0.52), 0.13, 0.12, 0.5, 0.06),
            ((i * 0.18, 0.42, 0.52), (i * 0.20, 0.32, 0.30), 0.12, 0.10, 0.65, 0.05),
            ((i * 0.20, 0.31, 0.31), (x, 0.115, 0.70 + dz), 0.10, 0.060, 0.75, 0.035),
            ((x, 0.10, 0.70 + dz), (x, 0.085, 0.76 + dz), 0.072, 0.066, 0.95, 0.03),
            ((x, 0.065, 0.72 + dz), (x + i * 0.02, 0.055, 0.32), 0.050, 0.046, 0.9, 0.02),
            ((x + i * 0.02, 0.055, 0.32), (x + i * 0.025, 0.050, 0.14), 0.046, 0.036, 1.9, 0.025),
            ((i * 0.12, 0.60, -0.50), (i * 0.27, 0.36, -0.14), 0.19, 0.135, 0.62, 0.07),
            ((i * 0.12, 0.52, -0.64), (i * 0.22, 0.22, -0.52), 0.14, 0.11, 0.8, 0.07),
            ((i * 0.27, 0.35, -0.15), (i * 0.265, 0.15, -0.74), 0.12, 0.062, 0.72, 0.04),
            ((i * 0.265, 0.13, -0.78), (i * 0.27, 0.09, -0.72), 0.062, 0.058, 0.85, 0.03),
            ((i * 0.27, 0.065, -0.74), (i * 0.30, 0.055, -0.28), 0.050, 0.045, 0.9, 0.02),
            ((i * 0.30, 0.055, -0.28), (i * 0.31, 0.048, -0.08), 0.044, 0.036, 2.0, 0.025),
        ]
    coat = 0x7D674D
    bones = lowered(camel_trunk(), drop) + neck_of(neck) + camel_head(h) + legs
    keep = kept((h.at(0.5, -0.05), 0.42, 0.7), ((0, 0.9, 1.12), 0.45, 0.35), ((0.25, 0.1, 0.5), 0.4, 0.4), ((-0.25, 0.1, 0.5), 0.4, 0.4), ((0.27, 0.1, -0.45), 0.5, 0.4), ((-0.27, 0.1, -0.45), 0.5, 0.4))
    hide = Hide(bones, coat, 270 if far else 1776, keep, 0.034 if far else 0.0185)
    hide.verts[:, 1] = np.maximum(hide.verts[:, 1], -0.01)
    camel_coat(hide, h, -drop, 0x4E3C2B)
    dye(hide, DUST, 0.5 * ease(0.16, 0.02, hide.verts[:, 1]) * noise(hide.verts, 0.1, 6))
    out = [hide]
    if far:
        out += camel_pad(hide, 0.50, np.linspace(0.36, -0.46, 3), 0.42, 0x643A2C, lift=0.05)
        out += [p for p in camel_frame(1.42, (0.27, -0.36), 1.98, drop)[:2]]
        return posed(out, (0.55, 0.62), -0.45, 0.75), 0.25
    out += [*camel_parts(hide, h, coat), *camel_pad(hide, 0.50, np.linspace(0.36, -0.46, 7), 0.42, 0x643A2C, 2)]
    for x in (1, -1):
        # the stuffed pads the trees sit on
        line = [hide.side(x, y, z, 0.05) - (0, 0.02, 0) for y, z in ((0.80, 0.36), (0.80, 0.22), (0.79, -0.02), (0.79, -0.28), (0.78, -0.44))]
        out.append(tube(line, [0.05, 0.088, 0.095, 0.088, 0.05], 0x6B5A44, 6).shade(worn(5, 0.07, 0.6)))
    out += camel_frame(1.42, (0.27, -0.36), 1.98, drop)
    for x, dz in ((0.225, 0.0), (-0.225, 0.0)):
        out += [patch((x + k * 0.03, 0.05, 0.095), (k * 0.35, 0.3, -1), (1, 0, 0), 0.018, 0.018, 0.012, 0x2A231C, 4) for k in (1, -1)]
        out += [patch((x * 1.38 + k * 0.03, 0.045, -0.037), (k * 0.35, 0.3, 1), (1, 0, 0), 0.018, 0.018, 0.012, 0x2A231C, 4) for k in (1, -1)]
    out.append(tufted([(0, 0.59, -0.78), (0.03, 0.42, -0.86), (0.08, 0.20, -0.88), (0.14, 0.05, -0.90), (0.20, 0.03, -0.93)], [0.03, 0.022, 0.018, 0.034, 0.008], coat, 0x3A2A1C))
    out.append(band(hide, (0, 0.52, 0.36), (0, 1, 0.1), 0.05, 0x4A2820, (-100, 100), 14, 0.024, up=(0, 0, 1)))
    out += halter(hide, h, 0x5A2E24, brow=0, nose=0.60, width=0.026, chin=-0.12)
    chin = np.array(h.at(0.60, -0.27))
    out.append(tube([chin, chin + (0.02, -0.45, -0.02), chin + (0.03, -0.95, 0.05), (chin[0] + 0.07, 0.03, chin[2] + 0.12), (chin[0] + 0.13, 0.010, chin[2] + 0.24), (chin[0] + 0.05, 0.010, chin[2] + 0.38), (chin[0] - 0.12, 0.010, chin[2] + 0.36)], 0.010, ROPE, 3, caps=False))
    return posed(out, (0.55, 0.62), -0.45, 0.75, lambda v: (v[:, 1] < 0.22) & (np.abs(v[:, 0]) > 0.08) & (v[:, 2] < 0.9)), 0.25


# ---------- the oxen ----------
def ox_trunk():
    return [
        ((0, 0.965, 0.36), (0, 0.955, 0.0), 0.37, 0.375, 0.66, 0.07),
        ((0, 0.955, 0.0), (0, 0.99, -0.40), 0.375, 0.315, 0.80, 0.07),
        ((0, 1.22, 0.42), (0, 1.22, 0.10), 0.145, 0.10, 0.75, 0.08),
        ((0, 1.23, 0.10), (0, 1.235, -0.45), 0.10, 0.10, 0.9, 0.08),
        *both([
            ((0.10, 1.17, -0.44), (0.085, 1.13, -0.76), 0.165, 0.12, 0.85, 0.06),
            ((0.225, 1.235, -0.42), (0.19, 1.22, -0.46), 0.045, 0.06, 0.9, 0.06),
            ((0.10, 1.17, -0.84), (0.095, 1.14, -0.82), 0.045, 0.06, 0.9, 0.05),
            ((0.08, 0.90, 0.62), (0.06, 0.74, 0.58), 0.16, 0.12, 0.75, 0.06),
        ]),
        ((0, 1.25, -0.72), (0, 1.22, -0.86), 0.055, 0.04, 0.9, 0.05),
    ]


def ox_fore(x, step=0.0):
    i = 1 if x > 0 else -1
    k, f, c = (x, 0.445, 0.47 + step * 0.5), (x + i * 0.005, 0.165, 0.455 + step * 0.95), (x + i * 0.005, 0.07, 0.50 + step)
    return [
        ((i * 0.105, 1.18, 0.34), (i * 0.195, 0.86, 0.56), 0.15, 0.14, 0.5, 0.07),
        ((i * 0.195, 0.86, 0.55), (i * 0.185, 0.74, 0.42), 0.14, 0.12, 0.6, 0.06),
        ((i * 0.185, 0.75, 0.43), (k[0], 0.50, k[2]), 0.118, 0.057, 0.72, 0.04),
        ((k[0], 0.475, k[2] + 0.008), (k[0], 0.42, k[2] + 0.008), 0.061, 0.054, 0.95, 0.025),
        ((k[0], 0.42, k[2] - 0.004), (f[0], 0.19, f[2] - 0.005), 0.046, 0.044, 0.82, 0.02),
        (f, (f[0], 0.15, f[2] + 0.004), 0.053, 0.050, 1.0, 0.02),
        (f, c, 0.046, 0.050, 1.05, 0.02),
    ], (c[0], c[2] + 0.02)


def ox_hind(x, step=0.0):
    i = 1 if x > 0 else -1
    h, f, c = (x, 0.505, -0.745 + step * 0.5), (x, 0.17, -0.73 + step), (x, 0.07, -0.68 + step)
    return [
        ((i * 0.14, 1.03, -0.58), (i * 0.185, 0.80, -0.45), 0.215, 0.14, 0.52, 0.06),
        ((i * 0.115, 1.02, -0.74), (i * 0.15, 0.72, h[2] + 0.07), 0.12, 0.075, 0.7, 0.06),
        ((i * 0.15, 0.96, -0.62), (i * 0.165, 0.76, -0.58), 0.13, 0.085, 0.65, 0.06),
        ((i * 0.185, 0.80, -0.45), (h[0], 0.55, h[2] + 0.02), 0.115, 0.058, 0.7, 0.045),
        ((x, 0.72, h[2] + 0.05), (h[0], 0.56, h[2] - 0.05), 0.036, 0.034, 0.85, 0.03),
        ((h[0], 0.535, h[2] - 0.022), (h[0], 0.47, h[2]), 0.062, 0.054, 0.8, 0.025),
        ((h[0], 0.47, h[2] - 0.002), (f[0], 0.19, f[2] - 0.005), 0.047, 0.044, 0.78, 0.02),
        (f, (f[0], 0.15, f[2] + 0.004), 0.053, 0.050, 1.0, 0.02),
        (f, c, 0.046, 0.050, 1.05, 0.02),
    ], (c[0], c[2] + 0.02)


def ox_head(h):
    s = h.size
    k = lambda u, v, x, u2, v2, x2, r, r2, flat, soft: (h.at(u, v, x), h.at(u2, v2, x2), r * s, r2 * s, flat, soft * s)  # noqa: E731
    return [
        k(0.03, -0.05, 0, 0.32, -0.04, 0, 0.165, 0.175, 1.0, 0.08),
        k(0.32, -0.05, 0, 0.78, -0.09, 0, 0.17, 0.135, 0.98, 0.07),
        k(0.82, -0.10, 0, 0.93, -0.12, 0, 0.130, 0.118, 1.25, 0.05),
        k(0.16, -0.20, 0, 0.45, -0.23, 0, 0.145, 0.105, 0.66, 0.07),
        k(0.45, -0.23, 0, 0.90, -0.215, 0, 0.09, 0.065, 0.95, 0.05),
        *both([k(0.33, 0.055, 0.155, 0.40, 0.04, 0.145, 0.05, 0.045, 1.0, 0.04), k(-0.02, 0.0, 0.10, -0.01, 0.0, 0.17, 0.075, 0.065, 1.0, 0.05)]),
    ]


def dewlap(line, thick=0.022):
    """The loose skin hung under the throat and breast: (y, z, how deep) along its root"""
    return [((0, a[0] - a[2] * 0.5, a[1]), (0, b[0] - b[2] * 0.5, b[1]), a[2], b[2], thick / max(a[2], b[2]) * 1.6, 0.05) for a, b in zip(line, line[1:])]


def horn(root, x, long, far=False):
    """Out, forward and up, pale with a dark tip"""
    pts = [(0, 0, 0), (0.26, 0.00, 0.03), (0.50, 0.06, 0.12), (0.68, 0.20, 0.22), (0.77, 0.40, 0.29), (0.78, 0.60, 0.30), (0.74, 0.76, 0.28)]
    if far:
        pts = [pts[0], pts[3], pts[6]]
    path = [np.asarray(root) + np.array([x * a * long, b * long, c * long]) for a, b, c in pts]
    r = np.array([0.036, 0.022, 0.006] if far else [0.038, 0.036, 0.033, 0.028, 0.021, 0.013, 0.003])
    n = 3 if far else 6
    t = tube(path, r, 0x8C7E64, n, caps=False)
    ring = np.arange(len(t.verts)) // n / (len(path) - 1)
    dye(t, 0x2A241E, 0.9 * ease(0.5, 0.95, ring))
    return dye(t, 0x4E4334, 0.6 * ease(0.35, 0.0, ring))


def cloven(x, z, y=0.0, tip=0.0, turn=0.0):
    """Two claws side by side"""
    out = []
    for k in (1, -1):
        a = np.linspace(0, 2 * math.pi, 6, endpoint=False)
        rings = [np.stack([k * 0.030 + np.sin(a) * rx, np.full(6, yy), dz + np.cos(a) * rz], axis=1) for yy, dz, rx, rz in ((0, 0.012, 0.030, 0.066), (0.07, -0.012, 0.024, 0.045))]
        p = loft(rings, HORN, caps=False)
        dye(p, DUST, 0.5 * ease(0.06, 0, p.verts[:, 1]))
        out.append(p.turn(x=tip, y=turn).move(x, y, z))
    return out


def ox_coat(p, h, lie=0.0, dark=0x3A2118):
    """Red-brown, darker on the neck and head, paler inside the legs, a pale ring round a dark nose"""
    v = p.verts + (0, lie, 0)
    p.relief().shade(lambda v: 0.82 + 0.36 * noise(v, 0.14, 2))
    dye(p, DUST, 0.22 * ease(0.4, 0.95, noise(v, 0.2, 11)))
    dye(p, 0x8E6444, 0.45 * ease(0.78, 0.62, v[:, 1]) * ease(0.45, 0.6, v[:, 1]))
    dye(p, dark, 0.55 * ease(0.40, 0.85, v[:, 2] + 0.15 * noise(v, 0.12, 3)))
    d = (p.verts - h.poll) / h.size
    u, near = d @ h.along, np.linalg.norm(d - (h.along * 0.5 - h.face * 0.05), axis=1) < 0.68
    dye(p, 0x9A8468, 0.42 * near * ease(0.74, 0.84, u) * ease(0.95, 0.88, u))
    dye(p, 0x1C1613, 0.85 * near * ease(0.84, 0.92, u))
    return p


def ox_parts(hide, h, coat, far, horns=0.36):
    out = []
    for x in (1, -1):
        out.append(horn(h.at(-0.03, 0.0, x * 0.13), x, horns, far))
        r = np.array(h.at(0.10, -0.03, x * 0.17))
        tip = r + (x * 0.185, -0.035, -0.05)
        if far:
            out.append(Piece([r + (0, 0.035, 0), r - (0, 0.035, 0), tip], [(0, 1, 2)], coat))
            continue
        out.append(ear(r, tip, (0, -0.35, 1), 0.105, coat, 0x8A6A52))
    return out if far else out + face(hide, h, (0.37, 0.0), (0.94, -0.10), wide=1.1)


def ox1(far):
    neck = [(1.00, 0.44, 0.29, 0.60), (1.05, 0.72, 0.225, 0.60), (1.10, 0.92, 0.175, 0.66), (1.13, 1.06, 0.150, 0.76)]
    h = Head((1.16, 1.09), math.radians(48), 0.53)
    legs = [ox_fore(0.175, -0.03), ox_fore(-0.175, 0.07), ox_hind(0.16, 0.08), ox_hind(-0.16, -0.03)]
    coat = 0x5A3D2C
    bones = ox_trunk() + neck_of(neck) + ox_head(h) + dewlap([(0.66, 0.50, 0.10), (0.74, 0.70, 0.12), (0.84, 0.88, 0.10), (0.90, 1.02, 0.05)]) + [b for leg, _ in legs for b in leg]
    if far:
        bones += [((x, 0.05, z - 0.03), (x, 0.035, z + 0.03), 0.055, 0.052, 1.0, 0.02) for _, (x, z) in legs]
    keep = kept((h.at(0.5, -0.05), 0.46, 0.7), ((0, 0.1, 0.45), 0.55, 0.8), ((0, 0.1, -0.70), 0.62, 0.8), ((0, 0.72, 0.8), 0.25, 0.4))
    hide = Hide(bones, coat, 225 if far else 1720, keep, 0.03 if far else 0.017)
    hide.verts[:, 1] = np.maximum(hide.verts[:, 1], 0)
    ox_coat(hide, h)
    out = [hide, *ox_parts(hide, h, coat, far)]
    tail = [(0, 1.235, -0.85), (0, 1.16, -0.905), (0, 0.90, -0.905), (0.01, 0.62, -0.89), (0.015, 0.50, -0.885), (0.02, 0.32, -0.88)]
    if far:
        out.append(tube([tail[0], tail[2], tail[5]], [0.03, 0.018, 0.03], coat, 3, caps=False))
        return posed(out, (1.0, 0.55), -0.16, 0.7), 0.25
    for _, foot in legs:
        out += cloven(*foot)
    out.append(tufted(tail, [0.034, 0.026, 0.017, 0.022, 0.042, 0.008], coat, 0x241712))
    return posed(out, (1.0, 0.55), -0.16, 0.7), 0.25


def ox2(far):
    """Lying on its breast, rolled onto one hip, the legs folded under"""
    drop = -0.50
    neck = [(0.52, 0.44, 0.28, 0.60), (0.63, 0.70, 0.215, 0.60), (0.75, 0.88, 0.165, 0.66), (0.84, 0.99, 0.145, 0.76)]
    h = Head((0.88, 1.02), math.radians(28), 0.52)
    trunk = lowered(ox_trunk(), drop)
    roll_ = math.radians(11)
    c, s = math.cos(roll_), math.sin(roll_)
    lean = lambda p, w: ((p[0] * (1 - w) + (p[0] * c + p[1] * s) * w), p[1] * (1 - w) + (-p[0] * s + p[1] * c) * w, p[2])  # noqa: E731
    trunk = [(lean(a, float(ease(0.5, -0.2, a[2]))), lean(b, float(ease(0.5, -0.2, b[2]))), *rest) for a, b, *rest in trunk]
    legs = [
        *both([((0.105, 0.70, 0.34), (0.21, 0.38, 0.52), 0.15, 0.14, 0.5, 0.07), ((0.21, 0.38, 0.52), (0.225, 0.27, 0.36), 0.14, 0.115, 0.65, 0.06),
               ((0.225, 0.26, 0.37), (0.215, 0.115, 0.70), 0.11, 0.062, 0.75, 0.04), ((0.215, 0.10, 0.71), (0.215, 0.09, 0.745), 0.066, 0.06, 0.95, 0.03)]),
        # one foreleg folded back under the chest, the other put forward a little
        ((0.21, 0.065, 0.72), (0.17, 0.055, 0.46), 0.052, 0.046, 0.9, 0.02), ((0.17, 0.055, 0.46), (0.15, 0.06, 0.34), 0.052, 0.050, 1.0, 0.02),
        ((-0.21, 0.065, 0.72), (-0.16, 0.055, 0.47), 0.052, 0.046, 0.9, 0.02), ((-0.16, 0.055, 0.47), (-0.13, 0.06, 0.36), 0.052, 0.050, 1.0, 0.02),
        # the hind legs both to its left: the upper folded along the belly, the lower showing beneath
        ((0.24, 0.52, -0.52), (0.40, 0.33, -0.20), 0.21, 0.15, 0.62, 0.07),
        ((0.22, 0.42, -0.70), (0.36, 0.17, -0.62), 0.15, 0.10, 0.8, 0.07),
        ((0.40, 0.32, -0.21), (0.42, 0.13, -0.68), 0.13, 0.062, 0.75, 0.045),
        ((0.42, 0.115, -0.72), (0.425, 0.09, -0.67), 0.062, 0.056, 0.9, 0.03),
        ((0.425, 0.07, -0.67), (0.46, 0.058, -0.34), 0.050, 0.046, 0.95, 0.02),
        ((0.46, 0.058, -0.34), (0.465, 0.055, -0.24), 0.054, 0.050, 1.0, 0.02),
        ((-0.08, 0.40, -0.55), (-0.22, 0.18, -0.28), 0.21, 0.13, 0.75, 0.07),
        ((-0.10, 0.36, -0.72), (-0.16, 0.14, -0.62), 0.15, 0.10, 0.8, 0.07),
    ]
    coat = 0x684A34
    bones = trunk + neck_of(neck) + ox_head(h) + dewlap([(0.20, 0.52, 0.10), (0.33, 0.70, 0.12), (0.48, 0.87, 0.10), (0.60, 0.98, 0.05)]) + legs
    keep = kept((h.at(0.5, -0.05), 0.46, 0.7), ((0.25, 0.05, 0.55), 0.3, 0.5), ((-0.25, 0.05, 0.55), 0.3, 0.5), ((0.45, 0.05, -0.45), 0.42, 0.5), ((0, 0.3, 0.75), 0.25, 0.3))
    hide = Hide(bones, coat, 225 if far else 1590, keep, 0.03 if far else 0.017)
    hide.verts[:, 1] = np.maximum(hide.verts[:, 1], -0.01)
    ox_coat(hide, h, -drop)
    dye(hide, DUST, 0.6 * ease(0.18, 0.0, hide.verts[:, 1]) * noise(hide.verts, 0.1, 6))
    out = [hide, *ox_parts(hide, h, coat, far, 0.31)]
    if not far:
        out += cloven(0.467, -0.20, 0.015, 0.25, 0.1)
        out.append(tufted([(0.10, 0.74, -0.86), (0.13, 0.55, -0.93), (0.22, 0.25, -0.95), (0.34, 0.05, -0.93), (0.42, 0.03, -0.90), (0.56, 0.02, -0.86)], [0.034, 0.026, 0.018, 0.022, 0.036, 0.008], coat, 0x241712))
    return posed(out, (0.6, 0.55), 0.38, 0.6, lambda v: (v[:, 1] < 0.2) & (np.abs(v[:, 0]) > 0.08) & (v[:, 2] < 0.85)), 0.25


MODELS = {
    "horse1": horse1, "horse2": horse2, "horse3": horse3, "mule1": mule1, "mule2": mule2,
    "camel1": camel1, "camel2": camel2, "ox1": ox1, "ox2": ox2,
}
