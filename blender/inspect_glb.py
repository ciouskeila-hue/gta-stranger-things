"""inspect_glb.py - dump GLB JSON header stats (run with venv python -I)."""
import json
import os
import struct

G = r"C:\Users\pc\gta-web\godot\assets\buildings"
NAMES = ["shop_main_street", "shop_corner_diner", "shop_grocery",
         "shop_arcade", "public_police_station"]

for n in NAMES:
    p = os.path.join(G, n + ".glb")
    d = open(p, "rb").read()
    jl = struct.unpack("<I", d[12:16])[0]
    j = json.loads(d[20:20 + jl].decode("utf-8"))
    mats = j.get("materials", [])
    blend = [m["name"] for m in mats if m.get("alphaMode") == "BLEND"]
    em = [(m["name"], m["extensions"]["KHR_materials_emissive_strength"]["emissiveStrength"])
          for m in mats if "KHR_materials_emissive_strength" in m.get("extensions", {})]
    imgs = j.get("images", [])
    prims = sum(len(m.get("primitives", [])) for m in j.get("meshes", []))
    nodes = len(j.get("nodes", []))
    print("%-24s mats=%2d prims=%2d nodes=%d images=%d"
          % (n, len(mats), prims, nodes, len(imgs)))
    print("    extUsed:", j.get("extensionsUsed", []))
    print("    images :", [(i.get("name"), i.get("mimeType"), i.get("bufferView"))
                          for i in imgs])
    print("    blend  :", blend)
    print("    emissive:", em)