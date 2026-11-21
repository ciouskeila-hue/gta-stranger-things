"""Build + export + render ONLY house_motel_row, out of gen_houses.py.

Run:
  blender.exe --background --python blender/motel_build.py
Renders to godot/shots/models_fix/motel_34.png and motel_front.png.
"""
import os
import sys
import math

BL = r"C:\Users\pc\gta-web\blender"
sys.path.insert(0, BL)
sys.path.insert(0, os.path.join(BL, r"toolchain"))

import bpy
from mathutils import Vector

# gen_houses.py runs main() at import, so load it as a module-less exec of
# everything above the main() call.
src = open(os.path.join(BL, "gen_houses.py"), "r", encoding="utf-8").read()
cut = src.index("\ndef main():")
ns = {"__name__": "gen_houses_motel"}
exec(compile(src[:cut], "gen_houses.py", "exec"), ns)

bpy.ops.wm.read_factory_settings(use_empty=True)
ns["_MATS"].clear()

m = ns["build_motel"]()

# Raw (pre-recentre) bounds per material, to find anything that steps outside
# the intended -15..15 / -4.50..4.50 envelope before the recentring hides it.
for k in m.order:
    vs = m.verts[k]
    xs = [v[0] for v in vs]
    ys = [v[1] for v in vs]
    if min(xs) < -15.0 or max(xs) > 15.0 or min(ys) < -4.5 or max(ys) > 4.5:
        print("  RAW OUT  %-12s x %9.4f..%9.4f  y %9.4f..%9.4f"
              % (k, min(xs), max(xs), min(ys), max(ys)))
        for v in vs:
            if v[1] > 4.5 or v[1] < -4.5:
                print("      vert (%.4f, %.4f, %.4f)" % v)

ob = m.build()

me = ob.data
me.calc_loop_triangles()
mn = [1e9] * 3
mx = [-1e9] * 3
for v in me.vertices:
    for i in range(3):
        mn[i] = min(mn[i], v.co[i])
        mx[i] = max(mx[i], v.co[i])
tris = len(me.loop_triangles)
print("=" * 78)
print("MODEL      : house_motel_row")
print("VERTS      : %d   TRIS: %d" % (len(me.vertices), tris))
print("BBOX_MIN   : x=%.4f y=%.4f z=%.4f" % tuple(mn))
print("BBOX_MAX   : x=%.4f y=%.4f z=%.4f" % tuple(mx))
print("BBOX_SIZE  : %.3f x %.3f x %.3f"
      % (mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]))
print("MATERIALS  :", ", ".join(x.name for x in me.materials))

# Which material bucket is setting each extreme?  A 0.09 m overshoot is easy
# to miss in a total; naming the culprit is not.
import collections
ext = collections.defaultdict(lambda: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9])
for poly in me.polygons:
    k = me.materials[poly.material_index].name
    for vid in poly.vertices:
        co = me.vertices[vid].co
        e = ext[k]
        for i in range(3):
            e[i] = min(e[i], co[i])
            e[3 + i] = max(e[3 + i], co[i])
for k, e in sorted(ext.items(), key=lambda kv: kv[1][0]):
    print("  %-18s x %8.3f..%8.3f  y %8.3f..%8.3f  z %6.3f..%6.3f"
          % (k, e[0], e[3], e[1], e[4], e[2], e[5]))
for k, e in sorted(ext.items(), key=lambda kv: -kv[1][3]):
    if e[3] > 15.0 or e[0] < -15.0 or e[4] > 4.5 or e[1] < -4.5:
        print("  OVERSHOOT by %-18s x %+.3f..%+.3f  y %+.3f..%+.3f"
              % (k, e[0] + 15, e[3] - 15, e[1] + 4.5, e[4] - 4.5))

# --- export ---------------------------------------------------------------
OUT = r"C:\Users\pc\gta-web\godot\assets\buildings"
path = os.path.join(OUT, "house_motel_row.glb")
bpy.ops.object.select_all(action='DESELECT')
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.export_scene.gltf(filepath=path, export_format='GLB',
                          use_selection=True, export_apply=True,
                          export_yup=True, export_materials='EXPORT',
                          export_cameras=False, export_lights=False)
print("EXPORTED   :", path, os.path.getsize(path), "bytes")

# --- render ---------------------------------------------------------------
SHOTS = r"C:\Users\pc\gta-web\godot\shots\models_fix"
os.makedirs(SHOTS, exist_ok=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 48
sc.cycles.use_denoising = True
sc.render.resolution_x = 1400
sc.render.resolution_y = 780
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.film_transparent = False

world = bpy.data.worlds.new("W")
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.52, 0.66, 0.86, 1.0)
bg.inputs['Strength'].default_value = 1.1

# ground card
gm = bpy.data.meshes.new("ground")
gw, gh = 40.0, 22.0
gm.from_pydata([(-gw, -gh, -0.002), (gw, -gh, -0.002),
                (gw, gh, -0.002), (-gw, gh, -0.002)], [], [(0, 1, 2, 3)])
gm.update()
go = bpy.data.objects.new("ground", gm)
gmat = bpy.data.materials.new("Ground")
gmat.use_nodes = True
gmat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = \
    (0.20, 0.24, 0.15, 1.0)
gm.materials.append(gmat)
sc.collection.objects.link(go)

sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", 'SUN'))
sun.data.energy = 3.8
sun.data.angle = math.radians(3.0)
sun.rotation_euler = (math.radians(56), 0.0, math.radians(-34))
sc.collection.objects.link(sun)

cam_d = bpy.data.cameras.new("cam")
cam_d.lens = 46
cam = bpy.data.objects.new("cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam

ctr = Vector(((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2))
rad = max(Vector(mx).length, Vector(mn).length)

# A long row needs a long lens and a slightly raised eye to read as a volume;
# a wide lens from close in only shows the front plane again.
views = {
    "motel_34": (Vector((0.62, -0.78, 0.30)).normalized(), 2.45, 46.0),
    # A 30 m row is 3.3x wider than it is tall; at this lens the frame has to
    # back off far enough that both end walls and the apron stay inside it.
    "motel_front": (Vector((0.00, -1.00, 0.16)).normalized(), 3.70, 52.0),
}
import os as _os
if _os.environ.get("MOTEL_DETAIL") == "1":
    views = {
        "motel_detail": (Vector((0.45, -0.86, 0.13)).normalized(), 0.78, 50.0),
    }

for name, (d, dist, lens) in views.items():
    cam_d.lens = lens
    cam.location = ctr + d * (rad * dist)
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(SHOTS, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("RENDER     :", sc.render.filepath)