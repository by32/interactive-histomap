"""Builds the scenery the page and the renders share, from CC0 scans.

  .cache/blender-venv/bin/python scripts/blender/run.py scenery [--only ground|plants]

Everything comes from Poly Haven (CC0; see public/thermopylae/scenery/SOURCES.md),
is downloaded once into .cache/assets/scenery and checked against
scenery.lock.json, and is written to public/thermopylae/scenery:

  <layer>.webp, <layer>-n.webp   tiling ground: a detail map (what to multiply the
                                 ground's own colour by, halved) and its normals
  foliage.webp                   leaf clusters and grass on a transparent atlas
  scenery.glb                    trees, shrubs, grass and rocks, light enough to
                                 draw by the thousand
"""
import argparse
import hashlib
import json
import math
import os
import struct
import urllib.request

import bpy
import numpy as np
from mathutils import Vector

CACHE = ".cache/assets/scenery"
OUT = "public/thermopylae/scenery"
LOCK = "scripts/blender/scenery.lock.json"

# layer: (Poly Haven texture, how much of its own hue it keeps, how far its
# broad blotches are evened out so the tile does not show)
LAYERS = {
    "cliff": ("cliff_side", 0.22, 0.55),
    "rock": ("rock_boulder_dry", 0.35, 0.6),
    "grass": ("aerial_grass_rock", 0.22, 0.9),
    "dirt": ("dry_ground_rocks", 0.3, 0.95),
}
MODELS = ["island_tree_01", "island_tree_02", "searsia_lucida", "grass_medium_01", "grass_medium_02",
          "namaqualand_boulder_03", "namaqualand_boulder_05", "namaqualand_boulders_01", "namaqualand_rocks_01", "rock_07"]
CELL = 512
ATLAS = (4, 2)  # cells across, cells down


# ---------- downloads ----------
def lock():
    return json.load(open(LOCK)) if os.path.exists(LOCK) else {}


def fetch(url, path, known):
    """A file from Poly Haven, downloaded once and checked against the lock file."""
    full = os.path.join(CACHE, path)
    if not os.path.exists(full):
        os.makedirs(os.path.dirname(full), exist_ok=True)
        request = urllib.request.Request(url, headers={"User-Agent": "thermopylae-build"})
        with urllib.request.urlopen(request, timeout=300) as response, open(full + ".part", "wb") as out:
            out.write(response.read())
        os.replace(full + ".part", full)
    digest = hashlib.sha256(open(full, "rb").read()).hexdigest()
    expected = known.get(path, {}).get("sha256")
    if expected and digest != expected:
        raise SystemExit(f"{full}: sha256 {digest}, expected {expected}")
    known[path] = {"url": url, "sha256": digest}
    return full


def texture_file(name, kind, known):
    return fetch(f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{name}/{name}_{'diff' if kind == 'Diffuse' else kind}_1k.jpg",
                 f"{name}_{kind}.jpg", known)


def model_files(name, known):
    mine = [p for p in known if p.startswith(name + "/")]
    if mine:
        for p in mine:
            fetch(known[p]["url"], p, known)
    else:
        request = urllib.request.Request(f"https://api.polyhaven.com/files/{name}", headers={"User-Agent": "thermopylae-build"})
        entry = json.load(urllib.request.urlopen(request, timeout=60))["gltf"]["1k"]["gltf"]
        fetch(entry["url"], f"{name}/{name}.gltf", known)
        for rel, f in entry["include"].items():
            fetch(f["url"], f"{name}/{rel}", known)
    return os.path.join(CACHE, name, f"{name}.gltf")


# ---------- images ----------
def read_image(path):
    """float32 array, rows from the top, as stored (no colour transform)"""
    img = bpy.data.images.load(os.path.abspath(path), check_existing=False)
    img.colorspace_settings.name = "Non-Color"
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1].copy()


