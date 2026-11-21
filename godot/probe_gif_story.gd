extends SceneTree

const OUT_DIR := "res://shots/gifcap"
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://gifcap_backup.json"
const APPROACH := 16.6
const HOLD := 0.8
const CAP_W := 640
const CAP_H := 360
const RING := 30
const MAX_SECONDS := 90.0
const MAX_FRAMES := 1400
const STOP_LINE := 5
const TAKE_SECONDS := 22.0
const INSET_W := 168
const INSET_H := 168
const INSET_MARGIN := 8
const INSET_HEADS := 1.85
const HEAD_FRACTION := 0.11
const FACE_MIN_IN := 0.6
const FACE_MIN_DOT := -0.2
const OCCLUSION_SHORTEN := 0.22

var _main: Node3D
var _player: Player
var _cam: Camera3D
var _dir: Director


func _initialize() -> void:
	var out := ProjectSettings.globalize_path(OUT_DIR)
	_wipe(out)
	DirAccess.make_dir_recursive_absolute(out)
	_backup_save()

	_main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(_main)
	for i in 60:
		await process_frame

	get_root().size = Vector2i(CAP_W, CAP_H)
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	Engine.max_fps = 0
	_main.call("freeze_quality", 0.45, 2)
	if bool(_main.get("night")):
		_main.call("_toggle_night")
	print("time of day: night=%s" % str(_main.get("night")))
	for i in 40:
		await process_frame

	_player = _main.get("player") as Player
	_cam = _main.get("camera") as Camera3D
	_dir = _main.get("director") as Director
	if _player == null or _cam == null or _dir == null:
		print("FAIL: main did not expose player/camera/director")
		_restore_save()
		quit()
		return

	var story: Story = _main.get("story") as Story
	# This capture targets m02 regardless of the user's completion state; clear only
	# the in-memory completion set. The on-disk save is restored unchanged below.
	story.done.clear()
	var mission := _find_m02(story)
	if mission.is_empty():
		print("FAIL: m02 not available")
		_restore_save()
		quit()
		return
	var marker: Vector3 = story.marker_world(mission)
	print("mission %s  title=%s  marker=(%.1f,%.1f)  lines=%d" % [
		String(mission.get("id", "?")), String(mission.get("title", "?")),
		marker.x, marker.z, (mission.get("scene", []) as Array).size()])

	var start := _clear_bearing(marker)
	var dir_to := marker - start
	dir_to.y = 0.0
	dir_to = dir_to.normalized()
	_player.yaw = atan2(-dir_to.x, -dir_to.z)
	_player.pitch = -0.16
	_teleport(start)
	print("approach from (%.1f,%.1f)  standoff=%.2f m  walk=%.1f m" % [
		start.x, start.z, Vector2(start.x - marker.x, start.z - marker.z).length(),
		Vector2(start.x - marker.x, start.z - marker.z).length() - 14.0])

	var raw := FileAccess.open(OUT_DIR.path_join("frames.rgb"), FileAccess.WRITE)
	if raw == null:
		print("FAIL: cannot open frames.rgb")
		_restore_save()
		quit()
		return

	var t0 := Time.get_ticks_usec()
	var last := t0
	var seen := 0
	var walking := false
	var pressed := false
	var triggered_at := -1.0
	var cap := Vector2i.ZERO
	var ring: Array = []
	var index: Array = []
	var flushed := false
	var inset_misses := 0
	while true:
		var el := float(Time.get_ticks_usec() - t0) / 1000000.0
		if el > MAX_SECONDS or index.size() >= MAX_FRAMES or _dir._index >= STOP_LINE:
			break
		if triggered_at >= 0.0 and el - triggered_at > TAKE_SECONDS:
			break
		if not pressed and el >= HOLD:
			pressed = true
			walking = true
			Input.action_press("move_forward")
		if walking and _dir.active:
			Input.action_release("move_forward")
			walking = false
			triggered_at = el
			print("trigger at t=%.2f s  ring=%d" % [el, ring.size()])

		await RenderingServer.frame_post_draw
		var tex := get_root().get_texture()
		if tex == null:
			print("FAIL: no viewport texture (headless?)")
			break
		var img := tex.get_image()
		if img == null or img.is_empty():
			print("FAIL: empty frame image")
			break
		if img.get_format() != Image.FORMAT_RGB8:
			img.convert(Image.FORMAT_RGB8)
		cap = img.get_size()
		var stamp := Time.get_ticks_usec()
		var rec := _describe(seen, el, float(stamp - last) / 1000.0)
		last = stamp
		seen += 1
		if not _dir.active:
			ring.append({"bytes": img.get_data(), "rec": rec})
			if ring.size() > RING:
				ring.pop_front()
			continue
		if not flushed:
			for k in ring.size():
				raw.store_buffer(ring[k]["bytes"])
				index.append(ring[k]["rec"])
				index[index.size() - 1]["i"] = index.size() - 1
			ring.clear()
			flushed = true
		if _dir.other_rig != null and not bool(rec["who"] == ""):
			if bool(rec["face_ok"]):
				if _compose_inset(img, rec):
					rec["inset"] = "face"
				else:
					rec["inset"] = "miss"
					inset_misses += 1
			else:
				rec["inset"] = "none"
		raw.store_buffer(img.get_data())
		index.append(rec)
		index[index.size() - 1]["i"] = index.size() - 1
		if flushed and not _dir.active:
			break

	if walking:
		Input.action_release("move_forward")
	raw.close()
	var f := FileAccess.open(OUT_DIR.path_join("frames.json"), FileAccess.WRITE)
	f.store_line(JSON.stringify({
		"w": cap.x, "h": cap.y, "count": index.size(), "format": "RGB24",
		"inset": {"w": INSET_W, "h": INSET_H, "margin": INSET_MARGIN},
		"mission": String(mission.get("id", "")), "title": String(mission.get("title", "")),
		"trigger_frame": _frame_of(index, triggered_at), "frames": index,
	}))
	f.close()
	var total_ms := float(Time.get_ticks_usec() - t0) / 1000.0
	print("--- capture ---")
	print("frames=%d  size=%dx%d  wall=%.1f s  %.1f frames/s" % [
		index.size(), cap.x, cap.y, total_ms / 1000.0,
		1000.0 * float(index.size()) / maxf(total_ms, 1.0)])
	print("triggered=%s  trigger_frame=%d  line_index=%d  inset_misses=%d" % [
		str(triggered_at >= 0.0), _frame_of(index, triggered_at), _dir._index, inset_misses])
	var tally := _tally_face(index)
	print("inset: face=%d  none=%d  miss=%d  reasons=%s" % [
		int(tally["face"]), int(tally["none"]), int(tally["miss"]), str(tally["why"])])
	print("mouth: hero max=%.3f  other max=%.3f  (1.0 = fully open)" % [
		_maxjaw(index, "jaw_hero"), _maxjaw(index, "jaw_other")])
	_restore_save()
	quit()


