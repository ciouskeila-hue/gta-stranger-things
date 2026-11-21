import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']

print("Mesh name:", mesh.name)
print("Vertex count:", len(mesh.data.vertices))
print("Polygon count:", len(mesh.data.polygons))
print("Vertex groups (bones):", len(mesh.vertex_groups))
for vg in mesh.vertex_groups[:10]:
    print("  vg:", vg.name)

# Check if there are separate parts or if vertices can be identified by bone weights
# Head bones: head, neck
# Upper body: spine, spine1, spine2, shoulder, arm, hand
# Pelvis / hips: hips, pelvis
# Legs: upperleg, lowerleg, foot, toe
bone_categories = {}
for vg in mesh.vertex_groups:
    n = vg.name.lower()
    if 'head' in n or 'neck' in n:
        bone_categories[vg.index] = 'head'
    elif 'hip' in n or 'pelvis' in n:
        bone_categories[vg.index] = 'hips'
    elif 'thigh' in n or 'upperleg' in n or 'leg' in n and 'lower' not in n:
        bone_categories[vg.index] = 'thigh'
    elif 'lowerleg' in n or 'calf' in n or 'shin' in n or 'knee' in n:
        bone_categories[vg.index] = 'calf'
    elif 'foot' in n or 'toe' in n or 'ankle' in n:
        bone_categories[vg.index] = 'foot'
    elif 'arm' in n or 'hand' in n or 'shoulder' in n or 'clavicle' in n:
        bone_categories[vg.index] = 'arm'
    else:
        bone_categories[vg.index] = 'torso'

print("Categorized bone groups successfully!")
