import bpy
import bmesh
import math
from mathutils import Vector, Matrix

# Path to glb
glb_path = r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb"

# Clear existing objects
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path)

mesh_obj = None
arm_obj = None
for obj in bpy.context.scene.objects:
    if obj.type == 'MESH':
        mesh_obj = obj
    elif obj.type == 'ARMATURE':
        arm_obj = obj

print("Loaded mesh:", mesh_obj.name, "vertices:", len(mesh_obj.data.vertices))
print("Loaded armature:", arm_obj.name if arm_obj else "None")

# Inspect head vertex bounds (z > 1.05 in world space or local space)
verts = mesh_obj.data.vertices
head_verts = [v for v in verts if v.co.z > 1.05]
print("Head vertices count:", len(head_verts))
if head_verts:
    min_x = min(v.co.x for v in head_verts)
    max_x = max(v.co.x for v in head_verts)
    min_y = min(v.co.y for v in head_verts)
    max_y = max(v.co.y for v in head_verts)
    min_z = min(v.co.z for v in head_verts)
    max_z = max(v.co.z for v in head_verts)
    print(f"Head bounds: X=[{min_x:.3f}, {max_x:.3f}], Y=[{min_y:.3f}, {max_y:.3f}], Z=[{min_z:.3f}, {max_z:.3f}]")
