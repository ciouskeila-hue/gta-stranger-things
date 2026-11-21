import bpy, addon_utils, bmesh, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService

bpy.ops.wm.read_factory_settings(use_empty=True)
macro = {
    "gender": 1.0, "age": 0.22, "muscle": 0.16, "weight": 0.12,
    "proportions": 0.5, "height": 0.38, "cupsize": 0.28, "firmness": 0.65,
    "race": {"caucasian": 1.0, "asian": 0.0, "african": 0.0}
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

# In Godot, Nancy is rotated 180 degrees (Y-up, Z-forward vs Z-backward)
# Let's inspect vertices around the eye sockets:
# Where are vertices near Z=1.52 .. 1.55, X between 0.015 and 0.045?
socket_verts = [v for v in bm.verts if 1.51 <= v.co.z <= 1.56 and 0.015 <= abs(v.co.x) <= 0.055]
print("FOUND SOCKET VERTS:", len(socket_verts))
if socket_verts:
    xs = [v.co.x for v in socket_verts]
    ys = [v.co.y for v in socket_verts]
    zs = [v.co.z for v in socket_verts]
    print(f"X: {min(xs):.4f} .. {max(xs):.4f}")
    print(f"Y: {min(ys):.4f} .. {max(ys):.4f}")
    print(f"Z: {min(zs):.4f} .. {max(zs):.4f}")
    # Front-most points of eye socket rim (minimum Y because negative Y is forward in Blender)
    print(f"MIN Y (front edge): {min(ys):.4f}, MAX Y (back of socket): {max(ys):.4f}")

# Now let's inspect the eye mesh vertices
base = r"C:\Users\pc\gta-web\tools\mh_assets"
eyes_path = base + r"\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0, set_up_rigging=False)
bm_e = bmesh.new()
bm_e.from_mesh(eyes_obj.data)
uv_lay = bm_e.loops.layers.uv.active

visited = set()
components = []
for v in bm_e.verts:
    if v in visited: continue
    comp, q = [], [v]
    visited.add(v)
    while q:
        curr = q.pop(0)
        comp.append(curr)
        for e in curr.link_edges:
            o = e.other_vert(curr)
            if o not in visited:
                visited.add(o)
                q.append(o)
    components.append(comp)

for i, comp in enumerate(components):
    uv_u_vals = [loop[uv_lay].uv.x for vert in comp for loop in vert.link_loops]
    avg_u = sum(uv_u_vals) / len(uv_u_vals) if uv_u_vals else 0.0
    ys = [v.co.y for v in comp]
    zs = [v.co.z for v in comp]
    xs = [v.co.x for v in comp]
    print(f"COMPONENT {i}: count={len(comp)}, avg_u={avg_u:.3f}, X=[{min(xs):.4f}..{max(xs):.4f}], Y=[{min(ys):.4f}..{max(ys):.4f}], Z=[{min(zs):.4f}..{max(zs):.4f}]")
