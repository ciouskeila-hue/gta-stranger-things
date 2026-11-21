extends SceneTree
## Suggests distinct, walkable marker coordinates for the duplicate groups.
##
## The brief asks for many SEPARATE pickup points, but the 42 missions collapse
## to 33 distinct coordinates — five groups are stacked exactly on top of each
## other, so walking to a "new" errand can mean standing still. This probe keeps
## the first mission of each group where it is and slides the others outward
## until each is at least MIN_GAP from every other marker, outside every building
## footprint, and has a clear chest line to its own marker.

const MIN_GAP := 17.0          # > 14 m trigger radius plus a margin
const MAX_SHIFT := 26.0

var _main: Node3D
var _story: Story
var _builder: WorldBuilder


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(320, 200)
	vp.own_world_3d = true
	get_root().add_child(vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	vp.add_child(_main)
	for i in 12:
		await process_frame
	_story = _main.get("story") as Story
	_builder = _main.get("builder") as WorldBuilder

	var placed: Dictionary = {}
	var out: Array = []
	for m in _story.missions:
		var id := String((m as Dictionary).get("id", ""))
		var mk: Vector3 = _story.marker_world(m)
		var p := Vector2(mk.x, mk.z)
		if _legal(p, placed):
			placed[id] = p
			out.append([id, p, "keep"])
			continue
		var found := _search(p, placed)
		if found == Vector2.INF:
			placed[id] = p
			out.append([id, p, "NO LEGAL SPOT"])
		else:
			placed[id] = found
			out.append([id, found, "move"])
	for row in out:
		var id: String = row[0]
		var p: Vector2 = row[1]
		var kind: String = row[2]
		if kind == "keep":
			print("  %s  %.1f, %.1f   keep" % [id, p.x, p.y])
		else:
			print("  %s  %.1f, %.1f   %s" % [id, p.x, p.y, kind])
	quit()


## Legal = outside every footprint, and >= MIN_GAP from every placed marker.
func _legal(p: Vector2, placed: Dictionary) -> bool:
	for r in _builder.footprints:
		if (r as Rect2).grow(0.9).has_point(p):
			return false
	for k in placed:
		if (placed[k] as Vector2).distance_to(p) < MIN_GAP:
			return false
	return true


func _search(origin: Vector2, placed: Dictionary) -> Vector2:
	var best := Vector2.INF
	var best_d := 1e9
	for ring in range(1, 10):
		var rad: float = MIN_GAP + float(ring) * 4.0
		if rad > MAX_SHIFT:
			break
		for k in 24:
			var ang: float = TAU * float(k) / 24.0
			var p := origin + Vector2(sin(ang), cos(ang)) * rad
			if not _legal(p, placed):
				continue
			# must be able to see the marker from the approach spot
			var spot := Vector3(p.x, 0.25, p.y) + Vector3(sin(ang), 0, cos(ang)) * -3.0
			var hd: float = _ray_dist(spot, Vector3(p.x, 0.0, p.y))
			if hd >= 0.0 and hd > 0.35:
				continue
			if p.distance_to(origin) < best_d:
				best = p
				best_d = p.distance_to(origin)
		if best != Vector2.INF:
			break
	return best


func _ray_dist(from: Vector3, to: Vector3) -> float:
	var space := _main.get_world_3d().direct_space_state
	var q := PhysicsRayQueryParameters3D.create(
		from + Vector3(0, 1.2, 0), to + Vector3(0, 1.2, 0), 0b0001)
	var hit: Dictionary = space.intersect_ray(q)
	if hit.is_empty():
		return -1.0
	return (hit["position"] as Vector3).distance_to(from + Vector3(0, 1.2, 0))