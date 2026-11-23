# mpfb_probe.py — create an MPFB child human with a Mixamo rig headless, report and export
#   blender -b --python tools/blender/mpfb_probe.py -- <out.glb>
import bpy, sys, os, time, importlib
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0])
t0 = time.time()
log = lambda *a: print('MP', *a, f'[{time.time() - t0:.1f}s]', flush=True)
mods = [m for m in sys.modules if m.endswith('mpfb')]
log('mpfb modules', mods[:5])
base = next((m for m in sys.modules if m.endswith('.mpfb') or m == 'mpfb'), None)
if not base:
    import addon_utils
    addon_utils.enable('bl_ext.user_default.mpfb', default_set=True, persistent=True)
    base = 'bl_ext.user_default.mpfb'
    log('enabled', base, base in sys.modules)
if not base:
    import addon_utils
    for m in addon_utils.modules():
        if 'mpfb' in m.__name__: log('found addon', m.__name__)
    raise SystemExit('MPFB not loaded')
HS = importlib.import_module(base + '.services.humanservice').HumanService
TS = importlib.import_module(base + '.services.targetservice').TargetService
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
macro = TS.get_default_macro_info_dict()
macro.update({'gender': 0.0, 'age': 0.21, 'muscle': 0.45, 'weight': 0.42, 'height': 0.5, 'proportions': 0.6, 'cupsize': 0.0, 'firmness': 0.5,
              'race': {'asian': 0.05, 'caucasian': 0.9, 'african': 0.05}})
bm = HS.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
log('basemesh', bm.name, len(bm.data.vertices), 'dims', tuple(round(d, 3) for d in bm.dimensions))
rig = HS.add_builtin_rig(bm, 'mixamo', import_weights=True)
log('rig', rig and rig.name, rig and len(rig.data.bones))
names = [b.name for b in rig.data.bones]
log('bones', names[:6], '...', len(names))
for o in bpy.data.objects: log('obj', o.name, o.type, o.parent.name if o.parent else None)
bpy.ops.wm.save_as_mainfile(filepath=OUT.replace('.glb', '.blend'))
log('saved blend')
