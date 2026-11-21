import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
body = bpy.data.objects.get("Nancy_Body")

# Head bone head_local is 0.6968. Body top vert is 1.6668.
# Why is head bone at 0.6968 while body top is at 1.6668?
# Let's check how the bones relate to the rest pose of the mesh.
# What is the bind pose matrix of the head bone in the skin?
print("BONE HIERARCHY LENGTHS:")
curr = arm.data.bones.get("head")
while curr:
    print(f"  {curr.name}: head={curr.head_local}, parent={curr.parent.name if curr.parent else None}")
    curr = curr.parent

# Check feet bones
foot = arm.data.bones.get("foot_l")
if foot:
    print(f"foot_l: head={foot.head_local}")
