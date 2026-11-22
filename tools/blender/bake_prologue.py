# bake_prologue.py — 序章室内光照烘焙（Cycles）
#   blender -b --factory-startup --python tools/blender/bake_prologue.py -- <in_dir> <out_dir> [samples] [atlas_override]
#   in_dir:  scene.json + scene.bin（浏览器里 __pro.bakeExport() 导出：世界坐标三角形 + 第二套 UV + 材质 + 灯具）
#   out_dir: lightmap_0.png（平方根编码的漫反射光照，线性）+ lightmap.json（K / 哈希）
# 单位对齐 three.js：面光 P = π·I，点光 P = 4π·I，自发光强度 = 辐亮度；烘出来的值 × π = three.js 的辐照度。
import bpy, json, math, os, sys, time
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
IN, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
SAMPLES = int(argv[2]) if len(argv) > 2 else 256
t0 = time.time()
J = json.load(open(os.path.join(IN, 'scene.json'), encoding='utf-8'))
D = np.fromfile(os.path.join(IN, 'scene.bin'), dtype='<f4').reshape(-1, 8)
S = J['atlas']
print('BAKE in', len(J['meshes']), 'meshes', D.shape[0] // 3, 'tris', 'atlas', S, 'samples', SAMPLES)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
# 独显（MX250，CUDA）优先，失败退回 CPU
DEV = 'CPU'
try:
    cp = bpy.context.preferences.addons['cycles'].preferences
    cp.compute_device_type = 'CUDA'
    cp.get_devices()
    gpus = [d for d in cp.devices if d.type == 'CUDA']
    # MX250 单独跑比 4 核 CPU 还慢：两个一起用
    for d in cp.devices: d.use = d.type in ('CUDA', 'CPU')
    if gpus: DEV = 'GPU'
except Exception as e:
    print('BAKE no CUDA', e)
sc.cycles.device = DEV
if '--cpu' in argv: sc.cycles.device = DEV = 'CPU'
print('BAKE device', DEV)
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = False
sc.cycles.max_bounces = 8; sc.cycles.diffuse_bounces = 5; sc.cycles.glossy_bounces = 1
sc.cycles.transmission_bounces = 0; sc.cycles.transparent_max_bounces = 2
sc.cycles.sample_clamp_indirect = 6.0
sc.render.threads_mode = 'AUTO'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[1].default_value = 0.0

img = bpy.data.images.new('LM', S, S, float_buffer=True, alpha=False)
img.colorspace_settings.name = 'Non-Color'

def to_bl(a):  # three (x, y, z) → blender (x, -z, y)
    return np.stack([a[:, 0], -a[:, 2], a[:, 1]], axis=1)

mats = []
for m in J['materials']:
    mt = bpy.data.materials.new(m['name']); mt.use_nodes = True
    nt = mt.node_tree; b = nt.nodes['Principled BSDF']
    alb = [min(0.92, c) for c in m['albedo']]
    # 反弹会把墙色越弹越浓（窄走廊里奶白墙会变芥末黄）：烘焙用的反照率去掉一部分饱和度、亮度封顶
    lum = 0.2126 * alb[0] + 0.7152 * alb[1] + 0.0722 * alb[2]
    alb = [lum + (c - lum) * 0.55 for c in alb]
    if lum > 0.62: alb = [c * 0.62 / lum for c in alb]
    metal = m.get('metal', 0)
    alb = [c * (1 - 0.6 * metal) + 0.04 * metal for c in alb]    # 金属：只按漫反射的反照率参与反弹
    b.inputs['Base Color'].default_value = (*alb, 1)
    b.inputs['Roughness'].default_value = max(0.3, m.get('rough', 0.8))
    b.inputs['Metallic'].default_value = 0.0
    if 'Specular IOR Level' in b.inputs: b.inputs['Specular IOR Level'].default_value = 0.3
    e = m['emit']
    if max(e) > 1e-4:
        s = max(e); b.inputs['Emission Color'].default_value = (e[0] / s, e[1] / s, e[2] / s, 1); b.inputs['Emission Strength'].default_value = s
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img; nt.nodes.active = tn
    mats.append(mt)

bake_objs = []
for i, me in enumerate(J['meshes']):
    seg = D[me['offset']: me['offset'] + me['count']]
    n = seg.shape[0]
    mesh = bpy.data.meshes.new(me['name'][:50] + '_' + str(i))
    co = to_bl(seg[:, 0:3]); nr = to_bl(seg[:, 3:6])
    mesh.vertices.add(n); mesh.vertices.foreach_set('co', co.ravel())
    nt = n // 3
    mesh.loops.add(n); mesh.loops.foreach_set('vertex_index', np.arange(n, dtype=np.int32))
    mesh.polygons.add(nt)
    mesh.polygons.foreach_set('loop_start', np.arange(0, n, 3, dtype=np.int32))
    mesh.polygons.foreach_set('loop_total', np.full(nt, 3, dtype=np.int32))
    uv = mesh.uv_layers.new(name='LM'); uv.data.foreach_set('uv', seg[:, 6:8].ravel())
    mesh.update(calc_edges=True)
    mesh.polygons.foreach_set('use_smooth', np.ones(nt, dtype=bool))
    ln = nr / np.maximum(np.linalg.norm(nr, axis=1, keepdims=True), 1e-8)
    mesh.normals_split_custom_set([tuple(v) for v in ln])
    mesh.materials.append(mats[me['mat']])
    ob = bpy.data.objects.new(mesh.name, mesh); sc.collection.objects.link(ob)
    if me['bake']: bake_objs.append(ob)

for k, L in enumerate(J['lights']):
    x, y, z = L['pos']
    if L['type'] == 'area':
        ld = bpy.data.lights.new('A%d' % k, 'AREA'); ld.shape = 'RECTANGLE'; ld.size = L['w']; ld.size_y = L['h']
        ld.energy = math.pi * L['I']
        ob = bpy.data.objects.new(ld.name, ld); ob.location = (x, -z, y); ob.rotation_euler = (0, 0, L.get('rotY', 0))
    else:
        ld = bpy.data.lights.new('P%d' % k, 'POINT'); ld.shadow_soft_size = L.get('r', 0.05)
        ld.energy = 4 * math.pi * L['I']
        ob = bpy.data.objects.new(ld.name, ld); ob.location = (x, -z, y)
    ld.color = tuple(L['color'])
    sc.collection.objects.link(ob)
print('BAKE scene built', round(time.time() - t0, 1), 's; bake objects', len(bake_objs))

bpy.ops.object.select_all(action='DESELECT')
for ob in bake_objs: ob.select_set(True)
bpy.context.view_layer.objects.active = bake_objs[0]
# 合成一个物体再烘：Cycles 按物体逐个烘，每个都要重新同步整个场景
bpy.ops.object.join()
target = bpy.context.view_layer.objects.active
bpy.ops.object.select_all(action='DESELECT'); target.select_set(True); bpy.context.view_layer.objects.active = target
sc.render.bake.margin = 6; sc.render.bake.margin_type = 'EXTEND'
t1 = time.time()
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, use_clear=True, target='IMAGE_TEXTURES')
print('BAKE cycles done', round(time.time() - t1, 1), 's')

