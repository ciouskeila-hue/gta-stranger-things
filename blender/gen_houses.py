#!/usr/bin/env python3
"""
gen_houses.py - four low-poly-realistic residential buildings for the Hawkins
Godot project.

    blender --background --python gen_houses.py
    HOUSES_RENDER=1 blender --background --python gen_houses.py   # + previews

CONVENTIONS (must match the rest of the project)
------------------------------------------------
* Units: metres, scene unit scale 1.0.
* Blender Z is up; the glTF exporter converts to Y-up (export_yup=True).
* FRONT of every building faces -Y  (a viewer standing at -Y looks at the
  facade; screen-left is -X).
* The finished model is recentred so its full bounding box is centred on the
  scene origin in X and Y, and its lowest vertex is exactly at Z = 0.
* One mesh object per model, one material slot per material.

Output: C:/Users/pc/gta-web/godot/assets/buildings/<slug>.glb
"""

import bpy
import math
import os
import sys
from mathutils import Vector

OUT_DIR = "C:/Users/pc/gta-web/godot/assets/buildings"
PREVIEW_DIR = "C:/Users/pc/gta-web/blender/previews"
DEBUG = os.environ.get("HOUSES_DEBUG") == "1"
RENDER = os.environ.get("HOUSES_RENDER") == "1"

# ---------------------------------------------------------------------------
# materials
# ---------------------------------------------------------------------------

MAT_SPECS = {
    # key            name                   hex       rough  metal
    'siding_blue':  ('Siding_PaleBlue',   '#AFC7D1', 0.62, 0.0),
    'shutter':      ('Shutter_DeepBlue',  '#456F86', 0.60, 0.0),
    'siding_white': ('Siding_White',      '#E9E7E0', 0.62, 0.0),
    'siding_cream': ('Siding_Cream',      '#DCD5C4', 0.65, 0.0),
    'brick':        ('Brick_Red',         '#8C4B39', 0.86, 0.0),
    'brick_dark':   ('Brick_Chimney',     '#7A4436', 0.88, 0.0),
    'shingle':      ('Roof_Shingle',      '#3B3D3F', 0.92, 0.0),
    'ridge':        ('Roof_RidgeCap',     '#2C2E30', 0.90, 0.0),
    'roof_flat':    ('Roof_Gravel',       '#4A4A48', 0.95, 0.0),
    'trim':         ('Trim_White',        '#F0EEE6', 0.50, 0.0),
    'glass':        ('Glass_Window',      '#3D5B68', 0.22, 0.0),
    'door_rust':    ('Door_Rust',         '#7A3A2B', 0.55, 0.0),
    'door_navy':    ('Door_Navy',         '#2E4356', 0.55, 0.0),
    'door_teal':    ('Door_Teal',         '#3E6B67', 0.55, 0.0),
    'concrete':     ('Concrete_Stoop',    '#B9B6AF', 0.90, 0.0),
    'timber':       ('Timber_Porch',      '#6A4A34', 0.80, 0.0),
    'garage':       ('GarageDoor_White',  '#E4E2DA', 0.55, 0.0),
    'stucco':       ('Stucco_PastelRose', '#D9B9AC', 0.82, 0.0),
    'interior':     ('Interior_Dark',     '#232322', 0.90, 0.0),
    'brass':        ('Brass_Hardware',    '#B08D4A', 0.35, 0.80),
    'lamp':         ('Lamp_Porcelain',    '#F2EFE2', 0.30, 0.0),
    'panel_dark':   ('Panel_Dark',        '#3A3C3B', 0.70, 0.0),
}

_MATS = {}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(h):
    h = h.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def get_mat(key):
    if key in _MATS:
        return _MATS[key]
    name, hx, rough, metal = MAT_SPECS[key]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    col = hex_to_rgba(hx)
    bsdf.inputs['Base Color'].default_value = col
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    mat.diffuse_color = col
    _MATS[key] = mat
    return mat


# ---------------------------------------------------------------------------
# geometry accumulator
# ---------------------------------------------------------------------------

class Model:
    """Accumulates faces per material key, then bakes one mesh object."""

    def __init__(self, slug):
        self.slug = slug
        self.order = []
        self.verts = {}
        self.faces = {}

    def _bucket(self, key):
        if key not in self.verts:
            self.verts[key] = []
            self.faces[key] = []
            self.order.append(key)
        return self.verts[key], self.faces[key]

    def face_out(self, key, pts, inside):
        """Add a face wound so its normal points away from `inside`."""
        pts = [tuple(round(c, 5) for c in p) for p in pts]
        clean = []
        for p in pts:
            if not clean or any(abs(p[i] - clean[-1][i]) > 1e-7 for i in range(3)):
                clean.append(p)
        if len(clean) > 2 and all(abs(clean[0][i] - clean[-1][i]) < 1e-7
                                 for i in range(3)):
            clean.pop()
        if len(clean) < 3:
            return
        pts = clean
        n = Vector((0.0, 0.0, 0.0))
        for i in range(len(pts)):
            a = Vector(pts[i])
            b = Vector(pts[(i + 1) % len(pts)])
            n.x += (a.y - b.y) * (a.z + b.z)
            n.y += (a.z - b.z) * (a.x + b.x)
            n.z += (a.x - b.x) * (a.y + b.y)
        c = Vector((0.0, 0.0, 0.0))
        for p in pts:
            c += Vector(p)
        c /= len(pts)
        c -= Vector(inside)
        if n.length > 1e-12 and n.dot(c) < 0.0:
            pts.reverse()
        v, f = self._bucket(key)
        base = len(v)
        v.extend(pts)
        f.append(tuple(base + i for i in range(len(pts))))

    # -- primitives --------------------------------------------------------
    def box(self, key, x0, y0, z0, x1, y1, z1):
        if x0 > x1:
            x0, x1 = x1, x0
        if y0 > y1:
            y0, y1 = y1, y0
        if z0 > z1:
            z0, z1 = z1, z0
        if x1 - x0 < 1e-6 or y1 - y0 < 1e-6 or z1 - z0 < 1e-6:
            return
        c = (Vector((x0, y0, z0)) + Vector((x1, y1, z1))) * 0.5
        quads = [
            [(x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0)],
            [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
            [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
            [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)],
            [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)],
            [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)],
        ]
        for q in quads:
            self.face_out(key, q, c)

    def slab(self, key_top, key_under, quad, th, key_edge=None):
        """Thick roof plane: `quad` is the top surface, extruded down by th."""
        key_edge = key_edge or key_under
        top = [Vector(p) for p in quad]
        bot = [Vector((p[0], p[1], p[2] - th)) for p in top]
        c = Vector((0, 0, 0))
        for p in top + bot:
            c += p
        c /= (2 * len(top))
        self.face_out(key_top, [tuple(p) for p in top], c)
        self.face_out(key_under, [tuple(p) for p in bot], c)
        m = len(top)
        for i in range(m):
            j = (i + 1) % m
            self.face_out(key_edge, [tuple(top[i]), tuple(top[j]),
                                     tuple(bot[j]), tuple(bot[i])], c)

    def poly_extrude(self, key, pts, axis, a0, a1):
        """Extrude a 2-D polygon along x(0), y(1) or z(2)."""
        def p3(p, a):
            if axis == 0:
                return (a, p[0], p[1])
            if axis == 1:
                return (p[0], a, p[1])
            return (p[0], p[1], a)
        lo = [p3(p, a0) for p in pts]
        hi = [p3(p, a1) for p in pts]
        c = Vector((0, 0, 0))
        for p in lo + hi:
            c += Vector(p)
        c /= (2 * len(pts))
        self.face_out(key, lo, c)
        self.face_out(key, hi, c)
        m = len(pts)
        for i in range(m):
            j = (i + 1) % m
            self.face_out(key, [lo[i], lo[j], hi[j], hi[i]], c)

    # -- build -------------------------------------------------------------
    def bounds(self):
        allv = [Vector(p) for k in self.order for p in self.verts[k]]
        mn = Vector((min(p.x for p in allv), min(p.y for p in allv),
                     min(p.z for p in allv)))
        mx = Vector((max(p.x for p in allv), max(p.y for p in allv),
                     max(p.z for p in allv)))
        return mn, mx

    def finish(self):
        """Recentre: bbox centre at (0,0), min z at 0."""
        mn, mx = self.bounds()
        dx = -(mn.x + mx.x) * 0.5
        dy = -(mn.y + mx.y) * 0.5
        dz = -mn.z
        for k in self.order:
            self.verts[k] = [(x + dx, y + dy, z + dz)
                             for (x, y, z) in self.verts[k]]

    def build(self):
        self.finish()
        verts, faces, face_mat, mats = [], [], [], []
        for slot, key in enumerate(self.order):
            base = len(verts)
            verts.extend(self.verts[key])
            mats.append(get_mat(key))
            for f in self.faces[key]:
                faces.append(tuple(base + i for i in f))
                face_mat.append(slot)

        me = bpy.data.meshes.new(self.slug)
        me.from_pydata(verts, [], faces)
        for mat in mats:
            me.materials.append(mat)
        if len(me.polygons) == len(face_mat):
            for poly, mi in zip(me.polygons, face_mat):
                poly.material_index = mi
        else:
            print("WARN face count mismatch", len(me.polygons), len(face_mat))
        me.validate(verbose=False)
        me.update()

        ob = bpy.data.objects.new(self.slug, me)
        bpy.context.scene.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        # Do NOT run normals_make_consistent here: the model is many
        # overlapping closed shells, and the operator's seed-and-flood
        # propagation flips whole shells inside-out when they interpenetrate
        # (those shells then render black).  face_out() already wound every
        # polygon outward from the solid it belongs to.
        for p in me.polygons:
            p.use_smooth = False

        if DEBUG:
            for k in self.order:
                vs = self.verts[k]
                print("   part %-14s x %7.3f..%7.3f  y %7.3f..%7.3f  z %6.3f..%6.3f"
                      % (k, min(v[0] for v in vs), max(v[0] for v in vs),
                         min(v[1] for v in vs), max(v[1] for v in vs),
                         min(v[2] for v in vs), max(v[2] for v in vs)))
        return ob


