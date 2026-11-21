"""
gen_landmarks.py - four landmark buildings for the Hawkins Godot town.

    blender --background --python gen_landmarks.py -- [--render] [--models a,b]

Models (all metres, origin at footprint centre, lowest vertex Z=0, Z up):

    public_library          16.00 x 14.00 m, ~9.6 m tall
    public_school_wing      45.00 x 14.00 m, ~9.0 m at the entrance block
    industrial_water_tower   6.00 x  6.00 m footprint, ~22.2 m tall
    industrial_gas_station  14.00 x 10.00 m, ~5.0 m tall

Each model is written as ONE mesh object carrying multiple material slots, then
exported on its own to godot/assets/buildings/<name>.glb with
use_selection / export_apply / export_yup.

Footprint discipline: the widest element of each design defines the footprint
(the library cornice, the school parapet coping, the gas-station canopy fascia,
the water-tower platform ring), and every other part is kept inside it. That is
why the constants below are "body" sizes deliberately smaller than the declared
footprint.

Why the geometry is built as explicit vertices instead of with booleans: the
arched windows and classroom bays are openings, and a boolean leaves torn
topology at export. `wall_fill()` subtracts rectangles in wall-local coordinates
and emits solid wall blocks; `arch_spandrel()` fills the head of an arched
opening with a strip of solid segments whose lower edge follows the arc. The
result is genuinely open with no boolean seams.

Materials are plain Principled values, no procedural noise: glTF carries base
colour / metallic / roughness and drops node detail, so what is set here is what
the GLB actually contains.

Verify pass: every GLB is re-imported into an empty scene and measured, and the
POSITION accessor min/max is read straight out of the GLB JSON chunk, so the
reported numbers are the ones actually stored in the file.
"""

import bpy
import bmesh
import json
import math
import os
import struct
import sys

from mathutils import Vector

OUT_DIR = r"C:\Users\pc\gta-web\godot\assets\buildings"
PREVIEW_DIR = r"C:\Users\pc\gta-web\blender\preview"

MAT_DEFS = {
    # name                 hex        rough  metal  alpha
    'Brick_WarmRed':     ('#9B4A33', 0.86, 0.00, 1.00),
    'Brick_Pale':        ('#CBBDA6', 0.88, 0.00, 1.00),
    'Stone_Trim':        ('#D3C8B2', 0.72, 0.00, 1.00),
    'Glass_Window':      ('#2A3B44', 0.10, 0.25, 1.00),
    'Steel_Galvanised':  ('#A9AEB1', 0.40, 0.80, 1.00),
    'Concrete':          ('#B4B1A7', 0.90, 0.00, 1.00),
    'Stucco_White':      ('#E7E2D6', 0.80, 0.00, 1.00),
    'Roof_Membrane':     ('#5A5E60', 0.85, 0.00, 1.00),
    'Door_Dark':         ('#33383A', 0.55, 0.35, 1.00),
    # gas-station forecourt palette: the canopy fascia and the pump accents
    # are the only saturated colour in the model, and that is what stops the
    # canopy reading as a plain grey table.
    'Brand_Red':         ('#B0262C', 0.45, 0.00, 1.00),
    'Brand_White':       ('#F2EEE4', 0.50, 0.00, 1.00),
    'Glass_Light':       ('#9FB8C0', 0.05, 0.00, 0.42),
    'Light_Panel':       ('#FFF2D2', 0.50, 0.00, 1.00),
}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(h, a=1.0):
    h = h.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), a)


def make_material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    hexcol, rough, metal, alpha = MAT_DEFS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    col = hex_to_rgba(hexcol, alpha)
    bsdf.inputs['Base Color'].default_value = col
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if 'Alpha' in bsdf.inputs:
        bsdf.inputs['Alpha'].default_value = alpha
    if alpha < 1.0:
        mat.blend_method = 'BLEND'
    if name == 'Light_Panel':
        bsdf.inputs['Emission Color'].default_value = hex_to_rgba('#FFE9C0')
        bsdf.inputs['Emission Strength'].default_value = 6.0
    mat.diffuse_color = col
    mat.roughness = rough
    mat.metallic = metal
    return mat


