import bpy, addon_utils
print("Testing MPFB addon loading in Blender...")
try:
    addon_utils.enable("mpfb")
    print("MPFB enabled successfully via addon_utils!")
except Exception as e:
    print("Enable failed:", e)

# Test MPFB ops
import mpfb
print("MPFB package version:", getattr(mpfb, "__version__", "unknown"))
print("Registered mpfb operators:", [op for op in dir(bpy.ops.mpfb) if not op.startswith("_")])