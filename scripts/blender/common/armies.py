"""The armies, posed exactly as the page poses them.

The page animates soldiers with a vertex-shader rig (rigShader in
src/thermopylae/soldier.ts). This is the same arithmetic in numpy, applied to
the Blender-modelled soldiers, then placed by each figure's exported
position, heading and visibility scale. Every figure becomes real geometry,
so Cycles sees exactly the formation the page shows.
"""
import math

import bpy
import numpy as np

from .coords import points_to_blender
from .materials import soldier_material

FIGURE_SIZE = 1.6  # soldier.ts; the rig's pivots are in these scaled units
# the primitive figures' joints (soldier.ts RIG), metres before FIGURE_SIZE
PRIMITIVE_RIG = {"hip": (0.78, 0.0), "shoulder": (1.325, 0.0), "hand": (-0.36, 1.1125, 0.075), "shield": (0.31, 1.0, 0.07)}
#: how far each shoulder stands from the middle of him, in the rig's scaled units
SHOULDER = 0.285


def tint(motion_x):
    """Each soldier's dye and complexion, as soldier.ts varies them: a stable
    hash of his walking phase (float32, like the GPU)."""
    m = np.asarray(motion_x, dtype=np.float32)
    tone = 0.76 + 0.46 * np.mod(m * np.float32(0.7548777), 1.0)
    warm = (np.mod(m * np.float32(0.5698403), 1.0) - 0.5) * 0.2
    return tone[:, None] * np.stack([1.0 + warm, np.ones_like(warm), 1.0 - warm], axis=1)


def dress(model, motion_x, dyes, own_dye):
    """(N, V, 3) vertex colours: a levy's tunics (`_metal` -1) and trousers (-2),
    each man's his own, picked as soldier.ts picks them (float32, like the GPU)."""
    rgb = np.repeat(model.col[None, :, :3], len(motion_x), axis=0)
    m = np.asarray(motion_x, dtype=np.float32)
    a, b = np.mod(m * np.float32(0.7071068), 1.0), np.mod(m * np.float32(0.4142136), 1.0)
    for part, (ka, kb), (pa, pb), depth in ((-1, (43.7, 27.3), (61.3, 89.9), 1.0), (-2, (37.1, 53.9), (71.3, 19.7), 0.55)):
        cloth = np.nonzero(np.round(model.metal) == part)[0]
        if len(cloth):
            own = np.mod(a * np.float32(ka) + b * np.float32(kb), 1.0)
            pick = np.mod(a * np.float32(pa) + b * np.float32(pb), 1.0)
            dyed = np.nonzero(own > own_dye)[0]
            rgb[np.ix_(dyed, cloth)] = (np.asarray(dyes)[(pick[dyed] * len(dyes)).astype(int)] * depth)[:, None, :]
    return rgb


NEAR_METRES = 160.0  # figures closer to the camera use the detailed model
#: how far outside the picture a man is still drawn, for the shadow he may throw into it
OFFSTAGE = 14.0


def _smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _turn(y, z, py, pz, a):
    """soldier.ts `joint` about a pivot: positive swings a hanging limb forward and up"""
    c, s = np.cos(a), np.sin(a)
    yy, zz = y - py, z - pz
    return c * yy + s * zz + py, -s * yy + c * zz + pz


