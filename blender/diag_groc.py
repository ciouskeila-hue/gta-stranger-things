import bpy, os, math
from mathutils import Vector
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\shop_grocery.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
me=ob.data
from collections import Counter
c=Counter()
for p in me.polygons:
    nm=me.materials[p.material_index].name
    zs=[me.vertices[v].co.z for v in p.vertices]
    if 3.3 < min(zs) and max(zs) < 5.2 and p.normal.z<-0.5:
        c[(nm,round(min(zs),2),round(max(zs),2))]+=1
for k in sorted(c): print(k,c[k])
