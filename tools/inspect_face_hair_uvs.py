import json
import struct
import numpy as np
from pathlib import Path

p = Path(r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb")
data = p.read_bytes()
json_len, _ = struct.unpack_from("<II", data, 12)
gltf = json.loads(data[20:20+json_len].decode("utf-8"))
bin_chunk = data[28+json_len:]

prim = gltf['meshes'][0]['primitives'][0]
pos_acc = gltf['accessors'][prim['attributes']['POSITION']]
pos_view = gltf['bufferViews'][pos_acc['bufferView']]
pos_offset = pos_view.get('byteOffset', 0) + pos_acc.get('byteOffset', 0)
count = pos_acc['count']
positions = np.frombuffer(bin_chunk[pos_offset:pos_offset+count*12], dtype=np.float32).reshape(-1, 3)

norm_acc = gltf['accessors'][prim['attributes']['NORMAL']]
norm_view = gltf['bufferViews'][norm_acc['bufferView']]
norm_offset = norm_view.get('byteOffset', 0) + norm_acc.get('byteOffset', 0)
normals = np.frombuffer(bin_chunk[norm_offset:norm_offset+count*12], dtype=np.float32).reshape(-1, 3)

tex_acc = gltf['accessors'][prim['attributes']['TEXCOORD_0']]
tex_view = gltf['bufferViews'][tex_acc['bufferView']]
tex_offset = tex_view.get('byteOffset', 0) + tex_acc.get('byteOffset', 0)
uvs = np.frombuffer(bin_chunk[tex_offset:tex_offset+count*8], dtype=np.float32).reshape(-1, 2)

# Face vertices: Y in [1.16, 1.34], Z < 0.0 (in front), |X| < 0.08
face_mask = (positions[:, 1] > 1.16) & (positions[:, 1] < 1.34) & (positions[:, 2] < 0.0) & (np.abs(positions[:, 0]) < 0.08)
face_pts = positions[face_mask]
face_uvs = uvs[face_mask]

print(f"Face vertices found: {len(face_pts)}")
print(f"Face UV range U: [{face_uvs[:, 0].min():.3f}, {face_uvs[:, 0].max():.3f}] V: [{face_uvs[:, 1].min():.3f}, {face_uvs[:, 1].max():.3f}]")

# Hair vertices: Y > 1.25, top & back & sides
hair_mask = (positions[:, 1] > 1.30) | ((positions[:, 1] > 1.22) & (positions[:, 2] > 0.02))
hair_pts = positions[hair_mask]
hair_uvs = uvs[hair_mask]
print(f"Hair vertices found: {len(hair_pts)}")
print(f"Hair UV range U: [{hair_uvs[:, 0].min():.3f}, {hair_uvs[:, 0].max():.3f}] V: [{hair_uvs[:, 1].min():.3f}, {hair_uvs[:, 1].max():.3f}]")
