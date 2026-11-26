# tools/blender/build_npc.py — 通用角色生成：MPFB（MakeHuman）插件的模板身体 + 插件自带的头、眼睛、眉毛、睫毛、发型、衣服、皮肤
#   + Mixamo 骨架和权重（和麦克同一套骨架，游戏里的动作直接能用）。不拼扫描头，全部是插件素材，没有缝。
#   blender -b --factory-startup --python tools/blender/build_npc.py -- <out.glb> [截图目录]
#   env：NAME（材质前缀）AGE（插件年龄值，0.1875 = 儿童模板）TARGET_H（米，按插件身高滑块二分到这个身高）GENDER（0 女 – 1 男）
#        MUSCLE WEIGHT PROPORTIONS · SKIN（skins/ 下的目录名）HAIR EYEBROWS EYELASHES EYES（data/ 下的相对路径，.mhclo）
#        CLOTHES（逗号分隔的 .mhclo 相对路径）· CLOTH_SMOOTH（衣服权重平滑次数，麦克实测 30 次撕裂最少）· RACE（asian,caucasian,african 三个数）
import bpy, bmesh, sys, os, math, time, importlib
from mathutils import Vector

t0 = time.time()
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0])
SHOTS = os.path.abspath(argv[1]) if len(argv) > 1 else ''
E = os.environ.get
NAME = E('NAME', 'npc')
log = lambda *a: print('NB', *a, f'[{time.time() - t0:.1f}s]', flush=True)

import addon_utils
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True, persistent=False)
BASE = 'bl_ext.user_default.mpfb'
HS = importlib.import_module(BASE + '.services.humanservice').HumanService
TS = importlib.import_module(BASE + '.services.targetservice').TargetService
DATA = os.path.join(bpy.utils.extension_path_user(BASE), 'data')
for o in list(bpy.data.objects): bpy.data.objects.remove(o)

# ---------------------------------------------------------------- 1) 身体：插件模板 + 身高滑块二分
AGE = float(E('AGE', 0.1875)); TARGET_H = float(E('TARGET_H', 1.45))
race = [float(x) for x in E('RACE', '0.04,0.92,0.04').split(',')]
def new_body(hv):
    m = TS.get_default_macro_info_dict()
    m.update({'gender': float(E('GENDER', 1.0)), 'age': AGE, 'muscle': float(E('MUSCLE', 0.45)), 'weight': float(E('WEIGHT', 0.42)), 'height': hv,
              'proportions': float(E('PROPORTIONS', 0.6)), 'cupsize': float(E('CUPSIZE', 0.5)), 'firmness': 0.5,
              'race': {'asian': race[0], 'caucasian': race[1], 'african': race[2]}})
    return HS.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=m)
def height(b):
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); e = b.evaluated_get(dg); me = e.to_mesh()
    zs = [(b.matrix_world @ v.co).z for v in me.vertices]; e.to_mesh_clear(); return max(zs) - min(zs)
lo, hi = 0.0, 1.0
for _ in range(9):
    mid = (lo + hi) / 2; b = new_body(mid); h = height(b); bpy.data.objects.remove(b)
    if h < TARGET_H: lo = mid
    else: hi = mid
HV = (lo + hi) / 2
body = new_body(HV)
log('body age', AGE, 'height slider', round(HV, 4), '->', round(height(body), 3), 'm (target', TARGET_H, ')')
rig = HS.add_builtin_rig(body, 'mixamo', import_weights=True)

# ---------------------------------------------------------------- 2) 皮肤（游戏引擎用的 PBR 皮肤，能导出 glTF）
sk_dir = os.path.join(DATA, 'skins', E('SKIN', 'young_caucasian_male'))
sk = next((os.path.join(sk_dir, f) for f in os.listdir(sk_dir) if f.endswith('.mhmat')), None)
for st in ('GAMEENGINE', 'MAKESKIN'):
    try: HS.set_character_skin(sk, body, skin_type=st, material_instances=False); log('skin', os.path.basename(sk_dir), st); break
    except Exception as e: log('skin type failed', st, e)

# ---------------------------------------------------------------- 3) 眼睛、眉毛、睫毛、发型、衣服（全部是插件自带素材）
PARTS = [('Eyes', E('EYES', 'eyes/high-poly/high-poly.mhclo')), ('Eyebrows', E('EYEBROWS', 'eyebrows/eyebrow001/eyebrow001.mhclo')),
         ('Eyelashes', E('EYELASHES', 'eyelashes/eyelashes01/eyelashes01.mhclo')), ('Hair', E('HAIR', 'hair/short02/short02.mhclo'))]
CLOTHES = [c for c in E('CLOTHES', 'clothes/male_casualsuit02/male_casualsuit02.mhclo,clothes/shoes02/shoes02.mhclo').split(',') if c]
assets, clothes = [], []
for kind, rel in PARTS + [('Clothes', c) for c in CLOTHES]:
    p = os.path.join(DATA, rel)
    if not os.path.exists(p): log('MISSING', rel); continue
    a = HS.add_mhclo_asset(p, body, asset_type=kind, subdiv_levels=0, material_type='MAKESKIN', set_up_rigging=True,
                           interpolate_weights=True, import_subrig=False, import_weights=True)
    assets.append(a)
    if kind == 'Clothes': clothes.append(a)
    log(kind, a.name, len(a.data.vertices))

