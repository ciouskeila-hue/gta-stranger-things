import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")

# Search for human creation / mesh creation operators in bpy.ops.mpfb
ops = [op for op in dir(bpy.ops.mpfb) if not op.startswith("_")]
human_ops = [op for op in ops if any(k in op.lower() for k in ["human", "create", "base", "mesh", "model", "rig", "clothes", "target"])]
print("Human creation / related ops:")
for op in human_ops:
    print("  ", op)