"""bake_materials.py -- bake procedural Blender materials into glTF-safe images.

    blender --background --python bake_materials.py -- <renders_dir> <out_dir> [options]

Why this exists
---------------
The interior rooms are generated with procedural node graphs. glTF cannot carry
procedural nodes, so the glTF exporter silently drops them: `export_rooms.py`
had to replace the floor's TEX_CHECKER with its mean colour, which is why every
room in Godot had a flat grey floor where the Blender reference shows tiling.

This script never modifies the .blend on disk. In memory, per room, it:
  1. gives the objects that need it a UV layer (skipped when one exists),
  2. bakes the Base Color (Cycles DIFFUSE, colour pass only) into an image,
  3. swaps the procedural graph for an Image Texture driven by that UV,
  4. exports the GLB with exactly the arguments export_rooms.py used.

Measured facts this relies on (tools/blend_extract/audit_procedural.py,
dump_all_rooms.py, measure_floor.py, verify_floor_uv.py)
-------------------------------------------------------
* In all 9 rooms exactly ONE material has a procedural Base Color: `floor`,
  driven by TEX_CHECKER through Mapping(scale 2.381) on Object coordinates.
  Everything else keeps a constant Base Color, which glTF already carries as
  baseColorFactor -- baking those would be wasted VRAM. So one image per room.
* The checker period is 1/2.381 = 0.420 m, and the reference hero render shows
  the same period, so the bake is checked against a computed number, not a look.
* Every mesh object has exactly one material slot, so a per-object bake cannot
  collide two materials inside one UV space. That is why baking happens BEFORE
  the join: afterwards the room is one object with 26 slots in one UV space.
* The floor is a single flat plane (2275 faces, 401 m2 of a 30.24 x 18.48 m
  extent), so smart-project is the wrong choice for it: unwrapping 30 m into
  0..1 stretches the checker unevenly. A planar projection normalised per axis
  keeps the checker square in world space -- verified to 0.2%
  (28.52 measured px/cell vs 28.44 predicted).
* The other materials' TEX_NOISE reaches ONLY the Normal input, via a Bump node
  (strength 0.04-0.1, distance 0.01 m). It contributes almost nothing at the
  reference camera -- measured by removing the link at 512 spp on the hero's
  flattest wall patch, where the difference is under 0.5% -- so `--normal`
  exists but is OFF by default. See the note under Options.
* The mottling visible on walls in *_hero.png is NOT the noise material. It is
  Cycles sampling noise: rendering the same wall at 24 vs 512 spp moves it, and
  cutting every Normal link leaves the image unchanged. Godot therefore cannot
  and should not reproduce it, and neither can a baked map.

Options
-------
  --rooms A,B          only process these room tags (default: all)
  --floor-size N       bake resolution for checker-driven materials (default 2048)
  --object-size N      bake resolution for any other baked material (default 1024)
  --tex-dir PATH       where the intermediate PNGs go. Default: a temp dir
                       OUTSIDE the Godot project, because a PNG inside the
                       project gets imported as a second copy of the texture.
  --normal             also bake Bump -> Normal maps. Measured not worth it for
                       these rooms: the noise features are 4-26 mm against a
                       wall of 939 m2, so a 4096 px bake still yields a normal
                       map whose R/G range is 121..134/255, and putting it in
                       Godot changed 0.065% of pixels. The mottling visible in
                       the hero render is Cycles sampling noise (it survives
                       neither more samples nor the bump link being cut), so a
                       baked map cannot reproduce it either way.
  --normal-size N      resolution for --normal (default 2048)
  --only A,B           only bake these object names (for a cheap experiment)
"""

import json
import os
import sys
import tempfile
import time

import bpy

from mathutils import Vector


PROC = {"TEX_CHECKER", "TEX_NOISE", "TEX_VORONOI", "TEX_BRICK", "TEX_WAVE",
        "TEX_GRADIENT", "TEX_MAGIC", "TEX_SKY", "TEX_MUSGRAVE",
        "TEX_WHITE_NOISE", "TEX_GABOR"}

# A face counts as part of a single flat plane when its normal is this close to
# the dominant axis. The floor always passes; a cabinet never does.
PLANAR_DOT = 0.90

DEFAULT_TEX_DIR = os.path.join(tempfile.gettempdir(), "interior_bake_tex")


# --------------------------------------------------------------------------- #
# arguments
# --------------------------------------------------------------------------- #

