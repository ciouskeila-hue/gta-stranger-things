"""Where is the arm, really? The skeleton and the sculpt disagree on mike.

bones_vs_mesh.py reports, on mike_real:
    lowerarm_l   vertices within 6 cm of the bone: 3
    hand_l       vertices within 6 cm of the bone: 0   (nearest 0.0721 m)

A bone with no geometry around it cannot be skinned to anything. Either the arm
is somewhere else on the body, or there is no arm. This prints, for a stack of
horizontal bands, the count / x-range / y-range of vertices OUTSIDE the torso
envelope, which traces the actual silhouette of whatever hangs beside the body.

Also prints, for each band, the mean y of the outboard vertices: a sleeve beside
the flank sits near y=0, while a hand pushed into a front pocket sits forward.

    blender --background --python trace_arm.py -- <glb>
"""

import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    pts = []
    for ob in bpy.data.objects:
        if ob.type == "MESH" and ob.name not in SKIP_OBJECTS:
            pts += [ob.matrix_world @ v.co for v in ob.data.vertices]

    zs = [p.z for p in pts]
    lo, hi = min(zs), max(zs)
    print("%s  verts=%d  z[%.3f,%.3f]" % (glb, len(pts), lo, hi))

    # torso half-width per band, from the inboard 80% of |x|
    print("%-16s %6s %7s %7s %7s %7s %7s"
          % ("z band", "n_out", "xmin", "xmax", "ymin", "ymax", "ybar"))
    band = 0.05
    z = lo
    while z < hi:
        sel = [p for p in pts if z <= p.z < z + band and p.x > 0.0]
        if len(sel) < 20:
            z += band
            continue
        axs = sorted(p.x for p in sel)
        # torso envelope = 85th percentile of all |x| at this height
        torso_x = axs[int(len(axs) * 0.85)]
        out = [p for p in sel if p.x > torso_x]
        if len(out) >= 8:
            ys = [p.y for p in out]
            print("%5.2f-%5.2f    %6d %7.3f %7.3f %7.3f %7.3f %7.3f"
                  % (z, z + band, len(out), min(p.x for p in out),
                     max(p.x for p in out), min(ys), max(ys),
                     sum(ys) / len(ys)))
        z += band

    # the arm bones, for side-by-side comparison
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm:
        print("\narm bones:")
        for nm in ("shoulder_l", "upperarm_l", "lowerarm_l", "hand_l"):
            b = arm.data.bones.get(nm)
            if b:
                print("  %-12s head(%+.3f,%+.3f,%.3f) tail(%+.3f,%+.3f,%.3f)"
                      % (nm, b.head_local.x, b.head_local.y, b.head_local.z,
                         b.tail_local.x, b.tail_local.y, b.tail_local.z))


main()