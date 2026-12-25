"""The finish: what the page draws over its scene, drawn over a Cycles frame.

Cycles renders linear light with depth, mist and sky apart. Everything the page
adds in screen space follows here in numpy, by the page's own formulas: haze
(atmosphere.ts naturalHaze), dust, smoke, steam and flames (effects.ts), bloom,
AgX at the page's exposure, and the grade (grade.ts). It costs about a second a
frame, where tracing smoke through Cycles would cost minutes.
"""
import math
import struct
import zlib

import numpy as np

EXPOSURE = 1.3  # main.ts toneMappingExposure
BLOOM = (0.19, 0.5, 1.05)  # main.ts UnrealBloomPass: strength, radius, threshold
DUST, SMOKE = 0, 1
FLAME = 5  # effects.ts FLAME_STRIDE: x, y, z, height, the fire's own number


# ---------- files ----------
def read_exr(path):
    """Channels of an uncompressed scanline OpenEXR file, by name"""
    raw = open(path, "rb").read()
    if raw[:4] != b"\x76\x2f\x31\x01":
        raise ValueError(f"{path} is not an EXR file")
    at, header = 8, {}
    while raw[at]:
        end = raw.index(b"\0", at)
        name = raw[at:end].decode()
        end2 = raw.index(b"\0", end + 1)
        size = struct.unpack_from("<i", raw, end2 + 1)[0]
        header[name] = raw[end2 + 5 : end2 + 5 + size]
        at = end2 + 5 + size
    at += 1
    if header["compression"][0] != 0:
        raise ValueError("the EXR must be written without compression")
    x0, y0, x1, y1 = struct.unpack("<4i", header["dataWindow"])
    w, h = x1 - x0 + 1, y1 - y0 + 1
    kinds, k, blob = [], 0, header["channels"]
    while blob[k]:
        end = blob.index(b"\0", k)
        kinds.append((blob[k:end].decode(), {1: "<f2", 2: "<f4", 0: "<u4"}[struct.unpack_from("<i", blob, end + 1)[0]]))
        k = end + 17
    first = struct.unpack_from("<Q", raw, at)[0]
    row = np.dtype([("y", "<i4"), ("size", "<i4")] + [(f"c{i}", t, (w,)) for i, (_, t) in enumerate(kinds)])
    rows = np.frombuffer(raw, dtype=row, count=h, offset=first)
    rows = rows[np.argsort(rows["y"])]
    return {name: rows[f"c{i}"].astype(np.float32) for i, (name, _) in enumerate(kinds)}


def write_png(path, rgb, bits=8):
    """rgb: height x width x 3 in 0..1, display-encoded"""
    top = (1 << bits) - 1
    a = np.round(np.clip(rgb, 0, 1) * top).astype(">u2" if bits == 16 else np.uint8)
    h, w = a.shape[:2]
    rows = np.zeros((h, 1 + w * 3 * (bits // 8)), dtype=np.uint8)
    rows[:, 1:] = np.frombuffer(a.tobytes(), dtype=np.uint8).reshape(h, -1)
    # a row's difference from the one above packs far better than the row itself
    rows[1:, 0] = 2
    rows[1:, 1:] -= np.frombuffer(a.tobytes(), dtype=np.uint8).reshape(h, -1)[:-1]

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, bits, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(rows.tobytes(), 4)) + chunk(b"IEND", b""))


# ---------- small maths ----------
def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def sample(sheet, u, v):
    """Bilinear lookup in a single-channel map, clamped at its edges"""
    h, w = sheet.shape
    x, y = np.clip(u * w - 0.5, 0, w - 1.001), np.clip(v * h - 0.5, 0, h - 1.001)
    i, j = x.astype(np.int32), y.astype(np.int32)
    fx, fy = x - i, y - j
    return (sheet[j, i] * (1 - fx) + sheet[j, i + 1] * fx) * (1 - fy) + (sheet[j + 1, i] * (1 - fx) + sheet[j + 1, i + 1] * fx) * fy


def halve(a):
    """Half the size, by averaging; an odd last row or column is repeated"""
    a = np.pad(a, [(0, a.shape[0] % 2), (0, a.shape[1] % 2)] + [(0, 0)] * (a.ndim - 2), mode="edge")
    return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) * 0.25


