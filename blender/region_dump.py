"""Dump the weight ownership of specific body regions, so the balloon can be
read as a table instead of guessed from a render.

For each region box, print the average weight per bone over the vertices inside
it. A healthy jacket sleeve is dominated by upperarm/lowerarm at every height; a
jacket hem that spans torso->sleeve is dominated by hip/spine inboard and by
upperarm outboard, with a GRADIENT between them. If the gradient is inverted --
hem owned by arm, sleeve owned by torso -- that is a data defect, and it is why
lifting the arm deflates the sleeve while inflating the hem.

    blender --background --python region_dump.py -- <glb>
"""

import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)
ARM = ("shoulder", "upperarm", "lowerarm", "hand")


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]

    acc = {}
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            if p.x < 0.03:          # left side only; the balloon is on the left
                continue
            ax = abs(p.x)
            if p.z > 1.02:
                zone = "z>1.02 (upper chest/shoulder)"
            elif p.z > 0.90:
                zone = "z 0.90-1.02 (jacket body)"
            elif p.z > 0.78:
                zone = "z 0.78-0.90 (hem top)"
            elif p.z > 0.66:
                zone = "z 0.66-0.78 (hem bottom)"
            else:
                zone = "z<0.66 (below hem)"
            if ax > 0.30:
                col = "x>0.30 (far out)"
            elif ax > 0.22:
                col = "x 0.22-0.30 (sleeve outer)"
            elif ax > 0.14:
                col = "x 0.14-0.22 (sleeve inner)"
            else:
                col = "x<0.14 (torso column)"
            key = (zone, col)
            e = acc.setdefault(key, {"n": 0, "w": {}})
            e["n"] += 1
            for g in v.groups:
                if g.weight > 1e-3:
                    nm = gidx.get(g.group, "?")
                    grp = nm.split("_")[0]
                    e["w"][grp] = e["w"].get(grp, 0.0) + g.weight

    print("region averages (left side), share of weight per bone family")
    print("%-34s %-24s %6s  %s"
          % ("z zone", "x column", "n", "arm% / leg% / torso%"))
    for (zone, col) in sorted(acc):
        e = acc[(zone, col)]
        w = e["w"]
        tot = sum(w.values())
        if tot <= 0:
            continue
        armw = sum(v for k, v in w.items() if k in ARM)
        legw = sum(v for k, v in w.items()
                   if k in ("upperleg", "lowerleg", "foot"))
        torso = tot - armw - legw
        top = sorted(((v, k) for k, v in w.items()), reverse=True)[:3]
        print("%-34s %-24s %6d  %5.1f %5.1f %5.1f   %s"
              % (zone, col, e["n"], 100 * armw / tot, 100 * legw / tot,
                 100 * torso / tot,
                 "  ".join("%s:%.2f" % (k, v / e["n"]) for v, k in top)))


main()