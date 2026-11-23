# neck_imgcheck.py — 比较 neck_paint2 输出的三张图和原图（缩到同样大小）的均值：确认存图时没有被套色彩变换
#   blender -b --factory-startup --python tools/blender/neck_imgcheck.py -- <orig.glb> <outdir>
import bpy, sys, os
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
GLB, OUTD = os.path.abspath(argv[0]), os.path.abspath(argv[1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
def arr(im, sz):
    if sz and tuple(im.size) != (sz, sz): im.scale(sz, sz)
    W, H = im.size; a = np.empty(W * H * 4, dtype=np.float32); im.pixels.foreach_get(a); return a.reshape(H, W, 4)[:, :, :3]
pre = {'base.jpg': 'Color', 'normal.png': 'Normal', 'orm.jpg': 'ORM'}
for f, p in pre.items():
    o = next(i for i in bpy.data.images if i.name.startswith(p))
    n = bpy.data.images.load(os.path.join(OUTD, f))
    if p != 'Color': n.colorspace_settings.name = 'Non-Color'
    sz = n.size[0]
    A, B = arr(o, sz), arr(n, sz)
    # 只比中间一块（脸所在的岛大致在 0.3–0.5 / 0.35–0.55）和全图
    print(f, 'orig mean', A.reshape(-1, 3).mean(0).round(3), 'new mean', B.reshape(-1, 3).mean(0).round(3))
    sl = (slice(int(sz * 0.55), int(sz * 0.75)), slice(int(sz * 0.05), int(sz * 0.2)))
    print(f, ' patch orig', A[sl].reshape(-1, 3).mean(0).round(3), 'new', B[sl].reshape(-1, 3).mean(0).round(3), 'absdiff', float(np.abs(A[sl] - B[sl]).mean()))
print('IMGCHECK_DONE')
