extends SceneTree
## Is the hand actually INSIDE the hip, or merely next to it?
##
## `hipFrac` uses a 13 cm ball around the upperleg joint. A relaxed arm hanging
## straight down puts the wrist roughly 6-9 cm from that joint on every rig, so
## the metric reads ~1.0 for a perfectly ordinary standing pose and cannot tell
## it apart from a hand buried in the trouser pocket. That ambiguity is why the
## first reading was not conclusive either way.
##
## So measure the thing that is unambiguous:
##   gap      horizontal distance from the wrist to the hip joint, MINUS the
##            hip's own half-width. Negative means the hand is inside the body
##            silhouette — that is the pockets pose, and it is a defect.
##   speed    wrist speed in mm/s at standstill. A prop reads under 5.
##   ratio    wrist height as a fraction of shoulder-to-wrist rest length.
##            1.00 = arm hanging straight, 0.6 = hand up at chest height.
##
## A person standing and talking has their hands somewhere between "hanging a
## little away from the thigh" and "up at the chest", and they do not stay in
## one place: the number to beat is the captured takes' 0.05-0.15 m of wrist
## travel per second.

const RigClass = preload("res://scripts/rig.gd")

const DT := 1.0 / 60.0

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var rig = RigClass.new()
	rig.build("mike")
	root.add_child(rig)
	var sk: Skeleton3D = rig.skel
	# The body's real half-width at the height the hand hangs at. The bone-to-bone
	# gap between the two upperleg joints is NOT that: measured on mike it is
	# 0.1445 m while the skinned mesh reaches 0.1864 m at the same height, so a
	# bone-based gap understates the body by 4 cm and reports a hand 4 cm further
	# out than it is.
	var pts: Array = rig._rest_silhouette()
	print("silhouette points: ", pts.size())
	print("rest arm length ", snappedf(float(rig.arm_geo["l"]["len"]), 0.0001), " m")
	# Cache the mesh's outermost +x by 1 cm height band.
	var bands := {}
	for p in pts:
		var v: Vector3 = p as Vector3
		var k := int(floor(v.y * 100.0))
		bands[k] = maxf(float(bands.get(k, 0.0)), v.x)
	print("mesh half-width at the wrist's height: ", _band_at(bands, 0.92), " m")

	for cfg in [{"speed": 0.0, "speaking": false, "gesture": "idle", "label": "standing, idle"},
			{"speed": 0.0, "speaking": true, "gesture": "explain", "label": "standing, talking"},
			{"speed": 0.0, "speaking": true, "gesture": "point", "label": "standing, pointing"},
			{"speed": 1.4, "speaking": false, "gesture": "idle", "label": "walking 1.4 m/s"}]:
		_measure(rig, sk, cfg, bands)
	quit(0)

## Outermost +x of the mesh within +-3 cm of height `y`, or 0 when the band is
## empty. Nearest-band lookup rather than interpolation: this is a silhouette
## clearance question and the mesh has no vertices between bands to average.
func _band_at(bands: Dictionary, y: float) -> float:
	var k := int(floor(y * 100.0))
	for off in [0, 1, -1, 2, -2, 3, -3]:
		if bands.has(k + int(off)):
			return float(bands[k + int(off)])
	return 0.0


func _measure(rig, sk: Skeleton3D, cfg: Dictionary, bands: Dictionary) -> void:
	rig._t = 0.0
	rig._phase = 0.0
	rig._speed = float(cfg["speed"])
	rig._talk_prev = {}
	rig._arm_blend = 1.0 if bool(cfg["speaking"]) else 0.0
	var lh := sk.find_bone(rig.model_bone("hand_l"))
	var rh := sk.find_bone(rig.model_bone("hand_r"))
	var ua_l := sk.find_bone(rig.model_bone("upperarm_l"))
	var arm_len: float = float(rig.arm_geo["l"]["len"])
	var sh_y: float = sk.get_bone_global_rest(ua_l).origin.y
	var n := int(20.0 / DT)
	var prev := Vector3.ZERO
	var dist := 0.0
	var lo_gap := 1e9
	var hi_gap := -1e9
	var lo_ratio := 9.0
	var hi_ratio := -9.0
	for i in n:
		rig.animate(DT, float(cfg["speed"]), bool(cfg["speaking"]), String(cfg["gesture"]))
		sk.force_update_all_bone_transforms()
		var w: Vector3 = sk.get_bone_global_pose(lh).origin
		if i > 0:
			dist += w.distance_to(prev)
		prev = w
		# Clearance against the MESH at this wrist's own height: how far the hand
		# is from the body's outer surface, in metres. Negative = inside it.
		var d2: float = w.x - _band_at(bands, w.y)
		lo_gap = minf(lo_gap, d2)
		hi_gap = maxf(hi_gap, d2)
		var ratio: float = (sh_y - w.y) / arm_len
		lo_ratio = minf(lo_ratio, ratio)
		hi_ratio = maxf(hi_ratio, ratio)
	var secs := float(n) * DT
	print("\n--- %s ---" % String(cfg["label"]))
	print("  wrist speed   %6.1f mm/s   (captures: 50-150 for a talking person)" % (dist / secs * 1000.0))
	print("  body clear    %6.3f .. %6.3f m  from the mesh surface at the wrist's height" % [lo_gap, hi_gap])
	print("  arm drop      %6.2f .. %6.2f   of full length (1.0 = straight down)" % [lo_ratio, hi_ratio])
	if lo_gap < 0.0:
		print("  <-- wrist is INSIDE the body silhouette: pockets")