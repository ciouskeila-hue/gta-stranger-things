"""
export_rooms.py - turn the saved interior .blend scenes into GLB assets for
the Godot project.

    blender --background --python export_rooms.py -- <renders_dir> <out_dir>

Per room:
  * open the .blend
  * drop everything that is not geometry (cameras, lights, empties)
  * select all remaining meshes and JOIN them into a single object
  * apply modifiers (the 6 mm bevel on counters/tables/shelves)
  * apply object transforms, so the mesh is in room space
  * export one GLB, and print the object count and world bounding box

Idempotent: the source .blend files are only ever opened, never saved, and the
output .glb is overwritten in place. The join order is sorted by name so the
output is reproducible.
"""

import json
import os
import sys

import bpy  # noqa: F401  (only importable inside Blender)
from mathutils import Vector


# Object types we keep. MESH only: cameras/lights/empties must not reach Godot.
KEEP_TYPES = {"MESH"}


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else argv[1:]
    if len(argv) < 2:
        raise SystemExit("usage: blender -b -P export_rooms.py -- <renders_dir> <out_dir>")
    return argv[0], argv[1]


def room_tags(renders_dir):
    """Every <Location>_<Room>.blend, ignoring Blender's .blend1 backups."""
    tags = []
    for name in sorted(os.listdir(renders_dir)):
        if name.endswith(".blend"):
            tags.append(name[:-len(".blend")])
    return tags


def clear_non_geometry():
    """Delete cameras, lights, empties -- anything that is not a mesh."""
    doomed = [ob for ob in bpy.data.objects if ob.type not in KEEP_TYPES]
    for ob in doomed:
        bpy.data.objects.remove(ob, do_unlink=True)
    return len(doomed)


def _override(ob, all_objs=None):
    """Context override so the operators work in --background (no UI area).

    `all_objs` matters: bpy.ops.object.join() joins whatever is in
    context.selected_editable_objects, so overriding with only the active
    object silently exports a single mesh instead of the whole room.
    """
    sel = list(all_objs) if all_objs else [ob]
    return bpy.context.temp_override(
        active_object=ob,
        object=ob,
        selected_objects=sel,
        selected_editable_objects=sel,
    )


def join_all_meshes(room_tag):
    """Join every mesh object into one, in deterministic name order."""
    meshes = sorted((ob for ob in bpy.data.objects if ob.type == "MESH"),
                    key=lambda ob: ob.name)
    if not meshes:
        raise RuntimeError("%s: no mesh objects" % room_tag)

    # Collections are irrelevant after the join; keep one so the result is
    # linked somewhere the exporter can see.
    scene_collection = bpy.context.scene.collection
    for ob in meshes:
        if not ob.users_collection:
            scene_collection.objects.link(ob)

    active = meshes[0]
    names = {m.name for m in meshes}
    for ob in bpy.context.view_layer.objects:
        ob.select_set(ob.name in names)
    bpy.context.view_layer.objects.active = active

    joined = active
    if len(meshes) > 1:
        with _override(active, meshes):
            bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active

    joined.name = room_tag
    if joined.data is not None:
        joined.data.name = room_tag
    return joined


def apply_modifiers_and_transform(ob):
    """Bake the BEVEL modifiers and the object transform into the mesh.

    Modifier application needs an operator (and therefore a context override in
    background mode); the transform is baked arithmetically, which is
    deterministic and needs no UI context at all.
    """
    bpy.context.view_layer.objects.active = ob
    for mod in list(ob.modifiers):
        try:
            with _override(ob):
                bpy.ops.object.modifier_apply(modifier=mod.name)
        except RuntimeError as exc:
            print("  WARN could not apply %s: %s" % (mod.name, exc))

    matrix = ob.matrix_world.copy()
    if matrix != ob.matrix_world.Identity(4):
        ob.data.transform(matrix)
        ob.matrix_world = ob.matrix_world.Identity(4)
    ob.data.update()


