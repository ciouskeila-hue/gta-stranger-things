extends SceneTree
## Minimal check: does MultiMesh round-trip a transform, and what does the raw
## buffer say? Distinguishes a probe artifact from a real placer bug.

func _initialize() -> void:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	var bm := BoxMesh.new()
	bm.size = Vector3(1, 1, 1)
	mm.mesh = bm
	mm.instance_count = 3
	for i in 3:
		var t := Transform3D(Basis.from_scale(Vector3(2.5, 2.5, 2.5)),
			Vector3(10.0 * i, 5.0, 7.0))
		mm.set_instance_transform(i, t)
	print("transform_format=%d (TRANSFORM_3D=%d)" % [mm.transform_format, MultiMesh.TRANSFORM_3D])
	print("read-back after set, NOT in tree:")
	for i in 3:
		var r := mm.get_instance_transform(i)
		print("  [%d] origin=%s scale=%s" % [i, str(r.origin), str(r.basis.get_scale())])
	var buf: PackedFloat32Array = mm.buffer
	print("buffer size=%d (expect 3*12=36)" % buf.size())
	var stride := 12
	if buf.size() >= stride * 3:
		for i in 3:
			var o := i * stride
			print("  buf[%d] = %s" % [i, str(buf.slice(o, o + stride))])
	# try setting via buffer instead
	var nb := PackedFloat32Array()
	nb.resize(stride * 3)
	for i in 3:
		var t2 := Transform3D(Basis.from_scale(Vector3(2.5, 2.5, 2.5)),
			Vector3(10.0 * i, 5.0, 7.0))
		var o2 := i * stride
		nb[o2 + 0] = t2.basis.x.x; nb[o2 + 1] = t2.basis.y.x; nb[o2 + 2] = t2.basis.z.x
		nb[o2 + 3] = t2.origin.x
		nb[o2 + 4] = t2.basis.x.y; nb[o2 + 5] = t2.basis.y.y; nb[o2 + 6] = t2.basis.z.y
		nb[o2 + 7] = t2.origin.y
		nb[o2 + 8] = t2.basis.x.z; nb[o2 + 9] = t2.basis.y.z; nb[o2 + 10] = t2.basis.z.z
		nb[o2 + 11] = t2.origin.z
	mm.buffer = nb
	print("after buffer write, read-back:")
	for i in 3:
		var r3 := mm.get_instance_transform(i)
		print("  [%d] origin=%s scale=%s" % [i, str(r3.origin), str(r3.basis.get_scale())])
	quit()