# ---------------------------------------------------------------------------
# facade helpers
#   face: 'front' (-Y) | 'back' (+Y) | 'left' (-X) | 'right' (+X)
#   `plane` = outer wall coordinate on that axis
#   `o` = outward offset from the wall plane (negative = into the building)
# ---------------------------------------------------------------------------

def fbox(m, key, face, plane, ua, ub, za, zb, o0, o1):
    # Anything whose back face sits exactly on the wall plane z-fights with
    # the wall skin and renders as a black band.  Sink every such piece 4 mm
    # into the wall: invisible, and the coplanarity disappears.
    if abs(o0) < 1e-9:
        o0 = -0.004
    if face == 'front':
        m.box(key, ua, plane - o1, za, ub, plane - o0, zb)
    elif face == 'back':
        m.box(key, ua, plane + o0, za, ub, plane + o1, zb)
    elif face == 'left':
        m.box(key, plane - o1, ua, za, plane - o0, ub, zb)
    else:
        m.box(key, plane + o0, ua, za, plane + o1, ub, zb)


def wall(m, key, face, plane, th, u0, u1, z0, z1, ops=()):
    """Wall of thickness `th` with rectangular openings
    ops = [(u_a, u_b, z_a, z_b), ...] cut out of it.

    Front/back walls span the full width; side walls are inset by `th` so
    their outer face does not coincide with the front/back wall's side facet
    (coincident faces z-fight when imported)."""
    # Both ends of a side wall have to be pulled in by the thickness: at the
    # far end it would otherwise share the front/back wall's end facet, and
    # at the near end it sits exactly on that facet's plane - either way the
    # two coplanar faces z-fight into a black bar down the corner.
    if face in ('left', 'right'):
        u0 = u0 + th
        u1 = u1 - th
    prev = u0
    for (ua, ub, za, zb) in sorted(ops):
        if ua > prev + 1e-6:
            fbox(m, key, face, plane, prev, ua, z0, z1, -th, 0)
        if za > z0 + 1e-6:
            fbox(m, key, face, plane, ua, ub, z0, za, -th, 0)
        if zb < z1 - 1e-6:
            fbox(m, key, face, plane, ua, ub, zb, z1, -th, 0)
        prev = ub
    if u1 > prev + 1e-6:
        fbox(m, key, face, plane, prev, u1, z0, z1, -th, 0)


def window(m, face, plane, uc, w, za, h, shutters=False, deep=0.10):
    """Recessed sash window: frame, sill, glass set 10 cm back, meeting
    rail and centre muntin, optional shutters."""
    ua, ub = uc - w / 2.0, uc + w / 2.0
    zb = za + h
    f = 0.075
    d = deep
    fbox(m, 'trim', face, plane, ua - f, ub + f, zb, zb + f, -0.03, 0.028)
    fbox(m, 'trim', face, plane, ua - f, ua, za, zb, -0.03, 0.028)
    fbox(m, 'trim', face, plane, ub, ub + f, za, zb, -0.03, 0.028)
    fbox(m, 'trim', face, plane, ua - 0.13, ub + 0.13, za - 0.085, za,
         -0.02, 0.095)
    fbox(m, 'glass', face, plane, ua + 0.012, ub - 0.012, za + 0.012,
         zb - 0.012, -d, -d + 0.022)
    mid = za + h * 0.53
    fbox(m, 'trim', face, plane, ua + 0.012, ub - 0.012, mid - 0.026,
         mid + 0.026, -d + 0.028, -d + 0.05)
    fbox(m, 'trim', face, plane, uc - 0.018, uc + 0.018, za + 0.012,
         zb - 0.012, -d + 0.028, -d + 0.05)
    if shutters:
        sw = min(0.42, w * 0.46)
        for s0 in (ua - f - sw - 0.035, ub + f + 0.035):
            # sunk 4 mm into the wall so no face is coplanar with the siding
            fbox(m, 'shutter', face, plane, s0, s0 + sw, za - 0.02,
                 zb + 0.02, -0.004, 0.035)
            fbox(m, 'shutter', face, plane, s0 + 0.035, s0 + sw - 0.035,
                 za + 0.34, zb - 0.34, 0.030, 0.048)


def door(m, face, plane, uc, w=0.95, h=2.05, key='door_rust', knob=True,
         deep=0.20):
    """Recessed panelled door with surround, threshold and knob."""
    ua, ub = uc - w / 2.0, uc + w / 2.0
    f = 0.085
    fbox(m, 'trim', face, plane, ua - f, ub + f, h, h + f, -0.03, 0.032)
    fbox(m, 'trim', face, plane, ua - f, ua, 0.0, h, -0.03, 0.032)
    fbox(m, 'trim', face, plane, ub, ub + f, 0.0, h, -0.03, 0.032)
    fbox(m, key, face, plane, ua + 0.015, ub - 0.015, 0.02, h,
         -deep, -deep + 0.07)
    for (pz0, pz1) in ((0.26, min(0.90, h * 0.44)),
                       (max(1.10, h * 0.54), h - 0.18)):
        if pz1 - pz0 > 0.05:
            fbox(m, key, face, plane, ua + 0.10, ub - 0.10, pz0, pz1,
                 -deep + 0.07, -deep + 0.085)
    fbox(m, 'concrete', face, plane, ua - f, ub + f, 0.0, 0.035, -0.002, 0.075)
    if knob:
        fbox(m, 'brass', face, plane, ub - 0.17, ub - 0.11, 0.97, 1.03,
             -deep + 0.06, -deep + 0.14)


def attic_window(m, face, plane, uc, w, za, h):
    ua, ub = uc - w / 2.0, uc + w / 2.0
    zb = za + h
    fbox(m, 'trim', face, plane, ua - 0.065, ub + 0.065, zb, zb + 0.065,
         -0.03, 0.024)
    fbox(m, 'trim', face, plane, ua - 0.065, ua, za, zb, -0.03, 0.024)
    fbox(m, 'trim', face, plane, ub, ub + 0.065, za, zb, -0.03, 0.024)
    fbox(m, 'trim', face, plane, ua - 0.10, ub + 0.10, za - 0.065, za,
         -0.02, 0.075)
    fbox(m, 'glass', face, plane, ua + 0.012, ub - 0.012, za + 0.012,
         zb - 0.012, -0.16, -0.138)
    # inner reveal so the opening has thickness when seen from an angle
    for (ua2, ub2, za2, zb2) in ((ua, ub, zb, zb + 0.001),
                                 (ua, ub, za, za + 0.001),
                                 (ua, ua + 0.001, za, zb),
                                 (ub - 0.001, ub, za, zb)):
        fbox(m, 'interior', face, plane, ua2, ub2, za2, zb2, -0.12, -0.11)
    mid = za + h * 0.5
    fbox(m, 'trim', face, plane, ua + 0.012, ub - 0.012, mid - 0.02,
         mid + 0.02, -0.138, -0.118)


def steps(m, face, plane, uc, w, top, n=1, key='concrete', depth=0.34):
    rise = top / float(n)
    for i in range(n):
        z1 = top - rise * i
        z0 = max(0.0, z1 - rise)
        fbox(m, key, face, plane, uc - w / 2.0, uc + w / 2.0, z0, z1,
             depth * i, depth * (i + 1))


def downpipe(m, face, plane, uz, z0, z1, key='trim', r=0.055, out=0.105):
    fbox(m, key, face, plane, uz - r, uz + r, z0, z1, 0.0, out)
    for z in (z0 + 0.85, z1 - 0.95):
        fbox(m, key, face, plane, uz - r - 0.022, uz + r + 0.022, z, z + 0.05,
             0.0, out + 0.035)