def pose(pos, gait, battle, motion, t, rig=None, weight=None):
    """soldier.ts RIG_GLSL `rigFigure`, line for line; change both together.

    pos: (V,3) model vertices, already scaled by FIGURE_SIZE, three.js-local.
    gait: (V,). battle: (N,4), motion: (N,3) per figure: seed, walking weight and
    stride phase (radians, the ground covered). t: the rig's marchTime.
    rig: the model's joints (hip, shoulder (y, z); hand, shield (x, y, z), metres
    before FIGURE_SIZE), the primitive figures' by default. weight: (V,), how
    far each vertex follows its limb. Returns (N,V,3) posed vertices, three.js-local."""
    n, nv = len(battle), len(pos)
    rig = rig or PRIMITIVE_RIG
    hand = np.asarray(rig["hand"]) * FIGURE_SIZE
    grip = np.asarray(rig["shield"]) * FIGURE_SIZE
    hip = np.asarray(rig["hip"]) * FIGURE_SIZE
    shoulder = np.asarray(rig["shoulder"]) * FIGURE_SIZE
    weight = np.ones(nv) if weight is None else weight
    seed = motion[:, 0:1].astype(np.float32)
    h = [np.mod(seed * np.float32(k) + np.float32(o), 1.0).astype(np.float64)
         for k, o in ((0.7548777, 0.0), (0.5698403, 0.0), (0.3819660, 0.25), (0.2360680, 0.6))]
    seed = seed.astype(np.float64)
    walk, phase = motion[:, 1:2].astype(np.float64), motion[:, 2:3] + seed
    fight, fall, yielded, broken = (battle[:, k : k + 1].astype(np.float64) for k in range(4))
    mix = lambda a, b, k: a + (b - a) * k  # noqa: E731
    beat = np.mod(t * (0.36 + 0.24 * h[0]) + h[1] * 5.0, 1.0)
    jab = _smoothstep(0.0, 0.13, beat) * (1.0 - _smoothstep(0.2, 0.62, beat))
    overhand = (h[3] >= 0.42).astype(np.float64)
    # struck down: the way he goes over, forward, back or to one side; how high the
    # middle of a man lies then; and his knees, which give on the way
    way = (h[2] - 0.5) * 5.4
    dx, dz = np.sin(way), np.cos(way)
    on_side, level = np.abs(dx), np.abs(dz)
    lying = 0.27 + 0.11 * on_side
    buckle = np.sin(fall * 3.14159)
    arm = mix(mix(-0.35 + 0.6 * jab, 1.75 - 0.8 * jab, overhand), 1.6 - 1.45 * jab, broken) * fight
    arm = arm - np.sin(phase) * 0.1 * walk
    arm = mix(arm, 1.8 * h[1] - 0.1, fall) + 1.7 * yielded
    shield = fight * (0.1 + 0.16 * h[2] + 0.1 * jab) + np.sin(phase) * 0.06 * walk
    # the shield arm stays across him
    shield = mix(shield, 0.5 * h[3] - 0.3, fall) + 1.7 * yielded

    def reach(x, y, z, side, follow):
        """The arm on one side, and the hand at its end; limp, it turns out until it lies along the ground"""
        y, z = _turn(y, z, shoulder[0], shoulder[1], (arm if side > 0 else shield) * follow)
        # from the shoulder that is uppermost it hangs down in front of him
        turn = np.mod(2.0944 - way, 3.14159) - 0.5236 + np.where(way > 2.0944, 0.9, -0.9) * np.maximum(dx, 0.0) if side > 0 else -1.7 * np.maximum(dz, 0.0)
        turn = turn * fall * follow
        c, s = np.cos(turn), np.sin(turn)
        xx, zz = x + side * SHOULDER, z - shoulder[1]
        return c * xx - s * zz - side * SHOULDER, y, s * xx + c * zz + shoulder[1]

    def settle(x, z, tx, tz, at, clear):
        """`at` of the way down to where the point (tx, tz) lies `clear` above the ground"""
        drop = np.clip(lying - (dx * tx + dz * tz) - clear, -0.5, 0.45) * at * fall
        return x + dx * drop, z + dz * drop

    x = np.broadcast_to(pos[None, :, 0], (n, nv)).astype(np.float64).copy()
    y = np.broadcast_to(pos[None, :, 1], (n, nv)).astype(np.float64).copy()
    z = np.broadcast_to(pos[None, :, 2], (n, nv)).astype(np.float64).copy()
    rest = pos[:, 1]
    # what he holds is carried by a hand, (x, y, z), and stands off it by (qx, qy, qz)
    qx, qy, qz = np.zeros((n, nv)), np.zeros((n, nv)), np.zeros((n, nv))
    ox, oz, ground = np.repeat(dx, nv, 1), np.repeat(dz, nv, 1), np.full((n, nv), np.nan)

    arms = (gait < -1.5) | ((gait > 1.5) & (gait < 2.5))
    for side, wrist in ((1.0, hand), (-1.0, grip)):
        tip = reach(*(np.full((n, 1), v) for v in wrist), side, 1.0)
        m = arms & (gait * side > 0) & (np.abs(gait) < 2.5)
        along = np.hypot(y[:, m] - shoulder[0], z[:, m] - shoulder[1]) / math.hypot(wrist[1] - shoulder[0], wrist[2] - shoulder[1])
        x[:, m], y[:, m], z[:, m] = reach(x[:, m], y[:, m], z[:, m], side, weight[m])
        # a hand comes down to the ground, or on to his belly
        clear = 0.09 if side > 0 else 0.09 + 0.55 * np.maximum(-dz, 0.0)
        x[:, m], z[:, m] = settle(x[:, m], z[:, m], tip[0], tip[2], np.minimum(along, 1.0) * weight[m], clear)
        held = gait * side > 2.5
        if not held.any():
            continue
        q = [pos[None, held, k] - wrist[k] for k in range(3)]
        hx, hz = settle(tip[0], tip[2], tip[0], tip[2], 1.0, clear)
        x[:, held], y[:, held], z[:, held] = hx, tip[1], hz
        if side > 0:
            # weapons: the spear (gait 3) until it breaks, the sword (gait 4) after
            sword = gait[held] > 3.5
            shown = np.where(sword, broken, 1.0 - broken) * (1.0 - yielded)
            carry = mix((h[0] - 0.5) * 0.2 - 0.08 * walk, mix(-1.46, -1.7, overhand) - 0.08 * jab, fight)
            cut = mix(-0.45, mix(0.5, -1.7, jab), fight)
            a = np.where(sword, cut, carry) * (1.0 - fall)
            q = [v * shown for v in q]
            # it drops from his hand, and lies much the way he levelled it
            lie, low = (h[0] - 0.5) * 1.8, np.full((n, 1), 0.05)
        else:
            a = shield * (1.0 - fall)
            # the shield lands flat beside him, on its face or its back
            back = np.where(h[0] * 3.0 % 1.0 < 0.35, 0.0, 3.14159)
            lie, low = back, np.where(back > 0, -0.13, 0.34)
            out = np.where(dz * 0.8 - dx * 0.6 > 0, 1.0, -1.0)
            move = (0.9 - 0.44 * dz * out - (dz * out * hx - dx * out * hz)) * fall
            x[:, held] += dz * out * move
            z[:, held] -= dx * out * move
        qx[:, held] = q[0]
        qy[:, held], qz[:, held] = _turn(q[1], q[2], 0.0, 0.0, a)
        ox[:, held], oz[:, held], ground[:, held] = np.sin(lie), np.cos(lie), low
    knee = (hip[0] * 0.53, hip[1] + 0.02)
    # a man on his side draws up his legs
    curl = on_side * (0.1 + 0.6 * h[1]) * fall
    for side in (-1.0, 1.0):
        # cloth carries less than .8, and a leg under a robe .84: they sway, and only a bare or trousered leg has a knee
        m = (gait * side > 0) & (np.abs(gait) < 1.5)
        follow = np.abs(gait[m])
        own = np.mod(h[0] * 3.0 + side * 0.3, 1.0)
        below = 1.0 - _smoothstep(knee[0] - 0.1, knee[0] + 0.1, rest[m])
        bend = 0.62 * np.maximum(0.0, np.cos(phase + 0.4) * side) * walk + 0.1 * walk + 0.26 * fight
        bend = (mix(bend, on_side * (0.2 + 0.9 * own), fall) + 0.9 * buckle) * _smoothstep(0.85, 1.0, follow)
        yy, zz = _turn(y[:, m], z[:, m], knee[0], knee[1], -bend * below * weight[m])
        swing = np.sin(phase) * side * 0.42 * walk - side * 0.3 * fight - side * 0.07 * h[2] * (1.0 - walk)
        swing = (mix(swing, on_side * (own - 0.5) * 0.5, fall) + 0.45 * buckle) * follow * weight[m]
        y[:, m], z[:, m] = _turn(yy, zz, hip[0], hip[1], swing)
        # a fallen leg comes down until the foot touches the ground, wherever hip and knee have turned it
        leg = follow > 0.8
        m = np.nonzero(m)[0][leg]
        turned = (np.minimum(hip[0] - rest[m], hip[0] * 0.47) * np.sin(swing + curl)[:, leg]
                  + np.maximum(hip[0] * 0.53 - rest[m], 0.0) * np.sin(swing + curl - bend)[:, leg])
        s = _smoothstep(0.0, 0.5, (hip[0] - rest[m]) / hip[0])
        # (deeper inside a robe, which lies over his knees)
        drop = (s * (lying + dx * side * 0.33 - 0.13 * on_side - 0.2 * level + (follow[leg] < 0.9) * 0.08) - dz * turned) * fall
        y[:, m], z[:, m] = _turn(y[:, m], z[:, m], hip[0], hip[1], curl)
        x[:, m], z[:, m] = x[:, m] + dx * drop, z[:, m] + dz * drop
    m = (gait == 0) & (rest < hip[0])
    hang = (hip[0] - rest[m]) / hip[0] * walk
    z[:, m] = z[:, m] * (1.0 + 0.55 * np.abs(np.sin(phase)) * hang) - np.sin(phase) * 0.07 * hang * np.sign(x[:, m])
    # his skirts sink onto his thighs
    m = (np.abs(gait) <= 0.8) & (rest < hip[0])
    s = _smoothstep(0.0, 0.5, (hip[0] - rest[m]) / hip[0]) * fall
    y[:, m], z[:, m] = _turn(y[:, m], z[:, m], hip[0], hip[1], curl * _smoothstep(0.0, 0.1, hip[0] - rest[m]))
    turned = dz * (hip[0] - rest[m]) * np.sin(curl)
    thick = dx * x[:, m] + dz * z[:, m] - turned
    drop = s * (lying - 0.26) + thick / np.sqrt(1.0 + s * (thick / 0.32) ** 2) - thick - turned * fall
    x[:, m], z[:, m] = x[:, m] + dx * drop, z[:, m] + dz * drop
    # and his head comes to rest
    m = (gait == 0) & (rest > 2.2)
    s = _smoothstep(2.2, 2.5, rest[m]) * fall
    drop = (lying - 0.24 - 0.05 * dz) * s
    x[:, m], z[:, m] = x[:, m] + dx * drop, z[:, m] + dz * drop

    # leaning into the blow from the hips
    limb = np.abs(gait) > 1.5
    torso = np.where(limb, 1.0, np.where(gait == 0, _smoothstep(hip[0] - 0.12, hip[0] + 0.3, rest), 0.0))
    lean = fight * (0.08 + 0.17 * jab + 0.06 * h[2]) + 0.06 * walk + (h[1] - 0.5) * 0.05 + np.sin(t * 1.3 + seed) * 0.008
    lean = -lean * torso * (1.0 - fall)
    y, z = _turn(y, z, hip[0], hip[1], lean)
    qy, qz = _turn(qy, qz, 0.0, 0.0, lean)
    y = y + (1.0 + np.cos(2.0 * phase)) * 0.035 * walk - 0.05 * fight
    z = z + (0.3 * jab - 0.06 + np.sin(t * 1.1 + seed) * 0.07) * fight
    x = x + np.sin(t * 0.7 + seed * 1.7) * 0.06 * fight
    # over he goes, and what he held beside him
    c, s = np.cos(fall * 1.5708), np.sin(fall * 1.5708)
    along = x * dx + z * dz
    over = along * (c - 1.0) + y * s - fall * 1.1
    x, y, z = x + dx * over, y * c - along * s + fall * lying - 0.2 * buckle, z + dz * over
    y = np.where(np.isnan(ground), y, mix(y, ground, fall))
    along = qx * ox + qz * oz
    over = along * (c - 1.0) + qy * s
    x, y, z = x + qx + ox * over, y + qy * c - along * s, z + qz + oz * over
    # the ground bears him: what would sink into it is pressed flat
    y = mix(y, np.where(y < 0.1, 0.1 * np.exp(np.minimum(y, 0.1) * 10.0 - 1.0), y), _smoothstep(0.0, 0.3, fall))
    tall = 0.95 + 0.1 * np.mod(h[0] * 7.0 + h[1] * 3.0, 1.0)  # no two men the same height
    return np.stack([x, y, z], axis=2) * tall[:, :, None]


