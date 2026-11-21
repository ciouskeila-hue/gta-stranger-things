"""Which EDGES tear, and where are they on the body?

The percentile table says mike's sleeve opens a 48 mm gap at 10 degrees of
forward arm swing while the 99th percentile is still 2.2 mm. That is not a
sleeve deforming, that is a handful of isolated vertices. This prints the worst
edges with their REST coordinates and their vertex groups so the offender can be
named instead of averaged away.

    blender --background --python tear_where.py -- <src.glb> <deg> <fwd|abd>
"""

import math
import sys

import bpy
from mathutils import Quaternion


def deformed(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    m = ev.to_mesh()
    out = [ev.matrix_world @ v.co for v in m.vertices]
    ev.to_mesh_clear()
    return out


def main():
    argv = sys.argv
    sep = argv.index("--")
    src = argv[sep + 1]
    deg = float(argv[sep + 2])
    axis_name = argv[sep + 3]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    # Flatten to a single world-space vertex list with an owner index per vertex.
    coords = []
    owner = []
    groups = []
    for oi, ob in enumerate(meshes):
        gdx = {g.index: g.name for g in ob.vertex_groups}
        base = len(coords)
        for v in ob.data.vertices:
            coords.append(ob.matrix_world @ v.co)
            owner.append(oi)
            groups.append(sorted(((gdx.get(g.group, "?"), g.weight)
                                  for g in v.groups if g.weight > 1e-3),
                                 key=lambda t: -t[1]))
    # Offsets per mesh so edges index the flat list.
    base_of = []
    acc = 0
    for ob in meshes:
        base_of.append(acc)
        acc += len(ob.data.vertices)

    edges = []
    for oi, ob in enumerate(meshes):
        for e in ob.data.edges:
            a = base_of[oi] + e.vertices[0]
            b = base_of[oi] + e.vertices[1]
            edges.append((a, b, (coords[a] - coords[b]).length))

    before = [c.copy() for c in coords]

    pb = arm.pose.bones["upperarm_r"]
    pb.rotation_mode = "QUATERNION"
    rest = pb.rotation_quaternion.copy()
    axis = (1.0, 0.0, 0.0) if axis_name == "fwd" else (0.0, 1.0, 0.0)
    sign = -1.0 if axis_name == "fwd" else 1.0
    pb.rotation_quaternion = rest @ Quaternion(axis, math.radians(sign * deg))
    bpy.context.view_layer.update()

    pos = []
    for ob in meshes:
        pos.extend(deformed(ob))

    rows = []
    for a, b, rl in edges:
        gap = (pos[a] - pos[b]).length - rl
        rows.append((gap * 1000.0, a, b, rl * 1000.0))
    rows.sort(reverse=True)

    print("=== %s  upperarm_r %s %.0f deg  edges=%d" % (
        src.split("\\")[-1], axis_name, deg, len(edges)))
    for gap, a, b, rl in rows[:12]:
        print("  gap=%7.1fmm  rest=%5.1fmm  A(%6.3f %6.3f %6.3f) %s  |  B(%6.3f %6.3f %6.3f) %s" % (
            gap, rl,
            coords[a].x, coords[a].y, coords[a].z,
            ",".join("%s:%.2f" % (n, w) for n, w in groups[a][:2]),
            coords[b].x, coords[b].y, coords[b].z,
            ",".join("%s:%.2f" % (n, w) for n, w in groups[b][:2])))

    # How many edges exceed each threshold, and which bones dominate them.
    for lim in (5, 10, 20, 40, 80):
        hit = [r for r in rows if r[0] > lim]
        tally = {}
        for _g, a, b, _rl in hit:
            for nm, _w in groups[a][:1] + groups[b][:1]:
                tally[nm] = tally.get(nm, 0) + 1
        top = sorted(tally.items(), key=lambda t: -t[1])[:6]
        print("  >%3dmm: %4d edges  %s" % (
            lim, len(hit), " ".join("%s=%d" % t for t in top)))


main()