def gutter(m, face, plane, u0, u1, z, key='trim', d=0.13, inside=0.22):
    """Eave gutter laid INSIDE the roof edge so the bbox is unaffected."""
    fbox(m, key, face, plane, u0, u1, z - d, z, -inside, 0.0)
    fbox(m, key, face, plane, u0, u1, z - d - 0.035, z - d, -inside - 0.03, 0.0)


def foundation(m, x0, x1, y0, y1, h=0.26, key='concrete', o=0.035):
    """Skirt band round the base.  Each of the four strips stops 2 mm short
    of its neighbours' inner planes so the corner overlaps aren't coplanar."""
    g = 0.002
    m.box(key, x0 - o, y0 - o, 0.0, x1 + o, y0 + 0.02, h)
    m.box(key, x0 - o, y1 - 0.02, 0.0, x1 + o, y1 + o, h)
    m.box(key, x0 - o, y0 + 0.02 + g, 0.0, x0 + 0.02, y1 - 0.02 - g, h)
    m.box(key, x1 - 0.02, y0 + 0.02 + g, 0.0, x1 + o, y1 - 0.02 - g, h)


def gable_vent(m, face, plane, zc, w=0.55, h=0.34, key='panel_dark'):
    """Louvred gable vent, fixed to a wall whose outward face is `plane`."""
    ua, ub = -w / 2.0, w / 2.0
    fbox(m, key, face, plane, ua, ub, zc - h / 2.0, zc + h / 2.0, 0.0, 0.035)
    fbox(m, 'trim', face, plane, ua - 0.06, ub + 0.06, zc + h / 2.0,
         zc + h / 2.0 + 0.06, 0.0, 0.06)
    fbox(m, 'trim', face, plane, ua - 0.06, ub + 0.06, zc - h / 2.0 - 0.06,
         zc - h / 2.0, 0.0, 0.06)
    fbox(m, 'trim', face, plane, ua - 0.06, ua, zc - h / 2.0, zc + h / 2.0,
         0.0, 0.06)
    fbox(m, 'trim', face, plane, ub, ub + 0.06, zc - h / 2.0, zc + h / 2.0,
         0.0, 0.06)
    n = 5
    for i in range(n):
        z0 = zc - h / 2.0 + (i + 0.35) * h / (n + 0.6)
        fbox(m, 'trim', face, plane, ua + 0.05, ub - 0.05, z0, z0 + 0.024,
             0.035, 0.062)


def railing(m, face, plane, u0, u1, z, h=1.00, key='timber', pitch=0.15):
    """Porch railing: top rail, bottom rail and balusters."""
    fbox(m, key, face, plane, u0, u1, z + h - 0.07, z + h, 0.0, 0.075)
    fbox(m, key, face, plane, u0, u1, z + 0.14, z + 0.21, 0.0, 0.055)
    n = max(2, int((u1 - u0) / pitch))
    for i in range(1, n):
        u = u0 + (u1 - u0) * i / float(n)
        fbox(m, key, face, plane, u - 0.017, u + 0.017, z + 0.20,
             z + h - 0.07, 0.0, 0.045)


def clapboard(m, face, plane, u0, u1, z0, z1, key='trim', step=0.22,
              band=0.018, out=0.02, skips=()):
    """Horizontal siding shadow lines: thin proud strips at each course."""
    z = z0 + step
    while z < z1 - 0.04:
        hole = any(a - 0.06 <= z <= b + 0.06 for (a, b) in skips)
        if not hole:
            fbox(m, key, face, plane, u0, u1, z - band, z, 0.0, out)
        z += step


def strapping(m, face, plane, uc, za, zb, key='panel_dark'):
    """Two strap hinges on an outward-swinging door."""
    for z in (za + 0.30, za + 0.72):
        fbox(m, key, face, plane, uc - 0.22, uc + 0.22, z, z + 0.045,
             -0.115, -0.095)


def quoin(m, x, y, z0, z1, w=0.10, d=0.09, n=6, key='brick'):
    """Alternating brick quoins up a corner; x,y is the outer corner."""
    step = (z1 - z0) / n
    for i in range(n):
        z = z0 + step * i
        if i % 2 == 0:
            m.box(key, x - w, y - d, z, x, y + 0.003, z + step * 0.9)
        else:
            m.box(key, x - w * 0.55, y - d, z, x, y + 0.003, z + step * 0.9)


# ---------------------------------------------------------------------------
# roofs.  All trim is kept INSIDE the given rectangle, so the caller's
# roof rectangle is exactly the model's horizontal envelope.
# ---------------------------------------------------------------------------

def roof_gable_y(m, E, y0, y1, z_eave, z_ridge, T=0.18):
    """Ridge along Y at x=0; two slopes falling to +-E in X.
    The slab's own edge faces are Trim_White, so they read as fascia and
    barge boards with no coincident geometry to z-fight."""
    m.slab('shingle', 'trim',
           [(-E, y0, z_eave), (0.0, y0, z_ridge),
            (0.0, y1, z_ridge), (-E, y1, z_eave)], T)
    m.slab('shingle', 'trim',
           [(0.0, y0, z_ridge), (E, y0, z_eave),
            (E, y1, z_eave), (0.0, y1, z_ridge)], T)
    m.box('ridge', -0.10, y0 + 0.02, z_ridge - 0.015,
          0.10, y1 - 0.02, z_ridge + 0.075)


def roof_gable_x(m, W, x0, x1, z_eave, z_ridge, T=0.18):
    """Ridge along X at y=0; two slopes falling to +-W in Y."""
    m.slab('shingle', 'trim',
           [(x0, -W, z_eave), (x1, -W, z_eave),
            (x1, 0.0, z_ridge), (x0, 0.0, z_ridge)], T)
    m.slab('shingle', 'trim',
           [(x0, W, z_eave), (x1, W, z_eave),
            (x1, 0.0, z_ridge), (x0, 0.0, z_ridge)], T)
    m.box('ridge', x0 + 0.02, -0.10, z_ridge - 0.015,
          x1 - 0.02, 0.10, z_ridge + 0.075)


def roof_hip(m, x0, x1, y0, y1, z_eave, z_ridge, rx0, rx1, T=0.18):
    """Four-slope hip roof; ridge runs along X from rx0 to rx1 at y=mid."""
    ym = (y0 + y1) * 0.5
    m.slab('shingle', 'trim',
           [(x0, y0, z_eave), (x1, y0, z_eave), (rx1, ym, z_ridge),
            (rx0, ym, z_ridge)], T)
    m.slab('shingle', 'trim',
           [(x1, y1, z_eave), (x0, y1, z_eave), (rx0, ym, z_ridge),
            (rx1, ym, z_ridge)], T)
    m.slab('shingle', 'trim',
           [(x0, y1, z_eave), (x0, y0, z_eave), (rx0, ym, z_ridge)], T)
    m.slab('shingle', 'trim',
           [(x1, y0, z_eave), (x1, y1, z_eave), (rx1, ym, z_ridge)], T)
    m.box('ridge', rx0 + 0.05, ym - 0.10, z_ridge - 0.015,
          rx1 - 0.05, ym + 0.10, z_ridge + 0.075)


def _pe(m, key, face, plane, th, pts):
    """Extrude a facade-plane polygon through the wall thickness.
    `pts` are (u, z) -- x for front/back, y for left/right."""
    if face == 'front':
        m.poly_extrude(key, pts, 1, plane, plane + th)
    elif face == 'back':
        m.poly_extrude(key, pts, 1, plane - th, plane)
    elif face == 'left':
        m.poly_extrude(key, pts, 0, plane, plane + th)
    else:
        m.poly_extrude(key, pts, 0, plane - th, plane)


def gable_end(m, key, face, plane, th, half, zb, za, hole=None):
    """Gable-end triangle: base half-width `half` at zb, apex at (0, za),
    with an optional rectangular opening (u0, u1, z0, z1) cut out of it.
    The opening is cut exactly, in four polygons, so the attic glazing is
    genuinely recessed rather than buried inside a solid panel."""
    def hw(z):
        return max(0.0, half * (za - z) / (za - zb))

    if not hole:
        _pe(m, key, face, plane, th,
            [(-hw(zb), zb), (hw(zb), zb), (0.0, za)])
        return
    hu0, hu1, hz0, hz1 = hole
    w0, w1 = hw(hz0), hw(hz1)
    _pe(m, key, face, plane, th,
        [(-hw(zb), zb), (hw(zb), zb), (w0, hz0), (-w0, hz0)])
    _pe(m, key, face, plane, th,
        [(-w0, hz0), (hu0, hz0), (hu0, hz1), (-w1, hz1)])
    _pe(m, key, face, plane, th,
        [(hu1, hz0), (w0, hz0), (w1, hz1), (hu1, hz1)])
    if za - hz1 > 1e-6:
        _pe(m, key, face, plane, th,
            [(-w1, hz1), (w1, hz1), (0.0, za)])


