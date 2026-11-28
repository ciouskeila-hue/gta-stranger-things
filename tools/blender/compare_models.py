# tools/blender/compare_models.py — 两个人物模型并排对比：统一缩放到同样身高、脚踩地，EEVEE 拍全身正面 / 侧面 + 脸部特写
#   blender -b --factory-startup --python tools/blender/compare_models.py -- out_prefix a.glb b.glb [height=1.88]
import bpy, sys, math, os, mathutils as M
a = sys.argv[sys.argv.index('--') + 1:]
out, files = a[0], a[1:3]; H = float(a[3]) if len(a) > 3 else 1.88
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc = bpy.context.scene
groups = []
for k, f in enumerate(files):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f)
    objs = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ M.Vector(c) for o in objs if o.type == 'MESH' for c in o.bound_box]
    lo = M.Vector([min(p[i] for p in pts) for i in range(3)]); hi = M.Vector([max(p[i] for p in pts) for i in range(3)])
    # 竖直轴：glTF 导入后是 z 朝上
    h = hi.z - lo.z; s = H / h
    root = bpy.data.objects.new('root%d' % k, None); sc.collection.objects.link(root)
    for o in objs:
        if o.parent is None: o.parent = root
    cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
    root.scale = (s, s, s); root.location = (-cx * s + (k - 0.5) * 0.9, -cy * s, -lo.z * s)
    groups.append((root, objs))
    print('CMP', os.path.basename(f), 'raw height %.3f' % h, 'scale %.3f' % s, 'width %.3f depth %.3f' % ((hi.x - lo.x) * s, (hi.y - lo.y) * s))
sc.render.engine = 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x, sc.render.resolution_y = 900, 1000
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.57, 0.6, 1); sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.6
for nm, rot, en in (('key', (math.radians(50), 0, math.radians(-30)), 3.0), ('fill', (math.radians(60), 0, math.radians(150)), 1.2)):
    l = bpy.data.lights.new(nm, 'SUN'); l.energy = en; lo_ = bpy.data.objects.new(nm, l); lo_.rotation_euler = rot; sc.collection.objects.link(lo_)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'
def shot(name, loc, rot, scale, rx=900, ry=1000):
    sc.render.resolution_x, sc.render.resolution_y = rx, ry
    cam.location = loc; cam.rotation_euler = rot; cam.data.ortho_scale = scale
    sc.render.filepath = out + '_' + name + '.png'; bpy.ops.render.render(write_still=True); print('CMP shot', sc.render.filepath)
# 模型朝向：glTF 人物默认朝 -y（正面对着 -y 方向的相机）
shot('front', (0, -6, H / 2), (math.pi / 2, 0, 0), H * 1.12, 1000, 1000)
shot('side', (6, 0, H / 2), (math.pi / 2, 0, math.pi / 2), H * 1.12, 1000, 1000)
shot('face', (0, -6, H * 0.915), (math.pi / 2, 0, 0), 0.62, 1100, 560)