def write_image(path, a, quality, alpha=False):
    h, w = a.shape[:2]
    if a.shape[2] == 3:
        a = np.concatenate([a, np.ones((h, w, 1), dtype=a.dtype)], axis=2)
    img = bpy.data.images.new("out", w, h, alpha=alpha)
    img.colorspace_settings.name = "Non-Color"
    img.alpha_mode = "STRAIGHT" if alpha else "NONE"
    img.pixels.foreach_set(np.clip(a[::-1], 0, 1).astype(np.float32).ravel())
    img.file_format = "WEBP"
    img.filepath_raw = os.path.abspath(path)
    img.save(quality=quality)
    bpy.data.images.remove(img)
    print(f"{path}: {os.path.getsize(path) // 1024} KB", flush=True)


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)


def tile_blur(a, sigma):
    """gaussian blur that wraps, so the result still tiles"""
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.rfftfreq(w)[None, :]
    k = np.exp(-2 * (math.pi * sigma) ** 2 * (fx * fx + fy * fy))
    return np.stack([np.fft.irfft2(np.fft.rfft2(a[:, :, i]) * k, s=(h, w)) for i in range(a.shape[2])], axis=2)


def ground(known):
    for layer, (name, hue, even) in LAYERS.items():
        c = to_linear(read_image(texture_file(name, "Diffuse", known))[:, :, :3].astype(np.float64))
        lum = c @ np.array([0.2126, 0.7152, 0.0722])
        c = lum[:, :, None] * (1 - hue) + c / c.mean(axis=(0, 1)) * lum.mean() * hue
        # the finer the blotches evened out, the less there is for the eye to find again a tile further on
        broad = tile_blur(c, c.shape[0] / (28 if even > 0.8 else 14))
        c = c / (broad / broad.mean(axis=(0, 1))) ** even
        c = c / c.mean(axis=(0, 1))
        write_image(f"{OUT}/{layer}.webp", to_srgb(np.clip(c / 2, 0, 1)), 74)
        n = read_image(texture_file(name, "nor_gl", known))[:, :, :3]
        write_image(f"{OUT}/{layer}-n.webp", n, 70)


# ---------- foliage ----------
def import_model(name, known):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(model_files(name, known)))
    return [o for o in bpy.data.objects if o not in before and o.type == "MESH"]


def soup(obj):
    """world-space triangles of an object: corners (n,3,3), uvs (n,3,2), material names"""
    me = obj.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    vi, li, mi = np.empty(n * 3, np.int32), np.empty(n * 3, np.int32), np.empty(n, np.int32)
    me.loop_triangles.foreach_get("vertices", vi)
    me.loop_triangles.foreach_get("loops", li)
    me.loop_triangles.foreach_get("material_index", mi)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    m = np.array(obj.matrix_world)
    co = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get("uv", uv)
    return co[vi].reshape(-1, 3, 3), uv.reshape(-1, 2)[li].reshape(-1, 3, 2), mi, [s.material for s in obj.material_slots]