def hip_levels(z_plate, half_depth, overhang, slope, T):
    """Eave and ridge heights for a hip whose top surface sits on the plate
    at the wall line.  Returns (z_eave_at_edge, z_ridge)."""
    z_eave = z_plate + T - overhang * slope
    return z_eave, z_eave + half_depth * slope


def gable_levels(z_plate, W, E, slope, T):
    """Same idea for a gable: top surface meets plate + T at the wall line."""
    z_eave = z_plate + T - (E - W) * slope
    return z_eave, z_eave + E * slope


# ---------------------------------------------------------------------------
# model 1: house_small_gable   11 x 9 m
# ---------------------------------------------------------------------------

def build_small_gable():
    m = Model('house_small_gable')
    WX = 5.10                    # wall half-width
    YF, YB = -3.60, 3.60
    TH = 0.22
    ZE = 2.95                    # top plate
    S, T = 0.75, 0.18
    E = 5.50                     # roof half width  -> 11.00
    RY0, RY1 = -4.00, 4.00       # roof y extents   -> 8.00 (+ porch = 9.00)
    z_eave, z_ridge = gable_levels(ZE, WX, E, S, T)

    # --- walls -------------------------------------------------------------
    wall(m, 'siding_blue', 'front', YF, TH, -WX, WX, 0.0, ZE,
         [(-4.10, -3.02, 0.95, 2.42), (-0.48, 0.48, 0.0, 2.08),
          (3.02, 4.10, 0.95, 2.42)])
    wall(m, 'siding_blue', 'back', YB, TH, -WX, WX, 0.0, ZE,
         [(-1.35, -0.45, 1.05, 2.15), (1.30, 2.20, 1.05, 2.15)])
    for face, plane in (('left', -WX), ('right', WX)):
        wall(m, 'siding_blue', face, plane, TH, YF, YB, 0.0, ZE,
             [(-2.45, -1.50, 1.05, 2.15), (1.45, 2.40, 1.05, 2.15)])

    # gable ends (triangle from plate to roof underside), front one pierced
    # for the attic window
    gable_end(m, 'siding_blue', 'front', YF, TH, WX, ZE, ZE + WX * S,
              hole=(-0.45, 0.45, 4.44, 5.50))
    gable_end(m, 'siding_blue', 'back', YB, TH, WX, ZE, ZE + WX * S)

    # corner boards: proud of BOTH faces so nothing is coplanar
    for sx in (-1, 1):
        x = sx * WX
        # Corner boards stay 6 mm INSIDE the wall plane: proud in Y only.
        # Anything sticking out past the corner becomes a knife-edge sliver
        # that reads as a black line at oblique angles.
        xa = x - sx * 0.075
        xb = x - sx * 0.006
        m.box('trim', min(xa, xb), YF - 0.022, 0.0, max(xa, xb), YF + 0.07, ZE)
        m.box('trim', min(xa, xb), YB - 0.07, 0.0, max(xa, xb), YB + 0.022, ZE)

    # clapboard courses on the long walls (skipping the openings)
    clapboard(m, 'front', YF, -WX, WX, 0.26, ZE,
              skips=[(0.93, 2.44), (0.0, 2.10)])
    clapboard(m, 'back', YB, -WX, WX, 0.26, ZE,
              skips=[(1.03, 2.17)])
    for face, plane in (('left', -WX), ('right', WX)):
        clapboard(m, face, plane, YF, YB, 0.26, ZE,
                  skips=[(1.03, 2.17)])

    # --- roof ---------------------------------------------------------------
    roof_gable_y(m, E, RY0, RY1, z_eave, z_ridge, T)
    gutter(m, 'left', -E, RY0, RY1, z_eave - 0.01)
    gutter(m, 'right', E, RY0, RY1, z_eave - 0.01)

    # --- windows + door ------------------------------------------------------
    window(m, 'front', YF, -3.40, 1.02, 0.95, 1.47, shutters=True)
    window(m, 'front', YF, 3.40, 1.02, 0.95, 1.47, shutters=True)
    door(m, 'front', YF, 0.0, 0.94, 2.08, 'door_rust')
    strapping(m, 'front', YF, 0.0, 0.0, 2.08)
    # porch lantern beside the door
    m.box('panel_dark', -1.06, YF - 0.07, 2.02, -0.90, YF, 2.24)
    m.box('lamp', -1.04, YF - 0.115, 2.05, -0.92, YF - 0.06, 2.21)
    for uc in (-0.90, 1.72):
        window(m, 'back', YB, uc, 0.86, 1.05, 1.10)
    for face, plane in (('left', -WX), ('right', WX)):
        for uc in (-1.98, 1.92):
            window(m, face, plane, uc, 0.90, 1.05, 1.10)
    attic_window(m, 'front', YF, 0.0, 0.80, 4.55, 0.94)
    gable_vent(m, 'back', YB, 4.75, 0.62, 0.38)

    # --- covered timber porch -----------------------------------------------
    PZ = 0.18
    PX = 2.10
    PY = -4.70                   # deck front edge; one step to -5.00
    m.box('timber', -PX, PY, 0.0, PX, YF, PZ)
    m.box('timber', -PX - 0.06, PY - 0.03, 0.0, PX + 0.06, PY + 0.20, PZ - 0.02)
    for x in (-PX + 0.14, PX - 0.14):
        m.box('timber', x - 0.075, PY + 0.10, PZ, x + 0.075, PY + 0.25, 2.46)
        m.box('trim', x - 0.10, PY + 0.075, PZ, x + 0.10, PY + 0.28, PZ + 0.16)
    m.box('timber', -PX + 0.02, PY + 0.10, 2.46, PX - 0.02, PY + 0.25, 2.60)
    m.slab('shingle', 'trim',
           [(-PX - 0.22, YF + 0.02, 2.86), (PX + 0.22, YF + 0.02, 2.86),
            (PX + 0.22, PY - 0.16, 2.55), (-PX - 0.22, PY - 0.16, 2.55)],
           0.12)
    m.box('trim', -PX - 0.24, PY - 0.18, 2.37, PX + 0.24, PY - 0.10, 2.57)
    # railings either side of the steps
    railing(m, 'front', PY - 0.01, -PX + 0.22, -0.78, PZ)
    railing(m, 'front', PY - 0.01, 0.78, PX - 0.22, PZ)
    steps(m, 'front', PY - 0.03, 0.0, 1.50, PZ, n=1, depth=0.30)

    # --- foundation, downpipes, chimney --------------------------------------
    foundation(m, -WX, WX, YF, YB, 0.26)
    for face, plane, uz in (('left', -WX, YB - 0.30), ('right', WX, YB - 0.30)):
        downpipe(m, face, plane, uz, 0.24, 2.55)

    chx, chy = -1.05, 2.25
    m.box('brick_dark', chx - 0.36, chy - 0.36, 0.0, chx + 0.36, chy + 0.36, 7.30)
    m.box('brick_dark', chx - 0.45, chy - 0.45, 7.30, chx + 0.45, chy + 0.45, 7.44)
    m.box('interior', chx - 0.20, chy - 0.20, 7.44, chx + 0.20, chy + 0.20, 7.62)
    return m


# ---------------------------------------------------------------------------
# model 2: house_two_storey   12 x 10 m
# ---------------------------------------------------------------------------

