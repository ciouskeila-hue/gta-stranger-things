import json
import struct
import numpy as np
from pathlib import Path

p = Path(r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")
data = p.read_bytes()
_, _, length = struct.unpack_from("<III", data, 0)
json_len, _ = struct.unpack_from("<II", data, 12)
gltf = json.loads(data[20:20+json_len].decode('utf-8'))
bin_chunk = data[28+json_len:]

prim = gltf['meshes'][0]['primitives'][0]
pos_acc = gltf['accessors'][prim['attributes']['POSITION']]
pos_view = gltf['bufferViews'][pos_acc['bufferView']]
pos_offset = pos_view.get('byteOffset', 0) + pos_acc.get('byteOffset', 0)
count = pos_acc['count']

positions = np.frombuffer(bin_chunk[pos_offset:pos_offset+count*12], dtype=np.float32).reshape(-1, 3)

# Y is up in glTF
head_mask = positions[:, 1] > 1.15
head_pts = positions[head_mask]
print(f"Total verts: {len(positions)}, Head verts (Y > 1.15): {len(head_pts)}")
print(f"Head bounds X: [{head_pts[:, 0].min():.3f}, {head_pts[:, 0].max():.3f}]")
print(f"Head bounds Y: [{head_pts[:, 1].min():.3f}, {head_pts[:, 1].max():.3f}]")
print(f"Head bounds Z: [{head_pts[:, 2].min():.3f}, {head_pts[:, 2].max():.3f}]")

# Center of head
print(f"Mean head pos: X={head_pts[:, 0].mean():.3f}, Y={head_pts[:, 1].mean():.3f}, Z={head_pts[:, 2].mean():.3f}")
