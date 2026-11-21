import bpy
import bmesh
import math
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")

# Find the character mesh and the armature
mesh_obj = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name != 'Icosphere'][0]
arm_obj = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE'][0]

print("Mesh:", mesh_obj.name, "Armature:", arm_obj.name)

bm = bmesh.new()
bm.from_mesh(mesh_obj.data)
bm.verts.ensure_lookup_table()

# Sculpt pass:
# Finn Wolfhard Mike Wheeler Season 1 characteristics:
# 1. Iconic 80s bowl-cut / mop hair:
#    - Fluff up crown (Z > 1.34) slightly upwards and forwards
#    - Extend bangs / fringe (Z in [1.28, 1.35], Y < -0.015) outward and downward across forehead
#    - Flare side bowl-cut hair (Z in [1.22, 1.35], |X| > 0.055) slightly outward to create the characteristic mop silhouette
#    - Volumize the back nape (Z in [1.20, 1.35], Y > 0.035)
# 2. Delicate youth facial features:
#    - Straight, refined nose bridge (Z in [1.25, 1.29], Y < -0.035, |X| < 0.016): slight definition
#    - Refined, slim jawline / chin (Z in [1.16, 1.22], Y < -0.01, |X| < 0.045): narrow slightly inwards for Finn's delicate chin

mod_count = 0
for v in bm.verts:
    x, y, z = v.co.x, v.co.y, v.co.z
    dx, dy, dz = 0.0, 0.0, 0.0

    # Hair crown volume
    if z > 1.35:
        # Dome-shaped expansion
        factor = (z - 1.35) / 0.115
        dz += 0.012 * factor
        # Expand slightly laterally and front-back
        dx += x * 0.06 * factor
        dy += y * 0.05 * factor
        mod_count += 1

    # Bangs / Forehead mop (Finn's signature straight-across fringe)
    if 1.28 <= z <= 1.36 and y < -0.015:
        factor = (1.36 - z) / 0.08
        front_factor = min(1.0, max(0.0, (-y - 0.015) / 0.05))
        # Push fringe forward and slightly down over forehead
        dy -= 0.011 * factor * front_factor
        dz -= 0.005 * factor * front_factor
        mod_count += 1

    # Side bowl-cut volume (covering ears in 80s style)
    if 1.22 <= z <= 1.36 and abs(x) > 0.052:
        side_factor = min(1.0, (abs(x) - 0.052) / 0.04)
        vert_factor = math.sin((z - 1.22) / 0.14 * math.pi)
        dx += math.copysign(0.013 * side_factor * vert_factor, x)
        # slight forward curve at sides
        if y < 0.02:
            dy -= 0.005 * side_factor * vert_factor
        mod_count += 1

    # Back nape volume
    if 1.20 <= z <= 1.35 and y > 0.035:
        back_factor = min(1.0, (y - 0.035) / 0.05)
        vert_factor = math.sin((z - 1.20) / 0.15 * math.pi)
        dy += 0.010 * back_factor * vert_factor
        mod_count += 1

    # Chin and jawline refinement (slight taper for Finn's slender youth profile)
    if 1.16 <= z <= 1.22 and y < -0.01 and abs(x) < 0.05:
        chin_factor = (1.22 - z) / 0.06
        dx *= (1.0 - 0.05 * chin_factor)
        # subtle chin definition
        if abs(x) < 0.018 and y < -0.04:
            dy -= 0.003 * chin_factor
        mod_count += 1

    # Nose bridge straightness refinement
    if 1.24 <= z <= 1.29 and y < -0.038 and abs(x) < 0.018:
        # Refine bridge
        dy -= 0.004 * (1.0 - abs(x) / 0.018)
        mod_count += 1

    v.co.x += dx
    v.co.y += dy
    v.co.z += dz

print(f"Sculpt completed: {mod_count} vertex adjustments applied.")

bm.to_mesh(mesh_obj.data)
bm.free()
mesh_obj.data.update()

# Re-export GLB preserving all armature, weights, and textures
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
print("Successfully exported updated mike_fixed.glb")