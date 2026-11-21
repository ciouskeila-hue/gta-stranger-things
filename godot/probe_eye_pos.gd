extends SceneTree

func _initialize() -> void:
	var nancy_scene = load("res://assets/people/nancy.glb") as PackedScene
	var nancy_root = nancy_scene.instantiate()
	var eyes = nancy_root.get_node("Nancy_Rig/Skeleton3D/Nancy_Eyes") as MeshInstance3D
	var body = nancy_root.get_node("Nancy_Rig/Skeleton3D/Nancy_Body") as MeshInstance3D
	
	var aabb_eyes = eyes.get_aabb()
	var aabb_body = body.get_aabb()
	print("Eyes AABB: pos=", aabb_eyes.position, " size=", aabb_eyes.size)
	print("Body AABB: pos=", aabb_body.position, " size=", aabb_body.size)
	
	# Sample vertices of eyes
	var arr = eyes.mesh.surface_get_arrays(0)
	var verts = arr[Mesh.ARRAY_VERTEX] as PackedVector3Array
	print("Eyes vert count: ", verts.size())
	var min_v = Vector3(999,999,999)
	var max_v = Vector3(-999,-999,-999)
	for v in verts:
		min_v.x = minf(min_v.x, v.x); min_v.y = minf(min_v.y, v.y); min_v.z = minf(min_v.z, v.z)
		max_v.x = maxf(max_v.x, v.x); max_v.y = maxf(max_v.y, v.y); max_v.z = maxf(max_v.z, v.z)
	print("Eyes bounds: min=", min_v, " max=", max_v)
	
	# Sample head/eye vertices of body
	var b_verts = body.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX] as PackedVector3Array
	var face_z = -999.0
	for v in b_verts:
		if v.y > 1.20 and v.y < 1.25 and absf(v.x) < 0.05:
			face_z = maxf(face_z, v.z)
	print("Body face max Z around eyes: ", face_z)
	quit(0)