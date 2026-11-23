// tools/ci/cpu-profile.js — 启动阶段 CPU 采样：哪些函数吃掉了主线程（按自身耗时排序）
module.exports = async T => {
  const { send, note } = T;
  await send('Profiler.enable');
  await send('Profiler.setSamplingInterval', { interval: 2000 });
  await send('Profiler.start');
  await T.waitFor('!!(window.__pro && window.__pro.phase === "00A")', 240000);
  await T.sleep(6000);
  const r = await send('Profiler.stop');
  const prof = r.result.profile;
  const dt = (prof.endTime - prof.startTime) / Math.max(1, prof.samples.length) / 1000;   // ms per sample
  const byId = new Map(prof.nodes.map(n => [n.id, n]));
  const self = new Map();
  const counts = new Map(); for (const s of prof.samples) counts.set(s, (counts.get(s) || 0) + 1);
  for (const [id, c] of counts) { const n = byId.get(id); const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + c * dt); }
  // 累计耗时（含子调用）：沿父链加
  const parent = new Map(); for (const n of prof.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const total = new Map();
  for (const [id, c] of counts) { const seen = new Set(); let p = id; while (p != null) { const n = byId.get(p); const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`; if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) || 0) + c * dt); } p = parent.get(p); } }
  const top = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => `${Math.round(v)}ms ${k}`);
  note({ selfTop: top(self) });
  note({ totalTop: top(total) });
};
