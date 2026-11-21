"""Work out the skin's inverseBindMatrices convention: compare the stored IBM
against the inverse of each joint's world transform. If they match up to a
constant prefix, the IBMs live in that space and can be rewritten safely."""
import json
import struct

import numpy as np

SRC = r"C:\Users\pc\gta-web\godot\assets\people\mike_real.glb"


def read_glb(path):
    data = open(path, "rb").read()
    _, _, length = struct.unpack_from("<III", data, 0)
    off = 12
    chunks = []
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunks.append((ctype, data[off + 8:off + 8 + clen]))
        off += 8 + clen
    return chunks


chunks = read_glb(SRC)
gltf = json.loads([c for c in chunks if c[0] == 0x4E4F534A][0][1].decode("utf-8"))
bin_blob = [c for c in chunks if c[0] == 0x004E4942][0][1]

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
    m = np.eye(4)
    chain = []
    j = i
    while j is not None:
        chain.append(j)
        j = parent.get(j)
    for j in reversed(chain):
        m = m @ local_matrix(nodes[j])
    return m


skin = gltf["skins"][0]
ibm_acc = gltf["accessors"][skin["inverseBindMatrices"]]
bv = gltf["bufferViews"][ibm_acc["bufferView"]]
start = bv.get("byteOffset", 0) + ibm_acc.get("byteOffset", 0)
count = ibm_acc["count"]
ibms = np.frombuffer(bin_blob, dtype="<f4", count=count * 16,
                     offset=start).reshape(count, 4, 4)
# glTF stores column-major.
ibms = np.transpose(ibms, (0, 2, 1))

print("joints=%d ibm[0]=\n%s" % (count, np.round(ibms[0], 4)))
joints = skin["joints"]
print("joint0 name=%s" % nodes[joints[0]].get("name"))

# Compare inverse(world) with the stored IBM for a few joints.
for k in [0, 1, 2, min(8, count - 1)]:
    j = joints[k]
    w = world(j)
    inv = np.linalg.inv(w)
    err = np.abs(inv - ibms[k]).max()
    print("joint %-2d %-14s max|inv(world)-IBM| = %.6f" % (
        k, nodes[j].get("name", "?"), err))

# Try: IBM might be relative to the skin's skeleton root.
skeleton = skin.get("skeleton")
if skeleton is not None:
    sw = world(skeleton)
    print("skeleton root node=%s" % nodes[skeleton].get("name"))
    for k in [0, 1, 2]:
        j = joints[k]
        rel = np.linalg.inv(sw) @ world(j)
        err = np.abs(np.linalg.inv(rel) - ibms[k]).max()
        print("  relative: joint %d err=%.6f" % (k, err))
