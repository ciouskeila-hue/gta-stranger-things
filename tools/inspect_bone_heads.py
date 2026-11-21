import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
print("BONE LIST AND HEAD/TAIL:")
for b in arm.data.bones[:15]:
    print(f"  {b.name}: head={b.head_local}, tail={b.tail_local}, length={b.length}")

print("PELVIS BONE:")
pelvis = arm.data.bones.get("pelvis")
if pelvis:
    print(f"  head={pelvis.head_local}, tail={pelvis.tail_local}")

neck = arm.data.bones.get("neck_01")
if neck:
    print(f"  neck head={neck.head_local}, tail={neck.tail_local}")

# Check vertex group assignments for body vs sweater
body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

print("BODY VERTEX GROUPS:", [g.name for g in body.vertex_groups[:10]])
print("SWEATER VERTEX GROUPS:", [g.name for g in sweater.vertex_groups[:10]])
