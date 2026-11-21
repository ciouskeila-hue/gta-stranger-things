"""gen_props.py - low-poly street props for the Godot town.

    blender --background --python gen_props.py [-- <out_dir>]

Every prop the town places (world3d.json -> objects -> props.Proto) gets one
small hand-built mesh, exported as a GLB for Godot to instance.

Conventions, same as the building kit in lib_building.py
--------------------------------------------------------
* Metres, scene unit scale 1.0.
* Z up in Blender; the glTF exporter converts to Y up (export_yup=True).
* Origin is the centre of the plan footprint, lowest vertex sits at z = 0.
* One mesh object per prop; one material slot per colour, so a prop costs one
  draw call per colour and nothing is textured.

The models are deliberately primitive: boxes, low-segment cylinders, cones and
a faceted sphere. Each one is sized to the box world_builder.gd used to draw in
its place (PROP_SIZE), because that box is the only size the map data carries.
The builder re-measures every GLB and fits it to PROP_SIZE anyway; the `res`
table below is checked here so a modelling mistake shows up as a number in this
script's output instead of as a silently rescaled prop in game.

Deterministic: no randomness anywhere, so re-running produces identical files.
"""

import bpy
import json
import math
import os
import sys
from math import cos, sin, pi, radians

TAU = 2.0 * pi

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_OUT = os.path.abspath(os.path.join(HERE, '..', 'godot', 'assets', 'props'))


# ---------------------------------------------------------------------------
# colour
# ---------------------------------------------------------------------------

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    h = h.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


# name -> (sRGB hex, roughness, metallic)
PALETTE = {
    'Wood':        ('#a9744a', 0.78, 0.0),
    'Wood_Dark':   ('#6f4a2c', 0.80, 0.0),
    'Plywood':     ('#c8a878', 0.82, 0.0),
    'Leaf':        ('#3f5a2e', 0.85, 0.0),
    'Leaf_Dark':   ('#2b4121', 0.88, 0.0),
    'Steel':       ('#8b9195', 0.45, 0.60),
    'Steel_Dark':  ('#4a5054', 0.55, 0.50),
    'Paint_Red':   ('#a3242b', 0.55, 0.0),
    'Paint_Yellow': ('#d9a521', 0.55, 0.0),
    'Paint_Black': ('#1e1e20', 0.55, 0.0),
    'Rust':        ('#8a4a2f', 0.80, 0.20),
    'Stone':       ('#9a9a94', 0.90, 0.0),
    'Canvas_Red':  ('#a8423a', 0.85, 0.0),
    'Canvas_Dark': ('#5c3a24', 0.85, 0.0),
    'Skin':        ('#e0b48c', 0.80, 0.0),
    'Cloth_Blue':  ('#2a4a7a', 0.85, 0.0),
    'Grey':        ('#c9c9c4', 0.85, 0.0),
    'White':       ('#e8e8e2', 0.60, 0.0),
}

_mat_cache = {}


