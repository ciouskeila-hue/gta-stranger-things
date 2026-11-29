"""
Inspect reference models (nancy/eleven/brenner) eyeball mesh dims + head bbox,
to compute eyeball radius ratio relative to head size, and eyeball position
relative to eye bone position.
"""
import bpy, sys, json

argv = sys.argv
idx = argv.index('--') if '--' in argv else len(argv)
args = argv[idx+1:]
glb_path = args[0]
out_path = args[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path)

result = {'eyeballs': {}, 'head_bbox': None, 'eye_bones': {}}

arm_obj = None
for obj in bpy.data.objects:
    if obj.type == 'ARMATURE':
        arm_obj = obj
        break

if arm_obj:
    bones = arm_obj.data.bones
    for bname in bones.keys():
        if 'Eye' in bname or bname.lower() in ('eye_l','eye_r'):
            b = bones[bname]
            mat = arm_obj.matrix_world
            result['eye_bones'][bname] = {
                'head_world': list(mat @ b.head_local),
                'parent': b.parent.name if b.parent else None,
            }

all_head_pos = []
for obj in bpy.data.objects:
    if obj.type != 'MESH':
        continue
    me = obj.data
    mat = obj.matrix_world
    nlow = obj.name.lower()
    if 'eyeball' in nlow:
        positions = [list(mat @ v.co) for v in me.vertices]
        bmin = [min(p[i] for p in positions) for i in range(3)]
        bmax = [max(p[i] for p in positions) for i in range(3)]
        center = [(bmin[i]+bmax[i])/2 for i in range(3)]
        radius = max((bmax[i]-bmin[i])/2 for i in range(3))
        result['eyeballs'][obj.name] = {
            'vertex_count': len(me.vertices),
            'bbox_min': bmin, 'bbox_max': bmax,
            'center': center, 'radius_approx': radius,
        }
    # gather overall body/head verts for head bbox estimate (use biggest mesh as proxy for whole body;
    # better: use mesh containing most vertices with shape keys named blinkL - that's "head" body mesh)
    if me.shape_keys:
        names = [sk.name for sk in me.shape_keys.key_blocks]
        if 'blinkL' in names or 'blinkR' in names:
            positions = [list(mat @ v.co) for v in me.vertices]
            bmin = [min(p[i] for p in positions) for i in range(3)]
            bmax = [max(p[i] for p in positions) for i in range(3)]
            result['head_bbox'] = {'object': obj.name, 'bbox_min': bmin, 'bbox_max': bmax,
                                     'size': [bmax[i]-bmin[i] for i in range(3)]}

with open(out_path, 'w') as f:
    json.dump(result, f, indent=2)
print("DONE_REF", out_path)
