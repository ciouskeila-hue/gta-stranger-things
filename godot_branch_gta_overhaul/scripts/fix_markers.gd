extends SceneTree
## Pushes mission markers out of buildings and out of the painted water.
##
## Both checks are against the art, not against the Unity water list: that list
## disagrees with the stitched map (it puts lakes under the police station), so
## using it would move markers that are already standing on dry pavement.

const BAD := ["m10", "m19", "m21", "m30", "m32"]
const OUT := "res://data/story.json"


func _initialize() -> void:
	var w: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/world3d.json"))
	var s: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(OUT))
	var ww := float(w.get("worldW", 672))
	var wd := float(w.get("worldD", 384))

	var rects: Array[Rect2] = []
	for b in (w.get("buildings", []) as Array):
		var bx := float(b.get("x", 0)) - ww * 0.5
		var bz := float(b.get("y", 0)) - wd * 0.5
		rects.append(Rect2(bx, bz, float(b.get("w", 4)), float(b.get("d", 4))))

	var img := Image.load_from_file(
		ProjectSettings.globalize_path("res://assets/world/hawkins_world.png"))
	img.convert(Image.FORMAT_RGB8)
	var pw := float(img.get_width())
	var ph := float(img.get_height())

	for m in (s.get("missions", []) as Array):
		var id := String(m.get("id", ""))
		if not BAD.has(id):
			continue
		var mk: Dictionary = m.get("marker", {})
		var start := Vector2(float(mk.get("x", 0)), float(mk.get("z", 0)))
		var best := start
		var best_d := 1e9
		for ring in range(1, 30):
			for a in 96:
				var ang := TAU * float(a) / 96.0
				var p := start + Vector2(cos(ang), sin(ang)) * float(ring)
				if _clear(p, rects, img, pw, ph, ww, wd):
					var d := p.distance_to(start)
					if d < best_d:
						best_d = d
						best = p
			if best_d < 1e8:
				break
		var snapped := Vector2(roundf(best.x), roundf(best.y))
		mk["x"] = snapped.x
		mk["z"] = snapped.y
		print("%s: (%.0f,%.0f) -> (%.0f,%.0f) d=%.1f" % [
			id, start.x, start.y, snapped.x, snapped.y, best_d])
		m["marker"] = mk

	var text := _encode(s)
	var f := FileAccess.open(OUT, FileAccess.WRITE)
	f.store_string(text)
	f.close()
	print("written %d bytes" % text.length())
	quit()


func _clear(p: Vector2, rects: Array[Rect2], img: Image, pw: float, ph: float,
		ww: float, wd: float) -> bool:
	if absf(p.x) > ww * 0.5 - 8.0 or absf(p.y) > wd * 0.5 - 8.0:
		return false
	for r in rects:
		if r.grow(2.6).has_point(p):
			return false
	# art pixel for a scene point
	var u := int(clampf((p.x + ww * 0.5) / ww * pw, 0.0, pw - 1.0))
	var v := int(clampf((p.y + wd * 0.5) / wd * ph, 0.0, ph - 1.0))
	# sample a small patch so a marker on the water's edge is still rejected
	for dy in range(-6, 7, 6):
		for dx in range(-6, 7, 6):
			var c := img.get_pixel(clampi(u + dx, 0, int(pw) - 1),
				clampi(v + dy, 0, int(ph) - 1))
			if c.b8 > 70 and c.b8 - c.g8 > 18 and c.b8 - c.r8 > 45:
				return false
	return true


func _encode(v: Variant, indent := 0) -> String:
	var pad := " ".repeat(indent + 1)
	var close := " ".repeat(indent)
	if v is Dictionary:
		var parts: Array[String] = []
		for k in (v as Dictionary).keys():
			parts.append(pad + _str(String(k)) + ": " + _encode(v[k], indent + 1))
		return "{\n" + ",\n".join(parts) + "\n" + close + "}"
	if v is Array:
		var parts: Array[String] = []
		for e in (v as Array):
			parts.append(pad + _encode(e, indent + 1))
		return "[\n" + ",\n".join(parts) + "\n" + close + "]"
	if v is String or v is StringName:
		return _str(String(v))
	if v is bool:
		return "true" if v else "false"
	if v is int:
		return str(v)
	if v is float:
		if is_equal_approx(v, roundf(v)):
			return "%.1f" % v
		return String.num(v, 6)
	return "null"


func _str(s: String) -> String:
	var out := "\""
	for i in s.length():
		var ch := s[i]
		match ch:
			"\"": out += "\\\""
			"\\": out += "\\\\"
			"\n": out += "\\n"
			"\t": out += "\\t"
			"\r": out += "\\r"
			_: out += ch
	return out + "\""