import bpy, os, math
from mathutils import Vector
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\shop_grocery.glb"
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
def ray(px,py):
    nx=(px/900.0-0.5)*36.0/42.0
    ny=-(py/600.0-0.5)*(36.0*600/900)/42.0
    fwd=(centre-cam).normalized()
    right=fwd.cross(Vector((0,0,1))).normalized()
    up=right.cross(fwd).normalized()
    return (fwd+right*nx+up*ny).normalized()
for py in range(405,450,5):
    dirv=ray(300,py)
    hit,loc,nor,idx,obj,mat=bpy.context.scene.ray_cast(dg,cam,dirv)
    if hit:
        mi=me.polygons[idx].material_index
        print('py %d -> z %.3f y %.2f %s' % (py,loc.z,loc.y,me.materials[mi].name))
