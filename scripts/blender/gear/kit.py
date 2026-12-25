"""What the camp gear is made with: simple solids, lofts, hung cloth and
smoothly blended bodies, as plain arrays.

Everything is modelled at life size, in metres, in the page's own frame: x to
the right, y up, z to the front, standing on y = 0 about the origin. (The page
draws it, like the men, FIGURE_SIZE larger.) A model is a list of Pieces; its
builder takes `far` and makes a lighter one for the distance.
"""
import math

import bpy
import numpy as np

from common.dress import occlusion, srgb, to_blender, vertex_normals

# one palette, muted like the men's dress: nothing in a camp is freshly painted
OAK, PINE, GREY_WOOD, CHARRED = 0x6A4F33, 0x8A6E49, 0x7A6C58, 0x2A231D
LINEN, WOOL, GOAT_HAIR, HIDE = 0xB9A988, 0x94866C, 0x4A4038, 0x8C6E4C
MADDER, INDIGO, OCHRE, PURPLE = 0x7A3428, 0x3E4A5C, 0xA27C3E, 0x54283E
ROPE, WICKER, CLAY, PITCH = 0x9A8560, 0x8A7046, 0x9A6244, 0x1E1B19
BRONZE, IRON, GOLD = 0x86683F, 0x5E5F5C, 0xA88A45


class Piece:
    def __init__(self, verts, tris, color, smooth=False):
        self.verts = np.asarray(verts, dtype=np.float64).reshape(-1, 3)
        self.tris = np.asarray(tris, dtype=np.int64).reshape(-1, 3)
        color = srgb(color) if np.ndim(color) == 0 else np.asarray(color, dtype=np.float64)
        self.color = np.broadcast_to(color, (len(self.verts), 3)).copy()
        self.smooth = smooth

    def move(self, x=0.0, y=0.0, z=0.0):
        self.verts = self.verts + (x, y, z)
        return self

    def scale(self, x, y=None, z=None):
        self.verts = self.verts * (x, x if y is None else y, x if z is None else z)
        return self

    def turn(self, x=0.0, y=0.0, z=0.0):
        """Turned about the x, then the y, then the z axis, radians"""
        for axis, a in enumerate((x, y, z)):
            if a:
                i, j = [(1, 2), (2, 0), (0, 1)][axis]
                c, s, v = math.cos(a), math.sin(a), self.verts.copy()
                self.verts[:, i], self.verts[:, j] = v[:, i] * c - v[:, j] * s, v[:, i] * s + v[:, j] * c
        return self

    def shade(self, fn):
        """fn(verts) -> what to multiply the colours by: a number or an rgb for each point"""
        k = np.asarray(fn(self.verts), dtype=np.float64)
        self.color = self.color * (k[:, None] if k.ndim == 1 else k)
        return self

    def copy(self):
        return Piece(self.verts.copy(), self.tris.copy(), self.color.copy(), self.smooth)


def noise(p, size=1.0, seed=0):
    """Smooth value noise in 0..1 at each point, for wear, folds and mottling"""
    q = np.asarray(p, dtype=np.float64) / size + seed * 17.31
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)

    def corner(d):
        k = i + d
        h = np.sin(k[..., 0] * 127.1 + k[..., 1] * 311.7 + k[..., 2] * 74.7) * 43758.5453
        return h - np.floor(h)

    out = 0.0
    for d in np.ndindex(2, 2, 2):
        w = np.prod(np.where(np.array(d) == 1, f, 1 - f), axis=-1)
        out = out + w * corner(np.array(d))
    return out


# ---------- solids ----------
def box(w, h, d, color, taper=1.0):
    """w along x, h up from y = 0, d along z; `taper` narrows its top"""
    s = np.array([(x, y, z) for y in (0, 1) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))], dtype=np.float64)
    k = np.where(s[:, 1] > 0, taper, 1.0)
    v = np.stack([s[:, 0] * w / 2 * k, s[:, 1] * h, s[:, 2] * d / 2 * k], axis=1)
    q = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return Piece(v, [t for a, b, c, e in q for t in ((a, c, b), (a, e, c))], color)


def loft(rings, color, closed=True, caps=True, smooth=True):
    """A skin over cross-sections: `rings` is sections x points x 3, all with as many points.
    Seen along the way they follow each other, the points of a ring run anticlockwise."""
    rings = np.asarray(rings, dtype=np.float64)
    n, k = rings.shape[:2]
    v = rings.reshape(-1, 3)
    tris = []
    for i in range(n - 1):
        for j in range(k if closed else k - 1):
            a, b = i * k + j, i * k + (j + 1) % k
            tris += [(a, b, b + k), (a, b + k, a + k)]
    if closed and caps:
        v = np.concatenate([v, rings[:1].mean(axis=1), rings[-1:].mean(axis=1)])
        for j in range(k):
            tris += [(n * k, (j + 1) % k, j), (n * k + 1, (n - 1) * k + j, (n - 1) * k + (j + 1) % k)]
    return Piece(v, tris, color, smooth)


