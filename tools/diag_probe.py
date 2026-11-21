import bpy, sys
argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
src = argv[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
print('BEFORE', [(o.name, o.type) for o in bpy.context.scene.objects])
bpy.ops.import_scene.gltf(filepath=src)
print('AFTER', [(o.name, o.type, len(o.data.vertices) if o.type == 'MESH' else 0)
                for o in bpy.context.scene.objects][:6])
print('NODES', [n.name for n in bpy.data.materials])
for o in bpy.context.scene.objects:
    if o.type == 'MESH' and o.name.startswith('Ico'):
        print('ICO', o.name, o.parent, o.hide_render, o.modifiers)