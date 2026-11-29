"""
Blender background script: for a given mesh + vertex group (eye_l/eye_r),
sample the actual baseColor texture at each UV loop coordinate belonging to
that vertex group, and report color stats (to determine if eyes are painted
on the texture at that location, vs flat skin color).
Usage: blender --background --python sample_eye_tex.py -- <glb> <out_json>
"""
import bpy, sys, json

argv = sys.argv
idx = argv.index('--') if '--' in argv else len(argv)
args = argv[idx+1:]
glb_path = args[0]
out_path = args[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path)

result = {}

# find the head mesh object (has eye_l / eye_r vertex groups and a UV map + image texture)
for obj in bpy.data.objects:
    if obj.type != 'MESH':
        continue
    me = obj.data
    vg_l = obj.vertex_groups.get('eye_l')
    vg_r = obj.vertex_groups.get('eye_r')
    if not (vg_l or vg_r) or not me.uv_layers.active:
        continue
    # find image texture used by this object's material
    mat = obj.active_material
    img = None
    if mat and mat.use_nodes:
        for n in mat.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image:
                img = n.image
                break
    if not img:
        continue
    pixels = list(img.pixels)  # flattened RGBA floats 0-1
    iw, ih = img.size

    def sample_uv(u, v):
        # wrap
        u = u % 1.0
        v = v % 1.0
        px = min(iw - 1, int(u * iw))
        py = min(ih - 1, int(v * ih))  # blender image pixel row 0 = bottom (v=0)
        idx0 = (py * iw + px) * 4
        return pixels[idx0:idx0+4]

    uv_layer = me.uv_layers.active.data

    for eye_name, vg in [('eye_l', vg_l), ('eye_r', vg_r)]:
        if not vg:
            continue
        vg_idx = vg.index
        vset = set()
        for v in me.vertices:
            for g in v.groups:
                if g.group == vg_idx and g.weight > 0.3:
                    vset.add(v.index)
                    break
        samples = []
        for poly in me.polygons:
            for li in poly.loop_indices:
                loop = me.loops[li]
                if loop.vertex_index in vset:
                    uv = uv_layer[li].uv
                    col = sample_uv(uv.x, uv.y)
                    samples.append({'uv': [uv.x, uv.y], 'rgba': [round(c,4) for c in col]})
        if samples:
            rs = [s['rgba'][0] for s in samples]
            gs = [s['rgba'][1] for s in samples]
            bs = [s['rgba'][2] for s in samples]
            lums = [0.299*r+0.587*g+0.114*b for r,g,b in zip(rs,gs,bs)]
            result[f'{obj.name}_{eye_name}'] = {
                'n_samples': len(samples),
                'avg_rgb': [sum(rs)/len(rs), sum(gs)/len(gs), sum(bs)/len(bs)],
                'min_lum': min(lums), 'max_lum': max(lums),
                'lum_std': (sum((l - sum(lums)/len(lums))**2 for l in lums) / len(lums)) ** 0.5,
                'dark_frac': sum(1 for l in lums if l < 0.35) / len(lums),
                'sample_subset': samples[:10],
            }

with open(out_path, 'w') as f:
    json.dump(result, f, indent=2)
print("DONE_SAMPLE", out_path)
