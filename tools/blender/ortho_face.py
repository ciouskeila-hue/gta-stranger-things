# tools/blender/ortho_face.py — 正交相机拍脸（正面 + 侧面），每像素对应的毫米数固定，可以从图上直接读出嘴缝的高度
#   blender -b --factory-startup --python tools/blender/ortho_face.py -- <glb> <out_prefix> <center_z> [scale_m=0.22] [px=660]
import bpy, sys, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
src, out, cz = a[0], a[1], float(a[2]); S = float(a[3]) if len(a) > 3 else 0.22; PX = int(a[4]) if len(a) > 4 else 660
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
# 读形态键值（可选：环境里给 KEYS=jawOpen:0.7,mouthWide:0.3）
import os
kv = dict(x.split(':') for x in os.environ.get('KEYS', '').split(',') if ':' in x)
for o in sc.objects:
    if o.type == 'MESH' and o.data.shape_keys:
        for k in o.data.shape_keys.key_blocks[1:]: k.value = float(kv.get(k.name, 0))
# 摆骨骼（可选：环境里给 POSE=mixamorig:LeftEye:Z:25;mixamorig:RightEye:Z:25 —— 骨骼局部轴、角度）
for spec in [x for x in os.environ.get('POSE', '').split(';') if x.count(':') >= 2]:
    *nm, ax, deg = spec.split(':'); nm = ':'.join(nm)
    for arm in [o for o in sc.objects if o.type == 'ARMATURE']:
        pb = arm.pose.bones.get(nm)
        if pb:
            pb.rotation_mode = 'XYZ'; e = list(pb.rotation_euler); e['XYZ'.index(ax.upper())] = math.radians(float(deg)); pb.rotation_euler = e
            print('POSED', nm, ax, deg)
bpy.context.view_layer.update()
# 没贴图的材质：视图颜色用原理化 BSDF 的基色（Workbench 的纹理模式下，没贴图的材质画的是视图颜色，默认是灰的）
for m in bpy.data.materials:
    if m.use_nodes:
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b and not b.inputs['Base Color'].is_linked: m.diffuse_color = tuple(b.inputs['Base Color'].default_value)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = S
sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'; sc.display.shading.show_backface_culling = True
if os.environ.get('EEVEE'):
    # 真实材质（基色、背面剔除）：EEVEE + 正面柔光
    for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try: sc.render.engine = eng; break
        except Exception: pass
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    for loc, e in (((0.3, -1.2, cz + 0.4), 2.5), ((-0.5, -0.8, cz), 1.0)):
        L = bpy.data.objects.new('L', bpy.data.lights.new('L', 'SUN')); L.data.energy = e; sc.collection.objects.link(L)
        L.rotation_euler = (Vector((0, 0, cz)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    print('ENGINE', sc.render.engine)
sc.render.resolution_x = sc.render.resolution_y = PX
for name, loc, rot in (('front', (float(os.environ.get('CAMX', 0)), -1.0, cz), (math.pi / 2, 0, 0)), ('side', (1.0, -0.08, cz), (math.pi / 2, 0, math.pi / 2))):
    cam.location = loc; cam.rotation_euler = rot
    sc.render.filepath = f'{out}_{name}.png'; bpy.ops.render.render(write_still=True)
print('ORTHO done  center z %.4f  %.3f mm/px  (row r -> z = %.4f - (r - %d) * %.6f)' % (cz, S / PX * 1000, cz, PX // 2, S / PX))
