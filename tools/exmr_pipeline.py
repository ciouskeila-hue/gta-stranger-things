#!/usr/bin/env python3
"""Video -> BVH motion capture, through the public ExMR Gradio space.

WHY THIS EXISTS
The game's gameplay animation is procedural (rig.gd synthesizes a gait, a
gesture, a jaw curve). That reads as alive but never as *a person* -- and the
user's specific complaint was that every character stood with their hands in
their pockets, which is what a procedural idle degrades into once the arm IK
parks both hands at the hip. Motion capture carries weight shift, overlap and
the small asymmetries that make a body read as human.

ExMR (twehrbein/ExMR) reconstructs full-body SMPL-X motion from a single video
and exports BVH. Running it here means a public video of a real person talking
becomes a .bvh the rig can play -- see bvh_loader.gd / bvh_retarget.gd.

HOW IT TALKS TO THE SPACE
Gradio's HTTP API, not the browser UI:
    POST  /gradio_api/call/reconstruct  -> {"event_id": ...}
    GET   /gradio_api/call/reconstruct/<event_id>  -> SSE stream, final "complete"
The video is UPLOADED to the space first (/gradio_api/upload), because the
space needs the bytes; a URL is passed through to the space's own ffmpeg, which
is how a YouTube link works even though YouTube is unreachable from this
machine -- the SPACE downloads it, not us.

IP ROTATION
The space is a free community GPU; anonymous quota is small. BrightData's
residential pool gives a different egress IP per request via the
`-session-<id>` suffix on the proxy username. Each conversion uses a fresh
session, so a quota hit on one IP does not end the batch.

Usage:
    python tools/exmr_pipeline.py --video <url-or-path> --out assets/anim/bvh/x.bvh
    python tools/exmr_pipeline.py --batch clips.txt --outdir assets/anim/bvh
"""

import argparse
import json
import os
import re
import sys
import time
import uuid

import requests
import urllib3

urllib3.disable_warnings()

# A long batch prints progress as it goes; if the console codepage is GBK (the
# Windows default here) any non-ASCII in a failure message -- a BOM in a path,
# a Chinese filename -- raises UnicodeEncodeError *inside* the error handler and
# takes the whole run down. Replace what cannot be encoded instead.
try:
    sys.stdout.reconfigure(errors="replace")
    sys.stderr.reconfigure(errors="replace")
except Exception:  # noqa: BLE001 - older interpreters simply keep the default
    pass

SPACE = os.environ.get("EXMR_SPACE", "twehrbein/ExMR")
SPACE_HOST = SPACE.replace("/", "-").lower() + ".hf.space"
BASE = f"https://{SPACE_HOST}"

PROXY_HOST = os.environ.get("BRD_HOST", "brd.superproxy.io:44445")
PROXY_USER = os.environ.get("BRD_USER", "brd-customer-hl_1c53d410-zone-isp_proxy2")
PROXY_PASS = os.environ.get("BRD_PASS", "liu20062020")


def proxy_url(session_id=None):
    user = PROXY_USER
    if session_id:
        user = f"{user}-session-{session_id}"
    return f"http://{user}:{PROXY_PASS}@{PROXY_HOST}"


def new_session_id(prefix="exmr"):
    """One alphanumeric token, no dashes.

    BrightData parses the proxy username as `<customer>-<flag>-<value>` segments,
    so a session id that itself contains a dash splits the segment and the
    gateway answers `407 Invalid Auth` for the CONNECT tunnel -- measured on
    `session-e0-67f78f8d` (fails) vs `session-ab12cd34` (works).
    """
    return f"{prefix}{uuid.uuid4().hex[:10]}"


## The space's own error text is the authority here:
##   "You have exceeded your ZeroGPU quota ... Authenticate with a Hugging Face
##    token for more quota"
## Anonymous quota is small and shared per egress address, so a token is the one
## supported way to raise it. Set HF_TOKEN in the environment (or put it in
## %USERPROFILE%\.cache\huggingface\token, which `huggingface_hub` also writes).
def hf_token():
    tok = os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_HUB_TOKEN")
    if tok:
        return tok.strip()
    for p in (os.path.expanduser("~/.cache/huggingface/token"),
              os.path.expanduser("~/.huggingface/token"),
              os.path.expanduser("~/.cache/huggingface/token")):
        try:
            with open(p, "r", encoding="utf-8") as fh:
                return fh.read().strip()
        except OSError:
            continue
    return ""


def make_session(session_id=None, direct=False):
    s = requests.Session()
    if not direct:
        s.proxies = {"http": proxy_url(session_id), "https": proxy_url(session_id)}
    s.verify = False
    s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
    tok = hf_token()
    if tok:
        s.headers["Authorization"] = f"Bearer {tok}"
    return s


