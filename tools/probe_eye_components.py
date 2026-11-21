import bpy, addon_utils, os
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

eyes_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0)

import bmesh
bm = bmesh.new()
bm.from_mesh(eyes_obj.data)
uv_lay = bm.loops.layers.uv.active

# Let us find faces that have loops with u > 0.8 and v > 0.8
cornea_faces = [f for f in bm.faces if any(l[uv_lay].uv.x > 0.8 and l[uv_lay].uv.y > 0.8 for l in f.loops)]
print(f"Faces touching cornea UV area: {len(cornea_faces)}")

# Check connected components in eye mesh
# An eye asset usually consists of two separate disconnected shells:
# 1) Cornea shell (outer sphere)
# 2) Sclera + Iris shell (inner sphere)
visited_verts = set()
components = []
for v in bm.verts:
    if v in visited_verts:
        continue
    # BFS
    comp = []
    queue = [v]
    visited_verts.add(v)
    while queue:
        curr = queue.pop(0)
        comp.append(curr)
        for edge in curr.link_edges:
            other = edge.other_vert(curr)
            if other not in visited_verts:
                visited_verts.add(other)
                queue.append(other)
    components.append(comp)

print(f"Total disconnected components in eyes mesh: {len(components)}")
for i, comp in enumerate(components):
    # Find bounding box of component
    min_x = min(v.co.x for v in comp); max_x = max(v.co.x for v in comp)
    min_y = min(v.co.y for v in comp); max_y = max(v.co.y for v in comp)
    min_z = min(v.co.z for v in comp); max_z = max(v.co.z for v in comp)
    
    # Check average UV of component
    comp_uvs = []
    for v in comp:
        for loop in v.link_loops:
            comp_uvs.append(loop[uv_lay].uv)
    avg_u = sum(uv.x for uv in comp_uvs) / len(comp_uvs) if comp_uvs else 0
    avg_v = sum(uv.y for uv in comp_uvs) / len(comp_uvs) if comp_uvs else 0
    
    print(f"Component {i}: {len(comp)} verts, Center=({(min_x+max_x)/2:.4f}, {(min_y+max_y)/2:.4f}, {(min_z+max_z)/2:.4f}), Avg UV=({avg_u:.3f}, {avg_v:.3f})")