def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    if len(argv) < 2:
        raise SystemExit(
            "usage: blender -b -P bake_materials.py -- <renders_dir> <out_dir> "
            "[--rooms A,B] [--floor-size N] [--tex-dir PATH] [--normal]")
    opts = {
        "renders": argv[0],
        "out": argv[1],
        "rooms": None,
        "only": None,
        "floor_size": 2048,
        "object_size": 1024,
        "normal_size": 2048,
        "normal": False,
        "tex_dir": DEFAULT_TEX_DIR,
    }
    i = 2
    while i < len(argv):
        a = argv[i]
        if a == "--rooms":
            i += 1
            opts["rooms"] = [s.strip() for s in argv[i].split(",") if s.strip()]
        elif a == "--only":
            i += 1
            opts["only"] = {s.strip() for s in argv[i].split(",") if s.strip()}
        elif a == "--floor-size":
            i += 1
            opts["floor_size"] = int(argv[i])
        elif a == "--object-size":
            i += 1
            opts["object_size"] = int(argv[i])
        elif a == "--normal-size":
            i += 1
            opts["normal_size"] = int(argv[i])
        elif a == "--tex-dir":
            i += 1
            opts["tex_dir"] = argv[i]
        elif a == "--normal":
            opts["normal"] = True
        else:
            raise SystemExit("unknown option: %s" % a)
        i += 1
    return opts


# --------------------------------------------------------------------------- #
# material classification
# --------------------------------------------------------------------------- #

def principled(mat):
    for n in mat.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            return n
    return None


def upstream_nodes(node, seen=None):
    """Every node reachable backwards from `node` through input links."""
    if seen is None:
        seen = set()
    for inp in node.inputs:
        for link in inp.links:
            src = link.from_node
            if src.name in seen:
                continue
            seen.add(src.name)
            yield src
            for deeper in upstream_nodes(src, seen):
                yield deeper


def procedural_driver(sock):
    """The first procedural texture node feeding this input socket, or None."""
    if not sock.is_linked:
        return None
    src = sock.links[0].from_node
    if src.type in PROC:
        return src
    for n in upstream_nodes(src):
        if n.type in PROC:
            return n
    return None


def classify(ob):
    """What does this object need baked?

    Returns (base_node, bump_node). base_node is the procedural node driving
    Base Color, or None when the colour is a constant glTF already carries.
    bump_node is the Bump node feeding Normal, or None.
    """
    mats = [s.material for s in ob.material_slots if s.material]
    if len(mats) != 1 or not mats[0].use_nodes:
        return None, None
    bsdf = principled(mats[0])
    if bsdf is None:
        return None, None

    base_sock = bsdf.inputs.get("Base Color")
    base_node = procedural_driver(base_sock) if base_sock is not None else None

    bump_node = None
    normal_sock = bsdf.inputs.get("Normal")
    if normal_sock is not None and normal_sock.is_linked:
        src = normal_sock.links[0].from_node
        if src.type == "BUMP":
            bump_node = src

    return base_node, bump_node


# --------------------------------------------------------------------------- #
# UVs
# --------------------------------------------------------------------------- #

def _override(objs, active=None):
    active = active or objs[0]
    return bpy.context.temp_override(
        active_object=active,
        object=active,
        selected_objects=list(objs),
        selected_editable_objects=list(objs),
    )


def dominant_axis(ob):
    """The axis every face normal agrees on, or None if the object is not flat.

    Area-weighted so a few tiny slivers cannot outvote the real surfaces.
    """
    rot = ob.matrix_world.to_3x3()
    sums = [0.0, 0.0, 0.0]
    for poly in ob.data.polygons:
        n = (rot @ poly.normal).normalized()
        for ax in range(3):
            sums[ax] += n[ax] * poly.area
    best = max(range(3), key=lambda a: abs(sums[a]))
    if sums[best] == 0.0:
        return None
    for poly in ob.data.polygons:
        n = (rot @ poly.normal).normalized()
        if abs(n[best]) < PLANAR_DOT:
            return None
    return best


def planar_uv(ob):
    """Project a flat object onto its dominant plane, normalised to 0..1.

    A 30 m x 19 m floor squeezed into 0..1 by smart-project would give the two
    axes different texel densities and visibly rectangular checker cells. The
    two in-plane world axes are mapped independently here, which keeps the
    bake's texel density proportional to the object's real extent.

    Returns True when the object was flat enough to take this path.
    """
    axis = dominant_axis(ob)
    if axis is None:
        return False
    u_i, v_i = [(1, 2), (0, 2), (0, 1)][axis]
    mw = ob.matrix_world
    pts = [mw @ v.co for v in ob.data.vertices]
    us = [p[u_i] for p in pts]
    vs = [p[v_i] for p in pts]
    u0, u1 = min(us), max(us)
    v0, v1 = min(vs), max(vs)
    du = (u1 - u0) or 1.0
    dv = (v1 - v0) or 1.0

    layer = ob.data.uv_layers.get("UVMap") or ob.data.uv_layers.new(name="UVMap")
    ob.data.uv_layers.active = layer
    flat = [0.0] * (len(layer.data) * 2)
    for li, loop in enumerate(ob.data.loops):
        p = mw @ ob.data.vertices[loop.vertex_index].co
        flat[li * 2] = (p[u_i] - u0) / du
        flat[li * 2 + 1] = (p[v_i] - v0) / dv
    layer.data.foreach_set("uv", flat)
    ob.data.update()
    return True


