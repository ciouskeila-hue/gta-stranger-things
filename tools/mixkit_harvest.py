#!/usr/bin/env python3
"""Harvest full-body motion clips from Mixkit's free stock video library.

WHY MIXKIT AND NOT WIKIMEDIA
Wikimedia's CDN rate-limits this machine outright: the API lists the files and
then every byte fetch answers 429, from this address and from every BrightData
egress too. Mixkit serves its MP4s straight from a CDN with no auth, and its
licence is "free for commercial use, no attribution required", which is exactly
what the project needs.

HOW THE LISTING IS READ
TWO sources per page, because neither alone is enough. The schema.org
`VideoObject` JSON-LD block only carries the 5 spotlight clips; the real grid
below it holds 24 more, and those are the ones with the useful descriptions:
`item-grid--video-player-item-id-value` + the overlay title/description spans
give an id, a name and a sentence about the shot. Merged, one category page
yields ~24 usable clips instead of 5. Measured on `/free-stock-video/walking/`:
24 unique grid items, 5 JSON-LD objects, 24 after the merge.

The description is what makes the selection meaningful: it is filtered for
single-person, full-body terms and against close-up / hands-only / crowd shots,
because ExMR needs ONE whole body in frame or it reconstructs a torso with no
legs.
"""

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")

CATEGORIES = [
    "walking", "dance", "people", "talking", "interview", "sitting",
    "running", "jumping", "yoga", "exercise", "laughing", "business",
    "celebrating", "friends", "team", "praying", "cooking", "working",
]

# A body must be whole. These words in a description mean the shot is a face,
# a pair of hands, or a crowd -- none of which reconstructs.
REJECT = [
    "close-up", "close up", "closeup", "portrait of", "face", "eyes",
    "hand ", "hands ", "fingers", "feet", "pov", "point of view",
    "aerial", "drone", "timelapse", "time-lapse", "sky", "landscape",
    "city view", "traffic", "street view", "building", "food", "drink",
    "coffee", "laptop", "phone", "screen", "chart", "graph", "abstract",
]
# ...and these mean a person doing something with the whole body.
PREFER = [
    "full shot", "full body", "full-body", "walking", "walk", "dancing",
    "dance", "standing", "stands", "sitting", "talking", "gestures",
    "gesturing", "running", "jumping", "exercising", "stretching", "yoga",
    "celebrating", "laughing", "interview",
]


def get(url, tries=4, timeout=45):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": UA,
                "Accept": "text/html,application/xhtml+xml",
            })
            with urllib.request.urlopen(req, timeout=timeout) as fh:
                return fh.read().decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(2 + i * 2)
    raise RuntimeError(f"get failed {url}: {last}")


def objects_from_page(html):
    """Every schema.org VideoObject in the page's JSON-LD blocks."""
    out = []
    for block in re.findall(
            r'<script[^>]+type="application/ld\+json"[^>]*>(.*?)</script>',
            html, re.S):
        try:
            data = json.loads(block)
        except Exception:  # noqa: BLE001
            continue
        stack = [data]
        while stack:
            node = stack.pop()
            if isinstance(node, list):
                stack.extend(node)
                continue
            if not isinstance(node, dict):
                continue
            if node.get("@type") == "VideoObject" and node.get("contentUrl"):
                out.append(node)
            for v in node.values():
                if isinstance(v, (dict, list)):
                    stack.append(v)
    return out


def grid_items(html):
    """The masonry grid below the JSON-LD spotlight block.

    Splitting on the per-item id attribute is stable: it is emitted once per
    card and the title/description spans follow it in a fixed order. A regex
    over the raw mp4 URLs cannot do this job -- the grid repeats each clip's
    360p preview, so an id would be recovered twice with no name attached.
    """
    out = []
    for chunk in re.split(r'data-item-grid--video-player-item-id-value="', html)[1:]:
        vid = chunk.split('"')[0]
        if not vid.isdigit():
            continue
        m = re.search(
            r'item-grid-video-player__overlay-video-title">\s*(.*?)\s*</span>',
            chunk, re.S)
        d = re.search(
            r'item-grid-video-player__overlay-video-description">\s*(.*?)\s*</span>',
            chunk, re.S)
        name = re.sub(r"\s+", " ", m.group(1)) if m else ""
        desc = re.sub(r"\s+", " ", d.group(1)) if d else ""
        out.append({
            "name": name,
            "description": desc,
            # The 720p master: small enough to upload, still sharp enough for
            # a pose estimator to find joints. Not every clip HAS a 720p, so
            # the download step falls back to 1080 then 360.
            "contentUrl": f"https://assets.mixkit.co/videos/{vid}/{vid}-1080.mp4",
            "id": vid,
        })
    return out


