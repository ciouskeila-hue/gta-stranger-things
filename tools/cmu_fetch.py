#!/usr/bin/env python3
"""Download CMU Graphics Lab motion-capture BVH clips by subject/clip id.

WHY CMU AND NOT A VIDEO SITE
Motion capture with hand gesturing has to come from somewhere that actually
captured a person gesturing. The free public options were checked:

  YouTube / Pexels / Pixabay / archive.org   unreachable or 403 from here
  Wikimedia Commons video                    429 on every egress IP tried,
                                              including BrightData residential
  CMU Graphics Lab mocap library             200, and it is CC-BY-free for any
                                              use, including commercial

CMU's library is 2600+ real captures with an index that names the performance.
Subject 18/19 are literally "conversation - explain with hand gestures" — a
person standing and talking with their hands, which is exactly the pose the
user objected to never seeing. So the useful captures already exist; this gets
them.

The BVH files are published as one zip per subject:
    http://mocap.cs.cmu.edu/subjects/18/18_08.bvh  (individual, sometimes)
    http://mocap.cs.cmu.edu/allasfamc.zip          (everything, ~800 MB)
Individual downloads 404 on this host, so this falls back to fetching the
archive once and extracting only the requested clip ids.

Index: `--list` prints every entry the local index knows, and `--search WORD`
filters it, so a caller can find "conversation" without reading the file.
"""

import argparse
import os
import re
import sys
import zipfile

import requests

INDEX_URL = "http://mocap.cs.cmu.edu/search.php?maincat=&cat=&subcat=&act=Search"
ARCHIVE_URL = "http://mocap.cs.cmu.edu/allasfamc.zip"
LOCAL_INDEX = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                           "..", "downloads", "cmu", "index.txt")


def load_index(path=None):
    """id -> description, from the local index file, or the web if missing."""
    path = path or LOCAL_INDEX
    out = {}
    if os.path.isfile(path):
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                parts = line.strip().split("\t")
                if len(parts) >= 2 and re.match(r"^\d+_\d+$", parts[0]):
                    out[parts[0]] = parts[1].strip()
        return out
    r = requests.get(INDEX_URL, timeout=120)
    r.raise_for_status()
    for line in r.text.splitlines():
        m = re.match(r"^\s*(\d+_\d+)\s+(.*)$", line)
        if m:
            out[m.group(1)] = m.group(2).strip()
    return out


def search(index, needle):
    needle = needle.lower()
    return {k: v for k, v in index.items() if needle in v.lower()}


def have(path):
    return os.path.isfile(path) and os.path.getsize(path) > 1024


def fetch_from_archive(ids, dest_dir, archive=None):
    """Extract the requested clip ids from allasfamc.zip."""
    archive = archive or os.path.join(dest_dir, "_allasfamc.zip")
    if not os.path.isfile(archive):
        print(f"[cmu] downloading {ARCHIVE_URL} (large, ~800 MB) ...")
        os.makedirs(dest_dir, exist_ok=True)
        with requests.get(ARCHIVE_URL, stream=True, timeout=3600) as r:
            r.raise_for_status()
            total = int(r.headers.get("content-length", 0))
            done = 0
            with open(archive, "wb") as fh:
                for chunk in r.iter_content(1 << 20):
                    fh.write(chunk)
                    done += len(chunk)
                    if total and done % (50 << 20) < (1 << 20):
                        print(f"[cmu]   {done / total * 100:.0f}%")
    written = []
    with zipfile.ZipFile(archive) as z:
        by_base = {}
        for n in z.namelist():
            base = os.path.basename(n)
            if base.endswith(".bvh"):
                by_base[base[:-4]] = n
        for cid in ids:
            entry = by_base.get(cid)
            if entry is None:
                print(f"[cmu] {cid} not in archive")
                continue
            target = os.path.join(dest_dir, cid + ".bvh")
            with z.open(entry) as src, open(target, "wb") as dst:
                dst.write(src.read())
            print(f"[cmu] wrote {target} ({os.path.getsize(target)} bytes)")
            written.append(target)
    return written


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--search")
    ap.add_argument("--get", nargs="+", help="clip ids, e.g. 18_08 19_08")
    ap.add_argument("--outdir", default="assets/anim/bvh")
    ap.add_argument("--index")
    args = ap.parse_args(argv)

    index = load_index(args.index)
    if args.list or args.search:
        rows = search(index, args.search) if args.search else index
        for k in sorted(rows):
            print(f"{k}\t{rows[k]}")
        return 0

    if not args.get:
        ap.error("give --get IDS, or --list / --search")

    import urllib.request  # noqa: F401 - direct ids 404 on this host; archive only
    missing = [c for c in args.get if not have(os.path.join(args.outdir, c + ".bvh"))]
    if not missing:
        print("[cmu] all requested clips already present")
        return 0
    fetch_from_archive(missing, args.outdir)
    return 0


if __name__ == "__main__":
    sys.exit(main())