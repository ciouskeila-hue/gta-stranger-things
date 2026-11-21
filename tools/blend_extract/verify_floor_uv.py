"""Verify the planar UV and the predicted checker pixel period.

    blender --background <room.blend> --python verify_floor_uv.py

Prints the floor object's UV range and the pixel period the checker must have
in the bake image, so the PNG can be checked against a computed value rather
than against a guess.
"""
import bpy

from mathutils import Vector

CHECKER_SCALE = 1.0      # Checker Texture.Scale in the floor material
MAPPING_SCALE = 2.381    # Mapping.Scale on the XY plane

ob = bpy.data.objects.get("floor")
assert ob is not None, "no object named 'floor'"

# Reproduce what bake_materials.planar_uv would write.
mw = ob.matrix_world
pts = [mw @ v.co for v in ob.data.vertices]
xs = [p.x for p in pts]
ys = [p.y for p in pts]
w = max(xs) - min(xs)
d = max(ys) - min(ys)
print("floor world extent: %.4f x %.4f m" % (w, d))

period_m = 1.0 / (CHECKER_SCALE * MAPPING_SCALE)
print("checker period from the node graph: %.4f m" % period_m)
print("predicted px per luminance period at 2048: u=%.2f  v=%.2f"
      % (2048 * 2 * period_m / w, 2048 * 2 * period_m / d))
print("predicted px per single cell:              u=%.2f  v=%.2f"
      % (2048 * period_m / w, 2048 * period_m / d))

# Also report which faces exist, to see why the image has black notches.
areas = [p.area for p in ob.data.polygons]
print("faces=%d area=%.2f m^2 (extent area=%.2f)" % (
    len(ob.data.polygons), sum(areas), w * d))

# Checker node inputs, to prove the mapping scale used above is the real one.
mat = bpy.data.materials["floor"]
for n in mat.node_tree.nodes:
    if n.type == "MAPPING":
        print("Mapping scale:", [round(v, 4) for v in n.inputs["Scale"].default_value])
    if n.type == "TEX_CHECKER":
        print("Checker scale:", n.inputs["Scale"].default_value)
        print("Checker Color1:", [round(v, 4) for v in n.inputs["Color1"].default_value])
        print("Checker Color2:", [round(v, 4) for v in n.inputs["Color2"].default_value])