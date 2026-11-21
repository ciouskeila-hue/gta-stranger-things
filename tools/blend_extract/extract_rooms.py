"""extract_rooms.py -- read the Blender interior rooms WITHOUT Blender.

Blender is not installed on this machine, so this script parses the .blend
files directly: container blocks, SDNA struct catalogue, then mesh + material
data. It writes one .glb and one .json per room.

    python -I extract_rooms.py <renders_dir> <glb_out_dir> [<json_out_dir>]

Design notes / measured facts about the source files
----------------------------------------------------
* Header is ``BLENDER`` + ptr char + endian char + 3 version digits; these
  rooms are ``-v405``: 8-byte pointers, little endian, Blender 4.5.
* The container is UNCOMPRESSED in all 9 files (no gzip/zstd magic), so the
  block stream can be walked directly. A compressed file raises instead of
  silently producing garbage.
* BHEAD is ``code[4] int32 len, int64 old_ptr, int32 sdna_index, int32 count``.
  ``len`` is the TOTAL payload bytes (not per-element). Verified: the stream
  converges exactly on EOF for all 9 rooms.
* SDNA field layouts are regenerated from the NAME/TYPE/TLEN/STRC catalogue.
  Validation: computed struct end == TLEN for 944/957 structs and never
  exceeds it, including Object (1168), Mesh (1768), MPoly (12), MLoop (8),
  MVert (16), Material (408).
* Blender 4.5 no longer stores verts in ``Mesh.mvert``; it uses the attribute
  storage. Vertex positions live in ``Mesh.vdata`` layer named ``position``
  (3 floats/vert). Polygon topology lives in ``Mesh.poly_offset_indices``
  (npolys+1 int32) plus the ``Mesh.ldata`` layer ``.corner_vert`` (int32).
  ``Mesh.mpoly/mloop/mvert`` pointers are all NULL in these files.
* Material colours are in the node tree, not in Material.r/g/b (those stay at
  the 0.8 default once use_nodes is set). Read the Principled BSDF sockets.
* Object transforms are all identity in these scenes (the generator bakes
  rotations into vertex coordinates), but the general transform is applied
  anyway so the reader is not special-cased to the current output.

Known limitations (honest):
* Modifier stacks are ignored -- the generator puts a 6 mm BEVEL on counters,
  tables and shelves. That bevel is cosmetic; the un-beveled boxes are what
  gets exported here. export_rooms.py (the real-Blender path) applies them.
* Polygons are triangulated as fans. Every polygon the generator emits is a
  quad, so this is exact.
"""

import json
import math
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blendread import BlendError, BlendFile  # noqa: E402

# Object.type enum
OB_MESH = 1
OB_CAMERA = 11

ARCH_NAMES = {"floor", "walls", "ceiling", "skirting", "ceiling_lights"}


def read_cameras(bf):
    """The scene's own cameras, as {name: {loc, rot, lens, type}}.

    build_room.py's hero_cam is not arbitrary: it stands on the floor cell with
    the most open space around it and aims at the far wall. That makes it a
    validated, already-checked standable spawn point for each room, which is
    more useful to Godot than a position this extractor would have to invent.
    """
    d = bf.dna
    out = {}
    for _idx, _ptr, obj in bf.blocks_of(b"OB"):
        if d.int("Object", obj, 0, "type") != OB_CAMERA:
            continue
        name = d.string_at("Object", obj, 0, "id.name")
        if len(name) > 2 and name[:2] == "OB":
            name = name[2:]
        data_ptr = d.ptr_at("Object", obj, 0, "data")
        cam = bf.resolve(data_ptr)
        lens = None
        ortho = None
        cam_type = None
        if cam is not None and "Camera" in d.structs:
            cam_type = d.int("Camera", cam, 0, "type")
            if "lens" in d.structs["Camera"][2]:
                lens = d.floats("Camera", cam, 0, "lens")[0]
            if "ortho_scale" in d.structs["Camera"][2]:
                ortho = d.floats("Camera", cam, 0, "ortho_scale")[0]
        rot = d.floats("Object", obj, 0, "rot")
        loc = d.floats("Object", obj, 0, "loc")
        axes = camera_axes_godot(rot)
        out[name] = {
            "loc": [round(v, 4) for v in loc],
            "loc_godot": [round(loc[0], 4), round(loc[2], 4), round(-loc[1], 4)],
            "rot": [round(v, 4) for v in rot],
            "forward": axes["forward"],
            "up": axes["up"],
            "type": cam_type,
            "lens_mm": round(lens, 3) if lens is not None else None,
            "ortho_scale": round(ortho, 4) if ortho is not None else None,
        }
    return out


