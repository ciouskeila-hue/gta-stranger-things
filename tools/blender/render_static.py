# render_static.py — 没有骨骼的静态角色 GLB（Tripo 直出）快速出图：正面 / 侧面 / 背面 / 3/4，看姿势（T / A / 手垂下）和比例
#   blender -b --factory-startup --python tools/blender/render_static.py -- <in.glb> <out_prefix>
import bpy, sys, os, math, json
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
IN, PRE = os.path.abspath(argv[0]), os.path.abspath(argv[1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.context.view_layer.update()
lo = Vector((1e9, 1e9, 1e9)); hi = -lo
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
ctr = (lo + hi) / 2; H = hi.z - lo.z
# 粗测姿势：在肩高（身高 80%）、手腕高（身高 45%）各切一层，量左右最宽处
def width_at(zf, band=0.02):
    z = lo.z + H * zf; xs = []
    for o in meshes:
        mw = o.matrix_world
        for v in o.data.vertices:
            p = mw @ v.co
            if abs(p.z - z) < H * band: xs.append(p.x)
    return (min(xs), max(xs)) if xs else None
info = {'bbox_min': list(lo), 'bbox_max': list(hi), 'height': H, 'verts': sum(len(o.data.vertices) for o in meshes),
        'w_shoulder80': width_at(0.80), 'w_chest70': width_at(0.70), 'w_hip50': width_at(0.50), 'w_wrist45': width_at(0.45)}
print('INFO', json.dumps(info))
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
sc.display.shading.show_backface_culling = False
sc.render.resolution_x = 512; sc.render.resolution_y = 640
sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 85
world = bpy.data.worlds.new('w'); sc.world = world; world.color = (0.2, 0.2, 0.22)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = H * 1.15
for name, ang in [('front', 0), ('side', 90), ('back', 180), ('q34', 35)]:
    a = math.radians(ang); d = H * 3
    # glTF 导入后 +Y(glTF) → -Y? 这里正面按 Blender 的 -Y 方向看
    cam.location = Vector((ctr.x + math.sin(a) * d, ctr.y - math.cos(a) * d, ctr.z))
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{PRE}_{name}.jpg'; bpy.ops.render.render(write_still=True)
print('DONE')