def build_two_storey():
    m = Model('house_two_storey')
    WX, WY = 5.55, 4.55
    YF, YB = -4.55, 4.55
    TH = 0.24
    Z1 = 3.10                    # brick / siding break
    ZE = 6.15                    # top plate
    S, T = 0.45, 0.18
    E, W = 6.00, 5.00            # roof half extents -> 12.00 x 10.00
    z_eave, z_ridge = gable_levels(ZE, WY, W, S, T)

    # --- lower storey: red brick -------------------------------------------
    wall(m, 'brick', 'front', YF, TH, -WX, WX, 0.0, Z1,
         [(-3.55, -2.35, 0.80, 2.40), (-1.25, -0.05, 0.0, 2.30),
          (2.35, 3.55, 0.80, 2.40)])
    wall(m, 'brick', 'back', YB, TH, -WX, WX, 0.0, Z1,
         [(-3.30, -2.20, 1.05, 2.35), (1.55, 2.65, 1.05, 2.35)])
    for face, plane in (('left', -WX), ('right', WX)):
        wall(m, 'brick', face, plane, TH, YF, YB, 0.0, Z1,
             [(-1.65, -0.45, 1.05, 2.35), (1.55, 2.75, 1.05, 2.35)])

    # --- upper storey: white horizontal siding ------------------------------
    wall(m, 'siding_white', 'front', YF, TH, -WX, WX, Z1, ZE,
         [(-3.68, -2.28, 3.60, 5.35), (2.28, 3.68, 3.60, 5.35)])
    wall(m, 'siding_white', 'back', YB, TH, -WX, WX, Z1, ZE,
         [(-3.32, -2.12, 3.70, 5.30), (0.08, 1.28, 3.70, 5.30),
          (2.58, 3.72, 3.70, 5.30)])
    for face, plane in (('left', -WX), ('right', WX)):
        wall(m, 'siding_white', face, plane, TH, YF, YB, Z1, ZE,
             [(-1.72, -0.52, 3.70, 5.25), (1.48, 2.68, 3.70, 5.25)])

    # gable ends at +-X
    for x0, x1 in ((-WX, -WX + TH), (WX - TH, WX)):
        m.poly_extrude('siding_white',
                       [(-WY, ZE), (WY, ZE), (0.0, ZE + WY * S)], 0, x0, x1)

    # storey band + corner boards
    for face, plane in (('front', YF), ('back', YB)):
        fbox(m, 'trim', face, plane, -WX, WX, Z1 - 0.10, Z1 + 0.02, 0.0, 0.065)
    for face, plane in (('left', -WX), ('right', WX)):
        fbox(m, 'trim', face, plane, YF, YB, Z1 - 0.10, Z1 + 0.02, 0.0, 0.065)
    for sx in (-1, 1):
        x = sx * WX
        # Corner boards stay 6 mm INSIDE the wall plane: proud in Y only.
        # Anything sticking out past the corner becomes a knife-edge sliver
        # that reads as a black line at oblique angles.
        xa = x - sx * 0.075
        xb = x - sx * 0.006
        m.box('trim', min(xa, xb), YF - 0.022, 0.0, max(xa, xb), YF + 0.07, ZE)
        m.box('trim', min(xa, xb), YB - 0.07, 0.0, max(xa, xb), YB + 0.022, ZE)

    # --- roof ----------------------------------------------------------------
    roof_gable_x(m, W, -E, E, z_eave, z_ridge, T)
    gutter(m, 'front', YF - 0.0, -E, E, z_eave - 0.01, inside=0.22)
    gutter(m, 'back', YB + 0.0, -E, E, z_eave - 0.01, inside=0.22)

    # --- dormer above the entry ---------------------------------------------
    DX = 1.15
    DY = -3.35
    DTH = 0.16
    DZ0, DZ1 = 6.30, 7.55
    wall(m, 'siding_white', 'front', DY, DTH, -DX, DX, DZ0, DZ1,
         [(-0.55, 0.55, 6.78, 7.40)])
    # side cheeks stop 4 mm inside the roof slabs' outer plane (ndx), so the
    # slab edge and the cheek never share a surface
    for sx in (-1, 1):
        x = sx * DX
        xo = sx * (DX + 0.004)
        m.box('siding_white', min(x, xo), DY - DTH, DZ0, max(x, xo),
              DY + 1.40, DZ1)
        m.box('trim', min(x - sx * 0.07, x), DY - DTH - 0.02, DZ0,
              max(x - sx * 0.07, x), DY - DTH + 0.06, DZ1)
    m.box('trim', -DX, DY - DTH, DZ0 - 0.06, DX, DY + 1.40, DZ0)
    window(m, 'front', DY - DTH, 0.0, 1.00, 6.82, 0.55, deep=0.09)
    ndx, ndy0, ndy1 = DX + 0.16, DY - DTH - 0.26, DY + 1.10
    nzr, nze = 8.02, 7.50
    # start the roof slabs 5 mm behind the gable triangle's front face, so
    # the two never share a plane (that seam rendered as a black chevron)
    ny0 = ndy0 + 0.045
    m.slab('shingle', 'trim',
           [(-ndx, ny0, nze), (0.0, ny0, nzr),
            (0.0, ndy1, nzr), (-ndx, ndy1, nze)], 0.12)
    m.slab('shingle', 'trim',
           [(0.0, ny0, nzr), (ndx, ny0, nze),
            (ndx, ndy1, nze), (0.0, ndy1, nzr)], 0.12)
    m.box('ridge', -0.07, ny0, nzr - 0.02, 0.07, ndy1, nzr + 0.05)
    m.poly_extrude('siding_white', [(-ndx, nze), (ndx, nze), (0.0, nzr)],
                   1, ndy0, ndy0 + 0.050)

    # --- windows + door ------------------------------------------------------
    for uc in (-2.98, 2.98):
        window(m, 'front', YF, uc, 1.20, 0.85, 1.55, shutters=True)
        window(m, 'front', YF, uc, 1.40, 3.60, 1.75, shutters=True)
    for uc in (-2.72, 0.68, 3.15):
        window(m, 'back', YB, uc, 1.15, 3.70, 1.55)
    for uc in (-2.75, 2.10):
        window(m, 'back', YB, uc, 1.20, 0.85, 1.55)
    for face, plane in (('left', -WX), ('right', WX)):
        for uc in (-1.10, 2.10):
            window(m, face, plane, uc, 1.15, 1.05, 1.30)
            window(m, face, plane, uc, 1.15, 3.70, 1.55)
    door(m, 'front', YF, -0.62, 1.05, 2.30, 'door_navy')

    # --- concrete stoop ------------------------------------------------------
    m.box('concrete', -1.45, -4.98, 0.0, 1.10, YF, 0.52)
    m.box('concrete', -1.52, -5.00, 0.50, 1.17, -4.94, 0.58)

    # --- rear chimney --------------------------------------------------------
    m.box('brick_dark', -0.55, YB - 0.34, 0.0, 0.55, YB + 0.42, 8.20)
    m.box('brick_dark', -0.63, YB - 0.42, 8.20, 0.63, YB + 0.42, 8.36)
    m.box('interior', -0.20, YB - 0.10, 8.36, 0.20, YB + 0.16, 8.54)

    # --- downpipes -----------------------------------------------------------
    for sx in (-1, 1):
        downpipe(m, 'front', YF, sx * (WX - 0.30), 0.0, 5.95)
    return m


# ---------------------------------------------------------------------------
# model 3: house_ranch_garage   18 x 12 m
# ---------------------------------------------------------------------------

