import json
from pathlib import Path

p = Path("C:/Users/pc/gta-web/godot/assets/people/mike_fixed.glb")
data = p.read_bytes()
json_len = int.from_bytes(data[12:16], "little")
gltf = json.loads(data[20:20+json_len].decode("utf-8"))

print("Meshes:", len(gltf.get("meshes", [])))
for i, m in enumerate(gltf.get("meshes", [])):
    print(f"Mesh {i}: {m.get('name')}")
    for prim in m.get("primitives", []):
        print("  Attributes:", list(prim.get("attributes", {}).keys()))
        print("  Material:", prim.get("material"))
print("Materials:", len(gltf.get("materials", [])))
for i, mat in enumerate(gltf.get("materials", [])):
    print(f"Material {i}: {mat.get('name')} pbr={mat.get('pbrMetallicRoughness', {})}")
print("Images:", len(gltf.get("images", [])))
for i, img in enumerate(gltf.get("images", [])):
    print(f"Image {i}: {img.get('name')} uri={img.get('uri')}")
