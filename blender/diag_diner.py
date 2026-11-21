import bpy, os
from mathutils import Vector
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\shop_corner_diner.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
dg=bpy.context.evaluated_depsgraph_get()
me=ob.data
print('bbox', [tuple(round(c,2) for c in v) for v in ob.bound_box][0])
# camera in render: centre + dir * fit, dir=(-1.05,-1.55,0.30)
import math
mn=Vector((1e9,)*3); mx=Vector((-1e9,)*3)
for c in ob.bound_box:
    p=ob.matrix_world@Vector(c)
    for i in range(3):
        mn[i]=min(mn[i],p[i]); mx[i]=max(mx[i],p[i])
centre=Vector(((mn.x+mx.x)/2,(mn.y+mx.y)/2,(mn.z+mx.z)/2))
d=Vector((-1.05,-1.55,0.30)).normalized()
radius=(mx-mn).length/2
fov=2*math.atan(18.0/42)
cam=centre+d*(radius/math.sin(fov/2)*1.12)
print('cam', tuple(round(v,2) for v in cam))
targets=[(-3.2,-1.5,3.6),(-2.6,-2.2,3.2),(-1.9,-2.6,2.9),(-3.8,-0.6,3.9)]
for t in targets:
    o=Vector(t); dirv=(o-cam).normalized()
    hit,loc,nor,idx,obj,mat=bpy.context.scene.ray_cast(dg,cam,dirv)
    if hit:
        mi=me.polygons[idx].material_index
        print('target',t,'hit',tuple(round(v,2) for v in loc),
              'n',tuple(round(v,2) for v in nor),'mat',me.materials[mi].name)
    else:
        print('target',t,'MISS')