def build_ranch():
    m = Model('house_ranch_garage')
    WX = 8.70                    # overall wall half width
    GX = -2.55                   # garage / living dividing wall
    YF, YB = -5.35, 5.70         # living block walls
    GYF = -5.85                  # garage projects 0.5 m forward
    TH = 0.24
    ZE = 2.95                    # living plate
    ZG = 2.62                    # garage plate
    T = 0.18

    # garage roof: low mono-pitch (the brief asks for a flat-ish roof).  A
    # hipped roof here would put its ridge above the main roof's underside
    # in the overlap and poke through as a notch, so the wing gets a shed
    # roof sloping away from the house instead.
    gx0, gx1 = -9.00, -2.50       # right end tucks under the main roof
    gy0, gy1 = -6.00, 6.00
    m.slab('shingle', 'trim',
           [(gx0, gy0, 2.70), (gx1, gy0, 2.90),
            (gx1, gy1, 2.90), (gx0, gy1, 2.70)], 0.16)

    # living roof rect
    lx0, lx1 = -2.72, 9.00
    ly0, ly1 = -5.75, 6.00
    lz_eave, lz_ridge = hip_levels(ZE, (ly1 - ly0) / 2.0, YF - ly0, 0.22, T)
    roof_hip(m, lx0, lx1, ly0, ly1, lz_eave, lz_ridge, -2.10, 6.45, T)

    # --- living block --------------------------------------------------------
    # three picture windows in a row on the living front, which starts at
    # GX (-2.55) and ends at the entry door.  Sills sit above the brick
    # wainscot so the veneer can run unbroken round this elevation.
    pics = (-1.75, 0.05, 1.85)
    picw = 1.25
    front_ops = [(c - picw / 2, c + picw / 2, 1.35, 2.40) for c in pics]
    front_ops.append((3.35, 4.45, 0.0, 2.12))

    wall(m, 'siding_cream', 'front', YF, TH, GX, WX, 0.0, ZE, front_ops)
    wall(m, 'siding_cream', 'back', YB, TH, GX, WX, 0.0, ZE,
         [(-1.70, -0.70, 1.00, 2.25), (0.425, 1.475, 1.00, 2.25),
          (3.675, 4.725, 1.00, 2.25), (7.10, 8.10, 0.0, 2.10)])
    wall(m, 'siding_cream', 'right', WX, TH, YF, YB, 0.0, ZE,
         [(-2.60, -1.55, 1.00, 2.25), (1.55, 2.60, 1.00, 2.25)])

    # brick veneer on the lower band of the front + exposed side.  The veneer
    # is deliberately 4 mm proud of the window/door surrounds (which sit
    # 0.028-0.032 out) so no two coplanar faces can z-fight.
    bands = [(GX, 3.35), (4.45, WX)]          # gap = the entry door
    for a, b in bands:
        fbox(m, 'brick', 'front', YF, a, b, 0.0, 1.15, -0.004, 0.040)
        fbox(m, 'trim', 'front', YF, a, b, 1.15, 1.27, -0.004, 0.075)
    fbox(m, 'brick', 'front', YF, GX, WX, 1.06, 1.15, -0.004, 0.046)
    fbox(m, 'brick', 'right', WX, YF, YB, 0.0, 1.15, -0.004, 0.040)
    fbox(m, 'trim', 'right', WX, YF, YB, 1.15, 1.27, -0.004, 0.075)
    for y in (YF, YB):
        quoin(m, GX, y - (0.02 if y < 0 else -0.02), 0.0, 1.15, key='brick')

    # --- garage --------------------------------------------------------------
    gops = [(-7.35, -2.95, 0.0, 2.30)]      # stays clear of the GX wall
    wall(m, 'brick', 'front', GYF, TH, -WX, GX, 0.0, ZG, gops)
    wall(m, 'brick', 'back', YB, TH, -WX, GX, 0.0, ZG, [])
    wall(m, 'brick', 'left', -WX, TH, GYF, YB, 0.0, ZG, [])
    # the dividing wall between garage and house
    wall(m, 'brick', 'right', GX, TH, GYF, YB, 0.0, ZG + 0.15, [])
    gu0, gu1 = -7.28, -3.02
    fbox(m, 'garage', 'front', GYF, gu0, gu1, 0.02, 2.24, -0.15, -0.08)
    for i in range(1, 6):
        z = 0.02 + 2.22 * i / 6.0
        fbox(m, 'garage', 'front', GYF, gu0, gu1, z - 0.045, z + 0.045,
             -0.17, -0.15)
    for (a, b) in ((-7.45, gu0), (gu1, -2.85)):
        fbox(m, 'trim', 'front', GYF, a, b, 0.0, 2.42, -0.02, 0.07)
    fbox(m, 'trim', 'front', GYF, -7.45, -2.85, 2.42, 2.56, -0.02, 0.10)
    # door hardware
    fbox(m, 'panel_dark', 'front', GYF, gu0 + 0.10, gu0 + 0.55, 0.85, 0.93,
         -0.17, -0.10)
    for i in range(4):
        z = 0.30 + 0.55 * i
        for u in (gu0 + 0.06, gu1 - 0.06):
            fbox(m, 'panel_dark', 'front', GYF, u - 0.05, u + 0.05, z, z + 0.10,
                 -0.17, -0.11)
    fbox(m, 'concrete', 'front', GYF, -7.55, -2.72, 0.0, 0.07, -0.002, 0.15)

    # --- windows + doors -----------------------------------------------------
    for c in pics:
        window(m, 'front', YF, c, picw, 1.35, 1.05, deep=0.11)
    door(m, 'front', YF, 3.90, 1.05, 2.12, 'door_rust')
    for uc in (-1.20,):
        window(m, 'back', YB, uc, 1.00, 1.00, 1.25)
    for uc in (-2.05, 2.05):
        window(m, 'right', WX, uc, 1.05, 1.00, 1.25)
    door(m, 'back', YB, 7.60, 1.00, 2.10, 'door_teal')
    for uc in (0.95, 4.20):
        window(m, 'back', YB, uc, 1.05, 1.00, 1.25, shutters=True)

    # --- entry stoop, foundation, downpipes, chimney -------------------------
    # stoop overlaps the wall by 2 mm only, and its base slab is kept 2 mm
    # inside the stoop's sides, so no two surfaces are coplanar
    m.box('concrete', 3.15, -5.68, 0.0, 4.65, YF - 0.002, 0.35)
    m.box('concrete', 3.08, -5.73, 0.0, 4.72, -5.68, 0.14)
    foundation(m, GX, WX, YF, YB, 0.24)
    foundation(m, -WX, GX, GYF, YB, 0.24)
    for sx in (-1, 1):
        downpipe(m, 'left' if sx < 0 else 'right', sx * WX, YB - 0.28,
                 0.24, 2.35)
    downpipe(m, 'right', WX, YF + 0.30, 0.24, 2.55)

    m.box('brick_dark', 5.55, 0.30, 0.0, 6.35, 1.10, 4.60)
    m.box('brick_dark', 5.47, 0.22, 4.60, 6.43, 1.18, 4.74)
    m.box('interior', 5.75, 0.50, 4.74, 6.15, 0.90, 4.88)
    return m


# ---------------------------------------------------------------------------
# model 4: house_motel_row   30 x 9 m
# ---------------------------------------------------------------------------