def material(name):
    if name in _mat_cache:
        return _mat_cache[name]
    hexcol, rough, metal = PALETTE[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    col = hex_lin(hexcol)
    bsdf.inputs['Base Color'].default_value = col
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    m.diffuse_color = col
    _mat_cache[name] = m
    return m


# ---------------------------------------------------------------------------
# primitives - each returns (verts, faces), closed solids, outward winding
# ---------------------------------------------------------------------------

def box(sx, sy, sz):
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    v = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
         (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
         (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def cyl(r0, r1, h, segs=12):
    """Cylinder / truncated cone, axis Z, centred on the origin."""
    hz = h * 0.5
    v = []
    for r, z in ((r0, -hz), (r1, hz)):
        for i in range(segs):
            a = TAU * i / segs
            v.append((r * cos(a), r * sin(a), z))
    f = []
    for i in range(segs):
        j = (i + 1) % segs
        f.append((i, j, segs + j, segs + i))
    f.append(tuple(range(segs - 1, -1, -1)))       # bottom, normal -Z
    f.append(tuple(range(segs, 2 * segs)))          # top, normal +Z
    return v, f


def cone(r, h, segs=10):
    hz = h * 0.5
    v = [(0.0, 0.0, hz)]
    for i in range(segs):
        a = TAU * i / segs
        v.append((r * cos(a), r * sin(a), -hz))
    f = [(0, 1 + i, 1 + (i + 1) % segs) for i in range(segs)]
    f.append(tuple(range(segs, 0, -1)))
    return v, f


def sphere(rx, ry, rz, segs=8, rings=4):
    v = [(0.0, 0.0, rz)]
    for r in range(1, rings):
        phi = pi * r / rings
        z, rad = cos(phi), sin(phi)
        for i in range(segs):
            a = TAU * i / segs
            v.append((rx * rad * cos(a), ry * rad * sin(a), rz * z))
    v.append((0.0, 0.0, -rz))
    south = len(v) - 1
    f = [(0, 1 + i, 1 + (i + 1) % segs) for i in range(segs)]
    for r in range(rings - 2):
        b0, b1 = 1 + r * segs, 1 + (r + 1) * segs
        for i in range(segs):
            j = (i + 1) % segs
            f.append((b0 + i, b1 + i, b1 + j, b0 + j))
    last = 1 + (rings - 2) * segs
    for i in range(segs):
        f.append((south, last + (i + 1) % segs, last + i))
    return v, f


def ring(r_in, r_out, h, segs=12):
    """Flat annulus with thickness - a valve hand-wheel."""
    hz = h * 0.5
    v = []
    for z in (-hz, hz):
        for r in (r_out, r_in):
            for i in range(segs):
                a = TAU * i / segs
                v.append((r * cos(a), r * sin(a), z))
    f = []
    for i in range(segs):         # outer wall, normal +radial
        j = (i + 1) % segs
        f.append((i, j, 2 * segs + j, 2 * segs + i))
    for i in range(segs):         # inner wall, normal -radial
        j = (i + 1) % segs
        f.append((segs + i, 3 * segs + i, 3 * segs + j, segs + j))
    for i in range(segs):         # bottom, normal -Z
        j = (i + 1) % segs
        f.append((i, segs + i, segs + j, j))
    for i in range(segs):         # top, normal +Z
        j = (i + 1) % segs
        f.append((2 * segs + i, 2 * segs + j, 3 * segs + j, 3 * segs + i))
    return v, f


def wedge(sx, sy, sz):
    """Ramp: flat at -Y, rises to sz at +Y."""
    hx, hy = sx * 0.5, sy * 0.5
    v = [(-hx, -hy, 0.0), (hx, -hy, 0.0), (hx, hy, 0.0), (-hx, hy, 0.0),
         (-hx, hy, sz), (hx, hy, sz)]
    f = [(0, 3, 2, 1), (3, 4, 5, 2), (0, 1, 5, 4), (0, 4, 3), (1, 2, 5)]
    return v, f


# ---------------------------------------------------------------------------
# transform + mesh assembly
# ---------------------------------------------------------------------------

def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0])


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def signed_volume(verts, faces):
    vol = 0.0
    for fa in faces:
        a = verts[fa[0]]
        for k in range(1, len(fa) - 1):
            vol += _dot(a, _cross(verts[fa[k]], verts[fa[k + 1]])) / 6.0
    return vol


def transform(v, rot=(0.0, 0.0, 0.0), loc=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0)):
    x, y, z = v[0] * scale[0], v[1] * scale[1], v[2] * scale[2]
    rx, ry, rz = rot
    if rx:
        c, s = cos(rx), sin(rx)
        y, z = y * c - z * s, y * s + z * c
    if ry:
        c, s = cos(ry), sin(ry)
        x, z = x * c + z * s, -x * s + z * c
    if rz:
        c, s = cos(rz), sin(rz)
        x, y = x * c - y * s, x * s + y * c
    return (x + loc[0], y + loc[1], z + loc[2])


