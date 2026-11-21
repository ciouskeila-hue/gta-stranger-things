"""Measure a Tripo character after correcting its facing and scale.

Tripo's FBX faces +X here, so the model is rotated -90 degrees about Z to face
-Y (Blender front, which glTF export turns into +Z — the direction game.js's
atan2(vx,vz) calls "forward"). After that X is left-right, Y is depth, Z is up,
feet at z=0, and every number below is directly usable by the rigger.
"""
import bpy, sys, os, math
from mathutils import Vector, Matrix

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
src = os.path.abspath(args[0])
TARGET_H = float(args[1]) if len(args) > 1 else 1.45

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
sc = bpy.context.scene
body = max([o for o in sc.objects if o.type == "MESH"], key=lambda o: len(o.data.vertices))
me = body.data

# bake object transform, then rotate to face -Y
M = body.matrix_world @ Matrix.Rotation(math.radians(-90), 4, "Z")
ws = [M @ v.co for v in me.vertices]
minz = min(w.z for w in ws); maxz = max(w.z for w in ws)
s = TARGET_H / (maxz - minz)
for v in me.vertices:
    v.co = (M @ v.co) * s
body.matrix_world.identity()
me.update()

ws = [v.co for v in me.vertices]
minz = min(w.z for w in ws)
minx = min(w.x for w in ws); maxx = max(w.x for w in ws)
miny = min(w.y for w in ws); maxy = max(w.y for w in ws)
cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
for v in me.vertices:
    v.co.x -= cx; v.co.y -= cy; v.co.z -= minz
me.update()

ws = [v.co for v in me.vertices]
H = max(w.z for w in ws)
print("HEIGHT %.3f  WIDTH(x) %.3f  DEPTH(y) %.3f" % (H,
      max(w.x for w in ws) - min(w.x for w in ws),
      max(w.y for w in ws) - min(w.y for w in ws)))

N = 40
print("\n z/H   count   x-min   x-max   xw     y-min   y-max   yd")
for i in range(N):
    z0, z1 = H * i / N, H * (i + 1) / N
    sel = [v.co for v in me.vertices if z0 <= v.co.z < z1]
    if not sel:
        continue
    xs = [p.x for p in sel]; ys = [p.y for p in sel]
    print("%.3f  %5d  %7.3f %7.3f  %6.3f  %6.3f %6.3f %6.3f" % (
        i / N, len(sel), min(xs), max(xs), max(xs) - min(xs),
        min(ys), max(ys), max(ys) - min(ys)))

# where the legs separate: median gap in the X histogram of the lower body
print("\nleg split search:")
for frac in (0.06, 0.10, 0.14, 0.18, 0.22, 0.26, 0.30):
    z = H * frac
    xs = sorted(v.co.x for v in me.vertices if z - 0.01 <= v.co.z < z + 0.01)
    if len(xs) < 6:
        continue
    gaps = [(xs[i + 1] - xs[i], i) for i in range(len(xs) - 1)]
    g, i = max(gaps)
    print("  z=%.3f  gap %.3f at x=%.3f  n=%d" % (z, g, xs[i], len(xs)))