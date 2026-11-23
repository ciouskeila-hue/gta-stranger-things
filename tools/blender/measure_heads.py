# measure_heads.py — joints / head size of Eleven (orig GLB) and an MPFB child, + skin/cloth boundary on Eleven's neck
#   blender -b --python tools/blender/measure_heads.py -- <eleven.glb> <mpfb.blend>
import bpy, sys, os, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(argv[0]))
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = max((o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm), key=lambda o: len(o.data.vertices))
J = lambda a, n: a.matrix_world @ a.data.bones['mixamorig:' + n].head_local
for n in ['Hips', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm']: print('EL', n, [round(x, 4) for x in J(arm, n)])
MW = body.matrix_world
vs = [MW @ v.co for v in body.data.vertices]
zN, zH = J(arm, 'Neck').z, J(arm, 'Head').z
top = max(v.z for v in vs)
print('EL top', round(top, 4), 'feet', round(min(v.z for v in vs), 4))
# head width / depth at a few heights above Head joint
for f in [0.0, 0.3, 0.6]:
    z = zH + (top - zH) * f
    band = [v for v in vs if abs(v.z - z) < 0.004 and abs(v.x) < 0.15]
    if band: print('EL head band', round(f, 1), 'w', round(max(v.x for v in band) - min(v.x for v in band), 4), 'd', round(max(v.y for v in band) - min(v.y for v in band), 4))
# neck circumference bands + skin fraction (texture red-blue)
img = next(im for im in bpy.data.images if im.name.lower().startswith('color'))
sm = img.copy(); sm.scale(512, 512); px = list(sm.pixels); S = 512
me = body.data; uv = me.uv_layers.active.data
vuv = {}
for p in me.polygons:
    for li in p.loop_indices: vuv.setdefault(me.loops[li].vertex_index, uv[li].uv.copy())
def skin(i):
    u, v = vuv.get(i, (0, 0)); x = min(S - 1, int((u % 1) * S)); y = min(S - 1, int((v % 1) * S)); k = (y * S + x) * 4
    return px[k] - px[k + 2]
for k in range(-12, 8):
    z = zN + k * 0.01
    idx = [i for i, v in enumerate(vs) if abs(v.z - z) < 0.004 and abs(v.x) < 0.12]
    if not idx: continue
    sk = sum(1 for i in idx if skin(i) > 0.06) / len(idx)
    xs = [vs[i].x for i in idx]; ys = [vs[i].y for i in idx]
    print('EL neck z', round(z, 3), 'n', len(idx), 'skin%', round(sk * 100), 'w', round(max(xs) - min(xs), 4), 'd', round(max(ys) - min(ys), 4))
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(argv[1]))
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
bm = next(o for o in bpy.data.objects if o.type == 'MESH')
for n in ['Hips', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm']: print('MP', n, [round(x, 4) for x in J(rig, n)])
dg = bpy.context.evaluated_depsgraph_get(); ev = bm.evaluated_get(dg); m2 = ev.to_mesh()
vs2 = [bm.matrix_world @ v.co for v in m2.vertices]
print('MP top', round(max(v.z for v in vs2), 4), 'feet', round(min(v.z for v in vs2), 4), 'verts after mask', len(vs2))
zN2, zH2 = J(rig, 'Neck').z, J(rig, 'Head').z; top2 = max(v.z for v in vs2)
for f in [0.0, 0.3, 0.6]:
    z = zH2 + (top2 - zH2) * f
    band = [v for v in vs2 if abs(v.z - z) < 0.004 and abs(v.x) < 0.15]
    if band: print('MP head band', round(f, 1), 'w', round(max(v.x for v in band) - min(v.x for v in band), 4), 'd', round(max(v.y for v in band) - min(v.y for v in band), 4))
for k in range(-8, 8):
    z = zN2 + k * 0.01
    band = [v for v in vs2 if abs(v.z - z) < 0.004 and abs(v.x) < 0.1]
    if band: print('MP neck z', round(z, 3), 'w', round(max(v.x for v in band) - min(v.x for v in band), 4), 'd', round(max(v.y for v in band) - min(v.y for v in band), 4))
print('MEASURE done')
