"""Soldiers for the Thermopylae walkthrough, modelled in Blender on a real body.

Every figure is Blender Studio's realistic male base mesh (CC0; see
common/body.py), posed with the right hand on the spear and the left forearm
under the shield, and dressed with clothing and armour cut from its own
surface (common/dress.py):
  hoplite  - Corinthian helmet with a crest from brow to nape, bronze cuirass with shoulder
             guards, chiton and pteruges, greaves, a bronze-faced aspis and a
             dory with a sauroter (Spartans, Thespians, Thebans, allies, Phocians)
  persian  - full beard, soft felt tiara, dyed sleeved tunic and trousers, a bowed
             wicker spara carried from knee to chest, short spear with a
             counterweight, bow case, quiver slung on a strap (host, Medes)
  immortal - long robe with bordered hem and cuffs and a fillet, after the archers
             of Susa; spear with a silver pomegranate butt, as nine in ten of them
             carried (Herodotus 7.41); beard, quiver and bow case

Dress follows the period rather than a uniform: undyed linen and madder, aged
bronze, dyed Persian wool. A formation shows in one muted accent (the shield's
blazon and the crest, the tiara, the robe's borders), which is also its colour in the
legend. The page varies each figure's tone a little on top.

The page animates figures with a vertex-shader rig (src/thermopylae/soldier.ts).
Each mesh carries, per vertex, `gait` (0 body, +-1 legs, up to +-.8 cloth that sways
with them and +-.84 legs under a robe, which keep their knees straight, +-2 arms,
spear 3, sword 4, shield -3), `metal` (0..1; -1 marks a dyed tunic and -2 dyed
trousers, whose colour soldier.ts varies from man to man) and `weight` (how far a vertex
follows its limb), and each object the joints the rig pivots on (`rig`: hip
and shoulder (y, z), weapon hand and shield hand (x, y, z), metres in the page's frame
before FIGURE_SIZE). Feet stand on the ground and +z (three.js) is the front.

Figures are built with the spear side at +x, which is a man's left when +y is
up and +z ahead; `Figure.to_object` mirrors them, so in the finished models
the spear is in the right hand (-x) and the shield on the left arm. Every
label stays with its limb: gait +1 is the leg on the spear side.

  python scripts/blender/run.py models [--out public/thermopylae/models/soldiers.glb] [--preview file.png]
"""
import math
import os

import bpy  # noqa: I001 - bpy must load before bmesh when running as a module
import bmesh
import numpy as np
from mathutils import Matrix, Vector

from common.dress import Body, Part, decimate, from_bmesh, occlusion, smooth, srgb, to_blender, vertex_normals
from common.body import POSE
from common.io import SceneData

SKIN_GREEK = 0xA07052
SKIN_PERSIAN = 0x946548
BRONZE = 0x86683F
BRONZE_DARK = 0x7C603F
LEATHER = 0x4A3727
LINEN = 0xC4B393
MADDER = 0x7E3226
SPARTAN_CREST = 0x5E231C
IRON = 0x6F706A
WOOD = 0x6A4F33
GOLD = 0xA88A45
SILVER = 0x9A978E
WICKER = 0x6B5836
RAWHIDE = 0x3F2E20
HAIR = 0x2B211A
BEARD = 0x3D2E24
PTERUGES = 0x8A6F4E
DRESS = {
    # Persian formations: tunic (or robe), trousers. Herodotus (7.61) gives the
    # Persians and Medes sleeved tunics "of many colours": dyed wool, not the
    # undyed tan of skin, so a man never reads as one colour from cap to boot
    "host": (0x744A3C, 0x3B342C),
    "medes": (0x4F543F, 0x3E3528),
    "immortals": (0xA88F63, 0x4F4032),
}
BUDGET = {"LOD0": 2500, "LOD1": 540}
# decimation spares a small part down to this many triangles, so a sleeve,
# greave or shoulder guard never collapses away in the far model
KEEP = 16
# how far a leg swings under a long robe, against a free one; and its gait there:
# the rig's knee takes hold from .85, and a bent knee would come out through the cloth
ROBED, ROBED_GAIT = 0.62, 0.84


def P(x, y, z):
    """three.js-local (x to the spear side, y up, z front) -> Blender (x, -z, y)"""
    return Vector((x, -z, y))


def muted(color):
    """A formation's accent: its legend colour, desaturated and darkened to a plausible dye."""
    c = srgb(color)
    grey = np.full(3, c @ np.array([0.2126, 0.7152, 0.0722]))
    return (grey + (c - grey) * 0.72) * 0.72


def worn(color, depth):
    """A linear colour as old paint or washed cloth shows it: half its strength, and `depth` as bright"""
    grey = np.full(3, color @ np.array([0.2126, 0.7152, 0.0722]))
    return (grey + (color - grey) * 0.55) * depth


def relabel(source, part):
    """Give a decimated part its rig back from the original surface facing the same way: the nearest
    vertex alone may lie on the flank an arm hangs against, and would tear out with the arm."""
    if part is source or len(part.verts) == len(source.verts):
        return part
    a, b = (np.concatenate([p.verts, vertex_normals(p.verts, p.tris) * 0.08], axis=1) for p in (source, part))
    near = np.array([((a - v) ** 2).sum(axis=1).argmin() for v in b])
    for name in ("color", "gait", "metal", "weight"):
        setattr(part, name, getattr(source, name)[near])
    return part


