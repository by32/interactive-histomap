"""Builds scene objects in Blender from the exported description."""
import json
import struct

import bpy
import numpy as np

from .coords import points_to_blender
from .dress import vertex_normals

SCENERY = "public/thermopylae/scenery/scenery.glb"
GEAR = "public/thermopylae/scenery/gear.glb"


def mesh_from_arrays(name, pos_blender, tris, uv=None, colors=None, smooth=True):
    me = bpy.data.meshes.new(name)
    n = len(pos_blender)
    me.vertices.add(n)
    me.vertices.foreach_set("co", np.ascontiguousarray(pos_blender, dtype=np.float32).ravel())
    m = len(tris)
    me.loops.add(m * 3)
    me.loops.foreach_set("vertex_index", np.ascontiguousarray(tris, dtype=np.int32).ravel())
    me.polygons.add(m)
    me.polygons.foreach_set("loop_start", np.arange(0, m * 3, 3, dtype=np.int32))
    me.update()
    if smooth:
        me.polygons.foreach_set("use_smooth", np.ones(m, dtype=bool))
    if uv is not None:
        layer = me.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", np.ascontiguousarray(uv[np.asarray(tris).ravel()], dtype=np.float32).ravel())
    if colors is not None:
        rgba = np.concatenate([colors, np.ones((n, 1), dtype=np.float32)], axis=1)
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        attr.data.foreach_set("color", rgba.astype(np.float32).ravel())
        me.color_attributes.active_color = attr
    me.validate()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def shaded_as_the_page(obj):
    """
    three.js weighs each triangle's normal by its area, Blender by its corner's
    angle: a tall face under a ledge would count for little here, pass for level
    ground, and have its rock laid on from overhead, smeared into a flat slab.
    """
    me = obj.data
    co, tris = np.empty(len(me.vertices) * 3, dtype=np.float32), np.empty(len(me.loops), dtype=np.int32)
    me.vertices.foreach_get("co", co)
    me.loops.foreach_get("vertex_index", tris)
    me.normals_split_custom_set_from_vertices(vertex_normals(co.reshape(-1, 3).astype(np.float64), tris.reshape(-1, 3)))
    return obj


def terrain(data, key):
    """key: 'ancient' (480 BC) or 'modern' (today). The live mesh, with grid UVs."""
    t = data["terrain"][key]
    pos = points_to_blender(data.f32(t["pos"]))
    tris = data.u32(t["idx"]).reshape(-1, 3)
    uv = data.f32(t["uv"]).reshape(-1, 2)
    col = data.f32(t["col"]).reshape(-1, 3)
    return with_cover(shaded_as_the_page(mesh_from_arrays(t["name"], pos, tris, uv=uv, colors=col)), data.f32(t["cover"]))


def with_cover(obj, cover):
    """How much of each point is bare rock, and how much worn earth (ground.ts coverAt)"""
    obj.data.attributes.new("cover", "FLOAT2", "POINT").data.foreach_set("vector", cover)
    return obj


def ring(data):
    """The terrain around the modelled extent, in the page's own palette."""
    r = data["ring"]
    pos = points_to_blender(data.f32(r["pos"]))
    tris = data.u32(r["idx"]).reshape(-1, 3)
    return with_cover(shaded_as_the_page(mesh_from_arrays("ring", pos, tris, colors=data.f32(r["col"]).reshape(-1, 3))), data.f32(r["cover"]))


def skirt(data):
    """The heightfield out to the horizon, coloured by height like the page's palette."""
    s = data["skirt"]
    pos3 = data.f32(s["pos"]).reshape(-1, 3)
    y = pos3[:, 1:2]
    grass, rock = np.array([0.184, 0.171, 0.080]), np.array([0.371, 0.342, 0.279])
    t = np.clip((y - 60) / 500, 0, 1)
    col = grass * (1 - t) + rock * t
    obj = mesh_from_arrays("skirt", points_to_blender(pos3), data.u32(s["idx"]).reshape(-1, 3), colors=col.astype(np.float32))
    return with_cover(obj, np.concatenate([t, np.zeros_like(t)], axis=1).astype(np.float32).ravel())


def placed(mats, points):
    """Points of a model under each of the page's (column-major) matrices: copies x points x 3"""
    m = mats.reshape(-1, 4, 4)
    return np.einsum("tcr,vc->tvr", m[:, :3, :3], points) + m[:, None, 3, :3]


