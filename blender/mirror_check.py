"""Is the mesh mirror-symmetric about x=0? If it is, then one side's weights can
be copied onto the other, which is the strongest possible repair: it uses the
author's own good side instead of inventing a field.

Measured asymmetry in the shipped weights (region_dump.py):
    left sleeve island   x up to +0.225   spine 27%  upperarm 21%
    right sleeve island  x down  to -0.242 upperarm 41%  lowerarm 14%
The right sleeve follows the arm; the left does not, and the left side is the one
that balloons.

Prints, for a sample of left-side vertices, the distance to the nearest mirrored
right-side vertex. A median under 1 mm means the mesh is mirrored and the weight
copy is safe.

    blender --background --python mirror_check.py -- <glb>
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
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]

    for ob in meshes:
        world = [ob.matrix_world @ v.co for v in ob.data.vertices]
        lo = Vector((min(p[i] for p in world) for i in range(3)))
        hi = Vector((max(p[i] for p in world) for i in range(3)))
        print("%s  verts=%d  x[%.4f,%.4f]  cx=%.5f"
              % (ob.name, len(world), lo.x, hi.x, (lo.x + hi.x) * 0.5))

        # bucket right vertices by rounded position for a mirror lookup
        cell = 0.004
        grid = {}
        for p in world:
            if p.x < 0.0:
                k = (round(p.x / cell), round(p.y / cell), round(p.z / cell))
                grid.setdefault(k, []).append(p)

        dists = []
        misses = 0
        tested = 0
        for p in world:
            if p.x <= 0.0:
                continue
            tested += 1
            m = Vector((-p.x, p.y, p.z))
            k = (round(m.x / cell), round(m.y / cell), round(m.z / cell))
            best = 1e9
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for dz in (-1, 0, 1):
                        for q in grid.get((k[0] + dx, k[1] + dy, k[2] + dz), []):
                            d = (q - m).length
                            if d < best:
                                best = d
            if best > 0.02:
                misses += 1
            else:
                dists.append(best)
        if tested:
            dists.sort()
            med = dists[len(dists) // 2] if dists else float("nan")
            p90 = dists[int(len(dists) * 0.90)] if dists else float("nan")
            print("  left verts tested %d   mirrored match <=20mm: %d (%.1f%%)"
                  % (tested, len(dists), 100.0 * len(dists) / tested))
            print("  mirror distance median=%.5f m  p90=%.5f m"
                  % (med, p90))

        # y extent, to see whether the model faces -y (needed for a pure x flip)
        print("  y[%.4f,%.4f]  z[%.4f,%.4f]"
              % (lo.y, hi.y, lo.z, hi.z))


main()