def clip(part, field):
    """The part of a surface where `field` (per vertex) is above 0, cut clean across its triangles"""
    verts, attrs = list(part.verts), {k: list(getattr(part, k)) for k in ("color", "gait", "metal", "weight")}
    made, tris = {}, []

    def cut(a, b):
        """where the edge from a (kept) to b (cut away) crosses 0"""
        if (a, b) not in made:
            t = field[a] / (field[a] - field[b])
            made[a, b] = len(verts)
            verts.append(part.verts[a] + (part.verts[b] - part.verts[a]) * t)
            for k, v in attrs.items():
                v.append(getattr(part, k)[a])
        return made[a, b]

    for tri in part.tris[(field[part.tris] > 0).any(axis=1)]:
        ring = []
        for a, b in zip(tri, np.roll(tri, -1)):
            if field[a] > 0:
                ring.append(a)
            if (field[a] > 0) != (field[b] > 0):
                ring.append(cut(a, b) if field[a] > 0 else cut(b, a))
        tris += [(ring[0], ring[i], ring[i + 1]) for i in range(1, len(ring) - 1)]
    used, tris = np.unique(np.array(tris), return_inverse=True)
    return Part(np.array(verts)[used], tris.reshape(-1, 3), *(np.array(v)[used] for v in attrs.values()), part.smooth, part.decimate)


def cut_shell(b, field, *args, **kwargs):
    """`Body.shell` where `field` (metres, per body vertex) is above 0, with a clean edge instead of a torn one"""
    grown = np.zeros(len(b.t), dtype=bool)
    grown[b.tris[(field[b.tris] > 0).any(axis=1)]] = True
    return clip(b.shell(grown, *args, **kwargs), field[np.unique(b.faces(grown))])


class Figure:
    """Parts gathered into one mesh with per-vertex colour, gait, metal and weight."""

    def __init__(self, name, rig):
        self.name = name
        self.rig = rig
        self.parts = []

    def add(self, part, worth=1.0):
        part.worth = worth
        self.parts.append(part)
        return part

    def add_bmesh(self, bm, color, gait=0.0, metal=0.0, weight=1.0, smooth=True):
        return self.add(from_bmesh(bm, color, gait, metal, weight, smooth))

    def fit(self, budget):
        """Decimate the body-drawn parts together to bring the figure within budget,
        the large ones (the skin) most: small parts keep at least KEEP triangles, and
        those the eye goes to (`worth` over 1) more than their share."""
        source = self.parts

        def ratios(r):
            return [min(1.0, max(r * getattr(p, "worth", 1.0), KEEP / max(p.tri_count, 1))) if p.decimate else 1.0 for p in source]

        fixed = sum(p.tri_count for p in source if not p.decimate)
        ratio = (budget - fixed) / max(1, sum(p.tri_count for p in source if p.decimate))
        # collapse decimation lands near, not on, its ratio: tighten until within budget
        for _ in range(12):
            self.parts = [relabel(p, decimate(p, q)) for p, q in zip(source, ratios(ratio))]
            if self.tris <= budget:
                return
            ratio *= (budget - fixed) / max(1, self.tris - fixed) * 0.98
        raise AssertionError(f"{self.name}: cannot fit {budget} triangles")

    @property
    def tris(self):
        return sum(p.tri_count for p in self.parts)

    def to_object(self, shade=True):
        verts, tris, col, gait, metal, weight, smooth_flags = [], [], [], [], [], [], []
        base = 0
        for p in self.parts:
            verts.append(p.verts)
            tris.append(p.tris + base)
            col.append(p.color)
            gait.append(p.gait)
            metal.append(p.metal)
            weight.append(p.weight)
            smooth_flags.append(np.full(p.tri_count, p.smooth))
            base += len(p.verts)
        verts, tris = np.concatenate(verts), np.concatenate(tris)
        col = np.concatenate(col)
        if shade:
            # folds, armpits and the space under the helmet darken, as in the renders
            ao = occlusion(verts, tris, vertex_normals(verts, tris))
            col = col * (0.45 + 0.55 * ao)[:, None]
        # the spear belongs in the right hand: see the note at the top
        verts, tris = verts * (-1.0, 1.0, 1.0), tris[:, ::-1]
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(verts.tolist(), [], tris.tolist())
        me.polygons.foreach_set("use_smooth", np.concatenate(smooth_flags))
        me.update()
        rgba = np.concatenate([col, np.ones((len(col), 1))], axis=1).astype(np.float32)
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        attr.data.foreach_set("color", rgba.ravel())
        me.color_attributes.active_color = attr
        for name, values in (("_gait", gait), ("_metal", metal), ("_weight", weight)):
            me.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", np.concatenate(values).astype(np.float32))
        obj = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(obj)
        obj["rig"] = self.rig
        obj["tris"] = len(tris)
        return obj


# ---------- primitive builders (three.js-local coordinates) ----------