def _constant_colour(node):
    """Average colour of a procedural node, or None if it is not constant.

    glTF has no representation for procedural textures. When Base Color is
    driven by one, the exporter does not error -- it silently writes the glTF
    default (white), which turned every floor into a blown-out white plane.
    The floor in these rooms is a Checker Texture of two lifted albedo tones,
    so its average is exactly the right flat stand-in.
    """
    if node.type == "TEX_CHECKER":
        c1 = node.inputs["Color1"].default_value
        c2 = node.inputs["Color2"].default_value
        # A checker is half and half, so the mean is the flat equivalent.
        return tuple((c1[i] + c2[i]) * 0.5 for i in range(4))
    return None


def flatten_procedural_base_colour():
    """Replace unexportable Base Color links with a constant of the same colour."""
    fixes = []
    for mat in bpy.data.materials:
        if not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type != "BSDF_PRINCIPLED":
                continue
            sock = node.inputs.get("Base Color")
            if sock is None or not sock.is_linked:
                continue
            src = sock.links[0].from_node
            const = _constant_colour(src)
            if const is None:
                # Leave it; the exporter's own fallback is no worse than a guess.
                fixes.append((mat.name, src.type, "kept-link"))
                continue
            mat.node_tree.links.remove(sock.links[0])
            sock.default_value = const
            fixes.append((mat.name, src.type,
                          "baked %s" % ([round(c, 4) for c in const[:3]],)))
            break
    return fixes


def world_bounds(ob):
    """Min/max corners of the object's mesh in room (world) space."""
    if not ob.data.vertices:
        return None
    mw = ob.matrix_world
    pts = [mw @ v.co for v in ob.data.vertices]
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    return (Vector((min(xs), min(ys), min(zs))),
            Vector((max(xs), max(ys), max(zs))))


def export_room(blend_path, out_path, room_tag):
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    dropped = clear_non_geometry()
    colour_fixes = flatten_procedural_base_colour()
    ob = join_all_meshes(room_tag)
    apply_modifiers_and_transform(ob)
    bounds = world_bounds(ob)
    for name, src, action in colour_fixes:
        print("  colour %-14s <- %-12s %s" % (name, src, action))

    # use_selection=True: only the joined room object goes to Godot, so a stray
    # object cannot leak in. export_apply is a belt-and-braces second pass.
    for other in bpy.context.view_layer.objects:
        other.select_set(other.name == ob.name)
    bpy.context.view_layer.objects.active = ob

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_materials="EXPORT",
    )

    lo, hi = bounds if bounds else (Vector((0, 0, 0)), Vector((0, 0, 0)))
    return {
        "tag": room_tag,
        "dropped_non_mesh": dropped,
        "verts": len(ob.data.vertices),
        "polys": len(ob.data.polygons),
        "materials": len(ob.data.materials),
        "bytes": os.path.getsize(out_path),
        # Blender space (Z up): this is the room footprint in metres.
        "bounds_min": [round(v, 4) for v in lo],
        "bounds_max": [round(v, 4) for v in hi],
        "size": [round(hi.x - lo.x, 4), round(hi.y - lo.y, 4),
                 round(hi.z - lo.z, 4)],
    }


def main():
    renders_dir, out_dir = parse_args()
    os.makedirs(out_dir, exist_ok=True)

    results = []
    failures = []
    for tag in room_tags(renders_dir):
        src = os.path.join(renders_dir, tag + ".blend")
        dst = os.path.join(out_dir, tag + ".glb")
        try:
            stat = export_room(src, dst, tag)
            results.append(stat)
            print("OK   %-22s verts=%6d polys=%6d mats=%2d %7.1f KB "
                  "(dropped %d non-mesh)" % (
                      tag, stat["verts"], stat["polys"], stat["materials"],
                      stat["bytes"] / 1024.0, stat["dropped_non_mesh"]))
            print("     bounds min=(%.2f, %.2f, %.2f) max=(%.2f, %.2f, %.2f)"
                  "  size=%.2f x %.2f x %.2f m" % tuple(
                      stat["bounds_min"] + stat["bounds_max"] + stat["size"]))
        except Exception as exc:                      # noqa: BLE001
            failures.append((tag, str(exc)))
            print("FAIL %-22s %s" % (tag, exc))
            import traceback
            traceback.print_exc()

    summary = {
        "rooms": results,
        "failures": [{"tag": t, "error": e} for t, e in failures],
    }
    with open(os.path.join(out_dir, "export_rooms_report.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=1)

    print("\n%d ok, %d failed" % (len(results), len(failures)))
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    main()