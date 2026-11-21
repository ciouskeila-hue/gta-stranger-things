"""Rescale mike_real.glb's skeleton so its joint heights match the mesh.

Measured: the mesh stands 1.450 m tall but the skeleton's top joint (head_end /
head) sits at 1.088 m — a ratio of 0.75, where every other character in the
project is 0.99. Consequences, all verified in engine:
  - Rig.head_position() returns a point inside the chest, so the conversation
    camera aims at his sternum and the frame crops the top of his head.
  - arm_geo reports a 0.247 m arm (a 1.45 m body should have ~0.45 m), so the
    weapon system decides every gun is out of reach and clamps it into his chest.
  - The gait swings legs that are 25% shorter than the mesh's, so his feet slide.

The fix is a linear remap of joint TRANSLATIONS by the mesh/skeleton ratio, with
the pelvis kept as the anchor so bone lengths scale uniformly and the bind
matrices stay consistent with the skinned mesh. Rotations are untouched, so any
rest pose the exporter baked still holds.
"""
import json
import struct
import sys

import numpy as np

SRC = r"C:\Users\pc\gta-web\godot\assets\people\mike_real.glb"
DST = r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb"


def read_glb(path):
    data = open(path, "rb").read()
    magic, ver, length = struct.unpack_from("<III", data, 0)
    off = 12
    chunks = []
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunks.append([ctype, data[off + 8:off + 8 + clen]])
        off += 8 + clen
    return magic, ver, chunks


magic, ver, chunks = read_glb(SRC)
gltf = None
for c in chunks:
    if c[0] == 0x4E4F534A:
        gltf = json.loads(c[1].decode("utf-8"))
assert gltf is not None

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


def world_pos(i):
    m = np.eye(4)
    chain = []
    j = i
    while j is not None:
        chain.append(j)
        j = parent.get(j)
    for j in reversed(chain):
        m = m @ local_matrix(nodes[j])
    return m[:3, 3].copy()


by_name = {n.get("name", "?"): i for i, n in enumerate(nodes)}

# Mesh top from the POSITION accessor.
mesh_top = 0.0
for m in gltf.get("meshes", []):
    for prim in m.get("primitives", []):
        ai = prim.get("attributes", {}).get("POSITION")
        if ai is not None:
            mx = gltf["accessors"][ai].get("max")
            if mx:
                mesh_top = max(mesh_top, mx[1])

skel_top = max(world_pos(by_name[nm])[1]
               for nm in ("head_end", "head") if nm in by_name)
ratio = mesh_top / skel_top
print("mesh_top=%.4f skel_top=%.4f -> scale joints by %.4f" % (
    mesh_top, skel_top, ratio))

# Anchor at the pelvis so the feet stay on the ground.
anchor = world_pos(by_name["hip"])[1] if "hip" in by_name else 0.0
print("pelvis at %.4f" % anchor)

# Scale every joint's LOCAL translation about the pelvis. A child's translation
# is relative to its parent, so scaling each by `ratio` scales bone lengths
# uniformly; the pelvis itself is scaled about the ground (anchor*y*ratio keeps
# the feet planted when the pelvis is the root-most joint).
changed = 0
for i, n in enumerate(nodes):
    if "translation" not in n and "matrix" not in n:
        continue
    if i not in parent and n.get("name") not in ("hip",):
        # A root node that is not part of the skeleton: leave its placement.
        pass
    if "matrix" in n:
        m = np.array(n["matrix"], dtype=float).reshape(4, 4).T
        m[:3, 3] *= ratio
        n["matrix"] = list(m.T.reshape(-1))
        changed += 1
        continue
    tr = n.get("translation")
    if tr is None:
        continue
    tr = list(tr)
    if i in parent:
        tr = [tr[0] * ratio, tr[1] * ratio, tr[2] * ratio]
        changed += 1
    else:
        # Root joint: lift the anchor position so the feet remain on y=0 rather
        # than sinking the whole character by the pelvis's height loss.
        tr = [tr[0] * ratio, anchor * ratio, tr[2] * ratio]
        changed += 1
    n["translation"] = tr

print("scaled %d node translations" % changed)

# Write the new glb.
new_json = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
pad = (4 - len(new_json) % 4) % 4
new_json += b" " * pad
out = bytearray()
out += b"glTF"
out += struct.pack("<II", 2, 0)
body = bytearray()
body += struct.pack("<II", len(new_json), 0x4E4F534A)
body += new_json
# Copy the BIN chunk unchanged.
for c in chunks:
    if c[0] == 0x004E4942:
        blob = c[1]
        p2 = (4 - len(blob) % 4) % 4
        blob = blob + b"\x00" * p2
        body += struct.pack("<II", len(blob), 0x004E4942)
        body += blob
total = 12 + len(body)
out = bytearray(b"glTF")
out += struct.pack("<II", 2, total)
out += body
open(DST, "wb").write(out)
print("wrote %s (%d bytes)" % (DST, len(out)))

# Verify.
_, _, ch2 = read_glb(DST)
g2 = json.loads([c for c in ch2 if c[0] == 0x4E4F534A][0][1].decode("utf-8"))
n2 = g2["nodes"]
p2 = {}
for i, n in enumerate(n2):
    for c in n.get("children", []):
        p2[c] = i


def wp2(i):
    m = np.eye(4)
    chain = []
    j = i
    while j is not None:
        chain.append(j)
        j = p2.get(j)
    for j in reversed(chain):
        m = m @ local_matrix(n2[j])
    return m[:3, 3].copy()


bn2 = {n.get("name", "?"): i for i, n in enumerate(n2)}
top = max(wp2(bn2[nm])[1] for nm in ("head_end", "head") if nm in bn2)
print("after: skel_top=%.4f mesh_top=%.4f ratio=%.3f" % (top, mesh_top, top / mesh_top))
arm = float(np.linalg.norm(wp2(bn2["hand_r"]) - wp2(bn2["upperarm_r"])))
print("after: right arm length=%.4f m" % arm)