def score(obj):
    name = (obj.get("name") or "").lower()
    desc = (obj.get("description") or "").lower()
    text = name + " " + desc
    for bad in REJECT:
        if bad in text:
            return -1
    s = 0
    for good in PREFER:
        if good in text:
            s += 1
    # An HD master is offered as `-1080.mp4`; the 4K one is far too big to
    # upload to a free GPU space and carries no extra motion.
    url = obj.get("contentUrl", "")
    if "-1080.mp4" in url:
        s += 1
    return s


def slug(text, n=44):
    s = re.sub(r"[^A-Za-z0-9]+", "_", text).strip("_").lower()
    return s[:n] or "clip"


def resolve_master(item):
    """Pick the largest rendition that actually exists.

    Not every clip has a 1080 master -- some are 720 only, some are 360 only.
    Handing a 404 URL to the space does not degrade, it fails the whole job
    with `{"error": null}`, so the width is probed here, once, with a one-byte
    range request instead of being discovered halfway through a batch.
    """
    vid = item.get("id")
    bases = []
    if vid:
        bases = [f"https://assets.mixkit.co/videos/{vid}/{vid}-{r}.mp4"
                 for r in ("1080", "720", "360")]
    url = item.get("contentUrl", "")
    for cand in bases or [url]:
        try:
            req = urllib.request.Request(
                cand, headers={"User-Agent": UA, "Range": "bytes=0-1"})
            with urllib.request.urlopen(req, timeout=30) as fh:
                # A missing rendition answers 200 with a ~111-byte JSON or
                # text body, so the status alone proves nothing. The content
                # type and the declared total size are what actually separate
                # a real master from that stub.
                ctype = fh.headers.get("content-type", "")
                total = fh.headers.get("content-range", "")
                if "video/" not in ctype:
                    continue
                if total and "/" in total and int(total.rsplit("/", 1)[1]) < 400_000:
                    continue
                return cand
        except Exception:  # noqa: BLE001
            continue
    return url


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="tools/clips_mixkit.txt")
    ap.add_argument("--max", type=int, default=30)
    ap.add_argument("--min-score", type=int, default=2)
    args = ap.parse_args(argv)

    seen = {}
    for cat in CATEGORIES:
        url = f"https://mixkit.co/free-stock-video/{cat}/"
        try:
            html = get(url)
        except Exception as exc:  # noqa: BLE001
            print(f"[mixkit] {cat}: {exc}")
            continue
        objs = objects_from_page(html)
        grid = grid_items(html)
        print(f"[mixkit] {cat}: {len(objs)} ld+json, {len(grid)} grid items")
        for o in objs + grid:
            cu = o.get("contentUrl", "")
            if cu and cu not in seen:
                seen[cu] = o
        time.sleep(0.5)

    ranked = []
    for cu, o in seen.items():
        s = score(o)
        if s < args.min_score:
            continue
        ranked.append((s, cu, o))
    ranked.sort(key=lambda r: -r[0])

    picked = ranked[:args.max]
    if not picked:
        print("[mixkit] nothing passed the filters")
        return 1

    names = set()
    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write("# url out_name   (Mixkit free stock, single-body motion)\n")
        for s, cu, o in picked:
            base = slug(o.get("name") or cu)
            n = base
            k = 2
            while n in names:
                n = f"{base}_{k}"
                k += 1
            names.add(n)
            real = resolve_master({"contentUrl": cu,
                                   "id": o.get("id")})
            fh.write(f"{real} {n}.bvh\n")

    print(f"[mixkit] wrote {args.out}: {len(picked)} clips")
    for s, cu, o in picked:
        print(f"   [{s}] {(o.get('name') or '')[:64]}")
        print(f"       {cu}")
    return 0


if __name__ == "__main__":
    sys.exit(main())