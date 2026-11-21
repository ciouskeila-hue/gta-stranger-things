import bpy, os, math
from mathutils import Vector
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\shop_corner_diner.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
me=ob.data
from collections import defaultdict
acc=defaultdict(lambda:[1e9,]*3+[-1e9,]*3)
for p in me.polygons:
    nm=me.materials[p.material_index].name
    for vi in p.vertices:
        c=me.vertices[vi].co; a=acc[nm]
        for i in range(3):
            a[i]=min(a[i],c[i]); a[3+i]=max(a[3+i],c[i])
for nm in ('Sign_Black','Timber_Door','Steel_Frame','Concrete'):
    if nm in acc:
        a=acc[nm]
        print('%-16s x %.2f..%.2f y %.2f..%.2f z %.2f..%.2f'%(nm,a[0],a[3],a[1],a[4],a[2],a[5]))