func _find_m02(story: Story) -> Dictionary:
	for mission in story.available():
		var entry: Dictionary = mission
		if String(entry.get("id", "")) == "m02":
			return entry
	return {}


func _compose_inset(img: Image, rec: Dictionary) -> bool:
	var vw := float(rec.get("vp_w", 1600.0))
	var vh := float(rec.get("vp_h", 900.0))
	if vw < 1.0 or vh < 1.0:
		return false
	var sx := float(img.get_width()) / vw
	var sy := float(img.get_height()) / vh
	var cx := int(float(rec["subj_x"]) * sx)
	var cy := int(float(rec["subj_y"]) * sy)
	var head_px := float(rec.get("head_px", 0.0)) * sx
	if head_px < 4.0:
		head_px = 24.0
	var crop := int(clampf(head_px * INSET_HEADS, 90.0, float(mini(img.get_width(), img.get_height()))))
	if crop <= 0:
		return false
	var x0 := clampi(cx - crop / 2, 0, maxi(0, img.get_width() - crop))
	var mouth := float(cy) + head_px * 0.90
	var mouth_vp: Variant = rec.get("mouth_y", null)
	if mouth_vp != null:
		mouth = float(mouth_vp) * sy
	var y0 := clampi(int(mouth - float(crop) * 0.52), 0, maxi(0, img.get_height() - crop))
	var head := img.get_region(Rect2i(x0, y0, crop, crop))
	if head.is_empty():
		return false
	head.resize(INSET_W, INSET_H, Image.INTERPOLATE_BILINEAR)
	var x := img.get_width() - INSET_W - INSET_MARGIN
	var y := INSET_MARGIN
	img.fill_rect(Rect2i(x - 2, y - 2, INSET_W + 4, INSET_H + 4), Color(0.05, 0.07, 0.09))
	img.blit_rect(head, Rect2i(0, 0, INSET_W, INSET_H), Vector2i(x, y))
	return true


