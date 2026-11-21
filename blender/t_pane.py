import bpy, os, sys, math
HERE=r"C:\Users\pc\gta-web\blender"
sys.path.insert(0,HERE)
import lib_building as L
from lib_building import MB, Fac, mat
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
w=bpy.data.worlds.new('W'); w.use_nodes=True
bg=w.node_tree.nodes['Background']
bg.inputs[0].default_value=(0.55,0.62,0.72,1.0); bg.inputs[1].default_value=0.55
sc.world=w
sun=bpy.data.lights.new('S','SUN'); sun.energy=3.2
so=bpy.data.objects.new('S',sun); so.rotation_euler=(math.radians(52),0,math.radians(40))
sc.collection.objects.link(so)

wall=MB('Stucco_Cream'); gl=MB('Glass_Storefront'); gl.double=False
F=Fac('x',0.0,+1,0.34)
F.wall(wall,-4,4,0,4,[(-3,3,0.5,3.2)])
F.pane(gl,-3,3,0.5,3.2,0.14)
wall.build('wall').location=(0,0,0)
gl.build('glass')
# back wall of the interior lit dimly
b=MB('Shop_Backdrop'); b.box(-4,3.0,0,4,3.2,4); b.build('bd')
cam=bpy.data.cameras.new('C'); co=bpy.data.objects.new('C',cam)
co.location=(0,-9,2); co.rotation_euler=(math.radians(90),0,0)
sc.collection.objects.link(co); sc.camera=co
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=32
sc.render.resolution_x=300; sc.render.resolution_y=200
sc.render.filepath=os.path.join(HERE,'..','renders','pane_test.png')
bpy.ops.render.render(write_still=True)
img=bpy.data.images.load(sc.render.filepath); px=list(img.pixels)
def p(x,y):
    i=4*(y*300+x); return [round(v,3) for v in px[i:i+3]]
print('PANE centre', p(150,110), 'wall-left', p(20,110))