def build_motel():
    """Single-storey motor-court row: six rooms behind a deep covered
    walkway, a shallow shed roof falling toward the street on timber posts,
    and a taller brick office block at the +X end that breaks the 30 m run.

    Envelope is pinned to the 30 x 9 m lot the town placer fits:
    x -15.00..15.00, y -4.50..4.50.  Rooms sit at y 0.20..4.30, the walkway
    covers the 3.1 m in front of them, and the roof overhangs both.
    """
    m = Model('house_motel_row')
    XR0, XR1 = -15.00, 11.14     # row roof: 0.30 eave past the gable wall,
                                 # far end buried in the office's west wall
    XW0 = -14.70                 # gable wall outer plane
    XO0, XO1 = 10.90, 14.90      # office west / east wall planes; the east
                                 # one sits 0.10 in so the side window's sill
                                 # lands on x = 15.00 and not 0.09 past it
    YF, YB = 0.20, 4.30          # room front / rear wall planes
    TH = 0.26
    YWLK = -2.95                 # walkway slab front edge
    YPST = -2.78                 # post centre line
    YRF, YRB = -3.10, 4.50       # roof front / rear eaves (rear = bbox max y)
    YAP = -4.50                  # kerb front edge (bbox min y)
    ZEAVE, ZBACK = 3.10, 4.00    # roof top at the front / rear eave (6.8 deg)
    RT = 0.16
    WZ, SZ, AZ = 0.13, 0.09, 0.04   # walkway / step / apron tops
    YOF, YOB = -3.90, 4.40       # office front / back: it projects 0.8 m
                                 # proud of the row's roof eave, and its back
                                 # stops 10 cm inside the rear envelope so
                                 # the downpipe on it still clears y = 4.50
    HO = 4.55                    # office wall top

    def rtop(y):
        return ZEAVE + (y - YRF) * (ZBACK - ZEAVE) / (YRB - YRF)

    def rbot(y):
        return rtop(y) - RT

    # Wall tops follow the highest roof underside over each wall, then run
    # 2 cm up into the slab: every wall closes against the roof with no gap
    # and none of them pushes out through the roof's top surface.
    HF = rbot(YF + TH) + 0.02
    HB = rbot(YB) + 0.02
    HIP = rbot(YPST) + 0.03

    bays = [-12.6, -8.4, -4.2, 0.0, 4.2, 8.4]
    posts = [-14.70 + 4.20 * i for i in range(7)]

    # --- room shell ---------------------------------------------------------
    fops = []
    for c in bays:
        fops.append((c - 1.62, c - 0.48, 0.0, 2.16))
        fops.append((c + 0.30, c + 1.70, 0.98, 2.08))
    bops = [(c - 0.55, c + 0.55, 1.35, 2.27) for c in bays]
    wall(m, 'stucco', 'front', YF, TH, XW0, XR1, 0.0, HF, fops)
    wall(m, 'stucco', 'back', YB, TH, XW0, XR1, 0.0, HB, bops)

    # Left end wall: a wedge under the falling roof, extruded as one sloped
    # polygon so its top follows the roof.  It runs 4 mm into the front and
    # back walls rather than butting them, so no two faces are coplanar.
    ye0, ye1 = YF + TH - 0.004, YB - TH + 0.004
    m.poly_extrude('stucco',
                   [(ye0, 0.0), (ye1, 0.0), (ye1, rbot(ye1) + 0.02),
                    (ye0, rbot(ye0) + 0.02)], 0, XW0, XW0 + TH)
    # louvred vent high on that end wall
    for k in range(3):
        z = 2.62 + 0.13 * k
        m.box('panel_dark', XW0 - 0.03, 1.70, z, XW0 + 0.004, 2.60, z + 0.09)

    # --- shed roof over rooms + walkway -------------------------------------
    m.slab('shingle', 'trim',
           [(XR0, YRF, ZEAVE), (XR1, YRF, ZEAVE),
            (XR1, YRB, ZBACK), (XR0, YRB, ZBACK)], RT)

    # --- covered walkway ----------------------------------------------------
    # The slab runs 10 cm into the wall so the floor reaches the door reveals
    # instead of leaving a trench in front of each door.
    m.box('concrete', XW0, YWLK, 0.0, XO0 + 0.04, YF + 0.10, WZ)
    m.box('concrete', XW0, YWLK - 0.07, 0.0, XO0 + 0.04, YWLK - 0.002, SZ)
    # posts on the room boundaries: plinth + shaft + capital
    for x in posts:
        m.box('timber', x - 0.085, YPST - 0.085, WZ - 0.02,
              x + 0.085, YPST + 0.085, HIP)
        m.box('concrete', x - 0.14, YPST - 0.14, 0.0,
              x + 0.14, YPST + 0.14, WZ + 0.12)
        m.box('timber', x - 0.12, YPST - 0.12, HIP - 0.20,
              x + 0.12, YPST + 0.12, HIP + 0.01)
    # head beam tying the posts together under the eave
    m.box('timber', posts[0] - 0.10, YPST - 0.07, rbot(YPST) - 0.16,
          posts[-1] + 0.10, YPST + 0.07, rbot(YPST) + 0.02)
    # exposed rafter tails at 1.4 m centres: without them the roof edge is
    # one featureless white band and the overhang has no visible structure.
    # They sit between the posts rather than on them, so the two rhythms
    # (1.4 m rafters, 4.2 m columns) read as separate layers.
    RA0 = XR0 + 0.10           # the end tails stop inside the eave, so no
    RA1 = XR1 - 0.10           # timber sets the model's x envelope
    nraf = int(round((RA1 - RA0) / 1.40))
    for i in range(nraf + 1):
        x = RA0 + (RA1 - RA0) * i / float(nraf)
        m.box('timber', x - 0.042, YRF + 0.19, rbot(YRF + 0.19) - 0.09,
              x + 0.042, YPST - 0.02, rbot(YPST) + 0.01)
    # gutter slung under the front eave, clear of the rafter tails
    m.box('trim', XR0 + 0.01, YRF + 0.01, rbot(YRF) - 0.13, XR1 - 0.01,
          YRF + 0.19, rbot(YRF) + 0.004)

    # --- approach apron + kerb ----------------------------------------------
    m.box('concrete', XW0, YAP, 0.0, XO1 - 0.01, YWLK - 0.08, AZ)
    m.box('concrete', XW0, YAP, 0.0, XO1 - 0.01, YAP + 0.16, 0.14)

    # --- room doors, windows, numbers, porch lights -------------------------
    for c in bays:
        door(m, 'front', YF, c - 1.05, 1.10, 2.16, 'door_teal')
        window(m, 'front', YF, c + 1.00, 1.30, 0.98, 1.10, deep=0.11)
        # room number plate over the door, clear of the door head trim
        m.box('trim', c - 1.42, YF - 0.04, 2.34, c - 0.68, YF - 0.004, 2.66)
        m.box('panel_dark', c - 1.33, YF - 0.05, 2.40, c - 0.77, YF - 0.04,
              2.60)
        # porch light on the pier between door and window
        m.box('panel_dark', c - 0.16, YF - 0.075, 2.08, c + 0.02, YF, 2.26)
        m.box('lamp', c - 0.135, YF - 0.115, 2.11, c - 0.005, YF - 0.075,
              2.23)
        window(m, 'back', YB, c, 1.10, 1.35, 0.92)
        # A/C condenser under each window: the detail that says "motel" from
        # ten metres away, and it breaks the empty wall between the bays.
        ax = c + 1.00
        m.box('panel_dark', ax - 0.44, YF - 0.30, WZ, ax + 0.44, YF - 0.02,
              WZ + 0.62)
        m.box('trim', ax - 0.36, YF - 0.315, WZ + 0.12, ax + 0.36, YF - 0.30,
              WZ + 0.46)

    # --- walkway furniture --------------------------------------------------
    # Six identical door/window/AC bays in a row read as a repeating pattern
    # rather than a place.  Machines in the nook where the office block meets
    # the room row break the run without covering a door or a window.
    def machine(x0, x1, y0, y1, z1, key_body, key_face, face='-x'):
        m.box(key_body, x0, y0, WZ, x1, y1, z1)
        if face == '-x':
            m.box(key_face, x0 - 0.012, y0 + 0.09, WZ + 0.30, x0,
                  y1 - 0.09, z1 - 0.26)
        else:
            m.box(key_face, x0 + 0.09, y0 - 0.012, WZ + 0.30, x1 - 0.09,
                  y0, z1 - 0.26)

    # facing -X, against the office block's west return wall
    machine(10.46, 10.88, -1.42, -0.58, WZ + 1.88, 'panel_dark', 'lamp')
    machine(10.44, 10.88, -0.44, 0.30, WZ + 1.64, 'door_teal', 'panel_dark')
    # ice machine on the far end, facing +X down the walkway
    machine(-14.66, -14.22, 1.86, 2.68, WZ + 1.22, 'trim', 'panel_dark',
            face='+x')
    # Bench under the middle bay's window, clear of the post at x=2.10.
    # Seat, slatted back against the wall side, and two dark steel legs.
    BY0, BY1 = YF - 0.34, YF - 0.82      # back edge / front edge
    m.box('timber', 0.42, BY0, WZ + 0.38, 1.82, BY1, WZ + 0.46)
    for k in range(3):
        z = WZ + 0.50 + 0.095 * k
        m.box('timber', 0.42, BY0, z, 1.82, BY0 + 0.05, z + 0.075)
    for x in (0.51, 1.73):
        m.box('panel_dark', x - 0.03, BY0 + 0.03, WZ, x + 0.03,
              BY1 - 0.05, WZ + 0.38)

    # --- rear plinth + downpipes --------------------------------------------
    m.box('concrete', XW0 - 0.01, YB - 0.03, 0.0, XO0, YB + 0.035, 0.24)
    for x in (-14.40, -4.10, 6.50):
        downpipe(m, 'back', YB, x, 0.13, HB - 0.06, out=0.06)

    # --- rooftop plant on the shed roof -------------------------------------
    # Condensers sit on short timber bearers that take up the roof pitch; a
    # flat box pushed straight onto a 7-degree slab sinks in at one end.
    for x in (-10.2, -1.6, 5.0):
        y0, y1 = 2.30, 3.30
        z0 = rtop(y1) + 0.02
        m.box('panel_dark', x, y0, z0, x + 1.05, y1, z0 + 0.52)
        m.box('roof_flat', x + 0.06, y0 + 0.06, z0 + 0.52, x + 0.99,
              y1 - 0.06, z0 + 0.57)
        for yy in (y0 + 0.12, y1 - 0.12):
            m.box('timber', x + 0.04, yy - 0.05, rtop(yy) - 0.06,
                  x + 1.01, yy + 0.05, rtop(yy) + 0.03)
    # a pair of plumbing vents through the rear of the roof
    for x in (-6.3, 2.6):
        yv = 3.90
        m.box('trim', x - 0.06, yv - 0.06, rtop(yv) - 0.05, x + 0.06,
              yv + 0.06, rtop(yv) + 0.46)

    # --- office block (taller, brick, flat-parapet roof) --------------------
    wall(m, 'brick', 'front', YOF, TH, XO0, XO1, 0.0, HO,
         [(11.30, 12.70, 0.0, 2.30), (13.05, 14.75, 0.98, 2.40)])
    wall(m, 'brick', 'back', YOB, TH, XO0, XO1, 0.0, HO,
         [(12.55, 13.55, 1.30, 2.30)])
    wall(m, 'brick', 'left', XO0, TH, YOF, YOB, 0.0, HO, [])
    wall(m, 'brick', 'right', XO1, TH, YOF, YOB, 0.0, HO,
         [(-0.40, 0.70, 1.10, 2.30), (2.05, 3.15, 1.10, 2.30)])

    door(m, 'front', YOF, 12.00, 1.40, 2.30, 'door_navy', knob=False)
    window(m, 'front', YOF, 13.90, 1.70, 0.98, 1.42)
    for uc in (0.15, 2.60):
        window(m, 'right', XO1, uc, 1.10, 1.10, 1.20)
    window(m, 'back', YOB, 13.05, 1.00, 1.30, 1.00)

    # projecting entrance canopy over the office door, on two tie rods
    m.slab('trim', 'panel_dark',
           [(11.20, YOF + 0.015, 3.24), (14.80, YOF + 0.015, 3.24),
            (14.80, YOF - 0.50, 3.06), (11.20, YOF - 0.50, 3.06)], 0.10)
    for x in (11.30, 14.70):
        m.box('panel_dark', x - 0.025, YOF - 0.46, 3.06, x + 0.025,
              YOF - 0.41, 3.58)
        m.box('panel_dark', x - 0.02, YOF - 0.44, 3.50, x + 0.02, YOF + 0.02,
              3.58)
    # Signboard above the canopy: dark field with a raised white box, then a
    # pair of dark bands set on it.  A plain white band read as a blank,
    # unlit slab; breaking it into lettering-shaped bars is what makes it
    # read as a motel sign at this distance.
    m.box('panel_dark', 11.16, YOF - 0.07, 3.60, 14.84, YOF - 0.004, 4.14)
    m.box('trim', 11.30, YOF - 0.085, 3.70, 14.70, YOF - 0.066, 4.02)
    for i, (a, b_) in enumerate(((11.52, 12.62), (12.92, 14.48))):
        m.box('panel_dark', a, YOF - 0.096, 3.78, b_, YOF - 0.084, 3.94)
    # crown moulding so the signboard sits on the wall rather than floating
    m.box('trim', 11.12, YOF - 0.10, 4.14, 14.88, YOF + 0.004, 4.20)
    m.box('trim', 11.12, YOF - 0.10, 3.54, 14.88, YOF + 0.004, 3.60)

    # flat roof deck + parapet ring, every member 2-4 mm clear of its
    # neighbours so no two faces are coplanar
    m.box('roof_flat', XO0 + 0.02, YOF + 0.02, HO, XO1 - 0.02, YOB - 0.02,
          HO + 0.07)
    m.box('brick', XO0 + 0.004, YOF + 0.004, HO, XO1 - 0.004, YOF + 0.30,
          HO + 0.40)
    m.box('brick', XO0 + 0.004, YOB - 0.30, HO, XO1 - 0.004, YOB - 0.004,
          HO + 0.40)
    m.box('brick', XO0 + 0.004, YOF + 0.304, HO, XO0 + 0.30, YOB - 0.304,
          HO + 0.40)
    m.box('brick', XO1 - 0.30, YOF + 0.304, HO, XO1 - 0.004, YOB - 0.304,
          HO + 0.40)
    m.box('trim', XO0 - 0.004, YOF - 0.006, HO + 0.34, XO1 + 0.004,
          YOF + 0.06, HO + 0.406)
    m.box('trim', XO0 - 0.004, YOB - 0.06, HO + 0.34, XO1 + 0.004,
          YOB + 0.006, HO + 0.406)
    m.box('trim', XO0 - 0.004, YOF + 0.064, HO + 0.34, XO0 + 0.06,
          YOB - 0.064, HO + 0.406)
    m.box('trim', XO1 - 0.06, YOF + 0.064, HO + 0.34, XO1 + 0.004,
          YOB - 0.064, HO + 0.406)
    # out + 0.035 (the bracket head) must stay inside the 4.50 rear envelope
    downpipe(m, 'back', YOB, 12.00, 0.16, HO - 0.10, out=0.06)

    return m


