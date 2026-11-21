import bpy, bmesh
from bl_ext.user_default.mpfb.services import HumanService

bpy.ops.wm.read_factory_settings(use_empty=True)
macro = {
    "gender": 1.0, "age": 0.22, "muscle": 0.16, "weight": 0.12,
    "proportions": 0.5, "height": 0.38, "cupsize": 0.28, "firmness": 0.65,
    "race": {"caucasian": 1.0}
}
human = HumanService.create_human(
    mask_helpers=True, detailed_helpers=False,
    extra_vertex_groups=True, feet_on_ground=True, scale=0.1,
    macro_detail_dict=macro
)

body_vg = human.vertex_groups.get("body")
bm = bmesh.new()
bm.from_mesh(human.data)
dlayer = bm.verts.layers.deform.active
del_h = [v for v in bm.verts if not (body_vg.index in v[dlayer] and v[dlayer][body_vg.index] > 0.5)]
bmesh.ops.delete(bm, geom=del_h, context='VERTS')

# Socket perimeter vertices
boundary_verts = [v for v in bm.verts if len(v.link_faces) == 1 or any(len(e.link_faces) == 1 for e in v.link_edges)]
eye_socket_verts = [v for v in boundary_verts if v.co.z > 1.3]

left_socket = [v for v in eye_socket_verts if v.co.x > 0.01]
right_socket = [v for v in eye_socket_verts if v.co.x < -0.01]

def get_center_and_bounds(verts):
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    return {
        "center": [sum(xs)/len(xs), sum(ys)/len(ys), sum(zs)/len(zs)],
        "min": [min(xs), min(ys), min(zs)],
        "max": [max(xs), max(ys), max(zs)],
        "count": len(verts)
    }

print("LEFT_SOCKET:", get_center_and_bounds(left_socket))
print("RIGHT_SOCKET:", get_center_and_bounds(right_socket))

eyes_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0, set_up_rigging=False)
bm_e = bmesh.new()
bm_e.from_mesh(eyes_obj.data)
uv_lay = bm_e.loops.layers.uv.active

visited = set()
comps = []
for v in bm_e.verts:
    if v in visited: continue
    comp, queue = [], [v]
    visited.add(v)
    while queue:
        curr = queue.pop(0)
        comp.append(curr)
        for e in curr.link_edges:
            o = e.other_vert(curr)
            if o not in visited:
                visited.add(o)
                queue.append(o)
    comps.append(comp)

to_del = []
for c in comps:
    avg_u = sum(l[uv_lay].uv.x for v in c for l in v.link_loops) / sum(len(v.link_loops) for v in c)
    if avg_u > 0.85: to_del.extend(c)
bmesh.ops.delete(bm_e, geom=to_del, context='VERTS')

left_eye = [v for v in bm_e.verts if v.co.x > 0.01]
right_eye = [v for v in bm_e.verts if v.co.x < -0.01]
print("DEFAULT LEFT_EYE:", get_center_and_bounds(left_eye))
print("DEFAULT RIGHT_EYE:", get_center_and_bounds(right_eye))