class Build:
    """Accumulates primitives into one mesh, one material index per colour."""

    def __init__(self):
        self.v = []
        self.f = []
        self.fm = []
        self.fs = []
        self.mats = []

    def _mi(self, name):
        if name not in self.mats:
            self.mats.append(name)
        return self.mats.index(name)

    def add(self, prim, mat, smooth=False, rot=(0.0, 0.0, 0.0),
            loc=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0)):
        verts, faces = prim
        verts = [transform(p, rot, loc, scale) for p in verts]
        if signed_volume(verts, faces) < 0.0:
            faces = [tuple(reversed(fa)) for fa in faces]
        base = len(self.v)
        self.v.extend(verts)
        mi = self._mi(mat)
        for fa in faces:
            self.f.append(tuple(i + base for i in fa))
            self.fm.append(mi)
            self.fs.append(smooth)


# ---------------------------------------------------------------------------
# the props
# ---------------------------------------------------------------------------

def bush(b):
    b.add(sphere(0.72, 0.70, 0.50, 9, 5), 'Leaf', True, loc=(0.0, 0.0, 0.50))
    b.add(sphere(0.42, 0.42, 0.38, 8, 4), 'Leaf_Dark', True, loc=(0.30, 0.10, 0.38))
    b.add(sphere(0.40, 0.40, 0.36, 8, 4), 'Leaf_Dark', True, loc=(-0.30, -0.10, 0.36))


def trashcan(b):
    b.add(cyl(0.38, 0.44, 0.96, 12), 'Steel_Dark', loc=(0.0, 0.0, 0.48))
    b.add(cyl(0.455, 0.455, 0.03, 12), 'Steel_Dark', loc=(0.0, 0.0, 0.55))
    b.add(cyl(0.45, 0.45, 0.05, 12), 'Steel_Dark', loc=(0.0, 0.0, 0.985))
    b.add(cyl(0.45, 0.30, 0.09, 12), 'Steel_Dark', loc=(0.0, 0.0, 1.055))


def _sawhorse(b, locked=False):
    beam = 'Paint_Yellow' if locked else 'Wood'
    frame = 'Paint_Black' if locked else 'Wood_Dark'
    b.add(box(1.90, 0.14, 0.12), beam, loc=(0.0, 0.0, 0.94))
    reach, rise = 0.20, 0.92
    ang = math.atan2(reach, rise)
    length = math.hypot(reach, rise)
    for sx in (-0.80, 0.80):
        for sy in (-1.0, 1.0):
            # +0.012: a box rotated about its own centre puts its foot corner
            # ~10 mm below z = 0, and a prop sunk into the road reads as a bug.
            b.add(box(0.09, 0.09, length), frame, rot=(sy * ang, 0.0, 0.0),
                  loc=(sx, sy * reach * 0.5, rise * 0.5 + 0.012))
    b.add(box(1.60, 0.08, 0.07), frame, loc=(0.0, 0.0, 0.32))
    if locked:
        for sx in (-0.90, 0.90):
            b.add(box(0.10, 0.15, 0.13), 'Paint_Black', loc=(sx, 0.0, 0.94))


def sawhorse(b):
    _sawhorse(b, False)


def sawhorse_locked(b):
    _sawhorse(b, True)


def mailbox(b):
    b.add(box(0.10, 0.10, 0.86), 'Wood_Dark', loc=(0.0, 0.12, 0.43))
    b.add(box(0.50, 0.46, 0.30), 'Steel_Dark', loc=(0.0, 0.0, 0.95))
    b.add(cyl(0.23, 0.23, 0.50, 12), 'Steel_Dark', rot=(0.0, pi * 0.5, 0.0),
          loc=(0.0, 0.0, 1.10))
    b.add(box(0.03, 0.09, 0.14), 'Paint_Red', loc=(0.245, -0.06, 1.02))


