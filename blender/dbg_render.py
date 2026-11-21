"""Debug: reimport a GLB and render it under flat ambient light only, to tell
shadow bands apart from wrongly-oriented faces."""
import bpy, math, os, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
src = argv[0]
out = argv[1]
mode = argv[2] if len(argv) > 2 else "ambient"

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=src)
obs = [o for o in sc.objects if o.type == 'MESH']
pts = []
for o in obs:
    pts.extend([o.matrix_world @ v.co for v in o.data.vertices])
mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))

sc.render.engine = 'CYCLES'
sc.cycles.samples = 24
sc.cycles.use_denoising = True
sc.render.resolution_x = 1000
sc.render.resolution_y = 700
sc.view_settings.view_transform = 'Standard'

if mode == "normals":
    # colour each face by its outward direction: -Y red, +Y blue,
    # +Z green, -Z yellow, -X magenta, +X cyan
    palette = {}
    for o in obs:
        me = o.data
        nt = bpy.data.materials.new("nrm")
        nt.use_nodes = True
        nodes = nt.node_tree
        nodes.nodes.clear()
        outn = nodes.nodes.new('ShaderNodeOutputMaterial')
        em = nodes.nodes.new('ShaderNodeEmission')
        geo = nodes.nodes.new('ShaderNodeNewGeometry')
        sep = nodes.nodes.new('ShaderNodeSeparateXYZ')
        nodes.links.new(geo.outputs['Normal'], sep.inputs['Vector'])
        nodes.links.new(em.outputs['Emission'], outn.inputs['Surface'])
        # normal passed straight through as RGB, remapped x6 then saturate
        mix = nodes.nodes.new('ShaderNodeVectorMath')
        mix.operation = 'SCALE'
        mix.inputs['Scale'].default_value = 0.5
        add = nodes.nodes.new('ShaderNodeVectorMath')
        add.operation = 'ADD'
        add.inputs[1].default_value = (0.5, 0.5, 0.5)
        nodes.links.new(geo.outputs['Normal'], mix.inputs[0])
        nodes.links.new(mix.outputs['Vector'], add.inputs[0])
        nodes.links.new(add.outputs['Vector'], em.inputs['Color'])
        for mti in o.data.materials:
            if mti:
                mti.use_nodes = True
    # swap every material's tree for the normal-colour tree
    tr = nodes
    for o in obs:
        for i in range(len(o.data.materials)):
            o.data.materials[i] = nt
    sc.world = bpy.data.worlds.new("W")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.25
    sc.render.film_transparent = False
elif mode == "emission":
    # flat emission per material: black areas then mean missing/wrong geometry
    import colorsys
    for o in obs:
        for i, mt in enumerate(o.data.materials):
            if not mt:
                continue
            mt.use_nodes = True
            nt = mt.node_tree
            nt.nodes.clear()
            outn = nt.nodes.new('ShaderNodeOutputMaterial')
            em = nt.nodes.new('ShaderNodeEmission')
            h = (i * 0.137) % 1.0
            em.inputs['Color'].default_value = (*colorsys.hsv_to_rgb(h, 0.55, 1.0), 1)
            nt.links.new(em.outputs['Emission'], outn.inputs['Surface'])
            for n in nt.nodes:
                n.location = (0, 0)
    sc.world = bpy.data.worlds.new("W")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.25
    sc.render.film_transparent = False
else:
    w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.62, 0.72, 0.88, 1)
    bg.inputs['Strength'].default_value = 1.0 if mode == "ambient" else 2.2
    if mode != "ambient":
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("s", 'SUN'))
        sun.data.energy = 3.6
        sun.data.angle = math.radians(3)
        sun.rotation_euler = (math.radians(58), 0, math.radians(-38))
        sc.collection.objects.link(sun)

cd = bpy.data.cameras.new("c"); cd.lens = 50
cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam
ctr = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, (mn.z + mx.z) / 2))
radius = max((mx - ctr).length, (ctr - mn).length)
view = argv[3] if len(argv) > 3 else "tq"
if view == "tq":
    direction = Vector((0.72, -0.86, 0.42)).normalized()
elif view == "front":
    direction = Vector((0.0, -1.0, 0.16)).normalized()
else:
    direction = Vector((-0.72, -0.86, 0.42)).normalized()
cam.location = ctr + direction * (radius * 2.6)
cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print("DBG_OK", out, mode)
