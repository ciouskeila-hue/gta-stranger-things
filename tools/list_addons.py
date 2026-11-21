import addon_utils
modules = [mod.__name__ for mod in addon_utils.modules()]
print("ALL ADDONS COUNT:", len(modules))
human_addons = [m for m in modules if any(k in m.lower() for k in ["human", "mesh", "extra", "sculpt", "rig", "skin", "face", "cloth"])]
print("FILTERED ADDONS:")
for a in sorted(human_addons):
    print("  ", a)