def enlarge(a, h, w):
    y, x = np.clip((np.arange(h) + 0.5) * a.shape[0] / h - 0.5, 0, a.shape[0] - 1), np.clip((np.arange(w) + 0.5) * a.shape[1] / w - 0.5, 0, a.shape[1] - 1)
    j, i = np.minimum(y.astype(int), a.shape[0] - 2), np.minimum(x.astype(int), a.shape[1] - 2)
    fy, fx = (y - j)[:, None, None].astype(np.float32), (x - i)[None, :, None].astype(np.float32)
    rows = a[j] * (1 - fy) + a[j + 1] * fy
    return rows[:, i] * (1 - fx) + rows[:, i + 1] * fx


class View:
    """The page's camera, for placing things on the frame"""

    def __init__(self, eye, target, fov, width, height):
        self.eye = np.asarray(eye, dtype=np.float64)
        back = self.eye - np.asarray(target, dtype=np.float64)
        back /= np.linalg.norm(back)
        right = np.cross((0.0, 1.0, 0.0), back)
        right /= np.linalg.norm(right)
        self.rot = np.stack([right, np.cross(back, right), back])  # world to camera
        self.w, self.h = width, height
        self.pixel = 2 * math.tan(math.radians(fov) / 2) / height  # metres a pixel spans, a metre away
        self.focal = 1 / self.pixel

    def to_camera(self, p):
        return (np.asarray(p, dtype=np.float64) - self.eye) @ self.rot.T

    def slant(self):
        """How much farther each pixel's ray runs than its depth"""
        x, y = (np.arange(self.w) + 0.5 - self.w / 2) * self.pixel, (np.arange(self.h) + 0.5 - self.h / 2) * self.pixel
        return np.sqrt(1 + x[None] ** 2 + y[:, None] ** 2).astype(np.float32)

    def card(self, centre, half):
        """Pixels under a square facing the eye: their slices, and x, y in units of the square's half-width"""
        d = -centre[2]
        px, py, r = self.w / 2 + centre[0] / d * self.focal, self.h / 2 - centre[1] / d * self.focal, half / d * self.focal
        x0, x1, y0, y1 = max(0, math.floor(px - r)), min(self.w, math.ceil(px + r)), max(0, math.floor(py - r)), min(self.h, math.ceil(py + r))
        if x0 >= x1 or y0 >= y1:
            return None
        x = (np.arange(x0, x1, dtype=np.float32) + 0.5 - px) / r
        y = -(np.arange(y0, y1, dtype=np.float32) + 0.5 - py) / r
        return (slice(y0, y1), slice(x0, x1)), x[None, :], y[:, None]


# ---------- the layers ----------
def around(a, best=np.maximum):
    """Each pixel's greatest (or least) value among itself and its eight neighbours"""
    wide = np.pad(a, 1, mode="edge")
    rows = best(best(wide[:-2], wide[1:-1]), wide[2:])
    return best(best(rows[:, :-2], rows[:, 1:-1]), rows[:, 2:])


def haze(image, mist, alpha, depth, sky, light, view):
    """mist runs 0..1 over MIST_REACH fog lengths (world.py); the sky brings its own haze, and comes already weighed by how much of it shows"""
    from .world import MIST_REACH

    reach = (light["fogFar"] - light["fogNear"]) * MIST_REACH
    a = np.clip(alpha, 0, 1)
    seen = np.where(a > 1e-3, np.clip((mist - (1 - a)) / np.maximum(a, 1e-3), 0, 1), 0)
    # Now and then a sample that threads through leaves records no distance, which
    # reads as solid haze: nothing is mistier than the farthest thing beside it.
    far = np.where(depth < 1e9, np.clip((depth * view.slant() - light["fogNear"]) / reach, 0, 1), 0)
    seen = np.minimum(seen, around(far) + 1e-3)
    k = 1 - np.exp(-1.55 * MIST_REACH * seen)
    fog = np.asarray(light["fog"], dtype=np.float32)
    return image * (1 - k)[..., None] + fog * (k * a)[..., None] + sky


DUST_WIDE, DUST_TALL = 1.15, 0.62  # effects.ts' DUST_SHAPE
BODY = np.array([[0.66, 0.55, 0.40], [0.40, 0.38, 0.36], [0.93, 0.95, 0.96]])