def chest(b):
    b.add(box(1.20, 0.80, 0.62), 'Wood', loc=(0.0, 0.0, 0.31))
    b.add(box(1.20, 0.80, 0.16), 'Wood_Dark', loc=(0.0, 0.0, 0.70))
    b.add(box(1.20, 0.56, 0.12), 'Wood_Dark', loc=(0.0, 0.0, 0.84))
    for sx in (-0.45, 0.45):
        b.add(box(0.10, 0.82, 0.62), 'Steel_Dark', loc=(sx, 0.0, 0.31))
        b.add(box(0.10, 0.82, 0.28), 'Steel_Dark', loc=(sx, 0.0, 0.76))
    b.add(box(0.16, 0.06, 0.16), 'Steel', loc=(0.0, -0.41, 0.56))


def toolbox(b):
    b.add(box(0.80, 0.50, 0.30), 'Paint_Red', loc=(0.0, 0.0, 0.15))
    b.add(box(0.82, 0.52, 0.06), 'Paint_Red', loc=(0.0, 0.0, 0.33))
    b.add(box(0.06, 0.05, 0.05), 'Steel', loc=(-0.14, 0.0, 0.375))
    b.add(box(0.06, 0.05, 0.05), 'Steel', loc=(0.14, 0.0, 0.375))
    b.add(box(0.34, 0.05, 0.04), 'Steel', loc=(0.0, 0.0, 0.39))


def bike_ramp(b):
    b.add(wedge(2.40, 1.60, 0.70), 'Plywood')
    # Take-off lip at the low end and a stop bar at the high end. Both sit
    # inside the 0.70 m envelope so the ramp stays exactly the width/depth/
    # height the town's box was, and the placer does not rescale it.
    b.add(box(2.40, 0.10, 0.05), 'Wood_Dark', loc=(0.0, -0.79, 0.025))
    b.add(box(2.40, 0.08, 0.09), 'Wood_Dark', loc=(0.0, 0.76, 0.655))


def will_pipe(b):
    b.add(cyl(0.34, 0.34, 0.07, 12), 'Rust', loc=(0.0, 0.0, 0.035))
    b.add(cyl(0.13, 0.13, 1.65, 10), 'Rust', loc=(0.0, 0.0, 0.895))
    b.add(cyl(0.20, 0.20, 0.16, 10), 'Rust', loc=(0.0, 0.0, 1.38))
    b.add(cyl(0.09, 0.09, 0.70, 8), 'Steel', rot=(0.0, pi * 0.5, 0.0),
          loc=(0.0, 0.0, 1.58))
    b.add(cyl(0.17, 0.10, 0.14, 10), 'Steel', loc=(0.0, 0.0, 1.79))
    b.add(cyl(0.06, 0.06, 0.06, 8), 'Steel', loc=(0.0, 0.0, 1.89))
    b.add(ring(0.18, 0.35, 0.05, 12), 'Paint_Red', loc=(0.0, 0.0, 1.945))


def grave(b):
    b.add(box(0.90, 0.50, 0.12), 'Stone', loc=(0.0, 0.0, 0.06))
    b.add(box(0.70, 0.18, 0.93), 'Stone', loc=(0.0, 0.0, 0.585))
    b.add(cyl(0.35, 0.35, 0.18, 12), 'Stone', rot=(pi * 0.5, 0.0, 0.0),
          loc=(0.0, 0.0, 1.05))
    b.add(box(0.42, 0.03, 0.42), 'Grey', loc=(0.0, -0.10, 0.70))


def crate(b):
    b.add(box(1.02, 1.02, 1.02), 'Wood', loc=(0.0, 0.0, 0.51))
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            b.add(box(0.08, 0.08, 1.10), 'Wood_Dark',
                  loc=(sx * 0.51, sy * 0.51, 0.55))
    for sy in (-0.51, 0.51):
        b.add(box(1.10, 0.08, 0.08), 'Wood_Dark', loc=(0.0, sy, 0.04))
        b.add(box(1.10, 0.08, 0.08), 'Wood_Dark', loc=(0.0, sy, 1.06))


def backpack(b):
    b.add(box(0.48, 0.26, 0.54), 'Canvas_Red', loc=(0.0, 0.0, 0.29))
    b.add(box(0.34, 0.10, 0.28), 'Canvas_Red', loc=(0.0, -0.18, 0.20))
    for sx in (-0.12, 0.12):
        b.add(box(0.06, 0.05, 0.44), 'Canvas_Dark', loc=(sx, 0.155, 0.31))
    b.add(box(0.16, 0.04, 0.05), 'Canvas_Dark', loc=(0.0, 0.14, 0.575))
    b.add(box(0.10, 0.03, 0.06), 'Steel', loc=(0.0, -0.235, 0.25))


