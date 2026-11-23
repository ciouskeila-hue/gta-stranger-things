// tools/ci/boot-profile.js — 启动卡顿定位：记录载入状态文字、长任务（>50 ms 的主线程阻塞）和序章阶段
module.exports = async T => {
  const { ev, note, mark } = T;
  mark('profile');
  await ev(`(() => { window.__bp = { st: [], lt: [], t0: performance.now() };
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__bp.lt.push({ at: +((e.startTime) / 1000).toFixed(2), ms: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
    let last = ''; setInterval(() => { const s = (document.getElementById('status') || {}).textContent || ''; const P = window.__pro; const k = s + ' | ' + (P ? P.phase : '-');
      if (k !== last) { last = k; window.__bp.st.push({ at: +(performance.now() / 1000).toFixed(2), s: k.slice(0, 80) }); } }, 50); return 1; })()`);
  await T.waitFor('!!(window.__pro && window.__pro.phase === "00A")', 240000);
  await T.sleep(12000);
  const bp = await ev('window.__bp');
  note({ status: bp.st, longTasks: bp.lt.filter(x => x.ms > 300) });
  // 序章里自己记的分段耗时（如果有）
  note({ proTiming: await ev('window.__pro && window.__pro.timing || null') });
  note({ retarget: await ev('globalThis.__rtTiming || null') });
};
