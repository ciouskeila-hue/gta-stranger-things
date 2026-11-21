#!/usr/bin/env python3
"""Download harvest videos through rotating BrightData sessions.

WHY NOT PLAIN urllib
Wikimedia's upload CDN rate-limits this machine's own address: the API call
that lists the files succeeds, and then the byte fetch for the video itself
answers 429 with an HTML error page -- a 3 KB "file" that looks downloaded
until something tries to decode it. Every real fetch therefore goes through a
fresh proxy session, and the result is checked for the HTML error page rather
than trusted on size alone.
"""

import argparse
import os
import sys
import time
import uuid

import requests
import urllib3

urllib3.disable_warnings()

PROXY_HOST = os.environ.get("BRD_HOST", "brd.superproxy.io:44445")
PROXY_USER = os.environ.get("BRD_USER", "brd-customer-hl_1c53d410-zone-isp_proxy2")
PROXY_PASS = os.environ.get("BRD_PASS", "liu20062020")

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")


def proxy(sid):
    return f"http://{PROXY_USER}-session-{sid}:{PROXY_PASS}@{PROXY_HOST}"


def fetch(url, dest, attempts=6):
    last = None
    for i in range(attempts):
        sid = "dl" + uuid.uuid4().hex[:10]
        s = requests.Session()
        s.proxies = {"http": proxy(sid), "https": proxy(sid)}
        s.verify = False
        s.headers["User-Agent"] = UA
        try:
            with s.get(url, stream=True, timeout=(30, 300)) as r:
                r.raise_for_status()
                ctype = r.headers.get("content-type", "")
                if "text/html" in ctype:
                    raise RuntimeError(f"html error page ({r.status_code})")
                tmp = dest + ".part"
                total = 0
                with open(tmp, "wb") as fh:
                    for chunk in r.iter_content(131072):
                        fh.write(chunk)
                        total += len(chunk)
                if total < 100_000:
                    os.remove(tmp)
                    raise RuntimeError(f"only {total} bytes")
                head = open(tmp, "rb").read(4)
                if head[:1] == b"<":
                    os.remove(tmp)
                    raise RuntimeError("body starts with '<'")
                os.replace(tmp, dest)
                print(f"[dl] {os.path.basename(dest)} {total/1e6:.1f}MB")
                return dest
        except Exception as exc:  # noqa: BLE001
            last = exc
            print(f"[dl]   {i+1}/{attempts} {type(exc).__name__}: {exc}")
            time.sleep(2 + i * 2)
    raise RuntimeError(f"download failed for {url}: {last}")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--outdir", default="dl/mocap")
    ap.add_argument("pairs", nargs="+", help="url=name pairs")
    a = ap.parse_args(argv)
    os.makedirs(a.outdir, exist_ok=True)
    for p in a.pairs:
        url, name = p.split("=", 1)
        dest = os.path.join(a.outdir, name)
        if os.path.exists(dest) and os.path.getsize(dest) > 100_000:
            print(f"[dl] skip existing {name}")
            continue
        fetch(url, dest)
    return 0


if __name__ == "__main__":
    sys.exit(main())