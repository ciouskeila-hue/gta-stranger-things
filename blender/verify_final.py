import bpy, os, math
from mathutils import Vector
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings"
names=['shop_main_street','shop_corner_diner','shop_grocery','shop_arcade','public_police_station']
print('%-24s %8s %8s %22s %18s %6s %6s' % ('name','verts','tris','bbox min','bbox max','mats','tex'))
for n in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB,n+'.glb'))
    obs=[o for o in bpy.context.scene.objects if o.type=='MESH']
    ob=obs[0]; me=ob.data
    me.calc_loop_triangles()
    mn=[1e9]*3; mx=[-1e9]*3
    for v in me.vertices:
        for i in range(3):
            mn[i]=min(mn[i],v.co[i]); mx[i]=max(mx[i],v.co[i])
    ntex=sum(1 for m in me.materials if m and m.use_nodes and any(nd.type=='TEX_IMAGE' and nd.image for nd in m.node_tree.nodes))
    print('%-24s %8d %8d (%6.2f,%6.2f,%5.2f) (%6.2f,%6.2f,%5.2f) %6d %6d' % (
        n,len(me.vertices),len(me.loop_triangles),mn[0],mn[1],mn[2],mx[0],mx[1],mx[2],len(me.materials),ntex))
    # orientation probe: glass faces towards -Y (shopfront faces -Y)
    front=0; back=0
    for p in me.polygons:
        nm=me.materials[p.material_index].name if me.materials else ''
        if 'Glass' in nm and abs(p.normal.y)>0.9:
            if p.normal.y<-0.9: front+=1
            elif p.normal.y>0.9: back+=1
    print('    glass normals: -Y %d  +Y %d   objects=%d' % (front,back,len(obs)))