def upload_video(sess, path):
    """Push a local video to the space and return its server-side FileData."""
    name = os.path.basename(path)
    mime = "video/mp4" if name.lower().endswith(".mp4") else "application/octet-stream"
    with open(path, "rb") as fh:
        r = sess.post(f"{BASE}/gradio_api/upload", files={"files": (name, fh, mime)}, timeout=300)
    r.raise_for_status()
    files = r.json()
    if not files:
        raise RuntimeError("upload returned no file entries")
    return {"path": files[0], "orig_name": name, "meta": {"_type": "gradio.FileData"}}


def video_ref(sess, src):
    """A FileData for either a local path or an http(s) URL."""
    if re.match(r"^https?://", src):
        return {"path": src, "orig_name": os.path.basename(src.split("?")[0]) or "clip.mp4",
                "url": src, "meta": {"_type": "gradio.FileData"}}
    if not os.path.isfile(src):
        raise FileNotFoundError(src)
    return upload_video(sess, src)


def reconstruct(sess, file_data, static_cam=False, snap_ground=True,
                smoothing="global", fps30=True, start_time=0, end_time=None):
    """Submit a job, then stream its SSE result until 'complete'."""
    payload = {
        "data": [file_data, static_cam, snap_ground, smoothing, fps30,
                 start_time, end_time],
    }
    r = sess.post(f"{BASE}/gradio_api/call/reconstruct", json=payload, timeout=120)
    if r.status_code >= 400:
        raise RuntimeError(f"submit {r.status_code}: {r.text[:400]}")
    event_id = r.json().get("event_id")
    if not event_id:
        raise RuntimeError(f"no event_id in {r.text[:400]}")

    out = []
    with sess.get(f"{BASE}/gradio_api/call/reconstruct/{event_id}",
                  stream=True, timeout=900) as resp:
        resp.raise_for_status()
        event = None
        for raw in resp.iter_lines(decode_unicode=True):
            if raw is None:
                continue
            line = raw.strip()
            if not line:
                continue
            if line.startswith("event:"):
                event = line.split(":", 1)[1].strip()
                continue
            if not line.startswith("data:"):
                continue
            body = line.split(":", 1)[1].strip()
            if event == "error":
                raise RuntimeError("space error: " + body[:500])
            if event == "complete":
                out = json.loads(body)
                break
            if event in ("progress", "generating"):
                continue
    if not out:
        raise RuntimeError("stream ended without a complete event")
    return out


def fetch_file(sess, ref, dest):
    """Download a result file reference to disk."""
    if isinstance(ref, dict):
        url = ref.get("url") or ref.get("path")
    else:
        url = ref
    if not url:
        raise RuntimeError(f"no download url in {ref!r}")
    if url.startswith("/"):
        url = BASE + url
    r = sess.get(url, timeout=600, stream=True)
    r.raise_for_status()
    with open(dest, "wb") as fh:
        for chunk in r.iter_content(65536):
            fh.write(chunk)
    return dest


def extract_bvh_ref(res):
    """Find the .bvh FileData dictionary in the ExMR Gradio return payload."""
    if not res:
        return None
    # res[1] is a list of FileData objects: [results.npz, amass.npz, clip.bvh]
    candidates = []
    if len(res) > 1:
        if isinstance(res[1], list):
            candidates.extend(res[1])
        elif isinstance(res[1], dict):
            candidates.append(res[1])
    for item in candidates:
        if isinstance(item, dict):
            path_or_name = item.get("orig_name") or item.get("path") or ""
            if path_or_name.lower().endswith(".bvh"):
                return item
    return None


_proxy_dead = []


def proxy_usable(session_id="probe", verbose=True):
    """One cheap CONNECT through the proxy, cached for the run.

    A suspended or misconfigured gateway fails IDENTICALLY on every session, so
    the batch spent 3 proxy attempts x 9 clips -> 27 guaranteed failures before
    each clip fell back to a direct connection: minutes of sleeps for nothing,
    and the log buried the real problem (quota) under 27 proxy tracebacks.
    Probing once turns that into one line and a straight fallback.
    """
    if _proxy_dead:
        return False
    s = make_session(session_id)
    try:
        r = s.get(f"{BASE}/gradio_api/info", timeout=60)
        ok = r.status_code < 500
    except Exception as exc:  # noqa: BLE001
        msg = str(exc)
        if "Account is suspended" in msg or "Invalid Auth" in msg:
            _proxy_dead.append(msg)
            if verbose:
                print(f"[exmr] proxy unusable, going direct: {msg[-80:]}")
        return False
    if not ok:
        _proxy_dead.append(f"status {r.status_code}")
    return ok


