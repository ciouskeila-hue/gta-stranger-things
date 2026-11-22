import bpy, math
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 512
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.0
bpy.ops.mesh.primitive_plane_add(size=0.2, location=(0, 0, 0))
pl = bpy.context.active_object
img = bpy.data.images.new('t', 8, 8, float_buffer=True)
mat = bpy.data.materials.new('m'); mat.use_nodes = True
nt = mat.node_tree; bs = nt.nodes['Principled BSDF']; bs.inputs['Base Color'].default_value = (0.5, 0.5, 0.5, 1)
tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img; nt.nodes.active = tn
pl.data.materials.append(mat)
def bake():
    bpy.ops.object.select_all(action='DESELECT'); pl.select_set(True); bpy.context.view_layer.objects.active = pl
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0)
    px = list(img.pixels); n = len(px) // 4
    return sum(px[i * 4] for i in range(n)) / n
L = bpy.data.lights.new('a', 'AREA'); L.size = 0.5; L.energy = math.pi
la = bpy.data.objects.new('a', L); la.location = (0, 0, 2); sc.collection.objects.link(la)
print('AREA_L', bake(), 'expect if I=P/pi: E=0.25 -> L=E/pi=', 0.25 / math.pi)
bpy.data.objects.remove(la)
P = bpy.data.lights.new('p', 'POINT'); P.energy = 4 * math.pi; P.shadow_soft_size = 0.01
lp = bpy.data.objects.new('p', P); lp.location = (0, 0, 2); sc.collection.objects.link(lp)
print('POINT_L', bake(), 'expect', 0.25 / math.pi)
bpy.data.objects.remove(lp)
# emissive quad 0.5x0.5 strength 1 at 2 m facing down
bpy.ops.mesh.primitive_plane_add(size=0.5, location=(0, 0, 2), rotation=(math.pi, 0, 0))
em = bpy.context.active_object; me = bpy.data.materials.new('e'); me.use_nodes = True
b2 = me.node_tree.nodes['Principled BSDF']; b2.inputs['Emission Color'].default_value = (1, 1, 1, 1); b2.inputs['Emission Strength'].default_value = 1.0; b2.inputs['Base Color'].default_value = (0, 0, 0, 1)
em.data.materials.append(me)
print('EMIT_L', bake(), 'radiance-1 quad area 0.25 -> E=0.25*1/4=', 0.0625, 'L=E/pi', 0.0625 / math.pi)
