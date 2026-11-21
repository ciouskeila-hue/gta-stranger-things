"""Render a rigged GLB in its bind pose and in a walk pose, side by side.

  blender.exe -b --python render_rig.py -- <model.glb> <outdir> [height_m]

The walk pose is the same delta the game applies (thigh swing, knee bend, arm
swing), so this is what the character will look like in motion.
"""
import bpy, sys, os, math, json
from mathutils import Vector, Quaternion

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
src = os.path.abspath(args[0])
outdir = os.path.abspath(args[1])
H = float(args[2]) if len(args) > 2 else 1.45
os.makedirs(outdir, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene

meshes = [o for o in sc.objects if o.type == "MESH"]
rigs = [o for o in sc.objects if o.type == "ARMATURE"]
print("meshes", [o.name for o in meshes])
print("rigs", [(o.name, len(o.data.bones)) for o in rigs])
if rigs:
    print("bones:", ", ".join(b.name for b in rigs[0].data.bones))

# --- studio -------------------------------------------------------------
world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.06, 0.08, 1)

def area(name, loc, energy, size=2.0):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size
    ob = bpy.data.objects.new(name, d); sc.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector((0, 0, H * 0.55)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()

area("key", (1.6, -2.2, 2.4), 900)
area("fill", (-2.0, -1.4, 1.4), 340)
area("rim", (0.0, 2.4, 2.2), 520)

cam_d = bpy.data.cameras.new("cam"); cam_d.lens = 62
cam = bpy.data.objects.new("cam", cam_d); sc.collection.objects.link(cam); sc.camera = cam
sc.render.engine = "BLENDER_EEVEE_NEXT"
sc.render.resolution_x = 460
sc.render.resolution_y = 760
sc.view_settings.view_transform = "Standard"

target = Vector((0, 0, H * 0.52))
R = H * 1.6

def shoot(name, angle_deg, dist=R):
    a = math.radians(angle_deg)
    cam.location = target + Vector((dist * math.sin(a), -dist * math.cos(a), H * 0.10))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(outdir, name + ".png")
    bpy.ops.render.render(write_still=True)

shoot("bind_front", 0)
shoot("bind_side", 70)
shoot("bind_back", 180)

# --- walk pose ----------------------------------------------------------
if rigs:
    rig = rigs[0]
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    pb = rig.pose.bones

    def rot(name, x=0.0, y=0.0, z=0.0):
        b = pb.get(name)
        if not b:
            print("missing bone", name); return
        b.rotation_mode = "XYZ"
        b.rotation_euler = (x, y, z)

    # a mid-stride frame, matching poseRig()'s amplitudes
    rot("upperleg_l", 0.45)
    rot("upperleg_r", -0.45)
    rot("lowerleg_l", -0.30)
    rot("lowerleg_r", -0.05)
    rot("upperarm_l", 0.38)
    rot("upperarm_r", -0.38)
    rot("lowerarm_l", -0.30)
    rot("lowerarm_r", -0.30)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()
    shoot("walk_front", 0)
    shoot("walk_side", 70)