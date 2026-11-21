import bpy, os
from collections import Counter
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\shop_main_street.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
me=ob.data
c=Counter()
for p in me.polygons:
    nm=me.materials[p.material_index].name
    if 'Glass' in nm:
        n=p.normal
        c[(nm, round(n.x,1), round(n.y,1), round(n.z,1))]+=1
for k in sorted(c): print(k, c[k])
print('---mats', [m.name for m in me.materials])
