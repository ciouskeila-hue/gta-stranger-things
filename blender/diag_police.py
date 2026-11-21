import bpy, os
from mathutils import Vector
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\public_police_station.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
dg=bpy.context.evaluated_depsgraph_get(); me=ob.data
# probe the two dark rectangles at the bottom corners of the front
for x in (-6.6,-6.3,6.3,6.6):
    for z in (0.08,0.2,0.35):
        hit,loc,nor,idx,obj,mat=bpy.context.scene.ray_cast(dg,Vector((x,-30,z)),Vector((0,1,0)))
        if hit:
            mi=me.polygons[idx].material_index
            print('x %.1f z %.2f -> y %.2f mat %s' % (x,z,loc.y,me.materials[mi].name))
        else:
            print('x %.1f z %.2f MISS' % (x,z))
