"""A few lines of arithmetic over Blender's shader sockets, so a material reads
like the page's GLSL it mirrors."""


class Wire:
    """An output socket (or a constant) that adds, multiplies and splits like a number or a vector."""

    def __init__(self, graph, socket, vector=False):
        self.g, self.socket, self.vector = graph, socket, vector

    def _with(self, op, other, swap=False):
        a, b = (other, self) if swap else (self, other)
        if self.vector or getattr(other, "vector", False) or isinstance(other, tuple):
            return self.g.vmath(op, a, b)
        return self.g.math(op, a, b)

    def __add__(self, o): return self._with("ADD", o)
    def __radd__(self, o): return self._with("ADD", o, True)
    def __sub__(self, o): return self._with("SUBTRACT", o)
    def __rsub__(self, o): return self._with("SUBTRACT", o, True)
    def __mul__(self, o): return self._with("MULTIPLY", o)
    def __rmul__(self, o): return self._with("MULTIPLY", o, True)
    def __truediv__(self, o): return self._with("DIVIDE", o)

    @property
    def x(self): return self.g.split(self)[0]
    @property
    def y(self): return self.g.split(self)[1]
    @property
    def z(self): return self.g.split(self)[2]


class Graph:
    def __init__(self, tree):
        self.nt = tree
        self._parts = {}

    def node(self, kind, **settings):
        n = self.nt.nodes.new(kind)
        for k, v in settings.items():
            setattr(n, k, v)
        return n

    def feed(self, socket, value):
        """Connect a Wire, or set a constant; a number feeds every channel of a vector."""
        if isinstance(value, Wire):
            self.nt.links.new(value.socket, socket)
        elif isinstance(value, tuple) and len(getattr(socket, "default_value", ())) == 4:
            socket.default_value = (*value, 1.0)
        elif not isinstance(value, tuple) and hasattr(socket.default_value, "__len__"):
            socket.default_value = (value,) * len(socket.default_value)
        else:
            socket.default_value = value

    def math(self, op, *args, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for s, a in zip(n.inputs, args):
            self.feed(s, a)
        return Wire(self, n.outputs[0])

    def vmath(self, op, *args):
        n = self.node("ShaderNodeVectorMath", operation=op)
        for s, a in zip(n.inputs, args):
            self.feed(s, a)
        scalar = op in ("DOT_PRODUCT", "LENGTH", "DISTANCE")
        return Wire(self, n.outputs["Value" if scalar else "Vector"], not scalar)

    def split(self, w):
        key = w.socket
        if key not in self._parts:
            n = self.node("ShaderNodeSeparateXYZ")
            self.nt.links.new(w.socket, n.inputs[0])
            self._parts[key] = [Wire(self, o) for o in n.outputs]
        return self._parts[key]

    def vec(self, x, y, z=0.0):
        n = self.node("ShaderNodeCombineXYZ")
        for s, a in zip(n.inputs, (x, y, z)):
            self.feed(s, a)
        return Wire(self, n.outputs[0], True)

    def step(self, lo, hi, x):
        """GLSL's smoothstep; lo may be the greater"""
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.feed(n.inputs["Value"], x)
        self.feed(n.inputs["From Min"], lo)
        self.feed(n.inputs["From Max"], hi)
        return Wire(self, n.outputs["Result"])

    def mix(self, a, b, t):
        """GLSL's mix, for numbers and vectors"""
        if getattr(a, "vector", False) or getattr(b, "vector", False) or isinstance(a, tuple) or isinstance(b, tuple):
            n = self.node("ShaderNodeMix", data_type="VECTOR", clamp_factor=False)
            fac, ia, ib, out = n.inputs[0], n.inputs[4], n.inputs[5], n.outputs[1]
            vector = True
        else:
            n = self.node("ShaderNodeMix", data_type="FLOAT", clamp_factor=False)
            fac, ia, ib, out = n.inputs[0], n.inputs[2], n.inputs[3], n.outputs[0]
            vector = False
        for s, v in ((fac, t), (ia, a), (ib, b)):
            self.feed(s, v)
        return Wire(self, out, vector)

    def lum(self, c):
        return self.vmath("DOT_PRODUCT", c, (0.2126, 0.7152, 0.0722))

    def image(self, image, at, closest=False, clip=False):
        """The image's colour and alpha at a uv"""
        n = self.node("ShaderNodeTexImage", interpolation="Closest" if closest else "Linear", extension="EXTEND" if clip else "REPEAT")
        n.image = image
        self.feed(n.inputs["Vector"], at)
        return Wire(self, n.outputs["Color"], True), Wire(self, n.outputs["Alpha"])

    def attribute(self, name, vector=True):
        n = self.node("ShaderNodeAttribute", attribute_name=name)
        return Wire(self, n.outputs["Vector" if vector else "Fac"], vector)

    def geometry(self):
        """Position and normal in the page's axes (x east, y up, z south)"""
        n = self.node("ShaderNodeNewGeometry")
        p, q = Wire(self, n.outputs["Position"], True), Wire(self, n.outputs["Normal"], True)
        return self.vec(p.x, p.z, p.y * -1.0), self.vec(q.x, q.z, q.y * -1.0)

    def to_blender(self, v):
        return self.vec(v.x, v.z * -1.0, v.y)

    def eye_distance(self):
        n = self.node("ShaderNodeCameraData")
        return Wire(self, n.outputs["View Distance"])


def material(name):
    """(material, graph, principled node, whether it is new): one per name"""
    import bpy

    mat = bpy.data.materials.get(name)
    if mat:
        return mat, None, None, False
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat, Graph(mat.node_tree), mat.node_tree.nodes["Principled BSDF"], True
