"""
Estimate head-only bbox by selecting mesh vertices whose dominant (max-weight)
vertex group is a head-region bone (head, head_end, jaw, eye_l/r, eyelid_l/r,
eyebrow_l/r, mouth_l/r). Also report eye_l/eye_r bone world positions for
placing new eyeball meshes, and inter-eye distance for a sane eyeball radius
estimate (typical human: eyeball diameter ~ 0.4x inter-pupillary distance,
but we'll calibrate against reference models instead).
"""
import bpy, sys, json

argv = sys.argv
idx = argv.index('--') if '--' in argv else len(argv)
args = argv[idx+1:]
glb_path = args[0]
out_path = args[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path)

HEAD_BONES = {'head','head_end','jaw','jaw_end','eye_l','eye_end_l','eye_r','eye_end_r',
              'eyelid_l','eyelid_end_l','eyelid_r','eyelid_end_r','eyebrow_l','eyebrow_r',
              'mouth_l','mouth_r'}

result = {}

arm_obj = None
for obj in bpy.data.objects:
    if obj.type == 'ARMATURE':
        arm_obj = obj
        break

if arm_obj:
    bones = arm_obj.data.bones
    mat = arm_obj.matrix_world
    eb = {}
    for bname in ['eye_l','eye_r','eyelid_l','eyelid_r','head','jaw']:
        b = bones.get(bname)
        if b:
            eb[bname] = list(mat @ b.head_local)
    result['eye_bones_world'] = eb
    if 'eye_l' in eb and 'eye_r' in eb:
        dx = eb['eye_l'][0]-eb['eye_r'][0]; dy=eb['eye_l'][1]-eb['eye_r'][1]; dz=eb['eye_l'][2]-eb['eye_r'][2]
        result['inter_eye_distance'] = (dx*dx+dy*dy+dz*dz) ** 0.5

for obj in bpy.data.objects:
    if obj.type != 'MESH':
        continue
    me = obj.data
    if not me.shape_keys:
        continue
    names = [sk.name for sk in me.shape_keys.key_blocks]
    if 'blinkL' not in names:
        continue
    # this is the main head/body mesh
    mat = obj.matrix_world
    # map vertex groups by index -> name
    vg_names = {vg.index: vg.name for vg in obj.vertex_groups}
    head_vert_positions = []
    for v in me.vertices:
        if not v.groups:
            continue
        # dominant group = max weight
        best = max(v.groups, key=lambda g: g.weight)
        gname = vg_names.get(best.group, '')
        if gname in HEAD_BONES:
            head_vert_positions.append(list(mat @ v.co))
    if head_vert_positions:
        bmin = [min(p[i] for p in head_vert_positions) for i in range(3)]
        bmax = [max(p[i] for p in head_vert_positions) for i in range(3)]
        result['head_only_bbox'] = {
            'object': obj.name,
            'vertex_count_in_head': len(head_vert_positions),
            'total_vertex_count': len(me.vertices),
            'bbox_min': bmin, 'bbox_max': bmax,
            'size': [bmax[i]-bmin[i] for i in range(3)],
        }

with open(out_path, 'w') as f:
    json.dump(result, f, indent=2)
print("DONE_HEADSIZE", out_path)
