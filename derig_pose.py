"""Find where the arms actually sit in the Tripo mesh.

Pockets hide the arms from silhouette analysis, so this slices the mesh at
several heights and prints the X histogram, which shows the arm blobs as
separate clusters from the torso core.
"""
import bpy, sys, os, math
from mathutils import Matrix

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
src = os.path.abspath(args[0])

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
sc = bpy.context.scene
body = max([o for o in sc.objects if o.type == "MESH"], key=lambda o: len(o.data.vertices))
me = body.data

M = body.matrix_world @ Matrix.Rotation(math.radians(-90), 4, "Z")
ws = [M @ v.co for v in me.vertices]
minz = min(w.z for w in ws); maxz = max(w.z for w in ws)
s = 1.45 / (maxz - minz)
pts = [((M @ v.co) * s).copy() for v in me.vertices]
H = max(p.z for p in pts) - min(p.z for p in pts)
minz2 = min(p.z for p in pts)
minx = min(p.x for p in pts); maxx = max(p.x for p in pts)
print("H %.3f  x %.3f..%.3f  (centre %.3f)" % (H, minx, maxx, (minx + maxx) / 2))

def hist(zc, half=0.012, bins=24):
    sel = [p for p in pts if abs(p.z - zc) < half]
    if not sel:
        return None
    xs = [p.x for p in sel]
    lo, hi = min(xs), max(xs)
    step = (hi - lo) / bins or 1
    counts = [0] * bins
    for x in xs:
        counts[min(bins - 1, int((x - lo) / step))] += 1
    return lo, hi, counts

for frac in (0.35, 0.45, 0.55, 0.62, 0.68, 0.74, 0.80):
    z = minz2 + H * frac
    r = hist(z)
    if not r:
        continue
    lo, hi, counts = r
    print("\nz=%.3f (%.2fH)  x %.3f..%.3f" % (z, frac, lo, hi))
    print("  " + "".join("#" if c > 8 else ("+" if c > 3 else ("." if c else " ")) for c in counts))
    print("  counts " + ",".join(str(c) for c in counts))