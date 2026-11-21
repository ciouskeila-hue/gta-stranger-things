"""Build a character as real geometry from the game's own orthographic art.

    blender -b --python build_character.py -- <spec.json> <out.glb>

The APK ships each character as three orthographic sprite sheets (front,
right, back). They are the authoritative description of the design: this
builder samples their palette and proportions and constructs a sculpted
mesh 鈥?shaped skull, shaggy layered hair, an open jacket over a striped tee,
tapered jeans, sneakers 鈥?instead of any kind of image-projection or
generated "2D-looking" asset.

Output is metres, feet on y=0 after the y-up export, skinned to the 17-bone
hierarchy game.js drives (RIG_ORDER), with explicit per-part vertex weights
so nothing bleeds onto the wrong bone.
"""
import bpy
import bmesh
import json
import math
import os
import sys
import random
from mathutils import Vector, Euler

argv = sys.argv
argv = argv[argv.index('--') + 1:] if '--' in argv else []
SPEC_PATH, OUT_PATH = os.path.abspath(argv[0]), os.path.abspath(argv[1])
spec = json.load(open(SPEC_PATH, encoding='utf-8'))
PAL, D = spec['palette'], spec['dims']

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
random.seed(spec.get('seed', 7))


# ---------------------------------------------------------------- materials
def srgb(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgba(h):
    h = h.lstrip('#')
    return (srgb(int(h[0:2], 16)), srgb(int(h[2:4], 16)), srgb(int(h[4:6], 16)), 1.0)


MAT = {}


def M(key, rough=0.72, metal=0.0):
    if key in MAT:
        return MAT[key]
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = rgba(PAL[key])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    for n in ('Specular IOR Level', 'Specular'):
        if n in b.inputs:
            b.inputs[n].default_value = 0.35
            break
    m.diffuse_color = rgba(PAL[key])
    MAT[key] = m
    return m


def obj_from_bm(name, bm, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return ob


def paint(ob, key, rough=0.72, metal=0.0):
    ob.data.materials.clear()
    ob.data.materials.append(M(key, rough, metal))
    return ob


# ------------------------------------------------------------------ shapes
def loft(name, sections, seg=24, cap_bot=True, cap_top=True, smooth=True):
    """sections: [(z, rx, ry, cx, cy)] lofted along +Z."""
    bm = bmesh.new()
    loops = []
    for (z, rx, ry, cx, cy) in sections:
        loops.append([bm.verts.new((cx + math.cos(2 * math.pi * i / seg) * rx,
                                    cy + math.sin(2 * math.pi * i / seg) * ry, z))
                      for i in range(seg)])
    for a, b in zip(loops, loops[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap_bot:
        bm.faces.new(list(reversed(loops[0])))
    if cap_top:
        bm.faces.new(loops[-1])
    bm.normal_update()
    return obj_from_bm(name, bm, smooth)


def ellipsoid(name, loc, radii, seg=20, rings=14, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
    if any(rot):
        q = Euler(rot, 'XYZ').to_quaternion()
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=q.to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    return obj_from_bm(name, bm)


def taper_lock(name, base, direction, length, r0, r1, sides=5, twist=0.0):
    """A tapered polygonal lock of hair growing from `base` along `direction`."""
    bm = bmesh.new()
    d = Vector(direction).normalized()
    up = Vector((0, 0, 1))
    if abs(d.dot(up)) > 0.95:
        up = Vector((0, 1, 0))
    sx = d.cross(up).normalized()
    sy = d.cross(sx).normalized()
    ring0, ring1 = [], []
    for i in range(sides):
        a = 2 * math.pi * i / sides + twist
        ring0.append(bm.verts.new(Vector(base) + (sx * math.cos(a) + sy * math.sin(a)) * r0))
        a2 = 2 * math.pi * i / sides + twist + 0.35
        ring1.append(bm.verts.new(Vector(base) + d * length
                                  + (sx * math.cos(a2) + sy * math.sin(a2)) * r1))
    tip = bm.verts.new(Vector(base) + d * length * 1.18)
    for i in range(sides):
        j = (i + 1) % sides
        bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        bm.faces.new((ring1[i], ring1[j], tip))
    bm.faces.new(list(reversed(ring0)))
    bm.normal_update()
    return obj_from_bm(name, bm)


def bevel_box(name, loc, size, bevel=0.012, seg=3, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg,
                    profile=0.65, affect='EDGES')
    if any(rot):
        q = Euler(rot, 'XYZ').to_quaternion()
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=q.to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    return obj_from_bm(name, bm)


# ------------------------------------------------------------------ sizes
HEAD_C = D['head_c']
HEAD_RX, HEAD_RY, HEAD_RZ = D['head_rx'], D['head_ry'], D['head_rz']
NECK_TOP, NECK_BOT = D['neck_top'], D['neck_bot']
SHOULDER_Z = D['shoulder_z']
CHEST_Z, SPINE_Z, HIP_Z = D['chest_z'], D['spine_z'], D['hip_z']
TRX, TRY = D['torso_rx'], D['torso_ry']
UARM, FARM = D['upper_arm'], D['forearm']
SHX = D['shoulder_x']
LEG_X = D['leg_x']
KNEE_Z, ANKLE_Z = D['knee_z'], D['ankle_z']

parts = []          # (object, weight-spec)


def add(ob, weights):
    parts.append((ob, weights))
    return ob


def W_static(bone):
    return ('static', bone)


def W_by_z(bone_z_pairs):
    """weights along the torso by height"""
    return ('z', bone_z_pairs)


# ------------------------------------------------------------------- HEAD
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=24, radius=1.0)
bmesh.ops.scale(bm, vec=Vector((HEAD_RX, HEAD_RY, HEAD_RZ)), verts=bm.verts)
head = obj_from_bm('head', bm)
me = head.data
for v in me.vertices:
    t = -v.co.z / HEAD_RZ                       # 0 at equator 鈫?1 at chin
    if t > 0:
        # jaw narrows and the chin comes forward, like the sprite's face
        f = 1.0 - 0.34 * (t ** 1.5)
        v.co.x *= f
        v.co.y = v.co.y * (1.0 - 0.16 * t) - 0.010 * t
        # flatten the underside of the chin
        if t > 0.75:
            v.co.z += (t - 0.75) * 0.035
    else:
        # slightly flatten the crown; wide cranium
        u = -t
        v.co.z *= 1.0 - 0.05 * u * u
        v.co.x *= 1.0 + 0.05 * u
me.update()
bpy.context.view_layer.objects.active = head
head.select_set(True)
mod = head.modifiers.new('s', 'SUBSURF')
mod.levels = 2
bpy.ops.object.modifier_apply(modifier=mod.name)
head.select_set(False)
paint(head, 'skin', rough=0.55)
add(head, ('z', [(NECK_TOP - 0.04, 'neck'), (HEAD_C - HEAD_RZ * 0.55, 'head')]))

# ears
ears = []
for sx in (-1, 1):
    e = ellipsoid('ear', (sx * HEAD_RX * 0.99, 0.004, HEAD_C - 0.012),
                  (0.016, 0.030, 0.042), 12, 10,
                  rot=(0, 0, sx * 0.22))
    paint(e, 'skin', 0.55)
    add(e, W_static('head'))
    ears.append(e)

# --------------------------------------------------------------- face
EYE_Z = HEAD_C - 0.010
EYE_X = D['eye_x']
FY = -HEAD_RY * 0.985
for sx in (-1, 1):
    # the sprite's eyes are big dark ovals with a white glint, set wide
    sclera = ellipsoid('eye', (sx * EYE_X, FY * 0.90, EYE_Z),
                       (0.030, 0.020, 0.036), 16, 12)
    paint(sclera, 'eye', rough=0.22)
    add(sclera, W_static('head'))
    glint = ellipsoid('glint', (sx * EYE_X - sx * 0.006, FY * 1.01, EYE_Z + 0.013),
                      (0.009, 0.007, 0.010), 10, 8)
    paint(glint, 'eye_white', rough=0.1)
    add(glint, W_static('head'))
    # heavy black brow swept up toward the temple, as drawn
    brow = taper_lock('brow', (sx * (EYE_X - 0.034), FY * 0.96, EYE_Z + 0.040),
                      (sx * 0.9, -0.25, 0.30), 0.062, 0.013, 0.007, sides=4)
    paint(brow, 'hair', 0.5)
    add(brow, W_static('head'))

nose = ellipsoid('nose', (0, FY * 1.01, EYE_Z - 0.048), (0.017, 0.020, 0.015), 12, 10)
paint(nose, 'skin_shadow', 0.6)
add(nose, W_static('head'))

# mouth: a small dark line, slightly asymmetric like the art
mouth = bevel_box('mouth', (0.004, FY * 0.99, EYE_Z - 0.086),
                  (0.046, 0.012, 0.013), 0.005, 3)
paint(mouth, 'mouth', 0.5)
add(mouth, W_static('head'))

# ---------------------------------------------------------------- HAIR
# A skull cap, then layered tapered locks radiating out and down. The sprite's
# silhouette is ragged and uneven 鈥?this reproduces that rather than a helmet.
hair_parts = []
cap = ellipsoid('hair_cap', (0, 0.012, HEAD_C + 0.020),
                (HEAD_RX * 1.055, HEAD_RY * 1.035, HEAD_RZ * 0.98), 28, 18)
bm = bmesh.new()
bm.from_mesh(cap.data)
bmt = bmesh.new()
bm.to_mesh(bpy.data.meshes.new('tmp'))
bpy.context.view_layer.objects.active = cap
bpy.ops.object.mode_set(mode='EDIT')
bm = bmesh.from_edit_mesh(cap.data)
dead = []
for v in bm.verts:
    # carve the cap away from the face so it reads as a fringe over a brow,
    # and let it hang lower at the back over the nape
    if v.co.y < -0.01 and v.co.z < HEAD_C + 0.052:
        dead.append(v)
bmesh.ops.delete(bm, geom=dead, context='VERTS')
for v in bm.verts:
    if v.co.y > 0.02 and v.co.z < HEAD_C + 0.02:
        v.co.z -= 0.030
bmesh.update_edit_mesh(cap.data)
bpy.ops.object.mode_set(mode='OBJECT')
paint(cap, 'hair', 0.5)
hair_parts.append(cap)

N_LOCKS = 46
for i in range(N_LOCKS):
    # distribute over the upper hemisphere, biased away from the face
    theta = math.pi * (0.06 + 0.88 * random.random())        # 0=top
    phi = random.random() * 2 * math.pi
    # push locks toward the back and sides; the face stays clear
    if abs(phi - math.pi * 1.5) < 0.55:
        continue
    nx = math.sin(theta) * math.cos(phi)
    ny = math.sin(theta) * math.sin(phi)
    nz = math.cos(theta)
    base = Vector((nx * HEAD_RX * 1.03, ny * HEAD_RY * 1.03 + 0.012,
                   HEAD_C + nz * HEAD_RZ * 0.99))
    # locks near the crown sweep outward; lower ones hang down
    droop = min(1.0, max(0.0, 1.0 - nz))
    direction = Vector((nx * 1.25, ny * 1.25 - 0.25 * droop, -0.85 * droop + 0.35 * nz))
    L = 0.030 + 0.045 * random.random() + 0.012 * droop
    r0 = 0.020 + 0.010 * random.random()
    lock = taper_lock('lock', base, direction, L, r0, r0 * 0.42,
                      sides=4, twist=random.random() * 1.4)
    paint(lock, 'hair' if i % 4 else 'hair_hi', 0.5)
    hair_parts.append(lock)

# the fringe: pointed locks falling over the forehead, as in the front view
for i in range(9):
    a = -0.85 + 1.70 * i / 8.0                     # across the brow
    bx = math.sin(a) * HEAD_RX * 0.92
    bz = HEAD_C + 0.070 - 0.030 * abs(a)
    base = Vector((bx, -HEAD_RY * 0.70, bz))
    d = Vector((math.sin(a) * 0.35, -0.55, -0.90))
    lock = taper_lock('fringe', base, d, 0.048 + 0.020 * random.random(),
                      0.017, 0.006, sides=4, twist=random.random())
    paint(lock, 'hair', 0.5)
    hair_parts.append(lock)

# sideburn locks in front of the ears, as in the side view
for sx in (-1, 1):
    for k in range(2):
        base = Vector((sx * HEAD_RX * 0.96, -0.030 - k * 0.030, HEAD_C + 0.020))
        lock = taper_lock('side', base, (sx * 0.15, -0.15, -1.0),
                          0.070, 0.016, 0.007, sides=4, twist=0.5)
        paint(lock, 'hair', 0.5)
        hair_parts.append(lock)

# nape locks
for i in range(7):
    a = math.pi * (0.15 + 0.70 * i / 6.0)
    base = Vector((math.cos(a) * HEAD_RX * 0.85, HEAD_RY * 0.72,
                   HEAD_C + 0.010 - 0.02 * abs(math.cos(a))))
    lock = taper_lock('nape', base, (math.cos(a) * 0.3, 0.45, -0.9),
                      0.050, 0.018, 0.007, sides=4, twist=random.random())
    paint(lock, 'hair', 0.5)
    hair_parts.append(lock)

# --------------------------------------------------------------- NECK
neck = loft('neck', [
    (NECK_BOT - 0.02, 0.048, 0.045, 0, 0),
    ((NECK_BOT + NECK_TOP) * 0.5, 0.044, 0.042, 0, 0.004),
    (NECK_TOP + 0.02, 0.048, 0.046, 0, 0.004),
], seg=16, cap_bot=False, cap_top=False)
paint(neck, 'skin', 0.55)
add(neck, ('z', [(NECK_BOT + 0.02, 'neck'), (NECK_TOP, 'head')]))

# --------------------------------------------------------------- TORSO
# tee: a tapered cylinder that the open jacket reveals down the middle
shirt = loft('shirt', [
    (HIP_Z - 0.03, TRX * 0.86, TRY * 0.86, 0, 0),
    (HIP_Z + 0.10, TRX * 0.92, TRY * 0.94, 0, 0),
    (SPINE_Z, TRX * 0.97, TRY * 0.99, 0, 0),
    (CHEST_Z, TRX * 1.00, TRY * 1.02, 0, 0),
    (SHOULDER_Z - 0.03, TRX * 0.95, TRY * 0.95, 0, 0),
], seg=24)
shirt.data.materials.clear()
for k in ('shirt_red', 'shirt_green', 'shirt_green2'):
    shirt.data.materials.append(M(k, 0.82))
zs = [s[0] for s in [(HIP_Z - 0.03,), (SHOULDER_Z - 0.03,)]]
lo, hi = HIP_Z - 0.03, SHOULDER_Z - 0.03
for p in shirt.data.polygons:
    t = (p.center.z - lo) / (hi - lo)
    p.material_index = min(2, int(t * 9) % 3)
add(shirt, ('z', [(HIP_Z, 'hips'), (SPINE_Z, 'spine'), (CHEST_Z + 0.02, 'chest')]))

# jacket shell: same silhouette, wider, with the front cut open in a V
jacket = loft('jacket', [
    (HIP_Z - 0.055, TRX * 1.02, TRY * 1.02, 0, 0),
    (HIP_Z + 0.08, TRX * 1.10, TRY * 1.12, 0, 0),
    (SPINE_Z, TRX * 1.10, TRY * 1.13, 0, 0),
    (CHEST_Z, TRX * 1.09, TRY * 1.11, 0, 0),
    (SHOULDER_Z - 0.02, TRX * 1.02, TRY * 1.00, 0, 0),
], seg=26, cap_bot=True, cap_top=True)
bpy.context.view_layer.objects.active = jacket
bpy.ops.object.mode_set(mode='EDIT')
bm = bmesh.from_edit_mesh(jacket.data)
dead = []
for f in bm.faces:
    c = f.calc_center_median()
    # V opening: narrow at the collar, wide at the hem
    half = 0.030 + 0.075 * max(0.0, (SPINE_Z - c.z)) / 0.20
    if c.y < -0.01 and abs(c.x) < half:
        dead.append(f)
bmesh.ops.delete(bm, geom=dead, context='FACES')
bmesh.update_edit_mesh(jacket.data)
bpy.ops.object.mode_set(mode='OBJECT')
paint(jacket, 'jacket', 0.8)
add(jacket, ('z', [(HIP_Z, 'hips'), (SPINE_Z, 'spine'), (CHEST_Z + 0.02, 'chest')]))

# collar: a band around the back of the neck that flares into the lapels
collar = loft('collar', [
    (SHOULDER_Z - 0.045, TRX * 1.02, TRY * 1.00, 0, 0),
    (SHOULDER_Z + 0.015, TRX * 0.96, TRY * 0.93, 0, 0),
    (SHOULDER_Z + 0.045, TRX * 0.80, TRY * 0.80, 0, 0),
], seg=26, cap_bot=False, cap_top=False)
bpy.context.view_layer.objects.active = collar
bpy.ops.object.mode_set(mode='EDIT')
bm = bmesh.from_edit_mesh(collar.data)
dead = []
for f in bm.faces:
    c = f.calc_center_median()
    if c.y < -0.02 and abs(c.x) < 0.10:
        dead.append(f)
bmesh.ops.delete(bm, geom=dead, context='FACES')
bmesh.update_edit_mesh(collar.data)
bpy.ops.object.mode_set(mode='OBJECT')
paint(collar, 'jacket', 0.8)
add(collar, W_static('chest'))

# lapels: two tapered plates following the V, one each side
for sx in (-1, 1):
    lap = taper_lock('lapel', (sx * 0.020, -TRY * 0.99, CHEST_Z + 0.075),
                     (sx * 0.55, -0.28, -0.86), 0.165, 0.052, 0.030, sides=4)
    paint(lap, 'jacket', 0.8)
    add(lap, ('z', [(HIP_Z, 'hips'), (SPINE_Z, 'spine'), (CHEST_Z, 'chest')]))

# pockets: two patch slabs low on the jacket front
for sx in (-1, 1):
    p = bevel_box('pocket', (sx * 0.088, -TRY * 1.06, HIP_Z + 0.065),
                  (0.070, 0.016, 0.070), 0.008, 3)
    paint(p, 'jacket_shadow', 0.85)
    add(p, W_static('hips'))

# patch on the left chest, implied by the sprite's mottled tan panel
patch = bevel_box('chestpatch', (-0.070, -TRY * 1.10, CHEST_Z - 0.005),
                  (0.095, 0.012, 0.105), 0.008, 3)
paint(patch, 'jacket_shadow', 0.85)
add(patch, W_static('chest'))

# ---------------------------------------------------------------- ARMS
for sx, side in ((-1, 'L'), (1, 'R')):
    x = sx * SHX
    # shoulder cap
    cap = ellipsoid('shoulder', (x, 0, SHOULDER_Z + 0.005),
                    (0.062, 0.060, 0.058), 16, 12)
    paint(cap, 'jacket', 0.8)
    add(cap, W_static('chest'))

    upper = loft('upperarm', [
        (SHOULDER_Z - UARM, 0.043, 0.043, 0, 0),
        (SHOULDER_Z - UARM * 0.5, 0.047, 0.047, 0, 0),
        (SHOULDER_Z - 0.02, 0.055, 0.055, 0, 0),
    ], seg=16, cap_bot=True, cap_top=True)
    upper.location.x = x
    paint(upper, 'jacket', 0.8)
    add(upper, W_static('arm' + side))

    wz = SHOULDER_Z - UARM - FARM
    fore = loft('forearm', [
        (wz, 0.034, 0.034, 0, 0),
        (wz + FARM * 0.35, 0.038, 0.038, 0, 0),
        (wz + FARM * 0.80, 0.046, 0.046, 0, 0),
        (SHOULDER_Z - UARM + 0.005, 0.050, 0.050, 0, 0),
    ], seg=16)
    fore.location.x = x
    paint(fore, 'jacket_shadow', 0.82)
    add(fore, W_static('forearm' + side))

    hand = ellipsoid('hand', (x, -0.004, wz - 0.040),
                     (0.041, 0.034, 0.055), 16, 12)
    paint(hand, 'skin', 0.55)
    add(hand, W_static('forearm' + side))
    thumb = ellipsoid('thumb', (x - sx * 0.030, -0.030, wz - 0.030),
                      (0.016, 0.018, 0.026), 10, 8, rot=(0, 0, sx * 0.4))
    paint(thumb, 'skin', 0.55)
    add(thumb, W_static('forearm' + side))

# ---------------------------------------------------------------- LEGS
for sx, side in ((-1, 'L'), (1, 'R')):
    x = sx * LEG_X
    thigh = loft('thigh', [
        (KNEE_Z - 0.005, 0.056, 0.060, 0, 0),
        (KNEE_Z + (HIP_Z - KNEE_Z) * 0.5, 0.064, 0.068, 0, 0),
        (HIP_Z + 0.030, 0.075, 0.078, 0, 0),
    ], seg=16)
    thigh.location.x = x
    paint(thigh, 'jeans', 0.86)
    add(thigh, W_static('thigh' + side))

    shin = loft('shin', [
        (ANKLE_Z + 0.010, 0.043, 0.046, 0, 0),
        (ANKLE_Z + (KNEE_Z - ANKLE_Z) * 0.45, 0.049, 0.052, 0, 0),
        (KNEE_Z + 0.010, 0.055, 0.058, 0, 0),
    ], seg=16)
    shin.location.x = x
    paint(shin, 'jeans', 0.86)
    add(shin, W_static('shin' + side))

    # cuff, slightly wider and darker, as the art's dark band above the shoe
    cuff = loft('cuff', [
        (ANKLE_Z + 0.012, 0.049, 0.052, 0, 0),
        (ANKLE_Z + 0.055, 0.052, 0.055, 0, 0),
    ], seg=16, cap_bot=False, cap_top=False)
    cuff.location.x = x
    paint(cuff, 'jeans_dark', 0.86)
    add(cuff, W_static('shin' + side))

    # sneaker: rounded body, white sole, toe pointing -Y
    body = bevel_box('shoe', (x, -0.040, ANKLE_Z * 0.55),
                     (0.086, 0.175, 0.062), 0.020, 4)
    paint(body, 'shoe', 0.62)
    add(body, W_static('foot' + side))
    toe = ellipsoid('toe', (x, -0.120, ANKLE_Z * 0.52),
                    (0.043, 0.045, 0.030), 14, 10)
    paint(toe, 'shoe', 0.62)
    add(toe, W_static('foot' + side))
    sole = bevel_box('sole', (x, -0.040, 0.018), (0.090, 0.184, 0.030), 0.010, 3)
    paint(sole, 'sole', 0.5)
    add(sole, W_static('foot' + side))

# ---------------------------------------------------------- FLASHLIGHT
fx = D['hand_r_x']
fz = D['hand_r_z']
fl = loft('flashlight', [
    (fz - 0.070, 0.019, 0.019, 0, 0),
    (fz + 0.055, 0.022, 0.022, 0, 0),
    (fz + 0.066, 0.029, 0.029, 0, 0),
    (fz + 0.080, 0.029, 0.029, 0, 0),
], seg=14)
fl.location.x = fx
paint(fl, 'flashlight', 0.42)
add(fl, W_static('forearmR'))
lens = ellipsoid('lens', (fx, 0, fz + 0.082), (0.026, 0.026, 0.008), 14, 8)
paint(lens, 'eye_white', 0.12)
add(lens, W_static('forearmR'))

# =============================================================== merge
# join() invalidates the source objects, so snapshot their vertex counts and
# their space-separated material slots while the data still exists.
part_counts = [(len(ob.data.vertices), w) for ob, w in parts]
bpy.ops.object.select_all(action='DESELECT')
for ob, _ in parts:
    ob.select_set(True)
bpy.context.view_layer.objects.active = parts[0][0]
bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
body.name = 'Mike'
body.data.name = 'Mike'

# ------------------------------------------------------- armature
bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
rig = bpy.context.object
rig.name = 'CharacterRig'
rig.data.name = 'CharacterRig'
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


bone('hips', (0, 0, HIP_Z), (0, 0, SPINE_Z))
bone('spine', (0, 0, SPINE_Z), (0, 0, CHEST_Z), 'hips')
bone('chest', (0, 0, CHEST_Z), (0, 0, SHOULDER_Z + 0.015), 'spine')
bone('neck', (0, 0, SHOULDER_Z + 0.015), (0, 0, NECK_TOP), 'chest')
bone('head', (0, 0, NECK_TOP), (0, 0, HEAD_C + HEAD_RZ), 'neck')
for sx, side in ((-1, 'L'), (1, 'R')):
    x = sx * SHX
    bone('shoulder' + side, (sx * 0.030, 0, SHOULDER_Z),
         (x, 0, SHOULDER_Z), 'chest')
    bone('arm' + side, (x, 0, SHOULDER_Z), (x, 0, SHOULDER_Z - UARM), 'shoulder' + side)
    bone('forearm' + side, (x, 0, SHOULDER_Z - UARM),
         (x, 0, SHOULDER_Z - UARM - FARM), 'arm' + side)
    bone('thigh' + side, (sx * LEG_X, 0, HIP_Z), (sx * LEG_X, 0, KNEE_Z), 'hips')
    bone('shin' + side, (sx * LEG_X, 0, KNEE_Z), (sx * LEG_X, 0, ANKLE_Z), 'thigh' + side)
    bone('foot' + side, (sx * LEG_X, 0, ANKLE_Z), (sx * LEG_X, -0.14, 0.015), 'shin' + side)
bpy.ops.object.mode_set(mode='OBJECT')

# ------------------------------------------------------- weights
body.vertex_groups.clear()
for name in [b.name for b in rig.data.bones]:
    body.vertex_groups.new(name=name)

vg = {g.name: g for g in body.vertex_groups}
me = body.data
nverts = len(me.vertices)

# resolve each source part's weight spec over the merged vertex range.
# After join, vertices keep their original order grouped by object, so we
# recompute the ranges from the object list we joined in order.
ranges = []
idx = 0
for n, w in part_counts:
    ranges.append((idx, idx + n, w))
    idx += n
assert idx == nverts, (idx, nverts)

def smoothstep(a, b, x):
    if b == a:
        return 0.0 if x < a else 1.0
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)

for (i0, i1, w) in ranges:
    kind = w[0]
    if kind == 'static':
        g = vg[w[1]]
        g.add(list(range(i0, i1)), 1.0, 'REPLACE')
    else:
        # (z, bone) breakpoints: weight the vertices by height between them
        pts = w[1]
        for vi in range(i0, i1):
            z = me.vertices[vi].co.z
            # find the two neighbouring breakpoints
            lo_b, hi_b = pts[0][1], pts[-1][1]
            w_lo = w_hi = 0.0
            for (za, ba), (zb, bb) in zip(pts, pts[1:]):
                if za <= z <= zb:
                    t = smoothstep(za, zb, z)
                    w_lo, w_hi = 1 - t, t
                    lo_b, hi_b = ba, bb
                    break
            else:
                if z < pts[0][0]:
                    lo_b = pts[0][1]; w_lo = 1.0
                else:
                    lo_b = pts[-1][1]; w_lo = 1.0
                hi_b = None
            if hi_b and w_hi > 0.0005:
                vg[lo_b].add([vi], w_lo, 'REPLACE')
                vg[hi_b].add([vi], w_hi, 'REPLACE')
            else:
                vg[lo_b].add([vi], 1.0, 'REPLACE')

body.parent = rig
mod = body.modifiers.new('Armature', 'ARMATURE')
mod.object = rig
mod.use_vertex_groups = True

# ------------------------------------------------------- export
os.makedirs(os.path.dirname(OUT_PATH) or '.', exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(
    filepath=OUT_PATH,
    export_format='GLB',
    export_skins=True,
    export_animations=False,
    export_apply=False,
    export_yup=True,
    export_draco_mesh_compression_enable=False,
)
print('WROTE', OUT_PATH, os.path.getsize(OUT_PATH),
      'verts', nverts, 'tris', len(me.loop_triangles))
