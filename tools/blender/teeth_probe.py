# tools/blender/teeth_probe.py — 牙齿网格每个连通块的范围
import bpy, sys
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
t = next(o for o in bpy.context.scene.objects if o.type == 'MESH' and any(m and m.name.endswith('_Teeth') for m in o.data.materials))
me = t.data; par = list(range(len(me.vertices)))
def f(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
for e in me.edges:
    x, y = f(e.vertices[0]), f(e.vertices[1])
    if x != y: par[x] = y
g = {}
for i in range(len(me.vertices)): g.setdefault(f(i), []).append(i)
W = [t.matrix_world @ v.co for v in me.vertices]
uv = me.uv_layers.active.data if me.uv_layers else None
for k, ids in g.items():
    xs = [W[i].x for i in ids]; ys = [W[i].y for i in ids]; zs = [W[i].z for i in ids]
    print('ISL n %d  x %.4f..%.4f  y %.4f..%.4f  z %.4f..%.4f' % (len(ids), min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)))
print('FACES', len(me.polygons), 'EDGES', len(me.edges))
