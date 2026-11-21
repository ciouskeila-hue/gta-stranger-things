"""Build one detailed 1980s sedan for the Godot town, as a GLB.

The vehicle.gd currently draws a car out of two boxes and four cylinders,
because the user said "载具随便做一下" at the time and meant it. They then asked
for it to be upgraded to HD, so this builds a real model instead.

Why this is a loft and not a pile of boxes
------------------------------------------
Four earlier attempts assembled the car from axis-aligned cubes. Each one
rendered as a box with dark stripes, because a car's whole silhouette lives in
features a box cannot express: the bonnet sits BELOW the waistline, the
windscreen leans back over the roof, the greenhouse is narrower than the body
(tumblehome), and the boot is shorter than the bonnet. So the body is built as
one extruded side profile - the actual sedan outline - tapered inward towards
the roof, and the wheels/trim are separate objects on top of it.

Dimensions match what vehicle.gd already assumes: 2.0 m wide, 4.8 m long,
1.6 m tall, wheel axes at +-1.35 m longitudinal and +-0.78 m lateral with a
0.36 m radius. The existing visual wheels can therefore simply be hidden.

Usage:
  blender --background --factory-startup --python build_vehicle.py -- <out.glb>
"""
import bpy
import bmesh
import math
import sys

argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
OUT = argv[0] if argv else 'C:/Users/pc/gta-web/godot/assets/vehicles/sedan.glb'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'

made = []


