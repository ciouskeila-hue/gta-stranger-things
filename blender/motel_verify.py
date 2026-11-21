"""Reimport house_motel_row.glb and report its true Y-up bounds/tris."""
import bpy
import os
import struct
import json

P = r"C:\Users\pc\gta-web\godot\assets\buildings\house_motel_row.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=P)
obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
pts = []
tris = 0
mats = set()
for o in obs:
    mw = o.matrix_world
    o.data.calc_loop_triangles()
    tris += len(o.data.loop_triangles)
    for v in o.data.vertices:
        pts.append(mw @ v.co)
    for m in o.data.materials:
        if m:
            mats.add(m.name)
mn = [min(p[i] for p in pts) for i in range(3)]
mx = [max(p[i] for p in pts) for i in range(3)]
print("REIMPORT objects=%d meshes=%d verts=%d tris=%d"
      % (len(bpy.context.scene.objects), len(obs), len(pts), tris))
print("  bbox min = (%.4f, %.4f, %.4f)" % tuple(mn))
print("  bbox max = (%.4f, %.4f, %.4f)" % tuple(mx))
print("  bbox size= %.3f x %.3f x %.3f"
      % (mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]))
print("  materials=%s" % sorted(mats))

# GLB header sanity
with open(P, 'rb') as f:
    data = f.read()
magic, ver, length = struct.unpack('<III', data[:12])
n = struct.unpack('<I', data[12:16])[0]
gl = json.loads(data[20:20 + n].decode('utf-8'))
print("  glTF ver %d  %d meshes  %d materials  %d images  %d bytes"
      % (ver, len(gl.get('meshes', [])), len(gl.get('materials', [])),
         len(gl.get('images', [])), length))