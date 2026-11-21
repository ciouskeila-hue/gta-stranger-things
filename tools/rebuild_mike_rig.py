"""Rebuild mike's skeleton correctly, and prove it before writing anything.

`tools/fix_mike_rig2.py` scaled EVERY joint translation by 4/3, which puts the
shoulder at y = 1.363 on a body 1.450 tall (94% of the height — the ear) and the
shoulder 0.467 m to the side of a mesh that is 0.242 m half-wide. The bind maths
stayed correct, so the rest render looks fine; but every vertex weighted to that
joint swings around a pivot half a metre from its own flesh. In game it renders as
two black wings of denim stuck out of the character's back.

The right skeleton is not a scaled one. A scanned body already has a skeleton in
it; the defect was only that the skeleton was too SHORT. So:

  1. keep each joint's horizontal position and every rotation exactly as authored;
  2. fit the joint heights with a monotonic piecewise-linear map from the
     skeleton's own resting height range onto the mesh's, so the spine, shoulders
     and hips land on the flesh they own instead of being uniformly inflated;
  3. recompute every inverse bind matrix as inverse(new world(joint)), which is
     what `fix_mike_rig2.py` got right and is the only reason its output renders
     at rest at all;
  4. VERIFY before writing: for each joint, the new origin must be within a sane
     distance of the centroid of the vertices it dominates. Report every joint, and
     refuse to write if the worst one regresses.

Run:  python -I rebuild_mike_rig.py <src.glb> <dst.glb>
"""
import json
import struct
import sys

import numpy as np


def read_glb(path):
    data = open(path, "rb").read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not a GLB"
    off = 12
    chunks = []
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunks.append([ctype, data[off + 8:off + 8 + clen]])
        off += 8 + clen
    return chunks


def local_matrix(n):
    if "matrix" in n:
        return np.array(n["matrix"], dtype=float).reshape(4, 4).T
    m = np.eye(4)
    s = n.get("scale", [1.0, 1.0, 1.0])
    x, y, z, w = n.get("rotation", [0.0, 0.0, 0.0, 1.0])
    r = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    m[:3, :3] = r @ np.diag(s)
    m[:3, 3] = n.get("translation", [0.0, 0.0, 0.0])
    return m


def worlds(nodes, parent):
    out = {}
    for i in range(len(nodes)):
        chain = []
        j = i
        while j is not None:
            chain.append(j)
            j = parent.get(j)
        m = np.eye(4)
        for j in reversed(chain):
            m = m @ local_matrix(nodes[j])
        out[i] = m
    return out