def gnome(b):
    b.add(cyl(0.24, 0.15, 0.34, 10), 'Cloth_Blue', loc=(0.0, 0.0, 0.17))
    b.add(sphere(0.15, 0.15, 0.15, 8, 4), 'Skin', True, loc=(0.0, 0.0, 0.42))
    # Beard as a downward cone, not a box: a box across the face reads as a
    # white slab held in front of the head, which is exactly how it rendered.
    b.add(cone(0.12, 0.20, 8), 'Grey', rot=(pi, 0.0, 0.0), loc=(0.0, -0.09, 0.34))
    b.add(cone(0.24, 0.33, 10), 'Paint_Red', loc=(0.0, 0.0, 0.725))


def fridge(b):
    for sx in (-0.42, 0.42):
        for sy in (-0.30, 0.30):
            b.add(box(0.08, 0.08, 0.04), 'Steel_Dark', loc=(sx, sy, 0.02))
    b.add(box(0.96, 0.76, 1.84), 'White', loc=(0.0, 0.0, 0.94))
    b.add(box(0.99, 0.02, 0.02), 'Steel_Dark', loc=(0.0, -0.385, 1.12))
    b.add(box(0.05, 0.05, 0.42), 'Steel', loc=(0.38, -0.41, 0.85))


def tnt_crate(b):
    b.add(box(1.00, 1.00, 1.00), 'Wood', loc=(0.0, 0.0, 0.50))
    b.add(box(1.02, 1.02, 0.30), 'Paint_Red', loc=(0.0, 0.0, 0.50))
    for sy in (-0.515, 0.515):
        b.add(box(0.30, 0.02, 0.10), 'Paint_Black', loc=(0.0, sy, 0.50))


# slug -> (builder, world_builder.gd PROP_SIZE (x, height, z) in metres)
PROPS = {
    'bush':           (bush,            (1.4, 1.0, 1.4)),
    'trashcan':       (trashcan,        (0.9, 1.1, 0.9)),
    'sawhorse':       (sawhorse,        (1.9, 1.0, 0.5)),
    'sawhorse_locked': (sawhorse_locked, (1.9, 1.0, 0.5)),
    'mailbox':        (mailbox,         (0.5, 1.3, 0.5)),
    'chest':          (chest,           (1.2, 0.9, 0.8)),
    'toolbox':        (toolbox,         (0.8, 0.4, 0.5)),
    'bike_ramp':      (bike_ramp,       (2.4, 0.7, 1.6)),
    'will_pipe':      (will_pipe,       (0.7, 2.0, 0.7)),
    'grave':          (grave,           (0.9, 1.4, 0.5)),
    'crate':          (crate,           (1.1, 1.1, 1.1)),
    'backpack':       (backpack,        (0.5, 0.6, 0.4)),
    'gnome':          (gnome,           (0.5, 0.9, 0.5)),
    'fridge':         (fridge,          (1.0, 1.9, 0.8)),
    'tnt_crate':      (tnt_crate,       (1.0, 1.0, 1.0)),
}


# ---------------------------------------------------------------------------
# build + export
# ---------------------------------------------------------------------------