def copies(tris, count, points):
    return (tris[None] + (np.arange(count) * points)[:, None, None]).reshape(-1, 3)


def own_tone(mats):
    """Each copy's own number in 0..1, from where it stands (the page's shaders hash the same way)"""
    x, z = mats.reshape(-1, 16)[:, 12].astype(np.float64), mats.reshape(-1, 16)[:, 14].astype(np.float64)
    v = np.sin(x * 12.9898 + z * 78.233) * 43758.5453
    return (v - np.floor(v))[:, None]


def scenery_models(path=SCENERY):
    """The scanned plants and stones as arrays, three.js-local: name -> p, uv, c, i"""
    raw = open(path, "rb").read()
    size = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20 : 20 + size]), raw[28 + size :]
    kinds = {5126: np.float32, 5123: np.uint16, 5121: np.uint8}

    def read(index):
        a = doc["accessors"][index]
        view = doc["bufferViews"][a["bufferView"]]
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        out = np.frombuffer(blob, dtype=kinds[a["componentType"]], count=a["count"] * width, offset=view["byteOffset"])
        return out.reshape(-1, width) if width > 1 else out

    models = {}
    for m in doc["meshes"]:
        prim = m["primitives"][0]
        at = prim["attributes"]
        models[m["name"]] = dict(p=read(at["POSITION"]), uv=read(at["TEXCOORD_0"]) if "TEXCOORD_0" in at else None,
                                 c=read(at["COLOR_0"])[:, :3] / 255.0, i=read(prim["indices"]).astype(np.int64).reshape(-1, 3))
    return models


def planted(name, model, mats, colours, material):
    """One mesh of every copy of a model; colours: copies x points x 3"""
    count, points = len(mats) // 16, len(model["p"])
    world = placed(mats, model["p"]).reshape(-1, 3)
    obj = mesh_from_arrays(name, points_to_blender(world), copies(model["i"], count, points), uv=np.tile(model["uv"], (count, 1)), colors=colours.reshape(-1, 3).astype(np.float32))
    obj.data.materials.append(material)
    return obj


def scatter(data, models, entries, leaf, stone, tag=""):
    """Every plant and stone in the entries, the ones a camera passes near in full detail"""
    objs = []
    for e in entries:
        mats = data.f32(e["mat"]).reshape(-1, 16)
        near = data.u32(e["near"]).astype(bool) if e.get("near") else np.ones(len(mats), dtype=bool)
        kind = "tree" if e["model"].startswith("tree") else e["model"]
        for lod, some in (("LOD0", near), ("LOD1", ~near)):
            m = mats[some]
            if not len(m):
                continue
            model, tone = models[f"{e['model']}_{lod}"], own_tone(m)[:, None]
            if kind.startswith("rock"):
                colours, material = np.broadcast_to(0.8 + 0.4 * tone, (len(m), len(model["p"]), 3)), stone
            else:
                each = np.concatenate([0.82 + 0.36 * tone, 0.88 + 0.2 * tone, 0.8 + 0.2 * tone], axis=2)
                colours, material = model["c"][None] * each * np.array(data["look"]["foliage"][kind]["tint"]), leaf(kind)
            obj = planted(f"{tag}{e['model']}-{lod}", model, m.ravel(), colours, material)
            if kind.startswith("grass"):  # how high up its blade each point is, for the straw's shading
                obj.data.attributes.new("tall", "FLOAT", "POINT").data.foreach_set("value", np.tile(model["p"][:, 1], len(m)).astype(np.float32))
            obj.visible_shadow = not kind.startswith("grass")
            objs.append(obj)
    return objs


def gear(data, models, entries, material):
    """The camps' tents, wagons, beasts and boats: set name -> its objects"""
    sets = {}
    for e in entries:
        mats, tints = data.f32(e["mat"]).reshape(-1, 16), data.f32(e["tint"]).reshape(-1, 1, 3)
        near = data.u32(e["near"]).astype(bool)
        for lod, some in (("LOD0", near), ("LOD1", ~near)):
            m = mats[some]
            if not len(m):
                continue
            model = models[f"{e['model']}_{lod}"]
            count, points = len(m), len(model["p"])
            colours = np.clip(model["c"][None] * tints[some], 0, 1).reshape(-1, 3).astype(np.float32)
            obj = mesh_from_arrays(f"gear-{e['set']}-{e['model']}-{lod}", points_to_blender(placed(m.ravel(), model["p"]).reshape(-1, 3)), copies(model["i"], count, points), colors=colours)
            obj.data.materials.append(material)
            sets.setdefault(e["set"], []).append(shaded_as_the_page(obj))
    return sets