def mat(name, rgb, rough=0.55, metal=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit is not None:
        b.inputs['Emission Color'].default_value = (emit[0], emit[1], emit[2], 1.0)
        b.inputs['Emission Strength'].default_value = 1.4
    return m


M_BODY = mat('body_paint', (0.34, 0.045, 0.040), rough=0.26, metal=0.30)
M_CHROME = mat('chrome', (0.80, 0.81, 0.83), rough=0.10, metal=1.0)
M_GLASS = mat('glass', (0.045, 0.062, 0.075), rough=0.06)
M_TIRE = mat('tire', (0.028, 0.028, 0.030), rough=0.93)
M_HUB = mat('hub', (0.72, 0.73, 0.75), rough=0.20, metal=1.0)
M_LAMP_F = mat('headlight', (0.93, 0.91, 0.82), rough=0.08, emit=(1.0, 0.95, 0.80))
M_LAMP_R = mat('taillight', (0.52, 0.040, 0.032), rough=0.16, emit=(0.55, 0.03, 0.02))
M_TRIM = mat('black_trim', (0.040, 0.040, 0.044), rough=0.74)
M_PLATE = mat('plate', (0.87, 0.87, 0.81), rough=0.58)


# --------------------------------------------------------------- body by loft
HALF_W = 1.00          # widest point, 2.0 m across
HALF_W_ROOF = 0.71     # tumblehome: the greenhouse pulls in at the top
SILL_Z = 0.42          # underside of the rocker

# Side profile of the LOWER BODY ONLY, clockwise from the front bumper, as
# (y, z) in metres. y increases towards the front, z up.
#
# It stops at the waistline (z ~ 1.06). An earlier version lofted the whole car
# including the greenhouse in one piece, which forced the side glass to be
# pasted on the outside of a solid body - the panes floated. The greenhouse is
# built separately, as glass, so you can see through it.
PROFILE = [
    (2.40, 0.52),    # front bumper, low
    (2.40, 0.96),    # bumper top / grille
    (2.30, 1.02),    # bonnet leading edge
    (1.10, 1.06),    # bonnet trailing edge
    (0.92, 1.07),    # cowl
    (-1.58, 1.07),   # boot line, under the rear screen
    (-2.28, 1.04),   # boot lid
    (-2.40, 0.96),   # rear bumper top
    (-2.40, 0.52),   # rear bumper, low
    (-2.30, 0.42),   # underside rear
    (2.30, 0.42),    # underside front
]

## The rocker line. The body's underside skirt only reaches down to here, and
## the wheels stand proud of it. Making the body a full slab down to 0.42 put
## bodywork in front of the tyres at their widest point, which is what made the
## car look like it was floating on a shadow in the side view.
ROCKER_Z = 0.42

WAIST_Z = 1.07
ROOF_Z = 1.56
COWL_Y = 0.92         # windscreen base
ROOF_FRONT_Y = 0.28   # windscreen top
ROOF_REAR_Y = -0.98   # roof rear
SCREEN_BASE_Y = -1.58


def loft(name, profile, half_width_fn, material, bevel=0.03):
    """Extrude a closed (y, z) profile across X, mirrored, with end caps."""
    bm = bmesh.new()
    ring_l, ring_r = [], []
    for (y, z) in profile:
        w = half_width_fn(z)
        ring_r.append(bm.verts.new((w, y, z)))
        ring_l.append(bm.verts.new((-w, y, z)))
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((ring_r[i], ring_r[j], ring_l[j], ring_l[i]))
    bm.faces.new(ring_r)
    bm.faces.new(list(reversed(ring_l)))
    bm.normal_update()

    me = bpy.data.meshes.new(name + '_mesh')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.materials.append(material)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    b = ob.modifiers.new('bev', 'BEVEL')
    b.width = bevel
    b.segments = 2
    b.limit_method = 'ANGLE'
    b.angle_limit = math.radians(35)
    bpy.ops.object.modifier_apply(modifier=b.name)
    ob.select_set(False)
    made.append(ob)
    return ob


def body_width(z):
    # the lower body is a nearly flat slab; only a slight shoulder tuck
    if z < 0.55:
        return HALF_W - 0.05
    return HALF_W


def cabin_width(z):
    # tumblehome: the greenhouse pulls in towards the roof. This is the single
    # number that stops it reading as a shoebox.
    t = min(1.0, max(0.0, (z - WAIST_Z) / (ROOF_Z - WAIST_Z)))
    return HALF_W - (HALF_W - HALF_W_ROOF) * (t ** 0.8)


def body_object():
    return loft('body', PROFILE, body_width, M_BODY)


def cabin_object():
    # The greenhouse as its own closed volume, entirely glass. Its four sides
    # are the windscreen, the roof, the rear screen and the (hidden) floor.
    prof = [
        (COWL_Y, WAIST_Z),
        (ROOF_FRONT_Y, ROOF_Z),
        (ROOF_REAR_Y, ROOF_Z),
        (SCREEN_BASE_Y, WAIST_Z),
    ]
    return loft('cabin', prof, cabin_width, M_GLASS, bevel=0.02)


def box(name, loc, size, material, bevel=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    ob = bpy.context.object
    ob.name = name
    ob.scale = size
    ob.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    ob.data.materials.append(material)
    if bevel > 0:
        b = ob.modifiers.new('bev', 'BEVEL')
        b.width = bevel
        b.segments = 3
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=b.name)
    made.append(ob)
    return ob


body_object()
cabin_object()

# ------------------------------------------------------------------- pillars
# The greenhouse is one continuous glass volume; the pillars are thin posts
# laid onto its sides to break the glazing into windows, plus a body-colour
# roof lid so the car is not open-topped.
def cabin_roof_z_at(y):
    """Height of the greenhouse's upper surface at station y.

    The greenhouse is a quad in side view: the windscreen runs (COWL_Y, WAIST_Z)
    -> (ROOF_FRONT_Y, ROOF_Z), the roof is flat between ROOF_FRONT_Y and
    ROOF_REAR_Y, and the rear screen runs back down to (SCREEN_BASE_Y, WAIST_Z).
    A pillar has to stop at that surface. Using one constant height for all
    three pillars punched the A and C posts straight through the raked screens
    and the car grew four red tabs sticking out of the roofline.
    """
    if y >= COWL_Y:
        return WAIST_Z
    if y >= ROOF_FRONT_Y:
        t = (COWL_Y - y) / (COWL_Y - ROOF_FRONT_Y)
        return WAIST_Z + (ROOF_Z - WAIST_Z) * t
    if y >= ROOF_REAR_Y:
        return ROOF_Z
    if y >= SCREEN_BASE_Y:
        t = (ROOF_REAR_Y - y) / (ROOF_REAR_Y - SCREEN_BASE_Y)
        return ROOF_Z - (ROOF_Z - WAIST_Z) * t
    return WAIST_Z


for sx in (1, -1):
    for py, pn in ((0.80, 'a'), (-0.18, 'b'), (-1.16, 'c')):
        # Clip the post to the greenhouse surface at its own station, then pull
        # it 2 cm below that so the top is always buried.
        p_top = cabin_roof_z_at(py) - 0.02
        p_h = max(0.06, p_top - WAIST_Z)
        p_mid = WAIST_Z + p_h * 0.5
        # Sit the post INSIDE the glass surface. At -0.008 from the taper it
        # still poked out through the raked sides and floated; the taper at
        # mid-height is already narrower than the post's own width allows, so
        # it has to be pushed in by more than half its thickness.
        x = sx * (cabin_width(p_mid) - 0.045)
        box(f'pillar_{pn}{sx}', (x, py, p_mid), (0.05, 0.075, p_h), M_BODY)
    # waist rail: the chrome strip the glass sits on
    x = sx * (cabin_width(WAIST_Z) - 0.02)
    box(f'rail_{sx}', (x, -0.16, WAIST_Z + 0.01), (0.045, 2.44, 0.04), M_CHROME)

# roof lid, body colour. It has to span the FULL greenhouse width at roof
# height, not HALF_W_ROOF around its own centre: cabin_width() varies along z,
# so a lid sized from the profile's lowest half-width left the glass poking out
# at the corners.
roof_hw = cabin_width(ROOF_Z)
box('roof', (0, (ROOF_FRONT_Y + ROOF_REAR_Y) * 0.5, ROOF_Z),
    (roof_hw * 2.0 + 0.05, ROOF_FRONT_Y - ROOF_REAR_Y + 0.14, 0.075), M_BODY, bevel=0.04)

# ------------------------------------------------------------- details/trim
box('bumper_front', (0, 2.38, 0.63), (1.94, 0.16, 0.20), M_CHROME, bevel=0.045)
box('bumper_rear', (0, -2.38, 0.63), (1.94, 0.16, 0.20), M_CHROME, bevel=0.045)
box('grille', (0, 2.33, 0.99), (1.06, 0.06, 0.15), M_TRIM)

for sx in (1, -1):
    box(f'light_front_{sx}', (sx * 0.66, 2.34, 0.99), (0.40, 0.05, 0.16), M_LAMP_F, bevel=0.02)
    box(f'light_rear_{sx}', (sx * 0.68, -2.33, 1.00), (0.36, 0.05, 0.17), M_LAMP_R, bevel=0.02)
    box(f'mirror_{sx}', (sx * 1.02, 0.78, 1.16), (0.16, 0.06, 0.09), M_TRIM, bevel=0.02)
    box(f'mirror_arm{sx}', (sx * 0.90, 0.78, 1.15), (0.12, 0.035, 0.035), M_TRIM)
    # rub strip along the doors, the signature of a 1980s sedan
    box(f'strip_{sx}', (sx * 1.005, -0.10, 0.78), (0.03, 3.30, 0.07), M_TRIM)
    # sill
    box(f'sill_{sx}', (sx * 0.97, -0.05, 0.46), (0.09, 3.10, 0.10), M_TRIM)

box('plate_front', (0, 2.42, 0.62), (0.34, 0.03, 0.12), M_PLATE)
box('plate_rear', (0, -2.42, 0.62), (0.34, 0.03, 0.12), M_PLATE)

# ------------------------------------------------------------------- wheels
#
# WHEEL_X has to satisfy WHEEL_X + tyre_half_width > HALF_W, or the wheels sit
# entirely inside the body shell and the car renders as a slab on a shadow. The
# first version used 0.85 with a 0.22 m tyre: outer face at 0.96 against a
# 1.00 m body, so the wheels were swallowed. 0.94 puts them 0.05 m proud, which
# is where a real sedan's tyres sit relative to the wings.
WHEEL_Y = 1.35
WHEEL_X = 0.94
TYRE_HALF_W = 0.11
for sy, ytag in ((1, 'f'), (-1, 'r')):
    for sx, xtag in ((1, 'r'), (-1, 'l')):
        cx = sx * WHEEL_X
        cy = sy * WHEEL_Y
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=28, radius=0.36, depth=TYRE_HALF_W * 2.0,
            location=(cx, cy, 0.36), rotation=(0, math.radians(90), 0))
        tire = bpy.context.object
        tire.name = f'tire_{ytag}{xtag}'
        tire.data.materials.append(M_TIRE)
        bpy.ops.object.shade_smooth()
        made.append(tire)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=26, radius=0.205, depth=0.05,
            location=(cx + sx * (TYRE_HALF_W - 0.01), cy, 0.36),
            rotation=(0, math.radians(90), 0))
        hub = bpy.context.object
        hub.name = f'hub_{ytag}{xtag}'
        hub.data.materials.append(M_HUB)
        bpy.ops.object.shade_smooth()
        made.append(hub)

        # Wheel arch lip, body colour, hugging the outboard side of the tyre so
        # the wheel reads as sitting in a wheelhouse rather than being glued to
        # a flat flank.
        box(f'arch_{ytag}{xtag}', (cx * 0.97, cy, 0.62), (0.13, 1.06, 0.10), M_BODY, bevel=0.03)

# -------------------------------------------------------------------- export
for ob in scene.objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active = scene.objects[0]

bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format='GLB',
    use_selection=True,
    export_apply=True,
    export_yup=True,
)

tris = 0
for ob in scene.objects:
    if ob.type == 'MESH':
        ob.data.calc_loop_triangles()
        tris += len(ob.data.loop_triangles)
print(f'OK {OUT} objects={len(made)} tris={tris}')
