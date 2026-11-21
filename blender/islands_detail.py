"""After welding, only 14 connected islands remain. Print each one: size,
bounds, and the weight families it carries. That turns "which part is this?" into
a table, and a whole island can be assigned to one chain safely -- an island is
a garment piece, and a garment piece belongs to one body part.

    blender --background --python islands_detail.py -- <glb>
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
        me = ob.data
        n = len(me.vertices)
        gidx = {g.index: g.name for g in ob.vertex_groups}
        par = list(range(n))

        def find(x):
            while par[x] != x:
                par[x] = par[par[x]]
                x = par[x]
            return x

        for e in me.edges:
            a, b = find(e.vertices[0]), find(e.vertices[1])
            if a != b:
                par[b] = a
        comps = {}
        for i in range(n):
            comps.setdefault(find(i), []).append(i)

        world = [ob.matrix_world @ v.co for v in me.vertices]
        print("=" * 92)
        print("%s  verts=%d  islands=%d" % (ob.name, n, len(comps)))
        print("%6s %-26s %-24s %s"
              % ("verts", "bounds x / z", "weight families", "sample pos"))
        for root, idxs in sorted(comps.items(), key=lambda kv: -len(kv[1])):
            xs = [world[i].x for i in idxs]
            zs = [world[i].z for i in idxs]
            fam = {}
            for i in idxs:
                for g in me.vertices[i].groups:
                    if g.weight > 1e-3:
                        nm = gidx.get(g.group, "?").split("_")[0]
                        fam[nm] = fam.get(nm, 0.0) + g.weight
            tot = sum(fam.values()) or 1.0
            top = sorted(fam.items(), key=lambda kv: -kv[1])[:5]
            mid = sorted(idxs, key=lambda i: world[i].z)[len(idxs) // 2]
            print("%6d  x[%+.3f,%+.3f] z[%.3f,%.3f]  %-24s (%+.3f,%+.3f,%.3f)"
                  % (len(idxs), min(xs), max(xs), min(zs), max(zs),
                     "  ".join("%s:%.0f%%" % (k, 100 * v / tot)
                               for k, v in top),
                     world[mid].x, world[mid].y, world[mid].z))


main()