def puffs(image, depth, rows, view, light, sheets):
    """effects.ts' puffs, softened where they meet the ground and the men"""
    sun = np.asarray(light["sunDir"], dtype=np.float64)
    sun_view = view.rot @ sun
    lit = np.asarray(light["sunColor"]) * light["sunIntensity"] * 0.42
    shade = np.asarray(light["hemiSky"]) * light["hemiIntensity"] * 0.42
    fog = np.asarray(light["fog"])
    # A pixel's depth is a single sample, so a spear a pixel wide would cut dashes
    # through the dust: ask the neighbours too.
    wide = np.pad(depth, 1, mode="edge")
    depths = ((0.36, depth), (0.16, wide[:-2, 1:-1]), (0.16, wide[2:, 1:-1]), (0.16, wide[1:-1, :-2]), (0.16, wide[1:-1, 2:]))
    for x, y, z, size, opacity, turn, kind, seed, sunlit in rows.astype(np.float64):
        c = view.to_camera((x, y, z))
        c += -c / np.linalg.norm(c) * size * 0.35
        d = -c[2]
        opacity *= float(smoothstep(3.0, 14.0, np.linalg.norm(c)))
        if d < 2 or opacity < 0.002:
            continue
        wide_by, tall_by = (DUST_WIDE, DUST_TALL) if kind < 0.5 else (1.0, 1.0)
        at = view.card(c, size * 0.5 * 1.4143 * wide_by)
        if at is None:
            continue
        where, qx, qy = at
        clear = sum(k * np.clip((there[where] - d) / (0.3 * size), 0, 1) for k, there in depths)
        if clear.max() <= 0:
            continue
        # back to the puff's own turned square
        co, si = math.cos(turn), math.sin(turn)
        qx, qy = qx * 1.4143, qy * 1.4143 * wide_by / tall_by
        ax, ay = co * qx + si * qy, -si * qx + co * qy
        inside = (np.abs(ax) < 1) & (np.abs(ay) < 1)
        cell = int(seed * 3.999)
        u, v = (ax * 0.5 + 0.5) * 0.96 + 0.02, (ay * 0.5 + 0.5) * 0.96 + 0.02
        across = size / d * view.focal
        sheet = sheets[max(0, min(len(sheets) - 1, int(math.log2(max(1.0, sheets[0].shape[0] / 2 / max(across, 1))))))]
        thick = sample(sheet, (u + cell % 2) * 0.5, (v + cell // 2) * 0.5)
        a = np.minimum(thick * opacity * 1.9, 0.92) * inside * clear
        up = 0.5 + 0.5 * (ax * sun_view[0] + ay * sun_view[1] + 0.6 * sun_view[2]) / np.sqrt(ax * ax + ay * ay + 0.36)
        ray = np.array((x, y, z)) - view.eye
        through = max(0.0, float(ray @ sun) / np.linalg.norm(ray)) ** 5 * (1 - thick)
        colour = BODY[int(kind)] * (shade + lit * sunlit * (up * 0.75 + through * 1.4)[..., None])
        k = 1 - math.exp(-1.55 * max(0.0, d - light["fogNear"]) / (light["fogFar"] - light["fogNear"]))
        a = a[..., None].astype(np.float32)
        image[where] = image[where] * (1 - a) + (colour * (1 - k) + fog * k).astype(np.float32) * a


def _hash(x, y):
    return np.modf(np.abs(np.sin(x * 127.1 + y * 311.7)) * 43758.5453)[0]


def _noise(x, y):
    i, j = np.floor(x), np.floor(y)
    fx, fy = x - i, y - j
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    top = _hash(i, j) * (1 - fx) + _hash(i + 1, j) * fx
    return top * (1 - fy) + (_hash(i, j + 1) * (1 - fx) + _hash(i + 1, j + 1) * fx) * fy


def flames(image, depth, rows, view, time, strength):
    """effects.ts' flames: a licking tongue near by, a point of light far off"""
    rows = rows[np.argsort(-np.linalg.norm(rows[:, :3] - view.eye, axis=1))].astype(np.float64)
    # a point a pixel or two wide is not cut by a single sample of the head before it
    past = around(depth) if len(rows) else depth
    for x, y, z, tall, seed in rows:
        c = view.to_camera((x, y + tall * 0.5, z))
        d = -c[2]
        if d < 2:
            continue
        pixels = tall / (d * view.pixel)
        far = 1 - float(smoothstep(3.0, 8.0, pixels))
        core = max(tall * 0.26, d * view.pixel * 1.1)
        dim = (0.35 + 1.0 * seed) * (0.55 + 0.45 * float(smoothstep(0.8, 4.0, pixels)))
        reach = max(tall * 2 if far < 0.999 else 0.0, core * 4)
        c = c - c / np.linalg.norm(c) * 1.2 * far
        d = -c[2]
        at = view.card(c, reach)
        if at is None:
            continue
        where, qx, qy = at
        seen = (past if far > 0.5 else depth)[where] > d
        if not seen.any():
            continue
        ax, ay, r = qx * reach / tall, qy * reach / tall, np.sqrt(qx * qx + qy * qy) * reach / core
        t = time * 2.2 + seed * 50
        v = ay + 0.5
        bx = ax + (_noise(np.full_like(v, seed * 9), v * 2.6 - t * 1.7) - 0.5) * 0.42 * smoothstep(0, 1, v)
        lick = v + (_noise(bx * 5 + seed * 7, v * 3 - t * 2.4) - 0.5) * 0.5
        w = 0.27 * np.sqrt(np.clip(v * 5, 0, 1)) * (1 - smoothstep(0.15, 1.0, lick))
        body = (1 - smoothstep(w * 0.35, w + 0.001, np.abs(bx))) * (w > 0.001) * (1 - far)
        flicker = 0.86 + 0.14 * float(_noise(np.float64(t * 3), np.float64(seed * 9)))
        halo = np.maximum(0, 1 - np.sqrt(ax * ax + (ay + 0.12) ** 2) / 1.9) ** 3 * 0.16 * (1 - far)
        glow = np.maximum(0, 1 - r / 4) ** 3 * 0.12 * far
        s = ((qx * qx) * 1.5 + (qy * qy) * 0.7) * (reach / core) ** 2
        heart, edge = np.exp(-s * 2.6) * far, np.exp(-s * 1.1) * far
        heat = smoothstep(0.0, 0.8, body * (1.2 - v * 0.8))[..., None]
        hot = np.array((1.0, 0.22, 0.03)) * (1 - heat) + np.array((1.0, 0.78, 0.34)) * heat
        colour = (hot * body[..., None] * 2.3 + np.array((1.0, 0.42, 0.12)) * (halo + glow * dim)[..., None]
                  + (np.array((1.0, 0.34, 0.07)) * edge[..., None] * 1.5 + np.array((1.0, 0.62, 0.26)) * heart[..., None] * 4.0) * dim)
        seen = seen * float(smoothstep(0.0, 0.5, tall))
        a = np.clip(body * 0.85 + edge * 0.8, 0, 1) * strength * seen
        image[where] = image[where] * (1 - a[..., None]).astype(np.float32) + (colour * flicker * strength * seen[..., None]).astype(np.float32)


def bloom(image):
    """three.js' UnrealBloomPass: five blurs of what is brighter than the threshold, each half the size of the last"""
    strength, radius, threshold = BLOOM
    lum = image @ np.array((0.2126, 0.7152, 0.0722), dtype=np.float32)
    level = halve(np.minimum(image, 60.0) * smoothstep(threshold, threshold + 0.01, lum)[..., None])
    out = np.zeros_like(level)
    if not level.any():
        return image
    for size, factor in zip((6, 10, 14, 18, 22), (1.0, 0.8, 0.6, 0.4, 0.2)):
        k = np.exp(-0.5 * np.arange(size) ** 2 / (size / 3) ** 2)
        k /= k[0] + 2 * k[1:].sum()
        for axis in (0, 1):
            pad = [(0, 0)] * 3
            pad[axis] = (size, size)
            wide, n = np.pad(level, pad, mode="edge"), level.shape[axis]
            at = lambda o: wide[(slice(None),) * axis + (slice(size + o, size + o + n),)]  # noqa: B023, E731
            level = (at(0) * k[0] + sum((at(i) + at(-i)) * k[i] for i in range(1, size))).astype(np.float32)
        out += (enlarge(level, *out.shape[:2]) if level.shape != out.shape else level) * (factor + (1.2 - 2 * factor) * radius)
        level = halve(level)
    return image + enlarge(out, *image.shape[:2]) * strength


# rows are r, g, b of the result; three.js' tonemapping_pars_fragment writes the same matrices by column
TO_2020 = np.array([[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0113], [0.0164, 0.0880, 0.8956]])
FROM_2020 = np.array([[1.6605, -0.5876, -0.0728], [-0.1246, 1.1329, -0.0083], [-0.0182, -0.1006, 1.1187]])
INSET = np.array([[0.856627153315983, 0.0951212405381588, 0.0482516061458583],
                  [0.137318972929847, 0.761241990602591, 0.101439036467562],
                  [0.11189821299995, 0.0767994186031903, 0.811302368396859]])
OUTSET = np.array([[1.1271005818144368, -0.11060664309660323, -0.016493938717834573],
                   [-0.1413297634984383, 1.157823702216272, -0.016493938717834257],
                   [-0.14132976349843826, -0.11060664309660294, 1.2519364065950405]])


def agx(image, exposure=EXPOSURE):
    """Linear light to display values, as three.js' AgXToneMapping and sRGB output do"""
    c = image.reshape(-1, 3) * exposure @ (INSET @ TO_2020).T.astype(np.float32)
    x = np.clip((np.log2(np.maximum(c, 1e-10)) + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x2 = x * x
    x4 = x2 * x2
    x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232
    c = np.maximum(x @ OUTSET.T.astype(np.float32), 0) ** 2.2 @ FROM_2020.T.astype(np.float32)
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055).reshape(image.shape).astype(np.float32)


def grade(c):
    """grade.ts"""
    c = c + (c * c * (3 - 2 * c) - c) * 0.5
    lum = (c @ np.array((0.2126, 0.7152, 0.0722), dtype=np.float32))[..., None]
    c = lum + (c - lum) * (0.72 + 0.5 * smoothstep(0.03, 0.3, lum))
    t = smoothstep(0.15, 0.75, lum)
    c = c + np.array((-0.008, 0.0, 0.016), dtype=np.float32) * (1 - t) + np.array((0.006, 0.002, -0.004), dtype=np.float32) * t
    h, w = c.shape[:2]
    y, x = ((np.arange(h) + 0.5) / h - 0.5)[:, None], ((np.arange(w) + 0.5) / w - 0.5)[None] * 1.05
    q = x * x + y * y
    return np.clip(c * (1 - 0.55 * q * smoothstep(0.25, 0.75, np.sqrt(q)))[..., None].astype(np.float32), 0, 1)


class Finisher:
    def __init__(self, data):
        look = data["look"]["puffs"]
        sheet = data.f32(look["data"]).reshape(look["size"], look["size"])
        self.sheets = [sheet]
        while self.sheets[-1].shape[0] > 16:
            self.sheets.append(halve(self.sheets[-1]))
        self.fov = data["camera"]["fovV"]

    def __call__(self, exr, out, moment, bits=8):
        """moment: light, eye, target, time, puffs, flames"""
        ch = read_exr(exr)
        layer = next(k for k in ch if k.endswith("Combined.R"))[: -len("Combined.R")]
        rgb = lambda name: np.stack([ch[f"{layer}{name}.{c}"] for c in "RGB"], axis=2)  # noqa: E731
        depth = ch[f"{layer}Depth.Z"]
        light = moment["light"]
        view = View(moment["eye"], moment["target"], self.fov, depth.shape[1], depth.shape[0])
        image = haze(rgb("Combined"), ch[f"{layer}Mist.Z"], ch[f"{layer}Combined.A"], depth, rgb("Env"), light, view).astype(np.float32)
        puffs(image, depth, moment["puffs"].reshape(-1, 9), view, light, self.sheets)
        flames(image, depth, moment["flames"].reshape(-1, FLAME), view, moment["time"], max(0.5, light["fires"]))
        picture = grade(agx(bloom(np.maximum(image, 0))))
        write_png(out, picture, bits)
        return picture
