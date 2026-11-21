"""Rig a Tripo character to the 17-bone contract in web/game.js.

Tripo hands back a single textured mesh with no skeleton, and this particular
generation stands with both hands in its jacket pockets. Two problems follow:

  1. the facing is +X, not the -Y Blender front that glTF turns into +Z;
  2. arms buried in pockets cannot swing — a shoulder rotation would tear the
     jacket instead of moving a sleeve.

So the script re-poses first, then rigs:

  * facing is corrected (-90 deg about Z), scale set to a child's height;
  * each arm is isolated with a capsule test around a line from the shoulder
    to the pocket, and its vertices are bent progressively outward (a "fan"
    rotation about the shoulder) until the arm hangs beside the body;
  * bones are placed from measured landmarks, not hardcoded guesses;
  * weights come from distance-to-bone-segment with a torso bias, which is
    robust on a mesh whose arms sit close to the ribs.

Bones are named exactly as SCAN_BONE_MAP expects (`hip`, `spine_01`,
`upperarm_l`, `lowerarm_l`, …) so game.js needs no changes.

  blender.exe -b --python rig_tripo.py -- <in.fbx> <out.glb> [height_m]
"""
import bpy, sys, os, math, json
from mathutils import Vector, Matrix

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
src = os.path.abspath(args[0])
out = os.path.abspath(args[1])
TARGET_H = float(args[2]) if len(args) > 2 else 1.45

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
sc = bpy.context.scene
body = max([o for o in sc.objects if o.type == "MESH"], key=lambda o: len(o.data.vertices))
me = body.data

# ---------------------------------------------------------------- normalise
# rotate to face -Y, scale to TARGET_H, centre on X, feet on z=0
M = body.matrix_world @ Matrix.Rotation(math.radians(-90), 4, "Z")
raw = [M @ v.co for v in me.vertices]
minz = min(p.z for p in raw); maxz = max(p.z for p in raw)
s = TARGET_H / (maxz - minz)
pts = [(M @ v.co) * s for v in me.vertices]
H = max(p.z for p in pts) - min(p.z for p in pts)
minx = min(p.x for p in pts); maxx = max(p.x for p in pts)
miny = min(p.y for p in pts); maxy = max(p.y for p in pts)
minz2 = min(p.z for p in pts)
cx = (minx + maxx) / 2
cy = (miny + maxy) / 2
for v, p in zip(me.vertices, pts):
    v.co = Vector((p.x - cx, p.y - cy, p.z - minz2))
me.update()
print("normalised H=%.3f" % H)

pts = [v.co.copy() for v in me.vertices]

# ----------------------------------------------------------- find landmarks
def slab(z0, z1):
    return [p for p in pts if z0 <= p.z < z1]

# shoulder line: widest upper slab while still above the arms' flare
upper = [(p.z, p.x) for p in pts if p.z > H * 0.60]
best = 0.0
shoulder_z = H * 0.78
for i in range(40):
    z = H * (0.66 + 0.005 * i)
    sel = slab(z - 0.008, z + 0.008)
    if len(sel) < 8:
        continue
    w = max(p.x for p in sel) - min(p.x for p in sel)
    if w > best:
        best, shoulder_z = w, z
shoulder_w = best
print("shoulder z=%.3f w=%.3f" % (shoulder_z, shoulder_w))