def blender_rotation_matrix(rot):
    """Blender Euler XYZ -> 3x3 matrix, R = Rz * Ry * Rx."""
    cx, sx = math.cos(rot[0]), math.sin(rot[0])
    cy, sy = math.cos(rot[1]), math.sin(rot[1])
    cz, sz = math.cos(rot[2]), math.sin(rot[2])
    return [
        [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
        [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
        [-sy, cy * sx, cy * cx],
    ]


def camera_axes_godot(rot):
    """Forward/up vectors of a Blender camera, already converted to Godot space.

    Godot's Basis.from_euler defaults to YXZ order, NOT Blender's XYZ, so
    re-deriving these in GDScript silently rotates the camera wrong. Computing
    them here and shipping plain vectors removes that trap.
    """
    m = blender_rotation_matrix(rot)

    def apply(v):
        return [sum(m[r][c] * v[c] for c in range(3)) for r in range(3)]

    def to_gltf(v):
        return [v[0], v[2], -v[1]]

    return {
        # Blender cameras look down local -Z, with local +Y up.
        "forward": [round(v, 5) for v in to_gltf(apply([0.0, 0.0, -1.0]))],
        "up": [round(v, 5) for v in to_gltf(apply([0.0, 1.0, 0.0]))],
    }


def read_lights(bf):
    """Light objects: name -> location/energy, for reproducing the lighting."""
    d = bf.dna
    out = []
    for _idx, _ptr, obj in bf.blocks_of(b"OB"):
        if d.int("Object", obj, 0, "type") not in (10,):
            continue
        name = d.string_at("Object", obj, 0, "id.name")
        if len(name) > 2 and name[:2] == "OB":
            name = name[2:]
        out.append({
            "name": name,
            "loc": [round(v, 3) for v in d.floats("Object", obj, 0, "loc")],
        })
    return out


def base_name(name):
    """'counter_top.001' -> 'counter_top'; strips the 2-char ID prefix too."""
    if len(name) > 2 and name[:2] in ("OB", "ME", "MA"):
        name = name[2:]
    return name.split(".")[0]


# ---------------------------------------------------------------------------
# mesh reading
# ---------------------------------------------------------------------------
def custom_layer(bf, mesh_payload, domain, wanted_name):
    d = bf.dna
    base = d.field("Mesh", domain)[0]
    totlayer = d.int("CustomData", mesh_payload, base, "totlayer")
    if not totlayer:
        return None
    layers_ptr = d.ptr_at("CustomData", mesh_payload, base, "layers")
    layer_block = bf.resolve(layers_ptr)
    if layer_block is None:
        return None
    stride = d.size_of("CustomDataLayer")
    for i in range(totlayer):
        b = i * stride
        if d.string_at("CustomDataLayer", layer_block, b, "name") == wanted_name:
            data_ptr = d.ptr_at("CustomDataLayer", layer_block, b, "data")
            return bf.resolve(data_ptr)
    return None


def read_mesh(bf, mesh_ptr):
    """Return (verts, polys, poly_material_indices) for one Mesh datablock."""
    d = bf.dna
    me = bf.resolve(mesh_ptr)
    if me is None:
        raise BlendError("unresolved Mesh pointer 0x%x" % mesh_ptr)
    nverts = d.int("Mesh", me, 0, "totvert")
    npolys = d.int("Mesh", me, 0, "totpoly")
    nloops = d.int("Mesh", me, 0, "totloop")
    if nverts <= 0 or npolys <= 0 or nloops <= 0:
        return [], [], []

    pos = custom_layer(bf, me, "vdata", "position")
    if pos is None or len(pos) < nverts * 12:
        raise BlendError("Mesh has no usable 'position' vertex layer")
    corner = custom_layer(bf, me, "ldata", ".corner_vert")
    if corner is None or len(corner) < nloops * 4:
        raise BlendError("Mesh has no '.corner_vert' loop layer")

    off_ptr = d.ptr_at("Mesh", me, 0, "poly_offset_indices")
    off_block = bf.resolve(off_ptr)
    if off_block is None or len(off_block) < (npolys + 1) * 4:
        raise BlendError("Mesh has no usable poly_offset_indices")

    verts = list(struct.unpack_from("<%df" % (nverts * 3), pos, 0))
    corners = struct.unpack_from("<%di" % nloops, corner, 0)
    offsets = struct.unpack_from("<%di" % (npolys + 1), off_block, 0)
    mat_nr_off = d.field("MPoly", "mat_nr")[0]
    mpoly_ptr = d.ptr_at("Mesh", me, 0, "mpoly")
    mpoly_block = bf.resolve(mpoly_ptr)
    poly_stride = d.size_of("MPoly")

    polys = []
    mats = []
    for p in range(npolys):
        s, e = offsets[p], offsets[p + 1]
        if e <= s or e > nloops:
            continue
        idx = list(corners[s:e])
        if any(v < 0 or v >= nverts for v in idx):
            continue
        polys.append(idx)
        if mpoly_block is not None and len(mpoly_block) >= (p + 1) * poly_stride:
            mats.append(struct.unpack_from("<h", mpoly_block, p * poly_stride + mat_nr_off)[0])
        else:
            mats.append(0)
    return verts, polys, mats


# ---------------------------------------------------------------------------
# materials
# ---------------------------------------------------------------------------
def socket_value(bf, sock_block):
    """Return the default value of one bNodeSocket."""
    d = bf.dna
    ptr = d.ptr_at("bNodeSocket", sock_block, 0, "default_value")
    blk = bf.resolve(ptr)
    if blk is None:
        return None
    # Blender subtypes ("NodeSocketFloatFactor", "...VectorFactor") share the
    # same default-value layout as the base type, so normalise first. Getting
    # this wrong is silent: every float socket falls back to a default.
    idname = d.string_at("bNodeSocket", sock_block, 0, "idname")
    if idname.endswith("Factor"):
        idname = idname[:-len("Factor")]
    if idname in ("NodeSocketFloatUnsigned", "NodeSocketFloatPercentage"):
        idname = "NodeSocketFloat"
    if idname == "NodeSocketColor":
        if len(blk) >= 16:
            return list(struct.unpack_from("<4f", blk, 0))
        return None
    if idname == "NodeSocketFloat":
        if len(blk) >= 8:
            return struct.unpack_from("<f", blk, 4)[0]
        return None
    if idname == "NodeSocketInt":
        if len(blk) >= 8:
            return struct.unpack_from("<i", blk, 4)[0]
        return None
    if idname == "NodeSocketVector":
        if len(blk) >= 16:
            return list(struct.unpack_from("<3f", blk, 4))
        return None
    return None


def walk_nodes(bf, tree_block):
    """Yield (idname, node_block) for every node in a bNodeTree."""
    d = bf.dna
    cur = d.ptr_at("bNodeTree", tree_block, 0, "nodes.first")
    guard = 0
    while cur and guard < 2000:
        nb = bf.resolve(cur)
        if nb is None:
            return
        yield d.string_at("bNode", nb, 0, "idname"), nb
        cur = d.ptr_at("bNode", nb, 0, "next")
        guard += 1


def walk_sockets(bf, node_block, direction):
    d = bf.dna
    cur = d.ptr_at("bNode", node_block, 0, direction + ".first")
    guard = 0
    while cur and guard < 200:
        sb = bf.resolve(cur)
        if sb is None:
            return
        yield (d.string_at("bNodeSocket", sb, 0, "name"),
               d.ptr_at("bNodeSocket", sb, 0, "link"), sb)
        cur = d.ptr_at("bNodeSocket", sb, 0, "next")
        guard += 1


def read_material(bf, mat_ptr):
    d = bf.dna
    mat = bf.resolve(mat_ptr)
    if mat is None:
        return None
    name = d.string_at("Material", mat, 0, "id.name")
    if len(name) > 2 and name[:2] == "MA":
        name = name[2:]
    info = {
        "name": name,
        "base_color": [0.8, 0.8, 0.8, 1.0],
        "roughness": d.floats("Material", mat, 0, "roughness")[0],
        "metallic": d.floats("Material", mat, 0, "metallic")[0],
        "emissive": [0.0, 0.0, 0.0],
        "emissive_strength": 0.0,
    }

    tree_ptr = d.ptr_at("Material", mat, 0, "nodetree")
    tree = bf.resolve(tree_ptr)
    if tree is None:
        return info

    principled = None
    checker = None
    for idname, nb in walk_nodes(bf, tree):
        if idname == "ShaderNodeBsdfPrincipled" and principled is None:
            principled = nb
        elif idname == "ShaderNodeTexChecker" and checker is None:
            checker = nb

    if principled is not None:
        for sock_name, link, sb in walk_sockets(bf, principled, "inputs"):
            val = socket_value(bf, sb)
            if sock_name == "Base Color":
                if link:
                    # driven by a texture: fall back to the checker pair below
                    info["base_color"] = None
                elif isinstance(val, list) and len(val) == 4:
                    info["base_color"] = val
            elif sock_name == "Roughness" and not link and isinstance(val, float):
                info["roughness"] = val
            elif sock_name == "Metallic" and not link and isinstance(val, float):
                info["metallic"] = val
            elif sock_name == "Emission Color" and not link and isinstance(val, list) and len(val) == 4:
                info["emissive"] = val[:3]
            elif sock_name == "Emission Strength" and not link and isinstance(val, float):
                info["emissive_strength"] = val

    if info["base_color"] is None:
        avg = None
        if checker is not None:
            acc = [0.0, 0.0, 0.0]
            n = 0
            for sock_name, _link, sb in walk_sockets(bf, checker, "inputs"):
                if sock_name in ("Color1", "Color2"):
                    v = socket_value(bf, sb)
                    if isinstance(v, list) and len(v) >= 3:
                        acc = [acc[i] + v[i] for i in range(3)]
                        n += 1
            if n:
                avg = [c / n for c in acc]
        if avg is None:
            avg = [info["roughness"] * 0 + 0.35] * 3
        info["base_color"] = [avg[0], avg[1], avg[2], 1.0]
    return info


def mesh_materials(bf, mesh_payload, obj_payload):
    """Material slots for an object, preferring the mesh's own slots."""
    d = bf.dna
    out = []
    for struct_name, payload in (("Mesh", mesh_payload), ("Object", obj_payload)):
        if payload is None:
            continue
        totcol = d.int(struct_name, payload, 0, "totcol")
        array_ptr = d.ptr_at(struct_name, payload, 0, "mat")
        if totcol <= 0 or not array_ptr:
            continue
        array = bf.resolve(array_ptr)
        if array is None or len(array) < totcol * 8:
            continue
        for i in range(totcol):
            ptr = struct.unpack_from("<Q", array, i * 8)[0]
            info = read_material(bf, ptr) if ptr else None
            out.append(info)
        if out:
            return out
    return out


# ---------------------------------------------------------------------------
# object transform
# ---------------------------------------------------------------------------
def object_matrix(bf, obj_payload):
    """Loc * EulerXYZ(rot) * Scale, matching Object.loc/rot/size."""
    d = bf.dna
    loc = d.floats("Object", obj_payload, 0, "loc")
    rot = d.floats("Object", obj_payload, 0, "rot")
    scl = d.floats("Object", obj_payload, 0, "size")
    if (all(abs(v) < 1e-9 for v in loc) and all(abs(v) < 1e-9 for v in rot)
            and all(abs(v - 1.0) < 1e-9 for v in scl)):
        return None
    cx, sx = math.cos(rot[0]), math.sin(rot[0])
    cy, sy = math.cos(rot[1]), math.sin(rot[1])
    cz, sz = math.cos(rot[2]), math.sin(rot[2])
    # Euler XYZ: R = Rz * Ry * Rx
    m = [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
         [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
         [-sy, cy * sx, cy * cx]]
    s = [scl[0], scl[1], scl[2]]
    return (m, s, loc)


def apply_matrix(mat, v):
    m, s, loc = mat
    x, y, z = v[0] * s[0], v[1] * s[1], v[2] * s[2]
    return (m[0][0] * x + m[0][1] * y + m[0][2] * z + loc[0],
            m[1][0] * x + m[1][1] * y + m[1][2] * z + loc[1],
            m[2][0] * x + m[2][1] * y + m[2][2] * z + loc[2])


# ---------------------------------------------------------------------------
# GLB writer
# ---------------------------------------------------------------------------
def _pad4(b, byte=0x00):
    return b + bytes([byte]) * ((-len(b)) % 4)


class GlbBuilder:
    """Accumulates flat-shaded, per-material geometry, then writes a GLB."""

    def __init__(self):
        self.bin = bytearray()
        self.buffer_views = []
        self.accessors = []
        self.materials = []
        self.material_index = {}
        self.prims = []          # material_index -> vertex/index byte offsets

    def material_slot(self, info):
        name = info["name"] if info else "default"
        if name in self.material_index:
            return self.material_index[name]
        entry = {
            "name": name,
            "doubleSided": False,
            "pbrMetallicRoughness": {
                "baseColorFactor": [float(c) for c in (info["base_color"] if info else (0.8, 0.8, 0.8, 1.0))],
                "metallicFactor": float(info["metallic"] if info else 0.0),
                "roughnessFactor": float(info["roughness"] if info else 0.7),
            },
        }
        emis = info["emissive"] if info else [0.0, 0.0, 0.0]
        strength = info["emissive_strength"] if info else 0.0
        if strength > 0.0 and any(c > 1e-6 for c in emis):
            peak = max(emis) or 1.0
            entry["emissiveFactor"] = [min(1.0, c / peak) for c in emis]
            if strength > 1.0:
                entry.setdefault("extensions", {})["KHR_materials_emissive_strength"] = {
                    "emissiveStrength": float(strength)}
        idx = len(self.materials)
        self.materials.append(entry)
        self.material_index[name] = idx
        return idx

    def add_triangle(self, slots, mat_idx, positions, normals):
        slot = slots.setdefault(mat_idx, ([], []))
        for p, n in zip(positions, normals):
            slot[0].append(p)
            slot[1].append(n)

    def build(self, mesh_name, slots):
        prims = []
        for mat_idx in sorted(slots):
            pos, nor = slots[mat_idx]
            if not pos:
                continue
            nverts = len(pos)
            pos_bytes = b"".join(struct.pack("<3f", *p) for p in pos)
            nor_bytes = b"".join(struct.pack("<3f", *n) for n in nor)
            idx_bytes = b"".join(struct.pack("<I", i) for i in range(nverts))

            pos_off = len(self.bin)
            self.bin += _pad4(pos_bytes)
            nor_off = len(self.bin)
            self.bin += _pad4(nor_bytes)
            idx_off = len(self.bin)
            self.bin += _pad4(idx_bytes)

            vpos = self._view(pos_off, len(pos_bytes), 34962)
            vnor = self._view(nor_off, len(nor_bytes), 34962)
            vidx = self._view(idx_off, len(idx_bytes), 34963)
            apos = self._accessor(vpos, len(pos_bytes), 5126, "VEC3", nverts, min(pos),
                                  max(pos), 34962)
            anor = self._accessor(vnor, len(nor_bytes), 5126, "VEC3", nverts, None, None, 34962)
            aidx = self._accessor(vidx, len(idx_bytes), 5125, "SCALAR", nverts, None, None, 34963)
            prims.append({
                "attributes": {"POSITION": apos, "NORMAL": anor},
                "indices": aidx,
                "material": mat_idx,
            })
        return prims

    def _view(self, offset, length, target):
        self.buffer_views.append({
            "buffer": 0, "byteOffset": offset, "byteLength": length, "target": target})
        return len(self.buffer_views) - 1

    def _accessor(self, view, length, ctype, atype, count, mn, mx, target):
        acc = {"bufferView": view, "componentType": ctype, "count": count, "type": atype}
        if mn is not None:
            acc["min"] = [float(v) for v in mn]
            acc["max"] = [float(v) for v in mx]
        self.accessors.append(acc)
        return len(self.accessors) - 1


def write_glb(path, builder, prims, node_name):
    while len(builder.bin) % 4:
        builder.bin += b"\x00"
    gltf = {
        "asset": {"version": "2.0", "generator": "blend_extract.extract_rooms"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": node_name}],
        "meshes": [{"name": node_name, "primitives": prims}],
        "materials": builder.materials,
        "accessors": builder.accessors,
        "bufferViews": builder.buffer_views,
        "buffers": [{"byteLength": len(builder.bin)}],
    }
    if any("extensions" in m for m in builder.materials):
        gltf["extensionsUsed"] = ["KHR_materials_emissive_strength"]
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    js = _pad4(js, 0x20)
    total = 12 + 8 + len(js) + 8 + len(builder.bin)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(builder.bin), 0x004E4942))
        f.write(builder.bin)


# ---------------------------------------------------------------------------
# per-file extraction
# ---------------------------------------------------------------------------
def to_gltf(v):
    """Blender Z-up -> glTF Y-up (the convention the Blender exporter uses)."""
    return (v[0], v[2], -v[1])


def face_normal(a, b, c):
    u = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
    w = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
    n = (u[1] * w[2] - u[2] * w[1],
         u[2] * w[0] - u[0] * w[2],
         u[0] * w[1] - u[1] * w[0])
    ln = math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2])
    if ln < 1e-12:
        return (0.0, 0.0, 1.0)
    return (n[0] / ln, n[1] / ln, n[2] / ln)


