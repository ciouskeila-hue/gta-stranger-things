import numpy as np
from PIL import Image

src = 'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png'
arr = np.asarray(Image.open(src).convert('RGBA')).astype(np.float64)
h, w = arr.shape[:2]
r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]

purple = (r > g + 10) & (b > g + 40) & (b > 80)
opaque_rim = (b > 225) & (r > 110) & (r < 180) & (g < 45)
touch = purple | opaque_rim
solid = touch.copy()
for _ in range(2):
    d = solid.copy()
    d[1:, :] |= solid[:-1, :]
    d[:-1, :] |= solid[1:, :]
    d[:, 1:] |= solid[:, :-1]
    d[:, :-1] |= solid[:, 1:]
    solid = d
touch = solid

base = (arr[..., :3] - 0.2 * np.array([136.0, 0.0, 255.0])) / 0.8
valid = touch & np.all((base >= 0) & (base <= 255), axis=2)
valid &= ~(base[..., 2] > base[..., 1] + 15)
print('touch', int(touch.sum()), 'valid', int(valid.sum()))

out = arr.copy()
out[..., :3] = np.where(valid[..., None], base, arr[..., :3])
need = touch & ~valid
print('need', int(need.sum()), 'need[690,1888]', bool(need[690, 1888]))

known = ~need
for it in range(60):
    todo = ~known
    if not todo.any():
        print('all known at iter', it)
        break
    acc = np.zeros((h, w, 3))
    cnt = np.zeros((h, w))
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        sk = np.zeros((h, w), bool)
        if dy < 0:
            sk[1:, :] = known[:-1, :]
        elif dy > 0:
            sk[:-1, :] = known[1:, :]
        elif dx < 0:
            sk[:, 1:] = known[:, :-1]
        else:
            sk[:, :-1] = known[:, 1:]
        take = sk & todo
        acc[take] += out[take][:, :3]
        cnt[take] += 1
    done = todo & (cnt > 0)
    if not done.any():
        print('stuck at iter', it)
        break
    for c in range(3):
        out[..., c] = np.where(done, acc[..., c] / np.maximum(cnt, 1), out[..., c])
    known = known | done

print('left unknown', int((~known).sum()))
print('690,1888 ->', out[690, 1888])
print('690,1892 ->', out[690, 1892])
