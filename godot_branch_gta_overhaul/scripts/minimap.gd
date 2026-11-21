class_name Minimap
extends Control
## Bottom-right minimap, ported from the browser build's drawMinimap().
##
## The browser draws the real town art (hawkins_world.png) cropped to a square
## window centred on the player: 220 m across the map, north up, no rotation.
## The art is 5376x3072 px for a 672x384 m world, exactly 8 px per metre. It is
## boxed down once at load to 1 px per metre (_downsample_once), so a 220 m
## window is a 220x220 texel source rect drawn 1:1 into the 220 px control —
## the same framing the browser shows, without an 8:1 downsample every frame.
##
## The player and the story are located by the script they run rather than by
## scene path: the HUD builds this node in its own _ready, which runs before
## main spawns either of them, so the lookup is retried for a few seconds
## instead of done once.
##
## M toggles it, exactly as in the browser. It is mouse-transparent, so it never
## eats a click meant for the world.

## World size in metres, from data/town.json (worldW / worldD).
const WORLD_SIZE := Vector2(672.0, 384.0)
## Metres visible across the map. Copied from the browser's `spanM`.
const SPAN_M := 220.0
## Control size in UI pixels: the browser's 220x220 CSS box.
const SIZE_PX := 220.0
## Distance from the screen corner, as #minimap's right/bottom in index.html.
const MARGIN_PX := 14.0

## Colours lifted from web/index.html and web/game.js.
const BACKGROUND := Color(0.0235, 0.0392, 0.0627, 0.92)   # rgba(6,10,16,.92)
const FRAME := Color(0.4706, 0.7059, 0.8627, 0.30)        # rgba(120,180,220,.3)
const ARROW_FILL := Color(1.0, 0.2902, 0.2392)            # #ff4a3d
const ARROW_LINE := Color(0.0, 0.0, 0.0, 0.6)
const PIN_FILL := Color(1.0, 0.8196, 0.4000)              # #ffd166
const PIN_LINE := Color(0.0, 0.0, 0.0, 0.75)

const ART_PATH := "res://assets/world/hawkins_world.png"
## The browser clamps the waypoint kind at the rim: W/2 - 14 on the 440 px
## backing canvas, i.e. 7 CSS px inside the edge.
const PIN_INSET := 7.0

var _art: Texture2D
var _player: Node3D
var _story: Node
var _shown := true
var _search_frames := 0
## Cached polygons: rebuilding these every frame is garbage the 60 fps target
## can do without. The outlines are the closed forms, built once in _ready.
## The browser drew these on a 440 px backing canvas shown at 220 CSS px, so
## they came out at half the sizes below. At 220 px on a 1600x900 window that
## read as a speck next to the town art, and the black outline ate most of it.
## Scaled back up here so the heading is legible at the size the map is drawn.
var _arrow := PackedVector2Array([
	Vector2(0.0, -9.5), Vector2(5.5, 6.0), Vector2(0.0, 3.0), Vector2(-5.5, 6.0),
])
var _pin := PackedVector2Array([
	Vector2(0.0, -6.5), Vector2(4.5, 0.0), Vector2(0.0, 6.5), Vector2(-4.5, 0.0),
])
var _arrow_outline := PackedVector2Array()
var _pin_outline := PackedVector2Array()


func _ready() -> void:
	# Bottom-right with the browser's 14 px margin (#minimap { right:14px;
	# bottom:14px; width/height:220px }). All four anchors pin to that corner so
	# the margin holds at any window size; anchored here rather than in the .tscn
	# so the numbers live in the named constants above.
	anchor_left = 1.0
	anchor_top = 1.0
	anchor_right = 1.0
	anchor_bottom = 1.0
	offset_right = -MARGIN_PX
	offset_bottom = -MARGIN_PX
	offset_left = -(SIZE_PX + MARGIN_PX)
	offset_top = -(SIZE_PX + MARGIN_PX)
	custom_minimum_size = Vector2(SIZE_PX, SIZE_PX)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	var art: Texture2D = load(ART_PATH) as Texture2D
	if art == null:
		push_error("minimap: could not load " + ART_PATH)
	else:
		_art = _downsample_once(art)
	_arrow_outline = _arrow.duplicate()
	_arrow_outline.append(_arrow[0])
	_pin_outline = _pin.duplicate()
	_pin_outline.append(_pin[0])
	_find_actors()


