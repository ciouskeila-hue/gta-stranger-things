import bpy, os
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\public_police_station.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
me=ob.data
from collections import defaultdict
acc=defaultdict(lambda:[1e9,1e9,1e9,-1e9,-1e9,-1e9,0])
for p in me.polygons:
    nm=me.materials[p.material_index].name
    for vi in p.vertices:
        c=me.vertices[vi].co
        a=acc[nm]
        for i in range(3):
            a[i]=min(a[i],c[i]); a[3+i]=max(a[3+i],c[i])
        a[6]+=1
for nm in ('Sign_Black','Glass_Window','Glass_Storefront','Chrome_Trim'):
    if nm in acc:
        a=acc[nm]
        print('%-18s x %.2f..%.2f  y %.2f..%.2f  z %.2f..%.2f  faces %d'%(nm,a[0],a[3],a[1],a[4],a[2],a[5],a[6]))
