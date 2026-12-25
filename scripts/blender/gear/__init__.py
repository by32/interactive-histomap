"""Builds what the armies brought with them: tents, carts, animals, stores and boats.

  .cache/blender-venv/bin/python scripts/blender/run.py gear
      [--only name,name] [--preview file.png [--near metres]]

Writes public/thermopylae/scenery/gear.glb, which the page (gear.ts) and
Blender (build.py) both draw from, each model near (LOD0) and far (LOD1).
Where they stand is src/thermopylae/support.ts's business. `--only` builds a
few and writes nothing: with `--preview` it draws them beside a man, for size.
"""
import importlib
import os
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

import bpy

OUT = "public/thermopylae/scenery/gear.glb"
#: each has MODELS: name -> builder(far) -> list of Pieces, or (list of Pieces, how far off they shade each other)
SHOPS = ["cloth", "carts", "animals", "boats", "stores"]


def models(only=None):
    out = {}
    for shop in SHOPS:
        try:
            made = importlib.import_module(f"gear.{shop}").MODELS
        except ModuleNotFoundError as e:
            if only and e.name == f"gear.{shop}":
                continue
            raise
        for name, build in made.items():
            if not only or name in only:
                out[name] = build
    return out


def made(key):
    """One finished mesh, by its name in the GLB"""
    from gear.kit import finished

    name, lod = key.rsplit("_", 1)
    pieces = models([name])[name](lod == "LOD1")
    return finished(*pieces) if isinstance(pieces, tuple) else finished(pieces)


def main(argv):
    option = lambda name: argv[argv.index(name) + 1] if name in argv else None  # noqa: E731
    only = option("--only") and option("--only").split(",")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    meshes = {}
    wanted = [f"{name}_{lod}" for name in models(only) for lod in ("LOD0", "LOD1")]
    # each its own piece of work, so the cores share them; a fresh process could not find bpy again
    with ProcessPoolExecutor(min(len(wanted), os.cpu_count() or 1), get_context("fork")) as pool:
        for name, m in zip(wanted, pool.map(made, wanted)):
            meshes[name] = m
            size = m["p"].max(axis=0) - m["p"].min(axis=0)
            print(f"  {name:18s} {len(m['i']):5d} tris, {len(m['p']):5d} points, {size[0]:.1f} wide, {size[1]:.1f} long, {size[2]:.1f} high", flush=True)
    if option("--preview"):
        from gear.look import picture

        picture(meshes, option("--preview"), float(option("--near") or 0))
    if not only:
        from scenery import write_glb

        os.makedirs(os.path.dirname(OUT), exist_ok=True)
        # no pictures on any of it, and gear.ts works out the normals for itself, just as finished() did
        write_glb(OUT, {k: {"p": m["p"], "c": m["c"], "i": m["i"].ravel()} for k, m in meshes.items()})
    return 0
