"""Build the lab soldier: a 1983 DOE/Army guard, rigged, ready for Godot.

WHY A PROCEDURAL BUILD
----------------------
Same reason as tools/build_demogorgon.py: no text-to-model credits, and a
soldier is describable geometry anyway. What has to be right is not the face
but the SILHOUETTE at 15 m: a helmet with a brim, square fatigues shoulders, a
black belt, black boots. The rest is detail for the close-up render.

DESIGN
------
* 1.80 m to the crown of the helmet, human proportions, feet at z = 0.
  Standing at rest, arms ~10 deg out from the body.
* Faces +Y in Blender. With export_yup=True that lands as -Z in Godot, the
  same convention as every other rig in the project.
* Bone names are the project's rig convention, including head_end, jaw and
  jaw_end (rig.gd measures mouth travel on jaw_end, so it must exist).
* Colour is per-vertex in a 'Col' FLOAT_COLOR/POINT attribute, because the
  Godot loader (enemy.gd _apply_vertex_colours) turns vertex colours into
  albedo and there is no texture. Four materials = four surface groups:
  LabFatigues / Skin / Boots / Webbing.
* The helmet shares the LabFatigues material but has its own colour function;
  that keeps the surface count at four.
* No weapon. The rifle is a separate node in this project.

Usage:
  blender.exe --background --python tools/build_soldier.py -- <out.glb>
"""
import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector, Matrix

TAU = math.pi * 2.0

argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
else:
    argv = []
OUT = argv[0] if argv else 'C:/Users/pc/gta-web/godot/assets/enemies/soldier.glb'

bpy.ops.wm.read_factory_settings(use_empty=True)

# ------------------------------------------------------------------ palette
# sRGB references, converted to linear below. 1983 US Army olive drab is a
# flat, slightly yellow-grey green; the helmet is a darker pot of the same hue.
OD_MID = (0.306, 0.322, 0.212)      # sRGB ~ (78, 82, 54)
OD_DARK = (0.227, 0.239, 0.157)     # ~ (58, 61, 40)
OD_LIGHT = (0.392, 0.408, 0.251)    # ~ (100, 104, 64)
HELM_MID = (0.267, 0.278, 0.180)
HELM_DARK = (0.184, 0.192, 0.121)
HELM_LIGHT = (0.349, 0.357, 0.231)
SKIN_MID = (0.835, 0.675, 0.576)
SKIN_DARK = (0.706, 0.529, 0.443)
SKIN_LIGHT = (0.898, 0.769, 0.678)
BOOT_MID = (0.102, 0.102, 0.098)
BOOT_DARK = (0.055, 0.055, 0.052)
BOOT_LIGHT = (0.160, 0.153, 0.141)
WEB_MID = (0.145, 0.145, 0.133)
WEB_DARK = (0.078, 0.078, 0.074)
WEB_LIGHT = (0.208, 0.208, 0.192)
METAL = (0.545, 0.545, 0.510)
EYE = (0.062, 0.052, 0.047)
MOUTH = (0.180, 0.098, 0.086)
HAIR = (0.105, 0.082, 0.058)


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def lin(rgb):
    return tuple(srgb_to_linear(v) for v in rgb)


# --------------------------------------------------------------- dimensions
# Human proportions for 1.80 m. The helmet crown is the topmost point.
CROWN_Z = 1.800
HEAD_Z = 1.672          # skull centre
HEAD_R = (0.079, 0.096, 0.100)
ANKLE_Z = 0.115


# ------------------------------------------------------------------- utils
def new_obj(name, bm, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = smooth
    return ob


def bridge(bm, a, b):
    n = len(a)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))


def cap_fan(bm, loop, apex_pos):
    apex = bm.verts.new(apex_pos)
    n = len(loop)
    for i in range(n):
        bm.faces.new((loop[i], loop[(i + 1) % n], apex))
    return apex


def cr(p0, p1, p2, p3, t):
    t2 = t * t
    t3 = t2 * t
    return 0.5 * ((p1 * 2.0)
                  + (p2 - p0) * t
                  + (p0 * 2.0 - p1 * 5.0 + p2 * 4.0 - p3) * t2
                  + (p1 * 3.0 - p0 - p2 * 3.0 + p3) * t3)


def cr_sample(vals, u):
    n = len(vals)
    i = max(0, min(n - 2, int(math.floor(u))))
    f = u - i
    p0 = vals[max(0, i - 1)]
    p1 = vals[i]
    p2 = vals[min(n - 1, i + 1)]
    p3 = vals[min(n - 1, i + 2)]
    return cr(p0, p1, p2, p3, f)


