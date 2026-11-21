"""Weld first, THEN list the connected islands. islands_detail.py ran on the raw
file and saw 1080 islands, which is an artefact of split vertices at every UV and
normal seam and tells you nothing. After remove_doubles(0.0005) the same mesh is
5505 verts in ~14 islands, and an island there is a garment piece: sleeve, body,
trouser leg, shoe. A garment piece belongs to exactly one bone chain, which makes
the assignment a table lookup instead of a distance guess.

For each island: vertex count, bounds, and the weight families it originally
carried -- plus the fraction of its vertices whose ORIGINAL dominant bone is a
leg bone while the island sits above the hip, which is the signature of the
defect that makes the arm un-liftable.

    blender --background --python islands_weld.py -- <glb>
"""

import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)
LEG = ("upperleg", "lowerleg", "foot", "toe")


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]

    for ob in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0005)
        bpy.ops.object.mode_set(mode="OBJECT")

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
        print("=" * 100)
        print("%s  welded verts=%d  islands=%d" % (ob.name, n, len(comps)))
        print("%6s %-30s %-34s %s"
              % ("verts", "bounds x / y / z", "orig families", "legdom above hip"))
        for root, idxs in sorted(comps.items(), key=lambda kv: -len(kv[1])):
            xs = [world[i].x for i in idxs]
            ys = [world[i].y for i in idxs]
            zs = [world[i].z for i in idxs]
            fam = {}
            legabove = 0
            for i in idxs:
                dom, dw = "?", -1.0
                for g in me.vertices[i].groups:
                    if g.weight > dw:
                        dom, dw = gidx.get(g.group, "?"), g.weight
                if dom.split("_")[0] in LEG and world[i].z > 0.62:
                    legabove += 1
                for g in me.vertices[i].groups:
                    if g.weight > 1e-3:
                        k = gidx.get(g.group, "?").split("_")[0]
                        fam[k] = fam.get(k, 0.0) + g.weight
            tot = sum(fam.values()) or 1.0
            top = sorted(fam.items(), key=lambda kv: -kv[1])[:4]
            print("%6d x[%+.3f,%+.3f] y[%+.3f,%+.3f] z[%.3f,%.3f]  %-30s %4d (%3.0f%%)"
                  % (len(idxs), min(xs), max(xs), min(ys), max(ys),
                     min(zs), max(zs),
                     " ".join("%s:%.0f%%" % (k, 100 * v / tot) for k, v in top),
                     legabove, 100.0 * legabove / len(idxs)))


main()