class Model:
    """A soldier model's arrays, three.js-local and scaled like the page's geometry."""

    def __init__(self, obj):
        me = obj.data
        me.calc_loop_triangles()
        nv = len(me.vertices)
        co = np.empty(nv * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        # Blender (x, y, z) -> three.js-local (x, z, -y)
        self.pos = np.stack([co[:, 0], co[:, 2], -co[:, 1]], axis=1) * FIGURE_SIZE
        self.gait = np.empty(nv, dtype=np.float32)
        me.attributes["_gait"].data.foreach_get("value", self.gait)
        self.metal = np.empty(nv, dtype=np.float32)
        me.attributes["_metal"].data.foreach_get("value", self.metal)
        self.weight = np.ones(nv, dtype=np.float32)
        if "_weight" in me.attributes:
            me.attributes["_weight"].data.foreach_get("value", self.weight)
        self.rig = obj["rig"].to_dict() if "rig" in obj else None
        self.col = np.empty(nv * 4, dtype=np.float32)
        me.color_attributes["Col"].data.foreach_get("color", self.col)
        self.col = self.col.reshape(-1, 4)
        self.tris = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get("vertices", self.tris)
        self.tris = self.tris.reshape(-1, 3)
        smooth = np.empty(len(me.polygons), dtype=bool)
        me.polygons.foreach_get("use_smooth", smooth)
        poly = np.empty(len(me.loop_triangles), dtype=np.int64)
        me.loop_triangles.foreach_get("polygon_index", poly)
        self.smooth = smooth[poly]


def figures_mesh(name, model, figs, t, dyes, own_dye):
    """figs: (N, 14) exported figure rows for the figures using this model."""
    heading = figs[:, 3]
    scale = figs[:, 4]
    posed = pose(model.pos, model.gait, figs[:, 5:9], figs[:, 9:12], t, model.rig, model.weight)  # (N,V,3)
    c, s = np.cos(heading)[:, None], np.sin(heading)[:, None]
    x = c * posed[:, :, 0] + s * posed[:, :, 2]  # rotation about +y by heading
    z = -s * posed[:, :, 0] + c * posed[:, :, 2]
    local = np.stack([x, posed[:, :, 1], z], axis=2)
    # the fallen lie along the slope: turn "up" onto the ground's own up (three.js setFromUnitVectors)
    ux, uz = figs[:, 12], figs[:, 13]
    laid = np.nonzero(np.abs(ux) + np.abs(uz) > 1e-5)[0]
    if len(laid):
        a, b = ux[laid], uz[laid]
        up = np.sqrt(np.maximum(0.0, 1.0 - a * a - b * b))
        k = 1.0 / (1.0 + up)
        R = np.stack([np.stack([1 - a * a * k, a, -a * b * k], 1), np.stack([-a, up, -b], 1), np.stack([-a * b * k, b, 1 - b * b * k], 1)], 1)
        local[laid] = np.einsum("nij,nvj->nvi", R, local[laid])
    world = local * scale[:, None, None] + figs[:, None, 0:3]
    n, v = world.shape[:2]
    tris = (model.tris[None] + (np.arange(n) * v)[:, None, None]).reshape(-1, 3)
    me = bpy.data.meshes.new(name)
    me.vertices.add(n * v)
    me.vertices.foreach_set("co", points_to_blender(world.reshape(-1, 3)).astype(np.float32).ravel())
    me.loops.add(len(tris) * 3)
    me.loops.foreach_set("vertex_index", tris.astype(np.int32).ravel())
    me.polygons.add(len(tris))
    me.polygons.foreach_set("loop_start", np.arange(0, len(tris) * 3, 3, dtype=np.int32))
    me.polygons.foreach_set("use_smooth", np.tile(model.smooth, n))
    me.update()
    col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    # the page's per-soldier variation: dyes and skin fully, bronze less
    k = tint(figs[:, 9])[:, None, :]
    metal = np.clip(model.metal, 0.0, 1.0)
    strength = (1.0 - 0.7 * metal)[None, :, None]
    rgb = dress(model, figs[:, 9], dyes, own_dye) * (1.0 + (k - 1.0) * strength)
    rgba = np.concatenate([rgb, np.broadcast_to(model.col[None, :, 3:], rgb.shape[:2] + (1,))], axis=2)
    col.data.foreach_set("color", rgba.astype(np.float32).ravel())
    me.attributes.new("_metal", "FLOAT", "POINT").data.foreach_set("value", np.tile(metal, n))
    obj = bpy.data.objects.new(name, me)
    obj.data.materials.append(soldier_material())
    bpy.context.scene.collection.objects.link(obj)
    return obj


class ArmyBuilder:
    """Builds every group's figures for one moment, detailed models near the camera."""

    def __init__(self, data, models):
        self.data = data
        self.models = models  # name -> Model, e.g. 'spartans_LOD0'
        self.objects = []

    def clear(self):
        for o in self.objects:
            me = o.data
            bpy.data.objects.remove(o)
            bpy.data.meshes.remove(me)
        self.objects = []

    def in_shot(self, points, eye, target, aspect):
        """Who can be seen, or can throw a shadow or a reflection into the picture: the frame and OFFSTAGE metres round it"""
        eye = np.asarray(eye, dtype=np.float64)
        ahead = np.asarray(target, dtype=np.float64) - eye
        ahead /= np.linalg.norm(ahead)
        right = np.cross(ahead, (0.0, 1.0, 0.0))
        right /= np.linalg.norm(right)
        up = np.cross(right, ahead)
        d = points - eye
        z = d @ ahead
        tall = math.tan(math.radians(self.data["camera"]["fovV"]) / 2)
        slack = OFFSTAGE * math.hypot(1, tall * aspect)
        return (z > -OFFSTAGE) & (np.abs(d @ right) < np.maximum(z, 0) * tall * aspect + slack) & (np.abs(d @ up) < np.maximum(z, 0) * tall + slack)

    def build(self, rows, t, camera_three, target_three, aspect):
        """rows: (figures, 14) for all groups in GROUPS order; camera in three.js space."""
        self.clear()
        start = 0
        cam = np.asarray(camera_three, dtype=np.float32)
        shown = self.in_shot(rows[:, 0:3], camera_three, target_three, aspect)
        for g in self.data["groups"]:
            here = slice(start, start + g["count"])
            start += g["count"]
            figs = rows[here][(rows[here, 4] > 1e-3) & shown[here]]
            if not len(figs):
                continue
            near = np.linalg.norm(figs[:, 0:3] - cam, axis=1) < NEAR_METRES
            for lod, mask in (("LOD0", near), ("LOD1", ~near)):
                if mask.any():
                    self.objects.append(figures_mesh(f"{g['id']}-{lod}", self.models[f"{g['id']}_{lod}"], figs[mask], t, self.data["dyes"], self.data["ownDye"]))
        return self.objects
