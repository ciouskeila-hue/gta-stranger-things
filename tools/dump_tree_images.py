"""Export every GLB-embedded image to tools/out/ so the atlases can be eyeballed,
and compare each against the same-named external PNG that ships beside the GLB.
"""
import hashlib
import io
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_alpha as T  # noqa: E402

BASE = T.DEFAULT_DIR
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools", "out")
os.makedirs(OUT, exist_ok=True)


def main():
    for name in sorted(f for f in os.listdir(BASE) if f.lower().endswith(".glb")):
        gltf, binchunk = T.read_glb(os.path.join(BASE, name))
        stem = name[:-4]
        for ii, img in enumerate(gltf.get("images", [])):
            raw, mime = T.image_bytes(gltf, binchunk, ii)
            if not raw:
                continue
            imname = img.get("name") or ("img%d" % ii)
            dst = os.path.join(OUT, "%s__%s.png" % (stem, imname))
            with open(dst, "wb") as f:
                f.write(raw)
            # Many GLBs name the image "foliage" while the file beside it is
            # "<stem>_foliage.png", so try both the literal name and the
            # stem-prefixed form before giving up.
            cands = []
            if imname.lower().endswith(".png"):
                cands.append(imname)
            else:
                cands.append(imname + ".png")
                cands.append("%s_%s.png" % (stem, imname))
                cands.append("%s_%s" % (stem, imname))
            ext = ""
            for c in cands:
                if os.path.exists(os.path.join(BASE, c)):
                    ext = os.path.join(BASE, c)
                    break
            note = ""
            if ext and os.path.exists(ext):
                with open(ext, "rb") as f:
                    edata = f.read()
                same = hashlib.sha256(edata).hexdigest() == hashlib.sha256(raw).hexdigest()
                try:
                    from PIL import Image
                    ei = Image.open(io.BytesIO(edata)).convert("RGBA")
                    gi = Image.open(io.BytesIO(raw)).convert("RGBA")
                    e_alpha = ei.size == gi.size and any(
                        p[3] < 250 for p in ei.getdata()) if ei.size == gi.size else "size-diff"
                except Exception as exc:  # noqa: BLE001
                    e_alpha = "err:%s" % exc
                note = " | external %s identical=%s ext_has_alpha=%s" % (
                    os.path.basename(ext), same, e_alpha)
            print("%-18s img%d %-34s -> %s%s" % (stem, ii, imname,
                                                os.path.basename(dst), note))


if __name__ == "__main__":
    main()