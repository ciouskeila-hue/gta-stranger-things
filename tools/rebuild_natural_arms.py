import bpy
import bmesh
from mathutils import Vector, Matrix

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")

arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
mesh = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'Icosphere')

# In make_mike8.py, rest arm points were:
# shoulder: (0.1559, 0.0394, 1.0834)
# elbow:    (0.1501, 0.0075, 0.9248) -> inward towards pocket
# wrist:    (0.1154, -0.0259, 0.8036) -> forward into pocket!
#
# To achieve GTA 5/6 natural hanging arms at side:
# The arms should hang straight down along the thighs:
# Natural elbow: (0.170, 0.010, 0.920)
# Natural wrist: (0.175, 0.000, 0.760)
# Hand:          (0.175, 0.000, 0.680)

# 1. Update arm edit bones to natural straight hanging position
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones

for side, sx in (("l", 1.0), ("r", -1.0)):
    ua = eb.get("upperarm_" + side)
    la = eb.get("lowerarm_" + side)
    hd = eb.get("hand_" + side)
    sh = eb.get("shoulder_" + side)

    S = Vector((0.160 * sx, 0.025, 1.050))
    E = Vector((0.172 * sx, 0.010, 0.915))
    W = Vector((0.175 * sx, 0.000, 0.770))
    H = Vector((0.175 * sx, -0.005, 0.680))

    if sh:
        sh.head = Vector((0.320 * sx, 0.0, 1.022))
        sh.tail = S
    if ua:
        ua.head, ua.tail = S, E
    if la:
        la.head, la.tail = E, W
    if hd:
        hd.head, hd.tail = W, H

bpy.ops.object.mode_set(mode='OBJECT')

# 2. Deform sleeve mesh vertices to follow the new natural straight arm position
# Vertices belonging to arm groups should be shifted out of the pocket to the side
vg_map = {vg.name: vg.index for vg in mesh.vertex_groups}
arm_vgs_l = [vg_map[n] for n in ["upperarm_l", "lowerarm_l", "hand_l"] if n in vg_map]
arm_vgs_r = [vg_map[n] for n in ["upperarm_r", "lowerarm_r", "hand_r"] if n in vg_map]

for v in mesh.data.vertices:
    # Check left arm
    wl = sum(g.weight for g in v.groups if g.group in arm_vgs_l)
    wr = sum(g.weight for g in v.groups if g.group in arm_vgs_r)

    if wl > 0.15 and v.co.z < 1.02:
        # Move from pocket (y < 0, x ~ 0.11) towards natural hang (y ~ 0.005, x ~ 0.17)
        factor = min(1.0, wl) * (1.02 - v.co.z) / 0.25
        v.co.x += 0.045 * factor
        v.co.y += 0.025 * factor
        v.co.z -= 0.015 * factor

    if wr > 0.15 and v.co.z < 1.02:
        factor = min(1.0, wr) * (1.02 - v.co.z) / 0.25
        v.co.x -= 0.045 * factor
        v.co.y += 0.025 * factor
        v.co.z -= 0.015 * factor

# Remove stray arm weights from torso center (|x| < 0.11 and z in [0.70, 0.95])
all_arm_vgs = arm_vgs_l + arm_vgs_r
for v in mesh.data.vertices:
    if abs(v.co.x) < 0.11 and 0.68 <= v.co.z <= 0.98:
        for g in list(v.groups):
            if g.group in all_arm_vgs:
                # Remove arm weight from torso
                mesh.vertex_groups[g.group].remove([v.index])

mesh.data.update()

out_path = r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb"
bpy.ops.export_scene.gltf(
    filepath=out_path,
    export_format='GLB',
    use_selection=False,
    export_skins=True,
    export_all_influences=True,
    export_materials='EXPORT',
    export_image_format='AUTO'
)
print("Successfully rebuilt natural hanging arm mesh and skeleton for Mike!")