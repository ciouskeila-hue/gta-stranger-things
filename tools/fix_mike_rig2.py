"""Rebuild mike_real.glb's skeleton at the right proportions AND rewrite the
skin's inverseBindMatrices to match.

The first attempt scaled the joints only. That is wrong: a skinned vertex is
transformed by `world(joint) * inverseBindMatrix * v`, so stretching the joints
without touching the IBMs moves every vertex by the difference 鈥?the mesh flew
off screen entirely (verified: both bearings rendered as empty background).

Verified here first: the stored IBMs equal inverse(world(joint)) exactly (error
0.000000 on four sampled joints), so the bind space is plain world space and the
correct recipe is:
    1. scale joint translations by (mesh_height / skeleton_height)
    2. recompute every IBM as inverse(new world(joint))
The skin then deforms the same mesh at the same size, but the bones finally span
it, which is what fixes head_position() and arm_geo.
"""
import json
import struct

import numpy as np

SRC = r"C:\Users\pc\gta-web\godot\assets\people\mike_real.glb"
DST = r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb"


def read_glb(path):
    data = open(path, "rb").read()
    _, _, length = struct.unpack_from("<III", data, 0)
    off = 12
    chunks = []
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunks.append([ctype, data[off + 8:off + 8 + clen]])
        off += 8 + clen
    return chunks


chunks = read_glb(SRC)
gltf = json.loads([c for c in chunks if c[0] == 0x4E4F534A][0][1].decode("utf-8"))
BIN = bytearray([c for c in chunks if c[0] == 0x004E4942][0][1])

nodes = gltf["nodes"]
parent = {}
for i, n in enumerate(nodes):
    for c in n.get("children", []):
        parent[c] = i


def local_matrix(n):
    if "matrix" in n:
        return np.array(n["matrix"], dtype=float).reshape(4, 4).T
    t = np.eye(4)
    s = n.get("scale", [1, 1, 1])
    r = n.get("rotation", [0, 0, 0, 1])
    tr = n.get("translation", [0, 0, 0])
    x, y, z, w = r
    R = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    t[:3, :3] = R @ np.diag(s)
    t[:3, 3] = tr
    return t


def world(i):
    chain = []
    j = i
    while j is not None:
        chain.append(j)
        j = parent.get(j)
    m = np.eye(4)
    for j in reversed(chain):
        m = m @ local_matrix(nodes[j])
    return m


by_name = {n.get("name", "?"): i for i, n in enumerate(nodes)}
mesh_top = 0.0
for m in gltf.get("meshes", []):
    for prim in m.get("primitives", []):
        ai = prim.get("attributes", {}).get("POSITION")
        if ai is not None:
            mx = gltf["accessors"][ai].get("max")
            if mx:
                mesh_top = max(mesh_top, mx[1])
skel_top = max(world(by_name[nm])[1, 3] for nm in ("head_end", "head") if nm in by_name)
ratio = mesh_top / skel_top
print("mesh_top=%.4f skel_top=%.4f ratio=%.5f" % (mesh_top, skel_top, ratio))

# 1. Scale joint translations.
for i, n in enumerate(nodes):
    if "matrix" in n:
        m = np.array(n["matrix"], dtype=float).reshape(4, 4).T
        m[:3, 3] *= ratio
        n["matrix"] = list(m.T.reshape(-1))
        continue
    tr = n.get("translation")
    if tr is None:
        continue
    n["translation"] = [tr[0] * ratio, tr[1] * ratio, tr[2] * ratio]

# 2. Recompute every IBM from the new world transforms.
skin = gltf["skins"][0]
ibm_acc_idx = skin["inverseBindMatrices"]
ibm_acc = gltf["accessors"][ibm_acc_idx]
bv = gltf["bufferViews"][ibm_acc["bufferView"]]
start = bv.get("byteOffset", 0) + ibm_acc.get("byteOffset", 0)
count = ibm_acc["count"]
# Float32 buffer views in this file are not necessarily 4-aligned from the chunk
# start; the struct offset is byte-exact so this is safe.
joints = skin["joints"]
new_ibms = np.zeros((count, 4, 4), dtype="<f4")
for k, j in enumerate(joints):
    inv = np.linalg.inv(world(j))
    new_ibms[k] = inv.T          # column-major on the wire
BIN[start:start + count * 64] = new_ibms.tobytes()

# Rewrite the JSON chunk with the new translations.
new_json = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
new_json += b" " * ((4 - len(new_json) % 4) % 4)
if len(BIN) % 4:
    BIN += b"\x00" * (4 - len(BIN) % 4)

body = bytearray()
body += struct.pack("<II", len(new_json), 0x4E4F534A) + new_json
body += struct.pack("<II", len(BIN), 0x004E4942) + bytes(BIN)
out = bytearray(b"glTF") + struct.pack("<II", 2, 12 + len(body)) + body
open(DST, "wb").write(out)
print("wrote %s (%d bytes)" % (DST, len(out)))

# Verify.
ch2 = read_glb(DST)
g2 = json.loads([c for c in ch2 if c[0] == 0x4E4F534A][0][1].decode("utf-8"))
b2 = [c for c in ch2 if c[0] == 0x004E4942][0][1]
n2 = g2["nodes"]
p2 = {}
for i, n in enumerate(n2):
    for c in n.get("children", []):
        p2[c] = i


def w2(i):
    chain = []
    j = i
    while j is not None:
        chain.append(j)
        j = p2.get(j)
    m = np.eye(4)
    for j in reversed(chain):
        m = m @ local_matrix(n2[j])
    return m


bn = {n.get("name", "?"): i for i, n in enumerate(n2)}
top = max(w2(bn[nm])[1, 3] for nm in ("head_end", "head") if nm in bn)
print("after: skel_top=%.4f ratio=%.4f" % (top, top / mesh_top))
arm = float(np.linalg.norm(w2(bn["hand_r"])[:3, 3] - w2(bn["upperarm_r"])[:3, 3]))
print("after: right arm=%.4f m (was 0.247)" % arm)
sk = g2["skins"][0]
acc = g2["accessors"][sk["inverseBindMatrices"]]
v = g2["bufferViews"][acc["bufferView"]]
off = v.get("byteOffset", 0) + acc.get("byteOffset", 0)
arr = np.frombuffer(b2, dtype="<f4", count=acc["count"] * 16, offset=off).reshape(-1, 4, 4)
arr = np.transpose(arr, (0, 2, 1))
err = max(np.abs(np.linalg.inv(w2(sk["joints"][k])) - arr[k]).max()
          for k in range(acc["count"]))
print("after: max|inv(world)-IBM| = %.6f  (must be ~0)" % err)
