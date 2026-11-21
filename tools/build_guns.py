"""Build the three firearms the season needs, as glTF GLBs for Godot.

WHY THESE THREE
---------------
Season one's guns are period-correct 1983 Indiana: Hopper's service revolver,
a pump shotgun that shows up at the school and the Byers house, and a bolt
rifle the kids find. Nothing in the show fires a modern carbine, so neither do
these.

CONVENTIONS
-----------
* Every gun is modelled pointing along Blender +Y. The exporter writes
  export_yup, so +Y becomes Godot -Z, which is the engine's forward axis: a
  weapon parented under a hand or a camera with identity rotation points where
  it should.
* Origin is at the pistol grip / trigger, Y+ down the barrel. That is the pivot
  a hand holds, so attaching is a translation, not a rotation guess.
* Materials are per-part Principled BSDF with distinct metal/wood/polymer
  roughness, written as a small set of shared materials so the GLB stays tiny.
* Everything is flat-shaded hard-surface: no textures to import, no UVs.

Usage:
  blender.exe --background --python tools/build_guns.py -- <outdir>
"""
import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector, Matrix

argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
else:
    argv = []
OUT_DIR = argv[0] if argv else 'C:/Users/pc/gta-web/godot/assets/weapons'

TAU = math.pi * 2.0


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def lin(rgb):
    return tuple(srgb_to_linear(v) for v in rgb)


# ------------------------------------------------------------------ materials
# Gunmetal is a blue-black, not a neutral grey: a neutral grey under this game's
# warm 0.96/0.88 sun turns brown and the gun reads as plastic. Walnut is the
# 1983 stock colour. The polymer is for the shotgun's furniture only.
MATS = {}


def material(name, rgb, metallic, rough):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (lin(rgb)[0], lin(rgb)[1], lin(rgb)[2], 1.0)
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough
    MATS[name] = m
    return m


# Metallic is deliberately low. glTF defaults a missing metallicFactor to 1.0,
# and a fully metallic surface with no environment probe to reflect renders
# BLACK: the first in-game shot of every gun was a pure black silhouette with
# no shape. Blued steel in game lighting reads as a dark grey dielectric with a
# little specular, which is what these values give.
STEEL = material('GunSteel', (0.212, 0.224, 0.248), 0.30, 0.34)
STEEL_DARK = material('GunSteelDark', (0.128, 0.134, 0.148), 0.22, 0.46)
WALNUT = material('GunWalnut', (0.400, 0.215, 0.115), 0.0, 0.55)
POLYMER = material('GunPolymer', (0.115, 0.115, 0.120), 0.0, 0.72)
BRASS = material('GunBrass', (0.560, 0.395, 0.135), 0.45, 0.30)

PARTS = []