def smart_uv(ob):
    """Smart-project anything that is not a single flat plane."""
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o is ob)
    with _override([ob]):
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=1.15192, island_margin=0.02,
                                 area_weight=0.0, correct_aspect=True,
                                 scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
    ob.data.uv_layers.active = ob.data.uv_layers[0]
    return True


def ensure_uv(ob):
    """Give `ob` a UV layer. Returns 'existing', 'planar' or 'smart'."""
    if ob.data.uv_layers and len(ob.data.uv_layers[0].data) == len(ob.data.loops):
        ob.data.uv_layers.active = ob.data.uv_layers[0]
        return "existing"
    if planar_uv(ob):
        return "planar"
    smart_uv(ob)
    return "smart"


# --------------------------------------------------------------------------- #
# baking
# --------------------------------------------------------------------------- #

def setup_cycles(scene):
    """Cycles with a colour-only bake: deterministic, and no light needed.

    With direct and indirect passes off the result is the shader's own albedo,
    so a single sample is exact rather than an approximation. That is what keeps
    a 2048 px bake of a 30 m floor in the tens of seconds on CPU.
    """
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    bake = scene.render.bake
    bake.use_pass_direct = False
    bake.use_pass_indirect = False
    bake.use_pass_color = True
    bake.use_selected_to_active = False
    bake.margin = 8
    bake.use_clear = True
    return bake


def bake_image_for_object(ob, mat, size, kind, tex_dir, tag, scene):
    """Bake `mat` on `ob` into a fresh image; return (image, texture node)."""
    # A readable name that is still unique per object and per pass.
    img_name = "%s_%s_%s" % (tag, mat.name.replace(".", "_"), kind)
    img = bpy.data.images.get(img_name)
    if img is not None:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(img_name, width=size, height=size, alpha=False)
    img.colorspace_settings.name = "sRGB" if kind == "base" else "Non-Color"

    nt = mat.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.name = tex.label = "__bake_%s" % kind
    tex.image = img
    tex.select = True
    nt.nodes.active = tex

    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o is ob)

    with _override([ob]):
        if kind == "base":
            bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"},
                                use_clear=True, margin=8)
        else:
            bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT",
                                use_clear=True, margin=8)

    # A PNG on disk makes a wrong bake inspectable without launching Godot.
    # It is packed into the GLB by the exporter, so this file is scaffolding.
    path = os.path.join(tex_dir, img_name + ".png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img, tex


def relink_to_image(mat, tex_node):
    """Drive Base Color from the baked image, leaving every other socket alone."""
    nt = mat.node_tree
    bsdf = principled(mat)
    sock = bsdf.inputs["Base Color"]
    for link in list(sock.links):
        nt.links.remove(link)
    uv = next((n for n in nt.nodes if n.type == "UVMAP"), None)
    if uv is None:
        uv = nt.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "UVMap"
    nt.links.new(tex_node.outputs["Color"], sock)
    nt.links.new(uv.outputs["UV"], tex_node.inputs["Vector"])


def relink_normal(mat, tex_node):
    nt = mat.node_tree
    bsdf = principled(mat)
    sock = bsdf.inputs["Normal"]
    for link in list(sock.links):
        nt.links.remove(link)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.uv_map = "UVMap"
    nt.links.new(tex_node.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], sock)


# --------------------------------------------------------------------------- #
# scene handling -- mirrors export_rooms.py so the output is comparable
# --------------------------------------------------------------------------- #

def clear_non_geometry():
    doomed = [ob for ob in bpy.data.objects if ob.type != "MESH"]
    for ob in doomed:
        bpy.data.objects.remove(ob, do_unlink=True)
    return len(doomed)


def _join_override(ob, all_objs=None):
    sel = list(all_objs) if all_objs else [ob]
    return bpy.context.temp_override(
        active_object=ob,
        object=ob,
        selected_objects=sel,
        selected_editable_objects=sel,
    )


def join_all_meshes(room_tag):
    """Join every mesh into one object, in sorted name order (reproducible)."""
    meshes = sorted((ob for ob in bpy.data.objects if ob.type == "MESH"),
                    key=lambda ob: ob.name)
    if not meshes:
        raise RuntimeError("%s: no mesh objects" % room_tag)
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
        with _join_override(active, meshes):
            bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
    joined.name = room_tag
    if joined.data is not None:
        joined.data.name = room_tag
    return joined


