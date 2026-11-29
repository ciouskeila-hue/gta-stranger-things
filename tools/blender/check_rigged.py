# tools/blender/check_rigged.py — 检查已经绑好骨架的 glb：T 姿 + 举手 90 度（看撕裂）渲染，量身高
#   blender -b --factory-startup --python tools/blender/check_rigged.py -- <in.glb> <shot_prefix> [height_ref]
import bpy, sys, math, os
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]
src, pre = a[0], a[1]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = max(meshes, key=lambda o: len(o.data.vertices))
if len(meshes) > 1: bpy.ops.object.join()
me = bpy.context.view_layer.objects.active
bpy.context.view_layer.update()
pts = [me.matrix_world @ v.co for v in me.data.vertices]
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
print('CR height', round(hi.z - lo.z, 3), 'bbox', tuple(round(x, 3) for x in lo), tuple(round(x, 3) for x in hi), 'verts', len(pts))
pre_ = 'mixamorig:'
AW = arm.matrix_world
for n in ('Hips', 'Head', 'LeftFoot', 'LeftHand'):
    b = arm.data.bones.get(pre_ + n)
    if b: print('CR bone', n, tuple(round(c, 3) for c in AW @ b.head_local))
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
sc.render.resolution_x = 560; sc.render.resolution_y = 700; sc.render.image_settings.file_format = 'JPEG'
w = bpy.data.worlds.new('w'); sc.world = w; w.color = (0.3, 0.3, 0.33)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = (hi.z - lo.z) * 1.2
ctr = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2))
def shoot(name, dirv):
    cam.location = ctr + dirv.normalized() * (hi.z - lo.z) * 3
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{pre}_{name}.jpg'; bpy.ops.render.render(write_still=True)
FR, SD = Vector((0, -1, 0)), Vector((1, 0, 0))
shoot('rest_front', FR); shoot('rest_side', SD)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='POSE')
pb = arm.pose.bones
def rotw(n, axis_w, deg):
    b = pb.get(pre_ + n)
    if not b: print('CR missing', n); return
    bpy.context.view_layer.update()
    Mw = AW @ b.matrix; loc = Mw.to_translation()
    b.matrix = AW.inverted() @ (Matrix.Translation(loc) @ Matrix.Rotation(math.radians(deg), 4, axis_w) @ Matrix.Translation(-loc) @ Mw)
    bpy.context.view_layer.update()
rotw('LeftArm', Vector((0, 1, 0)), -85); rotw('RightArm', Vector((0, 1, 0)), 85)
rotw('LeftForeArm', Vector((1, 0, 0)), 10)
rotw('LeftUpLeg', Vector((1, 0, 0)), 60); rotw('LeftLeg', Vector((1, 0, 0)), -85)
rotw('Head', Vector((0, 0, 1)), 30)
shoot('pose_front', FR); shoot('pose_q34', FR + SD * 0.9)
# 举手挥手：检查有没有被拉伸很夸张的面（和 commit message 里说的撕裂测试一个做法）
bpy.ops.object.mode_set(mode='OBJECT')
me2 = me.copy(); me2.data = me.data.copy(); sc.collection.objects.link(me2)
dg = bpy.context.evaluated_depsgraph_get(); ev = me2.evaluated_get(dg)
import bmesh
bm0 = bmesh.new(); bm0.from_mesh(me.data)
bm1 = bmesh.new(); bm1.from_object(ev, dg)
areas0 = [f.calc_area() for f in bm0.faces]; areas1 = [f.calc_area() for f in bm1.faces]
bad = sum(1 for a0, a1 in zip(areas0, areas1) if a0 > 1e-8 and a1 / a0 > 2.0)
print('CR stretched faces (>2x area) at this pose:', bad, '/', len(areas0))
print('CR DONE')
