"""Sun, sky, firelight and haze for a light preset exported from the page.

The page's LIGHTS are used as they stand: three.js' sun and Blender's are both
measured in light falling on a surface facing them, and the sky below is
buildSky()'s own formula with its own clouds. The finish (finish.py) does the
rest, so a frame looks as the page does, lit by real bounces and shadows.
"""
import math

import bpy
from mathutils import Vector

from .coords import to_blender
from .finish import FLAME
from .materials import data_image
from .nodes import Graph, Wire

MIST_REACH = 4.0  # fog lengths the mist pass spans; beyond it the haze is all but solid
FIRE_REACH = 420.0  # metres from the eye within which fires light the ground (firelight.ts)
LAMPS = 260  # at most, the nearest


def sun_vector(light):
    """three.js sunDir -> Blender vector pointing toward the sun."""
    return Vector(to_blender(light["sunDir"])).normalized()


class World:
    def __init__(self, scene, data):
        self.scene = scene
        self.drift = data["look"]["clouds"]["drift"]
        self.sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
        self.sun.data.angle = math.radians(0.9)
        self.sun.rotation_mode = "QUATERNION"
        scene.collection.objects.link(self.sun)
        world = bpy.data.worlds.new("World")
        scene.world = world
        world.use_nodes = True
        world.cycles.sampling_method = "MANUAL"
        world.cycles.sample_map_resolution = 256
        self.dials = {}
        self._sky(world.node_tree, data["look"]["clouds"], data)
        world.mist_settings.falloff = "LINEAR"
        layer = scene.view_layers[0]
        layer.use_pass_mist = layer.use_pass_environment = layer.use_pass_z = True
        scene.render.film_transparent = True
        self.fires = []

    def _dial(self, g, name, vector=True):
        n = g.node("ShaderNodeCombineXYZ" if vector else "ShaderNodeValue")
        self.dials[name] = n
        return Wire(g, n.outputs[0], vector)

    def _set(self, name, value):
        n = self.dials[name]
        if n.bl_idname == "ShaderNodeValue":
            n.outputs[0].default_value = value
        else:
            for s, v in zip(n.inputs, value):
                s.default_value = v

    def _sky(self, nt, clouds, data):
        """scene.ts buildSky, without the sun's own disc: the lamp is that"""
        nt.nodes.clear()
        g = Graph(nt)
        top, bottom, fog, sun, lit = (self._dial(g, n) for n in ("top", "bottom", "fog", "sun", "lit"))
        glow, drift = self._dial(g, "glow", False), self._dial(g, "drift", False)
        ray = Wire(g, g.node("ShaderNodeTexCoord").outputs["Generated"], True)
        ray = g.vec(ray.x, ray.z, ray.y * -1.0)
        h = ray.y
        up = g.math("SQRT", g.math("MAXIMUM", h + 0.03, 0.0))
        c = g.mix(bottom, top, g.math("MINIMUM", up * 1.12, 1.0))
        to_sun = g.math("MAXIMUM", g.vmath("DOT_PRODUCT", ray, sun), 0.0)
        power = lambda p: g.math("POWER", to_sun, p)  # noqa: E731
        c = c + lit * ((power(7.0) * 0.10 + power(90.0) * 0.35) * glow)
        bearing = g.math("ARCTAN2", ray.z, ray.x) * (1 / (2 * math.pi)) + drift
        w, tall = clouds["width"], clouds["height"]
        sheet = data_image("clouds", data.f32(clouds["data"]), w, tall)
        cloud = g.image(sheet, g.vec(bearing, g.math("MINIMUM", g.math("MAXIMUM", h, 0.004), 0.996)))[0]
        sunny = lit * (power(3.0) * 0.5 + 0.62) + bottom * 0.28
        shaded = lit * 0.22 + g.mix(bottom, top, 0.35) * 0.5
        c = g.mix(c, g.mix(sunny, shaded, cloud.y * 0.85), cloud.x * g.step(0.015, 0.13, h) * 0.92)
        c = g.mix(fog, c, g.step(0.0, 0.11, h))
        out, bg = g.node("ShaderNodeOutputWorld"), g.node("ShaderNodeBackground")
        # What lights the scene is a little fuller and greyer than the sky the eye and
        # the sea see: haze and pale rock all round fill the shade, as the page's lamps do.
        direct = g.node("ShaderNodeLightPath")
        seen = g.math("MAXIMUM", Wire(g, direct.outputs["Is Camera Ray"]), Wire(g, direct.outputs["Is Glossy Ray"]))
        grey = g.lum(c)
        fill = g.mix(c, g.vec(grey, grey, grey), 0.35) * 1.25
        g.feed(bg.inputs["Color"], g.mix(fill, c, seen))
        nt.links.new(bg.outputs[0], out.inputs["Surface"])

    def set(self, light, time, eye, flames):
        strength = light["sunIntensity"]
        self.sun.rotation_quaternion = (-sun_vector(light)).to_track_quat("-Z", "Y")
        self.sun.data.energy = strength
        self.sun.data.color = light["sunColor"]
        self._set("top", light["skyTop"])
        self._set("bottom", light["skyBottom"])
        self._set("fog", light["fog"])
        d = Vector(light["sunDir"]).normalized()
        self._set("sun", d)
        self._set("lit", [v * light["clouds"] for v in light["sunColor"]])
        self._set("glow", 1 - light["fires"] * 0.94)
        self._set("drift", time * self.drift)
        mist = self.scene.world.mist_settings
        mist.start = light["fogNear"]
        mist.depth = (light["fogFar"] - light["fogNear"]) * MIST_REACH
        self._firelight(light["fires"], time, eye, flames.reshape(-1, FLAME))

    def _spent(self, lamp):
        """A torch is a light in the dark near by, not on the next hill (firelight.ts stops at 15 m)"""
        lamp.use_nodes = True
        g = Graph(lamp.node_tree)
        glow = next(n for n in lamp.node_tree.nodes if n.type == "EMISSION")
        far = Wire(g, g.node("ShaderNodeLightPath").outputs["Ray Length"])
        g.feed(glow.inputs["Strength"], g.step(38.0, 9.0, far))

    def _firelight(self, fires, time, eye, flames):
        """A small lamp at every torch and camp fire near enough to matter"""
        lit = []
        if fires > 0.05:
            e = Vector(eye)
            lit = [f for f in flames.tolist() if (Vector(f[:3]) - e).length < FIRE_REACH][-LAMPS:]  # they come far to near
        while len(self.fires) < len(lit):
            lamp = bpy.data.lights.new(f"Fire{len(self.fires)}", "POINT")
            lamp.color = (1.0, 0.42, 0.13)
            lamp.shadow_soft_size = 0.25
            self._spent(lamp)
            obj = bpy.data.objects.new(lamp.name, lamp)
            self.scene.collection.objects.link(obj)
            self.fires.append(obj)
        flicker = fires * (0.93 + 0.07 * math.sin(time * 9))
        for i, obj in enumerate(self.fires):
            obj.hide_render = i >= len(lit)
            if i < len(lit):
                x, y, z, tall, _ = lit[i]
                obj.location = to_blender((x, y + tall * 0.6, z))
                # a torch goes out by degrees, as effects.ts thins them far off
                fade = min(1.0, (FIRE_REACH - (Vector(lit[i][:3]) - e).length) / 60.0)
                obj.data.energy = (190.0 if tall > 0.8 else 80.0 * min(1.0, tall / 0.62)) * flicker * fade
