import bpy, os, bmesh
from mathutils import Vector

# Inspect hair objects
sys_dir = r"C:\Users\pc\gta-web\tools\mh_assets\sys\hair"
print("SYS HAIR:", os.listdir(sys_dir))

hair02_dir = r"C:\Users\pc\gta-web\tools\mh_assets\hair02\hair"
print("HAIR02 SAMPLE:", os.listdir(hair02_dir)[:10])