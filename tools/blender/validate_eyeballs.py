"""
Numeric validation for an eyeball-augmented glb, mirroring the acceptance
checks used for the reference models (nancy/eleven/brenner):
  1) rotating eye_l/eye_r bone by 30-40deg produces expected displacement of
     eyeball equator vertices (i.e. eyeball mesh is actually rigidly skinned
     to the eye bone and moves with it).
  2) with blinkL/blinkR shape key weight = 1, raycasts from in front of the
     eyeball toward the eyeball center are blocked (occluded) by the eyelid
     for most sample rays -> upper eyelid covers most of the eyeball when
     fully blinked.
  3) all 6 morph targets (jawOpen, mouthWide, mouthRound, blinkL, blinkR on
     the head mesh, jawOpen on mouth/teeth) still have vertex counts matching
     their base mesh (i.e. nothing got corrupted/mismatched during edits).
  4) eyeball does not interpenetrate the head mesh egregiously and pokes out
     of the socket by a sane fraction (target ~55-60% exposed per task spec).

IMPORTANT: objects parented to an Armature via an Armature modifier do NOT
have their deformed/posed position reflected in obj.matrix_world.translation
-- that only reflects the rest-pose parent transform. All true world-space
positions here are computed from the EVALUATED (depsgraph) mesh.

Usage: blender --background --python validate_eyeballs.py -- <glb> <out_json>
"""
import bpy, sys, json, math, mathutils

argv = sys.argv
idx = argv.index('--') if '--' in argv else len(argv)
args = argv[idx+1:]
glb_path = args[0]
out_path = args[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path)

result = {'checks': {}}

arm_obj = None
head_mesh_obj = None
eyeball_L = None
eyeball_R = None
mouth_obj = None
teeth_obj = None

for obj in bpy.data.objects:
    if obj.type == 'ARMATURE':
        arm_obj = obj
    elif obj.type == 'MESH':
        nlow = obj.name.lower()
        if 'eyeball_l' in nlow:
            eyeball_L = obj
        elif 'eyeball_r' in nlow:
            eyeball_R = obj
        elif 'mouth' in nlow:
            mouth_obj = obj
        elif 'teeth' in nlow:
            teeth_obj = obj
        elif obj.data.shape_keys:
            names = [sk.name for sk in obj.data.shape_keys.key_blocks]
            if 'blinkL' in names:
                head_mesh_obj = obj

result['found'] = {
    'armature': bool(arm_obj), 'head_mesh': head_mesh_obj.name if head_mesh_obj else None,
    'eyeball_L': eyeball_L.name if eyeball_L else None, 'eyeball_R': eyeball_R.name if eyeball_R else None,
    'mouth': mouth_obj.name if mouth_obj else None, 'teeth': teeth_obj.name if teeth_obj else None,
}


def get_evaluated_world_positions(obj):
    """World-space vertex positions INCLUDING armature/shape-key deformation."""
    deps = bpy.context.evaluated_depsgraph_get()
    obj_eval = obj.evaluated_get(deps)
    me_eval = obj_eval.to_mesh()
    positions = [obj_eval.matrix_world @ v.co for v in me_eval.vertices]
    obj_eval.to_mesh_clear()
    return positions


def get_eyeball_frame(obj):
    """Compute true world-space center + forward/right/up axes + radius of a
    (possibly posed) eyeball sphere object, from its evaluated mesh."""
    positions = get_evaluated_world_positions(obj)
    n = len(positions)
    cx = sum(p.x for p in positions) / n
    cy = sum(p.y for p in positions) / n
    cz = sum(p.z for p in positions) / n
    center = mathutils.Vector((cx, cy, cz))
    bmin = mathutils.Vector((min(p.x for p in positions), min(p.y for p in positions), min(p.z for p in positions)))
    bmax = mathutils.Vector((max(p.x for p in positions), max(p.y for p in positions), max(p.z for p in positions)))
    radius = (bmax - bmin).length / (2 * 3**0.5)
    # forward axis: object's local -Y mapped through the *rest* rotation (armature only
    # translates the eyeball rigidly, local orientation of the generated sphere axes
    # follows obj.matrix_world's rotation component which IS reliable for rotation,
    # only .translation is stale for armature-deformed objects)
    fwd = (obj.matrix_world.to_3x3() @ mathutils.Vector((0, -1, 0))).normalized()
    tmp = mathutils.Vector((1, 0, 0)) if abs(fwd.x) < 0.9 else mathutils.Vector((0, 1, 0))
    right = fwd.cross(tmp).normalized()
    up2 = right.cross(fwd).normalized()
    return {'center': center, 'fwd': fwd, 'right': right, 'up': up2, 'radius': radius}


# ---------- Check 3: morph target vertex counts ----------
mt_check = {}
for obj, label in [(head_mesh_obj, 'head'), (mouth_obj, 'mouth'), (teeth_obj, 'teeth')]:
    if not obj or not obj.data.shape_keys:
        continue
    base_count = len(obj.data.vertices)
    kb = obj.data.shape_keys.key_blocks
    per_key = {}
    for sk in kb:
        per_key[sk.name] = len(sk.data)
    mt_check[label] = {'base_vertex_count': base_count, 'shape_key_counts': per_key,
                        'all_match': all(v == base_count for v in per_key.values())}
result['checks']['morph_target_vertex_counts'] = mt_check