def lathe(profile, segments, center=(0, 0, 0), sx=1.0, sz=1.0, cap_bottom=True, cap_top=True, twist=0.0):
    """Rings of (y, r) about a vertical axis; elliptical with sx, sz."""
    bm = bmesh.new()
    rings = []
    for y, r in profile:
        ring = []
        for i in range(segments):
            a = 2 * math.pi * i / segments + twist
            ring.append(bm.verts.new(P(center[0] + math.sin(a) * r * sx, center[1] + y, center[2] + math.cos(a) * r * sz)))
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    if cap_bottom and profile[0][1] > 1e-4:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top and profile[-1][1] > 1e-4:
        bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def sphere(radius, center, segments=10, rings=6, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    s = Matrix.Diagonal((scale[0], scale[2], scale[1], 1.0))
    bmesh.ops.transform(bm, matrix=Matrix.Translation(P(*center)) @ s, verts=bm.verts)
    return bm


def rod(a, b, r0, r1, segments=6):
    """A tapered cylinder between two three.js-local points."""
    bm = bmesh.new()
    pa, pb = P(*a), P(*b)
    d = pb - pa
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=r0, radius2=r1, depth=d.length)
    rot = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((pa + pb) / 2) @ rot, verts=bm.verts)
    return bm


def tube(points, radii, segments=8, cap=True):
    """A round tube swept through three.js-local joints, with a rotation-minimising
    frame so it never twists; smooth-shaded it reads as a limb, not a prism."""
    bm = bmesh.new()
    pts = [P(*p) for p in points]
    n = len(pts)
    tangents = []
    for i in range(n):
        a = pts[max(0, i - 1)]
        b = pts[min(n - 1, i + 1)]
        tangents.append((b - a).normalized())
    ref = Vector((1, 0, 0)) if abs(tangents[0].x) < 0.9 else Vector((0, 1, 0))
    normal = tangents[0].cross(ref).normalized()
    rings = []
    for i, (p, t) in enumerate(zip(pts, tangents)):
        normal = (normal - t * normal.dot(t)).normalized()  # parallel transport
        binormal = t.cross(normal)
        r = radii[i] if isinstance(radii[i], (tuple, list)) else (radii[i], radii[i])
        ring = [bm.verts.new(p + normal * math.cos(a) * r[0] + binormal * math.sin(a) * r[1])
                for a in (2 * math.pi * k / segments for k in range(segments))]
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(segments):
            j = (k + 1) % segments
            bm.faces.new((r0[k], r0[j], r1[j], r1[k]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


# ---------- the archetypes ----------

def _shoulders(b):
    sx, sy, sz = b.shoulder
    return np.minimum(np.linalg.norm(b.t - (sx, sy, sz), axis=1), np.linalg.norm(b.t - (-sx, sy, sz), axis=1))


def _bare(b, covered, colour):
    """The body where it shows, as far as the wrists"""
    faces = b.tris[~covered[b.tris].all(axis=1)]
    return clip(b.skin(covered, colour), _forearm(b)[np.unique(faces)])


HEAD_Z = 0.055  # the head's centre lies a little forward of the body's axis


def _over_ears(b, offset):
    """What to `grow` a head covering by so that it runs smooth over the ears: metal and felt do not mould to them"""
    ear = ~b.arms & (np.abs(b.x) > 0.06) & (np.hypot((b.z - 0.025) / 0.045, (b.y - 1.595) / 0.062) < 1)
    edges = np.concatenate([b.tris[:, [0, 1]], b.tris[:, [1, 2]], b.tris[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    edges = edges[ear[edges[:, 0]]]
    count = np.maximum(np.bincount(edges[:, 0], minlength=len(b.t)), 1)[:, None]
    flat = b.t.copy()
    for _ in range(300):
        mean = np.stack([np.bincount(edges[:, 0], flat[edges[:, 1], k], len(b.t)) for k in range(3)], axis=1) / count
        flat[ear] = mean[ear]
    flat[ear] += np.sign(b.x[ear])[:, None] * np.array((offset, 0.0, 0.0))
    grown = b.t + np.stack([b.normals[:, 0], b.normals[:, 2], -b.normals[:, 1]], axis=1) * offset
    return np.where(ear[:, None], flat - grown, 0.0)


def _crest_path(b):
    """The helmet's crown line from the brow over to the nape: points just clear of it, and the way out from the head at each."""
    middle = np.array((1.64, HEAD_Z))
    from_middle = np.stack([b.y, b.z], axis=1) - middle
    pts = []
    for turn in np.radians(np.linspace(38, -112, 7)):
        out = np.array((math.cos(turn), math.sin(turn)))
        ahead = from_middle @ out
        near = (np.abs(b.x) < 0.02) & ~b.arms & (np.abs(from_middle @ (-out[1], out[0])) < 0.02) & (ahead > 0)
        pts.append((middle + out * (float(ahead[near].max()) + 0.014), out))
    return pts


def _spear(fig, b, detail, length, below, tip, butt, butt_colour=BRONZE):
    """A shaft upright through the spear hand, its head leaning a touch forward."""
    gx, gy, gz = b.joints["grip"]
    tilt = 0.05

    def at(dy):
        return (gx, gy + dy * math.cos(tilt), gz + dy * math.sin(tilt))

    top = length - below
    fig.add_bmesh(rod(at(-below), at(top), 0.017, 0.014, 7 if detail else 4), WOOD, gait=3)
    fig.add_bmesh(rod(at(top - 0.02), at(top + tip), 0.03, 0.002, 6 if detail else 3), IRON, gait=3, metal=0.8)
    if butt == "spike" and detail:
        fig.add_bmesh(rod(at(-below - 0.16), at(-below + 0.01), 0.003, 0.02, 6), butt_colour, gait=3, metal=0.75)
    elif butt == "ball":
        fig.add_bmesh(sphere(0.04, at(-below), 8 if detail else 4, 5 if detail else 3), butt_colour, gait=3, metal=0.85)
    # the sword, shown only when the spears break (the rig hides it until then)
    fig.add_bmesh(rod((gx, gy, gz), (gx, gy + 0.52, gz), 0.026, 0.004, 4 if detail else 3), IRON, gait=4, metal=0.85)


def _shield_centre(b, forward):
    """In front of the left forearm's middle, where the arm passes behind the shield."""
    elbow, wrist = b.joints["forearm.L"]
    mid = (np.asarray(elbow) + np.asarray(wrist)) / 2
    return (float(mid[0]) - 0.1, float(mid[1]), float(max(mid[2], np.asarray(wrist)[2])) + forward)


def _rig(b):
    hip, sh = b.joints["hip"], b.shoulder

    def wrist(name):
        # as `Figure.to_object` leaves it: the spear hand on the man's right
        x, y, z = b.joints[name]
        return [-float(x), float(y), float(z)]

    return {"hip": [float(hip[1]), float(hip[2])], "shoulder": [float(sh[1]), float(sh[2])], "hand": wrist("grip"), "shield": wrist("shield")}


def _hands(b):
    """Each hand, spear side first: (side, wrist, grip, the way the forearm runs, the way the hand runs)"""
    elbow, wrist = (np.asarray(p) for p in b.joints["forearm.L"])
    grip = np.asarray(b.joints["shield"])
    along = (grip - wrist) / np.linalg.norm(grip - wrist)
    size = np.linalg.norm(grip - wrist) / 0.3  # wrist to fingers, as common/body.py places the grips
    out = [(-1, wrist, wrist + along * size * 0.45, (wrist - elbow) / np.linalg.norm(wrist - elbow), along)]
    grip = np.asarray(b.joints["grip"])
    fore, along = (np.array((x, z, -y)) / np.linalg.norm((x, y, z)) for x, y, z in POSE["R"][1:])
    return [(1, grip - along * size * 0.45, grip, fore, along)] + out


def _forearm(b):
    """How far, metres, each vertex of an arm lies short of the wrist; large everywhere else.
    The base mesh's thumb tips stay behind where its hands hung: they count as hand."""
    out = np.full(len(b.t), 1.0)
    for side, wrist, _, fore, _ in _hands(b):
        arm = b.gait * side > 1.5
        out[arm] = ((wrist - b.t) @ fore)[arm]
    lost = b.hands.copy()
    while True:
        more = np.zeros(len(b.t), dtype=bool)
        more[b.tris[lost[b.tris].any(axis=1)]] = True
        more = (more & ~b.arms) | b.hands
        if (more == lost).all():
            break
        lost = more
    out[lost] = np.minimum(out[lost], -0.01)
    return out


def _fist(fig, hand, detail, color=SKIN_GREEK):
    """A closed hand: the fingers wrapped round the shaft, the thumb over them, the back of the hand behind"""
    side, wrist, grip, _, along = hand
    up = np.array((0.0, 1.0, 0.0))
    out = np.cross(up, along) * side
    gait = 2.0 * side
    palm = (wrist + grip) / 2 + out * 0.012 + along * 0.008
    reach = np.linalg.norm(grip - wrist)
    if not detail:
        # far off, one lump: hardly more than a point of colour on the shaft
        bm = sphere(1, (0, 0, 0), 5, 3)
        for v in bm.verts:
            v.co = to_blender((palm + grip) / 2 + np.stack([along * 0.075, up * 0.05, out * 0.04], axis=1) @ np.array(v.co))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        fig.add_bmesh(bm, color, gait=gait)
        return
    # knuckles stand proud, so four fingers show
    heights = np.linspace(0.042, -0.042, 9)
    radii = np.where(np.arange(9) % 2, 0.038, 0.03)
    turns = np.linspace(-0.35, 3.9, 7)
    verts, tris = [], []
    for r, (h, radius) in enumerate(zip(heights, radii)):
        for a in turns:
            verts.append(grip + up * h + (out * math.cos(a) + along * math.sin(a)) * radius)
            if r and len(verts) % len(turns):
                k = len(verts) - 1
                n = k - len(turns)
                tris += [(n, k, k + 1), (n, k + 1, n + 1)]
    n = len(turns)
    for row, turned in ((0, False), (len(heights) - 1, True)):
        verts.append(grip + up * heights[row] * 1.05)
        rim = [row * n + k for k in range(n)]
        tris += [(len(verts) - 1, a, c)[:: -1 if turned else 1] for a, c in zip(rim, rim[1:])]
    fig.add(Part(to_blender(np.array(verts)), tris if side > 0 else np.array(tris)[:, ::-1], color, gait, decimate=False))
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=1)
    frame = np.stack([along * (reach * 0.5 + 0.034), up * 0.041, out * 0.025], axis=1)
    for v in bm.verts:
        v.co = to_blender(palm + frame @ np.array(v.co))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    fig.add_bmesh(bm, color, gait=gait)
    thumb = [palm + up * 0.026 - along * 0.012, grip + up * 0.05 - out * 0.026 - along * 0.004, grip + up * 0.036 - out * 0.034 + along * 0.03]
    fig.add_bmesh(tube([tuple(q) for q in thumb], (0.014, 0.012, 0.008), 5), color, gait=gait)


def _boots(fig, b, detail, top, colour, thick=0.01, gait=1.0, weight=1.0):
    """Soft shoes, one hull round each foot up to `top`: toes do not show through leather"""
    for side in (1, -1):
        foot = b.legs & (b.gait * side > 0) & (b.y < top)
        bm = bmesh.new()
        for v in b.co[foot] + b.normals[foot] * thick:
            bm.verts.new(v)
        inside = bmesh.ops.convex_hull(bm, input=bm.verts)["geom_interior"]
        bmesh.ops.delete(bm, geom=[g for g in inside if isinstance(g, bmesh.types.BMVert)], context="VERTS")
        shoe = from_bmesh(bm, colour, gait * side, weight=weight)
        shoe.decimate = True
        shoe = decimate(shoe, (44 if detail else 14) / shoe.tri_count)
        shoe.decimate = False
        fig.add(shoe)


def _folds(part, segments, depth):
    """Hang a lofted skirt in folds: deeper toward the hem, no two alike, never into the legs"""
    rings = len(part.verts) // segments
    for r in range(rings):
        ring = slice(r * segments, (r + 1) * segments)
        v = part.verts[ring]
        middle = (v.max(axis=0) + v.min(axis=0)) / 2
        a = np.arange(segments) / segments * 2 * math.pi
        fold = 0.6 * np.cos(a * 7 + 0.6 + 0.15 * r) + 0.4 * np.cos(a * 4 + 2.1)
        deep = (r / (rings - 1)) ** 1.5
        flat = v - middle
        flat[:, 2] = 0
        v += flat / np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-6) * (depth * deep * (fold + 0.3))[:, None]
        part.color[ring] *= (1 + 0.16 * deep * fold)[:, None]
    return part


def _strips(part, segments, keep=2, of=3, dark=0.8):
    """Cut a skirt into hanging strips, `keep` of every `of` segments, each second one `dark` as bright"""
    quads = np.arange(len(part.tris)) // 2 % segments
    part.tris = part.tris[quads % of < keep]
    verts = part.tris.reshape(-1)
    shade = np.repeat(np.where(quads[quads % of < keep] // of % 2, dark, 1.15), 3)
    # every strip its own vertices, or neighbours would blend
    strip = np.repeat(quads[quads % of < keep] // of, 3)
    keys, tris = np.unique(np.stack([strip, verts], axis=1), axis=0, return_inverse=True)
    first = np.zeros(len(keys))
    first[tris.ravel()] = shade
    v = keys[:, 1]
    return Part(part.verts[v], tris.reshape(-1, 3), part.color[v] * first[:, None], part.gait[v], part.metal[v], part.weight[v], part.smooth, decimate=False)


def _mouth(b):
    """The base mesh's mouth and nostrils are hollow: what lies behind the lips never shows"""
    return (np.abs(b.x) < 0.035) & (b.y > 1.49) & (b.y < 1.59) & (b.z > 0.04) & (b.z < 0.135 - 6 * b.x ** 2) & ~b.arms


def _beard(b, detail, thick, colour, skin):
    """A full beard: along the jaw from the ears, round the mouth and a little below the chin, thinning into the skin"""
    if not detail:
        # far off, a band from ear to ear under the mouth: decimation would shave him
        verts, tris = [], []
        for r, (middle, ear, out) in enumerate(((1.532, 1.6, 0.012), (1.505, 1.53, 0.024), (1.466, 1.492, 0.004))):
            for c, turn in enumerate(np.radians((-88, -50, 0, 50, 88))):
                way = np.array((math.sin(turn), 0.0, math.cos(turn)))
                h = middle + (ear - middle) * abs(turn) / np.radians(88)
                near = ~b.arms & (np.abs(b.y - max(h, 1.49)) < 0.012)
                from_middle = b.t[near] - (0.0, 0.0, HEAD_Z)
                ahead = from_middle @ way
                skin_at = ahead[np.linalg.norm(from_middle * (1, 0, 1) - np.outer(ahead, way), axis=1) < 0.02].max()
                verts.append((0.0, h, HEAD_Z) + way * (skin_at + out))
                if r and c:
                    k = len(verts) - 1
                    tris += [(k - 6, k - 1, k), (k - 6, k, k - 5)]
        return Part(to_blender(np.array(verts)), tris, colour, decimate=False)
    x, y = np.abs(b.x), b.y
    cheek = np.interp(x, (0.0, 0.025, 0.05, 0.062, 0.075, 0.09), (1.567, 1.566, 1.553, 1.572, 1.6, 1.61))
    mouth = 1 - np.hypot(x / 0.027, (y - 1.539) / 0.0135)
    field = np.minimum(np.minimum(cheek - y, y - 1.478), -mouth * 0.012)
    field = np.where(~b.arms & (b.z > HEAD_Z - 0.01), np.minimum(field, b.z - HEAD_Z + 0.01), -1.0)
    full = smooth(0.0, 0.03, field) * smooth(1.55, 1.5, y)
    grow = np.stack([np.zeros_like(y), -0.024 * full, 0.012 * full], axis=1)
    k = (0.35 + 0.65 * smooth(0.0, 0.012, field))[:, None]
    # hair catches the light in strands, not as one flat patch
    strand = 1 + 0.18 * np.sin(b.x * 460) * np.cos(y * 170 + b.x * 90)
    return cut_shell(b, field, 0.003 + thick * smooth(0.0, 0.015, field), (srgb(skin) * (1 - k) + srgb(colour) * k) * strand[:, None], grow=grow)


def hoplite(b, group, detail):
    fig = Figure("hoplite", _rig(b))
    x, y, z, arms, legs = b.x, b.y, b.z, b.arms, b.legs
    accent = muted(group["color"])
    spartan = group["id"] == "spartans"
    chiton = MADDER if spartan else LINEN
    shoulders = _shoulders(b)
    neck = b.joints["shoulder"][1] + 0.06
    trunk = ~arms & (y > 0.97) & (y < neck)
    # Corinthian helmet: the head's shell with almond eyes and a slot for the
    # mouth, a guard down the nose, its cheek pieces and neck guard flaring out below
    lower = 1.465 - 0.035 * smooth(HEAD_Z + 0.02, HEAD_Z - 0.06, z)
    eyes = 0.02 * (1 - np.hypot((np.abs(x) - 0.037) / 0.036, (y - 1.62) / 0.02))
    slot = np.minimum(np.interp(y, (1.465, 1.53, 1.6), (0.034, 0.024, 0.014)) - np.abs(x), 1.6 - y)
    guard = np.minimum(0.011 - np.abs(x), y - 1.556)
    face = np.where(z > HEAD_Z + 0.03, np.minimum(np.maximum(eyes, slot), -guard), -1.0)
    helmet = np.where(arms, -1.0, np.minimum(y - lower, -face))
    inside = (z > HEAD_Z + 0.02) & (np.abs(x) < 0.085) & (y > 1.47) & (y < 1.665)
    sleeve = np.where(arms, np.minimum(0.2 - shoulders, shoulders - 0.115), -1.0)
    greave = np.where(legs, np.minimum(y - 0.12, 0.505 + 0.035 * smooth(-0.02, 0.05, z) - y), -1.0)

    covered = (trunk & (y < neck - 0.03)) | (~arms & (y > 0.62) & (y < 0.98)) | (arms & (shoulders < 0.17)) | (legs & (y > 0.15) & (y < 0.49)) | (legs & (y < (0.0 if detail else 0.1))) | ((helmet > 0) & ~inside) | _mouth(b)
    fig.add(_bare(b, covered, SKIN_GREEK))
    for hand in _hands(b):
        _fist(fig, hand, detail)
    if not detail:
        _boots(fig, b, detail, 0.13, SKIN_GREEK, 0.0)
    fig.add(cut_shell(b, sleeve, 0.012, chiton))
    segments = 28 if detail else 12
    fig.add(_folds(b.skirt(0.99, 0.62 if detail else 0.64, chiton, pad=0.036, flare=0.05, rings=4 if detail else 3, segments=segments), segments, 0.026))
    # pteruges: stiff strips of linen and leather hanging below the cuirass; far off, the gaps are painted on
    segments = 48 if detail else 14
    pteruges = b.skirt(0.99, 0.80, PTERUGES, pad=0.058, flare=0.035, rings=2, segments=segments)
    fig.add(_strips(pteruges, segments) if detail else _strips(pteruges, segments, 1, 1, dark=0.5))
    # cuirass and shoulder guards in one piece, or the arm tears it at the seam
    fig.add(cut_shell(b, np.where(arms, 0.13 - shoulders, np.minimum(y - 0.965, neck - y)), np.where(arms, 0.036, 0.03), BRONZE, metal=0.72), worth=1.0 if detail else 1.8)
    fig.add(cut_shell(b, greave, 0.014, BRONZE, metal=0.7))
    radial = np.stack([x, np.zeros_like(x), z - HEAD_Z], axis=1)
    radial /= np.maximum(np.linalg.norm(radial, axis=1, keepdims=True), 1e-6)
    flare = smooth(1.56, 1.45, y)[:, None] * 0.05 * radial
    dome = np.stack([np.zeros_like(y), np.maximum(y - 1.63, 0) * 0.25, np.zeros_like(y)], axis=1)
    # close to the face in front, or daylight shows behind the nose guard
    thick = 0.022 - 0.012 * smooth(HEAD_Z + 0.03, HEAD_Z + 0.08, z)
    fig.add(cut_shell(b, helmet, thick, BRONZE, metal=0.8, grow=flare + dome + _over_ears(b, 0.022)), worth=1.7)
    crest = _crest_path(b)
    # the same horsehair crest near and far, only coarser far off: never a block. It is dyed:
    # black or undyed, it looks from a hillside like hair on a bare head
    heights = (0.035, 0.08, 0.095, 0.095, 0.085, 0.065, 0.03)
    along = range(7) if detail else (0, 1, 3, 5, 6)
    fig.add_bmesh(tube([(0, *(crest[i][0] + crest[i][1] * heights[i] * 0.55)) for i in along],
                       [(heights[i] * 0.55, 0.018) for i in along], 8 if detail else 4), SPARTAN_CREST if spartan else accent * 0.5)
    # aspis: a convex bronze-faced dish with a rim and the formation's blazon, its paint long in the sun
    paint = worn(accent, 0.72)
    # near enough for the forearm to lie inside the bowl and the hand to have the grip at its rim
    centre = _shield_centre(b, 0.03)
    dish = lathe([(0.0, 0.45), (0.05, 0.40), (0.085, 0.24), (0.095, 0.0)] if detail else [(0.0, 0.46), (0.07, 0.3), (0.095, 0.0)], 20 if detail else 8, cap_bottom=False)
    fig.add_bmesh(_face_forward(dish, centre), BRONZE_DARK, gait=-3, metal=0.3)
    front = (centre[0], centre[1], centre[2] + 0.097)
    if detail:
        ring = lathe([(0.012, 0.47), (0.012, 0.43)], 20, cap_bottom=False, cap_top=False)
        fig.add_bmesh(_face_forward(ring, centre), BRONZE, gait=-3, metal=0.85)
        blazon = lathe([(0.0, 0.22), (0.0, 0.0)], 16, cap_bottom=False, cap_top=False)
        fig.add_bmesh(_face_forward(blazon, front), paint, gait=-3)
    else:
        blazon = lathe([(0.0, 0.24), (0.005, 0.0)], 8, cap_bottom=True, cap_top=False)
        fig.add_bmesh(_face_forward(blazon, front), paint, gait=-3)
    _spear(fig, b, detail, 2.5, 0.95, 0.24, "spike")
    return fig


def persian(b, group, detail, immortal=False):
    fig = Figure("immortal" if immortal else "persian", _rig(b))
    x, y, z, arms, legs = b.x, b.y, b.z, b.arms, b.legs
    accent = muted(group["color"])
    tunic, trousers = (srgb(c) for c in DRESS[group["id"]])
    neck = b.shoulder[1] + 0.06
    forearm = _forearm(b)
    hem = 0.12 if immortal else 0.5
    head = ~arms & (y > 1.47)
    # the face shows in a round opening, open below for the beard
    opening = np.where(y > 1.575, 0.062 * (1 - np.hypot(x / 0.062, (y - 1.575) / 0.088)), 0.062 - np.abs(x))
    opening = np.where(z > HEAD_Z + 0.005, opening, -1.0)
    face = opening > 0
    gown = np.where(arms, forearm, np.minimum(y - 0.96, neck - y))

    # sleeves close in on the wrist
    cuff = 0.45 + 0.55 * smooth(0.0, 0.12, forearm)

    # under a robe the shins stay, for when a step shows them below the hem
    shoe = 0.1 if immortal else 0.12
    covered = (gown > np.where(arms, 0.07, 0.03)) | (legs & (y > (0.4 if immortal else 0.09))) | (legs & (y < shoe - 0.03)) | (~arms & (y > (0.4 if immortal else hem + 0.02)) & (y < 0.98)) | (head & ~face) | _mouth(b)
    skin = fig.add(_bare(b, covered, SKIN_PERSIAN))
    if immortal:
        leg = (np.abs(skin.gait) < 1.5) & (skin.gait != 0)
        skin.gait, skin.weight = np.where(leg, skin.gait * ROBED_GAIT, skin.gait), np.where(leg, ROBED, skin.weight)
    for hand in _hands(b):
        _fist(fig, hand, detail, SKIN_PERSIAN)
    if immortal:
        # robe, in one piece so the arms do not tear it, and bordered in the
        # formation's colour at the cuffs and hem: bands with edges, not a glow
        border = worn(accent, 0.7)
        fig.add(cut_shell(b, gown, np.where(arms, 0.03 * cuff, 0.024), tunic))
        fig.add(cut_shell(b, np.where(arms, np.minimum(forearm + 0.004, 0.05 - forearm), -1.0), 0.03 * cuff + 0.007, border))
        segments = 28 if detail else 12
        fig.add(_folds(b.skirt(0.99, hem, tunic, pad=0.035, flare=0.13, rings=6 if detail else 4, segments=segments, trim=(0.22, border)), segments, 0.05))
        fig.add(cut_shell(b, np.where(head, np.minimum(y - 1.475, np.maximum(-opening, y - 1.645)), -1.0), 0.014, HAIR))
        fig.add(cut_shell(b, np.where(head, np.minimum(y - 1.655, 1.69 - y), -1.0), 0.022, GOLD, metal=0.7))
    else:
        fig.add(cut_shell(b, gown, np.where(arms, 0.02 * cuff, 0.022), tunic, metal=-1))  # in one piece, or the arms tear it
        segments = 24 if detail else 12
        fig.add(_folds(b.skirt(0.99, hem, tunic, pad=0.04, flare=0.075, rings=5 if detail else 3, segments=segments, metal=-1, sway=0.74, grip=2.4), segments, 0.04))
        # the legs end out of sight under the tunic: a thigh would come through it at the lunge
        fig.add(cut_shell(b, np.where(legs, np.minimum(y - 0.07, hem + 0.13 - y), -1.0), 0.017, trousers, metal=-2))
        # A soft felt tiara with flaps beside the chin and over the neck, bound round the brow in the
        # formation's colour. The crown swells over the binding and slumps back: drawn close to the
        # skull, in one plain colour, it passed for a bald head.
        brow = 1.674 + 0.2 * (z - HEAD_Z)
        above = np.maximum(y - brow, 0)
        swell = 0.017 * smooth(0.0, 0.03, above) * smooth(0.1, 0.05, above) / np.maximum(np.hypot(x, z - HEAD_Z), 0.03)
        crown = np.stack([x * swell, above * 0.85, (z - HEAD_Z) * swell - above * 0.7], axis=1)
        smoothed = _over_ears(b, 0.02)
        # thinner toward its lower edge, to end in under the collar and not through it
        thick = 0.02 - 0.012 * smooth(1.54, 1.49, y)
        fig.add(cut_shell(b, np.where(~arms & (y > 1.44), np.minimum(y - 1.462 + 0.02 * smooth(HEAD_Z, HEAD_Z - 0.06, z), -opening), -1.0), thick, accent * 0.26, grow=crown + smoothed), worth=1.4)  # felt, dyed well deeper than skin
        fig.add(cut_shell(b, np.where(head, 0.015 - np.abs(y - brow), -1.0), 0.026 if detail else 0.036, accent * 0.8, grow=smoothed), worth=4 if detail else 1.4)
    fig.add(_beard(b, detail, 0.011, BEARD, SKIN_PERSIAN))
    if detail:
        fig.add(b.skirt(1.005, 0.965, LEATHER, pad=0.045, flare=0.0, rings=2, segments=20))  # belt
    # a man in a long robe takes shorter steps
    _boots(fig, b, detail, shoe, LEATHER, gait=ROBED_GAIT if immortal else 1.0, weight=ROBED if immortal else 1.0)
    if not immortal:
        # spara: a wicker shield bound in rawhide, bowed, its top arched; carried
        # on the forearm from the knee to the chest, never over the face
        cx, _, cz = _shield_centre(b, 0.06)
        cols, rows = (6, 12) if detail else (4, 4)
        w, bottom, top = 0.48, 0.5, 1.26
        verts, tris, colours = [], [], []
        for r in range(rows + 1):
            for c in range(cols + 1):
                u, v = c / cols, r / rows
                arch = 1 - (2 * u - 1) ** 2
                verts.append((cx + (u - 0.5) * w, bottom + v * (top - bottom + 0.05 * arch), cz + 0.08 * arch))
                rim = r in (0, rows) or c in (0, cols)
                colours.append(srgb(RAWHIDE) if rim else srgb(WICKER) * (0.72 if r % 2 else 1.1))
        for r in range(rows):
            for c in range(cols):
                a = r * (cols + 1) + c
                tris += [(a, a + 1, a + cols + 2), (a, a + cols + 2, a + cols + 1)]
        fig.add(Part(to_blender(np.array(verts)), tris, np.array(colours), gait=-3, smooth=bool(detail), decimate=False))
    _spear(fig, b, detail, 2.0, 0.72, 0.19, "ball", SILVER if immortal else BRONZE)
    # bow case on the left hip; the quiver lies along the back, slung on a strap across the chest
    case = fig.add_bmesh(rod((-0.2, 1.02, -0.06), (-0.27, 0.6, 0.02), 0.065, 0.045, 6 if detail else 4), LEATHER)
    # it sways with the cloth it hangs against
    case.gait = -(0.65 if immortal else 0.74) * smooth(b.hip, b.hip - 0.25, case.verts[:, 2])
    fig.add_bmesh(rod((0.1, 1.46, -0.155), (0.0, 0.97, -0.125), 0.052, 0.045, 6 if detail else 4), srgb(LEATHER) * 1.3)
    if detail:
        slung = np.abs((x - 0.05) * 0.94 - (y - 1.24) * 0.34 * np.where(z > 0, 1.6, 1.0))
        fig.add(cut_shell(b, np.where(~arms, np.minimum(0.016 - slung, np.minimum(y - 0.97, neck - 0.005 - y)), -1.0), 0.037, LEATHER))
    return fig


def _face_forward(bm, center):
    """Lathed discs are built about three-local +y (Blender +Z); turn them to face
    the soldier's front, three-local +z (Blender -Y), and move them to center."""
    rot = Matrix.Rotation(math.pi / 2, 4, "X")
    bmesh.ops.transform(bm, matrix=Matrix.Translation(P(*center)) @ rot, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


# ---------- build, export, preview ----------

def build_all(data):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    b = Body()
    objects = []
    for g in data["groups"]:
        for lod, detail in (("LOD0", 1), ("LOD1", 0)):
            if g["side"] == "greek":
                fig = hoplite(b, g, detail)
            else:
                fig = persian(b, g, detail, immortal=g["id"] == "immortals")
            fig.name = f"{g['id']}_{lod}"
            fig.fit(BUDGET[lod])
            obj = fig.to_object()
            objects.append(obj)
            print(f"  {obj.name:18s} {obj['tris']:5d} tris")
    return objects


def export(objects, out):
    from common.glb import mesh_arrays, write_glb

    os.makedirs(os.path.dirname(out), exist_ok=True)
    write_glb(out, [(o.name, mesh_arrays(o), {"rig": o["rig"].to_dict()}) for o in objects])
    print(f"  wrote {out} ({os.path.getsize(out) / 1024:.0f} KB)")


def main(argv):
    out = "public/thermopylae/models/soldiers.glb"
    preview = None
    if "--out" in argv:
        out = argv[argv.index("--out") + 1]
    if "--preview" in argv:
        preview = argv[argv.index("--preview") + 1]
    data = SceneData()
    objects = build_all(data)
    for o in objects:
        lod = o.name.rsplit("_", 1)[1]
        assert o["tris"] <= BUDGET[lod], f"{o.name} is over its triangle budget"
    export(objects, out)
    if preview:
        import preview as pv

        pv.lineup(objects, preview)
    return 0