def albedo_material(source):
    """the scan's colour as light, darkened where leaves crowd: a photograph with no sun in it"""
    name = f"albedo-{source.name}"
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    image = next(n.image for n in source.node_tree.nodes if n.type == "TEX_IMAGE" and "diff" in n.image.name)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.inputs["Distance"].default_value = 0.35
    ao.samples = 8
    lift = nt.nodes.new("ShaderNodeMapRange")
    lift.inputs["To Min"].default_value = 0.3
    nt.links.new(ao.outputs["AO"], lift.inputs["Value"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs["Factor"].default_value = 1
    nt.links.new(tex.outputs["Color"], mix.inputs["A"])
    nt.links.new(lift.outputs["Result"], mix.inputs["B"])
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(mix.outputs["Result"], em.inputs["Color"])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def photograph(tris, uvs, mats, slots, centre, half, direction, path):
    """an orthographic picture of some triangles, transparent behind"""
    scene = bpy.context.scene
    for o in list(scene.objects):
        o.hide_render = True
    me = bpy.data.meshes.new("shot")
    n = len(tris)
    me.vertices.add(n * 3)
    me.vertices.foreach_set("co", tris.astype(np.float32).ravel())
    me.loops.add(n * 3)
    me.loops.foreach_set("vertex_index", np.arange(n * 3, dtype=np.int32))
    me.polygons.add(n)
    me.polygons.foreach_set("loop_start", np.arange(0, n * 3, 3, dtype=np.int32))
    me.update()
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", uvs.astype(np.float32).ravel())
    for m in slots:
        me.materials.append(albedo_material(m))
    me.polygons.foreach_set("material_index", mats.astype(np.int32))
    obj = bpy.data.objects.new("shot", me)
    scene.collection.objects.link(obj)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale = "ORTHO", half * 2
    d = Vector(direction).normalized()
    cam.location = Vector(centre) + d * (half * 6)
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    r = scene.render
    r.engine, r.film_transparent = "CYCLES", True
    r.resolution_x = r.resolution_y = CELL
    r.resolution_percentage = 100
    scene.cycles.samples, scene.cycles.use_denoising = 24, False
    scene.view_settings.view_transform = "Standard"
    r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
    r.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(obj)
    bpy.data.objects.remove(cam)
    return read_image(path)


def bleed(cell):
    """spreads leaf colour under the transparent pixels, so mipmaps never fringe"""
    rgb, a = cell[:, :, :3].copy(), cell[:, :, 3:4]
    weight = (a > 0.5).astype(np.float64)
    acc, w = rgb * weight, weight
    out = np.where(weight > 0, rgb, 0)
    filled = weight > 0
    for sigma in (1.5, 4, 12, 40, 160):
        bw = tile_blur(w, sigma)
        bc = tile_blur(acc, sigma) / np.maximum(bw, 1e-6)
        new = (~filled) & (bw > 0.02)
        out = np.where(new, bc, out)
        filled |= new
    mean = (acc.sum(axis=(0, 1)) / max(w.sum(), 1))
    out = np.where(filled, out, mean)
    return np.concatenate([np.clip(out, 0, 1), a], axis=2)


def cell_uv(index, u, v):
    """atlas coordinates (origin at the top, as glTF has it) for a point in a cell"""
    cx, cy = index % ATLAS[0], index // ATLAS[0]
    pad = 0.004
    return ((cx + pad + u * (1 - 2 * pad)) / ATLAS[0], (cy + pad + (1 - v) * (1 - 2 * pad)) / ATLAS[1])


class Card:
    """gathers textured, lit geometry in Blender axes"""

    def __init__(self):
        self.p, self.n, self.uv, self.c, self.i = [], [], [], [], []

    def quad(self, centre, right, up, normals, cell, shade, flip=False):
        b = len(self.p)
        for (sx, sy), nn in zip([(-1, -1), (1, -1), (1, 1), (-1, 1)], normals):
            self.p.append(centre + right * sx + up * sy)
            self.n.append(nn / max(np.linalg.norm(nn), 1e-9))
            u = (sx + 1) / 2
            self.uv.append(cell_uv(cell, 1 - u if flip else u, (sy + 1) / 2))
            self.c.append(shade)
        self.i += [b, b + 1, b + 2, b, b + 2, b + 3]

    def solid(self, verts, normals, tris, colours):
        """opaque geometry: a uv in the atlas's plain corner says "no picture here" """
        b = len(self.p)
        self.p += list(verts)
        self.n += list(normals)
        self.uv += [(-1.0, -1.0)] * len(verts)
        self.c += list(colours)
        self.i += list((np.asarray(tris) + b).ravel())

    def arrays(self):
        return {"p": np.array(self.p, np.float32), "n": np.array(self.n, np.float32), "uv": np.array(self.uv, np.float32),
                "c": np.array(self.c, np.float32), "i": np.array(self.i, np.uint32)}


def decimated(tris, target):
    """a light, smooth-shaded copy of some triangles: verts, normals, faces"""
    me = bpy.data.meshes.new("dec")
    flat = np.round(tris.reshape(-1, 3), 5)
    verts, inv = np.unique(flat, axis=0, return_inverse=True)
    me.from_pydata(verts.tolist(), [], inv.reshape(-1, 3).tolist())
    me.validate()
    obj = bpy.data.objects.new("dec", me)
    bpy.context.scene.collection.objects.link(obj)
    mod = obj.modifiers.new("d", "DECIMATE")
    mod.ratio = min(1, target / max(1, len(me.polygons)))
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg).to_mesh()
    ev.calc_loop_triangles()
    v = np.array([x.co[:] for x in ev.vertices])
    n = np.array([x.normal[:] for x in ev.vertices])
    f = np.array([t.vertices[:] for t in ev.loop_triangles])
    obj.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(obj)
    return v, n, f


def clusters(points, cell, rng):
    """centres of the occupied cells of a grid over the leaves, and how full each is"""
    key = np.floor(points / cell).astype(np.int64)
    uniq, inv, count = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    centre = np.stack([np.bincount(inv.ravel(), weights=points[:, k]) / count for k in range(3)], axis=1)
    keep = count > np.percentile(count, 22)
    return centre[keep], count[keep] / count.max()


def crown(card, centres, half, cells, middle, reach, rng, up_bias=0.35):
    """leaf-cluster cards facing every way, lit as if the crown were one soft mass"""
    for c in centres:
        out = (c - middle) / reach
        depth = min(1.0, float(np.linalg.norm(out)))
        face = out / max(np.linalg.norm(out), 1e-6) + rng.normal(size=3) * 0.55
        face /= np.linalg.norm(face)
        side = np.cross([0, 0, 1], face)
        side /= max(np.linalg.norm(side), 1e-6)
        up = np.cross(face, side)
        a = rng.uniform(-0.5, 0.5)
        side, up = side * math.cos(a) + up * math.sin(a), up * math.cos(a) - side * math.sin(a)
        h = half * rng.uniform(0.85, 1.2)
        soft = out + np.array([0, 0, up_bias])
        normals = [soft + (side * sx + up * sy) * 0.35 for sx, sy in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
        # darker inside and underneath, where the crown shades itself
        shade = (0.55 + 0.45 * depth) * (0.8 + 0.2 * np.clip((c[2] - middle[2]) / reach + 0.5, 0, 1)) * rng.uniform(0.88, 1.08)
        card.quad(c, side * h, up * h, normals, int(rng.choice(cells)), np.array([shade, shade, shade * 0.97]), flip=rng.random() < 0.5)


def bark(v, middle_z):
    """weathered grey-brown, darker toward the foot"""
    t = np.clip(v[:, 2] / max(middle_z, 1e-6), 0, 1)[:, None]
    return np.array([0.16, 0.125, 0.09]) * (0.65 + 0.5 * t)


def plants(known):
    rng = np.random.default_rng(480)
    atlas = np.zeros((ATLAS[1] * CELL, ATLAS[0] * CELL, 4))
    out = {}
    tmp = os.path.join(CACHE, "cells")
    os.makedirs(tmp, exist_ok=True)

    def put(index, cell):
        cx, cy = index % ATLAS[0], index // ATLAS[0]
        # nothing may touch a cell's edge, or the next cell bleeds into it
        cell = cell.astype(np.float64)
        ramp = np.clip(np.minimum(np.arange(CELL), np.arange(CELL)[::-1]) / 6.0, 0, 1)
        cell[:, :, 3] *= ramp[None, :] * ramp[:, None]
        atlas[cy * CELL:(cy + 1) * CELL, cx * CELL:(cx + 1) * CELL] = bleed(cell)

    # --- two trees -----------------------------------------------------------
    for t, name in enumerate(["island_tree_01", "island_tree_02"]):
        obj = import_model(name, known)[0]
        tris, uvs, mats, slots = soup(obj)
        leaf = np.array(["leaves" in m.name for m in slots])[mats]
        wood = np.array([m.name == name for m in slots])[mats]
        mid = tris.mean(axis=1)
        base = tris[wood][:, :, 2].min()
        foot = mid[wood & (mid[:, 2] < base + 0.4)].mean(axis=0)
        origin = np.array([foot[0], foot[1], base + 0.03])
        leaves = mid[leaf]
        # two photographs of real leaf clusters
        r = 0.5
        for k in range(2):
            best = None
            for _ in range(24):
                c = leaves[rng.integers(len(leaves))]
                inside = int((np.linalg.norm(leaves - c, axis=1) < r).sum())
                if best is None or inside > best[0]:
                    best = (inside, c)
            c = best[1]
            wobble = r * (0.86 + 0.1 * np.sin(np.arctan2(mid[:, 2] - c[2], mid[:, 0] - c[0]) * 5 + k))
            near = (np.linalg.norm(mid - c, axis=1) < wobble) & ~wood
            shot = photograph(tris[near], uvs[near], mats[near], slots, c, r, (math.cos(k * 2), math.sin(k * 2), 0.25), f"{tmp}/tree{t}{k}.png")
            put(t * 2 + k, shot)
        middle = leaves.mean(axis=0)
        reach = np.percentile(np.linalg.norm(leaves - middle, axis=1), 96)
        for lod, (cell, half, trunk) in enumerate([(0.52, 0.5, 700), (1.05, 0.92, 90)]):
            card = Card()
            v, n, f = decimated(tris[wood], trunk)
            card.solid(v - origin, n, f, bark(v - origin, 2.0))
            centres, _ = clusters(leaves, cell, rng)
            crown(card, centres - origin, half, [t * 2, t * 2 + 1], middle - origin, reach, rng)
            out[f"tree{t + 1}_LOD{lod}"] = card.arrays()
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o)
        bpy.ops.outliner.orphans_purge(do_recursive=True)

    # --- maquis ----------------------------------------------------------------
    objs = import_model("searsia_lucida", known)
    big = max(objs, key=lambda o: o.dimensions.z)
    tris, uvs, mats, slots = soup(big)
    mid = tris.mean(axis=1)
    c = (tris.reshape(-1, 3).min(axis=0) + tris.reshape(-1, 3).max(axis=0)) / 2 + np.array([0, 0, 0.35])
    near = np.linalg.norm(mid - c, axis=1) < 0.62
    put(4, photograph(tris[near], uvs[near], mats[near], slots, c, 0.64, (1, 0.3, 0.3), f"{tmp}/shrub.png"))
    for lod, count in enumerate([26, 8]):
        card = Card()
        dirs = rng.normal(size=(count, 3))
        dirs[:, 2] = np.abs(dirs[:, 2]) * 0.8
        dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
        centres = dirs * np.array([0.62, 0.62, 0.55]) * rng.uniform(0.55, 1.0, size=(count, 1)) + np.array([0, 0, 0.42])
        crown(card, centres, 0.42 if lod == 0 else 0.62, [4], np.array([0, 0, 0.3]), 0.95, rng)
        out[f"shrub_LOD{lod}"] = card.arrays()

    # --- grass -----------------------------------------------------------------
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for index, (name, scale) in enumerate([("grass_medium_02", 1.0), ("grass_medium_01", 1.0)]):
        # the flowering stems photograph as black tufts: leaves only
        objs = [o for o in import_model(name, known) if "tall" not in o.name and "tiny" not in o.name]
        parts = [soup(o) for o in objs]
        slots = parts[0][3]
        picked_t, picked_u, picked_m = [], [], []
        for x in np.linspace(-0.42, 0.42, 9):
            t, u, m, _ = parts[rng.integers(len(parts))]
            foot = t.reshape(-1, 3)
            centre = np.array([(foot[:, 0].min() + foot[:, 0].max()) / 2, (foot[:, 1].min() + foot[:, 1].max()) / 2, foot[:, 2].min()])
            s = rng.uniform(2.0, 3.0) * (1 - 0.6 * abs(x)) * (1.0 if index == 0 else 1.7)
            picked_t.append((t - centre) * s + np.array([x, rng.uniform(-0.1, 0.1), 0]))
            picked_u.append(u)
            picked_m.append(m)
        t = np.concatenate(picked_t)
        put(5 + index, photograph(t, np.concatenate(picked_u), np.concatenate(picked_m), slots, (0, 0, 0.5), 0.52, (0, -1, 0.0), f"{tmp}/grass{index}.png"))
        for lod, blades in enumerate([3, 2]):
            card = Card()
            for k in range(blades):
                a = math.pi * k / blades + 0.3
                right = np.array([math.cos(a), math.sin(a), 0]) * 0.5
                up = np.array([0, 0, 0.5])
                card.quad(np.array([0, 0, 0.48]), right, up, [np.array([0, 0, 1.0])] * 4, 5 + index, np.array([1.0, 1.0, 1.0]))
            out[f"grass{index + 1}_LOD{lod}"] = card.arrays()
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o)

    # --- rocks: each scaled to a metre across; the page paints them with its own limestone
    k = 0
    for name in ["namaqualand_boulder_03", "namaqualand_boulder_05", "namaqualand_boulders_01", "rock_07"]:
        for o in import_model(name, known):
            tris, _, _, _ = soup(o)
            for lod, target in enumerate([420, 70]):
                v, n, f = decimated(tris, target)
                lo, hi = v.min(axis=0), v.max(axis=0)
                v = (v - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) / max(hi[0] - lo[0], hi[1] - lo[1])
                card = Card()
                card.solid(v, n, f, np.ones((len(v), 3)))
                out[f"rock{k + 1}_LOD{lod}"] = card.arrays()
            k += 1
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o)

    write_image(f"{OUT}/foliage.webp", atlas, 82, alpha=True)
    write_glb(f"{OUT}/scenery.glb", out)


