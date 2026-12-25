"""Cycles materials shared by the bake, the stills and the film. The ground,
stone, leaves and water follow the page's shaders (ground.ts, scenery.ts,
atmosphere.ts) from the same scans, tiles and constants."""
import os

import bpy
import numpy as np

from .nodes import Wire, material

SCANS = "public/thermopylae/scenery"
CLOCK = "SeaClock"


def scan(name, colour=True, size=None):
    """A scanned map, or a smaller copy of it: Cycles keeps no mipmaps, so what is far off reads the small one"""
    key = f"{name}-{size or 'full'}"
    img = bpy.data.images.get(key)
    if img:
        return img
    img = bpy.data.images.load(os.path.abspath(f"{SCANS}/{name}.webp"))
    img.name = key
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    if size:
        img.scale(size, size)
        img.pack()
    return img


def data_image(name, values, width, height):
    """values: height x width x channels in 0..1, first row at v = 0, as three.js' DataTexture has it"""
    img = bpy.data.images.get(name)
    if img:
        return img
    img = bpy.data.images.new(name, width, height, alpha=True, float_buffer=True, is_data=True)
    values = values.reshape(height, width, -1)
    rgba = np.zeros((height, width, 4), dtype=np.float32)
    rgba[..., 3] = 1
    rgba[..., : values.shape[2]] = values
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def soldier_material():
    """Colour from the model's vertex colours; bronze and iron by the `_metal` attribute.
    Cloth, skin and wood are matt: two plain surfaces look the part and cost less than one that does everything."""
    mat, g, bsdf, new = material("Soldier")
    if not new:
        return mat
    nt = mat.node_tree
    nt.nodes.remove(bsdf)
    colour = g.attribute("Col")
    matt, bronze, both = g.node("ShaderNodeBsdfDiffuse"), g.node("ShaderNodeBsdfAnisotropic"), g.node("ShaderNodeMixShader")
    for n in (matt, bronze):
        g.feed(n.inputs["Color"], colour)
    bronze.inputs["Roughness"].default_value = 0.36
    g.feed(both.inputs[0], g.attribute("_metal", vector=False))
    nt.links.new(matt.outputs[0], both.inputs[1])
    nt.links.new(bronze.outputs[0], both.inputs[2])
    nt.links.new(both.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    return mat


def _tiles(g, look, far):
    """ground.ts' tileColour and tileBump"""
    lo, hi = look["tileFade"]

    def seen(size):
        return 1.0 - g.step(size * lo, size * hi, far)

    def colour(layer, u, v, size, broad):
        near = g.image(scan(layer), g.vec(u, v) * (1 / size))[0]
        small = g.image(scan(layer, size=64), g.vec(u, v) * (1 / size))[0]
        near = g.mix(near, small, g.step(size * 5, size * 16, far)) * 2.0
        s = size * 6.7
        wide = g.image(scan(layer, size=128), g.vec(v, u) * (1 / s) + (0.37, 0.37, 0.0))[0] * 2.0
        return g.mix((1.0, 1.0, 1.0), near, seen(size)) * g.mix((1.0, 1.0, 1.0), wide, seen(s) * broad)

    def bump(layer, u, v, size):
        c = g.image(scan(f"{layer}-n", colour=False), g.vec(u, v) * (1 / size))[0] * 2.0 - (1.0, 1.0, 1.0)
        # nor should fine relief glitter where no pixel can hold it
        return c * (1.0 - g.step(size * 6, size * 22, far))

    return colour, bump


def _shore(g, look, P, gritty, far):
    """ground.ts' shore(): what it does to the ground's colour, and how wet the ground is"""
    clock = g.node("ShaderNodeValue")
    clock.name = CLOCK
    t = Wire(g, clock.outputs[0])
    (soaked, dry), (mean, swing) = look["wet"], look["run"]
    wander = g.math("SINE", P.x * 0.11 + g.math("SINE", P.x * 0.043) * 2.1)
    tide = P.y - wander * 0.035 - gritty * 0.05
    run = g.math("SINE", t * 0.62 + P.x * 0.06 + wander * 1.7) * swing + mean
    # what a pixel spans of the beach's height, as fwidth finds it on the page
    foot = g.math("MAXIMUM", far * 0.0002, 0.012)
    damp = 1.0 - g.step(soaked, dry, tide)
    under = 1.0 - g.step(run - foot, run + foot, tide)
    lip = under * g.step(run - foot - 0.045, run - foot * 0.5, tide) * g.step(-0.35, 0.25, gritty + wander * 0.3)
    lip = lip * g.math("MINIMUM", g.math("DIVIDE", 0.06, foot), 1.0) * 0.7

    def over(colour):
        colour = colour * g.mix(1.0, 0.56, damp)
        # at the water's edge that film is the sea's own colour there, so neither shows where the other ends
        film = under * g.mix(0.9, 0.3, g.step(0.0, run, tide))
        return g.mix(g.mix(colour, tuple(look["shallows"]), film), (0.78, 0.80, 0.76), lip)

    return over, damp


def ground_material(look):
    """ground.ts' groundMaterial: scanned rock, earth and dry grass over the terrain's own colours."""
    mat, g, bsdf, new = material("Ground")
    if not new:
        return mat
    nt = mat.node_tree
    nt.nodes.remove(bsdf)
    P, N = g.geometry()
    own = g.attribute("Col")
    far = g.eye_distance()
    size = look["ground"]
    colour, bump = _tiles(g, look, far)
    cover = g.attribute("cover")
    rock_w, dirt_w = cover.x, cover.y

    grass, dirt = colour("grass", P.x, P.z, size["grass"], 0.55), colour("dirt", P.x, P.z, size["dirt"], 0.45)
    k = g.step(0.3, 0.7, dirt_w + (g.lum(dirt) - g.lum(grass)) * 0.28)
    soft = g.mix(grass, dirt, k)
    b = g.mix(bump("grass", P.x, P.z, size["grass"]), bump("dirt", P.x, P.z, size["dirt"]), k)
    soft_n = g.vec(b.x, 0.0, b.y) * 0.9

    def matt(tint, normal=None):
        n = g.node("ShaderNodeBsdfDiffuse")
        g.feed(n.inputs["Color"], tint)
        if normal is not None:
            g.feed(n.inputs["Normal"], g.vmath("NORMALIZE", g.to_blender(N + normal)))
        return n

    steep = 1.0 - g.step(look["steep"][1], look["steep"][0], N.y)
    wx, wz = g.math("POWER", g.math("ABSOLUTE", N.x) + 1e-4, 4.0), g.math("POWER", g.math("ABSOLUTE", N.z) + 1e-4, 4.0)
    wx, wz = wx / (wx + wz) * steep, wz / (wx + wz) * steep
    flat = 1.0 - steep
    close, cb = colour("rock", P.x, P.z, size["rock"], 0.5), bump("rock", P.x, P.z, size["rock"])
    beds = P.x * 0.035 + g.math("SINE", P.x * 0.037 + P.z * 0.021) * 2.6 + g.math("SINE", P.x * 0.113 - P.z * 0.087) * 1.2
    qy = P.y + beds
    # each course lies its own way along, or the scan's cracks line up from foot to crest
    course = g.math("FLOOR", qy * (1 / size["cliff"]))
    along = g.math("FRACT", g.math("SINE", course * 12.9898) * 43758.5453) * size["cliff"]
    qx, qz = P.x + along, P.z + along

    # along a course the scan would still repeat like wallpaper: here and there it is laid mirrored, and a little wider
    def face(u):
        patched = g.step(-0.35, 0.35, g.math("SINE", u * 0.071 + course * 2.4) + g.math("SINE", u * 0.0297 + course * 1.1))
        mu, mv = u * -0.79 + 11.0, qy + 13.0
        turned = bump("cliff", mu, mv, size["cliff"])
        return (g.mix(colour("cliff", u, qy, size["cliff"], 0.35), colour("cliff", mu, mv, size["cliff"], 0.35), patched),
                g.mix(bump("cliff", u, qy, size["cliff"]), g.vec(turned.x * -1.0, turned.y, turned.z), patched))

    (east, bx), (north, bz) = face(qz), face(qx)
    rock = close * flat + east * wx + north * wz
    rock_n = g.vec(cb.x, 0.0, cb.y) * (flat * 0.8) + g.vec(0.0, bx.y, bx.x) * (wx * 1.5) + g.vec(bz.x, bz.y, 0.0) * (wz * 1.5)

    r = g.step(0.25, 0.75, rock_w + (g.lum(rock) - g.lum(soft)) * 0.22)
    shore, damp = _shore(g, look, P, g.lum(soft) - 1.0, far)

    # Cycles skips whichever side of a mix counts for nothing: bare earth never
    # looks up the rock, and light on its second bounce sees only the plain colour
    def either(chance, no, yes):
        n = g.node("ShaderNodeMixShader")
        g.feed(n.inputs[0], chance)
        nt.links.new(no.outputs[0], n.inputs[1])
        nt.links.new(yes.outputs[0], n.inputs[2])
        return n

    path = g.node("ShaderNodeLightPath")
    seen = Wire(g, path.outputs["Is Camera Ray"])
    full = either(g.math("GREATER_THAN", rock_w, 0.03), matt(own * soft, soft_n), matt(own * g.mix(soft, rock, r), g.mix(soft_n, rock_n, r)))
    # the strip the sea wets, darker and with a sheen
    sheen = g.node("ShaderNodeBsdfAnisotropic")
    g.feed(sheen.inputs["Color"], (1.0, 1.0, 1.0))
    sheen.inputs["Roughness"].default_value = 0.42
    wet = either(damp * 0.035, matt(shore(own * soft), soft_n), sheen)
    # but not in the hollow round the hot springs, which lies as low as the beach
    x, z, reach = look["springHollow"]
    dx, dz = P.x - x, P.z - z
    beach = g.math("LESS_THAN", P.y, 0.8) * g.math("GREATER_THAN", dx * dx + dz * dz, reach * reach)
    full = either(beach, full, wet)
    nt.links.new(either(seen, matt(own), full).outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    return mat


def stone_material(name, tint, size):
    """ground.ts' stoneMaterial: the scanned rock wrapped round each piece; the mesh's colours vary the stones"""
    mat, g, bsdf, new = material(name)
    if not new:
        return mat
    P, N = g.geometry()
    p = P * (1 / size)
    ax, ay, az = (g.math("POWER", g.math("ABSOLUTE", c), 4.0) for c in (N.x, N.y, N.z))
    total = ax + ay + az
    rock = scan("rock", size=256)
    # wet to the height the waves reach
    damp = g.mix(0.58, 1.0, g.step(0.25, 0.5, P.y))
    c = g.image(rock, g.vec(p.z, p.y))[0] * (ax / total) + g.image(rock, g.vec(p.x, p.z))[0] * (ay / total) + g.image(rock, g.vec(p.x, p.y))[0] * (az / total)
    g.feed(bsdf.inputs["Base Color"], g.attribute("Col") * c * tuple(2.0 * t for t in tint) * damp)
    bsdf.inputs["Roughness"].default_value = 0.95
    bsdf.inputs["Specular IOR Level"].default_value = 0.2
    return mat


def leaf_material(kind, look):
    """scenery.ts' leafMaterial: cards cut from the atlas and lit through. The mesh's
    colours carry the scan's shading, the kind's tint and each plant's own."""
    mat, g, bsdf, new = material(f"Leaf-{kind}")
    if not new:
        return mat
    uv_node = g.node("ShaderNodeUVMap", uv_map="UVMap")
    uv = Wire(g, uv_node.outputs["UV"], True)
    solid = g.math("LESS_THAN", uv.x, -0.5)
    # the atlas' first row is its top
    leaf, alpha = g.image(scan("foliage"), g.vec(uv.x, 1.0 - uv.y), clip=True)
    tone = g.vmath("DOT_PRODUCT", leaf, (0.25, 0.65, 0.1))
    if kind.startswith("grass"):
        # summer straw: the scan lends its light and dark, and a tuft is darker at its foot
        height = g.step(0.0, 0.5, g.attribute("tall", vector=False))
        leaf = g.mix(g.vec(tone, tone, tone), (1.0, 1.0, 1.0), 0.4) * g.mix((0.8, 0.8, 0.7), (2.1, 1.9, 1.45), height) * tuple(look["straw"])
        # light that has been through a blade or two comes out yellower than the page's straw, so the blade starts paler
        grey = g.lum(leaf)
        leaf = g.mix(leaf, g.vec(grey, grey, grey), 0.3)
    else:
        leaf = g.mix(leaf, g.vec(tone * 1.35, tone * 1.05, tone * 0.58), look["foliage"][kind]["dry"])
        # and a crown lit through its own leaves greener than the page's
        grey = g.lum(leaf)
        leaf = g.mix(leaf, g.vec(grey, grey, grey), 0.36) * 1.15
    # a card takes the light on whichever side it falls; upright blades catch less of it than the ground they cover
    colour = g.attribute("Col") * g.mix(leaf, (1.0, 1.0, 1.0), solid) * (1.3 if kind.startswith("grass") else 1.0)
    nt = mat.node_tree
    nt.nodes.remove(bsdf)
    front, back, clear = g.node("ShaderNodeBsdfDiffuse"), g.node("ShaderNodeBsdfTranslucent"), g.node("ShaderNodeBsdfTransparent")
    g.feed(front.inputs["Color"], colour)
    g.feed(back.inputs["Color"], colour * (1.0 - solid))
    through, cut = g.node("ShaderNodeAddShader"), g.node("ShaderNodeMixShader")
    nt.links.new(front.outputs[0], through.inputs[0])
    nt.links.new(back.outputs[0], through.inputs[1])
    g.feed(cut.inputs[0], g.math("MAXIMUM", g.math("GREATER_THAN", alpha, 0.38), solid))
    nt.links.new(clear.outputs[0], cut.inputs[1])
    nt.links.new(through.outputs[0], cut.inputs[2])
    nt.links.new(cut.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    return mat


def painted_material(name, roughness=0.95, opacity=1.0, metallic=0.0, fades=False):
    """The mesh's own colours, plainly; `fades`: by the mesh's own `alpha` too"""
    mat, g, bsdf, new = material(name)
    if new:
        g.feed(bsdf.inputs["Base Color"], g.attribute("Col"))
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        g.feed(bsdf.inputs["Alpha"], g.attribute("alpha", vector=False) * opacity if fades else opacity)
        bsdf.inputs["Specular IOR Level"].default_value = 0.5 if roughness < 0.5 else 0.2
    return mat


def set_clock(seconds):
    """Runs the sea's waves, and the last of them up the sand, to this moment"""
    for name in ("Water", "Ground"):
        bpy.data.materials[name].node_tree.nodes[CLOCK].outputs[0].default_value = seconds


def water_material(data):
    """atmosphere.ts' flowingWater: the gulf darkening offshore, sand through the
    shallows, surf along the shore. Cycles supplies the sky in it."""
    mat, g, bsdf, new = material("Water")
    if not new:
        return mat
    waves, coast = data["look"]["waves"], data["coast"]
    n = waves["size"]
    tile = data_image("waves", data.f32(waves["data"]), n, n)
    # the shore's z as an image a row high
    zs = data.f32(coast["z"])
    shore = data_image("coast", np.repeat(zs[None, :, None], 3, axis=2), len(zs), 1)
    clock = g.node("ShaderNodeValue")
    clock.name = CLOCK
    t = Wire(g, clock.outputs[0])
    P, _ = g.geometry()
    far = g.eye_distance()

    def slope(c, s, size, drift, bend=None):
        u, v = P.x * c + P.z * s, P.z * c - P.x * s
        if bend:
            u, v = u + bend[0], v + bend[1]
        at = g.image(tile, g.vec((u + t * drift[0]) * (1 / size), (v + t * drift[1]) * (1 / size)))[0]
        return at.x * 2.0 - 1.0, at.y * 2.0 - 1.0

    # the breeze lies in patches
    g1 = g.image(tile, g.vec(P.z * (1 / 1370) + t * 0.0009, P.x * (1 / 1370) + t * 0.0004))[0]
    g2 = g.image(tile, g.vec(P.x * (1 / 610) - t * 0.0011, P.z * (1 / 610) - t * 0.0005))[0]
    gust, across = g1.x + g2.y, g1.y + g2.x
    # waves smaller than a pixel only shimmer: each size stills as it recedes
    parts = [
        (slope(0.939, 0.343, 11.0, (0.55, 0.35)), 0.10, 90, 420),
        (slope(-0.323, 0.946, 27.0, (-0.4, 0.7), ((across - 1.0) * 9.0, (gust - 1.0) * 9.0)), 0.11, 160, 700),
        (slope(0.8, 0.6, 83.0, (1.1, 0.5), ((gust - 1.0) * 22.0, (across - 1.0) * 22.0)), 0.10, 250, 1300),
        (slope(0.362, 0.932, 390.0, (1.9, 1.2)), 0.05, 3000, 14000),
    ]
    breeze = g.step(0.72, 1.28, gust) * 1.1 + 0.45
    sx = sz = 0.0
    for (a, b), size, near, gone in parts:
        k = (1.0 - g.step(near, gone, far)) * breeze * size
        sx, sz = a * k + sx, b * k + sz
    g.feed(bsdf.inputs["Normal"], g.vmath("NORMALIZE", g.to_blender(g.vec(sx * -1.0, 1.0, sz * -1.0))))

    column = ((P.x - coast["x0"]) * (1 / coast["step"]) + 0.5) * (1 / len(zs))
    offshore = g.image(shore, g.vec(g.math("MINIMUM", g.math("MAXIMUM", column, 0.0), 1.0), 0.5), clip=True)[0].x - P.z
    foot = g.math("MAXIMUM", far * 0.004, 0.5)
    ragged = g.image(tile, g.vec(P.x * (1 / 46) + t * 0.004, P.z * (1 / 46) + t * 0.002))[0]
    lace = g.image(tile, g.vec(P.x * (1 / 9) - t * 0.011, P.z * (1 / 9) - t * 0.006))[0]
    rx, ry, lx, ly = ragged.x - 0.5, ragged.y - 0.5, lace.x - 0.5, lace.y - 0.5
    away = g.math("MAXIMUM", offshore - 1.5, 0.0)
    o = offshore + rx * 4.5
    wash = g.math("SINE", t * 0.62 + ry * 9.0) * 1.5 + 2.6
    width = foot + 1.5
    foam = (1.0 - g.step(0.4, width, g.math("ABSOLUTE", o - wash))) * g.math("DIVIDE", 1.125, width)
    roll = o * 0.42 + t * 0.75 + ry * 4.0
    crest = g.step(0.72, 1.0, g.math("SINE", roll)) * g.step(3.0, 7.0, o) * (1.0 - g.step(14.0, 27.0, o))
    foam = foam + crest * g.step(-0.06, 0.16, lx + ry * 0.5) * 0.75 * (1.0 - g.step(1.0, 7.0, foot))
    foam = foam + g.step(0.02, 0.2, ly + lx * 0.4) * 0.3 * (1.0 - g.step(4.0, 15.0, o)) * (1.0 - g.step(0.8, 4.0, foot))
    # foam is lace, not paint: near by it is full of holes
    holes = g.image(tile, g.vec(P.z * (1 / 3.7) + t * 0.017, P.x * (1 / 3.7) - t * 0.012))[0].x - 0.5
    lacy = g.step(-0.1, 0.16, holes + ly * 0.6) * 0.95 + 0.3
    foam = g.math("MINIMUM", foam * g.mix(lacy, 1.0, g.step(0.15, 1.2, far * 0.003)), 1.0)
    # and none of it is cut off where the water ends: the sand carries the last of the wave from there
    foam = foam * g.step(0.0, 3.0, away)

    deep = g.mix((0.0060, 0.0612, 0.0802), (0.010, 0.052, 0.092), g.step(40.0, 420.0, offshore))
    shallow = g.math("EXPONENT", g.math("MAXIMUM", offshore, 0.0) * (-1 / 24)) * 0.85
    # the last of it is a skin over wet sand, so the edge is nowhere to be seen
    skin = g.math("EXPONENT", away * (-1 / 2.2))
    colour = g.mix(g.mix(g.mix(deep, (0.24, 0.36, 0.27), shallow), tuple(data["look"]["shallows"]), skin * 0.9), (0.80, 0.82, 0.78), foam)
    g.feed(bsdf.inputs["Base Color"], colour)
    # the waves that were stilled above roughen the sheen instead
    g.feed(bsdf.inputs["Roughness"], g.mix(0.09, 0.3, g.step(60.0, 1800.0, far)) + foam * 0.5)
    bsdf.inputs["IOR"].default_value = 1.333
    g.feed(bsdf.inputs["Specular IOR Level"], g.mix(0.5, 0.0, skin))
    return mat
