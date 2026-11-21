"""Per-texture alpha audit of every tree GLB in godot/assets/trees/.

For each GLB: parse the JSON chunk, walk materials, find each
baseColorTexture's image (embedded in the BIN chunk via bufferView), decode
it, and report:
  - pixel size and PNG/JPEG encoding
  - whether any pixel has alpha < 0.99
  - median alpha
  - fraction of pixels that are FULLY opaque green (g > r+10, g > b+10)
    at alpha > 0.9  -- i.e. a painted leaf-card background that will not be
    cut by the alpha scissor.

Run with: python.exe -I tools/tree_alpha.py [assets_dir]
"""
import io
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

DEFAULT_DIR = os.path.join(os.path.dirname(os.path.dirname(
    os.path.abspath(__file__))), "godot", "assets", "trees")


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67:
        raise ValueError("not a GLB: %s" % path)
    off = 12
    js = None
    binchunk = None
    while off < len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        off += 8
        chunk = data[off:off + clen]
        off += clen
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            binchunk = chunk
    return js, binchunk


def image_bytes(gltf, binchunk, image_index):
    img = gltf["images"][image_index]
    if "bufferView" in img:
        bv = gltf["bufferViews"][img["bufferView"]]
        start = bv.get("byteOffset", 0)
        return binchunk[start:start + bv["byteLength"]], img.get("mimeType", "")
    if "uri" in img and img["uri"].startswith("data:"):
        import base64
        head, b64 = img["uri"].split(",", 1)
        return base64.b64decode(b64), img.get("mimeType", "")
    return None, img.get("uri", "")


def audit(arr):
    """arr: HxWx4 uint8 or float. Returns dict of measured stats."""
    a = arr.astype(np.float32) / 255.0
    alpha = a[:, :, 3]
    rgb = a[:, :, :3]
    has_alpha = bool((alpha < 0.99).any())
    p50 = float(np.median(alpha))
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    green = (g > r + (10.0 / 255.0)) & (g > b + (10.0 / 255.0))
    opaque_green = green & (alpha > 0.9)
    return {
        "has_alpha": has_alpha,
        "alpha_p50": p50,
        "opaque_green_frac": float(opaque_green.mean()),
        "green_frac": float(green.mean()),
        "opaque_frac": float((alpha > 0.99).mean()),
    }


def main():
    base = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_DIR
    glbs = sorted(f for f in os.listdir(base) if f.lower().endswith(".glb"))
    rows = []
    for name in glbs:
        path = os.path.join(base, name)
        try:
            gltf, binchunk = read_glb(path)
        except Exception as exc:  # noqa: BLE001
            print("!! %s: parse failed: %s" % (name, exc))
            continue
        materials = gltf.get("materials", [])
        textures = gltf.get("textures", [])
        images = gltf.get("images", [])
        seen = set()
        for mi, mat in enumerate(materials):
            pbr = mat.get("pbrMetallicRoughness", {})
            bct = pbr.get("baseColorTexture")
            if not bct:
                continue
            tex_index = bct.get("index")
            if tex_index is None or tex_index >= len(textures):
                continue
            tex = textures[tex_index]
            image_index = tex.get("source")
            if image_index is None or image_index >= len(images):
                continue
            if image_index in seen:
                continue
            seen.add(image_index)
            raw, mime = image_bytes(gltf, binchunk, image_index)
            if not raw:
                print("!! %s mat%d: image %d has no embedded bytes (%s)"
                      % (name, mi, image_index, mime))
                continue
            try:
                im = Image.open(io.BytesIO(raw))
                im.load()
            except Exception as exc:  # noqa: BLE001
                print("!! %s mat%d: decode failed: %s" % (name, mi, exc))
                continue
            mode = im.mode
            rgba = im.convert("RGBA")
            arr = np.asarray(rgba, dtype=np.uint8)
            stats = audit(arr)
            rows.append({
                "glb": name,
                "mat": mat.get("name", "mat%d" % mi),
                "tex": tex.get("name", "tex%d" % tex_index),
                "img": images[image_index].get("name", "img%d" % image_index),
                "mime": mime or Image.MIME.get(im.format, im.format or "?"),
                "size": "%dx%d" % (arr.shape[1], arr.shape[0]),
                "src_mode": mode,
                **stats,
            })

    hdr = ("%-18s %-14s %-34s %-5s %-9s %-6s %-7s %-6s %-8s"
           % ("GLB", "material", "image", "mode", "size", "alpha?", "p50",
              "opq%", "opqGRN%"))
    print(hdr)
    print("-" * len(hdr))
    for r in rows:
        print("%-18s %-14s %-34s %-5s %-9s %-6s %-7.2f %-6.1f %-8.1f" % (
            r["glb"][:18], r["mat"][:14], r["img"][:34], r["src_mode"],
            r["size"], "YES" if r["has_alpha"] else "no", r["alpha_p50"],
            r["opaque_frac"] * 100.0, r["opaque_green_frac"] * 100.0))

    print()
    print("SUSPECT: opaque_green_frac > 15%% AND (no alpha below 0.99 or")
    print("         alpha_p50 >= 0.99) -> leaf card drawn with painted border")
    for r in rows:
        if r["opaque_green_frac"] > 0.15 and (not r["has_alpha"] or r["alpha_p50"] >= 0.99):
            print("  BROKEN  %-18s %-22s opqGRN=%.1f%% alpha_p50=%.2f has_alpha=%s"
                  % (r["glb"], r["img"], r["opaque_green_frac"] * 100.0,
                     r["alpha_p50"], r["has_alpha"]))


if __name__ == "__main__":
    main()
