"""
Blender background script: inspect armature, vertex groups for eye bones, UV ranges,
and mesh vertex density around the eye area. Run with:
  blender --background --python inspect_model.py -- <glb_path> <out_json_path>
"""
import bpy, sys, json, math

argv = sys.argv
idx = argv.index('--') if '--' in argv else len(argv)
args = argv[idx+1:]
glb_path = args[0]
out_path = args[1]

# reset scene
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path)

result = {'armature': None, 'meshes': [], 'eye_bones': {}, 'head_mesh_info': None}

arm_obj = None
for obj in bpy.data.objects:
    if obj.type == 'ARMATURE':
        arm_obj = obj
        break

if arm_obj:
    bones = arm_obj.data.bones
    result['armature'] = {
        'name': arm_obj.name,
        'bone_count': len(bones),
        'bone_names': [b.name for b in bones],
    }
    for bname in ['eye_l', 'eye_r', 'eyelid_l', 'eyelid_r', 'eyebrow_l', 'eyebrow_r', 'head', 'jaw']:
        b = bones.get(bname)
        if b:
            # world-space head position (bone.head_local is in armature space, which == object local since no transform typically)
            mat = arm_obj.matrix_world
            head_world = mat @ b.head_local
            tail_world = mat @ b.tail_local
            result['eye_bones'][bname] = {
                'head_local': list(b.head_local),
                'tail_local': list(b.tail_local),
                'head_world': list(head_world),
                'tail_world': list(tail_world),
                'parent': b.parent.name if b.parent else None,
            }

for obj in bpy.data.objects:
    if obj.type != 'MESH':
        continue
    me = obj.data
    info = {
        'object_name': obj.name,
        'mesh_name': me.name,
        'vertex_count': len(me.vertices),
        'polygon_count': len(me.polygons),
        'vertex_groups': [vg.name for vg in obj.vertex_groups],
        'shape_keys': [sk.name for sk in me.shape_keys.key_blocks] if me.shape_keys else [],
        'uv_layers': [uv.name for uv in me.uv_layers],
    }
    result['meshes'].append(info)

    # If this mesh has eye_l / eye_r vertex groups, compute UV bbox + vert positions for those groups
    for eye_name in ['eye_l', 'eye_r']:
        vg = obj.vertex_groups.get(eye_name)
        if not vg:
            continue
        vg_idx = vg.index
        verts_in_group = []
        for v in me.vertices:
            for g in v.groups:
                if g.group == vg_idx and g.weight > 0.3:
                    verts_in_group.append(v.index)
                    break
        if not verts_in_group:
            continue
        # world positions
        mat = obj.matrix_world
        positions = [list(mat @ me.vertices[vi].co) for vi in verts_in_group]
        # UV bbox using first uv layer, looking at loops whose vertex is in verts_in_group
        uv_pts = []
        if me.uv_layers.active:
            uv_layer = me.uv_layers.active.data
            vset = set(verts_in_group)
            for poly in me.polygons:
                for li in poly.loop_indices:
                    loop = me.loops[li]
                    if loop.vertex_index in vset:
                        uv = uv_layer[li].uv
                        uv_pts.append([uv.x, uv.y])
        key = f'{obj.name}_{eye_name}'
        result.setdefault('eye_vertex_groups', {})[key] = {
            'count': len(verts_in_group),
            'pos_bbox_min': [min(p[i] for p in positions) for i in range(3)] if positions else None,
            'pos_bbox_max': [max(p[i] for p in positions) for i in range(3)] if positions else None,
            'pos_centroid': [sum(p[i] for p in positions)/len(positions) for i in range(3)] if positions else None,
            'uv_bbox_min': [min(p[0] for p in uv_pts), min(p[1] for p in uv_pts)] if uv_pts else None,
            'uv_bbox_max': [max(p[0] for p in uv_pts), max(p[1] for p in uv_pts)] if uv_pts else None,
            'uv_centroid': [sum(p[0] for p in uv_pts)/len(uv_pts), sum(p[1] for p in uv_pts)/len(uv_pts)] if uv_pts else None,
        }

    # overall head bbox (approx using whole mesh since head is usually the big "Mesh")
    if me.name == 'Mesh' or obj.name.endswith('_geo'):
        mat = obj.matrix_world
        all_pos = [list(mat @ v.co) for v in me.vertices]
        result['head_mesh_info'] = {
            'object_name': obj.name,
            'vertex_count': len(me.vertices),
            'bbox_min': [min(p[i] for p in all_pos) for i in range(3)],
            'bbox_max': [max(p[i] for p in all_pos) for i in range(3)],
        }

with open(out_path, 'w') as f:
    json.dump(result, f, indent=2)

print("DONE_INSPECT", out_path)