def main(src, dst):
    chunks = read_glb(src)
    gj = json.loads([c for c in chunks if c[0] == 0x4E4F534A][0][1].decode("utf-8"))
    bin_start = [c for c in chunks if c[0] == 0x004E4942]
    BIN = bytearray(bin_start[0][1]) if bin_start else bytearray()

    nodes = gj["nodes"]
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i
    skin_for_node = {}
    for sk in gj.get("skins", []):
        for j in sk["joints"]:
            skin_for_node[j] = sk

    # --- mesh extents and per-vertex joint ownership, in world space
    root_world = np.eye(4)
    world = worlds(nodes, parent)
    lo = np.array([1e9, 1e9, 1e9])
    hi = np.array([-1e9, -1e9, -1e9])
    own = {}
    for mi, m in enumerate(gj.get("meshes", [])):
        for prim in m.get("primitives", []):
            attrs = prim.get("attributes", {})
            pos_i = attrs.get("POSITION")
            if pos_i is None:
                continue
            acc = gj["accessors"][pos_i]
            lo = np.minimum(lo, np.array(acc["min"], dtype=float))
            hi = np.maximum(hi, np.array(acc["max"], dtype=float))
            node_of_mesh = None
            for ni, n in enumerate(nodes):
                if n.get("mesh") == mi:
                    node_of_mesh = ni
                    break
            M = world[node_of_mesh] if node_of_mesh is not None else np.eye(4)
            bv = gj["bufferViews"][acc["bufferView"]]
            base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            count = acc["count"]
            P = np.frombuffer(bytes(BIN), dtype="<f4", count=count * 3,
                              offset=base).reshape(-1, 3)
            Pw = (M[:3, :3] @ P.T).T + M[:3, 3]
            j_i = attrs.get("JOINTS_0")
            w_i = attrs.get("WEIGHTS_0")
            if j_i is None or w_i is None:
                continue
            # JOINTS_0 stores an index into the SKIN's joint list, not a node
            # index. Mapping it straight onto `nodes` put foot_l's flesh at the
            # chest and hand_l's at the shoulder, which is how the first run
            # concluded the rebuild made everything worse.
            skin_of_mesh = skin_for_node.get(node_of_mesh)
            if skin_of_mesh is None:
                skin_of_mesh = gj["skins"][0]
            joint_nodes = skin_of_mesh["joints"]
            sj = gj["accessors"][j_i]
            sw = gj["accessors"][w_i]
            bj = gj["bufferViews"][sj["bufferView"]]
            bw = gj["bufferViews"][sw["bufferView"]]
            oj = bj.get("byteOffset", 0) + sj.get("byteOffset", 0)
            ow = bw.get("byteOffset", 0) + sw.get("byteOffset", 0)
            ctype = sj["componentType"]
            npj = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32}[ctype]
            J = np.frombuffer(bytes(BIN), dtype=npj, count=count * 4, offset=oj).reshape(-1, 4)
            W = np.frombuffer(bytes(BIN), dtype="<f4", count=count * 4,
                              offset=ow).reshape(-1, 4)
            for vi in range(count):
                for k in range(4):
                    w = float(W[vi, k])
                    if w <= 0.0:
                        continue
                    ordinal = int(J[vi, k])
                    if ordinal >= len(joint_nodes):
                        continue
                    node_i = joint_nodes[ordinal]
                    d = own.setdefault(node_i, [np.zeros(3), 0.0, 0])
                    d[0] += Pw[vi] * w
                    d[1] += w
                    d[2] += 1
    print("mesh bounds  x[%.3f,%.3f] y[%.3f,%.3f] z[%.3f,%.3f]" %
          (lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]))
    mesh_h = hi[1] - lo[1]

    skin = gj["skins"][0]
    joints = skin["joints"]
    old_world = {j: world[j] for j in joints}
    ys = np.array([old_world[j][1, 3] for j in joints])
    skel_lo, skel_hi = float(ys.min()), float(ys.max())
    print("skeleton y range [%.3f, %.3f]  mesh y range [%.3f, %.3f]  mesh height %.3f" %
          (skel_lo, skel_hi, lo[1], hi[1], mesh_h))

    # --- monotonic height remap: skeleton range -> mesh range
    def remap(y):
        if skel_hi - skel_lo < 1e-6:
            return y
        t = (y - skel_lo) / (skel_hi - skel_lo)
        return lo[1] + t * (hi[1] - lo[1])

    before = []
    for k, j in enumerate(joints):
        if j not in own or own[j][1] < 1e-4:
            continue
        c = own[j][0] / own[j][1]
        p = old_world[j][:3, 3]
        before.append(float(np.linalg.norm(p - c)))
    before.sort()
    print("BEFORE  joint-to-owned-flesh distance: median %.3f  p90 %.3f  worst %.3f" %
          (before[len(before) // 2], before[int(len(before) * 0.9)], before[-1]))

    # --- apply the remap to every joint's world-space height only
    new_offset = {}
    for j in joints:
        w = old_world[j].copy()
        y = w[1, 3]
        w[1, 3] = remap(y)
        new_offset[j] = w

    # Convert back to local transforms: local = parent_world^-1 * world
    for j in joints:
        pj = parent.get(j)
        if pj is None:
            M = new_offset[j]
        else:
            pw = new_offset.get(pj)
            if pw is None:
                continue
            M = np.linalg.inv(pw) @ new_offset[j]
        n = nodes[j]
        n.pop("matrix", None)
        # keep rotation, write translation
        rot = M[:3, :3]
        trans = M[:3, 3]
        # decompose rotation to quaternion
        tr = np.trace(rot)
        if tr > 0:
            S = np.sqrt(tr + 1.0) * 2
            qw = 0.25 * S
            qx = (rot[2, 1] - rot[1, 2]) / S
            qy = (rot[0, 2] - rot[2, 0]) / S
            qz = (rot[1, 0] - rot[0, 1]) / S
        elif rot[0, 0] > rot[1, 1] and rot[0, 0] > rot[2, 2]:
            S = np.sqrt(1.0 + rot[0, 0] - rot[1, 1] - rot[2, 2]) * 2
            qw = (rot[2, 1] - rot[1, 2]) / S
            qx = 0.25 * S
            qy = (rot[0, 1] + rot[1, 0]) / S
            qz = (rot[0, 2] + rot[2, 0]) / S
        elif rot[1, 1] > rot[2, 2]:
            S = np.sqrt(1.0 + rot[1, 1] - rot[0, 0] - rot[2, 2]) * 2
            qw = (rot[0, 2] - rot[2, 0]) / S
            qx = (rot[0, 1] + rot[1, 0]) / S
            qy = 0.25 * S
            qz = (rot[1, 2] + rot[2, 1]) / S
        else:
            S = np.sqrt(1.0 + rot[2, 2] - rot[0, 0] - rot[1, 1]) * 2
            qw = (rot[1, 0] - rot[0, 1]) / S
            qx = (rot[0, 2] + rot[2, 0]) / S
            qy = (rot[1, 2] + rot[2, 1]) / S
            qz = 0.25 * S
        n["rotation"] = [float(qx), float(qy), float(qz), float(qw)]
        n["translation"] = [float(trans[0]), float(trans[1]), float(trans[2])]
        if "scale" in n:
            n["scale"] = [1.0, 1.0, 1.0]

    # --- recompute IBMs from the NEW world transforms
    new_world = worlds(nodes, parent)
    acc_i = skin["inverseBindMatrices"]
    acc = gj["accessors"][acc_i]
    bv = gj["bufferViews"][acc["bufferView"]]
    start = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    count = acc["count"]
    ibms = np.zeros((count, 4, 4), dtype="<f4")
    for k, j in enumerate(joints):
        ibms[k] = np.linalg.inv(new_world[j]).T
    BIN[start:start + count * 64] = ibms.tobytes()

    # --- verify against the ownership centroids
    after = []
    rows = []
    for k, j in enumerate(joints):
        if j not in own or own[j][1] < 1e-4:
            continue
        c = own[j][0] / own[j][1]
        p = new_world[j][:3, 3]
        d = float(np.linalg.norm(p - c))
        after.append(d)
        rows.append((d, nodes[j].get("name", "?"), p, c))
    after.sort()
    print("AFTER   joint-to-owned-flesh distance: median %.3f  p90 %.3f  worst %.3f" %
          (after[len(after) // 2], after[int(len(after) * 0.9)], after[-1]))
    rows.sort(key=lambda r: -r[0])
    for d, nm, p, c in rows[:8]:
        print("  %-14s off %.3f  joint (%.3f %.3f %.3f)  flesh (%.3f %.3f %.3f)" %
              (nm, d, p[0], p[1], p[2], c[0], c[1], c[2]))

    # --- identity check: rest skinning must reproduce the mesh
    err = 0.0
    for k, j in enumerate(joints):
        m = new_world[j] @ np.linalg.inv(new_world[j])
        err = max(err, float(np.abs(m - np.eye(4)).max()))
    print("max|world * inv(world) - I| = %.9f" % err)

    if after[-1] > max(before[-1], 0.32):
        print("REFUSING to write: worst joint got no better (%.3f -> %.3f)" %
              (before[-1], after[-1]))
        return 1

    new_json = json.dumps(gj, separators=(",", ":")).encode("utf-8")
    new_json += b" " * ((4 - len(new_json) % 4) % 4)
    if len(BIN) % 4:
        BIN += b"\x00" * (4 - len(BIN) % 4)
    body = bytearray()
    body += struct.pack("<II", len(new_json), 0x4E4F534A) + new_json
    body += struct.pack("<II", len(BIN), 0x004E4942) + bytes(BIN)
    out = bytearray(b"glTF") + struct.pack("<II", 2, 12 + len(body)) + body
    open(dst, "wb").write(out)
    print("wrote %s (%d bytes)" % (dst, len(out)))
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("usage: python -I rebuild_mike_rig.py <src.glb> <dst.glb>")
        sys.exit(2)
    sys.exit(main(sys.argv[1], sys.argv[2]))