# ---------------------------------------------------------------------------
# scene / export / render / verify
# ---------------------------------------------------------------------------

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _MATS.clear()                # datablocks from the old file are gone
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    return sc


def measure(ob):
    me = ob.data
    mw = ob.matrix_world
    pts = [mw @ v.co for v in me.vertices]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    return mn, mx, len(me.vertices), len(me.polygons), tris


def render_previews(slug, ob, mn, mx):
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 960
    sc.render.resolution_y = 640
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'

    world = bpy.data.worlds.new("W")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.55, 0.68, 0.85, 1.0)
    bg.inputs['Strength'].default_value = 1.2

    # ground card for contact shadow
    gm = bpy.data.meshes.new("ground")
    gw, gh = (mx.x - mn.x) * 1.6 + 10, (mx.y - mn.y) * 1.6 + 10
    gm.from_pydata([(-gw, -gh, -0.002), (gw, -gh, -0.002),
                    (gw, gh, -0.002), (-gw, gh, -0.002)], [],
                   [(0, 1, 2, 3)])
    gm.update()
    go = bpy.data.objects.new("ground", gm)
    gmat = bpy.data.materials.new("Ground")
    gmat.use_nodes = True
    gmat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = \
        (0.22, 0.26, 0.16, 1.0)
    gm.materials.append(gmat)
    sc.collection.objects.link(go)

    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", 'SUN'))
    sun.data.energy = 3.6
    sun.data.angle = math.radians(3.0)
    sun.rotation_euler = (math.radians(58), 0.0, math.radians(-38))
    sc.collection.objects.link(sun)

    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = 52
    cam = bpy.data.objects.new("cam", cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam

    ctr = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, (mn.z + mx.z) / 2))
    rad = max((mx - ctr).length, (ctr - mn).length)
    target = ctr
    dirs = {
        "front": Vector((0.0, -1.0, 0.22)).normalized(),
        "threequarter": Vector((0.78, -0.90, 0.46)).normalized(),
    }
    for name, d in dirs.items():
        cam.location = ctr + d * (rad * 3.2)
        cam.rotation_euler = (target - cam.location).to_track_quat(
            '-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(PREVIEW_DIR, slug + "_" + name + ".png")
        bpy.ops.render.render(write_still=True)
        print("RENDER     :", sc.render.filepath)


def export_model(m):
    reset_scene()
    ob = m.build()
    mn, mx, nv, nf, ntri = measure(ob)
    path = os.path.join(OUT_DIR, m.slug + ".glb")
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB',
                              use_selection=True, export_apply=True,
                              export_yup=True, export_materials='EXPORT',
                              export_cameras=False, export_lights=False)
    size = os.path.getsize(path)
    print("=" * 78)
    print("MODEL      :", m.slug)
    print("OBJECT     :", ob.name)
    print("MATERIALS  :", ", ".join(mat.name for mat in ob.data.materials))
    print("VERTS      :", nv)
    print("FACES      :", nf, " TRIS:", ntri)
    print("BBOX_MIN   : x=%.4f y=%.4f z=%.4f" % (mn.x, mn.y, mn.z))
    print("BBOX_MAX   : x=%.4f y=%.4f z=%.4f" % (mx.x, mx.y, mx.z))
    print("BBOX_SIZE  : %.3f x %.3f x %.3f"
          % (mx.x - mn.x, mx.y - mn.y, mx.z - mn.z))
    print("FILE       :", path, " SIZE:", size)
    if RENDER:
        render_previews(m.slug, ob, mn, mx)
    return path, size, ntri


def verify_glb(path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=path)
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    allv, tris, names, mats = [], 0, [], []
    for o in obs:
        names.append(o.name)
        mw = o.matrix_world
        allv.extend([mw @ v.co for v in o.data.vertices])
        tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
        mats.extend(mt.name for mt in o.data.materials if mt)
    mn = Vector((min(p.x for p in allv), min(p.y for p in allv), min(p.z for p in allv)))
    mx = Vector((max(p.x for p in allv), max(p.y for p in allv), max(p.z for p in allv)))
    print("REIMPORT   : %s  objects=%s  meshes=%d"
          % (os.path.basename(path), names, len(obs)))
    print("  verts=%d tris=%d" % (len(allv), tris))
    print("  materials=%s" % sorted(set(mats)))
    print("  bbox min = (%.4f, %.4f, %.4f)" % (mn.x, mn.y, mn.z))
    print("  bbox max = (%.4f, %.4f, %.4f)" % (mx.x, mx.y, mx.z))
    print("  bbox size= %.3f x %.3f x %.3f"
          % (mx.x - mn.x, mx.y - mn.y, mx.z - mn.z))
    return (mn, mx), len(allv), tris, len(obs)


EXPECTED = {
    'house_small_gable': (11.00, 9.00),
    'house_two_storey': (12.00, 10.00),
    'house_ranch_garage': (18.00, 12.00),
    'house_motel_row': (30.00, 9.00),
}


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    builders = [build_small_gable, build_two_storey, build_ranch, build_motel]
    results = []
    for b in builders:
        m = b()
        path, size, ntri = export_model(m)
        results.append((m.slug, path, size, ntri))

    print("\n" + "#" * 78)
    print("# ROUND-TRIP VERIFICATION (fresh import of each exported GLB)")
    print("#" * 78)
    all_ok = True
    for slug, path, size, ntri in results:
        (mn, mx), nv, rtris, nobs = verify_glb(path)
        exp = EXPECTED[slug]
        dims = (mx.x - mn.x, mx.y - mn.y)
        ok = (abs(dims[0] - exp[0]) <= 0.06 and abs(dims[1] - exp[1]) <= 0.06
              and abs(mx.z - 0.0) > 0.5 and abs(mn.z) < 1e-4
              and 2000 <= rtris <= 9000 and nobs == 1)
        all_ok = all_ok and ok
        print("  CHECK %-20s %.3f x %.3f (target %.2f x %.2f) tris=%d z0=%.4f -> %s"
              % (slug, dims[0], dims[1], exp[0], exp[1], rtris, mn.z,
                 "OK" if ok else "MISMATCH"))

    print("\n" + "#" * 78)
    print("# FINAL FILE LIST")
    for slug, path, size, ntri in results:
        print("  %-24s %8d bytes" % (slug + ".glb", size))
    print("HOUSES_DONE %d  ALL_OK=%s" % (len(results), all_ok))


main()