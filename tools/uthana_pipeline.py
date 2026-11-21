#!/usr/bin/env python3
"""Uthana Text-to-Motion Pipeline

Replaces legacy video-to-mocap pipeline (ExMR/Mixkit) with Uthana commercial
Text-to-3D motion API. Directly generates in-place .bvh animation clips from
natural language prompts for Godot humanoid skeleton retargeting.
"""

import os
import sys
import json
import argparse
from pathlib import Path

# Fix Windows console encoding issues with non-ASCII characters
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

def get_api_key(cli_key: str | None = None) -> str:
    """Retrieve Uthana API key from CLI argument, environment, .env, or config file."""
    if cli_key:
        return cli_key.strip()
    
    if os.environ.get("UTHANA_API_KEY"):
        return os.environ["UTHANA_API_KEY"].strip()

    # Search for .env
    root_dir = Path(__file__).resolve().parent.parent
    env_file = root_dir / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line.startswith("UTHANA_API_KEY="):
                return line.split("=", 1)[1].strip()

    # Search for tools/uthana_config.json
    cfg_file = Path(__file__).resolve().parent / "uthana_config.json"
    if cfg_file.exists():
        try:
            data = json.loads(cfg_file.read_text(encoding="utf-8"))
            if "api_key" in data and data["api_key"]:
                return data["api_key"].strip()
        except Exception:
            pass

    raise RuntimeError("No Uthana API key found. Set UTHANA_API_KEY in .env or tools/uthana_config.json")

def generate_clip(
    client,
    prompt: str,
    out_path: Path,
    length: float = 3.5,
    in_place: bool = True,
    fps: int = 30,
) -> bool:
    """Generate a single motion clip and save as BVH."""
    try:
        print(f"[Uthana] Prompt: '{prompt}' (length={length}s, in_place={in_place})")
        # 1. Create text-to-motion task
        res = client.ttm.create_sync(prompt, length=length)
        print(f"[Uthana] Generated motion_id={res.motion_id}, character_id={res.character_id}")
        
        # 2. Download motion as BVH
        bvh_bytes = client.motions.download_sync(
            character_id=res.character_id,
            motion_id=res.motion_id,
            output_format="bvh",
            in_place=in_place,
            no_mesh=True,
            fps=fps,
        )
        
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(bvh_bytes)
        print(f"[Uthana] Saved BVH ({len(bvh_bytes)} bytes) -> {out_path}")
        return True
    except Exception as e:
        print(f"[Uthana ERROR] Failed generating '{prompt}': {e}", file=sys.stderr)
        return False

def main():
    parser = argparse.ArgumentParser(description="Uthana Text-to-Motion Pipeline")
    parser.add_argument("--prompt", type=str, help="Text description of motion")
    parser.add_argument("--out", type=str, help="Output BVH file path")
    parser.add_argument("--batch", type=str, help="Path to batch txt file (<out_filename.bvh> <prompt>)")
    parser.add_argument("--outdir", type=str, default="godot/assets/anim/bvh", help="Output directory")
    parser.add_argument("--length", type=float, default=3.5, help="Animation length in seconds (default: 3.5)")
    parser.add_argument("--in-place", dest="in_place", action="store_true", default=True, help="Force in-place root motion (default: True)")
    parser.add_argument("--root-motion", dest="in_place", action="store_false", help="Allow root motion displacement")
    parser.add_argument("--api-key", type=str, default=None, help="Uthana API key")
    args = parser.parse_args()

    api_key = get_api_key(args.api_key)
    try:
        from uthana import Uthana
    except ImportError:
        print("Error: 'uthana' package not installed in current Python environment.", file=sys.stderr)
        sys.exit(1)

    client = Uthana(api_key, telemetry=False)

    if args.prompt and args.out:
        success = generate_clip(
            client=client,
            prompt=args.prompt,
            out_path=Path(args.out),
            length=args.length,
            in_place=args.in_place,
        )
        sys.exit(0 if success else 1)

    elif args.batch:
        batch_path = Path(args.batch)
        if not batch_path.exists():
            print(f"Error: Batch file {batch_path} not found.", file=sys.stderr)
            sys.exit(1)
        
        outdir = Path(args.outdir)
        lines = batch_path.read_text(encoding="utf-8-sig").splitlines()
        total = 0
        succeeded = 0
        for line in lines:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split(maxsplit=1)
            if len(parts) < 2:
                continue
            fname, p = parts[0], parts[1]
            if not fname.endswith(".bvh"):
                fname += ".bvh"
            total += 1
            out_file = outdir / fname
            if generate_clip(client, p, out_file, length=args.length, in_place=args.in_place):
                succeeded += 1
        print(f"\n[Batch Finished] {succeeded}/{total} clips generated successfully.")
        sys.exit(0 if succeeded == total else 1)
    else:
        parser.print_help()
        sys.exit(1)

if __name__ == "__main__":
    main()
