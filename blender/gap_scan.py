"""Is the arm a separate limb, or is it fused to the jacket?

A rigged character has a gap between the inner arm surface and the flank. A
sculpt with the hands in the pockets, or a one-piece AI-generated statue, has
none: the sleeve merges into the coat, so there is no arm to skin separately and
no weight field in the world can lift it.

Test: cut a horizontal slice at height z. Project every vertex in the slice onto
the x axis. Print the sorted |x| values and the largest gap in them, on the left
side only. A real arm shows a clear empty band between torso and sleeve (gap of
3-6 cm). A fused sculpt shows one continuous run of values.

Run at several heights so the answer is not one unlucky slice.

    blender --background --python gap_scan.py -- <glb>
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
    print(glb)

    for z0 in (0.86, 0.90, 0.94, 0.98, 1.02, 1.06, 1.10):
        band = 0.012
        sel = sorted(p.x for p in pts if z0 <= p.z < z0 + band and p.x > 0.0)
        if len(sel) < 10:
            print("z=%.2f  too few (%d)" % (z0, len(sel)))
            continue
        gaps = [(sel[i + 1] - sel[i], sel[i], sel[i + 1])
                for i in range(len(sel) - 1)]
        gaps.sort(reverse=True)
        top = gaps[:3]
        print("z=%.2f n=%3d  |x| %.3f..%.3f   gaps: %s"
              % (z0, len(sel), sel[0], sel[-1],
                 "  ".join("[%.3f-%.3f]=%.3f" % (a, b, g)
                           for g, a, b in top)))


main()