"""Locate the actual arm geometry, independently of the bones.

Every weighting attempt so far assumed the arm is where the bones say it is.
trace_arm.py showed the opposite: outboard silhouette exists only from z=0.85 to
z=1.25, while lowerarm_l/hand_l hang at x=0.196 all the way down to z=0.548.
The render shows why -- the character has both hands pushed into his jacket
pockets, so the forearm runs down AND INWARD, and the bone runs straight down
into empty air.

This prints, for every vertex whose ORIGINAL dominant bone is an arm bone, its
position bucketed by z: the x and y range of the real forearm. From that the
elbow / wrist landmarks can be placed on the mesh instead of on the A-pose.

    blender --background --python arm_geom.py -- <glb>
"""

import sys

import bpy
from mathutils import Vector

SKIP_OBJECTS = ("Icosphere",)
ARM = ("shoulder", "upperarm", "lowerarm", "hand", "arm", "forearm")


def main():
    argv = sys.argv
    sep = argv.index("--")
    glb = argv[sep + 1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    meshes = [o for o in bpy.data.objects
              if o.type == "MESH" and o.name not in SKIP_OBJECTS]

    buckets = {}
    total = 0
    for ob in meshes:
        gidx = {g.index: g.name for g in ob.vertex_groups}
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            if p.x <= 0.0:
                continue
            dom, dw = None, -1.0
            for g in v.groups:
                if g.weight > dw:
                    dom, dw = gidx.get(g.group, "?"), g.weight
            if dom is None or dom.split("_")[0] not in ARM:
                continue
            total += 1
            b = max(0, int((p.z - 0.40) / 0.04))
            e = buckets.setdefault(b, {"n": 0, "x": [], "y": [], "z": [],
                                       "own": {}})
            e["n"] += 1
            e["x"].append(p.x)
            e["y"].append(p.y)
            e["z"].append(p.z)
            base = dom.split("_")[0]
            e["own"][base] = e["own"].get(base, 0) + 1

    print("%s  arm-dominant vertices on the left: %d" % (glb, total))
    print("%-13s %5s %7s %7s %7s %7s %7s  %s"
          % ("z band", "n", "xmin", "xmax", "ymin", "ymax", "zm",
             "dominant families"))
    for b in sorted(buckets):
        e = buckets[b]
        if e["n"] < 3:
            continue
        own = sorted(e["own"].items(), key=lambda kv: -kv[1])[:3]
        print("%4.2f-%4.2f   %5d %7.3f %7.3f %7.3f %7.3f %7.3f  %s"
              % (0.40 + b * 0.04, 0.40 + (b + 1) * 0.04, e["n"],
                 min(e["x"]), max(e["x"]), min(e["y"]), max(e["y"]),
                 sum(e["z"]) / e["n"],
                 " ".join("%s:%d" % kv for kv in own)))


main()