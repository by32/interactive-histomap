"""A quick picture of some gear beside a man, near models in front and far ones behind."""
import math

import bpy
import numpy as np
from mathutils import Vector

from common import build
from common.coords import points_to_blender
from common.materials import painted_material

MEN = "public/thermopylae/models/soldiers.glb"


def picture(meshes, out, near=0.0, width=1300, height=700):
    """near: metres from the camera to the first model; 0 stands off far enough to see them all"""
    scene = bpy.context.scene
    scene.render.engine, scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = "CYCLES", "CPU", 12, True
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.view_settings.view_transform = "AgX"
    paint = painted_material("Gear", 0.9)
    names = sorted({k.rsplit("_", 1)[0] for k in meshes}, key=lambda n: list(meshes).index(n + "_LOD0"))
    x, tall, deep = 0.0, 0.0, 0.0
    man = build.scenery_models(MEN)["allies_LOD0"]
    spots = []
    for name in names:
        half = max(np.abs(meshes[f"{name}_LOD0"]["p"][:, :2]).max(), 0.6)
        spots.append((name, x + half, half))
        x += half * 2 + 1.0
        tall, deep = max(tall, meshes[f"{name}_LOD0"]["p"][:, 2].max()), max(deep, half)
    middle = x / 2
    for name, at, half in spots:
        for lod, back in (("LOD0", 0.0), ("LOD1", deep * 2 + 1.5)):
            m = meshes[f"{name}_{lod}"]
            a = math.radians(-35)
            turned = np.stack([m["p"][:, 0] * math.cos(a) - m["p"][:, 1] * math.sin(a), m["p"][:, 0] * math.sin(a) + m["p"][:, 1] * math.cos(a), m["p"][:, 2]], axis=1)
            o = build.mesh_from_arrays(f"{name}{lod}", turned + (at - middle, back, 0), m["i"].reshape(-1, 3), colors=m["c"])
            o.data.materials.append(paint)
            o.data.normals_split_custom_set_from_vertices(np.stack([m["n"][:, 0] * math.cos(a) - m["n"][:, 1] * math.sin(a), m["n"][:, 0] * math.sin(a) + m["n"][:, 1] * math.cos(a), m["n"][:, 2]], axis=1).tolist())
    o = build.mesh_from_arrays("man", points_to_blender(man["p"]) + (-middle - 0.5, -0.5, 0), man["i"], colors=man["c"])
    o.data.materials.append(paint)
    ground = build.mesh_from_arrays("ground", np.array([(-300, -300, 0), (300, -300, 0), (300, 300, 0), (-300, 300, 0)], dtype=np.float32), np.array([(0, 1, 2), (0, 2, 3)]), colors=np.tile((0.26, 0.21, 0.13), (4, 1)).astype(np.float32))
    ground.data.materials.append(paint)
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 4.0, math.radians(1), (math.radians(48), 0, math.radians(35))
    scene.collection.objects.link(sun)
    world = scene.world = bpy.data.worlds.new("World")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.42, 0.52, 0.68, 1)
    cam = scene.camera = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    scene.collection.objects.link(cam)
    cam.data.clip_end = 2000
    wide = x + 3
    far = near or max(wide * 1.45, tall * 3.2)
    cam.location = (0, -far - deep, tall * 0.55 + far * 0.24)
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (Vector((0, deep * 0.5, tall * 0.38)) - cam.location).to_track_quat("-Z", "Y")
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print(f"  preview {out}")