# ---------------------------------------------------------------- primitives
def obj_from_bm(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = False
    PARTS.append(ob)
    return ob


def box(name, centre, size, mat, bevel=0.0):
    """Axis-aligned box. size is the FULL extent, not the half-extent."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                        offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    for v in bm.verts:
        v.co += Vector(centre)
    return obj_from_bm(name, bm, mat)


def cyl(name, p0, p1, r, mat, sides=14, r1=None):
    """Cylinder between two points."""
    a = Vector(p0)
    b = Vector(p1)
    axis = (b - a)
    L = axis.length
    if L < 1e-6:
        return None
    axis = axis / L
    up = Vector((0, 0, 1))
    if abs(axis.dot(up)) > 0.95:
        up = Vector((0, 1, 0))
    side = axis.cross(up).normalized()
    up2 = side.cross(axis).normalized()
    bm = bmesh.new()
    lo, hi = [], []
    r_end = r if r1 is None else r1
    for k in range(sides):
        ang = TAU * k / sides
        d = side * math.cos(ang) + up2 * math.sin(ang)
        lo.append(bm.verts.new(a + d * r))
        hi.append(bm.verts.new(b + d * r_end))
    for k in range(sides):
        j = (k + 1) % sides
        bm.faces.new((lo[k], lo[j], hi[j], hi[k]))
    bm.faces.new(list(reversed(lo)))
    bm.faces.new(hi)
    return obj_from_bm(name, bm, mat)


def tube_path(name, pts, radii, mat, sides=10):
    """Swept round path, for trigger guards and barrels with a taper."""
    pts = [Vector(p) for p in pts]
    bm = bmesh.new()
    rings = []
    n = len(pts)
    for i, p in enumerate(pts):
        if i == 0:
            ax = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            ax = (pts[-1] - pts[-2]).normalized()
        else:
            ax = (pts[i + 1] - pts[i - 1]).normalized()
        up = Vector((0, 0, 1))
        if abs(ax.dot(up)) > 0.95:
            up = Vector((0, 1, 0))
        s = ax.cross(up).normalized()
        u2 = s.cross(ax).normalized()
        ring = []
        for k in range(sides):
            ang = TAU * k / sides
            d = s * math.cos(ang) + u2 * math.sin(ang)
            ring.append(bm.verts.new(Vector(p) + d * radii[i]))
        rings.append(ring)
    for i in range(n - 1):
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new((rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return obj_from_bm(name, bm, mat)


# ============================================================== 1. .38 REVOLVER
# Hopper's service revolver. Compact, 4 inch barrel, swing-out cylinder, wood
# grip panels: the season's most-seen gun.
def build_revolver():
    # frame + top strap
    box('frame', (0, 0.055, 0.021), (0.024, 0.115, 0.032), STEEL, 0.004)
    box('topstrap', (0, 0.070, 0.041), (0.020, 0.090, 0.011), STEEL, 0.002)
    # barrel, rib and muzzle
    cyl('barrel', (0, 0.100, 0.026), (0, 0.245, 0.026), 0.0105, STEEL, 16)
    box('rib', (0, 0.170, 0.0375), (0.008, 0.140, 0.006), STEEL, 0.001)
    cyl('muzzle', (0, 0.244, 0.026), (0, 0.250, 0.026), 0.0125, STEEL_DARK, 16)
    # cylinder
    cyl('cylinder', (0, 0.020, 0.024), (0, 0.085, 0.024), 0.0245, STEEL, 18)
    for i in range(6):
        ang = TAU * i / 6.0
        cyl('chamber_%d' % i,
            (math.cos(ang) * 0.0165, 0.084, 0.024 + math.sin(ang) * 0.0165),
            (math.cos(ang) * 0.0165, 0.089, 0.024 + math.sin(ang) * 0.0165),
            0.0052, STEEL_DARK, 8)
    # crane + ejector rod
    cyl('ejector', (0, 0.090, 0.008), (0, 0.185, 0.008), 0.0042, STEEL_DARK, 8)
    # hammer + trigger
    box('hammer', (0, -0.026, 0.034), (0.010, 0.024, 0.020), STEEL, 0.002)
    tube_path('trigger', [(0, 0.012, -0.006), (0, 0.012, -0.030), (0, 0.002, -0.041),
                          (0, -0.010, -0.033)], [0.0045, 0.0045, 0.004, 0.004], STEEL, 8)
    # trigger guard
    tube_path('guard', [(0, 0.020, -0.026), (0, 0.014, -0.048), (0, -0.006, -0.052),
                        (0, -0.020, -0.038), (0, -0.022, -0.020)],
              [0.0035] * 5, STEEL, 8)
    # grip: raked back, wood panels on a steel frame
    grip_pts = [(0, -0.014, -0.012), (0, -0.030, -0.052), (0, -0.048, -0.100),
                (0, -0.062, -0.140)]
    tube_path('grip_frame', grip_pts, [0.021, 0.020, 0.019, 0.017], STEEL, 10)
    for sx in (-1, 1):
        box('grip_panel_%d' % sx, (sx * 0.0155, -0.038, -0.078),
            (0.007, 0.030, 0.072), WALNUT, 0.004)
    # front sight blade
    box('fsight', (0, 0.232, 0.040), (0.005, 0.012, 0.010), STEEL_DARK, 0.001)
    # rear sight notch block
    box('rsight', (0, -0.002, 0.048), (0.020, 0.012, 0.007), STEEL_DARK, 0.001)


# ============================================================ 2. PUMP SHOTGUN
# The 12 gauge that ends up at the Byers house. Long barrel, under-barrel
# magazine tube, ribbed wooden pump, walnut stock and fore-grip.
def build_shotgun():
    # receiver
    box('receiver', (0, 0.045, 0.012), (0.032, 0.150, 0.055), STEEL, 0.006)
    # barrel + magazine tube
    cyl('barrel', (0, 0.120, 0.030), (0, 0.720, 0.030), 0.0148, STEEL, 18)
    cyl('magtube', (0, 0.115, 0.002), (0, 0.560, 0.002), 0.0125, STEEL, 16)
    # the barrel/magazine connector ring
    box('barrel_band', (0, 0.560, 0.018), (0.030, 0.016, 0.056), STEEL_DARK, 0.002)
    # vent rib on top of the barrel
    box('rib', (0, 0.430, 0.047), (0.014, 0.560, 0.006), STEEL_DARK, 0.001)
    # muzzle + bead
    cyl('muzzle', (0, 0.718, 0.030), (0, 0.726, 0.030), 0.0165, STEEL_DARK, 18)
    cyl('bead', (0, 0.700, 0.052), (0, 0.700, 0.058), 0.004, BRASS, 10)
    # pump fore-end: ribbed walnut
    tube_path('pump', [(0, 0.300, 0.000), (0, 0.400, 0.000), (0, 0.480, 0.000)],
              [0.030, 0.032, 0.029], WALNUT, 14)
    for i in range(7):
        y = 0.315 + i * 0.027
        cyl('pump_rib_%d' % i, (0, y, -0.026), (0, y, 0.030), 0.0032, STEEL_DARK, 6)
    # ejection port + bolt
    box('bolt', (0.020, 0.060, 0.030), (0.008, 0.048, 0.016), STEEL_DARK, 0.002)
    # trigger group
    box('trigger_housing', (0, -0.062, -0.026), (0.024, 0.060, 0.026), STEEL_DARK, 0.003)
    tube_path('trigger', [(0, -0.048, -0.030), (0, -0.050, -0.046), (0, -0.062, -0.050)],
              [0.0040, 0.0038, 0.0034], STEEL, 8)
    tube_path('guard', [(0, -0.032, -0.036), (0, -0.048, -0.060), (0, -0.070, -0.060),
                        (0, -0.082, -0.044), (0, -0.084, -0.028)],
              [0.0035] * 5, STEEL, 8)
    # walnut stock, raked down behind the receiver
    tube_path('stock', [(0, -0.030, -0.010), (0, -0.140, -0.052), (0, -0.250, -0.098),
                        (0, -0.330, -0.120)],
              [0.030, 0.036, 0.036, 0.028], WALNUT, 12)
    box('buttplate', (0, -0.336, -0.122), (0.056, 0.014, 0.072), STEEL_DARK, 0.003)
    # comb, so the stock reads as wood rather than a sausage
    box('comb', (0, -0.150, -0.020), (0.030, 0.110, 0.020), WALNUT, 0.006)


# ================================================================= 3. BOLT RIFLE
# A scoped .308 the boys find: long barrel, wooden stock, bolt handle, scope.
def build_rifle():
    box('receiver', (0, 0.055, 0.010), (0.028, 0.140, 0.044), STEEL, 0.005)
    cyl('barrel', (0, 0.125, 0.024), (0, 0.680, 0.024), 0.0118, STEEL, 16, r1=0.0102)
    cyl('muzzle_brake', (0, 0.678, 0.024), (0, 0.694, 0.024), 0.0140, STEEL_DARK, 16)
    # bolt body + handle, on the right
    cyl('bolt_body', (0.014, 0.030, 0.020), (0.014, 0.115, 0.020), 0.0095, STEEL_DARK, 12)
    cyl('bolt_handle', (0.014, 0.045, 0.020), (0.062, 0.038, 0.004), 0.0055, STEEL, 10)
    cyl('bolt_knob', (0.062, 0.038, 0.004), (0.070, 0.036, 0.000), 0.0090, STEEL, 10)
    # scope: tube, two bells, turrets, rings
    cyl('scope', (0, 0.052, 0.058), (0, 0.170, 0.058), 0.0125, STEEL_DARK, 14)
    cyl('scope_front', (0, 0.170, 0.058), (0, 0.190, 0.058), 0.0180, STEEL_DARK, 14)
    cyl('scope_rear', (0, 0.032, 0.058), (0, 0.052, 0.058), 0.0155, STEEL_DARK, 14)
    cyl('scope_glass_f', (0, 0.190, 0.058), (0, 0.192, 0.058), 0.0150, STEEL, 14)
    cyl('scope_turret', (0, 0.100, 0.070), (0, 0.100, 0.082), 0.0075, STEEL_DARK, 10)
    for y in (0.060, 0.160):
        box('scope_ring_%d' % int(y * 1000), (0, y, 0.040), (0.026, 0.014, 0.036),
            STEEL_DARK, 0.002)
    # wood stock: fore-end and butt
    tube_path('foreend', [(0, 0.125, 0.010), (0, 0.240, 0.010), (0, 0.360, 0.010)],
              [0.026, 0.024, 0.019], WALNUT, 12)
    tube_path('stock', [(0, -0.020, -0.008), (0, -0.130, -0.048), (0, -0.240, -0.092),
                        (0, -0.320, -0.112)],
              [0.028, 0.034, 0.033, 0.026], WALNUT, 12)
    box('buttplate', (0, -0.326, -0.114), (0.050, 0.012, 0.066), STEEL_DARK, 0.003)
    box('comb', (0, -0.140, -0.018), (0.028, 0.100, 0.018), WALNUT, 0.005)
    box('grip_cap', (0, -0.030, -0.020), (0.030, 0.024, 0.030), STEEL_DARK, 0.003)
    tube_path('trigger', [(0, -0.046, -0.026), (0, -0.048, -0.042), (0, -0.060, -0.046)],
              [0.0040, 0.0038, 0.0034], STEEL, 8)
    tube_path('guard', [(0, -0.030, -0.032), (0, -0.046, -0.056), (0, -0.068, -0.056),
                        (0, -0.080, -0.040), (0, -0.082, -0.024)],
              [0.0035] * 5, STEEL, 8)


# -------------------------------------------------------------------- export
GUNS = [
    ('revolver', build_revolver),
    ('shotgun', build_shotgun),
    ('rifle', build_rifle),
]

os.makedirs(OUT_DIR, exist_ok=True)
for name, fn in GUNS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    PARTS.clear()
    MATS.clear()
    globals()['STEEL'] = material('GunSteel', (0.212, 0.224, 0.248), 0.30, 0.34)
    globals()['STEEL_DARK'] = material('GunSteelDark', (0.128, 0.134, 0.148), 0.22, 0.46)
    globals()['WALNUT'] = material('GunWalnut', (0.400, 0.215, 0.115), 0.0, 0.55)
    globals()['POLYMER'] = material('GunPolymer', (0.115, 0.115, 0.120), 0.0, 0.72)
    globals()['BRASS'] = material('GunBrass', (0.560, 0.395, 0.135), 0.45, 0.30)

    bpy.ops.object.select_all(action='DESELECT')
    # The builder functions close over the module-level names, so the reset above
    # has to happen before they run; PARTS/MATS are cleared first for the same
    # reason (each gun is its own file and must contain only its own parts).
    fn()
    path = os.path.join(OUT_DIR, name + '.glb')
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_apply=True,
        export_yup=True,
        export_animations=False,
        export_draco_mesh_compression_enable=False,
    )
    tris = 0
    for o in PARTS:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    # Local bounds, so the Godot side can verify the gun is the size a gun is.
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in PARTS:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            for i in range(3):
                lo[i] = min(lo[i], w[i])
                hi[i] = max(hi[i], w[i])
    print('WROTE', path, os.path.getsize(path), 'tris', tris,
          'parts', len(PARTS),
          'size', tuple(round(v, 3) for v in (hi - lo)),
          'z_range', (round(lo.z, 3), round(hi.z, 3)))
print('DONE')