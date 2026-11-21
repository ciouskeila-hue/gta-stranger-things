"""Convert a CMU BVH clip to a GLB Godot can import.

Run with:
    blender.exe -b --factory-startup --python bvh2glb.py -- <in.bvh> <out.glb> [--fps 60]

Why this exists: the CMU database is the largest free motion set that permits
commercial use (2,548 clips, "use this data! free for use in research and
commercial projects worldwide"), but it ships as BVH, which Godot cannot read.
Blender can read BVH natively and can write glTF, so this is the only step in
between. Nothing here retargets — the clip keeps its own skeleton, and Godot's
BoneMap does the matching later against the project's Humanoid profile.

The BVH is 120 fps and carries a synthetic T-pose in frame 0 (added by Bruce
Hahne's conversion), which is what makes retargeting on the Godot side possible
at all. The T-pose frame is dropped from the exported clip: it is not motion,
and it would otherwise be the first frame every time.
"""

import sys
import os

import bpy


def _frame_time_fps(path: str) -> int:
    """Read `Frame Time:` from the BVH header and return fps, or 0 if absent.

    The header ends at `MOTION`; everything before it is the skeleton. Reading
    only the head of the file keeps this cheap on a 3 MB clip.
    """
    # `Frame Time:` comes AFTER the `MOTION` marker, not before it — an early
    # version stopped reading at MOTION and every clip came back at 0 fps.
    with open(path, "r", errors="replace") as fh:
        for _ in range(4000):
            line = fh.readline()
            if not line:
                break
            parts = line.split()
            if len(parts) >= 3 and parts[0] == "Frame" and parts[1] == "Time:":
                try:
                    ft = float(parts[2])
                except ValueError:
                    return 0
                if ft > 0.0:
                    return int(round(1.0 / ft))
                return 0
    return 0


def main() -> int:
    argv = sys.argv
    if "--" not in argv:
        print("FAIL: expected '-- <in.bvh> <out.glb>'")
        return 2
    args = argv[argv.index("--") + 1:]
    if len(args) < 2:
        print("FAIL: need input and output paths")
        return 2
    src, dst = args[0], args[1]
    fps = 60
    if "--fps" in args:
        fps = int(args[args.index("--fps") + 1])
    if not os.path.isfile(src):
        print("FAIL: no such file %s" % src)
        return 2

    # Start from an empty scene: --factory-startup still gives a cube, a camera
    # and a light, and all three would be exported as geometry.
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # The importer clamps to 250 frames unless told to take the scene's own frame
    # rate FIRST: `Frames: 2087` at 120 fps is 17.4 s, but the operator was
    # importing frames 1..250 of it (2.1 s) and reporting a 250-frame clip.
    # `use_fps_scale` is the switch that makes it read the BVH's own Frame Time.
    bpy.ops.import_anim.bvh(filepath=src, use_fps_scale=True, update_scene_fps=True,
                            update_scene_duration=True, frame_start=0)
    arm = None
    for ob in bpy.context.scene.objects:
        if ob.type == "ARMATURE":
            arm = ob
            break
    if arm is None:
        print("FAIL: BVH import produced no armature")
        return 3

    scn = bpy.context.scene
    # Blender's BVH importer does NOT read the file's Frame Time, so the scene is
    # left at its default 24 fps and a 120 fps capture plays five times too slow.
    # Take the rate from the file itself: `Frame Time:` is in the Motion section.
    src_fps = _frame_time_fps(src)
    if src_fps:
        scn.render.fps = src_fps
    print("imported %s  frames=%d..%d  bones=%d  src_fps=%d->%d" % (
        os.path.basename(src), scn.frame_start, scn.frame_end,
        len(arm.data.bones), src_fps, scn.render.fps))
    if scn.frame_start == scn.frame_end:
        print("FAIL: zero-length clip")
        return 3

    # Drop the synthetic T-pose frame at the head of the clip, if the clip has
    # one. A real dance clip legitimately starts moving on frame 0; the marker
    # here is simply "the conversion prepended a frame", so shift by one only
    # when the clip is long enough for it not to matter.
    if scn.frame_end - scn.frame_start > 2:
        scn.frame_start += 1

    # Resample. CMU is 120 fps; Godot's AnimationMixer reads keyframes and
    # interpolates, so half the samples is visually identical and halves the
    # file. Everything in this project runs at 60 or below.
    if fps and fps < scn.render.fps:
        scn.render.fps = fps

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm

    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_frame_range=True,
        export_bake_animation=True,
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=False,
        export_yup=True,
    )
    size = os.path.getsize(dst) if os.path.isfile(dst) else -1
    print("WROTE %s  %d B  fps=%d  frames=%d..%d" % (
        dst, size, scn.render.fps, scn.frame_start, scn.frame_end))
    return 0


if __name__ == "__main__":
    sys.exit(main())