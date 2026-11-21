"""Dump every material node graph in full, plus object/UV facts.

    blender --background <file.blend> --python dump_nodes.py

Written to decide what a bake script has to reproduce: which procedural node
drives Base Color, through what chain, and what its scale/inputs are.
"""
import bpy

print("=== FILE", bpy.data.filepath)

PROC = {"TEX_CHECKER", "TEX_NOISE", "TEX_VORONOI", "TEX_BRICK", "TEX_WAVE",
        "TEX_GRADIENT", "TEX_MAGIC", "TEX_SKY", "TEX_MUSGRAVE",
        "TEX_WHITE_NOISE", "TEX_GABOR"}

for m in bpy.data.materials:
    print("\n--- material:", m.name, "use_nodes=", m.use_nodes)
    if not m.use_nodes or not m.node_tree:
        continue
    for n in m.node_tree.nodes:
        extra = ""
        if n.type in PROC:
            vals = []
            for inp in n.inputs:
                if inp.type == "VECTOR":
                    continue
                if inp.is_linked:
                    vals.append("%s<-link" % inp.name)
                else:
                    dv = inp.default_value
                    try:
                        vals.append("%s=%s" % (inp.name, [round(x, 3) for x in dv]))
                    except TypeError:
                        vals.append("%s=%s" % (inp.name, round(dv, 3)))
            extra = " " + ", ".join(vals)
        if n.type == "BSDF_PRINCIPLED":
            bc = n.inputs["Base Color"]
            extra = " baseColor=%s linked=%s" % (
                None if bc.is_linked else [round(x, 3) for x in bc.default_value],
                bc.is_linked)
        print("   node %-22s type=%-18s%s" % (n.name, n.type, extra))
    for lk in m.node_tree.links:
        print("   link %s.%s -> %s.%s" % (lk.from_node.name, lk.from_socket.name,
                                          lk.to_node.name, lk.to_socket.name))

print("\n=== objects")
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
print("mesh objects:", len(meshes))
by_mat = {}
for o in meshes:
    keys = tuple(s.material.name if s.material else None for s in o.material_slots)
    by_mat.setdefault(keys, []).append(o.name)
for k, names in sorted(by_mat.items(), key=lambda kv: -len(kv[1])):
    print("  slots=%-28s count=%3d  e.g. %s" % (k, len(names), names[:4]))
print("no UV:", sum(1 for o in meshes if not o.data.uv_layers))

# per material: what objects use it, and their world-space extents
print("\n=== material -> object extents")
for m in bpy.data.materials:
    users = [o for o in meshes if any(s.material is m for s in o.material_slots)]
    if not users:
        continue
    xs, ys, zs = [], [], []
    for o in users:
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            xs.append(p.x); ys.append(p.y); zs.append(p.z)
    print("  %-16s objs=%3d  x[%.2f..%.2f] y[%.2f..%.2f] z[%.2f..%.2f]" % (
        m.name, len(users), min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)))