## The art is 8 px per metre but the map shows 1 px per metre, so the GPU would
## have to average an 8x8 block for every destination pixel on every frame:
## nearest throws 63 of the 64 texels away (speckle, and it crawls while walking)
## and linear on a 5376 px texture with no mipmaps still aliases, because the
## filter has no knowledge of the 8:1 ratio. Boxing it down once at load to
## exactly 1 px per metre turns the per-frame draw into a plain 1:1 crop of a
## 672x384 texture — crisp, stable, and cheaper than the 8:1 sample it replaces.
##
## _draw_art derives px_per_m from the texture width, so the crop maths below is
## unchanged by the smaller texture: 672/672 = 1 px per metre, a 220 m window is
## 220 px, and the 220 px box draws it 1:1.
func _downsample_once(art: Texture2D) -> Texture2D:
	var src_img: Image = art.get_image()
	if src_img == null:
		return art
	src_img = src_img.duplicate()
	if src_img.is_compressed():
		src_img.decompress()
	var src_w := src_img.get_width()
	var src_h := src_img.get_height()
	var factor := maxi(1, int(round(float(src_w) / WORLD_SIZE.x)))
	if factor <= 1:
		return art
	var factor_h := maxi(1, int(round(float(src_h) / WORLD_SIZE.y)))
	if factor_h != factor:
		# A non-square atlas would need a separate metre scale per axis; the
		# shipped art is exactly 8 px per metre both ways, so refuse to guess.
		push_warning("minimap: atlas is not square in metres; using it as-is")
		return art
	src_img.resize(src_w / factor, src_h / factor, Image.INTERPOLATE_LANCZOS)
	return ImageTexture.create_from_image(src_img)


func _process(_dt: float) -> void:
	# A freed node leaves a stale reference; drop it and look again.
	if _player != null and not is_instance_valid(_player):
		_player = null
	if _story != null and not is_instance_valid(_story):
		_story = null
	# The player does not exist yet while the HUD is being built; retry briefly.
	if (_player == null or _story == null) and _search_frames < 180:
		_search_frames += 1
		_find_actors()
	# Never touch `visible`: a hidden Control stops receiving input, so M could
	# not bring the minimap back. _draw draws nothing instead, which clears the
	# canvas just the same.
	queue_redraw()


func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey):
		return
	var key := event as InputEventKey
	var is_m: bool = key.physical_keycode == KEY_M or key.keycode == KEY_M
	# The browser's key handler returns early while story.busy, so M does
	# nothing during a cutscene. Query the camera meta rather than
	# `visible`: this node stays visible even while hidden (see _process).
	if key.pressed and not key.echo and is_m and not _scene_running():
		_shown = not _shown
		queue_redraw()
		get_viewport().set_input_as_handled()


## main spawns the player and the story under Main, and this node is built
## inside Hud._ready, so both may be missing here. A null result is normal on
## the first frames and is retried by _process.
func _find_actors() -> void:
	var root := get_tree().root
	if root == null:
		return
	if _player == null:
		# Player (player.gd) is a CharacterBody3D: a Node3D with a position.
		var p_node: Node = _find_by_script(root, "res://scripts/player.gd")
		if p_node != null and p_node is Node3D:
			_player = p_node as Node3D
	if _story == null:
		_story = _find_by_script(root, "res://scripts/story.gd")


## Found by script rather than by node path, so behaviour does not depend on
## where main chooses to parent them.
func _find_by_script(node: Node, script_path: String) -> Node:
	var node_script: Script = node.get_script() as Script
	# Guarded: a script set up at runtime (none here today) can have no path.
	if node_script != null and node_script.resource_path == script_path:
		return node
	for child: Node in node.get_children():
		var found: Node = _find_by_script(child, script_path)
		if found != null:
			return found
	return null


## True while a director scene owns the camera (player.gd marks the camera with
## the "locked" meta). The browser hides the minimap under a cutscene too.
func _scene_running() -> bool:
	if _player == null:
		return false
	var cam_v: Variant = _player.get("camera")
	if cam_v is Camera3D:
		var cam := cam_v as Camera3D
		return cam.has_meta("locked") and bool(cam.get_meta("locked"))
	return false


func _draw() -> void:
	# M toggled it off, or a scene is playing: the browser hides it in both
	# cases. Drawing nothing leaves the canvas blank on the next redraw.
	if not _shown or _scene_running():
		return
	var box := size
	if box.x <= 1.0 or box.y <= 1.0:
		box = Vector2(SIZE_PX, SIZE_PX)

	draw_rect(Rect2(Vector2.ZERO, box), BACKGROUND, true)
	_draw_art(box)
	_draw_north(box)
	_draw_player(box)
	_draw_pin(box)
	# 1 px frame, as rgba(120,180,220,.3) on #minimap.
	draw_rect(Rect2(Vector2.ZERO, box), FRAME, false, 1.0)


