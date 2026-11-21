"""Is the mesh unwelded, and does welding fix the solvability problem?

THE NUMBER THAT EXPLAINS EVERY FAILED REPAIR
The mesh has 11610 vertices in 1082 disconnected islands -- 11 vertices per
island on average, with 381 islands of fewer than 5. That is the signature of a
mesh exported without vertex welding: every quad is its own island. It explains
why five weight repairs all tore, and why bone heat just failed outright ("failed
to find solution", 11614/11614 vertices left empty): heat diffusion needs shared
edges, and there are almost none.

A weight is interpolated between vertices that share a face. With no shared
edges, two adjacent corners of the same visible surface can carry different
bones and there is nothing to blend between them -- a crack opens, which is
exactly the band-aid-shaped tear in every frame.

So the topology is fixed first: merge-by-distance at a small radius, then
re-measure islands, degenerate faces, and whether bone heat can now solve.

    blender --background --python weld.py -- <src.glb> <dst.glb> <report.json> [radius]
"""

import json
import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)


def islands(me):
    n = len(me.vertices)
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
    return len({find(i) for i in range(n)})


def main():
    argv = sys.argv
    sep = argv.index("--")
    src = argv[sep + 1]
    dst = argv[sep + 2]
    rep = argv[sep + 3]
    radius = float(argv[sep + 4]) if len(argv) > sep + 4 else 1e-4

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]

    report = {"src": src, "radius": radius, "objects": []}

    for ob in meshes:
        me = ob.data
        before = {"verts": len(me.vertices), "edges": len(me.edges),
                  "polys": len(me.polygons), "islands": islands(me)}

        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=radius)
        bpy.ops.object.mode_set(mode="OBJECT")

        me = ob.data
        after = {"verts": len(me.vertices), "edges": len(me.edges),
                 "polys": len(me.polygons), "islands": islands(me)}

        # loose vertices (no face) cannot deform at all
        used = set()
        for p in me.polygons:
            used.update(p.vertices)
        after["loose_verts"] = len(me.vertices) - len(used)

        report["objects"].append({"name": ob.name, "before": before,
                                  "after": after})

    for o in list(bpy.data.objects):
        if o.name in SKIP_OBJECTS:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB",
                              export_apply=False)
    report["wrote"] = dst
    with open(rep, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)
    print(json.dumps(report, indent=1))


main()