# ---------------------------------------------------------------- 4) 应用修改器（衣服下面的身体被遮罩删掉），删掉辅助网格
def sel_only(o):
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
def finalize(o):
    sel_only(o)
    if o.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for m in list(o.modifiers):
        if m.type == 'ARMATURE': continue
        try: bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception as e: log('modifier apply failed', o.name, m.name, e); o.modifiers.remove(m)
for o in [body] + assets: finalize(o)
for g in ('HelperGeometry', 'JointCubes', 'helper-tights', 'helper-skirt', 'helper-hair'):
    vg = body.vertex_groups.get(g)
    if not vg: continue
    bm = bmesh.new(); bm.from_mesh(body.data); dl = bm.verts.layers.deform.active
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if dl and vg.index in v[dl]], context='VERTS'); bm.to_mesh(body.data); bm.free()

# ---------------------------------------------------------------- 5) 衣服权重在衣服表面上抹匀（麦克实测：胯下 / 腋下撕裂 800 → 124）
def smooth_weights(c, iters, alpha=0.5):
    me = c.data; n = len(me.vertices)
    key = {}
    for v in me.vertices: key.setdefault(tuple(round(x, 5) for x in v.co), []).append(v.index)
    rep = list(range(n))
    for ids in key.values():
        for i in ids: rep[i] = ids[0]
    nb = [set() for _ in range(n)]
    for e in me.edges:
        a, b = rep[e.vertices[0]], rep[e.vertices[1]]
        if a != b: nb[a].add(b); nb[b].add(a)
    groups = [g for g in c.vertex_groups if g.name.startswith('mixamorig')]
    W = {g.index: [0.0] * n for g in groups}
    for v in me.vertices:
        for ge in v.groups:
            if ge.group in W: W[ge.group][rep[v.index]] = max(W[ge.group][rep[v.index]], ge.weight)
    roots = sorted(set(rep))
    for _ in range(iters):
        for gi, w in W.items():
            nw = w[:]
            for i in roots:
                if nb[i]: nw[i] = w[i] * (1 - alpha) + alpha * sum(w[j] for j in nb[i]) / len(nb[i])
            W[gi] = nw
    for g in groups:
        w = W[g.index]; g.remove(list(range(n)))
        for i in range(n):
            if w[rep[i]] > 1e-3: g.add([i], w[rep[i]], 'REPLACE')
CS = int(E('CLOTH_SMOOTH', 30))
for c in clothes:
    if CS: smooth_weights(c, CS); log('cloth weights smoothed', c.name, CS)
for o in [body] + assets:
    sel_only(o)
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_limit_total(group_select_mode='BONE_DEFORM', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='BONE_DEFORM', lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    for vg in list(o.vertex_groups):
        if not rig.data.bones.get(vg.name): o.vertex_groups.remove(vg)

# ---------------------------------------------------------------- 6) 材质改成 glTF 能导出的 Principled（贴图保留），眼睛 / 头发 / 眉毛透明
for o in [body] + assets:
    for slot in o.material_slots:
        m = slot.material
        if not m or not m.use_nodes: continue
        m.name = NAME + '_' + m.name
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b is None: continue
        if any(k in o.name.lower() for k in ('hair', 'eyebrow', 'eyelash')):
            for attr, v in (('surface_render_method', 'DITHERED'), ('blend_method', 'HASHED')):
                try: setattr(m, attr, v)
                except Exception: pass

tris = 0
for o in [body] + assets:
    o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
log('meshes', [o.name for o in [body] + assets], 'tris', tris)
for x in bpy.context.selected_objects: x.select_set(False)
rig.select_set(True)
for o in [body] + assets: o.select_set(True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False, export_morph=False,
                          export_image_format='JPEG', export_jpeg_quality=88, export_yup=True, export_apply=False)
log('exported', OUT, round(os.path.getsize(OUT) / 1048576, 2), 'MB')

# ---------------------------------------------------------------- 7) 检查图（EEVEE，三点光，静止姿势）
if SHOTS:
    os.makedirs(SHOTS, exist_ok=True)
    sc = bpy.context.scene
    for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try: sc.render.engine = eng; break
        except TypeError: pass
    sc.render.resolution_x, sc.render.resolution_y = 600, 900
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 88
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (0.32, 0.33, 0.36, 1); bg.inputs[1].default_value = 0.7
    for nm, rot, en in (('key', (math.radians(55), 0, math.radians(35)), 3.5), ('fill', (math.radians(65), 0, math.radians(-50)), 1.4), ('rim', (math.radians(60), 0, math.radians(170)), 2.2)):
        l = bpy.data.objects.new(nm, bpy.data.lights.new(nm, 'SUN')); l.data.energy = en; l.rotation_euler = rot; sc.collection.objects.link(l)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    H = height(body)
    def shoot(fn, d, ctr, lens):
        cam.data.lens = lens; cam.location = ctr + Vector(d).normalized() * 3.2
        cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(SHOTS, fn); bpy.ops.render.render(write_still=True); log('shot', fn)
    shoot(NAME + '_front.jpg', (0.25, -1, 0.05), Vector((0, 0, H * 0.52)), 38)
    shoot(NAME + '_back.jpg', (-0.3, 1, 0.05), Vector((0, 0, H * 0.52)), 38)
    shoot(NAME + '_face.jpg', (0.3, -1, 0.02), Vector((0, -0.02, H * 0.93)), 150)
log('DONE')
