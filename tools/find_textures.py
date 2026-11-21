import bpy, os

base = r"C:\Users\pc\gta-web\tools\mh_assets"
sweater_diff = base + r"\shirts01\clothes\toigo_fisherman_sweater\textures\sweater_fisherman_diffuse.png"
sweater_norm = base + r"\shirts01\clothes\toigo_fisherman_sweater\textures\sweater_fisherman_normal.png"
pants_diff = base + r"\pants01\clothes\cortu_jeans_shorts\textures\jean_shorts_diff.png"
shoes_diff = base + r"\shoes01\clothes\toigo_ballet_flats\textures\BalletFlats.png"
hair_diff = base + r"\hair02\hair\elvs_adrienne_hair\textures\bob02_diffuse.png"

for p in [sweater_diff, sweater_norm, pants_diff, shoes_diff, hair_diff]:
    print(os.path.exists(p), p)
