# tools/blender/face_shot.py — 面部检查图：闭嘴 / 张嘴（jawOpen 0.65 + mouthWide 0.15）/ 眨眼（blinkL + blinkR = 1）/ 眼睛看向一侧，
#   正面 + 四分之三侧面，拼成 4×2 一张图
#   blender -b --factory-startup --python tools/blender/face_shot.py -- <x.glb> <out.png> [距离 m，默认 0.42]
#   脸的中心 = 眼皮动的顶点（眨眼形态键）和牙齿网格的中点；FWD=+x 之类改脸的朝向；EEVEE=1 用真实材质和灯光
#   眼睛看向一侧：有 LeftEye / RightEye（或 eye_l / eye_r）骨骼时把眼骨往角色左边转 LOOK 度（默认 22）
import bpy, sys, os, math
from mathutils import Vector, Quaternion
a = sys.argv[sys.argv.index('--') + 1:]
src, out = a[0], a[1]; D = float(a[2]) if len(a) > 2 else 0.42
PX = int(os.environ.get('PX', 300))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
fw = {'-y': Vector((0, -1, 0)), '+y': Vector((0, 1, 0)), '+x': Vector((1, 0, 0)), '-x': Vector((-1, 0, 0))}[os.environ.get('FWD', '-y')]
keyed = [o for o in sc.objects if o.type == 'MESH' and o.data.shape_keys]
def centre_of(pred):
    P = []
    for o in keyed:
        kb = o.data.shape_keys.key_blocks
        for k in kb:
            if pred(k.name):
                for i, v in enumerate(o.data.vertices):
                    if (k.data[i].co - v.co).length > 1e-5: P.append(o.matrix_world @ v.co)
    if not P: return None
    lo = Vector((min(p.x for p in P), min(p.y for p in P), min(p.z for p in P))); hi = Vector((max(p.x for p in P), max(p.y for p in P), max(p.z for p in P)))
    return (lo + hi) / 2
eyes = centre_of(lambda n: n.startswith('blink'))
mouth = centre_of(lambda n: n == 'jawOpen')
mc = (eyes + mouth) / 2 if eyes and mouth else (eyes or mouth)
# 镜头放在脸前面：中心往前挪到脸的表面附近
print('FACE centre', [round(c, 4) for c in mc], 'eyes', eyes and [round(c, 4) for c in eyes], 'mouth', mouth and [round(c, 4) for c in mouth])
eyeb = [b for b in arm.pose.bones if b.name.split(':')[-1] in ('LeftEye', 'RightEye', 'eye_l', 'eye_r')]
LOOK = math.radians(float(os.environ.get('LOOK', 22)))
if os.environ.get('EEVEE'):
    for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try: sc.render.engine = eng; break
        except Exception: pass
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.35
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
views = [('closed', {}, 0), ('open', {'jawOpen': 0.65, 'mouthWide': 0.15}, 0), ('blink', {'blinkL': 1.0, 'blinkR': 1.0, 'blink': 1.0}, 0), ('look', {}, 1)]
up = Vector((0, 0, 1)); right = fw.cross(up)
outs = []
for side, ang in (('front', 0.0), ('3q', 0.55)):
    d = (fw * math.cos(ang) + right * math.sin(ang)).normalized()
    cam.location = mc + d * D
    cam.rotation_euler = (mc - cam.location).to_track_quat('-Z', 'Y').to_euler()
    for name, vals, look in views:
        for o in keyed:
            for k in o.data.shape_keys.key_blocks[1:]: k.value = vals.get(k.name, 0.0)
        for pb in eyeb:
            pb.rotation_mode = 'QUATERNION'
            if look:
                # 骨骼空间里的“世界竖直轴”：绕它转 = 眼睛往左右看
                ax = (arm.matrix_world @ pb.bone.matrix_local).to_3x3().inverted() @ up
                pb.rotation_quaternion = Quaternion(ax.normalized(), LOOK)
            else: pb.rotation_quaternion = Quaternion()
        bpy.context.view_layer.update()
        p = os.path.join(os.path.dirname(os.path.abspath(out)), f'_f_{side}_{name}.png'); sc.render.filepath = p
        bpy.ops.render.render(write_still=True); outs.append(p)
imgs = [bpy.data.images.load(p) for p in outs]
NC = len(views)
sheet = bpy.data.images.new('sheet', PX * NC, PX * 2)
px = [0.0] * (PX * NC * PX * 2 * 4)
for i, im in enumerate(imgs):
    s = list(im.pixels); col, row = i % NC, 1 - i // NC
    for y in range(PX):
        o0 = ((row * PX + y) * PX * NC + col * PX) * 4; s0 = y * PX * 4
        px[o0:o0 + PX * 4] = s[s0:s0 + PX * 4]
sheet.pixels = px; sheet.filepath_raw = out; sheet.file_format = 'PNG'; sheet.save()
for p in outs: os.remove(p)
print('FACE sheet', out, 'eye bones', [b.name for b in eyeb])