def extract_room(blend_path, node_name):
    bf = BlendFile(blend_path)
    d = bf.dna

    builder = GlbBuilder()
    slots = {}
    objects = []
    counts = {}
    total_verts = 0
    total_tris = 0
    bbox_min = [math.inf] * 3
    bbox_max = [-math.inf] * 3

    for _idx, _ptr, obj in bf.blocks_of(b"OB"):
        if d.int("Object", obj, 0, "type") != OB_MESH:
            continue
        oname = d.string_at("Object", obj, 0, "id.name")
        if len(oname) > 2 and oname[:2] == "OB":
            oname = oname[2:]
        kind = oname.split(".")[0]

        data_ptr = d.ptr_at("Object", obj, 0, "data")
        mesh = bf.resolve(data_ptr)
        if mesh is None:
            continue
        verts, polys, pmats = read_mesh(bf, data_ptr)
        if not polys:
            continue

        mats = mesh_materials(bf, mesh, obj)
        mat_ids = []
        for info in mats:
            mat_ids.append(builder.material_slot(info))
        if not mat_ids:
            mat_ids = [builder.material_slot(None)]

        transform = object_matrix(bf, obj)
        if transform is not None:
            verts = list(apply_matrix_all(transform, verts))

        # The ceiling quad is wound to face up in Blender (Cycles renders both
        # sides). Flip it so it faces down into the room and survives backface
        # culling in Godot.
        flip = (kind == "ceiling")

        obj_min = [math.inf] * 3
        obj_max = [-math.inf] * 3
        for vi in range(0, len(verts), 3):
            for k in range(3):
                obj_min[k] = min(obj_min[k], verts[vi + k])
                obj_max[k] = max(obj_max[k], verts[vi + k])

        for poly, mi in zip(polys, pmats):
            if flip:
                poly = poly[::-1]
            slot_mat = mat_ids[min(max(mi, 0), len(mat_ids) - 1)]
            a = (verts[poly[0] * 3], verts[poly[0] * 3 + 1], verts[poly[0] * 3 + 2])
            for k in range(1, len(poly) - 1):
                b = (verts[poly[k] * 3], verts[poly[k] * 3 + 1], verts[poly[k] * 3 + 2])
                c = (verts[poly[k + 1] * 3], verts[poly[k + 1] * 3 + 1],
                     verts[poly[k + 1] * 3 + 2])
                n = face_normal(a, b, c)
                builder.add_triangle(slots, slot_mat,
                                     [to_gltf(a), to_gltf(b), to_gltf(c)],
                                     [to_gltf(n), to_gltf(n), to_gltf(n)])
                total_tris += 1
                total_verts += 3

        counts[oname] = counts.get(oname, 0) + 1
        objects.append({
            "name": oname,
            "kind": kind,
            "is_architecture": kind in ARCH_NAMES,
            "center": [round((obj_min[k] + obj_max[k]) / 2.0, 4) for k in range(3)],
            "size": [round(obj_max[k] - obj_min[k], 4) for k in range(3)],
            "min": [round(v, 4) for v in obj_min],
            "max": [round(v, 4) for v in obj_max],
            "material": mats[0]["name"] if mats else None,
            "verts": len(verts) // 3,
            "polys": len(polys),
        })
        for k in range(3):
            bbox_min[k] = min(bbox_min[k], obj_min[k])
            bbox_max[k] = max(bbox_max[k], obj_max[k])

    if not objects:
        raise BlendError("%s: no mesh objects found" % blend_path)

    size = [round(bbox_max[k] - bbox_min[k], 4) for k in range(3)]
    kind_counts = {}
    for o in objects:
        if not o["is_architecture"]:
            kind_counts[o["kind"]] = kind_counts.get(o["kind"], 0) + 1

    cameras = read_cameras(bf)
    hero = cameras.get("hero_cam")

    description = {
        "location": node_name.split("_Room_")[0] if "_Room_" in node_name else node_name,
        "room": "Room_" + node_name.rsplit("_Room_", 1)[-1] if "_Room_" in node_name else "",
        "blend": os.path.basename(blend_path),
        "cameras": cameras,
        "hero_cam": hero,
        "spawn": ({"pos_blender": hero["loc"]} if hero else None),
        "lights": read_lights(bf),
        "blender_version": bf.version,
        "bounds_blender_zup": {
            "min": [round(v, 4) for v in bbox_min],
            "max": [round(v, 4) for v in bbox_max],
        },
        "size_m": {"width_x": size[0], "depth_y": size[1], "height_z": size[2]},
        "floor_y": 0.0,
        "wall_height": round(max(o["max"][2] for o in objects if o["kind"] == "walls"), 4)
        if any(o["kind"] == "walls" for o in objects) else None,
        "kinds": kind_counts,
        "objects": objects,
        "materials": builder.materials,
        "totals": {"mesh_objects": len(objects), "tris": total_tris, "verts": total_verts},
    }
    return builder, description, slots