func _frame_of(index: Array, at: float) -> int:
	if at < 0.0 or index.is_empty():
		return -1
	for k in index.size():
		if float((index[k] as Dictionary)["t_ms"]) >= at * 1000.0 - 1.0:
			return k
	return index.size() - 1


func _tally_face(index: Array) -> Dictionary:
	var face := 0
	var none := 0
	var miss := 0
	var why := {}
	for r in index:
		var rr: Dictionary = r
		match String(rr.get("inset", "")):
			"face": face += 1
			"none": none += 1
			"miss": miss += 1
		if String(rr.get("who", "")) != "" and not bool(rr.get("face_ok", false)):
			var k := String(rr.get("face_why", "?"))
			why[k] = int(why.get(k, 0)) + 1
	return {"face": face, "none": none, "miss": miss, "why": why}


func _maxjaw(index: Array, key: String) -> float:
	var m := 0.0
	for r in index:
		m = maxf(m, float((r as Dictionary).get(key, 0.0)))
	return m


func _describe(frame: int, el: float, dtms: float) -> Dictionary:
	var hero_head: Vector3 = _player.global_position
	if _player.rig:
		hero_head = _player.rig.call("head_position")
	var other := _dir.other_rig
	var other_head := Vector3.ZERO
	if other != null:
		other_head = other.call("head_position")
	var hero_talking := bool(_dir.talking.get("hero", false))
	var other_talking := bool(_dir.talking.get("other", false))
	var subject := hero_head
	var subject_rig: Node3D = _player.rig
	if other_talking and other != null:
		subject = other_head
		subject_rig = other
	var sp := _cam.unproject_position(subject)
	var mouth_vp := sp.y
	if subject_rig != null:
		var sk: Skeleton3D = subject_rig.get("skel") as Skeleton3D
		if sk != null:
			var ji := int(subject_rig.call("bone_index", "jaw"))
			if ji >= 0:
				var jw: Vector3 = sk.global_transform * sk.get_bone_global_pose(ji).origin
				if not _cam.is_position_behind(jw):
					mouth_vp = _cam.unproject_position(jw).y
	var head_px := 0.0
	if subject_rig != null:
		var h := float(subject_rig.get("height"))
		if h > 0.1:
			var top := _cam.unproject_position(subject)
			var below := _cam.unproject_position(subject - Vector3(0, h * 0.11, 0))
			if not _cam.is_position_behind(subject):
				head_px = top.distance_to(below)
	var face := _face_visibility(subject, subject_rig, sp, head_px, mouth_vp,
		_cam.get_viewport().get_visible_rect().size)
	return {
		"i": frame, "t_ms": el * 1000.0, "dt_ms": dtms,
		"line": int(_dir._index), "who": _lines_who(), "shot": String(_dir._shot_kind),
		"active": bool(_dir.active), "hero": hero_talking, "other": other_talking,
		"jaw_hero": float(_player.rig.get("_jaw")) if _player.rig else 0.0,
		"jaw_other": float(other.get("_jaw")) if other != null else 0.0,
		"subj_x": sp.x, "subj_y": sp.y, "head_px": head_px, "mouth_y": mouth_vp,
		"subj_ok": not _cam.is_position_behind(subject), "face_ok": bool(face["ok"]),
		"face_why": String(face["why"]), "face_dot": float(face["dot"]), "face_in": float(face["in"]),
		"vp_w": _cam.get_viewport().get_visible_rect().size.x,
		"vp_h": _cam.get_viewport().get_visible_rect().size.y,
		"px": _player.global_position.x, "pz": _player.global_position.z,
		"speed": _player.current_speed(),
	}