BOX_FACES = [
    (0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
    (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
]


# ---------------------------------------------------------------------------
# mesh accumulator - one (verts, faces) bucket per material, joined at build()
# ---------------------------------------------------------------------------
class Model:
    def __init__(self, name):
        self.name = name
        self.groups = {}
        self.order = []

    def _g(self, mat):
        if mat not in self.groups:
            self.groups[mat] = ([], [])
            self.order.append(mat)
        return self.groups[mat]

    def add_solid(self, verts, faces, mat):
        v, f = self._g(mat)
        base = len(v)
        v.extend(tuple(p) for p in verts)
        for fc in faces:
            f.append(tuple(base + i for i in fc))

    def box(self, x0, y0, z0, x1, y1, z1, mat):
        if x1 < x0:
            x0, x1 = x1, x0
        if y1 < y0:
            y0, y1 = y1, y0
        if z1 < z0:
            z0, z1 = z1, z0
        if x1 - x0 < 1e-5 or y1 - y0 < 1e-5 or z1 - z0 < 1e-5:
            return
        verts = [
            (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
            (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
        ]
        self.add_solid(verts, BOX_FACES, mat)

    def prism(self, prof, axis, a0, a1, mat, caps=True):
        """Extrude a 2D profile along one axis.
        axis 'z': prof points are (x, y); 'y': (x, z); 'x': (y, z)."""
        n = len(prof)

        def P(u, v, a):
            if axis == 'z':
                return (u, v, a)
            if axis == 'y':
                return (u, a, v)
            return (a, u, v)

        verts = [P(u, v, a) for a in (a0, a1) for (u, v) in prof]
        faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        if caps:
            faces.append(tuple(range(n)))
            faces.append(tuple(range(n, 2 * n)))
        self.add_solid(verts, faces, mat)

    def cyl(self, cx, cy, z0, z1, r0, r1, seg, mat, caps=True):
        verts = []
        for i in range(seg):
            a = 2.0 * math.pi * i / seg
            verts.append((cx + r0 * math.cos(a), cy + r0 * math.sin(a), z0))
        if r1 <= 1e-6:
            apex = len(verts)
            verts.append((cx, cy, z1))
            faces = [(i, (i + 1) % seg, apex) for i in range(seg)]
            if caps:
                faces.append(tuple(range(seg)))
            self.add_solid(verts, faces, mat)
            return
        for i in range(seg):
            a = 2.0 * math.pi * i / seg
            verts.append((cx + r1 * math.cos(a), cy + r1 * math.sin(a), z1))
        faces = []
        for i in range(seg):
            j = (i + 1) % seg
            faces.append((i, j, seg + j, seg + i))
        if caps:
            faces.append(tuple(range(seg)))
            faces.append(tuple(range(seg, 2 * seg)))
        self.add_solid(verts, faces, mat)

    def annulus(self, cx, cy, z0, z1, rin, rout, seg, mat):
        verts = []
        for i in range(seg):
            a = 2.0 * math.pi * i / seg
            ca, sa = math.cos(a), math.sin(a)
            verts.append((cx + rin * ca, cy + rin * sa, z0))
            verts.append((cx + rout * ca, cy + rout * sa, z0))
            verts.append((cx + rin * ca, cy + rin * sa, z1))
            verts.append((cx + rout * ca, cy + rout * sa, z1))
        faces = []
        for i in range(seg):
            j = (i + 1) % seg
            bi, bj = 4 * i, 4 * j
            faces.append((bi + 1, bj + 1, bj + 3, bi + 3))
            faces.append((bi + 0, bi + 2, bj + 2, bj + 0))
            faces.append((bi + 1, bi + 3, bj + 3, bj + 1))
            faces.append((bi + 0, bj + 0, bj + 2, bi + 2))
        self.add_solid(verts, faces, mat)

    def beam(self, p0, p1, w, h, mat):
        """Rectangular-section member between two points: tower legs,
        bracing, ladder rails, rungs, hoses."""
        p0 = Vector(p0)
        p1 = Vector(p1)
        d = p1 - p0
        if d.length < 1e-6:
            return
        d.normalize()
        up = Vector((0.0, 0.0, 1.0))
        if abs(d.dot(up)) > 0.985:
            up = Vector((1.0, 0.0, 0.0))
        u = d.cross(up).normalized()
        v = u.cross(d).normalized()
        verts = []
        for base in (p0, p1):
            for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                verts.append(tuple(base + u * (su * w / 2.0) + v * (sv * h / 2.0)))
        self.add_solid(verts, BOX_FACES, mat)

    def build(self):
        objs = []
        for mat_name in self.order:
            verts, faces = self.groups[mat_name]
            if not faces:
                continue
            me = bpy.data.meshes.new('%s_%s' % (self.name, mat_name))
            me.from_pydata(verts, [], faces)
            me.validate(verbose=False)
            me.update()
            ob = bpy.data.objects.new('%s_%s' % (self.name, mat_name), me)
            ob.data.materials.append(make_material(mat_name))
            bpy.context.scene.collection.objects.link(ob)
            objs.append(ob)

        bpy.ops.object.select_all(action='DESELECT')
        for ob in objs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active
        ob.name = self.name
        ob.data.name = self.name

        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(ob.data)
        bm.free()
        ob.data.update()
        for p in ob.data.polygons:
            p.use_smooth = False
        return ob


# ---------------------------------------------------------------------------
# wall helpers
# ---------------------------------------------------------------------------
def wall_fill(openings, u0, u1, z0, z1):
    """Solid rectangles covering [u0,u1] x [z0,z1] minus the openings.

    Openings are (ua, ub, za, zb). They may be side by side along the wall OR
    stacked at the same position with different heights (a window above a
    window), so the wall is decomposed as a grid: split the axis at every
    opening edge, then in each column subtract the openings that span it.
    A simple left-to-right sweep breaks when openings overlap in the axis,
    which is exactly the two-storey side-elevation case.
    """
    ops = []
    for oa, ob, za, zb in openings:
        oa, ob = max(oa, u0), min(ob, u1)
        za, zb = max(za, z0), min(zb, z1)
        if ob > oa and zb > za:
            ops.append((oa, ob, za, zb))

    cuts = {u0, u1}
    for oa, ob, _, _ in ops:
        cuts.add(oa)
        cuts.add(ob)
    cuts = sorted(cuts)

    rects = []
    for i in range(len(cuts) - 1):
        ua, ub = cuts[i], cuts[i + 1]
        if ub - ua < 1e-6:
            continue
        # openings that cover this whole column, as z intervals
        spans = sorted((za, zb) for oa, ob, za, zb in ops
                       if oa <= ua + 1e-9 and ob >= ub - 1e-9)
        cur = z0
        for za, zb in spans:
            if za > cur:
                rects.append((ua, ub, cur, za))
            cur = max(cur, zb)
        if cur < z1:
            rects.append((ua, ub, cur, z1))
    return rects


def wall_along_x(m, x0, x1, y0, y1, z0, z1, openings, mat):
    """Wall whose face spans X, thickness in Y."""
    for ua, ub, za, zb in wall_fill(openings, x0, x1, z0, z1):
        m.box(ua, y0, za, ub, y1, zb, mat)


def wall_along_y(m, x0, x1, y0, y1, z0, z1, openings, mat):
    """Wall whose face spans Y, thickness in X."""
    for ua, ub, za, zb in wall_fill(openings, y0, y1, z0, z1):
        m.box(x0, ua, za, x1, ub, zb, mat)


# 5 x 7 block alphabet for signage.  Drawn as horizontal runs of boxes so a
# word costs a few dozen quads instead of one box per pixel cell.
GLYPHS = {
    'A': ('01110', '10001', '10001', '11111', '10001', '10001', '10001'),
    'B': ('11110', '10001', '10001', '11110', '10001', '10001', '11110'),
    'C': ('01110', '10001', '10000', '10000', '10000', '10001', '01110'),
    'D': ('11110', '10001', '10001', '10001', '10001', '10001', '11110'),
    'E': ('11111', '10000', '10000', '11110', '10000', '10000', '11111'),
    'F': ('11111', '10000', '10000', '11110', '10000', '10000', '10000'),
    'G': ('01110', '10001', '10000', '10111', '10001', '10001', '01111'),
    'H': ('10001', '10001', '10001', '11111', '10001', '10001', '10001'),
    'I': ('11111', '00100', '00100', '00100', '00100', '00100', '11111'),
    'J': ('00111', '00010', '00010', '00010', '00010', '10010', '01100'),
    'K': ('10001', '10010', '10100', '11000', '10100', '10010', '10001'),
    'L': ('10000', '10000', '10000', '10000', '10000', '10000', '11111'),
    'M': ('10001', '11011', '10101', '10101', '10001', '10001', '10001'),
    'N': ('10001', '11001', '10101', '10101', '10011', '10001', '10001'),
    'O': ('01110', '10001', '10001', '10001', '10001', '10001', '01110'),
    'P': ('11110', '10001', '10001', '11110', '10000', '10000', '10000'),
    'R': ('11110', '10001', '10001', '11110', '10100', '10010', '10001'),
    'S': ('01111', '10000', '10000', '01110', '00001', '00001', '11110'),
    'T': ('11111', '00100', '00100', '00100', '00100', '00100', '00100'),
    'U': ('10001', '10001', '10001', '10001', '10001', '10001', '01110'),
    'W': ('10001', '10001', '10001', '10101', '10101', '11011', '10001'),
    ' ': ('00000', '00000', '00000', '00000', '00000', '00000', '00000'),
}


def sign_text(m, text, cx, z_bottom, y0, y1, cell=0.09, mat='Brand_White'):
    """Block letters on a plane facing -Y, extruded from y0 to y1."""
    n = len(text)
    span = (n * 5 + (n - 1)) * cell
    x = cx - span / 2.0
    for ch in text.upper():
        rows = GLYPHS.get(ch)
        if rows is None:
            x += 6 * cell
            continue
        for r, row in enumerate(rows):
            z = z_bottom + (6 - r) * cell
            i = 0
            while i < 5:
                if row[i] == '1':
                    j = i
                    while j + 1 < 5 and row[j + 1] == '1':
                        j += 1
                    m.box(x + i * cell, y0, z,
                          x + (j + 1) * cell, y1, z + cell, mat)
                    i = j + 1
                else:
                    i += 1
        x += 6 * cell


def arch_spandrel(m, xa, xb, y0, y1, z_spring, z_top, seg, mat):
    """Solid fill above an arched opening: rectangle [xa,xb] x [z_spring,z_top]
    minus the semicircle springing at z_spring, built as a strip of trapezoid
    segments whose lower edge follows the arc."""
    cx = (xa + xb) / 2.0
    r = (xb - xa) / 2.0
    pts = []
    for i in range(seg + 1):
        t = math.pi - math.pi * i / seg
        pts.append((cx + r * math.cos(t), z_spring + r * math.sin(t)))
    for i in range(seg):
        x0, z0 = pts[i]
        x1, z1 = pts[i + 1]
        m.prism([(x0, z0), (x1, z1), (x1, z_top), (x0, z_top)], 'y', y0, y1, mat)


def arch_band(m, xa, xb, y_front, y_back, z_spring, seg, mat, band=0.17):
    """Projecting stone arch surround: a band from radius r to r+band, proud
    of the wall face."""
    cx = (xa + xb) / 2.0
    r = (xb - xa) / 2.0
    for i in range(seg):
        t0 = math.pi - math.pi * i / seg
        t1 = math.pi - math.pi * (i + 1) / seg
        ci, si = math.cos(t0), math.sin(t0)
        cj, sj = math.cos(t1), math.sin(t1)
        prof = [
            (cx + r * ci, z_spring + r * si),
            (cx + r * cj, z_spring + r * sj),
            (cx + (r + band) * cj, z_spring + (r + band) * sj),
            (cx + (r + band) * ci, z_spring + (r + band) * si),
        ]
        m.prism(prof, 'y', y_front, y_back, mat)


def arch_glass(m, xa, xb, y_face, z_sill, z_spring, seg, mat='Glass_Window'):
    """Recessed glazing for an arched opening: rectangle below the spring, then
    a semicircular panel above it."""
    m.box(xa, y_face - 0.02, z_sill, xb, y_face + 0.02, z_spring, mat)
    cx = (xa + xb) / 2.0
    r = (xb - xa) / 2.0
    prof = [(xa, z_spring)]
    for i in range(seg + 1):
        t = math.pi - math.pi * i / seg
        prof.append((cx + r * math.cos(t), z_spring + r * math.sin(t)))
    prof.append((xb, z_spring))
    m.prism(prof, 'y', y_face - 0.02, y_face + 0.02, mat)


def rect_window_x(m, xa, xb, y_face, depth, z_sill, z_head,
                  mat_frame='Stone_Trim', mullions=1, transom=None,
                  sill_proud=0.10):
    """Recessed rectangular window in a wall whose face spans X (faces +-Y).
    The wall opening itself comes from wall_fill; this adds glass, frame,
    mullions, transom and a projecting sill."""
    m.box(xa + 0.06, y_face + depth, z_sill + 0.06, xb - 0.06,
          y_face + depth + 0.04, z_head - 0.06, 'Glass_Window')
    m.box(xa, y_face, z_sill, xa + 0.07, y_face + depth, z_head, mat_frame)
    m.box(xb - 0.07, y_face, z_sill, xb, y_face + depth, z_head, mat_frame)
    m.box(xa, y_face, z_head - 0.07, xb, y_face + depth, z_head, mat_frame)
    m.box(xa, y_face, z_sill, xb, y_face + depth, z_sill + 0.07, mat_frame)
    for i in range(1, mullions + 1):
        mx = xa + (xb - xa) * i / (mullions + 1)
        m.box(mx - 0.03, y_face, z_sill + 0.07, mx + 0.03, y_face + depth,
              z_head - 0.07, mat_frame)
    if transom is not None:
        m.box(xa + 0.07, y_face, transom - 0.035, xb - 0.07, y_face + depth,
              transom + 0.035, mat_frame)
    m.box(xa - 0.04, y_face - sill_proud, z_sill - 0.09, xb + 0.04,
          y_face + 0.05, z_sill, mat_frame)


def rect_window_y(m, ya, yb, x_face, inward, depth, z_sill, z_head,
                  mat_frame='Stone_Trim', mullions=1, transom=None,
                  sill_proud=0.10):
    """Recessed rectangular window in a wall whose face spans Y (faces +-X).
    `inward` is +1 or -1 and points into the wall."""
    g0 = x_face + inward * 0.12
    g1 = x_face + inward * 0.16
    m.box(g0, ya + 0.06, z_sill + 0.06, g1, yb - 0.06, z_head - 0.06, 'Glass_Window')
    f0 = x_face
    f1 = x_face + inward * 0.12
    m.box(f0, ya, z_sill, f1, ya + 0.07, z_head, mat_frame)
    m.box(f0, yb - 0.07, z_sill, f1, yb, z_head, mat_frame)
    m.box(f0, ya, z_head - 0.07, f1, yb, z_head, mat_frame)
    m.box(f0, ya, z_sill, f1, yb, z_sill + 0.07, mat_frame)
    for i in range(1, mullions + 1):
        my = ya + (yb - ya) * i / (mullions + 1)
        m.box(f0, my - 0.03, z_sill + 0.07, f1, my + 0.03, z_head - 0.07, mat_frame)
    if transom is not None:
        m.box(f0, ya + 0.07, transom - 0.035, f1, yb - 0.07, transom + 0.035, mat_frame)
    m.box(x_face - inward * sill_proud, ya - 0.04, z_sill - 0.09,
          x_face + 0.05, yb + 0.04, z_sill, mat_frame)


# ---------------------------------------------------------------------------
# 1. public library - 16 x 14 m, two storeys, warm red brick
#
# The cornice sets the footprint on three sides (+-8.00 in X, back +7.00); the
# entrance steps reach y = -7.00. Everything else is inset from that.
# ---------------------------------------------------------------------------
def build_library():
    m = Model('public_library')

    XB = 7.72                 # body wall outer face
    XC = 8.00                 # cornice -> 16.00 overall
    YF = -4.18                # front wall outer face
    YB = 6.75                 # back wall outer face
    YCR = 7.00                # cornice back
    WALL = 0.36
    ZG = 4.60                 # ground-storey wall head
    ZSC = 4.90                # string course top
    ZT = 8.80                 # wall head
    ZB1 = ZT + 0.12
    ZC = ZT + 0.32            # cornice top 9.12

    # ---- plinth ----------------------------------------------------------
    m.box(-XB - 0.08, YF - 0.10, 0.0, XB + 0.08, YB + 0.10, 0.55, 'Stone_Trim')

    # ---- ground storey: four arched windows + central door ---------------
    win_cx = [-6.05, -3.85, 3.85, 6.05]
    r_arch = 0.80             # 1.60 m wide arches
    win_w = 2.0 * r_arch
    z_sill, z_spring = 1.10, 3.15

    door_x = 1.15
    door_za, door_zb = 0.92, 3.55

    ops = [(cx - r_arch, cx + r_arch, z_sill, ZG) for cx in win_cx]
    ops.append((-door_x, door_x, door_za, door_zb))
    wall_along_x(m, -XB, XB, YF, YF + WALL, 0.0, ZG, ops, 'Brick_WarmRed')

    for cx in win_cx:
        xa, xb = cx - r_arch, cx + r_arch
        arch_spandrel(m, xa, xb, YF, YF + WALL, z_spring, ZG, 10, 'Brick_WarmRed')
        arch_band(m, xa, xb, YF - 0.09, YF + 0.04, z_spring, 10, 'Stone_Trim')
        # keystone at the crown
        m.box(cx - 0.16, YF - 0.12, z_spring + r_arch - 0.10,
              cx + 0.16, YF + 0.03, z_spring + r_arch + 0.32, 'Stone_Trim')
        arch_glass(m, xa, xb, YF + 0.25, z_sill, z_spring, 9)
        # centre mullion, springing transom, sill
        m.box(cx - 0.035, YF + 0.19, z_sill, cx + 0.035, YF + 0.29,
              z_spring + r_arch - 0.08, 'Stone_Trim')
        m.box(xa + 0.05, YF + 0.19, z_spring - 0.04, xb - 0.05, YF + 0.29,
              z_spring + 0.04, 'Stone_Trim')
        m.box(xa - 0.05, YF - 0.11, z_sill - 0.10, xb + 0.05, YF + 0.06,
              z_sill, 'Stone_Trim')

    # ---- entrance --------------------------------------------------------
    # stone surround: two jambs, a head, a threshold. Nothing spans the opening.
    m.box(-door_x - 0.18, YF - 0.10, door_zb, door_x + 0.18, YF + 0.05,
          door_zb + 0.22, 'Stone_Trim')
    m.box(-door_x - 0.18, YF - 0.10, door_za, -door_x, YF + 0.05,
          door_zb, 'Stone_Trim')
    m.box(door_x, YF - 0.10, door_za, door_x + 0.18, YF + 0.05,
          door_zb, 'Stone_Trim')
    m.box(-door_x - 0.18, YF - 0.13, door_za - 0.13, door_x + 0.18, YF + 0.05,
          door_za, 'Stone_Trim')
    # two dark leaves, recessed, each with a glazed panel
    for s in (-1, 1):
        m.box(s * 0.04, YF + 0.24, door_za, s * (door_x - 0.06), YF + 0.30,
              door_zb - 0.10, 'Door_Dark')
        m.box(s * 0.06, YF + 0.22, door_za + 0.22, s * (door_x - 0.20), YF + 0.25,
              door_zb - 0.28, 'Glass_Window')
    m.box(-0.04, YF + 0.22, door_za, 0.04, YF + 0.31, door_zb - 0.10, 'Stone_Trim')

    # landing + stone steps, six risers, front edge exactly y = -7.00
    landing_top = 0.90
    y_land = -5.20
    m.box(-2.80, y_land, 0.0, 2.80, YF, landing_top, 'Stone_Trim')
    nstep = 5
    run = (y_land + 7.00) / nstep
    riser = landing_top / 6.0
    for k in range(1, nstep + 1):
        zt = landing_top - k * riser
        yb = y_land - k * run
        m.box(-2.80, yb, 0.0, 2.80, y_land - (k - 1) * run, zt, 'Stone_Trim')
        # nosing on each tread, set proud of the riser plane so it does not
        # create a coplanar duplicate face (which renders as a black band)
        yn = yb - 0.005 if k < nstep else yb
        m.box(-2.80, yn, zt - 0.045, 2.80, yb + 0.07, zt + 0.012, 'Stone_Trim')

    # ---- two square columns: plinth / shaft / capital / abacus -----------
    for sx in (-1.42, 1.42):
        m.box(sx - 0.40, -5.08, landing_top, sx + 0.40, -4.34,
              landing_top + 0.20, 'Stone_Trim')
        m.box(sx - 0.31, -5.00, landing_top + 0.20, sx + 0.31, -4.42,
              4.42, 'Stone_Trim')
        m.box(sx - 0.37, -5.06, 4.42, sx + 0.37, -4.36, 4.60, 'Stone_Trim')
        m.box(sx - 0.43, -5.12, 4.60, sx + 0.43, -4.30, 4.74, 'Stone_Trim')

    # entablature over the columns: architrave, frieze, then a cornice that
    # overhangs the columns rather than the columns overhanging the entablature
    m.box(-2.02, -5.14, 4.74, 2.02, -4.10, 4.92, 'Stone_Trim')
    m.box(-1.98, -5.10, 4.92, 1.98, -4.14, 5.26, 'Stone_Trim')
    m.box(-2.22, -5.32, 5.26, 2.22, -3.92, 5.40, 'Stone_Trim')
    # porch soffit, tying the entablature back to the wall
    m.box(-2.02, -5.14, 4.66, 2.02, -4.06, 4.74, 'Stone_Trim')

    # ---- string course between the storeys -------------------------------
    m.box(-XB - 0.09, YF - 0.09, ZG, XB + 0.09, YB + 0.09, ZSC, 'Stone_Trim')

    # ---- upper storey ----------------------------------------------------
    up_cx = [-6.15, -3.10, 0.0, 3.10, 6.15]
    up_w, up_sill, up_head = 1.45, 5.95, 7.55
    up_ops = [(cx - up_w / 2, cx + up_w / 2, up_sill, up_head) for cx in up_cx]
    wall_along_x(m, -XB, XB, YF, YF + WALL, ZSC, ZT, up_ops, 'Brick_WarmRed')
    for cx in up_cx:
        xa, xb = cx - up_w / 2, cx + up_w / 2
        rect_window_x(m, xa, xb, YF, WALL, up_sill, up_head,
                      mullions=1, transom=6.75, sill_proud=0.10)
        # projecting stone lintel
        m.box(xa - 0.10, YF - 0.12, up_head, xb + 0.10, YF + 0.05,
              up_head + 0.15, 'Stone_Trim')

    # ---- side and back walls ---------------------------------------------
    # side walls are cut with real openings; the windows sit in those holes
    side_ops = []
    for wy in (-1.30, 2.30):
        side_ops.append((wy - 0.62, wy + 0.62, 1.25, 3.05))
        side_ops.append((wy - 0.55, wy + 0.55, 5.95, 7.60))
    wall_along_y(m, -XB, -XB + WALL, YF + WALL, YB, 0.0, ZT, side_ops, 'Brick_WarmRed')
    wall_along_y(m, XB - WALL, XB, YF + WALL, YB, 0.0, ZT, side_ops, 'Brick_WarmRed')
    m.box(-XB + WALL, YB - WALL, 0.0, XB - WALL, YB, ZT, 'Brick_WarmRed')

    # side elevations: two bays per elevation on both storeys
    for ox, inward in ((-XB, 1.0), (XB, -1.0)):
        for wy in (-1.30, 2.30):
            rect_window_y(m, wy - 0.62, wy + 0.62, ox, inward, WALL,
                          1.25, 3.05, mullions=1, transom=2.60)
            rect_window_y(m, wy - 0.55, wy + 0.55, ox, inward, WALL,
                          5.95, 7.60, mullions=1, transom=6.80)
        # quoins at the front corner: alternating stone blocks
        for k in range(9):
            z = 0.62 + k * 0.80
            proj = 0.05 if k % 2 == 0 else 0.10
            m.box(ox - inward * proj, YF - proj, z,
                  ox + inward * 0.10, YF + 0.52, z + 0.44, 'Stone_Trim')

    # ---- cornice, parapet, roof ------------------------------------------
    m.box(-XC + 0.13, YF - 0.14, ZT, XC - 0.13, YB + 0.13, ZB1, 'Stone_Trim')
    m.box(-XC, YF - 0.25, ZB1, XC, YCR, ZC, 'Stone_Trim')
    m.box(-XB + WALL, YF + WALL, ZT - 0.30, XB - WALL, YB - WALL, ZT, 'Roof_Membrane')

    # parapet, set back on the cornice
    pw = 0.26
    pz0, pz1 = ZC, ZC + 0.40
    m.box(-XB, YF + 0.06, pz0, XB, YF + 0.06 + pw, pz1, 'Brick_WarmRed')
    m.box(-XB, YB - pw - 0.06, pz0, XB, YB - 0.06, pz1, 'Brick_WarmRed')
    m.box(-XB, YF + 0.06 + pw - 0.04, pz0, -XB + pw, YB - pw + 0.04, pz1, 'Brick_WarmRed')
    m.box(XB - pw, YF + 0.06 + pw - 0.04, pz0, XB, YB - pw + 0.04, pz1, 'Brick_WarmRed')
    m.box(-XB - 0.04, YF + 0.02, pz1, XB + 0.04, YF + 0.06 + pw + 0.04, pz1 + 0.08, 'Stone_Trim')
    m.box(-XB - 0.04, YB - pw - 0.10, pz1, XB + 0.04, YB - 0.02, pz1 + 0.08, 'Stone_Trim')
    m.box(-XB - 0.04, YF + 0.06, pz1, -XB + pw + 0.04, YB - 0.06, pz1 + 0.08, 'Stone_Trim')
    m.box(XB - pw - 0.04, YF + 0.06, pz1, XB + 0.04, YB - 0.06, pz1 + 0.08, 'Stone_Trim')

    # roof hatch for silhouette
    m.box(-1.2, 2.0, ZC, 1.0, 3.6, ZC + 0.80, 'Roof_Membrane')
    m.box(-1.3, 1.9, ZC + 0.80, 1.1, 3.7, ZC + 0.90, 'Steel_Galvanised')

    return m


# ---------------------------------------------------------------------------
# 2. public school wing - 45 x 14 m, two-storey admin block between single-
#    storey classroom wings, shallow pitched roofs
#
# What this replaces: one 45 m bar with windows punched at even spacing. There
# was no break in the mass, so at street level it read as a beige tape.
#
# Three masses, three roof levels:
#
#   classroom wing   x -22.50 .. -6.20   single storey, eave 4.55, ridge 6.15
#   admin block      x  -6.20 .. +6.20   two storeys,  eave 8.10, ridge 9.10
#   classroom wing   x  +6.20 .. +22.50  as the west wing
#
# The admin block is 1.62 m proud of both wings, so the plan breaks as well as
# the elevation. It carries the entrance, the steps, the canopy, a string
# course, a stone medallion and a roof lantern that lifts the silhouette to
# 10.44 m. Classroom windows are grouped in pairs under one projecting lintel
# per bay, split by brick piers, so the front reads as six bays, not twenty
# slots.
#
# Footprint: the wing roof eaves reach x = +-22.50 (45.00); the back roof eave
# is y = +7.00 and the entrance steps reach y = -7.00 (14.00). Lowest vertex 0.
#
# Roof junction discipline: every roof prism has its underside 20 mm BELOW the
# wall top, so no wall face ever pokes through a roof plane, and a fascia board
# runs along each eave to give the roof edge a real thickness. Gable ends are
# closed with a wall-material triangle set behind the roof edge, so a wing end
# reads as a brick wall and not as the edge of a grey slab.
# ---------------------------------------------------------------------------


def face_window_y(m, x_face, inward, ya, yb, z_sill, z_head,
                  mat_frame='Concrete', mullions=1, transom=None,
                  sill_proud=0.11):
    """Window in a wall whose OUTER face is x = x_face, mass in `inward` x.

    The x-mirror of rect_window_x.  rect_window_y only builds correctly for
    inward=+1 (its sill stays on the wrong side of the face at inward=-1), and
    the school needs windows on the east side as well.
    """
    g0 = x_face + inward * 0.10
    g1 = x_face + inward * 0.14
    m.box(g0, ya + 0.06, z_sill + 0.06, g1, yb - 0.06, z_head - 0.06,
          'Glass_Window')
    m.box(x_face, ya, z_sill, g1, ya + 0.07, z_head, mat_frame)
    m.box(x_face, yb - 0.07, z_sill, g1, yb, z_head, mat_frame)
    m.box(x_face, ya, z_head - 0.07, g1, yb, z_head, mat_frame)
    m.box(x_face, ya, z_sill, g1, yb, z_sill + 0.07, mat_frame)
    for i in range(1, mullions + 1):
        my = ya + (yb - ya) * i / (mullions + 1.0)
        m.box(x_face, my - 0.03, z_sill + 0.07, g1, my + 0.03,
              z_head - 0.07, mat_frame)
    if transom is not None:
        m.box(x_face, ya + 0.07, transom - 0.035, g1, yb - 0.07,
              transom + 0.035, mat_frame)
    m.box(x_face - inward * sill_proud, ya - 0.04, z_sill - 0.09,
          x_face + inward * 0.05, yb + 0.04, z_sill, mat_frame)


def build_school():
    m = Model('public_school_wing')

    # ---- footprint constants ---------------------------------------------
    XB = 22.30                # classroom wing wall outer face
    XC = 22.50                # wing roof eave -> 45.00 overall
    YF = -4.28                # wing front wall outer face
    YB = 6.88                 # back wall outer face
    YCP = 7.00                # back roof eave -> 14.00 with the steps at -7.00
    WALL = 0.32

    EX0, EX1 = -6.20, 6.20    # admin block, 12.40 m wide, centred on x = 0
    YE = -5.90                # admin block front face, 1.62 m proud of the wings

    ZW = 4.55                 # classroom wing eave
    ZWR = 1.60                # wing roof rise, about 15.5 degrees
    ZT = 8.10                 # admin block eave
    ZTR = 1.00                # admin block roof rise

    SILL, HEAD = 1.25, 3.60   # classroom window band
    NBAY = 3                  # classroom bays per wing

    # wall extent runs 0.15 m into the admin block so the two brick colours
    # never share a coplanar face at the junction
    WINGS = ((-XB, EX0, -XB, EX0 + 0.15),
             (EX1, XB, EX1 - 0.15, XB))

    # ---- classroom wings -------------------------------------------------
    for (bx0, bx1, wx0, wx1) in WINGS:
        bw = (bx1 - bx0) / NBAY
        cs = [bx0 + bw * (i + 0.5) for i in range(NBAY)]

        m.box(wx0, YF - 0.09, 0.0, wx1, YF + 0.02, 0.55, 'Concrete')

        wops = []
        for cx in cs:
            wops.append((cx - 1.85, cx - 0.35, SILL, HEAD))
            wops.append((cx + 0.35, cx + 1.85, SILL, HEAD))
        wall_along_x(m, wx0, wx1, YF, YF + WALL, 0.0, ZW, wops, 'Brick_Pale')

        for cx in cs:
            for (xa, xb) in ((cx - 1.85, cx - 0.35), (cx + 0.35, cx + 1.85)):
                rect_window_x(m, xa, xb, YF, WALL, SILL, HEAD,
                              mat_frame='Concrete', mullions=1,
                              transom=2.94, sill_proud=0.13)
            # one lintel spanning the pair: the unit of rhythm is the bay
            m.box(cx - 2.10, YF - 0.11, HEAD, cx + 2.10, YF + 0.05,
                  HEAD + 0.26, 'Concrete')

        # a band under the window band, and a pier on each internal bay line
        m.box(wx0, YF - 0.055, 0.92, wx1, YF + 0.02, 1.08, 'Concrete')
        for i in range(1, NBAY):
            px = bx0 + bw * i
            m.box(px - 0.20, YF - 0.07, 0.0, px + 0.20, YF + 0.02, ZW,
                  'Brick_Pale')

        # ---- back elevation: the same bays, plainer ----------------------
        bops = []
        for cx in cs:
            bops.append((cx - 1.65, cx - 0.45, SILL, HEAD))
            bops.append((cx + 0.45, cx + 1.65, SILL, HEAD))
        wall_along_x(m, wx0, wx1, YB - WALL, YB, 0.0, ZW, bops, 'Brick_Pale')
        for (xa, xb, _, _) in bops:
            # a negative depth mirrors rect_window_x onto a -Y-facing wall
            rect_window_x(m, xa, xb, YB, -WALL, SILL, HEAD,
                          mat_frame='Concrete', mullions=1, transom=2.94,
                          sill_proud=0.11)

        # ---- pitched roof: ridge along x, brick gable at the outer end ----
        # The roof stops 0.18 m short of the gable's outer face, so its own end
        # cap is hidden inside the brick gable. Without that the end of the
        # building reads as the edge of a grey slab instead of a gable wall.
        ry0, ry1 = YF - 0.30, YCP
        ryce = (ry0 + ry1) * 0.5
        if wx0 < 0:
            rx0, rx1 = -XC + 0.30, EX0 + 0.02
            gx0, gx1 = -XC, -XC + 0.30
        else:
            rx0, rx1 = EX1 - 0.02, XC - 0.30
            gx0, gx1 = XC - 0.30, XC
        m.prism([(ry0, ZW - 0.02), (ryce, ZW + ZWR), (ry1, ZW - 0.02)],
                'x', rx0, rx1, 'Roof_Membrane')
        m.box(rx0, ryce - 0.13, ZW + ZWR - 0.04, rx1, ryce + 0.13,
              ZW + ZWR + 0.06, 'Concrete')
        m.prism([(YF, ZW - 0.02), (YB, ZW - 0.02), (ryce, ZW + ZWR - 0.02)],
                'x', gx0, gx1, 'Brick_Pale')
        # bargeboard coping down both rakes of the gable, as an explicit prism
        # so it stays inside the 14.00 m depth (a rotated beam's end caps cut
        # the box corners and pushed the AABB out to 14.02)
        for (ya, za, yb, zb) in ((ry0, ZW - 0.02, ryce, ZW + ZWR - 0.02),
                                 (ryce, ZW + ZWR - 0.02, ry1, ZW - 0.02)):
            m.prism([(ya, za), (yb, zb), (yb, zb - 0.16), (ya, za - 0.16)],
                    'x', gx0 + 0.02, gx1, 'Concrete')
        # eave fascia: a crisp horizontal line at both long eaves
        for (fy0, fy1) in ((ry0, ry0 + 0.10), (ry1 - 0.10, ry1)):
            m.box(rx0, fy0, ZW - 0.30, rx1, fy1, ZW - 0.01, 'Concrete')

    # ---- wing end walls, one window pair each ----------------------------
    ENDOPS = ((-2.90, -1.30, SILL, HEAD), (1.90, 3.50, SILL, HEAD))
    for (xf, sgn) in ((-XB, 1.0), (XB, -1.0)):
        wall_along_y(m, xf, xf + sgn * WALL, YF + WALL, YB, 0.0, ZW,
                     ENDOPS, 'Brick_Pale')
        for (ya, yb, za, zb) in ENDOPS:
            face_window_y(m, xf, sgn, ya, yb, za, zb, mat_frame='Concrete',
                          mullions=1, transom=2.94)

    # ---- admin / entrance block ------------------------------------------
    m.box(EX0, YE - 0.09, 0.0, EX1, YB, 0.42, 'Concrete')

    TRIO = ((-4.30, -2.40), (-1.15, 1.15), (2.40, 4.30))
    eops = [(-2.40, 2.40, 0.0, 3.30)]
    for (a, b) in TRIO:
        eops.append((a, b, 4.45, 6.95))
    # ground-floor flanking windows: without them the block is 4 m of blank
    # red either side of the door, which is the flat-wall failure again
    for (a, b) in ((-5.45, -3.85), (3.85, 5.45)):
        eops.append((a, b, 1.35, 3.30))
    wall_along_x(m, EX0, EX1, YE, YE + WALL, 0.0, ZT, eops, 'Brick_WarmRed')

    for (a, b) in ((-5.45, -3.85), (3.85, 5.45)):
        rect_window_x(m, a, b, YE, WALL, 1.35, 3.30, mat_frame='Stone_Trim',
                      mullions=1, transom=2.72, sill_proud=0.12)

    # door surround: jambs, head, threshold over the plinth
    m.box(-2.62, YE - 0.10, 0.42, -2.40, YE + 0.06, 3.30, 'Stone_Trim')
    m.box(2.40, YE - 0.10, 0.42, 2.62, YE + 0.06, 3.30, 'Stone_Trim')
    m.box(-2.62, YE - 0.10, 3.30, 2.62, YE + 0.06, 3.56, 'Stone_Trim')
    m.box(-2.70, YE - 0.14, 0.42, 2.70, YE + 0.06, 0.50, 'Stone_Trim')

    # A lobby 1.8 m deep behind the doors, so the opening is a real room and
    # not a hole into the building's closed interior. Glass_Window is opaque in
    # this script's palette (like every other window here), so this costs about
    # 60 triangles and shows only where the panes are open -- but it is what
    # keeps the entrance correct if the glazing alpha is ever lowered.
    m.box(-2.30, YE + 1.78, 0.0, 2.30, YE + 1.88, 3.30, 'Stucco_White')
    m.box(-2.30, YE + WALL, 0.0, 2.30, YE + 1.88, 0.04, 'Stucco_White')
    m.box(-2.30, YE + WALL, 3.20, 2.30, YE + 1.88, 3.30, 'Stucco_White')
    m.box(-2.30, YE + WALL, 0.0, -2.24, YE + 1.88, 3.30, 'Stucco_White')
    m.box(2.24, YE + WALL, 0.0, 2.30, YE + 1.88, 3.30, 'Stucco_White')

    # four glazed leaves: dark stiles and rails with a real pane between them,
    # not one dark slab across the opening (which is what swallowed the glass)
    dz0, dz1 = 0.52, 3.24
    lw = 1.16
    for k in range(4):
        a = -2.32 + lw * k
        b = a + lw
        m.box(a, YE + 0.19, dz0, b, YE + 0.25, dz0 + 0.26, 'Door_Dark')
        m.box(a, YE + 0.19, dz1 - 0.22, b, YE + 0.25, dz1, 'Door_Dark')
        m.box(a, YE + 0.19, dz0, a + 0.11, YE + 0.25, dz1, 'Door_Dark')
        m.box(b - 0.11, YE + 0.19, dz0, b, YE + 0.25, dz1, 'Door_Dark')
        m.box(a + 0.11, YE + 0.215, dz0 + 0.26, b - 0.11, YE + 0.235,
              dz1 - 0.22, 'Glass_Window')
        # push bar on each leaf
        m.box(a + 0.26, YE + 0.16, 1.02, b - 0.26, YE + 0.20, 1.08,
              'Steel_Galvanised')
    # central mullion and head transom
    m.box(-0.05, YE + 0.18, dz0, 0.05, YE + 0.26, dz1, 'Door_Dark')
    m.box(-2.32, YE + 0.18, dz1 - 0.72, 2.32, YE + 0.26, dz1 - 0.62,
          'Door_Dark')

    # upper storey: a stone-framed triad of tall windows
    for (i, (a, b)) in enumerate(TRIO):
        rect_window_x(m, a, b, YE, WALL, 4.45, 6.95, mat_frame='Stone_Trim',
                      mullions=(2 if i == 1 else 1), transom=5.85,
                      sill_proud=0.14)

    # string course between the storeys, clear of the canopy top
    m.box(EX0 - 0.08, YE - 0.10, 4.06, EX1 + 0.08, YE + 0.06, 4.32,
          'Stone_Trim')

    # quoins on the two front corners. The admin block is 1.62 m proud of the
    # wings, so each corner is a deep concave notch that renders as a hard
    # black sliver. A projecting stone quoin turns that notch into a readable
    # corner and ties the block to the string course and the plinth.
    for sx in (EX0, EX1):
        inward = 1.0 if sx == EX0 else -1.0
        for k in range(11):
            z = 0.42 + k * 0.70
            proj = 0.055 if k % 2 == 0 else 0.105
            w = 0.30 if k % 2 == 0 else 0.42
            m.box(sx - inward * proj, YE - proj, z,
                  sx + inward * w, YE + 0.06, min(z + 0.62, ZT),
                  'Stone_Trim')
        # Stone-clad return filling the notch between the wing's front wall and
        # the block's side. Bare brick in a 1.6 m concave notch gets no sky
        # light at all and renders as a black slot; a stone return is a normal
        # detail on a civic building and it catches enough bounce to read.
        # The exposed face is x = sx facing OUT of the block, so the cladding
        # spans from 0.07 outside it to 0.02 inside, never across the whole
        # side wall.
        xo = sx - inward * 0.07
        xi = sx + inward * 0.02
        # down to z = 0: the return's bottom 0.42 m is below the block plinth,
        # and leaving it open left an unlit pocket that read as a hole.
        m.box(xo, YF - 0.06, 0.0, xi, YE, 4.32, 'Stone_Trim')

    # cantilevered canopy, deeper than the door surround, with a front fascia
    can0, can1 = -2.95, 2.95
    cy0, cy1 = -6.85, YE + 0.04
    m.box(can0, cy0, 3.60, can1, cy1, 3.94, 'Concrete')
    m.box(can0, cy0 - 0.10, 3.52, can1, cy0 + 0.02, 3.98, 'Concrete')
    for rx in (-2.05, 0.0, 2.05):
        m.box(rx - 0.07, cy0 + 0.10, 3.55, rx + 0.07, cy1 - 0.02, 3.60,
              'Concrete')

    # landing and two wide steps, front edge exactly y = -7.00
    land_top = 0.42
    y_land = -6.30
    m.box(-2.95, y_land, 0.0, 2.95, YE, land_top, 'Concrete')
    nstep = 2
    run = (y_land + 7.00) / nstep
    riser = land_top / (nstep + 1.0)
    for k in range(1, nstep + 1):
        zt = land_top - k * riser
        yb = y_land - k * run
        m.box(-2.95, yb, 0.0, 2.95, y_land - (k - 1) * run, zt, 'Concrete')

    # handrails flanking the steps: the cheapest scale cue on the elevation.
    # They stop short of y = -7.00 so the steps stay the widest element in
    # depth and the bounding box stays exactly 14.00 m.
    for sx in (-2.74, 2.74):
        m.beam((sx, -6.26, 1.34), (sx, -6.94, 0.96), 0.05, 0.05,
               'Steel_Galvanised')
        m.beam((sx, -6.26, 0.42), (sx, -6.26, 1.34), 0.06, 0.06,
               'Steel_Galvanised')
        m.beam((sx, -6.94, 0.14), (sx, -6.94, 0.96), 0.06, 0.06,
               'Steel_Galvanised')

    # stone medallion between the centre window head (6.95) and the band (7.70)
    prof = [(0.32 * math.cos(2 * math.pi * i / 16),
             7.33 + 0.32 * math.sin(2 * math.pi * i / 16)) for i in range(16)]
    m.prism(prof, 'y', YE - 0.10, YE + 0.03, 'Stone_Trim')
    prof = [(0.20 * math.cos(2 * math.pi * i / 16),
             7.33 + 0.20 * math.sin(2 * math.pi * i / 16)) for i in range(16)]
    m.prism(prof, 'y', YE - 0.14, YE - 0.09, 'Steel_Galvanised')

    # ---- admin block side walls ------------------------------------------
    # The upper pair clears the wing ridge (6.15) at this wall by 0.4 m.
    SIDE = ((0.55, 2.15, 6.55, 7.65), (3.55, 5.15, 6.55, 7.65),
            (-5.40, -4.70, 1.45, 3.10))
    for (xf, sgn) in ((EX0, 1.0), (EX1, -1.0)):
        wall_along_y(m, xf, xf + sgn * WALL, YE, YB, 0.0, ZT, SIDE,
                     'Brick_WarmRed')
        for (ya, yb, za, zb) in SIDE:
            face_window_y(m, xf, sgn, ya, yb, za, zb, mat_frame='Stone_Trim',
                          mullions=1)

    # ---- admin block back wall -------------------------------------------
    # Back elevation is seen from the yard side and from the far side of town,
    # so a 12 m blank red wall is not acceptable. A back door with two flanking
    # windows below, three windows above, matching the front's rhythm.
    BACK = ((-5.20, -3.60, 1.35, 3.30),      # ground, left of the door
            (-1.15, 1.15, 0.0, 3.30),        # back door
            (3.60, 5.20, 1.35, 3.30),        # ground, right of the door
            (-4.30, -2.40, 6.55, 7.65),      # upper, left
            (-1.15, 1.15, 6.55, 7.65),       # upper, centre
            (2.40, 4.30, 6.55, 7.65))        # upper, right
    wall_along_x(m, EX0, EX1, YB - WALL, YB, 0.0, ZT, BACK, 'Brick_WarmRed')
    for (a, b, za, zb) in BACK:
        if za < 0.5:
            continue                          # the door opening is fitted below
        rect_window_x(m, a, b, YB, -WALL, za, zb, mat_frame='Stone_Trim',
                      mullions=1, transom=(2.72 if za < 4.0 else 7.10),
                      sill_proud=0.12)

    # back door: stone surround, two dark leaves with glazing
    m.box(-1.35, YB - 0.05, 0.0, -1.15, YB + 0.10, 3.30, 'Stone_Trim')
    m.box(1.15, YB - 0.05, 0.0, 1.35, YB + 0.10, 3.30, 'Stone_Trim')
    m.box(-1.35, YB - 0.05, 3.30, 1.35, YB + 0.10, 3.54, 'Stone_Trim')
    for s in (-1, 1):
        m.box(s * 0.03, YB - 0.12, 0.0, s * 1.12, YB - 0.06, 3.22,
              'Door_Dark')
        m.box(s * 0.16, YB - 0.14, 1.00, s * 0.99, YB - 0.11, 2.70,
              'Glass_Window')
    m.box(-1.35, YB - 0.14, 3.36, 1.35, YB - 0.02, 3.44, 'Concrete')
    # A back step would have to run past the roof eave at y = 7.00 and would
    # grow the 14.00 m bounding box, so the door opens straight onto the
    # threshold instead.

    # string course carried round the back, at the front's level
    m.box(EX0 - 0.06, YB - 0.04, 4.06, EX1 + 0.06, YB + 0.08, 4.32,
          'Stone_Trim')

    # ---- admin block roof: ridge along y, brick pediment to the street ----
    ec0, ec1 = EX0 - 0.35, EX1 + 0.35
    m.prism([(ec0, ZT - 0.02), (ec1, ZT - 0.02), (0.0, ZT + ZTR)],
            'y', YE + 0.30, YCP, 'Roof_Membrane')
    m.box(-0.13, YE + 0.30, ZT + ZTR - 0.04, 0.13, YCP, ZT + ZTR + 0.06,
          'Concrete')
    # pediment: a real brick gable wall, not the roof slab's end cap
    m.prism([(EX0, ZT - 0.02), (EX1, ZT - 0.02), (0.0, ZT + ZTR - 0.02)],
            'y', YE, YE + 0.32, 'Brick_WarmRed')
    # back gable, same treatment
    m.prism([(EX0, ZT - 0.02), (EX1, ZT - 0.02), (0.0, ZT + ZTR - 0.02)],
            'y', YCP - 0.32, YCP, 'Brick_WarmRed')
    # side eaves of the admin roof
    for (fx0, fx1) in ((ec0, ec0 + 0.10), (ec1 - 0.10, ec1)):
        m.box(fx0, YE + 0.30, ZT - 0.30, fx1, YCP, ZT - 0.01, 'Concrete')
    m.box(EX0, YCP - 0.10, ZT - 0.30, EX1, YCP, ZT - 0.01, 'Concrete')

    # roof lantern on the admin ridge
    lz0 = ZT + ZTR - 0.06
    m.box(-0.52, 0.20, lz0, 0.52, 1.24, lz0 + 0.66, 'Stucco_White')
    m.box(-0.60, 0.12, lz0 + 0.66, 0.60, 1.32, lz0 + 0.78, 'Stone_Trim')
    m.cyl(0.0, 0.72, lz0 + 0.78, lz0 + 1.18, 0.62, 0.0, 4, 'Roof_Membrane')
    m.cyl(0.0, 0.72, lz0 + 1.18, lz0 + 1.34, 0.08, 0.08, 6, 'Steel_Galvanised')

    # ---- chimney and roof vents ------------------------------------------
    # Wing ridge runs y = 1.36 (the mean of -4.58 and 7.00), so the ridge
    # height is ZW + ZWR = 6.15 and a vent at the ridge needs to start above
    # the slope or it disappears into the roof.
    m.box(12.60, 1.20, 5.05, 13.44, 2.24, 6.72, 'Brick_WarmRed')
    m.box(12.52, 1.12, 6.72, 13.52, 2.32, 6.88, 'Stone_Trim')
    for vx in (-15.0, -9.5, 16.6):
        m.box(vx - 0.38, 1.02, 6.08, vx + 0.38, 1.70, 6.62,
              'Steel_Galvanised')
        m.box(vx - 0.46, 0.94, 6.62, vx + 0.46, 1.78, 6.68,
              'Steel_Galvanised')

    return m

# ---------------------------------------------------------------------------
# 3. industrial water tower - 6 x 6 m footprint, ~22 m tall
#
# Four splayed lattice legs on concrete footings, ring beams at four levels with
# X bracing between them, a cylindrical tank on the top ring, a conical roof with
# a vent, a ring platform with railing, and a rung ladder on one leg. The
# platform ring is the widest element and defines the 6.00 m footprint.
# ---------------------------------------------------------------------------
def build_tower():
    m = Model('industrial_water_tower')

    FOOT = 2.60               # leg centres at the feet
    HEAD = 1.70               # leg centres at the top ring (under the tank)
    Z_TOP_LEG = 15.0
    TANK_R = 2.55
    Z_TANK0, Z_TANK1 = 15.05, 20.00
    Z_PLAT = 14.60
    RING_R = 3.00             # platform outer radius -> 6.00 m footprint

    corners = [(1, 1), (1, -1), (-1, -1), (-1, 1)]
    feet = [(sx * FOOT, sy * FOOT, 0.0) for sx, sy in corners]
    heads = [(sx * HEAD, sy * HEAD, Z_TOP_LEG) for sx, sy in corners]

    # footings: the lowest vertices are the concrete pads at z=0. The pads are
    # kept inside the 6 m ring so the platform stays the widest element.
    for fx, fy, _ in feet:
        m.box(fx - 0.40, fy - 0.40, 0.0, fx + 0.40, fy + 0.40, 0.30, 'Concrete')
        m.box(fx - 0.28, fy - 0.28, 0.30, fx + 0.28, fy + 0.28, 0.44, 'Steel_Galvanised')

    for a, b in zip(feet, heads):
        m.beam((a[0], a[1], 0.34), b, 0.24, 0.24, 'Steel_Galvanised')

    def p_on_leg(i, z):
        t = z / Z_TOP_LEG
        return tuple(feet[i][k] + (heads[i][k] - feet[i][k]) * t for k in range(3))

    levels = [2.6, 6.2, 9.8, 13.4]

    # horizontal ring beams
    for z in levels:
        for i in range(4):
            j = (i + 1) % 4
            m.beam(p_on_leg(i, z), p_on_leg(j, z), 0.13, 0.13, 'Steel_Galvanised')

    # diagonal cross bracing in every bay of all four faces
    for li in range(len(levels) - 1):
        z0, z1 = levels[li], levels[li + 1]
        for i in range(4):
            j = (i + 1) % 4
            m.beam(p_on_leg(i, z0), p_on_leg(j, z1), 0.09, 0.09, 'Steel_Galvanised')
            m.beam(p_on_leg(j, z0), p_on_leg(i, z1), 0.09, 0.09, 'Steel_Galvanised')

    # top ring and the last diagonal panel up to it
    for i in range(4):
        j = (i + 1) % 4
        m.beam(p_on_leg(i, Z_TOP_LEG), p_on_leg(j, Z_TOP_LEG), 0.13, 0.13, 'Steel_Galvanised')
        m.beam(p_on_leg(i, levels[-1]), p_on_leg(j, Z_TOP_LEG), 0.09, 0.09, 'Steel_Galvanised')
        m.beam(p_on_leg(j, levels[-1]), p_on_leg(i, Z_TOP_LEG), 0.09, 0.09, 'Steel_Galvanised')

    # ---- tank ------------------------------------------------------------
    m.cyl(0, 0, Z_TANK0 - 0.26, Z_TANK0, TANK_R + 0.16, TANK_R + 0.16, 28, 'Steel_Galvanised')
    m.cyl(0, 0, Z_TANK0, Z_TANK1, TANK_R, TANK_R, 28, 'Steel_Galvanised')
    for z in (16.55, 18.30):
        m.cyl(0, 0, z - 0.06, z + 0.06, TANK_R + 0.07, TANK_R + 0.07, 28, 'Steel_Galvanised')
    # conical roof, then vent
    m.cyl(0, 0, Z_TANK1, Z_TANK1 + 1.85, TANK_R + 0.05, 0.34, 28, 'Steel_Galvanised')
    m.cyl(0, 0, Z_TANK1 + 1.85, Z_TANK1 + 2.05, 0.34, 0.34, 12, 'Steel_Galvanised')
    m.cyl(0, 0, Z_TANK1 + 2.05, Z_TANK1 + 2.17, 0.46, 0.46, 12, 'Steel_Galvanised')

    # ---- ring platform and railing ---------------------------------------
    m.annulus(0, 0, Z_PLAT, Z_PLAT + 0.08, TANK_R + 0.02, RING_R, 28, 'Steel_Galvanised')
    m.annulus(0, 0, Z_PLAT + 0.08, Z_PLAT + 0.22, RING_R - 0.07, RING_R, 28, 'Steel_Galvanised')
    npost = 12
    for i in range(npost):
        a = 2.0 * math.pi * i / npost
        px, py = (RING_R - 0.05) * math.cos(a), (RING_R - 0.05) * math.sin(a)
        m.box(px - 0.038, py - 0.038, Z_PLAT + 0.20, px + 0.038, py + 0.038,
              Z_PLAT + 1.16, 'Steel_Galvanised')
    for zr in (Z_PLAT + 1.10, Z_PLAT + 0.66):
        m.annulus(0, 0, zr - 0.045, zr + 0.045, RING_R - 0.10, RING_R - 0.02,
                  28, 'Steel_Galvanised')

    # ---- ladder on the front-left leg ------------------------------------
    li = 2                                   # corner (-FOOT, -FOOT)
    a_pt = Vector(p_on_leg(li, 0.40))
    b_pt = Vector(p_on_leg(li, Z_TOP_LEG + 0.35))
    out = Vector((-0.62, -0.78, 0.0)).normalized()
    side = Vector((-0.78, 0.62, 0.0)).normalized()
    off = out * 0.19
    rail_a0 = a_pt + off + side * 0.16
    rail_b0 = b_pt + off + side * 0.16
    rail_a1 = a_pt + off - side * 0.16
    rail_b1 = b_pt + off - side * 0.16
    m.beam(rail_a0, rail_b0, 0.06, 0.06, 'Steel_Galvanised')
    m.beam(rail_a1, rail_b1, 0.06, 0.06, 'Steel_Galvanised')
    nrung = 36
    for i in range(nrung):
        t = 0.02 + 0.96 * i / (nrung - 1)
        m.beam(rail_a0.lerp(rail_b0, t), rail_a1.lerp(rail_b1, t),
               0.035, 0.035, 'Steel_Galvanised')
    # brackets tying the ladder back to the leg
    for t in (0.12, 0.36, 0.60, 0.84):
        p = a_pt.lerp(b_pt, t)
        m.beam(p, p + off + side * 0.16, 0.05, 0.05, 'Steel_Galvanised')
        m.beam(p, p + off - side * 0.16, 0.05, 0.05, 'Steel_Galvanised')

    # ---- riser pipe on the opposite leg ----------------------------------
    mp = Vector(p_on_leg(0, 0.30))
    mp2 = Vector(p_on_leg(0, Z_TANK0 - 0.60))
    rin = Vector((0.60, 0.60, 0.0)).normalized()
    m.beam(mp + rin * 0.36, mp2 + rin * 0.36, 0.15, 0.15, 'Steel_Galvanised')
    m.beam(mp2 + rin * 0.36, Vector((1.35, 1.35, Z_TANK0 - 0.30)),
           0.15, 0.15, 'Steel_Galvanised')

    return m


# ---------------------------------------------------------------------------
# 4. industrial gas station - 14 x 10 m
#
# The canopy fascia sets the footprint (x +-7.00, y -5.00..1.40) and the kiosk
# back reaches y = +5.00. Two pump islands stand under the canopy on concrete
# plinths; the kiosk has a broad glazed shop front and a service door.
# ---------------------------------------------------------------------------
def build_station():
    m = Model('industrial_gas_station')

    KX = 4.88                 # kiosk half-width
    KY0, KY1 = 1.00, 4.88     # kiosk front / back
    KZ = 3.30
    WALL = 0.30

    CX = 6.88                 # canopy slab half-width
    CY0, CY1 = -4.88, 1.40
    CZ = 4.55

    # ---- kiosk -----------------------------------------------------------
    m.box(-KX - 0.12, KY0 - 0.10, 0.0, KX + 0.12, KY1 + 0.10, 0.22, 'Concrete')

    glass_x0, glass_x1 = -3.30, 4.20
    door_x0, door_x1 = -4.50, -3.55
    front_ops = [
        (door_x0, door_x1, 0.0, 2.16),
        (glass_x0, glass_x1, 0.90, 2.98),
    ]
    wall_along_x(m, -KX, KX, KY0, KY0 + WALL, 0.0, KZ, front_ops, 'Stucco_White')

    # shop front: recessed glazing, mullions, transom, stall riser.
    # Picked glass, not the dark tinted pane: under a 4.5 m canopy the tinted
    # glass reads as one black band and swallows the whole kiosk.
    m.box(glass_x0, KY0 + 0.15, 0.90, glass_x1, KY0 + 0.19, 2.98, 'Glass_Light')
    f = 0.09
    m.box(glass_x0 - f, KY0, 0.90 - f, glass_x0, KY0 + WALL, 2.98, 'Steel_Galvanised')
    m.box(glass_x1, KY0, 0.90 - f, glass_x1 + f, KY0 + WALL, 2.98, 'Steel_Galvanised')
    m.box(glass_x0, KY0, 2.98, glass_x1, KY0 + WALL, 2.98 + f, 'Steel_Galvanised')
    m.box(glass_x0, KY0, 0.90 - f, glass_x1, KY0 + WALL, 0.90, 'Steel_Galvanised')
    nmull = 6
    for i in range(1, nmull):
        mx = glass_x0 + (glass_x1 - glass_x0) * i / nmull
        m.box(mx - 0.035, KY0 + 0.02, 0.90, mx + 0.035, KY0 + WALL, 2.98, 'Steel_Galvanised')
    m.box(glass_x0, KY0 + 0.02, 2.42, glass_x1, KY0 + WALL, 2.49, 'Steel_Galvanised')
    m.box(glass_x0 - f, KY0 - 0.02, 0.0, glass_x1 + f, KY0 + WALL, 0.90, 'Stucco_White')

    # service door: frame only around the opening, then a recessed leaf
    m.box(door_x0 - 0.09, KY0 - 0.09, 0.0, door_x0, KY0 + 0.06, 2.26, 'Stucco_White')
    m.box(door_x1, KY0 - 0.09, 0.0, door_x1 + 0.09, KY0 + 0.06, 2.26, 'Stucco_White')
    m.box(door_x0 - 0.09, KY0 - 0.09, 2.16, door_x1 + 0.09, KY0 + 0.06, 2.26, 'Stucco_White')
    m.box(door_x0 + 0.02, KY0 + 0.13, 0.06, door_x1 - 0.02, KY0 + 0.19, 2.14, 'Door_Dark')
    m.box(door_x0 + 0.07, KY0 + 0.16, 0.74, door_x1 - 0.11, KY0 + 0.20, 1.74, 'Glass_Window')
    m.box(door_x0 + 0.08, KY0 + 0.07, 0.94, door_x0 + 0.14, KY0 + 0.17, 1.16, 'Steel_Galvanised')

    m.box(-KX, KY0 + WALL, 0.0, -KX + WALL, KY1, KZ, 'Stucco_White')
    # right-hand wall is cut for the service window
    wall_along_y(m, KX - WALL, KX, KY0 + WALL, KY1, 0.0, KZ,
                 [(2.00, 3.40, 1.15, 2.35)], 'Stucco_White')
    m.box(-KX + WALL, KY1 - WALL, 0.0, KX - WALL, KY1, KZ, 'Stucco_White')

    # side service window
    m.box(KX - 0.04, 2.00, 1.15, KX + 0.02, 3.40, 2.35, 'Glass_Window')
    m.box(KX - 0.02, 1.90, 1.04, KX + 0.10, 3.50, 1.15, 'Steel_Galvanised')
    m.box(KX - 0.02, 1.90, 2.35, KX + 0.10, 3.50, 2.46, 'Steel_Galvanised')
    m.box(KX - 0.02, 1.90, 1.15, KX + 0.10, 2.00, 2.35, 'Steel_Galvanised')
    m.box(KX - 0.02, 3.40, 1.15, KX + 0.10, 3.50, 2.35, 'Steel_Galvanised')

    # kiosk roof-edge band painted in the brand colour: this is the band that
    # separates a white kiosk from a white canopy soffit
    m.box(-KX - 0.06, KY0 - 0.06, KZ, KX + 0.06, KY1 + 0.06, KZ + 0.48,
          'Brand_Red')
    m.box(-KX - 0.10, KY0 - 0.10, KZ + 0.48, KX + 0.10, KY1 + 0.10, KZ + 0.56, 'Roof_Membrane')
    m.box(-KX + WALL, KY0 + WALL, KZ - 0.20, KX - WALL, KY1 - WALL, KZ, 'Roof_Membrane')
    m.box(0.6, 2.5, KZ, 1.9, 3.4, KZ + 0.60, 'Steel_Galvanised')

    # ---- kiosk interior --------------------------------------------------
    # The glazed shopfront is 7.5 m wide; with nothing behind it the whole
    # kiosk reads as a black void at both views.  A back wall just inside
    # the glass, a counter and a lit ceiling give it depth.
    m.box(glass_x0 - 0.30, KY1 - WALL - 0.02, 0.0, glass_x1 + 0.30,
          KY1 - WALL, 3.05, 'Brand_White')
    m.box(glass_x0 + 0.20, 1.90, 0.90, glass_x1 - 0.20, 2.55, 1.06, 'Brand_White')
    m.box(glass_x0 + 0.20, 1.90, 0.0, glass_x1 - 0.20, 2.55, 0.90, 'Brand_Red')
    # shelving against the back wall, read through the glass as dark bands
    for sy in (2.75, 3.35):
        m.box(glass_x0 + 0.10, sy, 1.35, glass_x1 - 0.10, sy + 0.35, 1.40,
              'Steel_Galvanised')
        m.box(glass_x0 + 0.10, sy, 2.10, glass_x1 - 0.10, sy + 0.35, 2.15,
              'Steel_Galvanised')
    for sx in range(int(glass_x0 + 0.5), int(glass_x1 - 0.5), 2):
        m.box(sx, 2.72, 0.95, sx + 0.06, 3.72, 2.15, 'Steel_Galvanised')
    # lit ceiling strip inside, visible above the transom
    m.box(glass_x0 + 0.25, 2.30, 2.94, glass_x1 - 0.25, 2.95, 3.00,
          'Light_Panel')

    # ---- canopy ----------------------------------------------------------
    # The canopy used to be a plain white slab with a thin dark cap, and at
    # three-quarter view it read as a bare table with four legs.  Three
    # changes make it read as a forecourt canopy instead:
    #   * a DEEP saturated fascia band around all three open edges, with a
    #     white stripe over it and the brand name on the front - the fascia
    #     is the strongest silhouette in the shot and it now has colour
    #   * a stepped soffit: a dark recessed chase down the centre line with
    #     three bright recessed light panels in it, so the underside is not
    #     one flat unlit slab
    #   * coffer ribs that cross the soffit and cast real shadow lines
    m.box(-CX, CY0, CZ, CX, CY1, CZ + 0.26, 'Stucco_White')
    m.box(-CX, CY0, CZ + 0.26, CX, CY1, CZ + 0.30, 'Roof_Membrane')
    # low upstand around the canopy edge so the roof reads as finished
    m.box(-CX + 0.02, -4.86, CZ + 0.30, CX - 0.02, -4.72, CZ + 0.42, 'Stucco_White')
    m.box(-CX + 0.02, CY1 - 0.14, CZ + 0.30, CX - 0.02, CY1 - 0.02, CZ + 0.42, 'Stucco_White')
    m.box(-CX + 0.02, -4.86, CZ + 0.30, -CX + 0.16, CY1 - 0.02, CZ + 0.42, 'Stucco_White')
    m.box(CX - 0.16, -4.86, CZ + 0.30, CX - 0.02, CY1 - 0.02, CZ + 0.42, 'Stucco_White')

    # fascia: a 0.56 m deep branded band.  The outer faces still define the
    # footprint (y = -5.00, x = +-6.98), so the town placer measures the same
    # 14 x 10 m it always did.
    # The pinstripe is the outermost element on purpose: it reaches exactly
    # x = +-6.98 / y = -5.00, i.e. the model's existing 13.96 x 9.98 bbox, and
    # the red band sits 6 mm inside it.  Drawing them coplanar z-fights.
    FZ0, FZ1 = CZ - 0.44, CZ + 0.30
    m.box(-6.975, -4.994, FZ0, 6.975, CY0, FZ1, 'Brand_Red')
    m.box(CX, CY0, FZ0, 6.975, CY1, FZ1, 'Brand_Red')
    m.box(-6.975, CY0, FZ0, -CX, CY1, FZ1, 'Brand_Red')
    # white pinstripe along the top of the band
    m.box(-6.98, -5.00, CZ + 0.10, 6.98, CY0, CZ + 0.20, 'Brand_White')
    m.box(CX + 0.005, CY0, CZ + 0.10, 6.98, CY1, CZ + 0.20, 'Brand_White')
    m.box(-6.98, CY0, CZ + 0.10, -CX, CY1, CZ + 0.20, 'Brand_White')
    # brand name on the front fascia, centred over the pump bays.  Kept in
    # its own z band below the pinstripe so the two never share a plane.
    sign_text(m, 'GAS', 0.0, CZ - 0.40, -5.00, -4.988, cell=0.065,
              mat='Brand_White')

    # SOFFIT.  A dark recessed chase looked like an unlit tunnel from the
    # 3/4 view, which is worse than the flat slab it replaced.  Keep the
    # whole soffit painted white (real forecourt canopies are), and give it
    # structure three ways: a full-length white spine beam down each pump
    # bay, transverse ribs every 1.4 m, and bright flush light panels set
    # inside a 40 mm dark shadow gap so each coffer has an edge.
    SCZ = CZ - 0.44                    # the painted soffit plane
    # The soffit is NOT one solid slab: it is built as a frame of boxes with
    # real openings where the light coffers go.  A solid slab with lamps
    # laid on top just hides the lamps inside 0.4 m of concrete.
    LY = (-2.25, -0.92, 0.41)          # lamp row centres
    HW, HH = 1.06, 0.55                # coffer half width / half depth
    # (the rows must not overlap: 2*HH < LY[i+1]-LY[i], i.e. 1.10 < 1.33)
    # Decompose the soffit on the x edges of the two bays, so no two boxes
    # share a plane (overlapping coplanar boxes z-fight to black).
    xcols = [(-CX, -2.80 - HW, False), (-2.80 - HW, -2.80 + HW, True),
             (-2.80 + HW, 2.80 - HW, False), (2.80 - HW, 2.80 + HW, True),
             (2.80 + HW, CX, False)]
    for (xa, xb, is_bay) in xcols:
        if is_bay:
            edges = [CY0, LY[0] - HH, LY[0] + HH, LY[1] - HH, LY[1] + HH,
                     LY[2] - HH, LY[2] + HH, CY1]
            for k in range(0, len(edges), 2):
                a, b = edges[k], edges[k + 1]
                if b - a > 1e-4:
                    m.box(xa, a, SCZ, xb, b, CZ, 'Stucco_White')
        else:
            m.box(xa, CY0, SCZ, xb, CY1, CZ, 'Stucco_White')
    # coffer sides: a 0.10 m deep well above each opening
    for lx in (-2.80, 2.80):
        for ly in LY:
            m.box(lx - HW, ly - HH, SCZ, lx - HW + 0.10, ly + HH, SCZ + 0.10,
                  'Door_Dark')
            m.box(lx + HW - 0.10, ly - HH, SCZ, lx + HW, ly + HH, SCZ + 0.10,
                  'Door_Dark')
            m.box(lx - HW, ly - HH, SCZ, lx + HW, ly - HH + 0.10, SCZ + 0.10,
                  'Door_Dark')
            m.box(lx - HW, ly + HH - 0.10, SCZ, lx + HW, ly + HH, SCZ + 0.10,
                  'Door_Dark')
            # the lamp itself: recessed 70 mm up inside the well, so it is
            # visible from below but sits behind the soffit plane
            m.box(lx - HW + 0.10, ly - HH + 0.10, SCZ + 0.07,
                  lx + HW - 0.10, ly + HH - 0.10, SCZ + 0.09, 'Light_Panel')
    # Ribs.  These have to sit in the GAPS between the light rows - a rib
    # that crosses a coffer hangs below the soffit plane and caps the lamp
    # off, which is what made the coffers read as black slots.
    ribs = (CY0 + 0.70, -1.585, -0.255, CY1 - 0.40)
    for ry in ribs:
        m.box(-CX + 0.10, ry - 0.055, SCZ - 0.13, CX - 0.10, ry + 0.055, SCZ,
              'Stucco_White')
    # painted edge droop: a short upstand around the soffit perimeter so the
    # soffit has a visible edge from below instead of dying into the fascia
    m.box(-CX, CY0, SCZ - 0.10, CX, CY0 + 0.26, SCZ, 'Stucco_White')
    m.box(-CX, CY1 - 0.26, SCZ - 0.10, CX, CY1, SCZ, 'Stucco_White')
    m.box(-CX, CY0 + 0.26, SCZ - 0.10, -CX + 0.26, CY1 - 0.26, SCZ,
          'Stucco_White')
    m.box(CX - 0.26, CY0 + 0.26, SCZ - 0.10, CX, CY1 - 0.26, SCZ,
          'Stucco_White')
    # columns, with a red base band so the legs belong to the canopy
    for cxp, cyp in ((6.30, -3.50), (6.30, -0.45),
                     (-6.30, -3.50), (-6.30, -0.45)):
        m.box(cxp - 0.20, cyp - 0.20, 0.0, cxp + 0.20, cyp + 0.20, SCZ, 'Stucco_White')
        m.box(cxp - 0.215, cyp - 0.215, 0.34, cxp + 0.215, cyp + 0.215, 0.86, 'Brand_Red')
        m.box(cxp - 0.27, cyp - 0.27, 0.0, cxp + 0.27, cyp + 0.27, 0.34, 'Concrete')
        # rainwater downpipe clipped to the column
        m.cyl(cxp + (0.155 if cxp > 0 else -0.155), cyp + 0.10, 0.32, SCZ - 0.02,
              0.055, 0.055, 8, 'Steel_Galvanised')

    # ---- pump islands ----------------------------------------------------
    # The dispensers were white on a white kiosk behind, at 0.5 m of visible
    # height under a 4.5 m canopy: unreadable.  They are now 2.4 m tall,
    # 0.9 m wide, dark-bodied with a white livery band and a red brand band
    # at the head, standing on a raised concrete plinth with a red edge.
    ISLE_Z = 0.22
    for ix in (-2.80, 2.80):
        # plinth: raised, chamfered edge, painted kerb stripe
        m.box(ix - 0.78, -3.70, 0.0, ix + 0.78, 0.75, ISLE_Z, 'Concrete')
        m.box(ix - 0.72, -3.64, ISLE_Z, ix + 0.72, 0.69, ISLE_Z + 0.04, 'Concrete')
        m.box(ix - 0.78, -3.70, 0.0, ix + 0.78, -3.64, ISLE_Z, 'Brand_Red')
        m.box(ix - 0.78, 0.69, 0.0, ix + 0.78, 0.75, ISLE_Z, 'Brand_Red')

        PZ = ISLE_Z + 0.04             # top face of the plinth
        # dispenser: plinth cap, dark cabinet, white livery band, head
        m.box(ix - 0.44, -1.86, PZ, ix + 0.44, -1.18, 0.52, 'Door_Dark')
        m.box(ix - 0.40, -1.88, 0.52, ix + 0.40, -1.16, 1.80, 'Door_Dark')
        m.box(ix - 0.405, -1.90, 0.60, ix + 0.405, -1.14, 1.02, 'Brand_White')
        m.box(ix - 0.405, -1.90, 1.60, ix + 0.405, -1.14, 1.90, 'Brand_White')
        # head: red cap with white grade panel, dark glass display
        m.box(ix - 0.42, -1.90, 1.90, ix + 0.42, -1.14, 2.44, 'Brand_Red')
        m.box(ix - 0.34, -1.92, 2.02, ix + 0.34, -1.88, 2.34, 'Door_Dark')
        m.box(ix - 0.30, -1.855, 2.06, ix + 0.30, -1.82, 2.30, 'Glass_Light')
        m.box(ix - 0.36, -1.92, 2.36, ix + 0.36, -1.88, 2.42, 'Brand_White')
        # shoulder and nozzle boot either side
        m.box(ix - 0.30, -1.90, 1.86, ix + 0.30, -1.14, 1.94, 'Steel_Galvanised')
        for sx in (-1, 1):
            m.box(ix + sx * 0.40, -1.70, 1.10, ix + sx * 0.50, -1.30, 1.44, 'Steel_Galvanised')
        # hoses: thicker, and they hang below the shoulder where they read
        for sx in (-1, 1):
            hx = ix + sx * 0.52
            hp = [(hx, -1.58, 1.62), (hx + sx * 0.10, -1.36, 1.46),
                  (hx + sx * 0.13, -1.26, 1.20), (hx + sx * 0.08, -1.22, 0.94),
                  (hx - sx * 0.02, -1.24, 0.78)]
            for k in range(len(hp) - 1):
                m.beam(hp[k], hp[k + 1], 0.075, 0.075, 'Door_Dark')
            # nozzle hanging in the boot
            m.box(hx - sx * 0.09, -1.42, 1.40, hx + sx * 0.09, -1.24, 1.62, 'Steel_Galvanised')
        # grade label strip under the head
        m.box(ix - 0.42, -1.905, 1.74, ix + 0.42, -1.88, 1.90, 'Brand_White')
        # bollards at both ends of the island
        for by in (-3.88, 0.93):
            m.cyl(ix, by, 0.0, 0.72, 0.075, 0.075, 10, 'Steel_Galvanised')
            m.cyl(ix, by, 0.72, 0.80, 0.090, 0.090, 10, 'Steel_Galvanised')

    # ---- kiosk frontage contrast ----------------------------------------
    # The kiosk sits behind the canopy in the 3/4 view and used to be white
    # on white.  A red base band, a red fascia sign band and a lit sign panel
    # on the roof give it a value ladder against the white walls.
    m.box(-KX - 0.08, KY0 - 0.10, 0.0, KX + 0.08, KY0 - 0.06, 0.62, 'Brand_Red')
    m.box(-KX - 0.02, KY0 - 0.09, KZ - 0.10, KX + 0.02, KY0 - 0.04, KZ + 0.34,
          'Brand_Red')
    sign_text(m, 'SHOP', 0.35, KZ - 0.06, KY0 - 0.10, KY0 - 0.04, cell=0.052,
              mat='Brand_White')
    # rooftop price/sign pylon: a lit white board on the kiosk roof, which is
    # the one tall silhouette between the kiosk mass and the canopy.
    # It has to clear the existing rooftop HVAC curb (x 0.6..1.9, y 2.5..3.4),
    # which is why it is parked at x = -1.6.
    PX = -1.60
    m.box(PX - 0.85, 2.60, KZ + 0.56, PX + 0.85, 2.78, KZ + 1.34, 'Brand_White')
    m.box(PX - 0.90, 2.56, KZ + 0.50, PX + 0.90, 2.82, KZ + 0.60, 'Brand_Red')
    m.box(PX - 0.90, 2.56, KZ + 1.30, PX + 0.90, 2.82, KZ + 1.40, 'Brand_Red')
    sign_text(m, 'FUEL', PX, KZ + 0.68, 2.595, 2.62, cell=0.075,
              mat='Brand_Red')

    # ---- kiosk detail: plinth band, corner trim, roof-edge trim ----------
    for sx in (-KX, KX):
        m.box(sx - 0.04, KY0 + 0.10, 0.22, sx + 0.04, KY0 + 0.22, KZ, 'Steel_Galvanised')
        m.box(sx - 0.04, KY1 - 0.22, 0.22, sx + 0.04, KY1 - 0.10, KZ, 'Steel_Galvanised')

    return m


# ---------------------------------------------------------------------------
# scene / export / verify
# ---------------------------------------------------------------------------
BUILDERS = {
    'public_library': (build_library, (16.0, 14.0)),
    'public_school_wing': (build_school, (45.0, 14.0)),
    'industrial_water_tower': (build_tower, (6.0, 6.0)),
    'industrial_gas_station': (build_station, (14.0, 10.0)),
}


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    return scene


def mesh_stats(ob):
    me = ob.data
    me.calc_loop_triangles()
    co = [ob.matrix_world @ v.co for v in me.vertices]
    mn = Vector((min(c.x for c in co), min(c.y for c in co), min(c.z for c in co)))
    mx = Vector((max(c.x for c in co), max(c.y for c in co), max(c.z for c in co)))
    return len(me.vertices), len(me.loop_triangles), mn, mx


def glb_position_bounds(path):
    with open(path, 'rb') as f:
        magic, version, total = struct.unpack('<III', f.read(12))
        if magic != 0x46546C67:
            raise RuntimeError('not a GLB: %s' % path)
        length, ctype = struct.unpack('<II', f.read(8))
        data = f.read(length)
    doc = json.loads(data.decode('utf-8'))
    lo = [1e9, 1e9, 1e9]
    hi = [-1e9, -1e9, -1e9]
    for mesh in doc.get('meshes', []):
        for prim in mesh.get('primitives', []):
            ai = prim['attributes'].get('POSITION')
            if ai is None:
                continue
            acc = doc['accessors'][ai]
            for k in range(3):
                lo[k] = min(lo[k], acc['min'][k])
                hi[k] = max(hi[k], acc['max'][k])
    return lo, hi, len(doc.get('materials', [])), len(doc.get('meshes', []))


def export_model(name):
    build_fn, expected = BUILDERS[name]
    reset_scene()
    ob = build_fn().build()

    verts, tris, mn, mx = mesh_stats(ob)
    size = mx - mn

    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    path = os.path.join(OUT_DIR, name + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
    )

    mats = [ms.material.name if ms.material else None for ms in ob.material_slots]
    print('MODEL %s' % name)
    print('  object        %s   objects_in_scene=%d' % (ob.name, len(bpy.context.scene.objects)))
    print('  vertices      %d' % verts)
    print('  triangles     %d' % tris)
    print('  bbox_min_xyz  %.3f %.3f %.3f' % (mn.x, mn.y, mn.z))
    print('  bbox_max_xyz  %.3f %.3f %.3f' % (mx.x, mx.y, mx.z))
    print('  size_xyz      %.3f %.3f %.3f' % (size.x, size.y, size.z))
    print('  expected_xy   %.3f %.3f' % expected)
    print('  materials     %s' % ', '.join(str(x) for x in mats))
    print('  bytes         %d' % os.path.getsize(path))
    print('  path          %s' % path)

    ok = True
    if abs(size.x - expected[0]) > 0.35 or abs(size.y - expected[1]) > 0.35:
        print('  FAIL footprint: measured %.3f x %.3f, expected %.1f x %.1f'
              % (size.x, size.y, expected[0], expected[1]))
        ok = False
    if abs(mn.z) > 0.001:
        print('  FAIL origin: lowest vertex at z=%.4f, expected 0' % mn.z)
        ok = False
    if len(mats) < 2:
        print('  FAIL material slots: %d' % len(mats))
        ok = False
    if not (2000 <= tris <= 12000):
        print('  WARN triangles %d outside 2000-12000' % tris)
    if name == 'industrial_water_tower' and not (20.0 <= size.z <= 24.0):
        print('  FAIL tower height %.3f not in 20-24 m' % size.z)
        ok = False
    return path, ok, tris


def verify_import(name):
    path = os.path.join(OUT_DIR, name + '.glb')
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=path)
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not obs:
        print('  REIMPORT %s FAIL no mesh' % name)
        return None
    co = []
    for o in obs:
        co.extend([o.matrix_world @ v.co for v in o.data.vertices])
    mn = Vector((min(c.x for c in co), min(c.y for c in co), min(c.z for c in co)))
    mx = Vector((max(c.x for c in co), max(c.y for c in co), max(c.z for c in co)))
    lo, hi, nmats, nmesh = glb_position_bounds(path)
    print('  REIMPORT %s objects=%d verts=%d' % (name, len(obs), len(co)))
    print('    blender_bbox_min %.3f %.3f %.3f' % (mn.x, mn.y, mn.z))
    print('    blender_bbox_max %.3f %.3f %.3f' % (mx.x, mx.y, mx.z))
    print('    blender_size     %.3f %.3f %.3f' % (mx.x - mn.x, mx.y - mn.y, mx.z - mn.z))
    print('    glb_json_min     %.3f %.3f %.3f   (gltf Y-up)' % (lo[0], lo[1], lo[2]))
    print('    glb_json_max     %.3f %.3f %.3f   (gltf Y-up)' % (hi[0], hi[1], hi[2]))
    print('    glb_materials    %d   glb_meshes %d' % (nmats, nmesh))
    return mn, mx


def render_preview(name):
    path = os.path.join(OUT_DIR, name + '.glb')
    scene = reset_scene()
    bpy.ops.import_scene.gltf(filepath=path)
    obs = [o for o in scene.objects if o.type == 'MESH']
    co = []
    for o in obs:
        co.extend([o.matrix_world @ v.co for v in o.data.vertices])
    mn = Vector((min(c.x for c in co), min(c.y for c in co), min(c.z for c in co)))
    mx = Vector((max(c.x for c in co), max(c.y for c in co), max(c.z for c in co)))
    ctr = (mn + mx) * 0.5
    span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)

    cam_data = bpy.data.cameras.new('cam')
    cam_data.lens = 52.0
    cam = bpy.data.objects.new('cam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    view = os.environ.get('LM_VIEW', '')
    d = Vector((1.00, -1.55, 0.55)).normalized()
    if view == 'entrance':
        ctr = Vector((0.0, -5.0, 2.6))
        d = Vector((0.55, -1.00, 0.10)).normalized()
        span = 5.0
    elif view == 'ladder':
        ctr = Vector((-2.4, -2.4, 7.5))
        d = Vector((-0.55, -1.00, 0.10)).normalized()
        span = 9.0
    elif os.environ.get('LM_VIEW') == 'front':
        d = Vector((0.10, -1.00, 0.22)).normalized()
    elif os.environ.get('LM_VIEW') == 'close':
        d = Vector((0.95, -1.10, 0.30)).normalized()
    elif os.environ.get('LM_VIEW') == 'side':
        d = Vector((1.00, 0.30, 0.16)).normalized()
    # frame from the real field of view so a tall narrow model is not cropped
    aspect = 960.0 / 640.0
    half_h = math.atan((cam_data.sensor_width / cam_data.lens) / aspect * 0.5)
    half_w = math.atan((cam_data.sensor_width / cam_data.lens) * 0.5)
    radius = 0.5 * math.sqrt((mx.x - mn.x) ** 2 + (mx.y - mn.y) ** 2 +
                             (mx.z - mn.z) ** 2)
    dist = radius / math.tan(min(half_h, half_w)) * 1.10
    loc = ctr + d * dist
    cam.location = loc
    cam.rotation_euler = (ctr - loc).to_track_quat('-Z', 'Y').to_euler()

    sun_data = bpy.data.lights.new('sun', 'SUN')
    sun_data.energy = 3.5
    sun_data.angle = math.radians(4.0)
    sun = bpy.data.objects.new('sun', sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), math.radians(6), math.radians(-40))

    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.30, 0.42, 0.58, 1.0)
    bg.inputs['Strength'].default_value = 1.2
    scene.world = world

    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 960
    scene.render.resolution_y = 640
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    suffix = os.environ.get('LM_VIEW', 'hero')
    if suffix == 'hero':
        suffix = ''
    scene.render.filepath = os.path.join(
        PREVIEW_DIR, name + ('_' + suffix if suffix else '') + '.png')
    bpy.ops.render.render(write_still=True)
    print('  RENDER %s' % scene.render.filepath)


def main():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []
    models = list(BUILDERS.keys())
    do_render = False
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == '--models':
            models = argv[i + 1].split(',')
            i += 2
        elif a == '--render':
            do_render = True
            i += 1
        else:
            i += 1

    os.makedirs(OUT_DIR, exist_ok=True)
    print('BLENDER %s' % bpy.app.version_string)
    all_ok = True
    stats = {}
    for name in models:
        path, ok, tris = export_model(name)
        all_ok = all_ok and ok
        stats[name] = tris
    print('EXPORT_DONE ok=%s tris=%s' % (all_ok, stats))
    for name in models:
        verify_import(name)
    if do_render:
        for name in models:
            render_preview(name)
    print('ALL_DONE')


main()