def make_object(slug, b):
    # Enforce the kit convention rather than trusting each model to have been
    # drawn around it: origin at the centre of the plan footprint, lowest
    # vertex at z = 0. The shift is returned so the report can show how far a
    # model had to move — a large one means the model is lopsided, not that the
    # convention is wrong.
    mn = [min(p[i] for p in b.v) for i in range(3)]
    mx = [max(p[i] for p in b.v) for i in range(3)]
    off = (-(mn[0] + mx[0]) * 0.5, -(mn[1] + mx[1]) * 0.5, -mn[2])
    if any(abs(o) > 1e-9 for o in off):
        b.v = [(p[0] + off[0], p[1] + off[1], p[2] + off[2]) for p in b.v]

    me = bpy.data.meshes.new(slug)
    me.from_pydata(b.v, [], b.f)
    me.update()
    for name in b.mats:
        me.materials.append(material(name))
    for i, poly in enumerate(me.polygons):
        poly.material_index = b.fm[i]
        poly.use_smooth = b.fs[i]
    if me.validate(verbose=False):
        print('  WARN %s: mesh.validate() repaired geometry' % slug)
    me.update()
    ob = bpy.data.objects.new(slug, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob, off


def export(ob, path):
    # scene.objects, not view_layer.objects: a view-layer collection keeps a
    # stale None slot after bpy.data.objects.remove(), and select_set() on it
    # aborts the whole run one prop in.
    for other in bpy.context.scene.objects:
        other.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True,
        export_apply=True, export_yup=True,
        export_cameras=False, export_lights=False, export_materials='EXPORT')
    bpy.context.view_layer.update()


def bounds(ob):
    me = ob.data
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for v in me.vertices:
        for i in range(3):
            mn[i] = min(mn[i], v.co[i])
            mx[i] = max(mx[i], v.co[i])
    return mn, mx


def main():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []
    out_dir = argv[0] if argv else DEFAULT_OUT
    os.makedirs(out_dir, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)

    report = []
    bad = 0
    for slug in sorted(PROPS.keys()):
        fn, want = PROPS[slug]
        b = Build()
        fn(b)
        ob, off = make_object(slug, b)
        mn, mx = bounds(ob)
        dims = (mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2])
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        path = os.path.join(out_dir, slug + '.glb')
        export(ob, path)

        # Dimensions are checked against the box this prop replaces. 12% is the
        # tolerance: the Godot side re-fits each GLB to want[] anyway, so a
        # larger error is a modelling mistake, not a placement problem.
        dev = max(abs(dims[0] - want[0]) / want[0],
                  abs(dims[1] - want[2]) / want[2],
                  abs(dims[2] - want[1]) / want[1])
        planar = (abs((mn[0] + mx[0]) * 0.5), abs((mn[1] + mx[1]) * 0.5))
        flags = []
        if max(abs(o) for o in off) > 0.02:
            flags.append('RECENTRED=%.3f' % max(abs(o) for o in off))
        if dev > 0.12:
            flags.append('DIMS_OFF')
            bad += 1
        if mn[2] < -0.005 or mn[2] > 0.02:
            flags.append('BASE_Z=%.3f' % mn[2])
            bad += 1
        if max(planar) > 0.03:
            flags.append('OFF_CENTRE=%.3f' % max(planar))
            bad += 1
        if tris > 1500:
            flags.append('OVER_BUDGET')
            bad += 1

        entry = {
            'slug': slug,
            'file': path,
            'verts': len(ob.data.vertices),
            'tris': tris,
            'materials': [m.name for m in ob.data.materials],
            'dims': [round(d, 3) for d in dims],
            'want': [want[0], want[2], want[1]],
            'dev': round(dev, 3),
            'recentre': [round(o, 3) for o in off],
            'flags': flags,
        }
        report.append(entry)
        print('%-16s tris=%4d  dims=%.2f x %.2f x %.2f  want=%.2f x %.2f x %.2f  '
              'dev=%4.1f%%  mats=%s %s' % (
                  slug, tris, dims[0], dims[1], dims[2],
                  want[0], want[2], want[1], dev * 100.0,
                  ','.join(entry['materials']), ' '.join(flags)))

        mesh = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.meshes.remove(mesh)

    with open(os.path.join(out_dir, 'props_report.json'), 'w', encoding='utf-8') as f:
        json.dump({'props': report}, f, indent=1)
    print('')
    print('%d props written to %s' % (len(report), out_dir))
    print('total tris: %d' % sum(e['tris'] for e in report))
    if bad:
        print('PROBLEMS: %d checks failed' % bad)
        raise SystemExit(1)


if __name__ == '__main__':
    main()
