"""
Add eyeball meshes for a RenderPeople-style low-poly character that already
has eye_l/eye_r (and eyelid_l/eyelid_r) bones but no eyeball geometry.

Conservative approach (per task instructions): do NOT cut the skin to open
a socket. Instead create a sphere eyeball mesh, position its center at the
eye bone head position (nudged along the forward axis by a calibrated
fraction of its radius so it reads as embedded-but-visible in the existing
socket dip), size it so it reads naturally without poking too far through
the face silhouette, skin it 100% to the eye_l/eye_r bone (rigid bind) so
it rotates with the bone, and give it a baked iris/sclera/pupil texture
image mapped through the sphere's own UV (glTF only supports
baseColorTexture/baseColorFactor -- a procedural Blender node graph using
Generated coordinates, ColorRamp, Math nodes etc. is NOT exported and
silently collapses to a flat/white material, which was the failure mode of
an earlier version of this script).

Usage:
  blender --background --python add_eyeballs.py -- <src_glb> <out_glb> <iris_rgb_hex> <char_name>
"""
import bpy, sys, math, json, os
import bmesh
import mathutils

argv = sys.argv
idx = argv.index('--') if '--' in argv else len(argv)
args = argv[idx+1:]
src_glb = args[0]
out_glb = args[1]
iris_hex = args[2] if len(args) > 2 else '6b4a2e'  # default brown
char_name = args[3] if len(args) > 3 else 'char'


def hex_to_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4))


iris_rgb = hex_to_rgb(iris_hex)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src_glb)

# --- locate armature, eye bones, head mesh ---
arm_obj = None
for obj in bpy.data.objects:
    if obj.type == 'ARMATURE':
        arm_obj = obj
        break
assert arm_obj, "no armature found"

bones = arm_obj.data.bones
eye_l_bone = bones.get('eye_l')
eye_r_bone = bones.get('eye_r')
assert eye_l_bone and eye_r_bone, "eye_l/eye_r bones not found"

mat_world = arm_obj.matrix_world
eye_l_pos = mat_world @ eye_l_bone.head_local
eye_r_pos = mat_world @ eye_r_bone.head_local

# inter-eye distance -> eyeball radius via calibrated ratio (see analysis
# of eleven/brenner reference models: radius/IPD ~ 0.18-0.19)
ipd = (eye_l_pos - eye_r_pos).length
RADIUS_RATIO = 0.184
radius = ipd * RADIUS_RATIO
INSET_FRAC = float(os.environ.get('EYEBALL_INSET_FRAC', '-0.3'))

head_mesh_obj = None
for obj in bpy.data.objects:
    if obj.type == 'MESH' and obj.data.shape_keys:
        names = [sk.name for sk in obj.data.shape_keys.key_blocks]
        if 'blinkL' in names:
            head_mesh_obj = obj
            break
assert head_mesh_obj, "head mesh with blinkL shape key not found"

report = {
    'ipd': ipd, 'radius': radius, 'inset_frac': INSET_FRAC,
    'eye_l_pos': list(eye_l_pos), 'eye_r_pos': list(eye_r_pos),
}


# --- build a baked iris/sclera/pupil texture image + simple PBR material ---
def make_eye_texture_image(name, iris_rgb, size=128):
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    px = [0.0] * (size * size * 4)
    cx = cy = size / 2.0
    pupil_r = size * 0.075
    iris_r = size * 0.20
    sclera_r = size * 0.50
    for y in range(size):
        for x in range(size):
            dx = x - cx
            dy = y - cy
            d = (dx * dx + dy * dy) ** 0.5
            if d < pupil_r:
                col = (0.02, 0.02, 0.02)
            elif d < iris_r:
                t = (d - pupil_r) / max(1e-6, (iris_r - pupil_r))
                shade = 1.0 - 0.25 * t
                col = (iris_rgb[0] * shade, iris_rgb[1] * shade, iris_rgb[2] * shade)
            elif d < sclera_r:
                col = (0.93, 0.92, 0.90)
            else:
                col = (0.80, 0.78, 0.76)
            i = (y * size + x) * 4
            px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]; px[i + 3] = 1.0
    img.pixels = px
    img.pack()
    return img


def make_eye_material(name, iris_rgb):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.12
    tex_img = make_eye_texture_image(f'{name}_tex', iris_rgb)
    tex_node = nt.nodes.new('ShaderNodeTexImage')
    tex_node.image = tex_img
    nt.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


