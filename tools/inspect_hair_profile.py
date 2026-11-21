import bpy
import bmesh
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")
mesh = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name != 'Icosphere'][0]

bm = bmesh.new()
bm.from_mesh(mesh.data)
bm.verts.ensure_lookup_table()

# Face vertices: Y < -0.01 and Z in [1.16, 1.34] and |X| < 0.08
face_v = [v for v in bm.verts if v.co.y < -0.01 and 1.16 <= v.co.z <= 1.34 and abs(v.co.x) <= 0.08]
print(f"Face verts: {len(face_v)}")
if face_v:
    min_y = min(v.co.y for v in face_v)
    nose_tip = [v for v in face_v if abs(v.co.y - min_y) < 0.005]
    print(f"Nose tip approx Y={min_y:.4f}, count={len(nose_tip)}, Z={[round(v.co.z, 3) for v in nose_tip]}")

# Hair vertices:
# Top crown: Z > 1.35
# Forehead fringe (bangs): Z in [1.30, 1.37], Y in [-0.07, -0.02]
# Sides: |X| > 0.065, Z in [1.22, 1.38]
# Back: Y > 0.04, Z in [1.20, 1.38]
crown_v = [v for v in bm.verts if v.co.z > 1.36]
bangs_v = [v for v in bm.verts if 1.28 <= v.co.z <= 1.36 and v.co.y < -0.02]
sides_v = [v for v in bm.verts if abs(v.co.x) > 0.065 and 1.22 <= v.co.z <= 1.38]
back_v = [v for v in bm.verts if v.co.y > 0.04 and 1.20 <= v.co.z <= 1.38]

print(f"Crown verts: {len(crown_v)}, Bangs verts: {len(bangs_v)}, Sides verts: {len(sides_v)}, Back verts: {len(back_v)}")
bm.free()