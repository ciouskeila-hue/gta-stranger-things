import bpy, os, sys, math
HERE=r"C:\Users\pc\gta-web\blender"
sys.path.insert(0,HERE)
import lib_building as L
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
w=bpy.data.worlds.new('W'); w.use_nodes=True
bg=w.node_tree.nodes['Background']
bg.inputs[0].default_value=(0.55,0.62,0.72,1.0); bg.inputs[1].default_value=0.55
sc.world=w
sun=bpy.data.lights.new('S','SUN'); sun.energy=3.2
so=bpy.data.objects.new('S',sun); so.rotation_euler=(math.radians(52),0,math.radians(-40))
sc.collection.objects.link(so)
me=bpy.data.meshes.new('P')
me.from_pydata([(-1,0,0),(1,0,0),(1,0,2),(-1,0,2)],[],[(0,1,2,3)])
ob=bpy.data.objects.new('P',me); me.materials.append(L.mat('Glass_Storefront'))
sc.collection.objects.link(ob)
cam=bpy.data.cameras.new('C'); co=bpy.data.objects.new('C',cam)
co.location=(0,-5,1); co.rotation_euler=(math.radians(90),0,0)
sc.collection.objects.link(co); sc.camera=co
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=16
sc.render.resolution_x=200; sc.render.resolution_y=200
sc.render.filepath=os.path.join(HERE,'..','renders','glass_test.png')
bpy.ops.render.render(write_still=True)
img=bpy.data.images.load(sc.render.filepath)
px=list(img.pixels)
print('PIXEL centre', [round(v,3) for v in px[4*(100*200+100):4*(100*200+100)+3]])