px = np.array(img.pixels[:], dtype=np.float32).reshape(S, S, 4)[:, :, :3]
raw_path = os.path.join(IN, 'lm_raw.exr')
img.filepath_raw = raw_path; img.file_format = 'OPEN_EXR'; img.save()

# ---- 降噪（OIDN，合成器）：单独一个空场景只跑合成
den = None
try:
    s2 = bpy.data.scenes.new('den'); s2.render.resolution_x = S; s2.render.resolution_y = S; s2.render.resolution_percentage = 100
    s2.render.engine = 'BLENDER_WORKBENCH'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s2.collection.objects.link(cam); s2.camera = cam
    s2.use_nodes = True
    tree = s2.node_tree
    for nd in list(tree.nodes): tree.nodes.remove(nd)
    ni = tree.nodes.new('CompositorNodeImage'); ni.image = img
    nd = tree.nodes.new('CompositorNodeDenoise'); nd.use_hdr = True
    try: nd.prefilter = 'ACCURATE'
    except Exception: pass
    no = tree.nodes.new('CompositorNodeComposite')
    tree.links.new(ni.outputs['Image'], nd.inputs['Image']); tree.links.new(nd.outputs['Image'], no.inputs['Image'])
    s2.render.image_settings.file_format = 'OPEN_EXR'; s2.render.image_settings.color_depth = '32'
    s2.view_settings.view_transform = 'Standard'
    dpath = os.path.join(IN, 'lm_den.exr'); s2.render.filepath = dpath
    bpy.ops.render.render(write_still=True, scene='den')
    di = bpy.data.images.load(dpath)
    den = np.array(di.pixels[:], dtype=np.float32).reshape(S, S, 4)[:, :, :3]
    print('BAKE denoised')
except Exception as e:
    print('BAKE denoise failed', e)
src = den if den is not None else px
# 降噪不碰空白区（保持 0），只替换烘到的像素
mask = px.max(axis=2) > 0
src = np.where(mask[:, :, None], np.maximum(src, 0), 0)
vals = src[mask].max(axis=1)
K = float(np.percentile(vals, 99.8) * 1.05) if vals.size else 1.0
enc = np.sqrt(np.clip(src / K, 0, 1))
out = bpy.data.images.new('LMout', S, S, alpha=True)
out.colorspace_settings.name = 'Non-Color'
rgba = np.concatenate([enc, np.ones((S, S, 1), np.float32)], axis=2)
out.pixels.foreach_set(rgba.ravel())
os.makedirs(OUT, exist_ok=True)
out.filepath_raw = os.path.join(OUT, 'lightmap_0.png'); out.file_format = 'PNG'; out.save()
meta = {'hash': J['hash'], 'K': K, 'stamp': int(time.time()), 'samples': SAMPLES, 'density': J.get('density'), 'atlas': S,
        'mean': float(vals.mean()) if vals.size else 0, 'secs': round(time.time() - t0, 1), 'denoised': den is not None}
json.dump(meta, open(os.path.join(OUT, 'lightmap.json'), 'w'), indent=1)
print('BAKE done', json.dumps(meta))
