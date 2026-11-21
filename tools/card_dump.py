"""Dump the atlas region sampled by individual leaf cards, so a card can be seen
at the resolution the GPU sees it. Also print each card's UV rect.

If cards sample a large slot of the atlas containing whole leaf clusters plus
gaps, they render as flat plates; if they sample a tight leaf patch, they read as
foliage.
"""
import io
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_alpha as T  # noqa: E402
from tree_geometry import accessor  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
DST = os.path.join(OUT, "cards")
os.makedirs(DST, exist_ok=True)


def get_atlas(gltf, binchunk, mi):
    bct = gltf["materials"][mi].get("pbrMetallicRoughness", {}).get("baseColorTexture")
    if not bct:
        return None
    tex = gltf["textures"][bct["index"]]
    raw, _ = T.image_bytes(gltf, binchunk, tex["source"])
    return Image.open(io.BytesIO(raw)).convert("RGBA") if raw else None


def main():
    name = sys.argv[1] if len(sys.argv) > 1 else "fir_sapling"
    gltf, binchunk = T.read_glb(os.path.join(T.DEFAULT_DIR, name + ".glb"))
    for mi, mesh in enumerate(gltf.get("meshes", [])):
        for pi, prim in enumerate(mesh.get("primitives", [])):
            mat = prim.get("material")
            if mat is None:
                continue
            mname = gltf["materials"][mat].get("name", "")
            if not any(k in mname for k in ("leaf", "leav", "foliage", "twig")):
                continue
            uv = accessor(gltf, binchunk, prim["attributes"]["TEXCOORD_0"])
            atlas = get_atlas(gltf, binchunk, mat)
            if atlas is None:
                continue
            aw, ah = atlas.size
            per = 6 if len(uv) % 6 == 0 else 4
            n = len(uv) // per
            print("%s prim%d %s: %d cards" % (name, pi, mname, n))
            for c in range(min(n, 12)):
                u = uv[c * per:(c + 1) * per]
                u0, v0 = u.min(axis=0)
                u1, v1 = u.max(axis=0)
                print("  card%-2d uv=(%.3f,%.3f)-(%.3f,%.3f) span=(%.2f,%.2f)"
                      % (c, u0, v0, u1, v1, u1 - u0, v1 - v0))
                x0, x1 = int(u0 * aw), int(u1 * aw)
                y0, y1 = int(v0 * ah), int(v1 * ah)
                reg = atlas.crop((x0, y0, max(x1, x0 + 4), max(y1, y0 + 4)))
                if reg.width < 8 or reg.height < 8:
                    continue
                reg.resize((256, 256), Image.NEAREST).save(
                        os.path.join(DST, "%s_p%d_card%02d.png" % (name, pi, c)))
            # A contact sheet of 6 cards.
            sheet = Image.new("RGB", (256 * 6, 256), (255, 0, 255))
            for c in range(min(n, 6)):
                u = uv[c * per:(c + 1) * per]
                u0, v0 = u.min(axis=0)
                u1, v1 = u.max(axis=0)
                x0, x1 = int(u0 * aw), int(u1 * aw)
                y0, y1 = int(v0 * ah), int(v1 * ah)
                if x1 - x0 < 2 or y1 - y0 < 2:
                    continue
                reg = atlas.crop((x0, y0, x1, y1)).resize((256, 256), Image.LANCZOS)
                bg = Image.new("RGB", (256, 256), (255, 0, 255))
                bg.paste(reg, (0, 0), reg)
                sheet.paste(bg, (c * 256, 0))
            sheet.save(os.path.join(DST, "%s_p%d_sheet.png" % (name, pi)))
            print("  wrote sheet %s_p%d_sheet.png" % (name, pi))


if __name__ == "__main__":
    main()