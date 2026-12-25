"""Cycles stills of the walkthrough's steps, from exactly the page's cameras.

  python scripts/blender/run.py stills [--only wall] [--width 1920 --height 810]
      [--samples 256] [--out .cache/thermopylae/stills]

Each still shows the step's settled armies (as the page shows them a few
seconds after arriving), in the step's light, from the step's camera.
"""
import json
import os
import time

import bpy

import models as soldier_models
from common import build
from common.armies import ArmyBuilder, Model
from common.camera import make_camera, place
from common.finish import FLAME, Finisher
from common.io import SceneData
from common.materials import ground_material, leaf_material, painted_material, set_clock, stone_material, water_material
from common.world import World

OUT = ".cache/thermopylae/stills"
#: linear: scenery.ts' loose stones and props.ts' masonry
STONE, MASONRY = (0.539, 0.479, 0.361), (0.552, 0.491, 0.361)


def arg(argv, name, default):
    return type(default)(argv[argv.index(f"--{name}") + 1]) if f"--{name}" in argv else default


class Scene:
    """The static world plus the soldier models, built once."""

    def __init__(self, data):
        self.data = data
        bpy.ops.wm.read_factory_settings(use_empty=True)
        # soldier models, in-process: the same geometry the page loads
        self.models = {o.name: Model(o) for o in soldier_models.build_all(data)}
        for o in list(bpy.context.scene.objects):
            build.remove(o)
        self.scene = bpy.context.scene
        look, scenery = data["look"], data["scenery"]
        for ground in (build.terrain(data, "ancient"), build.ring(data), build.skirt(data)):
            ground.data.materials.append(ground_material(look))
        build.sea(water_material(data))
        self.plants = build.scenery_models()
        self.leaf = lambda kind: leaf_material(kind, look)
        self.stone = stone_material("Stone", STONE, 1.1)
        build.scatter(data, self.plants, scenery["scatter"], self.leaf, self.stone)
        self.gear = build.gear(data, build.scenery_models(build.GEAR), scenery["gear"], painted_material("Gear", 0.92))
        build.instanced(data, scenery["hearths"], painted_material("Hearth", 1.0))
        build.generic_meshes(data, scenery["wall"], stone_material("Masonry", MASONRY, 2.3))
        build.generic_meshes(data, scenery["springs"], painted_material("Spring", 0.15, 0.85, fades=True))
        build.generic_meshes(data, scenery["path"], painted_material("Track", 0.95, 0.5, fades=True))
        self.shaft = painted_material("Arrow", 0.7)
        self.stave = painted_material("Stave", 0.9)
        self.grass, self.grass_id, self.arrows, self.staves = [], None, None, None
        self.armies = ArmyBuilder(data, self.models)
        self.camera = make_camera(data)
        self.world = World(self.scene, data)
        self.finish = Finisher(data)

    def plant_grass(self, key, entries):
        """The grass of one still or chapter, replacing the last one's"""
        if key == self.grass_id:
            return
        for o in self.grass:
            build.remove(o)
        self.grass, self.grass_id = build.scatter(self.data, self.plants, entries, self.leaf, self.stone, tag="near-"), key

    def set_moment(self, m):
        """m: rows, stride, light, eye, target, time, puffs, flames, arrows, and the sets of gear that stand there"""
        for name, objs in self.gear.items():
            for o in objs:
                o.hide_render = name not in m["sets"]
        r = self.scene.render
        self.armies.build(m["rows"], m["stride"], m["eye"], m["target"], r.resolution_x / r.resolution_y)
        for o in (self.arrows, self.staves):
            if o is not None:
                build.remove(o)
        self.arrows = None
        self.staves = build.staves(m["flames"].reshape(-1, FLAME), m["eye"], self.stave)
        if len(m["arrows"]):
            shape = self.data["arrow"]
            self.arrows = build.shafts(self.data, shape, m["arrows"], self.shaft)
        self.world.set(m["light"], m["time"], m["eye"], m["flames"])
        set_clock(m["time"])
        place(self.camera, m["eye"], m["target"])

    def render(self, m, out, bits=8):
        """Cycles' linear light, then the finish"""
        self.set_moment(m)
        raw = os.path.join(bpy.app.tempdir, "frame.exr")
        self.scene.render.filepath = raw
        bpy.ops.render.render(write_still=True)
        self.finish(raw, out, m, bits)
        os.remove(raw)


def configure(scene, width, height, samples, noise=0.01):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = noise
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 4
    scene.cycles.volume_bounces = 0
    scene.cycles.sample_clamp_indirect = 10.0
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    scene.render.use_persistent_data = True
    # leaves and grass are cut-outs: a ray may pass many before it lands
    scene.cycles.transparent_max_bounces = 48
    # everything apart and unpacked, for common/finish.py to read
    scene.render.use_file_extension = False
    scene.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
    scene.render.image_settings.exr_codec = "NONE"
    scene.render.image_settings.color_depth = "16"


def main(argv):
    width = arg(argv, "width", 1920)
    height = arg(argv, "height", 810)
    samples = arg(argv, "samples", 64)
    only = arg(argv, "only", "")
    out = arg(argv, "out", OUT)
    os.makedirs(out, exist_ok=True)
    data = SceneData()
    t0 = time.time()
    world_scene = Scene(data)
    configure(world_scene.scene, width, height, samples)
    print(f"  scene built in {time.time() - t0:.0f}s")
    for stage in data["stages"]:
        if only and only not in (stage["id"], stage["stage"]):
            continue
        moment = dict(
            rows=data.army(data.f32(stage["armies"])), stride=stage["marchTime"], time=stage["marchTime"], light=data["lights"][stage["light"]],
            eye=stage["camera"]["pos"], target=stage["camera"]["target"],
            puffs=data.f32(stage["puffs"]), flames=data.f32(stage["flames"]), arrows=data.f32(stage["arrows"]), sets=stage["sets"],
        )
        t = time.time()
        world_scene.plant_grass(stage["id"], stage["grass"])
        world_scene.scene.cycles.samples = samples * 2 if stage["light"] == "night" else samples
        path = os.path.join(out, f"{stage['id']}.png")
        world_scene.render(moment, path, bits=16)
        # encode-stills.mjs takes a picture only for the step it was made for
        with open(os.path.join(out, f"{stage['id']}.json"), "w") as f:
            json.dump(dict(fingerprint=stage["fingerprint"]), f)
        print(f"  {stage['id']}: {time.time() - t:.0f}s -> {path}", flush=True)
    return 0
