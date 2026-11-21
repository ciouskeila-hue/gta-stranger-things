import bpy, os, glob
addon_path = bpy.utils.user_resource('EXTENSIONS')
print("Extension path:", addon_path)
for root, dirs, files in os.walk(r"C:\Users\pc\AppData\Roaming\Blender Foundation\Blender\4.5\extensions\user_default\mpfb"):
    target_files = [f for f in files if f.endswith(".target") or f.endswith(".npz")]
    if target_files:
        print(f"Dir {root}: {len(target_files)} target files, e.g. {target_files[:3]}")