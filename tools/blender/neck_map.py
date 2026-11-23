# neck_map.py — per-sector (front/side/back) height profile of Eleven's neck: where the gown collar ends and skin starts
import bpy, sys, os, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(argv[0]))
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = max((o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm), key=lambda o: len(o.data.vertices))
J = lambda n: arm.matrix_world @ arm.data.bones['mixamorig:' + n].head_local
N, Hd = J('Neck'), J('Head')
img = next(im for im in bpy.data.images if im.name.lower().startswith('color'))
W, H = img.size; P = img.pixels[:]
me = body.data; uv = me.uv_layers.active.data; MW = body.matrix_world
def col(u, v):
    x = min(W - 1, int((u % 1) * W)); y = min(H - 1, int((v % 1) * H)); k = (y * W + x) * 4; return P[k], P[k + 1], P[k + 2]
# per face: centre, colour class
rows = {}
for p in me.polygons:
    c = MW @ p.center
    if not (N.z - 0.03 < c.z < Hd.z + 0.03): continue
    dx, dy = c.x - N.x, c.y - N.y
    rad = math.hypot(dx, dy)
    if rad > 0.09: continue
    a = math.degrees(math.atan2(dx, -dy))      # 0 = front (-y), 90 = left (+x), 180 = back
    sec = int(((a + 22.5) % 360) // 45)
    u, v = uv[p.loop_indices[0]].uv
    r, g, b = col(u, v)
    zb = round((c.z - N.z) / 0.004)
    d = rows.setdefault((sec, zb), [0, 0, 0.0, 0])
    d[0] += 1; d[1] += (r - b) > 0.0; d[2] += rad; d[3] = max(d[3], rad)
print('NM neck', [round(x, 4) for x in N], 'head', [round(x, 4) for x in Hd])
names = ['F', 'FL', 'L', 'BL', 'B', 'BR', 'R', 'FR']
for sec in range(8):
    line = []
    for zb in range(-7, 22):
        d = rows.get((sec, zb))
        if not d: line.append('  .  '); continue
        line.append(('%3d%%' % (100 * d[1] / d[0])) + ('r%02d' % int(d[2] / d[0] * 1000)))
    print('NM', names[sec], ' '.join(line))
print('NM z cols from', round(N.z - 0.028, 3), 'step 0.004')
