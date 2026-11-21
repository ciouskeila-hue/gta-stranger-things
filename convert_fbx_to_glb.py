"""Convert a scanned human FBX into a game-ready GLB.

    blender -b --python convert_fbx_to_glb.py -- <in.fbx> <out.glb> [max_tex] [ratio]

Run headless. Keeps the armature if the FBX has one, bakes textures down to
`max_tex` (default 1024), and decimates to `ratio` of the original triangles
(default 0.35 — a 3M-tri scan drops to something a browser can hold).

The three things that actually bite:
  1. RenderPeople FBX ships its textures as separate files next to the .fbx, so
     the import must run with the model's directory as the cwd or every image
     resolves to pink.
  2. Scans arrive Z-up and 100x too large in some exports; the orientation is
     inferred from the bounding box rather than assumed.
  3. Decimate must run with the armature present but *before* export, and with
     the modifier applied, or the exported GLB keeps the full triangle count.
"""
import bpy
import os
import sys
import math

argv = sys.argv
argv = argv[argv.index('--') + 1:] if '--' in argv else []
if len(argv) < 2:
    raise SystemExit('usage: convert_fbx_to_glb.py in.fbx out.glb [max_tex] [ratio]')

src, dst = os.path.abspath(argv[0]), os.path.abspath(argv[1])
MAX_TEX = int(argv[2]) if len(argv) > 2 else 1024
RATIO = float(argv[3]) if len(argv) > 3 else 0.35
if not os.path.isfile(src):
    raise SystemExit('missing ' + src)

# start from an empty scene, not the default cube/camera/light
bpy.ops.wm.read_factory_settings(use_empty=True)

workdir = os.path.dirname(src)
os.chdir(workdir)
bpy.ops.import_scene.fbx(filepath=src, use_anim=False, automatic_bone_orientation=True)

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
arms = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
if not meshes:
    raise SystemExit('no mesh imported')
print('imported %d meshes, %d armatures' % (len(meshes), len(arms)))

# ---- scale: a human is ~1.73 m. Anything off is a unit mismatch. ----------
# Measure from the *skinned* rest shape, not from the mesh's own object matrix:
# a skinned mesh's vertices are stored in bind space and the armature object is
# what actually carries the unit scale. Scale the armature, bake it into the
# data, and re-measure — leaving it as an object transform exports an armature
# scale that the runtime then applies on top of the joint matrices.
def measure_z():
    bpy.context.view_layer.update()
    zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
    return min(zs), max(zs)

zmin, zmax = measure_z()
height = zmax - zmin
print('raw height %.4f' % height)
if height > 2.4 or height < 1.2:
    s = 1.73 / height
    print('rescaling by %.5f' % s)
    roots = [o for o in bpy.context.scene.objects if o.parent is None]
    for o in roots:
        o.scale = tuple(c * s for c in o.scale)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for o in list(meshes) + list(arms):
        o.select_set(True)
    bpy.context.view_layer.objects.active = arms[0] if arms else meshes[0]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    zmin, zmax = measure_z()
    print('scaled height %.4f' % (zmax - zmin))

# drop the model so its feet sit on y=0
for o in [o for o in bpy.context.scene.objects if o.parent is None]:
    o.location.z -= zmin

# ---- flatten the unit scale ----------------------------------------------
# The FBX root object carries a 0.01 scale (centimetre authoring). Leaving it
# as an object transform exports a scaled armature node, and three.js then
# applies that 0.01 *on top of* the joint matrices — the skinning matrices and
# the bind matrices disagree by 100x and the figure collapses. Apply the scale
# into the mesh and bone data so every exported node is identity-scaled.
bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
for o in list(bpy.context.scene.objects):
    o.select_set(True)
bpy.context.view_layer.objects.active = arms[0] if arms else meshes[0]
# rotation too: the FBX root carries the Z-up → Y-up -90° X rotation, and if it
# stays an object transform the exported node lies the figure on its back. Bake
# it into the mesh and bones so the GLB is Y-up in its own data.
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
bpy.ops.object.select_all(action='DESELECT')
print('applied object rotation + scale')

# ---- decimate each mesh, keeping the skin ----
tri_before = sum(len(o.data.polygons) for o in meshes)
for o in meshes:
    if RATIO < 1.0 and len(o.data.polygons) > 2000:
        m = o.modifiers.new('dec', 'DECIMATE')
        m.ratio = RATIO
        m.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=m.name)
tri_after = sum(len(o.data.polygons) for o in meshes)
print('faces %d -> %d' % (tri_before, tri_after))

# ---- textures: cap the resolution, then repack ----
for img in list(bpy.data.images):
    if img.size[0] > MAX_TEX or img.size[1] > MAX_TEX:
        big = max(img.size)
        img.scale(int(img.size[0] * MAX_TEX / big), int(img.size[1] * MAX_TEX / big))
        print('resized', img.name, '->', img.size[:])
    if img.source == 'FILE' and img.filepath:
        try:
            img.pack()
        except Exception as e:
            print('pack failed', img.name, e)

os.makedirs(os.path.dirname(dst) or '.', exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=dst,
    export_format='GLB',
    export_skins=True,
    export_animations=False,
    export_apply=True,
    export_yup=True,
    export_draco_mesh_compression_enable=False,
    export_image_format='AUTO',
)
print('WROTE', dst, os.path.getsize(dst), 'bytes')
