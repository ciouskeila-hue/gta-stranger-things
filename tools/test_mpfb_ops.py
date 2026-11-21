import bpy, addon_utils
ext_name = "bl_ext.user_default.mpfb"
try:
    addon_utils.enable(ext_name)
    print("Successfully enabled extension:", ext_name)
except Exception as e:
    print("Enable error:", e)

if hasattr(bpy.ops, "mpfb"):
    ops = [op for op in dir(bpy.ops.mpfb) if not op.startswith("_")]
    print(f"MPFB operators loaded: {len(ops)}")
    print("First 15 ops:", ops[:15])
else:
    print("bpy.ops.mpfb not found")