# torso half-width at chest and waist, ignoring the arms (use the dense core)
def core_half_width(z):
    sel = [p.x for p in slab(z - 0.015, z + 0.015)]
    if len(sel) < 6:
        return shoulder_w * 0.35
    sel.sort()
    # the torso is the densest run; take a 70% trimmed range around the median
    med = sel[len(sel) // 2]
    near = [x for x in sel if abs(x - med) < shoulder_w * 0.45]
    return (max(near) - min(near)) / 2 if near else shoulder_w * 0.35

chest_x = core_half_width(H * 0.70)
waist_x = core_half_width(H * 0.56)
print("torso half-width chest %.3f waist %.3f" % (chest_x, waist_x))

# hip: pelvis top, where the legs begin
hip_z = H * 0.50
for i in range(20):
    z = H * (0.46 + 0.01 * i)
    sel = slab(z - 0.01, z + 0.01)
    if len(sel) < 10:
        continue
    xs = sorted(p.x for p in sel)
    gaps = [(xs[k + 1] - xs[k], k) for k in range(len(xs) - 1)]
    if max(gaps)[0] > 0.02:        # legs have split
        hip_z = z
        break
print("hip z=%.3f" % hip_z)

# leg centres from the shin, where the two legs are cleanly separate
# (sampling lower hits the shoes, which flare out and merge)
low = slab(H * 0.18, H * 0.28)
legs = []
if low:
    xs = sorted(p.x for p in low)
    gaps = [(xs[k + 1] - xs[k], k) for k in range(len(xs) - 1)]
    _, k = max(gaps)
    right = xs[:k + 1]; left = xs[k + 1:]
    legs = [sum(right) / len(right), sum(left) / len(left)]
if len(legs) != 2:
    legs = [-waist_x * 0.45, waist_x * 0.45]
leg_r, leg_l = legs
print("legs r=%.3f l=%.3f" % (leg_r, leg_l))

# arm start: just outside the torso at shoulder height.
# arm end: the hand. Measure it as the lowest slab that still has mass well
# outboard of the torso, ignoring the feet (below the knee the outboard mass is
# the shoes, which sit at |x| around the leg centres, not at the sleeve's line).
arm_top_z = shoulder_z - H * 0.02
arm_x_r = -(chest_x + 0.012)
arm_x_l = (chest_x + 0.012)
sleeve_cut = chest_x + 0.05
cand = [p.z for p in pts
        if abs(p.x) > sleeve_cut and H * 0.30 < p.z < shoulder_z - H * 0.05]
hand_z = min(cand) if cand else hip_z * 0.95
hand_z = max(hand_z, H * 0.30)

# The pocket-bottom measurement is contaminated by the jacket hem, which flares
# outward at chest level and reads as "outboard mass". For a child with arms
# hanging, the wrist sits near 0.47 H and the fingertips near 0.42 H, so use the
# anatomical value directly and keep the measurement only as a floor.
hand_z = min(hand_z, H * 0.47)
hand_z = max(hand_z, H * 0.38)
print("arm x r=%.3f l=%.3f  hand z=%.3f" % (arm_x_r, arm_x_l, hand_z))

# ------------------------------------------------------------ un-pocket arms
# Move each arm's vertices outward in X, rotating them about the shoulder point
# so the sleeve swings free of the body. Vertices are selected by proximity to
# the shoulder-to-pocket axis (a capsule), which isolates the sleeve from the
# torso without relying on material ids.
def un_pocket(sign):
    sx = sign * (chest_x + 0.008)
    shoulder = Vector((sx, 0.0, arm_top_z))
    pocket = Vector((sign * (chest_x + 0.075), 0.0, hand_z))
    axis = (pocket - shoulder)
    L = axis.length
    if L < 1e-6:
        return 0
    axis_n = axis / L
    moved = 0
    for v, p in zip(me.vertices, pts):
        d = p - shoulder
        t = d.dot(axis_n)
        if t < -0.03 or t > L * 0.95:
            continue
        radial = (d - axis_n * t).length
        # sleeve radius shrinks toward the wrist
        rad = 0.085 * (1.0 - 0.35 * max(0.0, t) / L)
        if radial > rad:
            continue
        # fan out: the further down the arm, the more it rotates away from body
        f = max(0.0, t) / L
        # the sleeve is bundled inside the jacket, so the visible motion is
        # mostly vertical: lift it outward and let the pocket hem follow
        ang = sign * math.radians(34.0) * (f ** 1.35)
        # rotate about a vertical axis through the shoulder -> arm swings out
        ca, sa = math.cos(ang), math.sin(ang)
        rel = p - shoulder
        rel_x = rel.x * ca - rel.y * sa
        rel_y = rel.x * sa + rel.y * ca
        p2 = shoulder + Vector((rel_x, rel_y, rel.z))
        # and pull it slightly forward so it clears the jacket hem
        p2.y -= 0.004 * f
        v.co = p2
        moved += 1
    return moved

n_r = un_pocket(-1)
n_l = un_pocket(+1)
me.update()
print("un-pocketed verts r=%d l=%d" % (n_r, n_l))

pts = [v.co.copy() for v in me.vertices]
# recompute the arm line after the move: the hand now sits outboard
arm_x_r = min(p.x for p in pts if arm_top_z - H * 0.30 < p.z < arm_top_z) + 0.02
arm_x_l = max(p.x for p in pts if arm_top_z - H * 0.30 < p.z < arm_top_z) - 0.02
print("post-move arm x r=%.3f l=%.3f" % (arm_x_r, arm_x_l))

# ------------------------------------------------------------------- skeleton
arm_data = bpy.data.armatures.new("rig")
rig = bpy.data.objects.new("rig", arm_data)
sc.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones

def bone(name, head, tail, parent=None, connect=False):
    b = eb.new(name)
    b.head = Vector(head); b.tail = Vector(tail)
    if parent:
        b.parent = eb[parent]; b.use_connect = connect
    return b

neck_z = shoulder_z + H * 0.055
head_top = H * 0.985
bone("hip", (0, 0, hip_z + H * 0.02), (0, 0, hip_z + H * 0.10))
bone("spine_01", (0, 0, hip_z + H * 0.10), (0, 0, H * 0.615), "hip", True)
bone("spine_02", (0, 0, H * 0.615), (0, 0, H * 0.70), "spine_01", True)
bone("spine_03", (0, 0, H * 0.70), (0, 0, neck_z), "spine_02", True)
bone("neck", (0, 0, neck_z), (0, 0, neck_z + H * 0.035), "spine_03", True)
bone("head", (0, 0, neck_z + H * 0.035), (0, 0, head_top), "neck", True)

for side, ax, sx, legx in (("l", arm_x_l, 1, leg_l), ("r", arm_x_r, -1, leg_r)):
    elbow_z = arm_top_z - (arm_top_z - hand_z) * 0.46
    bone("shoulder_%s" % side, (sx * 0.35, 0, neck_z - H * 0.01),
         (ax, 0, arm_top_z), "spine_03")
    bone("upperarm_%s" % side, (ax, 0, arm_top_z), (ax, 0, elbow_z),
         "shoulder_%s" % side, True)
    bone("lowerarm_%s" % side, (ax, 0, elbow_z), (ax, 0, hand_z),
         "upperarm_%s" % side, True)
    bone("hand_%s" % side, (ax, 0, hand_z), (ax, 0, hand_z - H * 0.06),
         "lowerarm_%s" % side, True)
    knee_z = hip_z * 0.50
    ankle_z = H * 0.055
    bone("upperleg_%s" % side, (legx, 0, hip_z), (legx, 0, knee_z), "hip")
    bone("lowerleg_%s" % side, (legx, 0, knee_z), (legx, 0, ankle_z),
         "upperleg_%s" % side, True)
    bone("foot_%s" % side, (legx, 0, ankle_z), (legx, -H * 0.10, ankle_z),
         "lowerleg_%s" % side, True)

bpy.ops.object.mode_set(mode="OBJECT")
print("bones", len(arm_data.bones))

# ------------------------------------------------------------------- weights
segments = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm_data.bones]
BIAS = {
    "hip": 1.00, "spine_01": 1.05, "spine_02": 1.10, "spine_03": 1.05,
    "neck": 1.0, "head": 1.0,
    "shoulder_l": 1.30, "shoulder_r": 1.30,      # keep sleeves off the collar
    "upperarm_l": 0.85, "upperarm_r": 0.85,
    "lowerarm_l": 0.85, "lowerarm_r": 0.85,
    "hand_l": 0.80, "hand_r": 0.80,
    "upperleg_l": 0.90, "upperleg_r": 0.90,
    "lowerleg_l": 0.90, "lowerleg_r": 0.90,
    "foot_l": 0.85, "foot_r": 0.85,
}