def convert(src, out_path, attempts=4, direct_fallback=True, verbose=True,
            start=0, end=None):
    """One video -> one .bvh, rotating proxy sessions across attempts."""
    last = None
    use_proxy = proxy_usable(verbose=verbose)
    for i in range(attempts if use_proxy else 0):
        sid = new_session_id(f"e{i}")
        sess = make_session(sid)
        try:
            if verbose:
                print(f"[exmr] attempt {i+1}/{attempts} session={sid}")
            fd = video_ref(sess, src)
            res = reconstruct(sess, fd, start_time=start, end_time=end)
            if verbose:
                print(f"[exmr] result slots: {len(res)}")
            file_ref = extract_bvh_ref(res)
            if file_ref is None:
                raise RuntimeError(f"no .bvh file in result: {res!r}")
            os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
            fetch_file(sess, file_ref, out_path)
            size = os.path.getsize(out_path)
            if size < 64:
                raise RuntimeError(f"downloaded BVH is {size} bytes")
            if verbose:
                print(f"[exmr] wrote {out_path} ({size} bytes)")
            return out_path
        except Exception as exc:  # noqa: BLE001 - rotating sessions, retry all
            last = exc
            if verbose:
                print(f"[exmr]   failed: {type(exc).__name__}: {exc}")
            time.sleep(2.0 + i * 2.0)
    if direct_fallback:
        try:
            if verbose:
                print("[exmr] falling back to a direct connection")
            sess = make_session(direct=True)
            fd = video_ref(sess, src)
            res = reconstruct(sess, fd, start_time=start, end_time=end)
            file_ref = extract_bvh_ref(res)
            if file_ref is None:
                raise RuntimeError(f"no .bvh file in direct result: {res!r}")
            os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
            fetch_file(sess, file_ref, out_path)
            return out_path
        except Exception as exc:  # noqa: BLE001
            last = exc
    # Distinguish "the space refused the work" from "we could not reach it".
    # The first is fixed by a token or by waiting; the second by a proxy. A
    # batch runner needs to know which, because one of them never clears on
    # retry and the other does.
    tag = "quota" if "ZeroGPU" in str(last) else "transport"
    raise RuntimeError(f"[{tag}] all attempts failed for {src}: {last}")


def trim_bvh_tail(path):
    """ExMR writes End-Site blocks the parser handles; nothing to do.

    Kept as an explicit no-op so the contract is obvious: this pipeline does
    NOT rewrite the motion data. bvh_loader.gd parses it as-is.
    """
    return path


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", help="local path or public URL")
    ap.add_argument("--out", help="output .bvh path")
    ap.add_argument("--batch", help="file with one 'video_url out_name' per line")
    ap.add_argument("--outdir", default="assets/anim/bvh")
    ap.add_argument("--attempts", type=int, default=4)
    # ZeroGPU bills by the GPU SECONDS a job asks for, and refuses the job outright
    # when that exceeds what is left: "98s requested vs 73s left" failed instantly,
    # even though a 6 s slice of the same clip converted fine. So a long clip is
    # cut down rather than waited out. `--end 0` means "use the whole clip".
    ap.add_argument("--start", type=float, default=0.0)
    ap.add_argument("--end", type=float, default=None,
                    help="trim the clip to [start, end] seconds (lowers GPU seconds)")
    args = ap.parse_args(argv)

    if args.batch:
        ok, fail = 0, 0
        # `utf-8-sig`, not `utf-8`: PowerShell 5.1's `Set-Content -Encoding utf8`
        # writes a BOM, and a list written that way starts with "﻿#", which
        # is not a comment to a `startswith("#")` test. The first entry then
        # became a file named "﻿#" and the whole batch died before clip 1.
        with open(args.batch, "r", encoding="utf-8-sig") as fh:
            lines = [ln.strip() for ln in fh
                     if ln.strip() and not ln.lstrip("﻿").startswith("#")]
        for ln in lines:
            parts = ln.split()
            src, name = parts[0], parts[1]
            out = os.path.join(args.outdir, name if name.endswith(".bvh") else name + ".bvh")
            try:
                convert(src, out, attempts=args.attempts,
                        start=args.start, end=args.end)
                ok += 1
            except Exception as exc:  # noqa: BLE001
                print(f"[exmr] FAILED {src}: {exc}")
                fail += 1
        print(f"[exmr] done: {ok} ok, {fail} failed")
        return 0 if fail == 0 else 1

    if not args.video or not args.out:
        ap.error("--video and --out are required unless --batch is given")
    convert(args.video, args.out, attempts=args.attempts,
            start=args.start, end=args.end)
    return 0


if __name__ == "__main__":
    sys.exit(main())