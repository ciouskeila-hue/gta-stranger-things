import bpy, addon_utils
print("Testing MPFB extension loading...")
try:
    bpy.ops.preferences.extension_refresh()
    print("Refreshed extensions")
except Exception as e:
    print("Refresh error:", e)

# Find mpfb in extensions
ext_name = "bl_ext.user_default.mpfb"
try:
    addon_utils.enable(ext_name)
    print("Successfully enabled extension:", ext_name)
except Exception as e:
    print("Enable error:", e)

if hasattr(bpy.ops, "mpfb"):
    print("MPFB operators:", [op for op in dir(bpy.ops.mpfb) if not op.startswith("_")])
else:
    print("bpy.ops.mpfb not found")