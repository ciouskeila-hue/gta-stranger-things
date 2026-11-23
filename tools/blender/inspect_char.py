# inspect_char.py — what does a character GLB look like after Blender import
#   blender -b --factory-startup --python tools/blender/inspect_char.py -- <in.glb>
import bpy, sys, os, mathutils
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(argv[0]))
for o in bpy.data.objects:
    print('OBJ', o.name, o.type, 'parent', o.parent.name if o.parent else None, 'scale', tuple(round(s, 5) for s in o.scale), 'loc', tuple(round(s, 4) for s in o.location),
          'rot', tuple(round(s, 4) for s in o.rotation_euler))
    if o.type == 'MESH':
        me = o.data
        print('  verts', len(me.vertices), 'faces', len(me.polygons), 'vgroups', len(o.vertex_groups), 'uv', [u.name for u in me.uv_layers], 'mats', [m.name for m in me.materials])
        bb = [o.matrix_world @ mathutils.Vector(c) for c in o.bound_box]
        print('  world bbox min', [round(min(v[i] for v in bb), 4) for i in range(3)], 'max', [round(max(v[i] for v in bb), 4) for i in range(3)])
        mods = [(m.type, getattr(m, 'object', None) and m.object.name) for m in o.modifiers]; print('  mods', mods)
    if o.type == 'ARMATURE':
        bs = o.data.bones
        print('  bones', len(bs), [b.name for b in bs][:8])
        for n in ['mixamorigHips', 'mixamorigLeftArm', 'mixamorigLeftForeArm', 'mixamorigLeftHand', 'mixamorigHead', 'mixamorigLeftUpLeg', 'mixamorigLeftLeg']:
            b = bs.get(n)
            if b: print('  ', n, 'head_world', [round(x, 4) for x in (o.matrix_world @ b.head_local)])
for im in bpy.data.images: print('IMG', im.name, im.size[:], im.file_format)