def apply_modifiers_and_transform(ob):
    bpy.context.view_layer.objects.active = ob
    for mod in list(ob.modifiers):
        try:
            with _join_override(ob):
                bpy.ops.object.modifier_apply(modifier=mod.name)
        except RuntimeError as exc:
            print("  WARN could not apply %s: %s" % (mod.name, exc))
    identity = ob.matrix_world.Identity(4)
    if ob.matrix_world != identity:
        ob.data.transform(ob.matrix_world.copy())
        ob.matrix_world = identity
    ob.data.update()


# --------------------------------------------------------------------------- #
# per-room pass
# --------------------------------------------------------------------------- #

def bake_room(opts, tag):
    src = os.path.join(opts["renders"], tag + ".blend")
    dst = os.path.join(opts["out"], tag + ".glb")

    t0 = time.perf_counter()
    bpy.ops.wm.open_mainfile(filepath=src)
    dropped = clear_non_geometry()
    scene = bpy.context.scene
    setup_cycles(scene)

    meshes = sorted((ob for ob in bpy.data.objects if ob.type == "MESH"),
                    key=lambda ob: ob.name)
    todo = []
    for ob in meshes:
        if opts["only"] and ob.name not in opts["only"]:
            continue
        base_node, bump_node = classify(ob)
        if base_node is not None or (opts["normal"] and bump_node is not None):
            todo.append((ob, base_node, bump_node))

    baked = []
    for ob, base_node, bump_node in todo:
        mat = [s.material for s in ob.material_slots if s.material][0]
        # Single-user material, so relinking cannot disturb another object that
        # shares it (matters when --only pulls one instance out of a group).
        if mat.users > 1:
            mat = mat.copy()
            ob.material_slots[0].material = mat

        uv_mode = ensure_uv(ob)
        is_checker = base_node is not None and base_node.type == "TEX_CHECKER"
        size = opts["floor_size"] if is_checker else opts["object_size"]

        tb = time.perf_counter()
        if base_node is not None:
            img, tex = bake_image_for_object(ob, mat, size, "base",
                                             opts["tex_dir"], tag, scene)
            relink_to_image(mat, tex)
        if opts["normal"] and bump_node is not None:
            img_n, tex_n = bake_image_for_object(ob, mat, opts["normal_size"],
                                                 "normal", opts["tex_dir"],
                                                 tag, scene)
            relink_normal(mat, tex_n)
        took = time.perf_counter() - tb
        print("  BAKE %-24s %-14s uv=%-8s %4dpx  %.2fs" % (
            ob.name, mat.name, uv_mode, size, took))
        baked.append({"object": ob.name, "material": mat.name, "uv": uv_mode,
                      "px": size, "seconds": round(took, 2)})

    ob = join_all_meshes(tag)
    apply_modifiers_and_transform(ob)

    for other in bpy.context.view_layer.objects:
        other.select_set(other.name == ob.name)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_materials="EXPORT",
    )

    elapsed = time.perf_counter() - t0
    print("OK %-22s baked=%2d verts=%6d mats=%2d %7.1f KB  %.1fs" % (
        tag, len(baked), len(ob.data.vertices), len(ob.data.materials),
        os.path.getsize(dst) / 1024.0, elapsed))
    return {
        "tag": tag,
        "ok": True,
        "seconds": round(elapsed, 2),
        "baked": baked,
        "verts": len(ob.data.vertices),
        "materials": len(ob.data.materials),
        "bytes": os.path.getsize(dst),
        "dropped_non_mesh": dropped,
    }


def main():
    opts = parse_args()
    os.makedirs(opts["out"], exist_ok=True)
    os.makedirs(opts["tex_dir"], exist_ok=True)

    tags = sorted(n[:-len(".blend")] for n in os.listdir(opts["renders"])
                  if n.endswith(".blend"))
    if opts["rooms"]:
        wanted = set(opts["rooms"])
        tags = [t for t in tags if t in wanted]
    if not tags:
        raise SystemExit("no rooms matched")

    results, failures = [], []
    for tag in tags:
        try:
            results.append(bake_room(opts, tag))
        except Exception as exc:                       # noqa: BLE001
            import traceback
            traceback.print_exc()
            failures.append({"tag": tag, "error": str(exc)})
            print("FAIL %-22s %s" % (tag, exc))

    stamp = "_".join(tags) if len(tags) <= 3 else "all"
    report_path = os.path.join(opts["out"], "bake_report_%s.json" % stamp)
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump({"rooms": results, "failures": failures}, f, indent=1)

    total = sum(r["seconds"] for r in results)
    print("\n%d ok, %d failed, %.1fs total   (report: %s)" % (
        len(results), len(failures), total, report_path))
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