func _face_visibility(subject: Vector3, subject_rig: Node3D, sp: Vector2,
		head_px: float, mouth_vp: float, frame_size: Vector2) -> Dictionary:
	var out := {"ok": false, "why": "ok", "dot": 1.0, "in": 0.0}
	if _cam.is_position_behind(subject):
		out["why"] = "behind"
		return out
	var frame := Rect2(Vector2.ZERO, frame_size)
	if frame.size.x < 1.0 or frame.size.y < 1.0:
		out["why"] = "no_viewport"
		return out
	var crop := clampf(maxf(head_px * INSET_HEADS, 90.0), 0.0, minf(frame.size.x, frame.size.y))
	var mouth_y: float = sp.y + head_px * 0.90
	if mouth_vp >= 0.0:
		mouth_y = mouth_vp
	var rect := Rect2(sp.x - crop * 0.5, mouth_y - crop * 0.52, crop, crop)
	var inter := rect.intersection(frame)
	var frac := 0.0
	if crop > 0.0:
		frac = (inter.size.x * inter.size.y) / (crop * crop)
	out["in"] = frac
	if frac < FACE_MIN_IN:
		out["why"] = "out_of_frame"
		return out
	var facing := 1.0
	if subject_rig != null and subject_rig.is_inside_tree():
		var fwd := subject_rig.global_transform.basis.z
		fwd.y = 0.0
		var to_cam := _cam.global_position - subject
		to_cam.y = 0.0
		if fwd.length() > 0.01 and to_cam.length() > 0.01:
			facing = fwd.normalized().dot(to_cam.normalized())
	out["dot"] = facing
	if facing < FACE_MIN_DOT:
		out["why"] = "back_of_head"
		return out
	var world := _cam.get_world_3d()
	var space := world.direct_space_state if world != null else null
	if space != null:
		var span := subject - _cam.global_position
		var to := subject
		if span.length() > OCCLUSION_SHORTEN:
			to = subject - span.normalized() * OCCLUSION_SHORTEN
		var q := PhysicsRayQueryParameters3D.create(_cam.global_position, to, 0b0001)
		q.collide_with_areas = false
		var skip: Array[RID] = []
		if subject_rig != null and subject_rig is CollisionObject3D:
			skip.append((subject_rig as CollisionObject3D).get_rid())
		if not skip.is_empty():
			q.exclude = skip
		if not space.intersect_ray(q).is_empty():
			out["why"] = "occluded"
			return out
	out["ok"] = true
	return out


func _lines_who() -> String:
	if _dir._index < 0 or _dir._index >= _dir._lines.size():
		return ""
	return String((_dir._lines[_dir._index] as Dictionary).get("who", ""))


func _teleport(p: Vector3) -> void:
	_player.global_position = p
	_player.velocity = Vector3.ZERO
	if _player.rig:
		_player.rig.global_position = p
	_player.snap_camera()


func _clear_bearing(marker: Vector3) -> Vector3:
	var space := _main.get_world_3d().direct_space_state
	if space == null:
		return marker + Vector3(0, 0.3, APPROACH)
	var from := marker + Vector3(0, 1.2, 0)
	for i in 48:
		var a := TAU * float(i) / 48.0
		var p := marker + Vector3(sin(a), 0.0, cos(a)) * APPROACH
		p.y = 0.3
		var q := PhysicsRayQueryParameters3D.create(from, p + Vector3(0, 0.9, 0), 0b0001)
		if space.intersect_ray(q).is_empty():
			return p
	return marker + Vector3(0, 0.3, APPROACH)


func _wipe(dir: String) -> void:
	var d := DirAccess.open(dir)
	if d == null:
		return
	d.list_dir_begin()
	var n := d.get_next()
	while n != "":
		if not d.current_is_dir():
			DirAccess.remove_absolute(dir.path_join(n))
		n = d.get_next()
	d.list_dir_end()


func _backup_save() -> void:
	for suffix in ["", ".bak"]:
		var src := SAVE_REL + String(suffix)
		if not FileAccess.file_exists(src):
			continue
		var dst := BACKUP_REL + String(suffix)
		DirAccess.copy_absolute(ProjectSettings.globalize_path(src),
			ProjectSettings.globalize_path(dst))
		var got := FileAccess.open(dst, FileAccess.READ)
		var sz := 0
		if got != null:
			sz = got.get_length()
			got.close()
		if sz <= 0:
			print("[probe] backup of %s is EMPTY — leaving the original in place" % src)
			DirAccess.remove_absolute(ProjectSettings.globalize_path(dst))
			continue
		print("[probe] backed up %s (%d bytes)" % [src, sz])
		DirAccess.remove_absolute(ProjectSettings.globalize_path(src))


func _restore_save() -> void:
	for suffix in ["", ".bak"]:
		var bak := BACKUP_REL + String(suffix)
		if not FileAccess.file_exists(bak):
			continue
		var got := FileAccess.open(bak, FileAccess.READ)
		var sz := 0
		if got != null:
			sz = got.get_length()
			got.close()
		if sz <= 0:
			continue
		DirAccess.copy_absolute(ProjectSettings.globalize_path(bak),
			ProjectSettings.globalize_path(SAVE_REL + String(suffix)))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(bak))
