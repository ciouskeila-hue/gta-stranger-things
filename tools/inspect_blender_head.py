import bpy
import bmesh
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")
mesh = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name != 'Icosphere'][0]

bm = bmesh.new()
bm.from_mesh(mesh.data)
bm.verts.ensure_lookup_table()

# Analyze head geometry in Blender coordinate space
# In Blender after glTF import: glTF Y-up is mapped to Blender Z-up, glTF -Z is Blender Y forward (or -Y depending on import settings)
print("Mesh object name:", mesh.name)
print("Num verts:", len(bm.verts))
zs = [v.co.z for v in bm.verts]
ys = [v.co.y for v in bm.verts]
xs = [v.co.x for v in bm.verts]
print(f"Blender coords: X=[{min(xs):.3f}, {max(xs):.3f}], Y=[{min(ys):.3f}, {max(ys):.3f}], Z=[{min(zs):.3f}, {max(zs):.3f}]")

# Check face features: front-most verts on head
head_verts = [v for v in bm.verts if v.co.z > 1.15]
print("Head verts count:", len(head_verts))
if head_verts:
    hzs = [v.co.z for v in head_verts]
    hys = [v.co.y for v in head_verts]
    hxs = [v.co.x for v in head_verts]
    print(f"Head: X=[{min(hxs):.3f}, {max(hxs):.3f}], Y=[{min(hys):.3f}, {max(hys):.3f}], Z=[{min(hzs):.3f}, {max(hzs):.3f}]")

bm.free()