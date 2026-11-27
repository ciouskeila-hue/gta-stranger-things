# tools/blender/teeth_shot.py — 检查牙齿：嘴前拍闭嘴 / 张嘴（jawOpen 0.65 + mouthWide 0.15，相当于说“啊”）两种，正面 + 四分之三侧面，拼成 2×2 一张图
#   blender -b --factory-startup --python tools/blender/teeth_shot.py -- <x.glb> <out.png> [距离 m，默认 0.32]
#   嘴的位置 = 牙齿网格（材质名带 Teeth）的中心；没有牙齿网格就用环境变量 MOUTH=x,y,z（Blender 坐标）
#   EEVEE=1 用真实材质和灯光（慢，一张一两分钟）；默认 Workbench（贴图颜色 + 棚拍光）
#   OPEN=jawOpen:0.65,mouthWide:0.15 换张嘴的形态键值
import bpy, sys, os, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
src, out = a[0], a[1]; D = float(a[2]) if len(a) > 2 else 0.32
PX = int(os.environ.get('PX', 360))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
dg = bpy.context.evaluated_depsgraph_get()
def world_pts(o):
    e = o.evaluated_get(dg); m = e.to_mesh(); P = [o.matrix_world @ v.co for v in m.vertices]; e.to_mesh_clear(); return P
teeth = [o for o in sc.objects if o.type == 'MESH' and any(m and 'teeth' in m.name.lower() for m in o.data.materials)]
if teeth:
    P = [p for o in teeth for p in world_pts(o)]
    lo = Vector((min(p.x for p in P), min(p.y for p in P), min(p.z for p in P))); hi = Vector((max(p.x for p in P), max(p.y for p in P), max(p.z for p in P)))
    mc = (lo + hi) / 2; mc.y = lo.y
else:
    mc = Vector(tuple(float(x) for x in os.environ['MOUTH'].split(',')))
# 脸朝哪边：默认 −y（导入后的 Blender 坐标）；FWD=+x 之类可以改
fw = {'-y': Vector((0, -1, 0)), '+y': Vector((0, 1, 0)), '+x': Vector((1, 0, 0)), '-x': Vector((-1, 0, 0))}[os.environ.get('FWD', '-y')]
keyed = [o for o in sc.objects if o.type == 'MESH' and o.data.shape_keys]
# ONLY=Teeth：只拍材质名里带这个词的网格（看牙齿本身的形状和位置）
if os.environ.get('ONLY'):
    for o in sc.objects:
        if o.type == 'MESH' and not any(m and os.environ['ONLY'].lower() in m.name.lower() for m in o.data.materials): o.hide_render = True
print('TEETH mouth centre', [round(c, 4) for c in mc], 'keyed', [o.name for o in keyed])
if os.environ.get('EEVEE'):
    for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try: sc.render.engine = eng; break
        except Exception: pass
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.35
    # 主光从前上方、补光从侧面（嘴里本来就暗，光打正面看牙齿是不是真的白）
    for off, e in ((Vector((0.25, 0, 0.5)), 3.0), (Vector((-0.6, 0, 0.05)), 1.0)):
        L = bpy.data.objects.new('L', bpy.data.lights.new('L', 'SUN')); L.data.energy = e; sc.collection.objects.link(L)
        pos = mc + fw * 1.0 + off
        L.rotation_euler = (mc - pos).to_track_quat('-Z', 'Y').to_euler()
    sc.view_settings.view_transform = 'Standard'
else:
    sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'; sc.display.shading.show_backface_culling = True
    for m in bpy.data.materials:
        if m.use_nodes:
            b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if b and not b.inputs['Base Color'].is_linked: m.diffuse_color = tuple(b.inputs['Base Color'].default_value)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 85; cam.data.clip_start = 0.01
sc.render.resolution_x = sc.render.resolution_y = PX
kv_open = dict((x.split(':')[0], float(x.split(':')[1])) for x in os.environ.get('OPEN', 'jawOpen:0.65,mouthWide:0.15').split(','))
views = [('closed', {}), ('open', kv_open)]
up = Vector((0, 0, 1)); right = fw.cross(up)
outs = []
for side, ang in (('front', 0.0), ('3q', 0.55)):
    d = (fw * math.cos(ang) + right * math.sin(ang)).normalized()
    cam.location = mc + d * D + up * 0.012
    cam.rotation_euler = (mc - cam.location).to_track_quat('-Z', 'Y').to_euler()
    for name, vals in views:
        for o in keyed:
            for k in o.data.shape_keys.key_blocks[1:]: k.value = vals.get(k.name, 0.0)
        p = os.path.join(os.path.dirname(os.path.abspath(out)), f'_t_{side}_{name}.png'); sc.render.filepath = p
        bpy.ops.render.render(write_still=True); outs.append(p)
imgs = [bpy.data.images.load(p) for p in outs]
sheet = bpy.data.images.new('sheet', PX * 2, PX * 2)
px = [0.0] * (PX * 2 * PX * 2 * 4)
for i, im in enumerate(imgs):
    s = list(im.pixels); col, row = i % 2, 1 - i // 2
    for y in range(PX):
        o0 = ((row * PX + y) * PX * 2 + col * PX) * 4; s0 = y * PX * 4
        px[o0:o0 + PX * 4] = s[s0:s0 + PX * 4]
sheet.pixels = px; sheet.filepath_raw = out; sheet.file_format = 'PNG'; sheet.save()
for p in outs: os.remove(p)
print('TEETH sheet', out)
