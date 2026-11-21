const MeshoptSimplifier = require('./tmp_threex/package/meshopt_simplifier.js');

(async () => {
  await MeshoptSimplifier.ready;
  const pos = new Float32Array([
    0,0,0, 1,0,0, 1,1,0, 0,1,0,
    0,0,1, 1,0,1, 1,1,1, 0,1,1,
  ]);
  const idx = new Uint32Array([
    0,1,2, 0,2,3, 4,6,5, 4,7,6, 0,4,5, 0,5,1,
    1,5,6, 1,6,2, 2,6,7, 2,7,3, 3,7,4, 3,4,0,
  ]);
  // args: indices, positions, stride, target_index_count, target_error, flags
  const [out, err] = MeshoptSimplifier.simplify(idx, pos, 3, 12, 1e-1, ['LockBorder']);
  console.log('simplified indices', out.length, 'error', err);
  const [out2, err2] = MeshoptSimplifier.simplify(idx, pos, 3, 6, 1e-1, []);
  console.log('aggressive', out2.length, 'error', err2);
})().catch(e => { console.error('FAIL', e); process.exit(1); });