"""Which materials in which rooms actually need a baked Base Color?

Answer this before running 9 rooms: only materials whose Base Color socket is
LINKED to something need a bake. A constant Base Color is already carried
correctly by glTF's baseColorFactor, so baking it would be wasted work and
wasted VRAM.

    blender --background --python audit_procedural.py
"""
import os

import bpy

RENDERS = r"C:\Users\pc\gta-web\web\renders"

summary = {}
for name in sorted(os.listdir(RENDERS)):
    if not name.endswith(".blend"):
        continue
    bpy.ops.wm.open_mainfile(filepath=os.path.join(RENDERS, name))
    tag = name[:-len(".blend")]
    need = []
    linked_other = []
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes
                     if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        sock = bsdf.inputs.get("Base Color")
        if sock is None or not sock.is_linked:
            continue
        src = sock.links[0].from_node
        objs = [o.name for o in bpy.data.objects if o.type == "MESH"
                and any(s.material is mat for s in o.material_slots)]
        entry = (mat.name, src.type, len(objs), objs[:3])
        if src.type in ("TEX_CHECKER", "TEX_NOISE", "TEX_VORONOI", "TEX_WAVE",
                        "TEX_BRICK", "TEX_GRADIENT", "TEX_MUSGRAVE"):
            need.append(entry)
        else:
            linked_other.append(entry)
    summary[tag] = (need, linked_other)
    print("%-24s procedural base: %d   other linked base: %d   %s" % (
        tag, len(need), len(linked_other),
        [e[0] + "->" + e[1] for e in need + linked_other]))

print("\n=== detail")
for tag, (need, other) in summary.items():
    for name, typ, n, sample in need + other:
        print("  %-24s %-14s <- %-14s objects=%d %s" % (tag, name, typ, n, sample))

print("\nrooms needing a bake:", sum(1 for v in summary.values() if v[0] or v[1]))
print("materials needing a bake:", sum(len(a) + len(b) for a, b in summary.values()))