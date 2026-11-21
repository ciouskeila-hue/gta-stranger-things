extends SceneTree
func _initialize():
    var r = load("res://assets/people/eleven.glb").instantiate()
    print("Eleven loaded:", r)
    var stack = [r]
    while not stack.is_empty():
        var n = stack.pop_back()
        if n is MeshInstance3D:
            print("MeshInstance:", n.name, "surfaces:", n.mesh.get_surface_count())
            for si in n.mesh.get_surface_count():
                var mat = n.mesh.surface_get_material(si)
                print("  surf ", si, " mat:", mat)
                if mat is StandardMaterial3D:
                    print("    albedo_color:", mat.albedo_color, "texture:", mat.albedo_texture)
        for ch in n.get_children():
            stack.append(ch)
    quit()
