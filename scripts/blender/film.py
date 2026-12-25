"""Renders frames of the page's battle film in Cycles.

The film is the page's own: its seekable clock, directed camera, unit
keyframes, lighting keys, combat poses and arrows, exported frame by frame
by export-scene.mts --film a-b. Frames render independently, so ranges can
be split across machines (the render-film workflow) and a stopped run
resumes where it left off, so long as the battle and the picture's size are the same.

  npm run export:scene -- --film 0-107
  python scripts/blender/run.py film --start 0 --end 107 [--width 1280 --height 720]
      [--samples 20] [--out .cache/thermopylae/film/frames] [--device CPU|OPTIX|CUDA|HIP|METAL]

A height other than 720 must be given to both commands: the export thins the
far torches by how many rows of pixels the film has.
"""
import json
import os
import time

import bpy

from common.io import SceneData
from stills import Scene, arg, configure

OUT = ".cache/thermopylae/film/frames"


class Reel:
    """Rows of varying number for each frame (export-scene.mts' Reel)"""

    def __init__(self, data, info):
        self.rows = data.f32(info["data"]).reshape(-1, info["stride"])
        self.starts = data.u32(info["offsets"])

    def __getitem__(self, k):
        return self.rows[self.starts[k] : self.starts[k + 1]].ravel()


def main(argv):
    width = arg(argv, "width", 1280)
    height = arg(argv, "height", 720)
    samples = arg(argv, "samples", 20)
    device = arg(argv, "device", "CPU")
    out = arg(argv, "out", OUT)
    first = arg(argv, "start", 0)
    last = arg(argv, "end", 0)
    os.makedirs(out, exist_ok=True)
    data = SceneData()
    fr = data.get("filmRange")
    if not fr or fr["first"] > first or fr["last"] < last:
        raise SystemExit(f"export frames {first}-{last} first: npm run export:scene -- --film {first}-{last}")
    # an export from before the height was written down is for 720
    rows = fr.get("height", 720)
    if rows != height:
        raise SystemExit(f"frames exported for a height of {rows}, not {height}: npm run export:scene -- --film {first}-{last} --height {height}")
    # frames left by a render of another battle must not be taken for this one's
    of = dict(film=data["film"]["fingerprint"], width=width, height=height)
    note = os.path.join(out, "render.json")
    try:
        with open(note) as f:
            old = json.load(f)
    except (OSError, ValueError):
        old = None
    if old != of:
        if any(name.endswith(".png") for name in os.listdir(out)):
            raise SystemExit(f"{out} holds frames of another render ({old or 'of what, it does not say'}): clear it, or give another --out")
        with open(note, "w") as f:
            json.dump(of, f)
    todo = [f for f in range(first, last + 1) if not os.path.exists(os.path.join(out, f"{f:05d}.png"))]
    if not todo:
        print("  all frames already rendered")
        return 0
    t0 = time.time()
    sc = Scene(data)
    configure(sc.scene, width, height, samples, noise=0.06)
    # a lighter path budget than the stills: indistinguishable at 720p in
    # motion, and half the time per frame (5,424 frames must fit the farm)
    c = sc.scene.cycles
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces = 2, 1, 1
    c.adaptive_min_samples = 5
    c.transmission_bounces, c.transparent_max_bounces = 2, 40
    # a fixed seed keeps the denoiser's residue from crawling frame to frame
    sc.scene.cycles.seed = 7
    sc.scene.cycles.use_animated_seed = False
    if device != "CPU":
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = device
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == device
        sc.scene.cycles.device = "GPU"
    print(f"  scene built in {time.time() - t0:.0f}s; {len(todo)} frames to render")
    army = data.f32(fr["armies"]).reshape(-1, data["figures"], data["armyStride"])
    cams = data.f32(fr["camera"]).reshape(-1, 6)
    reels = {name: Reel(data, fr[name]) for name in ("puffs", "flames", "arrows")}
    for f in todo:
        k = f - fr["first"]
        info = fr["frames"][k]
        t = time.time()
        meadow = next(i for i, g in enumerate(fr["grass"]) if g["first"] <= f <= g["last"])
        sc.plant_grass(meadow, fr["grass"][meadow]["scatter"])
        moment = dict(rows=army[k], stride=info["time"], time=info["time"], light=info["light"], eye=cams[k, :3].tolist(), target=cams[k, 3:].tolist(), sets=info["sets"])
        sc.render({**moment, **{name: reel[k] for name, reel in reels.items()}}, os.path.join(out, f"{f:05d}.png"))
        print(f"  frame {f}: {time.time() - t:.1f}s", flush=True)
    return 0
