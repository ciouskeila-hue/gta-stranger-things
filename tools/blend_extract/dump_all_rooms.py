"""Dump all 9 rooms' material graphs in one Blender session.

    blender --background --python dump_all_rooms.py

For each room: every material's Base Color driver, every MAPPING node's
scale/location/rotation, every BUMP node's strength/distance, and the
Principled inputs that glTF actually carries (roughness/metallic/emission).
"""
import os
import bpy

RENDERS = r"C:\Users\pc\gta-web\web\renders"

PROC = {"TEX_CHECKER", "TEX_NOISE", "TEX_VORONOI", "TEX_BRICK", "TEX_WAVE",
        "TEX_GRADIENT", "TEX_MAGIC", "TEX_SKY", "TEX_MUSGRAVE",
        "TEX_WHITE_NOISE", "TEX_GABOR"}


def fmt(v):
    try:
        return "[" + ", ".join("%.4f" % x for x in v) + "]"
    except TypeError:
        return "%.4f" % v


def dump_room(path):
    bpy.ops.wm.open_mainfile(filepath=path)
    print("\n############ ROOM", os.path.basename(path))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    print("meshes=%d noUV=%d" % (len(meshes), sum(1 for o in meshes if not o.data.uv_layers)))

    for m in sorted(bpy.data.materials, key=lambda x: x.name):
        if not m.use_nodes or not m.node_tree:
            print("  %-16s NO-NODES" % m.name)
            continue
        has_proc = any(n.type in PROC for n in m.node_tree.nodes)
        bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            print("  %-16s NO-PRINCIPLED" % m.name)
            continue
        bc = bsdf.inputs["Base Color"]
        base = "PROC:" + bc.links[0].from_node.type if bc.is_linked else fmt(bc.default_value)
        extras = []
        for key in ("Roughness", "Metallic", "Emission Strength"):
            s = bsdf.inputs.get(key)
            if s is not None:
                extras.append("%s=%s" % (key, "link:" + s.links[0].from_node.type
                                         if s.is_linked else fmt(s.default_value)))
        print("  %-16s proc=%-5s base=%-24s %s" % (m.name, has_proc, base, " ".join(extras)))

        if has_proc:
            for n in m.node_tree.nodes:
                if n.type == "MAPPING":
                    print("      MAPPING %-10s loc=%s rot=%s scale=%s" % (
                        n.name,
                        fmt(n.inputs["Location"].default_value),
                        fmt(n.inputs["Rotation"].default_value),
                        fmt(n.inputs["Scale"].default_value)))
                if n.type == "BUMP":
                    print("      BUMP    %-10s strength=%.3f distance=%.3f" % (
                        n.name, n.inputs["Strength"].default_value,
                        n.inputs["Distance"].default_value))
                if n.type in PROC:
                    vals = []
                    for inp in n.inputs:
                        if inp.type == "VECTOR":
                            continue
                        if inp.is_linked:
                            vals.append("%s<-%s" % (inp.name, inp.links[0].from_node.type))
                        else:
                            vals.append("%s=%s" % (inp.name, fmt(inp.default_value)))
                    print("      %-16s %-14s %s" % (n.type, n.name, ", ".join(vals)))
                if n.type == "TEX_COORD":
                    print("      TEXCOORD %-14s" % n.name)


for name in sorted(os.listdir(RENDERS)):
    if name.endswith(".blend"):
        dump_room(os.path.join(RENDERS, name))
print("\nDONE")
