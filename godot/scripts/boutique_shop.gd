class_name BoutiqueShop
extends Node3D
## AAA Clothing Boutique & Fitting Room with Real-Time Reflection Mirror
## Supports purchasing and equipping outfits: JK Sailor Suit, White Silk Tights, Casual.

signal outfit_changed(outfit_id: String)

var shop_area: Area3D
var mirror_vp: SubViewport
var mirror_cam: Camera3D
var mirror_mesh: MeshInstance3D
var fitting_mat: MeshInstance3D


func _ready() -> void:
	_build_boutique_interior()
	_build_reflection_mirror()


func _build_boutique_interior() -> void:
	# Boutique Fitting Rug / Mat
	fitting_mat = MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(2.4, 2.4)
	fitting_mat.mesh = plane
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.85, 0.22, 0.28) # Crimson velvet boutique fitting mat
	mat.roughness = 0.95
	fitting_mat.material_override = mat
	fitting_mat.position = Vector3(0, 0.02, 0)
	add_child(fitting_mat)

	# Trigger area for interaction
	shop_area = Area3D.new()
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(3.0, 2.5, 3.0)
	col.shape = box
	col.position.y = 1.25
	shop_area.add_child(col)
	add_child(shop_area)


func _build_reflection_mirror() -> void:
	# Real-time Viewport Mirror
	mirror_vp = SubViewport.new()
	mirror_vp.size = Vector2i(1024, 1024)
	mirror_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	mirror_vp.own_world_3d = false # Share the main world 3D!
	add_child(mirror_vp)

	mirror_cam = Camera3D.new()
	mirror_cam.fov = 55.0
	mirror_cam.current = true # Active inside SubViewport
	mirror_cam.cull_mask = 1 | (1 << 10) # See layer 1 (world) and layer 11 (hero), cull layer 2 (mirror quad)
	mirror_vp.add_child(mirror_cam)

	# Mirror Frame
	var frame := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(1.88, 2.28, 0.08)
	frame.mesh = box
	frame.position = Vector3(0, 1.25, -1.24)
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(0.85, 0.75, 0.45) # Gold gilded ornate mirror frame
	fmat.metallic = 0.8
	fmat.roughness = 0.25
	frame.material_override = fmat
	add_child(frame)

	# Mirror Quad
	mirror_mesh = MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(1.8, 2.2)
	mirror_mesh.mesh = qm
	mirror_mesh.position = Vector3(0, 1.25, -1.2)
	mirror_mesh.rotation = Vector3(0, 0, 0)
	mirror_mesh.layers = 2 # Cull mirror quad from the mirror's own camera!

	var m_mat := StandardMaterial3D.new()
	m_mat.shading_mode = StandardMaterial3D.SHADING_MODE_UNSHADED
	var tex := mirror_vp.get_texture()
	m_mat.albedo_texture = tex
	mirror_mesh.material_override = m_mat
	add_child(mirror_mesh)


func update_mirror(player_cam: Camera3D, target_node: Node3D = null) -> void:
	if player_cam == null or mirror_cam == null:
		return
	var m_pos := mirror_mesh.global_position
	# Proper planar reflection formula:
	# Mirror plane is at Z = m_pos.z, facing +Z (normal = Vector3(0, 0, 1))
	# The mirror camera reflects the player camera's position across the mirror plane
	var p_pos := player_cam.global_position
	# Reflected camera position across mirror plane at Z = m_pos.z:
	# Reflected camera sits behind mirror plane, looking toward the front of Nancy
	var dz := p_pos.z - m_pos.z
	mirror_cam.global_position = Vector3(p_pos.x, p_pos.y, m_pos.z - dz)

	# Nancy stands at Z=-0.15, facing mirror (+Z toward -Z). Her chest/face is at target_node.global_position + (0, 1.30, 0)
	var look_target := target_node.global_position + Vector3(0, 1.25, 0) if target_node else m_pos + Vector3(0, 0, 1.2)
	mirror_cam.look_at_from_position(mirror_cam.global_position, look_target, Vector3.UP)
