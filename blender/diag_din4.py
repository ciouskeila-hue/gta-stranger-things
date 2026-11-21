import bpy, os, math
from mathutils import Vector
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\shop_corner_diner.glb"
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
fwd=(centre-cam).normalized()
right=fwd.cross(Vector((0,0,1))).normalized()
up=right.cross(fwd).normalized()
def probe(px,py,label):
    nx=(px/900.0-0.5)*36.0/42.0
    ny=-(py/600.0-0.5)*(36.0*600/900)/42.0
    dirv=(fwd+right*nx+up*ny).normalized()
    hit,loc,nor,idx,obj,mat=bpy.context.scene.ray_cast(dg,cam,dirv)
    if hit:
        mi=me.polygons[idx].material_index
        print('%-8s px(%d,%d) -> (%.2f,%.2f,%.2f) n%s %s'%(label,px,py,loc.x,loc.y,loc.z,
              tuple(round(v,1) for v in nor),me.materials[mi].name))
    else: print(label,'MISS')
for px in (300,320,340):
    for py in (455,465):
        probe(px,py,'bar-lower')
for px in (500,540,580):
    for py in (325,340):
        probe(px,py,'near-door')
probe(560,300,'above-door')
probe(560,310,'above-door2')
