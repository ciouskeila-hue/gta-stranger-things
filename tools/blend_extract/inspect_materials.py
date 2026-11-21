"""What kind of materials are in these rooms?

The Godot build shows flat colours where the Blender reference render shows a
checkerboard floor, so something in the node graph is not reaching glTF. Inspect
every material: does it use an Image Texture, a procedural node (Checker,
Noise, ...), or a plain RGB?

Usage: blender --background <file.blend> --python inspect_materials.py
"""
import bpy

print('=== FILE', bpy.data.filepath)

PROC = {'TEX_CHECKER', 'TEX_NOISE', 'TEX_VORONOI', 'TEX_BRICK', 'TEX_WAVE', 'TEX_GRADIENT',
        'TEX_MAGIC', 'TEX_SKY', 'TEX_MUSGRAVE', 'TEX_WHITE_NOISE', 'TEX_GABOR'}

for m in bpy.data.materials:
    if not m.use_nodes:
        print(f'{m.name}: no nodes')
        continue
    kinds = set()
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE':
            kinds.add('IMAGE:' + (n.image.name if n.image else 'NONE'))
        elif n.type in PROC:
            kinds.add(n.type)
        elif n.type == 'BSDF_PRINCIPLED':
            bc = n.inputs['Base Color']
            if bc.is_linked:
                kinds.add('basecolor->' + bc.links[0].from_node.type)
            else:
                v = bc.default_value
                kinds.add(f'rgb({v[0]:.2f},{v[1]:.2f},{v[2]:.2f})')
    print(f'{m.name}: {", ".join(sorted(kinds))}')

print('images:', [(i.name, i.size[0], i.size[1], i.source) for i in bpy.data.images])