# ---------- Check 1: eye bone rotation displaces eyeball vertices ----------
rot_check = {}
if arm_obj and eyeball_L:
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    pbone = arm_obj.pose.bones.get('eye_l')
    before = get_evaluated_world_positions(eyeball_L)
    pbone.rotation_mode = 'XYZ'
    pbone.rotation_euler = (math.radians(35), 0, 0)
    bpy.context.view_layer.update()
    after = get_evaluated_world_positions(eyeball_L)
    deltas = [(a - b).length for a, b in zip(after, before)]
    rot_check['eye_l_35deg'] = {
        'max_displacement': max(deltas), 'avg_displacement': sum(deltas) / len(deltas),
        'min_displacement': min(deltas), 'n_verts': len(deltas),
        'moved_meaningfully': max(deltas) > 0.001,
    }
    pbone.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode='OBJECT')
result['checks']['bone_rotation_displacement'] = rot_check

# ---------- Check 2: blink shape key occludes eyeball (raycast) ----------
blink_check = {}
if head_mesh_obj and (eyeball_L or eyeball_R):
    kb = head_mesh_obj.data.shape_keys.key_blocks
    saved = {}
    for name in ['blinkL', 'blinkR']:
        if name in kb:
            saved[name] = kb[name].value
            kb[name].value = 1.0
    bpy.context.view_layer.update()

    for eyeball, label in [(eyeball_L, 'L'), (eyeball_R, 'R')]:
        if not eyeball:
            continue
        depsgraph = bpy.context.evaluated_depsgraph_get()  # refresh after shape key change
        frame = get_eyeball_frame(eyeball)
        center, fwd, right, up2, radius = frame['center'], frame['fwd'], frame['right'], frame['up'], frame['radius']
        n_rays = 0
        n_blocked = 0
        details = []
        for du in [-0.7, -0.35, 0, 0.35, 0.7]:
            for dv in [-0.7, -0.35, 0, 0.35, 0.7]:
                if du * du + dv * dv > 0.85:
                    continue
                r2 = du * du + dv * dv
                depth = (max(0.0, 1 - r2)) ** 0.5
                point_on_sphere = center + right * du * radius + up2 * dv * radius + fwd * (radius * depth)
                ray_origin = point_on_sphere + fwd * 0.08  # 8cm in front, well outside head
                ray_dir = -fwd
                hit, loc, norm, idx_, obj_hit, mat_hit = bpy.context.scene.ray_cast(depsgraph, ray_origin, ray_dir, distance=0.15)
                n_rays += 1
                if hit and obj_hit == head_mesh_obj:
                    dist_to_block = (loc - ray_origin).length
                    dist_to_sphere_point = (point_on_sphere - ray_origin).length
                    if dist_to_block < dist_to_sphere_point - 0.0005:
                        n_blocked += 1
                        details.append({'du': du, 'dv': dv, 'blocked': True})
                    else:
                        details.append({'du': du, 'dv': dv, 'blocked': False, 'dist_to_block': dist_to_block, 'dist_to_sphere': dist_to_sphere_point})
                else:
                    details.append({'du': du, 'dv': dv, 'blocked': False, 'hit': hit, 'hit_obj': obj_hit.name if obj_hit else None})
        blink_check[label] = {
            'n_rays': n_rays, 'n_blocked': n_blocked,
            'blocked_fraction': n_blocked / n_rays if n_rays else 0,
            'center': list(center), 'radius': radius,
            'sample_details': details[:6],
        }
    for name, val in saved.items():
        kb[name].value = val
    bpy.context.view_layer.update()
result['checks']['blink_occlusion'] = blink_check

# ---------- Check 4: eyeball exposure / interpenetration vs head mesh ----------
expose_check = {}
if head_mesh_obj:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for eyeball, label in [(eyeball_L, 'L'), (eyeball_R, 'R')]:
        if not eyeball:
            continue
        frame = get_eyeball_frame(eyeball)
        center, fwd, right, up2, radius = frame['center'], frame['fwd'], frame['right'], frame['up'], frame['radius']
        n_total = 0
        n_exposed = 0
        for theta_deg in range(0, 360, 20):
            theta = math.radians(theta_deg)
            for phi_deg in [20, 45, 70]:
                phi = math.radians(phi_deg)
                dir_local = fwd * math.cos(phi) + (right * math.cos(theta) + up2 * math.sin(theta)) * math.sin(phi)
                dir_local = dir_local.normalized()
                ray_origin = center + dir_local * (radius * 3)
                ray_dir = -dir_local
                hit_h, loc_h, _, _, obj_h, _ = bpy.context.scene.ray_cast(depsgraph, ray_origin, ray_dir, distance=radius * 3.5)
                dist_to_eyeball_surface = radius * 3 - radius
                n_total += 1
                if hit_h and obj_h == head_mesh_obj:
                    dist_to_head = (loc_h - ray_origin).length
                    if dist_to_head >= dist_to_eyeball_surface - 0.0008:
                        n_exposed += 1
                else:
                    n_exposed += 1
        expose_check[label] = {
            'n_rays': n_total, 'n_exposed': n_exposed,
            'exposed_fraction': n_exposed / n_total if n_total else 0,
            'radius_used': radius, 'center': list(center),
        }
result['checks']['exposure_vs_head_mesh'] = expose_check

with open(out_path, 'w') as f:
    json.dump(result, f, indent=2)
print("DONE_VALIDATE", out_path)