def apply_matrix_all(mat, verts):
    out = []
    for i in range(0, len(verts), 3):
        out.extend(apply_matrix(mat, (verts[i], verts[i + 1], verts[i + 2])))
    return out


def main():
    argv = sys.argv[1:]
    if len(argv) < 2:
        print("usage: extract_rooms.py <renders_dir> <glb_out_dir> [json_out_dir]")
        return 2
    renders = argv[0]
    glb_out = argv[1]
    json_out = argv[2] if len(argv) > 2 else glb_out
    os.makedirs(glb_out, exist_ok=True)
    os.makedirs(json_out, exist_ok=True)

    blends = sorted(f for f in os.listdir(renders)
                    if f.endswith(".blend") and not f.endswith(".blend1"))
    if not blends:
        print("no .blend files in", renders)
        return 1

    failures = []
    for name in blends:
        src = os.path.join(renders, name)
        tag = name[:-len(".blend")]
        try:
            builder, desc, slots = extract_room(src, tag)
            prims = builder.build(tag, slots)
            if not prims:
                raise BlendError("no triangles after build")
            glb_path = os.path.join(glb_out, tag + ".glb")
            write_glb(glb_path, builder, prims, tag)
            json_path = os.path.join(json_out, tag + ".json")
            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(desc, f, indent=1)
            print("OK   %-28s glb=%8.1f KB json=%6.1f KB tris=%6d objs=%3d size=%.2fx%.2fx%.2f" % (
                tag, os.path.getsize(glb_path) / 1024.0, os.path.getsize(json_path) / 1024.0,
                desc["totals"]["tris"], desc["totals"]["mesh_objects"],
                desc["size_m"]["width_x"], desc["size_m"]["depth_y"], desc["size_m"]["height_z"]))
        except (BlendError, OSError, struct.error) as exc:
            failures.append((name, str(exc)))
            print("FAIL %-28s %s" % (tag, exc))

    print("\n%d ok, %d failed" % (len(blends) - len(failures), len(failures)))
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())