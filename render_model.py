"""Render a turntable of a mesh so the result can be judged visually.

  blender.exe -b --python render_model.py -- <model> <out.png> [height_m] [views]

Also writes the base-colour texture next to the PNG so the art can be checked
independently of the render.
"""
import bpy, sys, os, math
from mathutils import Vector

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
src = os.path.abspath(args[0])
out = os.path.abspath(args[1])
height_m = float(args[2]) if len(args) > 2 else 1.5
nviews = int(args[3]) if len(args) > 3 else 4

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
ext = os.path.splitext(src)[1].lower()
if ext == ".fbx":
    bpy.ops.import_scene.fbx(filepath=src)
elif ext in (".glb", ".gltf"):
    bpy.ops.import_scene.gltf(filepath=src)
else:
    raise SystemExit("unsupported " + ext)

meshes = [o for o in sc.objects if o.type == "MESH"]
# normalise: uniform scale to requested height, feet on the floor, facing -Y
ws = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
minz = min(w.z for w in ws)
maxz = max(w.z for w in ws)
minx = min(w.x for w in ws); maxx = max(w.x for w in ws)
miny = min(w.y for w in ws); maxy = max(w.y for w in ws)
cur = maxz - minz
s = height_m / cur if cur > 1e-6 else 1.0
root = bpy.data.objects.new("root", None)
sc.collection.objects.link(root)
for o in meshes:
    o.parent = root
root.scale = (s, s, s)
root.location = (-s * (minx + maxx) / 2, -s * (miny + maxy) / 2, -s * minz)
bpy.context.view_layer.update()

# dump texture for inspection
for im in bpy.data.images:
    if im.size[0] > 16 and im.filepath:
        try:
            im.filepath_raw = os.path.splitext(out)[0] + "_tex.png"
            im.file_format = "PNG"
            im.save()
            print("texture ->", im.filepath_raw, im.size[:])
        except Exception as e:
            print("texture save failed:", e)

# lights + neutral studio
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.06, 0.08, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 1.0

def add_area(name, loc, energy, size=2.0):
    d = bpy.data.lights.new(name, "AREA")
    d.energy = energy
    d.size = size
    ob = bpy.data.objects.new(name, d)
    sc.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector((0, 0, height_m * 0.55)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return ob

add_area("key", (1.6, -2.2, 2.4), 900)
add_area("fill", (-2.0, -1.2, 1.4), 320)
add_area("rim", (0.0, 2.4, 2.2), 500)

cam_d = bpy.data.cameras.new("cam")
cam_d.lens = 60
cam = bpy.data.objects.new("cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam

sc.render.engine = "BLENDER_EEVEE_NEXT" if hasattr(bpy.types, "RenderEngine") else "BLENDER_EEVEE"
try:
    sc.render.engine = "BLENDER_EEVEE_NEXT"
except Exception:
    sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x = 420
sc.render.resolution_y = 720
sc.render.film_transparent = False
sc.view_settings.view_transform = "Standard"

target = Vector((0, 0, height_m * 0.52))
r = height_m * 1.55
tiles = []
for i in range(nviews):
    a = math.radians(-90 + i * (360.0 / nviews))   # start at front (-Y)
    cam.location = target + Vector((r * math.cos(a), r * math.sin(a), height_m * 0.10))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(os.path.dirname(out), "view_%d.png" % i)
    bpy.ops.render.render(write_still=True)
    tiles.append(sc.render.filepath)
print("rendered", tiles)