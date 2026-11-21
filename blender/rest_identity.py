"""Does the ARMATURE's rest pose reproduce the MESH's rest positions?

Mike reported a 48 mm edge gap at ZERO degrees of arm rotation, while the other
three rigs reported exactly 0.0. A rotation of zero cannot open a gap, so on
mike the armature pose and the mesh rest are not the same pose — every number
measured on him was then a property of that mismatch rather than of the asset.

    blender --background --python rest_identity.py -- <src.glb>
"""

import sys

import bpy


def deformed(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    m = ev.to_mesh()
    out = [ev.matrix_world @ v.co for v in m.vertices]
    ev.to_mesh_clear()
    return out


def main():
    src = sys.argv[sys.argv.index("--") + 1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    worst = 0.0
    worst_i = -1
    total = 0
    over = 0
    for ob in meshes:
        raw = [ob.matrix_world @ v.co for v in ob.data.vertices]
        ev = deformed(ob)
        for i in range(min(len(raw), len(ev))):
            d = (ev[i] - raw[i]).length
            total += 1
            if d > 0.001:
                over += 1
            if d > worst:
                worst = d
                worst_i = i
                wpos = raw[i]
    print("%s: verts=%d  over 1mm: %d (%.1f%%)  worst=%.4f m at %s" % (
        src.split("\\")[-1], total, over, 100.0 * over / max(total, 1), worst,
        str(wpos) if worst_i >= 0 else "-"))

    # Any bone whose pose rotation is not identity at import means the glTF
    # authored an animated rest, which Godot and Blender may interpret differently.
    nz = []
    for b in arm.pose.bones:
        q = b.rotation_quaternion
        ang = abs(q.angle)
        if ang > 0.001:
            nz.append((b.name, ang * 57.2958))
    nz.sort(key=lambda t: -t[1])
    print("  non-identity pose rotations at import: %d" % len(nz))
    for nm, ang in nz[:10]:
        print("    %-24s %6.1f deg" % (nm, ang))
    print("  armature scale=%s  loc=%s" % (str(arm.scale), str(arm.location)))


main()