"""Checks the Blender install before anything expensive runs.

- Cycles renders on the CPU with the OpenImageDenoise denoiser
- the finish (common/finish.py) reads Cycles' files and draws tones as the page does
- Blender cameras frame the scene exactly as three.js does (probe points
  exported by export-scene.mts must land within half a pixel at 2560x1080)
- the ground is shaded by the page's own normals (where a cliff meets a ledge
  Blender's lie twenty degrees off and more, and rock came out as smooth slabs)
"""
import os
import sys
import tempfile
import time

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

from common.camera import make_camera, place
from common.coords import points_to_blender, to_blender
from common import build, finish
from common.io import SceneData


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def check_render():
    reset()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.render.resolution_x, scene.render.resolution_y = 64, 36
    bpy.ops.mesh.primitive_uv_sphere_add(location=(0, 0, 0))
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.location = (0, -6, 0)
    cam.rotation_euler = (1.5708, 0, 0)
    scene.collection.objects.link(cam)
    scene.camera = cam
    out = os.path.join(tempfile.mkdtemp(), "render.png")
    scene.render.filepath = out
    t = time.time()
    bpy.ops.render.render(write_still=True)
    ok = os.path.getsize(out) > 0
    print(f"  cycles + OIDN render: {'ok' if ok else 'FAILED'} ({time.time() - t:.1f}s)")
    return ok


def check_finish():
    """A plain emitter of known brightness, through Cycles, EXR, AgX and PNG"""
    reset()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.render.resolution_x, scene.render.resolution_y = 32, 18
    scene.view_layers[0].use_pass_mist = scene.view_layers[0].use_pass_z = scene.view_layers[0].use_pass_environment = True
    scene.render.film_transparent = True
    bpy.ops.mesh.primitive_plane_add(size=100, location=(0, 0, -5))
    mat = bpy.data.materials.new("Grey")
    mat.use_nodes = True
    emit = mat.node_tree.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (0.18, 0.09, 0.36, 1)
    mat.node_tree.links.new(emit.outputs[0], mat.node_tree.nodes["Material Output"].inputs["Surface"])
    bpy.context.active_object.data.materials.append(mat)
    scene.camera = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    scene.collection.objects.link(scene.camera)
    settings = scene.render.image_settings
    settings.file_format, settings.exr_codec, settings.color_depth = "OPEN_EXR_MULTILAYER", "NONE", "16"
    raw = os.path.join(tempfile.mkdtemp(), "raw.exr")
    scene.render.use_file_extension = False
    scene.render.filepath = raw
    bpy.ops.render.render(write_still=True)
    ch = finish.read_exr(raw)
    seen = [float(ch[f"ViewLayer.Combined.{c}"][9, 16]) for c in "RGB"]
    depth = float(ch["ViewLayer.Depth.Z"][9, 16])
    # three.js' AgXToneMapping of mid-grey at the page's exposure, worked by hand from its shader
    grey = finish.agx(np.full((1, 1, 3), 0.18, dtype=np.float32))[0, 0]
    dark, light = finish.agx(np.zeros((1, 1, 3), dtype=np.float32)).max(), finish.agx(np.full((1, 1, 3), 100.0, dtype=np.float32)).min()
    ok = np.allclose(seen, (0.18, 0.09, 0.36), atol=2e-3) and abs(depth - 5) < 1e-2 and np.ptp(grey) < 0.01 and 0.45 < grey[0] < 0.56 and dark < 0.02 and light > 0.97
    print(f"  finish: read {np.round(seen, 3)} at {depth:.2f} m, mid-grey -> {grey[0]:.3f}: {'ok' if ok else 'FAILED'}")
    return ok


def check_camera(data, width=2560, height=1080):
    reset()
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = width, height
    cam = make_camera(data)
    worst = 0.0
    for stage in data["stages"]:
        place(cam, stage["camera"]["pos"], stage["camera"]["target"])
        bpy.context.view_layer.update()
        for probe in stage["probes"]:
            v = world_to_camera_view(scene, cam, Vector(to_blender(probe["world"])))
            px = abs((v.x * 2 - 1) - probe["ndc"][0]) * width / 2
            py = abs((v.y * 2 - 1) - probe["ndc"][1]) * height / 2
            worst = max(worst, px, py)
    ok = worst < 0.5
    print(f"  camera alignment vs three.js: worst {worst:.3f}px over {len(data['stages'])} stages -> {'ok' if ok else 'FAILED'}")
    return ok


def check_ground(data):
    reset()
    entry = data["terrain"]["ancient"]
    me = build.terrain(data, "ancient").data
    corner, normal = np.empty(len(me.loops), dtype=np.int32), np.empty(len(me.loops) * 3, dtype=np.float32)
    me.loops.foreach_get("vertex_index", corner)
    me.corner_normals.foreach_get("vector", normal)
    seen = np.empty((len(me.vertices), 3), dtype=np.float32)
    seen[corner] = normal.reshape(-1, 3)
    every = entry["normals"]["every"]
    page, at = points_to_blender(data.f32(entry["normals"]["data"])), data.f32(entry["pos"]).reshape(-1, 3)[::every]
    # the map's rim is eased onto the land beyond it, for Blender alone
    e = data["extent"]
    inner = np.minimum.reduce([at[:, 0] - e["xMin"], e["xMax"] - at[:, 0], at[:, 2] - e["zMin"], e["zMax"] - at[:, 2]]) > 400
    apart = np.degrees(np.arccos(np.clip((seen[::every] * page).sum(axis=1), -1, 1)))[inner]
    ok = len(apart) > 1000 and apart.max() < 0.5
    print(f"  ground normals vs three.js: worst {apart.max():.2f} degrees over {len(apart)} points -> {'ok' if ok else 'FAILED'}")
    return ok


def main(argv):
    print(f"Blender {bpy.app.version_string}, python {sys.version.split()[0]}")
    results = [check_render(), check_finish()]
    try:
        data = SceneData()
        results += [check_camera(data), check_ground(data)]
    except FileNotFoundError:
        print("  camera and ground: skipped (run `npm run export:scene` first)")
    print("selftest", "passed" if all(results) else "FAILED")
    return 0 if all(results) else 1
