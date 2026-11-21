"""Can these rooms be baked?

glTF only carries image textures, so the procedural node graphs have to be
baked to PNGs before export. That needs UVs and (ideally) one object per
material set. Measure what is actually there before writing the baker.

Usage: blender --background <file.blend> --python inspect_uv.py
"""
import bpy

print('=== FILE', bpy.data.filepath)

meshes = [o for o in bpy.data.objects if o.type == 'MESH']
print('mesh objects:', len(meshes))
print('total verts:', sum(len(o.data.vertices) for o in meshes))

no_uv = []
multi_mat = []
for o in meshes:
    if not o.data.uv_layers:
        no_uv.append(o.name)
    if len(o.data.materials) > 1:
        multi_mat.append((o.name, len(o.data.materials)))

print('objects without UV:', len(no_uv), no_uv[:12])
print('objects with >1 material:', len(multi_mat), multi_mat[:12])

mats = {}
for o in meshes:
    for m in o.data.materials:
        if m:
            mats.setdefault(m.name, 0)
            mats[m.name] += 1
print('distinct materials in use:', len(mats))

# Do the islands look bake-able: how many loops share the space?
for o in meshes[:3]:
    if o.data.uv_layers:
        uv = o.data.uv_layers[0].data
        us = [d.uv.x for d in uv]
        vs = [d.uv.y for d in uv]
        print(f'  {o.name}: uv u[{min(us):.2f}..{max(us):.2f}] v[{min(vs):.2f}..{max(vs):.2f}] loops={len(uv)}')