def instanced(data, info, material, smooth=False):
    """One of the exporter's `instances`: a shape, its copies' matrices, and colours by copy or by point"""
    mats = data.f32(info["mat"])
    local = data.f32(info["pos"]).reshape(-1, 3)
    tris = data.u32(info["idx"]).astype(np.int64).reshape(-1, 3) if info.get("idx") else np.arange(len(local)).reshape(-1, 3)
    count = len(mats) // 16
    colours = np.ones((count, len(local), 3), dtype=np.float32)
    if info.get("tint"):
        colours = colours * data.f32(info["tint"]).reshape(-1, 1, 3)
    if info.get("col"):
        colours = colours * data.f32(info["col"]).reshape(1, -1, 3)
    obj = mesh_from_arrays(info["name"], points_to_blender(placed(mats, local).reshape(-1, 3)), copies(tris, count, len(local)), colors=colours.reshape(-1, 3), smooth=smooth)
    obj.data.materials.append(material)
    return obj


def shafts(data, shape, mats, material):
    """The page's arrows, wherever they are at one moment"""
    local, colours = data.f32(shape["pos"]).reshape(-1, 3), data.f32(shape["col"]).reshape(-1, 3)
    count = len(mats) // 16
    tris = np.arange(count * len(local)).reshape(-1, 3)
    obj = mesh_from_arrays("arrows", points_to_blender(placed(mats, local).reshape(-1, 3)), tris, colors=np.tile(colours, (count, 1)), smooth=False)
    obj.data.materials.append(material)
    return obj


def staves(flames, eye, material, length=1.35, reach=170.0):
    """What the nearer torches burn on (effects.ts); flames: rows of x, y, z, height, own number"""
    rows = flames[(flames[:, 3] <= 0.7) & (np.linalg.norm(flames[:, :3] - eye, axis=1) < reach)]
    if not len(rows):
        return None
    around = np.linspace(0, 2 * np.pi, 5, endpoint=False)
    rim = np.stack([np.cos(around), np.zeros(5), np.sin(around)], axis=1)
    shape = np.concatenate([rim * 0.045 + (0, 0.08, 0), rim * 0.035 + (0, 0.08 - length, 0)])
    a = np.arange(5)
    b = (a + 1) % 5
    tris = np.concatenate([np.stack([a, b, b + 5], 1), np.stack([a, b + 5, a + 5], 1)])
    points = (rows[:, None, :3] + shape[None]).reshape(-1, 3)
    obj = mesh_from_arrays("staves", points_to_blender(points), copies(tris, len(rows), 10), colors=np.tile((0.0685, 0.0356, 0.0144), (len(points), 1)))
    obj.data.materials.append(material)
    return obj


def generic_meshes(data, entries, material):
    objs = []
    for e in entries:
        pos = points_to_blender(data.f32(e["pos"]))
        tris = data.u32(e["idx"]).reshape(-1, 3) if e.get("idx") else np.arange(len(pos)).reshape(-1, 3)
        colours = data.f32(e["col"]).reshape(-1, 3) if e.get("col") else np.tile(np.array(e["color"], dtype=np.float32), (len(pos), 1))
        obj = mesh_from_arrays(e["name"], pos, tris, colors=colours, smooth=False)
        if e.get("alpha"):
            obj.data.attributes.new("alpha", "FLOAT", "POINT").data.foreach_set("value", data.f32(e["alpha"]))
        obj.data.materials.append(material)
        objs.append(obj)
    return objs


def sea(material, size=80000.0, tiles=160):
    """The gulf, tiled: one vast triangle would be too coarse to meet the beach cleanly"""
    line = np.linspace(-size / 2, size / 2, tiles + 1)
    x, y = np.meshgrid(line, line)
    pos = np.stack([x.ravel(), y.ravel(), np.zeros(x.size)], axis=1)
    a = (np.arange(tiles)[:, None] * (tiles + 1) + np.arange(tiles)[None]).ravel()
    tris = np.concatenate([np.stack([a, a + 1, a + tiles + 2], 1), np.stack([a, a + tiles + 2, a + tiles + 1], 1)])
    obj = mesh_from_arrays("sea", pos, tris)
    obj.data.materials.append(material)
    return obj


def remove(obj):
    me = obj.data
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(me)
