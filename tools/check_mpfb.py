import bpy, sys, addon_utils
print("=== PYTHON SYS PATH ===")
for p in sys.path:
    print(p)
try:
    import mpfb
    print("MPFB is importable!")
except Exception as e:
    print("MPFB import:", e)
installed = [mod.__name__ for mod in addon_utils.modules()]
print("Matched:", [x for x in installed if any(k in x.lower() for k in ["mpfb","human","make"])])