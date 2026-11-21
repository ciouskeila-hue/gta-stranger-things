#!/usr/bin/env python3
"""Harvest full-body human motion videos from Wikimedia Commons.

WHY COMMONS
Every file there is either public domain or CC-licensed with the licence stated
on the file page, and the API hands back a direct media URL -- no scraper, no
token, no terms-of-service problem. The alternative sources (Pexels, Coverr)
gate their CDN behind a signed URL, so a batch job breaks halfway through.

WHAT IT LOOKS FOR
The ExMR space needs ONE person, full body, in frame, for at least a couple of
seconds. So the search terms name actions rather than moods, and results are
filtered by duration and by container (`.webm`/`.ogv`/`.mp4` -- all of which the
space's own ffmpeg reads).

Writes a `clips.txt` in the `exmr_pipeline.py --batch` format:
    <direct_url> <output_name>
"""

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://commons.wikimedia.org/w/api.php"
UA = "gta-web-mocap/1.0 (local research; contact: local)"

# Action-shaped queries. Each one is a thing a body does that a cutscene needs:
# a gait, a gesture, a reaction, a weight shift.
QUERIES = [
    "filetype:video walking person full body",
    "filetype:video man walking street",
    "filetype:video woman walking street",
    "filetype:video people walking parade",
    "filetype:video dancer performing solo",
    "filetype:video folk dance performance",
    "filetype:video contemporary dance solo",
    "filetype:video ballet dancer performance",
    "filetype:video juggling performance person",
    "filetype:video interview person talking",
    "filetype:video speech person standing podium",
    "filetype:video person exercising stretch",
    "filetype:video yoga person practice",
    "filetype:video conductor orchestra",
    "filetype:video mime street performer",
    "filetype:video actor rehearsal stage",
    "filetype:video person waving crowd",
    "filetype:video march soldiers parade",
    "filetype:video worker carrying person",
    "filetype:video child running playground",
]

CATEGORIES = [
    "Category:Videos of dance",
    "Category:Videos of dancing",
    "Category:Videos of human walking",
    "Category:Videos of people",
    "Category:Videos of sports",
    "Category:Videos of music performances",
]

# A clip shorter than this cannot carry a gait cycle, and ExMR's own pipeline
# wants enough frames for the smoothing pass to have something to smooth.
MIN_SECONDS = 4.0
MAX_SECONDS = 60.0
MIN_BYTES = 200_000


## Commons throttles anonymous API clients hard: a burst of searches earns a
## 429 that lasts a minute or more, and the run then dies halfway with the
## candidate list only partially resolved. So every call is paced, and a 429
## backs off instead of being counted as a failure.
_MIN_INTERVAL = 0.9
_last_call = [0.0]


def api(params, tries=6):
    q = urllib.parse.urlencode(params)
    url = f"{API}?{q}"
    last = None
    for i in range(tries):
        gap = time.time() - _last_call[0]
        if gap < _MIN_INTERVAL:
            time.sleep(_MIN_INTERVAL - gap)
        _last_call[0] = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=45) as fh:
                return json.loads(fh.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code in (429, 503):
                wait = 5.0 * (i + 1)
                print(f"[harvest]   throttled, waiting {wait:.0f}s")
                time.sleep(wait)
                continue
        except Exception as exc:  # noqa: BLE001
            last = exc
    raise RuntimeError(f"api failed: {last}")


def search(query, limit=30):
    j = api({
        "action": "query", "format": "json", "list": "search",
        "srsearch": query, "srnamespace": "6", "srlimit": str(limit),
    })
    return [h["title"] for h in j.get("query", {}).get("search", [])]


def category(name, limit=50):
    j = api({
        "action": "query", "format": "json", "generator": "categorymembers",
        "gcmtitle": name, "gcmtype": "file", "gcmlimit": str(limit),
    })
    pages = j.get("query", {}).get("pages", {})
    return [p["title"] for p in pages.values() if p.get("title")]


def file_info(titles):
    """Batch-resolve titles to url/size/duration. Commons caps at 50 per call."""
    out = []
    for i in range(0, len(titles), 40):
        chunk = titles[i:i + 40]
        j = api({
            "action": "query", "format": "json", "titles": "|".join(chunk),
            "prop": "imageinfo",
            "iiprop": "url|size|mime|mediatype|extmetadata",
        })
        pages = j.get("query", {}).get("pages", {})
        for p in pages.values():
            ii = (p.get("imageinfo") or [{}])[0]
            if not ii:
                continue
            out.append({
                "title": p.get("title", ""),
                "url": ii.get("url", ""),
                "mime": ii.get("mime", ""),
                "size": ii.get("size", 0),
                "width": ii.get("width", 0),
                "height": ii.get("height", 0),
                "duration": ii.get("duration", 0),
            })
    return out


def slug(title):
    s = title
    s = re.sub(r"^File:", "", s)
    s = re.sub(r"\.[a-z0-9]+$", "", s, flags=re.I)
    s = re.sub(r"[^A-Za-z0-9]+", "_", s).strip("_").lower()
    return s[:48] or "clip"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="clips.txt")
    ap.add_argument("--max", type=int, default=40, help="max clips to emit")
    args = ap.parse_args(argv)

    seen = {}
    for q in QUERIES:
        try:
            titles = search(q)
        except Exception as exc:  # noqa: BLE001
            print(f"[harvest] search failed {q}: {exc}")
            continue
        print(f"[harvest] {q!r} -> {len(titles)} hits")
        for t in titles:
            seen.setdefault(t, q)
    for c in CATEGORIES:
        try:
            titles = category(c)
        except Exception as exc:  # noqa: BLE001
            print(f"[harvest] category failed {c}: {exc}")
            continue
        print(f"[harvest] {c!r} -> {len(titles)} files")
        for t in titles:
            seen.setdefault(t, c)

    titles = list(seen.keys())
    print(f"[harvest] resolving {len(titles)} candidate files")
    infos = []
    for i in range(0, len(titles), 40):
        try:
            infos.extend(file_info(titles[i:i + 40]))
        except Exception as exc:  # noqa: BLE001 - partial results still usable
            print(f"[harvest]   batch {i} failed: {exc}")
    print(f"[harvest] resolved {len(infos)} files")

    picked = []
    names = set()
    for it in infos:
        if not it["url"] or not it["mime"].startswith("video/"):
            continue
        if it["size"] < MIN_BYTES:
            continue
        dur = float(it["duration"] or 0)
        if dur and not (MIN_SECONDS <= dur <= MAX_SECONDS):
            continue
        # Portrait or square framing usually means a phone shot of a face, not
        # a body. Landscape is the reliable shape for full-body capture.
        if it["width"] and it["height"] and it["width"] < it["height"]:
            continue
        n = slug(it["title"])
        if n in names:
            continue
        names.add(n)
        picked.append((it["url"], n, dur, it["size"]))

    picked.sort(key=lambda r: -r[2])
    picked = picked[:args.max]

    if not picked:
        print("[harvest] nothing survived the filters")
        return 1

    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write("# url out_name   (harvested from Wikimedia Commons)\n")
        for url, n, dur, size in picked:
            fh.write(f"{url} {n}.bvh\n")

    print(f"[harvest] wrote {args.out} with {len(picked)} clips")
    for url, n, dur, size in picked:
        print(f"   {dur:6.1f}s {size/1e6:6.1f}MB  {n}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
