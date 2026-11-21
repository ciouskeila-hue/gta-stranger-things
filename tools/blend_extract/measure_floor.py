"""Measure the baked checker against the number the node graph predicts.

The floor material is Checker(scale=1) fed by Mapping(scale=2.381) on Object
coordinates, so the checker period is 1/2.381 = 0.420 m in world space. The
planar UV maps the floor's full extent onto 0..1 on each axis, so with a
square N x N image the predicted pixel period is:

    px per cell (u) = N * period / world_width
    px per cell (v) = N * period / world_depth

A correct bake reproduces those numbers, and therefore a SQUARE cell in world
space even though the pixel periods differ on the two image axes.

    python -I measure_floor.py <floor.png> <world_width_m> <world_depth_m>
"""

import sys

import numpy as np
from PIL import Image

CHECKER_PERIOD_M = 0.4200     # 1 / (Checker.Scale 1.0 * Mapping.Scale 2.381)


def px_per_cell(line):
    """Pixels per checker cell along one scanline, or None if it is flat.

    The checker's two colours differ in hue (teal vs purple) far more than in
    luminance, so classify on red-minus-green; a luminance threshold finds
    nothing. Cells are counted over the COVERED span only -- the floor has
    rectangular cut-outs for pillars, and those black gaps would otherwise be
    counted as cells.
    """
    sig = line.astype(np.int32)
    cov = np.where(np.abs(sig) > 1)[0]
    if len(cov) == 0:
        return None
    span = cov[-1] - cov[0] + 1
    seg = sig[cov[0]:cov[-1] + 1]
    thr = (seg.min() + seg.max()) / 2.0
    trans = int(np.count_nonzero(np.diff((seg > thr).astype(int))))
    return span / float(trans) if trans else None


def main(path, world_w, world_d):
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.int32)
    h, w, _ = rgb.shape
    sig = rgb[:, :, 0] - rgb[:, :, 1]

    # Average several lines through the middle of the image, away from the
    # black margin the bake leaves around the UV island.
    meas_u = px_per_cell(sig[h // 2])
    meas_v = px_per_cell(sig[:, w // 2])
    if not meas_u or not meas_v:
        print("no checker transitions found; the bake may be flat")
        return 1

    pred_u = w * CHECKER_PERIOD_M / world_w
    pred_v = h * CHECKER_PERIOD_M / world_d

    cell_u = world_w * meas_u / w
    cell_v = world_d * meas_v / h

    print("image %dx%d" % (w, h))
    print("  u: %6.2f px/cell (predicted %6.2f)" % (meas_u, pred_u))
    print("  v: %6.2f px/cell (predicted %6.2f)" % (meas_v, pred_v))
    print("  world cell from the image: u %.4f m, v %.4f m  (node graph: %.4f m)"
          % (cell_u, cell_v, CHECKER_PERIOD_M))
    print("  u/v world ratio %.4f  (a square checker wants 1.0000)"
          % (cell_u / cell_v))
    err = max(abs(cell_u - CHECKER_PERIOD_M), abs(cell_v - CHECKER_PERIOD_M))
    print("  max error vs node graph: %.4f m" % err)
    return 0 if err < 0.01 else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1], float(sys.argv[2]), float(sys.argv[3])))