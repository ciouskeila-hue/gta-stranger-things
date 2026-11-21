import bpy, os, math
from mathutils import Vector
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\public_police_station.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
me=ob.data; dg=bpy.context.evaluated_depsgraph_get()
mn=Vector((1e9,)*3); mx=Vector((-1e9,)*3)
for c in ob.bound_box:
    p=ob.matrix_world@Vector(c)
    for i in range(3): mn[i]=min(mn[i],p[i]); mx[i]=max(mx[i],p[i])
centre=Vector(((mn.x+mx.x)/2,(mn.y+mx.y)/2,(mn.z+mx.z)/2))
d=Vector((0,-1,0.13)).normalized()
radius=(mx-mn).length/2; fov=2*math.atan(18.0/42)
cam=centre+d*(radius/math.sin(fov/2)*1.12)
print('cam',tuple(round(v,2) for v in cam),'centre',tuple(round(v,2) for v in centre))
# image 900x600, lens 42, sensor 36 -> horizontal fov
# pixel -> ray
def ray(px,py):
    nx=(px/900.0-0.5)*36.0/42.0
    ny=-(py/600.0-0.5)*(36.0*600/900)/42.0
    fwd=(centre-cam).normalized()
    right=fwd.cross(Vector((0,0,1))).normalized()
    up=right.cross(fwd).normalized()
    return (fwd+right*nx+up*ny).normalized()
for (px,py) in ((212,470),(688,470),(205,455),(700,455)):
    dirv=ray(px,py)
    hit,loc,nor,idx,obj,mat=bpy.context.scene.ray_cast(dg,cam,dirv)
    if hit:
        mi=me.polygons[idx].material_index
        print('px(%d,%d) hit'%(px,py),tuple(round(v,2) for v in loc),
              'n',tuple(round(v,2) for v in nor),me.materials[mi].name)
    else: print('px(%d,%d) MISS'%(px,py))
