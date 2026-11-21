import bpy, os
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings\public_police_station.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
me=ob.data
uv=me.uv_layers.active.data if me.uv_layers else None
texed={i for i,m in enumerate(me.materials) if m.name.endswith('_tex')}
print('texed slots', texed, 'uv layers', [l.name for l in me.uv_layers])
n=0
for p in me.polygons:
    if p.material_index in texed:
        zs=[me.vertices[v].co.z for v in p.vertices]
        if max(zs)>5.9:
            uvs=[tuple(round(v,2) for v in uv[li].uv) for li in p.loop_indices]
            print('zmax %.2f n%s uv %s' % (max(zs), tuple(round(v,1) for v in p.normal), uvs))
            n+=1
            if n>8: break