def write_glb(path, meshes):
    """positions and normals in metres, y up; uv (-1,-1) marks solid geometry. A mesh without its `n` or `uv` is written without them"""
    blob, views, accessors, gl_meshes, nodes = bytearray(), [], [], [], []

    def add(a, component, kind, target, normalized=False, bounds=False):
        while len(blob) % 4:
            blob.append(0)
        raw = np.ascontiguousarray(a).tobytes()
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(raw), "target": target})
        blob.extend(raw)
        acc = {"bufferView": len(views) - 1, "componentType": component, "count": len(a), "type": kind}
        if normalized:
            acc["normalized"] = True
        if bounds:
            acc["min"], acc["max"] = [float(x) for x in a.min(axis=0)], [float(x) for x in a.max(axis=0)]
        accessors.append(acc)
        return len(accessors) - 1

    yup = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1).astype(np.float32)  # noqa: E731
    for name, m in sorted(meshes.items()):
        colour = np.concatenate([np.clip(m["c"], 0, 1), np.ones((len(m["c"]), 1))], axis=1)
        attributes = {
            "POSITION": add(yup(m["p"]), 5126, "VEC3", 34962, bounds=True),
            **({"NORMAL": add(yup(m["n"]), 5126, "VEC3", 34962)} if "n" in m else {}),
            **({"TEXCOORD_0": add(m["uv"], 5126, "VEC2", 34962)} if "uv" in m else {}),
            "COLOR_0": add(np.round(colour * 255).astype(np.uint8), 5121, "VEC4", 34962, normalized=True),
        }
        indices = add(m["i"].astype(np.uint16), 5123, "SCALAR", 34963)
        gl_meshes.append({"name": name, "primitives": [{"attributes": attributes, "indices": indices}]})
        nodes.append({"name": name, "mesh": len(gl_meshes) - 1})
        print(f"{name}: {len(m['i']) // 3} triangles", flush=True)
    while len(blob) % 4:
        blob.append(0)
    doc = {"asset": {"version": "2.0", "generator": "thermopylae scripts/blender/scenery.py"}, "scene": 0,
           "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": gl_meshes, "accessors": accessors,
           "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
    print(f"{path}: {os.path.getsize(path) // 1024} KB", flush=True)


def main(argv):
    p = argparse.ArgumentParser(prog="scenery")
    p.add_argument("--only", choices=["ground", "plants"])
    a = p.parse_args(argv)
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    known = lock()
    if a.only in (None, "ground"):
        ground(known)
    if a.only in (None, "plants"):
        plants(known)
    with open(LOCK, "w") as f:
        json.dump(dict(sorted(known.items())), f, indent=1)
        f.write("\n")