def tube(points, radii, color, sides=6, smooth=True, caps=True):
    """A round bar, pole, rope or limb along some points; one radius, or one for each point"""
    p = np.asarray(points, dtype=np.float64)
    r = np.broadcast_to(np.asarray(radii, dtype=np.float64), (len(p),))
    way = np.gradient(p, axis=0)
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
    side = np.cross(way[0], (0.0, 1.0, 0.0) if abs(way[0][1]) < 0.9 else (1.0, 0.0, 0.0))
    rings = []
    for q, w, s in zip(p, way, r):
        side = side - w * (side @ w)
        side /= max(np.linalg.norm(side), 1e-9)
        up = np.cross(w, side)
        a = np.linspace(0, 2 * math.pi, sides, endpoint=False)[:, None]
        rings.append(q + (side * np.cos(a) + up * np.sin(a)) * s)
    return loft(rings, color, caps=caps, smooth=smooth)


def pole(a, b, r, color, sides=5, tip=None):
    return tube([a, b], [r, r if tip is None else tip], color, sides)


def lathe(profile, color, sides=12, smooth=True):
    """Turned on the y axis: `profile` is (radius, height) from the bottom up"""
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    return loft([np.stack([np.sin(a) * r, np.full(sides, h), np.cos(a) * r], axis=1) for r, h in profile], color, smooth=smooth)


def ball(r, color, at=(0, 0, 0), sides=8, rows=5):
    t = np.linspace(-math.pi / 2, math.pi / 2, rows + 2)
    r = np.broadcast_to(np.asarray(r, dtype=np.float64), (3,))
    return lathe([(max(math.cos(k), 1e-3), math.sin(k)) for k in t], color, sides).scale(*r).move(*at)


def sheet(grid, color, smooth=True):
    """Cloth, seen from both sides: `grid` is rows x columns x 3"""
    grid = np.asarray(grid, dtype=np.float64)
    n, k = grid.shape[:2]
    tris = [t for i in range(n - 1) for j in range(k - 1) for a in (i * k + j,) for t in ((a, a + k, a + 1), (a + 1, a + k, a + k + 1))]
    return Piece(grid.reshape(-1, 3), tris, color, smooth)


def cloth(corners, rows, cols, color, sag=0.0, folds=0.0, seed=0, smooth=True):
    """Cloth hung between four corners (a, b along its top; d, c below them): it sinks by `sag`
    metres in the middle, and `folds` metres of ripple run down it"""
    a, b, c, d = (np.asarray(p, dtype=np.float64) for p in corners)
    v, u = np.meshgrid(np.linspace(0, 1, rows), np.linspace(0, 1, cols), indexing="ij")
    u, v = u[..., None], v[..., None]
    g = (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v
    across = np.cross(b - a, d - a)
    across /= max(np.linalg.norm(across), 1e-9)
    g = g - np.array([0, 1, 0]) * sag * np.sin(u * math.pi) * np.sin(v * math.pi)
    wave = np.sin(u * 23 + 5 * noise(np.concatenate([u * 3, v * 1.5, u * 0], axis=-1), 1.0, seed)[..., None]) * (0.3 + 0.7 * v)
    return sheet(g + across * folds * wave, color, smooth)


# ---------- bodies ----------
def _capsule(p, a, b, ra, rb, flat):
    """Distance to a limb from a (radius ra) to b (rb), pressed to `flat` of its width along x"""
    a, b = np.asarray(a, dtype=np.float64), np.asarray(b, dtype=np.float64)
    squeeze = np.array([1 / flat, 1, 1])
    p, a, b = p * squeeze, a * squeeze, b * squeeze
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
    return (np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)) * min(1.0, flat)


def flesh(bones, cell, blend=0.05, mirror=True):
    """One skin over many limbs, each flowing into the next: an animal. `bones` is a list of
    (a, b, radius at a, radius at b[, width along x for its height[, how softly it blends]]);
    with `mirror`, those off the middle have a twin. Returns verts, tris (three-local)."""
    all_bones = []
    for bone in bones:
        a, b, ra, rb, flat, soft = (*bone, 1.0, blend)[:6] if len(bone) == 4 else (*bone, blend)[:6]
        all_bones.append((a, b, ra, rb, flat, soft))
        if mirror and (abs(a[0]) > 1e-6 or abs(b[0]) > 1e-6):
            all_bones.append(((-a[0], *a[1:]), (-b[0], *b[1:]), ra, rb, flat, soft))
    ends = np.array([[*np.array(e) - r * max(1, f)] + [*np.array(e) + r * max(1, f)] for a, b, ra, rb, f, _ in all_bones for e, r in ((a, ra), (b, rb))])
    lo, hi = ends[:, :3].min(axis=0) - cell * 3, ends[:, 3:].max(axis=0) + cell * 3
    n = np.ceil((hi - lo) / cell).astype(int) + 1
    axes = [lo[k] + np.arange(n[k]) * cell for k in range(3)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1)
    d = None
    for a, b, ra, rb, flat, soft in all_bones:
        e = _capsule(grid, a, b, ra, rb, flat)
        if d is None:
            d = e
        else:
            h = np.clip(0.5 + 0.5 * (d - e) / soft, 0, 1)
            d = d * (1 - h) + e * h - soft * h * (1 - h)
    return _surface(d, lo, cell)


