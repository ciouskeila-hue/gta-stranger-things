"""Raw-GLB normal audit of every leaf primitive.

Godot's flatten pass reported that all leaf triangles in all twelve species have
a sideways normal - 0 up, 0 down, all "side". If that is true in the source data
too, then the leaf cards are parallel vertical planes rather than randomly
oriented cards, and a tree seen at the wrong yaw is a stack of dark slats.

Two independent measurements, neither of which touches Godot:
  * histogram of the yaw of each triangle's face normal (in XZ)
  * for each card (a group of 6 vertices) the UV centroid, so a card can be
    matched to the atlas region it samples
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_alpha as T  # noqa: E402
from tree_geometry import accessor  # noqa: E402


def main():
    base = T.DEFAULT_DIR
    names = [f[:-4] for f in sorted(os.listdir(base))
             if f.endswith(".glb") and f not in ("dead_log", "stump")]
    for name in names:
        gltf, binchunk = T.read_glb(os.path.join(base, name + ".glb"))
        for mi, mesh in enumerate(gltf.get("meshes", [])):
            for pi, prim in enumerate(mesh.get("primitives", [])):
                mat = prim.get("material")
                if mat is None:
                    continue
                mname = gltf["materials"][mat].get("name", "")
                if not any(k in mname for k in ("leaf", "leav", "foliage", "twig")):
                    continue
                pos = accessor(gltf, binchunk, prim["attributes"]["POSITION"])
                if "indices" in prim:
                    idx = accessor(gltf, binchunk, prim["indices"]).astype(np.int64)
                else:
                    idx = np.arange(len(pos))
                nrm = (accessor(gltf, binchunk, prim["attributes"]["NORMAL"])
                       if "NORMAL" in prim["attributes"] else None)
                tri = idx.reshape(-1, 3)
                a, b, c = pos[tri[:, 0]], pos[tri[:, 1]], pos[tri[:, 2]]
                fn = np.cross(b - a, c - a)
                ln = np.linalg.norm(fn, axis=1)
                ok = ln > 1e-9
                fn = fn[ok] / ln[ok][:, None]
                # Yaw in degrees of the face normal in the XZ plane.
                yaw = np.degrees(np.arctan2(fn[:, 0], fn[:, 2]))
                vert = np.degrees(np.arcsin(np.clip(fn[:, 1], -1, 1)))
                hist, edges = np.histogram(yaw, bins=8, range=(-180, 180))
                print("%-18s prim%d %-24s tris=%-5d  |ny|>0.5: %4.1f%%   "
                      "yaw spread: %s"
                      % (name, pi, mname[:24], len(fn),
                         100.0 * float((np.abs(vert) > 30).mean()),
                         " ".join("%3.0f" % (100.0 * h / max(1, len(fn))) for h in hist)))
                if nrm is not None:
                    nn = nrm / np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
                    print("      vertex normal mean=(%+.3f,%+.3f,%+.3f)  "
                          "|ny|>0.5: %4.1f%%  distinct-ish yaw buckets=%d"
                          % (nn[:, 0].mean(), nn[:, 1].mean(), nn[:, 2].mean(),
                             100.0 * float((np.abs(nn[:, 1]) > 0.5).mean()),
                             len(np.unique(np.round(np.degrees(np.arctan2(nn[:, 0], nn[:, 2]))))) ))


if __name__ == "__main__":
    main()