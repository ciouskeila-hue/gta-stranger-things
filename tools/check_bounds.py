import bpy, os
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

print("=== CHECKING OBJECT LOCATIONS & BOUNDS ===")
for obj in bpy.data.objects:
    if obj.type == 'MESH':
        bbox = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
        z_coords = [v.z for v in bbox]
        y_coords = [v.y for v in bbox]
        print(f"{obj.name}: Z=[{min(z_coords):.3f}, {max(z_coords):.3f}], Y=[{min(y_coords):.3f}, {max(y_coords):.3f}], loc={tuple(round(v,3) for v in obj.location)}")

# Let's inspect Nancy_Hair and Nancy_Body
body = bpy.data.objects.get("Nancy_Body")
hair = bpy.data.objects.get("Nancy_Hair")
if body:
    print(f"Body active shape keys: {body.data.shape_keys}")
    print(f"Body modifiers: {[m.name for m in body.modifiers]}")
if hair:
    print(f"Hair modifiers: {[m.name for m in hair.modifiers]}")