def _surface(d, lo, cell):
    """Naive surface nets: one point in every cell the surface d = 0 passes through"""
    inside = d < 0
    shape = np.array(d.shape) - 1
    corners = [np.array(c) for c in np.ndindex(2, 2, 2)]
    at = lambda f, c: f[c[0] : c[0] + shape[0], c[1] : c[1] + shape[1], c[2] : c[2] + shape[2]]  # noqa: E731
    count = sum(at(inside, c).astype(int) for c in corners)
    mixed = (count > 0) & (count < 8)
    total, hits = np.zeros((*shape, 3)), np.zeros(shape)
    for i, a in enumerate(corners):
        for b in corners[i + 1 :]:
            if abs(a - b).sum() != 1:
                continue
            da, db = at(d, a), at(d, b)
            cross = (da < 0) != (db < 0)
            t = np.where(cross, da / np.where(cross, da - db, 1), 0)[..., None]
            total += np.where(cross[..., None], a + (b - a) * t, 0)
            hits += cross
    index = np.full(shape, -1)
    index[mixed] = np.arange(mixed.sum())
    verts = lo + (np.argwhere(mixed) + (total[mixed] / hits[mixed][:, None])) * cell
    tris = []
    for axis in range(3):
        o = [k for k in range(3) if k != axis]
        a = np.take(inside, range(d.shape[axis] - 1), axis=axis)
        b = np.take(inside, range(1, d.shape[axis]), axis=axis)
        edges = np.argwhere(a != b)
        edges = edges[(edges[:, o[0]] > 0) & (edges[:, o[1]] > 0) & (edges[:, o[0]] < shape[o[0]]) & (edges[:, o[1]] < shape[o[1]])]
        first = a[tuple(edges.T)]
        ring = []
        for u, w in ((1, 1), (0, 1), (0, 0), (1, 0)):
            q = edges.copy()
            q[:, o[0]] -= u
            q[:, o[1]] -= w
            ring.append(index[tuple(q.T)])
        r = np.stack(ring, axis=1)
        r = np.where((first ^ (axis == 1))[:, None], r, r[:, ::-1])
        tris += [r[:, [0, 1, 2]], r[:, [0, 2, 3]]]
    return verts, np.concatenate(tris)


def thinned(verts, tris, target):
    """Fewer triangles over the same shape"""
    if len(tris) <= target:
        return verts, tris
    me = bpy.data.meshes.new("thin")
    me.from_pydata(verts.tolist(), [], tris.tolist())
    obj = bpy.data.objects.new("thin", me)
    bpy.context.scene.collection.objects.link(obj)
    mod = obj.modifiers.new("d", "DECIMATE")
    mod.ratio = target / len(tris)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg).to_mesh()
    ev.calc_loop_triangles()
    v, t = np.array([p.co[:] for p in ev.vertices]), np.array([p.vertices[:] for p in ev.loop_triangles])
    obj.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(me)
    return v, t


def body(bones, color, tris, cell=0.03, blend=0.05, mirror=True):
    """flesh() as a Piece of about so many triangles; colour it with .shade()"""
    return Piece(*thinned(*flesh(bones, cell, blend, mirror), tris), color, smooth=True)


# ---------- finishing ----------
def finished(pieces, reach=0.6, dark=0.42):
    """All the pieces as one mesh for scenery.glb's writer, darkened where they shade each other.
    `reach`: how far off a wall still counts, metres; `dark`: how much light the deepest corner keeps"""
    verts, normals, colours, tris, base = [], [], [], [], 0
    for p in pieces:
        v, t, c = p.verts, p.tris, p.color
        if not p.smooth:
            v, c, t = v[t.ravel()], c[t.ravel()], np.arange(t.size).reshape(-1, 3)
        verts.append(v), normals.append(vertex_normals(v, t)), colours.append(c), tris.append(t + base)
        base += len(v)
    v, n, c, t = np.concatenate(verts), np.concatenate(normals), np.concatenate(colours), np.concatenate(tris)
    keep = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1) > 1e-9
    t = t[keep]
    # the ground is a wall too
    wide = np.abs(v).max() * 3
    ground = np.array([(-wide, -0.02, -wide), (wide, -0.02, -wide), (wide, -0.02, wide), (-wide, -0.02, wide)])
    around, floor = np.concatenate([v, ground]), np.array([(0, 2, 1), (0, 3, 2)]) + len(v)
    light = occlusion(around, np.concatenate([t, floor]), n, reach, 16)[: len(v)]
    c = np.clip(c * (dark + (1 - dark) * light[:, None]), 0, 1)
    return {"p": to_blender(v).astype(np.float32), "n": to_blender(n).astype(np.float32),
            "uv": np.full((len(v), 2), -1.0, dtype=np.float32), "c": c.astype(np.float32), "i": t.astype(np.uint32)}