def _frames(path):
    """Parallel-transport frames, so a bent limb does not shear its tube."""
    n = len(path)
    tans = []
    for i in range(n):
        if i == 0:
            t = path[1] - path[0]
        elif i == n - 1:
            t = path[-1] - path[-2]
        else:
            t = path[i + 1] - path[i - 1]
        if t.length < 1e-9:
            t = Vector((0, 0, 1))
        tans.append(t.normalized())
    up = Vector((0, 0, 1))
    if abs(tans[0].dot(up)) > 0.90:
        up = Vector((0, 1, 0))
    nrm = (up - tans[0] * up.dot(tans[0])).normalized()
    normals = [nrm]
    for i in range(1, n):
        a, b = tans[i - 1], tans[i]
        v = a.cross(b)
        prev = normals[-1]
        if v.length > 1e-8:
            ang = math.acos(max(-1.0, min(1.0, a.dot(b))))
            prev = (Matrix.Rotation(ang, 4, v.normalized()) @ prev)
        prev = (prev - b * prev.dot(b))
        if prev.length < 1e-8:
            prev = (up - b * up.dot(b))
        normals.append(prev.normalized())
    binorm = [tans[i].cross(normals[i]).normalized() for i in range(n)]
    return tans, normals, binorm


def sweep(name, joints, rw, rd=None, sides=14, per_seg=5,
          cap_start=True, cap_end=True, flat_start=False):
    """One continuous elliptical tube through the joints, radius interpolated by
    the same parameter as the path, so joints have no step.

    flat_start closes the first ring with a flat n-gon instead of a cone point.
    A cone point projects past the ring and pokes out of whatever the limb is
    buried in - that is what put square slabs above the shoulders in the first
    build.
    """
    n = len(joints)
    steps = (n - 1) * per_seg
    us = [i / float(per_seg) for i in range(steps + 1)]
    path = [cr_sample(joints, u) for u in us]
    rws = [max(0.0035, cr_sample(rw, u)) for u in us]
    rds = [max(0.0035, cr_sample(rd, u)) for u in us] if rd else list(rws)
    tans, normals, binorm = _frames(path)

    bm = bmesh.new()
    rings = []
    for i, p in enumerate(path):
        loop = []
        for k in range(sides):
            a = TAU * k / sides
            off = (normals[i] * (math.cos(a) * rws[i])
                   + binorm[i] * (math.sin(a) * rds[i]))
            loop.append(bm.verts.new(p + off))
        rings.append(loop)
    for i in range(len(rings) - 1):
        bridge(bm, rings[i], rings[i + 1])
    if cap_start:
        if flat_start:
            bm.faces.new(rings[0])
        else:
            cap_fan(bm, rings[0],
                    path[0] - tans[0] * (max(rws[0], rds[0]) * 0.5))
    if cap_end:
        cap_fan(bm, rings[-1], path[-1] + tans[-1] * (max(rws[-1], rds[-1]) * 0.5))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