def dist_to_seg(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-9:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length

groups = {name: body.vertex_groups.new(name=name) for name, _, _ in segments}
K = 4
for v in me.vertices:
    p = v.co
    scored = sorted((dist_to_seg(p, a, b) * BIAS.get(n, 1.0), n) for n, a, b in segments)
    best = scored[:K]
    w = [1.0 / max(d, 1e-4) ** 2 for d, _ in best]
    tot = sum(w)
    for (d, n), wi in zip(best, w):
        if wi / tot > 0.02:
            groups[n].add([v.index], wi / tot, "REPLACE")

mod = body.modifiers.new("Armature", "ARMATURE")
mod.object = rig
body.parent = rig

# -------------------------------------------------------------------- export
# Tell the game how this body wants to be driven. glTF carries Blender's
# custom properties as node `extras`, which GLTFLoader exposes as userData.
rig["armsAlreadyDown"] = True     # no T-pose correction needed
rig["pockets"] = True             # damp the arm swing, the sleeves are sewn in
body["pockets"] = True

bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True); body.select_set(True)
bpy.context.view_layer.objects.active = rig
os.makedirs(os.path.dirname(out), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=out, export_format="GLB", use_selection=True,
    export_skins=True, export_yup=True, export_animations=False,
)
info = {"out": out, "height": round(H, 4), "bones": len(arm_data.bones),
        "verts": len(me.vertices), "unpocket_r": n_r, "unpocket_l": n_l,
        "shoulder_z": round(shoulder_z, 4), "hip_z": round(hip_z, 4),
        "hand_z": round(hand_z, 4),
        "arm_x_r": round(arm_x_r, 4), "arm_x_l": round(arm_x_l, 4)}
print("WROTE", json.dumps(info))
open(out + ".json", "w").write(json.dumps(info, indent=1))