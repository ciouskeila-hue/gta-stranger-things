# tools/blender/mouth_render.py — 检查口型形态键：正对着脸拍 4 张（闭嘴 / 张嘴 / 咧嘴 / 嘟嘴），拼在一张图里
#   blender -b --factory-startup --python tools/blender/mouth_render.py -- <x_st.glb> <out.png>
import bpy, sys, os
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
head = next(o for o in sc.objects if o.type == 'MESH' and any(m and m.name.endswith('_Skin') for m in o.data.materials))
teeth = [o for o in sc.objects if o.type == 'MESH' and any(m and m.name.endswith('_Teeth') for m in o.data.materials)]
keyed = [o for o in sc.objects if o.type == 'MESH' and o.data.shape_keys]
print('KEYED', [(o.name, [k.name for k in o.data.shape_keys.key_blocks]) for o in keyed])
T = [teeth[0].matrix_world @ v.co for v in teeth[0].data.vertices]
mc = sum(T, Vector()) / len(T)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 85
sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
sc.render.resolution_x, sc.render.resolution_y = 420, 420
views = [('rest', {}), ('jaw', {'jawOpen': 0.75}), ('wide', {'jawOpen': 0.3, 'mouthWide': 1.0}), ('round', {'jawOpen': 0.35, 'mouthRound': 1.0})]
outs = []
for side, (cx, rz) in (('front', (0.0, 0.0)), ('3q', (0.22, 0.42))):
    D = float(a[2]) if len(a) > 2 else 0.42
    cam.location = mc + Vector((cx * D / 0.42, -D, 0.03 * D / 0.42)); cam.rotation_euler = (1.5708 - 0.07, 0, rz)
    for name, vals in views:
        for o in keyed:
            for k in o.data.shape_keys.key_blocks[1:]: k.value = vals.get(k.name, 0.0)
        p = os.path.join(os.path.dirname(a[1]), f'_m_{side}_{name}.png'); sc.render.filepath = p
        bpy.ops.render.render(write_still=True); outs.append(p)
# 拼图：上排正面、下排四分之三侧面
imgs = [bpy.data.images.load(p) for p in outs]
W, Hh = 420, 420; out = bpy.data.images.new('sheet', W * 4, Hh * 2)
px = [0.0] * (W * 4 * Hh * 2 * 4)
for i, im in enumerate(imgs):
    src = list(im.pixels); col, row = i % 4, 1 - i // 4
    for y in range(Hh):
        o0 = ((row * Hh + y) * W * 4 + col * W) * 4; s0 = y * W * 4
        px[o0:o0 + W * 4] = src[s0:s0 + W * 4]
out.pixels = px; out.filepath_raw = a[1]; out.file_format = 'PNG'; out.save()
for p in outs: os.remove(p)
print('MOUTH sheet', a[1])
