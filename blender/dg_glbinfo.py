"""Print bbox / tri count straight out of a GLB (glTF Y-up)."""
import json
import struct
import sys

for path in sys.argv[1:]:
    with open(path, 'rb') as f:
        data = f.read()
    ln = struct.unpack('<I', data[12:16])[0]
    js = json.loads(data[20:20 + ln].decode('utf-8'))
    mn = [1e9] * 3
    mx = [-1e9] * 3
    tris = 0
    for m in js.get('meshes', []):
        for prim in m['primitives']:
            acc = js['accessors'][prim['attributes']['POSITION']]
            for i in range(3):
                mn[i] = min(mn[i], acc['min'][i])
                mx[i] = max(mx[i], acc['max'][i])
            if 'indices' in prim:
                tris += js['accessors'][prim['indices']]['count'] // 3
            else:
                tris += acc['count'] // 3
    print('%s' % path)
    print('  size(x,y,z) = %.3f x %.3f x %.3f   ymin=%.4f'
          % (mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2], mn[1]))
    print('  tris=%d  prims=%d  mats=%s'
          % (tris,
             sum(len(m['primitives']) for m in js.get('meshes', [])),
             [mm.get('name') for mm in js.get('materials', [])]))