## The map never rotates, so north is always screen-up. Marking it stops the
## unrotated map reading as "the map is stuck" the first time the hero turns.
func _draw_north(box: Vector2) -> void:
	var c := Vector2(box.x * 0.5, 13.0)
	draw_colored_polygon(PackedVector2Array([
		c + Vector2(0.0, -5.0), c + Vector2(4.0, 3.0), c + Vector2(0.0, 1.0),
		c + Vector2(-4.0, 3.0)]), Color(0.92, 0.95, 1.0, 0.9))
	draw_string(ThemeDB.fallback_font, c + Vector2(-4.5, 15.0), "N",
		HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color(0.92, 0.95, 1.0, 0.95))


## One textured quad per frame: the source region is the square of art under the
## player, and the destination is the whole control. Near the map edge the
## source is clipped to the texture and the destination shrinks with it, leaving
## the dark backdrop where the browser's drawImage would also leave it.
func _draw_art(box: Vector2) -> void:
	if _art == null or _player == null:
		return
	var art_size := Vector2(float(_art.get_width()), float(_art.get_height()))
	if art_size.x <= 0.0 or art_size.y <= 0.0:
		return
	# Read off the texture rather than hardcoded, so this maths holds for both the
	# 8 px/m atlas and the 1 px/m copy _ready builds from it. In the 1 px/m case
	# span_px == SPAN_M and px_scale == 1, i.e. an exact 1:1 crop.
	var px_per_m: float = art_size.x / WORLD_SIZE.x
	var span_px: float = SPAN_M * px_per_m
	var pos: Vector3 = _player.global_position
	var centre := Vector2(
		(pos.x + WORLD_SIZE.x * 0.5) * px_per_m,
		(pos.z + WORLD_SIZE.y * 0.5) * px_per_m)
	var wanted := Rect2(centre - Vector2(span_px, span_px) * 0.5, Vector2(span_px, span_px))
	# Clip the 1760 px window to the art, as the browser's drawImage does when the
	# player walks to the edge of the town.
	var src_top_left := Vector2(maxf(wanted.position.x, 0.0), maxf(wanted.position.y, 0.0))
	var src_end := Vector2(minf(wanted.end.x, art_size.x), minf(wanted.end.y, art_size.y))
	var src := Rect2(src_top_left, src_end - src_top_left)
	if src.size.x <= 0.0 or src.size.y <= 0.0:
		return
	var px_scale: float = box.x / span_px
	var dest := Rect2((src.position - wanted.position) * px_scale, src.size * px_scale)
	draw_texture_rect_region(_art, dest, src)


## North-up triangle at the centre, rotated by the camera yaw. The browser
## rotates the canvas by -yaw; Godot 2D rotation is clockwise-positive on a
## y-down canvas, so -yaw is the same direction here. Sizes are half the
## browser's backing-canvas values: 440 px backing shown at 220 CSS px.
func _draw_player(box: Vector2) -> void:
	if _player == null:
		return
	var heading := 0.0
	var yaw_v: Variant = _player.get("yaw")
	if yaw_v is float or yaw_v is int:
		heading = float(yaw_v)
	draw_set_transform(box * 0.5, -heading, Vector2.ONE)
	draw_colored_polygon(_arrow, ARROW_FILL)
	draw_polyline(_arrow_outline, ARROW_LINE, 1.0, true)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


## The browser's `story.marker`. The port has no separate waypoint system — the
## marker lives on each mission — so the pin is the next errand, the same
## target the objective tracker names.
func _draw_pin(box: Vector2) -> void:
	if _story == null or _player == null:
		return
	var raw: Variant = _story.call("next_mission")
	if not (raw is Dictionary):
		return
	var mission: Dictionary = raw
	if mission.is_empty():
		return
	var wp_v: Variant = _story.call("marker_world", mission)
	if not (wp_v is Vector3):
		return
	var wp: Vector3 = wp_v
	var pos: Vector3 = _player.global_position
	# 1 px per metre at this size, so the offset is the metre delta directly.
	var delta := Vector2(wp.x - pos.x, wp.z - pos.z)
	var lim: float = minf(box.x, box.y) * 0.5 - PIN_INSET
	var r: float = delta.length()
	var clamp_k := 1.0
	if r > lim and r > 0.0:
		clamp_k = lim / r
	var at: Vector2 = box * 0.5 + delta * clamp_k
	draw_set_transform(at, 0.0, Vector2.ONE)
	draw_colored_polygon(_pin, PIN_FILL)
	draw_polyline(_pin_outline, PIN_LINE, 1.0, true)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)