def loft(name, sections, sides=20, per_seg=4, cap0=0.05, cap1=0.05, x=0.0):
    """Closed superellipse loft through
    (z, centre_y, half_width, depth_front, depth_back, exponent).
    Separate front/back depth lets the chest sit proud of the spine.
    cap0/cap1 of 0.0 make a flat cap at the end ring instead of a cone point.
    `x` offsets the whole ring sideways, for a left/right foot.
    """
    cols = [[s[i] for s in sections] for i in range(6)]
    steps = (len(sections) - 1) * per_seg
    bm = bmesh.new()
    rings = []
    info = []
    for i in range(steps + 1):
        u = i / float(per_seg)
        z, cy, w, df, db, ex = [cr_sample(c, u) for c in cols]
        info.append((z, cy, w, df, db, ex))
        loop = []
        for k in range(sides):
            a = TAU * k / sides
            ca, sa = math.cos(a), math.sin(a)
            p = 2.0 / max(ex, 1.0)
            xs = math.copysign(abs(ca) ** p, ca) * w
            ys = math.copysign(abs(sa) ** p, sa) * (df if sa >= 0 else db)
            loop.append(bm.verts.new(Vector((x + xs, cy + ys, z))))
        rings.append(loop)
    for i in range(len(rings) - 1):
        bridge(bm, rings[i], rings[i + 1])
    z0, cy0 = info[0][0], info[0][1]
    z1, cy1 = info[-1][0], info[-1][1]
    if cap0 > 0.0:
        cap_fan(bm, rings[0], Vector((x, cy0, z0 - cap0)))
    else:
        cap_fan(bm, rings[0], Vector((x, cy0, z0)))
    if cap1 > 0.0:
        cap_fan(bm, rings[-1], Vector((x, cy1, z1 + cap1)))
    else:
        cap_fan(bm, rings[-1], Vector((x, cy1, z1)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm), info


def ellipsoid(name, centre, radii, seg=16, rings_n=10):
    centre = Vector(centre)
    radii = Vector(radii)
    bm = bmesh.new()
    top = bm.verts.new(centre + Vector((0, 0, radii.z)))
    bot = bm.verts.new(centre + Vector((0, 0, -radii.z)))
    rows = []
    for r in range(1, rings_n):
        phi = math.pi * r / rings_n
        z = math.cos(phi)
        s = math.sin(phi)
        row = []
        for k in range(seg):
            a = TAU * k / seg
            row.append(bm.verts.new(centre + Vector((
                math.cos(a) * s * radii.x,
                math.sin(a) * s * radii.y,
                z * radii.z))))
        rows.append(row)
    for k in range(seg):
        k2 = (k + 1) % seg
        bm.faces.new((top, rows[0][k], rows[0][k2]))
        bm.faces.new((bot, rows[-1][k2], rows[-1][k]))
    for r in range(len(rows) - 1):
        bridge(bm, rows[r], rows[r + 1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


def dome(name, centre, radii, phi_max_deg=66.0, seg=22, rows=5, close=True):
    """Upper cap of an ellipsoid, open at the bottom unless `close`.

    Used for the helmet: a steel-pot crown cut off at the brim line, so it sits
    over the skull instead of engulfing it.
    """
    centre = Vector(centre)
    radii = Vector(radii)
    phimax = math.radians(phi_max_deg)
    bm = bmesh.new()
    top = bm.verts.new(centre + Vector((0, 0, radii.z)))
    rings = []
    for r in range(1, rows + 1):
        phi = phimax * r / rows
        z = math.cos(phi)
        s = math.sin(phi)
        row = []
        for k in range(seg):
            a = TAU * k / seg
            row.append(bm.verts.new(centre + Vector((
                math.cos(a) * s * radii.x,
                math.sin(a) * s * radii.y,
                z * radii.z))))
        rings.append(row)
    for k in range(seg):
        bm.faces.new((top, rings[0][k], rings[0][(k + 1) % seg]))
    for r in range(len(rings) - 1):
        bridge(bm, rings[r], rings[r + 1])
    if close:
        cap_fan(bm, rings[-1],
                centre + Vector((0.0, 0.0, radii.z * math.cos(phimax))))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


def box(name, centre, size):
    cx, cy, cz = centre
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    bm = bmesh.new()
    v = [bm.verts.new((cx + sx * hx, cy + sy * hy, cz + sz * hz))
         for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    # index: s = 4*z + 2*y + x
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4),
             (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    for f in faces:
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm, smooth=False)


def hash01(x, y, z, seed=0):
    n = int((x * 127.1 + y * 311.7 + z * 74.7 + seed * 41.3) * 1000.0)
    n = (n ^ (n >> 13)) * 1274126177
    n = n ^ (n >> 16)
    return (n & 0xFFFF) / 65535.0


def smooth_noise(p, scale):
    q = p * scale
    x, y, z = q.x, q.y, q.z
    xi, yi, zi = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - xi, y - yi, z - zi

    def s(t):
        return t * t * (3.0 - 2.0 * t)

    fx, fy, fz = s(fx), s(fy), s(fz)
    c = {}
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                c[(dx, dy, dz)] = hash01(xi + dx, yi + dy, zi + dz)
    x00 = c[(0, 0, 0)] * (1 - fx) + c[(1, 0, 0)] * fx
    x10 = c[(0, 1, 0)] * (1 - fx) + c[(1, 1, 0)] * fx
    x01 = c[(0, 0, 1)] * (1 - fx) + c[(1, 0, 1)] * fx
    x11 = c[(0, 1, 1)] * (1 - fx) + c[(1, 1, 1)] * fx
    y0 = x00 * (1 - fy) + x10 * fy
    y1 = x01 * (1 - fy) + x11 * fy
    return y0 * (1 - fz) + y1 * fz


def _mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return [a[i] + (b[i] - a[i]) * t for i in range(3)]


def _shade(p, mid, dark, light, scale=3.0, grain=0.06, seed=0):
    """Two-octave value noise into a three-way colour ramp, linear output."""
    a = smooth_noise(p, scale)
    b = smooth_noise(p + Vector((7.3, 3.1, 5.7)), scale * 3.1 + seed)
    v = a * 0.64 + b * 0.36
    v = (v - 0.5) * 2.2 + 0.5
    v += (math.sin(p.x * 61.0 + p.z * 23.0) *
          math.sin(p.z * 47.0 - p.y * 29.0)) * grain
    v = max(0.0, min(1.0, v))
    if v < 0.5:
        col = _mix(dark, mid, v / 0.5)
    else:
        col = _mix(mid, light, (v - 0.5) / 0.5)
    return lin(col)


def fatigues_col(p):
    return _shade(p, OD_MID, OD_DARK, OD_LIGHT, scale=7.0, grain=0.05)


def helmet_col(p):
    # Coarser mottling: a painted steel pot, not woven cloth.
    return _shade(p, HELM_MID, HELM_DARK, HELM_LIGHT, scale=9.0, grain=0.09, seed=3)


def skin_col(p):
    return _shade(p, SKIN_MID, SKIN_DARK, SKIN_LIGHT, scale=14.0, grain=0.03, seed=7)


def boot_col(p):
    c = _shade(p, BOOT_MID, BOOT_DARK, BOOT_LIGHT, scale=11.0, grain=0.10, seed=11)
    if p.z < 0.026:
        # Sole leather: a touch darker and warmer than the upper.
        c = _mix(c, lin((0.086, 0.076, 0.066)), 0.55)
    return c


def web_col(p):
    return _shade(p, WEB_MID, WEB_DARK, WEB_LIGHT, scale=12.0, grain=0.08, seed=13)


def paint_vertices(ob, fn):
    me = ob.data
    if not me.color_attributes:
        me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    layer = me.color_attributes['Col']
    for i, v in enumerate(me.vertices):
        rgb = fn(v.co)
        layer.data[i].color = (rgb[0], rgb[1], rgb[2], 1.0)


class Composite:
    """Merge several temp objects into one mesh, remembering which vertex range
    came from which piece so each piece can keep its own colour function.

    Painting after the merge by vertex range is more robust than relying on
    bmesh.from_mesh to carry the 'Col' layer through, and it keeps the surface
    count down (one material = one primitive per part).
    """

    def __init__(self, name, smooth=True):
        self.bm = bmesh.new()
        self.spans = []
        self.name = name
        self.smooth = smooth

    def piece(self, ob, fn):
        a = len(self.bm.verts)
        self.bm.from_mesh(ob.data)
        b = len(self.bm.verts)
        self.spans.append((a, b, fn))
        bpy.data.objects.remove(ob, do_unlink=True)
        return self

    def finish(self):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces[:])
        ob = new_obj(self.name, self.bm, self.smooth)
        me = ob.data
        layer = me.color_attributes.new(name='Col', type='FLOAT_COLOR',
                                        domain='POINT')
        for a, b, fn in self.spans:
            for i in range(a, b):
                c = fn(me.vertices[i].co)
                layer.data[i].color = (c[0], c[1], c[2], 1.0)
        return ob


# ---------------------------------------------------------------- materials
def make_material(name, rough=0.62):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    attr.location = (-320, 200)
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


MAT_FATIGUES = make_material('LabFatigues', rough=0.86)
MAT_SKIN = make_material('Skin', rough=0.64)
MAT_BOOTS = make_material('Boots', rough=0.42)
MAT_WEBBING = make_material('Webbing', rough=0.58)

PARTS = []


def add(ob, mat, painter=None):
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    if painter is not None:
        paint_vertices(ob, painter)
    PARTS.append(ob)
    return ob


# -------------------------------------------------------------------- torso
# (z, centre_y, half_width, half_depth_front, half_depth_back, exponent)
TORSO_SECTIONS = [
    (0.860, 0.000, 0.138, 0.096, 0.106, 2.4),   # jacket hem
    (0.930, 0.000, 0.147, 0.101, 0.111, 2.4),   # hips
    (1.010, 0.000, 0.141, 0.097, 0.105, 2.4),   # waist
    (1.100, 0.000, 0.145, 0.099, 0.105, 2.4),   # lower ribs
    (1.200, 0.000, 0.157, 0.107, 0.109, 2.5),
    (1.300, 0.000, 0.169, 0.113, 0.111, 2.6),   # chest
    (1.390, 0.000, 0.179, 0.115, 0.109, 2.6),   # shoulder yoke
    (1.450, 0.000, 0.176, 0.109, 0.103, 2.5),   # shoulder line
    (1.500, 0.000, 0.137, 0.086, 0.086, 2.3),   # trapezius
    (1.535, 0.000, 0.077, 0.057, 0.057, 2.2),   # neck socket
]
torso, TORSO_RINGS = loft('Torso', TORSO_SECTIONS, sides=18, per_seg=3,
                          cap0=0.0, cap1=0.02)
add(torso, MAT_FATIGUES, fatigues_col)


def torso_at(z):
    rings = TORSO_RINGS
    if z <= rings[0][0]:
        return rings[0][1:5]
    if z >= rings[-1][0]:
        return rings[-1][1:5]
    for i in range(len(rings) - 1):
        z0, z1 = rings[i][0], rings[i + 1][0]
        if z0 <= z <= z1:
            f = (z - z0) / max(1e-6, z1 - z0)
            return tuple(rings[i][j] + (rings[i + 1][j] - rings[i][j]) * f
                         for j in (1, 2, 3, 4))
    return rings[-1][1:5]


# Chest pockets: shallow slabs on the front of the jacket. Two pockets plus the
# belt are what separate "soldier" from "man in green" at a distance.
for sx, side in ((-1, 'l'), (1, 'r')):
    cy, w, df, db = torso_at(1.295)
    p = box('Pocket_' + side, (sx * 0.078, cy + df - 0.006, 1.295),
            (0.086, 0.022, 0.088))
    add(p, MAT_FATIGUES, fatigues_col)
    # Flap across the top of the pocket.
    f = box('PocketFlap_' + side, (sx * 0.078, cy + df - 0.002, 1.338),
            (0.092, 0.024, 0.018))
    add(f, MAT_FATIGUES, fatigues_col)

# Collar: a low band around the neck socket, so the head does not float above a
# flat-cut jacket.
collar, _ = loft('Collar', [
    (1.500, 0.000, 0.100, 0.078, 0.076, 2.2),
    (1.532, 0.000, 0.093, 0.071, 0.071, 2.2),
    (1.556, 0.000, 0.081, 0.064, 0.064, 2.2),
], sides=16, per_seg=2, cap0=0.0, cap1=0.0)
add(collar, MAT_FATIGUES, fatigues_col)

# ---------------------------------------------------------------------- belt
# A solid band slightly proud of the waist. Closed, so the torso hides the caps.
BELT_Z0, BELT_Z1 = 0.992, 1.056
belt, _ = loft('Belt', [
    (BELT_Z0, 0.000, 0.152, 0.106, 0.114, 2.4),
    (BELT_Z1, 0.000, 0.150, 0.104, 0.112, 2.4),
], sides=18, per_seg=2, cap0=0.0, cap1=0.0)
add(belt, MAT_WEBBING, web_col)

# Buckle: a small plate on the front of the belt.
buckle = box('Buckle', (0.0, 0.113, 1.024), (0.056, 0.020, 0.044))
add(buckle, MAT_WEBBING, lambda co: lin(METAL))

# Shoulder straps: one band down each side of the chest, the other read of
# "webbing". They follow the jacket surface 1-2 mm proud of it.
#
# rw is the frame normal axis and rd the binormal. On a near-vertical path the
# normal is the depth (Y) and the binormal the width (X), so these are 2.7 cm
# wide, 5 mm thick bands. The first build had the two swapped and produced
# 2 cm-thick rubber tubes down the chest.
#
# Each strap runs straight down its own side. An earlier pass sent them
# diagonally across the midline so they crossed at the buckle, which read as a
# pair of trouser braces rather than as 1983 webbing.
for sx, side in ((-1, 'l'), (1, 'r')):
    cy0, w0, df0, _ = torso_at(1.432)
    cy1, w1, df1, _ = torso_at(1.300)
    cy2, w2, df2, _ = torso_at(1.160)
    cy3, w3, df3, _ = torso_at(1.050)
    st = sweep('Strap_' + side, [
        Vector((sx * 0.104, cy0 + df0 * 0.92, 1.432)),
        Vector((sx * 0.100, cy1 + df1 * 0.97, 1.300)),
        Vector((sx * 0.098, cy2 + df2 * 0.99, 1.160)),
        Vector((sx * 0.096, cy3 + df3 * 0.97, 1.048)),
    ], [0.005, 0.006, 0.006, 0.005],
        [0.026, 0.028, 0.028, 0.027], sides=8, per_seg=4)
    add(st, MAT_WEBBING, web_col)

# --------------------------------------------------------------------- neck
NECK_PTS = [
    Vector((0.0, 0.006, 1.470)),
    Vector((0.0, 0.008, 1.512)),
    Vector((0.0, 0.010, 1.566)),
]
neck = sweep('Neck', NECK_PTS, [0.060, 0.056, 0.053],
             [0.060, 0.056, 0.053], sides=12, per_seg=3)
add(neck, MAT_SKIN, skin_col)

# --------------------------------------------------------------------- head
# One composite: skull, jaw mass, nose, ears, brow, eyes, mouth. Everything is a
# closed solid, and each piece keeps its own colour function after the merge.
HEAD_C = Vector((0.0, 0.008, HEAD_Z))
hc = Composite('Head')
hc.piece(ellipsoid('Skull', HEAD_C, HEAD_R, seg=20, rings_n=12), skin_col)
# The jaw is a small squaring-off of the lower skull, not a muzzle. The first
# build used a 7.8 cm-deep ellipsoid that pushed the chin forward into a pale
# snout and left the mouth sitting on the end of it.
hc.piece(ellipsoid('JawMass', Vector((0.0, 0.024, 1.606)),
                   Vector((0.052, 0.060, 0.033)), seg=16, rings_n=9), skin_col)
# Nose: protrudes about a centimetre past the skull and is the same skin, not a
# pale ball. The first build mixed it toward SKIN_LIGHT, which made it the
# brightest thing on the face.
hc.piece(ellipsoid('Nose', Vector((0.0, 0.098, 1.663)),
                   Vector((0.013, 0.016, 0.024)), seg=10, rings_n=7), skin_col)
for sx, side in ((-1, 'l'), (1, 'r')):
    hc.piece(ellipsoid('Ear_' + side, Vector((sx * 0.087, 0.010, 1.660)),
                       Vector((0.012, 0.022, 0.030)), seg=8, rings_n=6),
             lambda co: _mix(skin_col(co), lin(SKIN_DARK), 0.25))
hc.piece(ellipsoid('Brow', Vector((0.0, 0.098, 1.714)),
                   Vector((0.062, 0.016, 0.013)), seg=12, rings_n=6),
         lambda co: _mix(skin_col(co), lin(HAIR), 0.55))
# Eyes sit nearly flush and are much smaller than the first build's. The first
# pass used 1.5 cm beads that stood proud of the skull and read as a doll's
# eyes; a real eye is a 1 cm opening under a shadowing brow.
for sx, side in ((-1, 'l'), (1, 'r')):
    hc.piece(ellipsoid('Eye_' + side, Vector((sx * 0.033, 0.099, 1.686)),
                       Vector((0.011, 0.010, 0.007)), seg=10, rings_n=6),
             lambda co: lin(EYE))
# No separate mouth solid. Every version of it - an oval, a wide bar, a short
# slit - read as a moustache or a clown mouth at this polygon density, because a
# lit protrusion on a smooth jaw is the wrong cue. The jaw's own shadow line
# under the nose carries the mouth, and the jaw bone is still there for rig.gd.
hc.piece(ellipsoid('MouthShadow', Vector((0.0, 0.079, 1.596)),
                   Vector((0.020, 0.010, 0.003)), seg=8, rings_n=4),
         lambda co: _mix(skin_col(co), lin(MOUTH), 0.45))
head = hc.finish()
add(head, MAT_SKIN)

# ------------------------------------------------------------------- helmet
# Crown cut at the brim line, plus a flat elliptical brim that overhangs the
# face. The brim is the single most important silhouette cue: without it the
# head is just a ball.
hc2 = Composite('Helmet')
# Steel pot, not a safari hat. The first build's brim stuck out 4 cm on every
# side at a shallow angle and read as a pith helmet. This one hugs the skull:
# the crown carries nearly all the width and the brim is a 1 cm lip that mostly
# shades the brow, which is how the M1 / M1965 pot actually sits.
# Steel pot. The crown is widest at its own bottom edge and the brim is only a
# few millimetres proud of that edge, so the profile is one continuous curve
# ending in a lip. Cutting the crown narrower than the brim (the previous pass)
# is what flared it into a ranger hat.
hc2.piece(dome('HelmetCrown', Vector((0.0, 0.010, 1.652)),
               Vector((0.113, 0.124, 0.148)), phi_max_deg=72.0,
               seg=24, rows=6), helmet_col)
brim, _ = loft('HelmetBrim', [
    (1.694, 0.010, 0.109, 0.120, 0.124, 3.2),
    (1.703, 0.010, 0.114, 0.125, 0.129, 3.2),
    (1.712, 0.010, 0.108, 0.119, 0.123, 3.2),
], sides=24, per_seg=2, cap0=0.0, cap1=0.0)
hc2.piece(brim, helmet_col)
helmet = hc2.finish()
add(helmet, MAT_FATIGUES)

# --------------------------------------------------------------------- arms
ARM_JOINTS = {}
HAND_JOINTS = {}

for sx, side in ((-1, 'l'), (1, 'r')):
    # The shoulder joint starts well INSIDE the jacket and the end is closed
    # with a flat disc, so the sleeve swells out of the yoke instead of leaving
    # a square plate on top of it (which is exactly what the first build's cone
    # cap did).
    arm_pts = [
        Vector((sx * 0.118, 0.002, 1.440)),   # buried in the shoulder yoke
        Vector((sx * 0.180, 0.006, 1.400)),   # deltoid
        Vector((sx * 0.200, 0.011, 1.280)),   # mid upper arm
        Vector((sx * 0.212, 0.018, 1.140)),   # elbow
        Vector((sx * 0.220, 0.026, 1.000)),   # mid forearm
        Vector((sx * 0.226, 0.034, 0.880)),   # wrist
    ]
    arm_rw = [0.072, 0.066, 0.056, 0.049, 0.044, 0.034]
    arm_rd = [0.074, 0.068, 0.058, 0.051, 0.046, 0.036]
    arm = sweep('Arm_' + side, arm_pts, arm_rw, arm_rd, sides=14, per_seg=5,
                flat_start=True)
    add(arm, MAT_FATIGUES, fatigues_col)
    ARM_JOINTS[side] = arm_pts

    wrist = arm_pts[-1]
    hdir = (wrist - arm_pts[-2]).normalized()
    palm_c = wrist + hdir * 0.050
    hand = Composite('Hand_' + side)
    hand.piece(ellipsoid('Palm', palm_c, Vector((0.026, 0.044, 0.056)),
                         seg=12, rings_n=9), skin_col)
    for f in range(4):
        base = palm_c + Vector((sx * 0.002, (f - 1.5) * 0.022, -0.046))
        mid = base + Vector((0.0, 0.004, -0.038))
        tip = mid + Vector((0.0, 0.007, -0.030))
        hand.piece(sweep('Finger', [base, mid, tip],
                         [0.012, 0.010, 0.008], sides=7, per_seg=3),
                   lambda co: _mix(skin_col(co), lin(SKIN_DARK), 0.12))
    th_b = palm_c + Vector((-sx * 0.020, 0.022, -0.008))
    th_m = th_b + Vector((-sx * 0.008, 0.030, -0.030))
    th_t = th_m + Vector((-sx * 0.002, 0.012, -0.038))
    hand.piece(sweep('Thumb', [th_b, th_m, th_t],
                     [0.014, 0.011, 0.008], sides=7, per_seg=3), skin_col)
    hand_ob = hand.finish()
    add(hand_ob, MAT_SKIN)
    HAND_JOINTS[side] = (wrist, hdir)

# --------------------------------------------------------------------- legs
LEG_JOINTS = {}
FOOT_JOINTS = {}

for sx, side in ((-1, 'l'), (1, 'r')):
    leg_pts = [
        Vector((sx * 0.083, 0.000, 0.980)),   # buried in the jacket
        Vector((sx * 0.085, 0.004, 0.900)),   # upper thigh
        Vector((sx * 0.086, 0.010, 0.700)),   # mid thigh
        Vector((sx * 0.087, 0.014, 0.500)),   # knee
        Vector((sx * 0.086, -0.004, 0.390)),  # calf
        Vector((sx * 0.085, 0.000, 0.245)),   # bloused over the boot top
    ]
    # The cuff must overlap the boot shaft, not stop above it. The first build
    # ended the trouser at 0.300 while the shaft topped out at 0.258 and left a
    # band of empty air between them, visibly a floating leg.
    leg_rw = [0.086, 0.082, 0.074, 0.063, 0.068, 0.062]
    leg_rd = [0.088, 0.085, 0.078, 0.068, 0.072, 0.064]
    leg = sweep('Leg_' + side, leg_pts, leg_rw, leg_rd, sides=14, per_seg=4,
                cap_end=False)
    add(leg, MAT_FATIGUES, fatigues_col)
    LEG_JOINTS[side] = leg_pts

    ax = sx * 0.085
    # Boot: a flat-bottomed foot loft plus an ankle shaft. The foot loft starts
    # at z=0 with a flat cap, so the lowest point is exactly the ground.
    boot = Composite('Boot_' + side)
    foot, _ = loft('Foot', [
        (0.000, 0.024, 0.049, 0.163, 0.086, 5.0),
        (0.018, 0.024, 0.052, 0.166, 0.090, 5.0),
        (0.044, 0.022, 0.050, 0.158, 0.088, 3.5),
        (0.070, 0.012, 0.046, 0.130, 0.076, 3.0),
        (0.090, 0.004, 0.041, 0.096, 0.060, 2.6),
    ], sides=16, per_seg=2, cap0=0.0, cap1=0.01, x=ax)
    boot.piece(foot, boot_col)

    shaft, _ = loft('Shaft', [
        (0.060, 0.000, 0.050, 0.058, 0.062, 2.6),
        (0.140, 0.000, 0.052, 0.060, 0.064, 2.6),
        (0.215, 0.000, 0.053, 0.060, 0.062, 2.6),
        (0.272, 0.000, 0.054, 0.059, 0.059, 2.6),
    ], sides=16, per_seg=3, cap0=0.0, cap1=0.0, x=ax)
    boot.piece(shaft, boot_col)
    boot_ob = boot.finish()
    add(boot_ob, MAT_BOOTS)

    FOOT_JOINTS[side] = {
        'ankle': Vector((ax, 0.004, ANKLE_Z)),
        'ball': Vector((ax, 0.118, 0.030)),
        'toe': Vector((ax, 0.180, 0.024)),
    }

print('parts built: %d' % len(PARTS))

# =============================================================== armature
bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
rig = bpy.context.object
rig.name = 'SoldierRig'
rig.data.name = 'SoldierRig'
eb = rig.data.edit_bones
for b in list(eb):
    eb.remove(b)


def bone(name, head, tail, parent=None):
    b = eb.new(name)
    b.head = Vector(head)
    b.tail = Vector(tail)
    if parent:
        b.parent = eb[parent]
    return b


bone('hip', (0, -0.020, 0.930), (0, -0.010, 1.060))
bone('spine_01', (0, -0.010, 1.060), (0, 0.000, 1.190), 'hip')
bone('spine_02', (0, 0.000, 1.190), (0, 0.008, 1.320), 'spine_01')
bone('spine_03', (0, 0.008, 1.320), (0, 0.020, 1.450), 'spine_02')
bone('neck', (0, 0.012, 1.450), (0, 0.010, 1.600), 'spine_03')
bone('head', (0, 0.010, 1.600), (0, 0.008, 1.700), 'neck')
bone('head_end', (0, 0.008, 1.700), (0, 0.008, 1.800), 'head')
bone('jaw', (0, 0.030, 1.622), (0, 0.078, 1.588), 'head')
bone('jaw_end', (0, 0.078, 1.588), (0, 0.100, 1.584), 'jaw')

for sx, side in ((-1, 'l'), (1, 'r')):
    ap = ARM_JOINTS[side]
    bone('shoulder_' + side, (sx * 0.045, 0.012, 1.442), tuple(ap[1]),
         'spine_03')
    bone('upperarm_' + side, tuple(ap[1]), tuple(ap[3]), 'shoulder_' + side)
    bone('lowerarm_' + side, tuple(ap[3]), tuple(ap[5]), 'upperarm_' + side)
    wrist, hdir = HAND_JOINTS[side]
    bone('hand_' + side, tuple(wrist), tuple(wrist + hdir * 0.12),
         'lowerarm_' + side)

    lp = LEG_JOINTS[side]
    fj = FOOT_JOINTS[side]
    bone('upperleg_' + side, tuple(lp[1]), tuple(lp[3]), 'hip')
    bone('lowerleg_' + side, tuple(lp[3]), tuple(fj['ankle']),
         'upperleg_' + side)
    bone('foot_' + side, tuple(fj['ankle']), tuple(fj['ball']),
         'lowerleg_' + side)
    bone('ball_' + side, tuple(fj['ball']), tuple(fj['toe']), 'foot_' + side)

bpy.ops.object.mode_set(mode='OBJECT')

REQUIRED_BONES = ['hip', 'spine_01', 'spine_02', 'spine_03', 'neck', 'head',
                  'head_end', 'jaw', 'jaw_end']
REQUIRED_BONES += [p + s for s in ('_l', '_r')
                   for p in ('shoulder', 'upperarm', 'lowerarm', 'hand',
                             'upperleg', 'lowerleg', 'foot', 'ball')]
missing = [n for n in REQUIRED_BONES if n not in rig.data.bones]
if missing:
    print('MISSING BONES', missing)
print('bones: %d' % len(rig.data.bones))

# ------------------------------------------------------------------ weights
SEGMENTS = {}
for b in rig.data.bones:
    SEGMENTS[b.name] = (b.head_local.copy(), b.tail_local.copy())


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-9:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length


SPINE = ['hip', 'spine_01', 'spine_02', 'spine_03', 'neck']


def side_of(n):
    return n.split('_')[1][0]


def candidates_for(ob):
    n = ob.name
    if n == 'Helmet':
        return ['head']                      # rigid: a steel pot cannot bend
    if n == 'Head':
        return ['head', 'jaw']
    if n == 'Neck':
        return ['neck', 'head', 'spine_03']
    if n == 'Collar':
        return ['spine_03', 'neck']
    if n.startswith(('Arm_', 'Hand_')):
        s = side_of(n)
        return (['shoulder_' + s, 'upperarm_' + s, 'lowerarm_' + s,
                 'hand_' + s] + ['spine_03'])
    if n.startswith(('Leg_', 'Boot_')):
        s = side_of(n)
        return (['upperleg_' + s, 'lowerleg_' + s, 'foot_' + s, 'ball_' + s]
                + ['hip'])
    return SPINE


for ob in PARTS:
    ob.vertex_groups.clear()
    cands = [c for c in candidates_for(ob) if c in rig.data.bones]
    if not cands:
        cands = ['spine_02']
    if len(cands) == 1:
        g = ob.vertex_groups.new(name=cands[0])
        g.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
    else:
        groups = {c: ob.vertex_groups.new(name=c) for c in cands}
        per_bone = {c: [] for c in cands}
        for vi, v in enumerate(ob.data.vertices):
            ds = [(max(seg_dist(v.co, *SEGMENTS[c]), 0.006), c) for c in cands]
            ds.sort()
            picks = ds[:3]
            ws = [(1.0 / (d ** 3), c) for d, c in picks]
            tot = sum(w for w, _ in ws)
            for w, c in ws:
                if w / tot > 0.02:
                    per_bone[c].append((vi, w / tot))
        for c, items in per_bone.items():
            for vi, w in items:
                groups[c].add([vi], w, 'REPLACE')
    ob.parent = rig
    m = ob.modifiers.new('Armature', 'ARMATURE')
    m.object = rig
    m.use_vertex_groups = True

# -------------------------------------------------------------- validation
lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
tris = 0
verts = 0
for ob in PARTS:
    me = ob.data
    me.calc_loop_triangles()
    tris += len(me.loop_triangles)
    verts += len(me.vertices)
    for v in me.vertices:
        for i in range(3):
            lo[i] = min(lo[i], v.co[i])
            hi[i] = max(hi[i], v.co[i])
print('bounds min', tuple(round(v, 4) for v in lo),
      'max', tuple(round(v, 4) for v in hi))
print('height %.4f  feet_z %.4f  width %.4f  depth %.4f'
      % (hi.z - lo.z, lo.z, hi.x - lo.x, hi.y - lo.y))
print('verts %d tris %d objects %d' % (verts, tris, len(PARTS)))

ok = True
if abs(lo.z) > 1e-3:
    print('FAIL feet not at z=0: %.4f' % lo.z)
    ok = False
if abs(hi.z - CROWN_Z) > 0.004:
    print('FAIL crown height %.4f != %.2f' % (hi.z, CROWN_Z))
    ok = False
if missing:
    ok = False

# ------------------------------------------------------------------- export
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format='GLB',
    export_skins=True,
    export_animations=False,
    export_apply=True,
    export_yup=True,
    export_draco_mesh_compression_enable=False,
    export_attributes=True,
)
print('WROTE', OUT, os.path.getsize(OUT), 'bytes')
print('RESULT', 'OK' if ok else 'FAILED')
if not ok:
    sys.exit(1)