mat_l = make_eye_material(f'{char_name}_Eyeball_L', iris_rgb)
mat_r = make_eye_material(f'{char_name}_Eyeball_R', iris_rgb)


def make_eyeball(name, center, radius, bone_name, material, look_dir):
    bm = bmesh.new()
    # Blender's default UV sphere parametrization: default poles are +Z/-Z,
    # and the default generated UV wraps u around the equator, v from pole
    # (v=0 at -Z pole) to pole (v=1 at +Z pole). The iris/pupil texture we
    # baked is centered in the square image, so we want the sphere's +Z
    # pole (v=1, the single point where u is degenerate... actually we want
    # a point where a *circular* iris pattern maps cleanly) -- the cleanest
    # mapping for "iris facing one direction" on a UV sphere is to use the
    # default sphere UV where the center of the image lands at the middle
    # latitude band (v=0.5) as a band around the equator, which is WRONG
    # for a lookng-forward iris. Instead we explicitly re-generate UVs below
    # using a planar (sphere-front) projection, which guarantees the
    # texture's center ends up exactly at the pole we orient to be "forward".
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=radius)
    # Recompute UVs via a simple forward-pole-centered projection so the
    # baked iris texture's center lands exactly on the +Z pole (which we
    # will orient to point along look_dir).
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co.normalized()
            # stereographic-ish projection from -Z pole: map +Z pole -> (0.5,0.5)
            # u,v in [0,1] with distance from center proportional to angle from +Z pole
            theta = math.acos(max(-1.0, min(1.0, co.z)))  # 0 at +Z pole, pi at -Z pole
            phi = math.atan2(co.y, co.x)
            r_uv = theta / math.pi  # 0 at +Z pole, 1 at -Z pole
            u = 0.5 + r_uv * math.cos(phi) * 0.5
            v = 0.5 + r_uv * math.sin(phi) * 0.5
            loop[uv_layer].uv = (u, v)

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    # smooth shading so the low segment-count sphere doesn't look faceted
    for poly in me.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    obj.location = center
    # rotate so the sphere's +Z pole (texture center / pupil) points along look_dir
    target = mathutils.Vector(look_dir).normalized()
    pole_axis = mathutils.Vector((0, 0, 1))
    rot_quat = pole_axis.rotation_difference(target)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = rot_quat
    me.materials.append(material)
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(range(len(me.vertices)), 1.0, 'REPLACE')
    obj.parent = arm_obj
    mod = obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm_obj
    return obj


# Forward direction: cross(right, up) where right = eye_l - eye_r (world),
# up = head_end - head (world). Verified via render in earlier iteration
# that this points toward the face front (matches game.js's "+Z forward"
# convention after glTF Y-up <-> Blender Z-up conversion).
head_bone = bones.get('head')
head_end_bone = bones.get('head_end')
head_pos = mat_world @ head_bone.head_local
head_end_pos = mat_world @ head_end_bone.head_local if head_end_bone else None

right_vec = (eye_l_pos - eye_r_pos).normalized()
up_vec = (head_end_pos - head_pos).normalized() if head_end_pos else mathutils.Vector((0, 0, 1))
forward_vec = right_vec.cross(up_vec).normalized()
report['right_vec'] = list(right_vec)
report['up_vec'] = list(up_vec)
report['forward_vec'] = list(forward_vec)

# Place eyeball center near the eye bone position, nudged along +forward by
# a calibrated fraction of its radius so it reads as embedded-but-visible
# in the existing socket dip. A negative INSET_FRAC pushes the eyeball
# OUTWARD (toward camera); the right magnitude is character-specific
# (calibrated per-character via tools/blender/validate_eyeballs.py scanning
# to hit the ~55-60% exposed-fraction target: claudia -0.3, carla -0.45,
# eric -0.95).
inset = radius * INSET_FRAC
center_l = eye_l_pos - forward_vec * inset
center_r = eye_r_pos - forward_vec * inset

obj_l = make_eyeball(f'{char_name}_eyeball_L', center_l, radius, 'eye_l', mat_l, forward_vec)
obj_r = make_eyeball(f'{char_name}_eyeball_R', center_r, radius, 'eye_r', mat_r, forward_vec)

# --- export ---
# export_yup=True is the glTF-standard setting, verified via round-trip test
# (tools/blender/test_roundtrip_axis.py) to reproduce identical local bone
# translations to the source file.
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_yup=True)

with open(out_glb + '.report.json', 'w') as f:
    json.dump(report, f, indent=2)

print("DONE_ADD_EYEBALLS", out_glb)
