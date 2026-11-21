"""Per-quad UV analysis.

For each mesh primitive, group triangles into quads (cards) by shared UV corners,
then report for every card the UV rectangle it samples and the mean alpha of the
atlas inside that rectangle. A card that maps the WHOLE atlas shows a dense,
mostly opaque block; a card that maps a small patch shows a sparse leaf shape.
That difference is the difference between "stack of boxes" and "tree".
"""
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_alpha as T  # noqa: E402
from tree_geometry import accessor  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")


def atlas_for(gltf, binchunk, mat_index):
    mat = gltf["materials"][mat_index]
    bct = mat.get("pbrMetallicRoughness", {}).get("baseColorTexture")
    if not bct:
        return None
    tex = gltf["textures"][bct["index"]]
    raw, _ = T.image_bytes(gltf, binchunk, tex["source"])
    if not raw:
        return None
    import io
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA"), dtype=np.float32)


def main():
    base = T.DEFAULT_DIR
    for name in sorted(f for f in os.listdir(base) if f.lower().endswith(".glb")):
        gltf, binchunk = T.read_glb(os.path.join(base, name))
        for mi, mesh in enumerate(gltf.get("meshes", [])):
            for pi, prim in enumerate(mesh.get("primitives", [])):
                if "TEXCOORD_0" not in prim.get("attributes", {}):
                    continue
                mat_i = prim.get("material")
                if mat_i is None:
                    continue
                mname = gltf["materials"][mat_i].get("name", "")
                if not any(k in mname for k in ("leaf", "leav", "foliage", "twig")):
                    continue
                uv = accessor(gltf, binchunk, prim["attributes"]["TEXCOORD_0"])
                pos = accessor(gltf, binchunk, prim["attributes"]["POSITION"])
                atlas = atlas_for(gltf, binchunk, mat_i)
                if atlas is None:
                    continue
                ah, aw = atlas.shape[:2]
                # Group vertices into cards by connected component of shared UV.
                # Simpler and robust: take every 4 vertices as a card when the
                # primitive is unindexed and the count divides by 4 (Godot writes
                # quads as 2 triangles = 6 verts, so use 6).
                n = len(uv)
                per = 6 if n % 6 == 0 else 4
                ncard = n // per
                areas = []
                alphas = []
                spans = []
                for c in range(ncard):
                    u = uv[c * per:(c + 1) * per]
                    u0, v0 = u.min(axis=0)
                    u1, v1 = u.max(axis=0)
                    du, dv = u1 - u0, v1 - v0
                    areas.append(du * dv)
                    spans.append(max(du, dv))
                    x0 = int(np.clip(u0 * aw, 0, aw - 1))
                    x1 = int(np.clip(u1 * aw, 1, aw))
                    y0 = int(np.clip(v0 * ah, 0, ah - 1))
                    y1 = int(np.clip(v1 * ah, 1, ah))
                    reg = atlas[y0:y1, x0:x1, 3] / 255.0
                    alphas.append(float((reg > 0.04).mean()) if reg.size else 0.0)
                areas = np.array(areas)
                alphas = np.array(alphas)
                spans = np.array(spans)
                p = pos[np.array([c * per for c in range(ncard)] +
                                 [min(c * per + 1, len(pos) - 1) for c in range(ncard)])]
                card_h = float(np.median(np.abs(p[:ncard, 1] - pos[0, 1]))) if ncard else 0
                print("%-18s prim%d %-22s cards=%-4d uvArea med=%.3f max=%.3f  "
                      "span med=%.2f  cover med=%.0f%%  >80%%cover: %.0f%%"
                      % (name[:-4], pi, mname[:22], ncard, np.median(areas),
                         areas.max(), np.median(spans), 100 * np.median(alphas),
                         100.0 * float((alphas > 0.8).mean())))


if __name__ == "__main__":
    main()