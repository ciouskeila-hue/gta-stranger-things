import bpy, sys
argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=argv[0])
for m in bpy.data.materials:
    print('MAT', m.name)
    for n in m.node_tree.nodes:
        if n.type == 'VERTEX_COLOR':
            print('  VC node layer=', repr(n.layer_name))
    for l in m.node_tree.links:
        print('  LINK', l.from_node.type, l.from_socket.name, '->', l.to_node.type, l.to_socket.name)
ob = bpy.data.objects.get('Torso')
print('TORSO ATTR', [a.name for a in ob.data.color_attributes] if ob else None)