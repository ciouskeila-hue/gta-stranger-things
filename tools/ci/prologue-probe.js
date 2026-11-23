// tools/ci/prologue-probe.js — 序章找 bug：不是照剧本通关，而是专门去“捣乱”
//   1 念力举人（布伦纳 / 押送员 / 清运员 / 隔着观察窗的技师）→ 任务失败 → 回检查点后能不能接着玩
//   2 故意被发现 → 检查点恢复是否干净（物件状态、NPC 位置、念力状态）
//   3 撞墙：每个可走区域 8 个方向各走 3 秒，记录有没有走出地图 / 穿进实体
//   4 每段过场一开始就按退格跳过；过场里狂点左键 / E
//   5 全程：镜头有没有进到墙里（每秒检查相机是否在实体盒子内）、主角是否掉出地面
module.exports = async T => {
  const { ev, note, tap, down, up, mouse, mark } = T;
  const K = +(process.env.SLOW || 1);
  const sleep = ms => T.sleep(ms * K);
  const bug = (msg, extra = {}) => note({ bug: msg, ...extra });
  const st = () => ev('window.__pro ? window.__pro.debug() : null');
  mark('boot');
  if (!(await T.waitFor('!!(window.__pro && window.__pro.phase && window.__pro.phase !== "boot")', 240000 * K))) { bug('prologue never booted'); return; }
  await T.lockPointer();
  // 相机穿墙 / 掉出地面的监视器（每 0.5 秒）
  await ev(`(() => { const P = window.__pro, g = window.__game; window.__probe = { camIn: [], fell: [], oob: [] };
    setInterval(() => { const Q = window.__pro; if (!Q || !Q.S) return; const c = g.camera.position, S = Q.S, e = Q.cast.eleven.pos;
      if (!Q.inCine) for (const s of S.solids) { if (c.x > s[0] + 0.02 && c.x < s[2] - 0.02 && c.z > s[1] + 0.02 && c.z < s[3] - 0.02 && c.y < 2.6 && c.y > 0.05 && e.z < 14) { window.__probe.camIn.push({ ph: Q.phase, cam: [c.x, c.y, c.z].map(v => +v.toFixed(2)), box: s.map(v => +v.toFixed(2)) }); break; } }
      const gy = S.groundY(e.x, e.z); if (e.y < gy - 0.3) window.__probe.fell.push({ ph: Q.phase, pos: [e.x, e.y, e.z].map(v => +v.toFixed(2)), gy: +gy.toFixed(2) });
      for (const s of S.solids) if (e.x > s[0] + 0.05 && e.x < s[2] - 0.05 && e.z > s[1] + 0.05 && e.z < s[3] - 0.05) { window.__probe.oob.push({ ph: Q.phase, pos: [e.x, e.z].map(v => +v.toFixed(2)), box: s.map(v => +v.toFixed(2)) }); break; }
    }, 500); return 1; })()`);
  const phaseIs = p => ev(`window.__pro && window.__pro.phase === ${JSON.stringify(p)}`);
  const waitPhase = async (p, ms = 120000) => { const t = Date.now(); while (Date.now() - t < ms * K) { if (await phaseIs(p)) return true; await T.sleep(250); } return false; };
  const aimAtActor = async who => {
    for (let k = 0; k < 5; k++) {
      await ev(`(() => { const g = window.__game, P = window.__pro, a = P.cast.${who}, c = g.camera.position, S = g.state; const h = a.head(new g.THREE.Vector3()); h.y -= 0.3;
        const dx = h.x - c.x, dy = h.y - c.y, dz = h.z - c.z; S.yaw = Math.atan2(-dx, -dz); S.pitch = Math.atan2(dy, Math.hypot(dx, dz)); return 1; })()`);
      await sleep(120);
    }
  };
  const skipTo = async cp => { await ev(`window.__pro.skipTo(${JSON.stringify(cp)})`); await sleep(1500); };
  const liftThrow = async (who, label, stand) => {
    if (stand) { await ev(`(() => { const P = window.__pro; P.cast.eleven.pos.set(${stand[0]}, 0, ${stand[1]}); return 1; })()`); await sleep(400); }
    await aimAtActor(who);
    const d0 = await st();
    note({ [label + ' aim']: d0.tk.cand, allowed: d0.tk.allowed });
    if (d0.tk.cand !== 'npc_' + (await ev(`window.__pro.cast.${who}.key`))) { bug(`${label}: 准星对着 ${who} 但念力目标是 ${d0.tk.cand}`); }
    await mouse('mousePressed'); await sleep(900); await T.shot(label + ' 举起来');
    note({ [label + ' lifted']: await ev('window.__pro.lifted()') });
    await T.look(0, -80, 6);
    await mouse('mouseReleased'); await sleep(250); await T.shot(label + ' 扔出去');
    await sleep(900); await T.shot(label + ' 落地');
    note({ [label + ' after']: await ev('window.__pro.lifted()') });
    // 应该任务失败并回检查点
    const t = Date.now(); let failed = false;
    while (Date.now() - t < 15000 * K) { if (await ev('!!(window.__pro && window.__pro.caught)')) failed = true; if (failed && !(await ev('window.__pro.caught'))) break; await T.sleep(200); }
    await sleep(1500); await T.shot(label + ' 失败后回检查点');
    const s = await st();
    note({ [label + ' restart']: { phase: s.phase, cp: s.cp, cast: s.cast, lifted: await ev('window.__pro.lifted()'), W: s.W } });
    if (!failed) bug(`${label}: 举起 ${who} 后没有任务失败`);
    return s;
  };

  // ---------------------------------------------------------------- 1. 00B 举布伦纳（被博士叫着用能力的时候）
  mark('1 · 00B 念力举布伦纳 → 任务失败');
  await skipTo('trial');
  if (!(await waitPhase('00B', 30000))) bug('skipTo(trial) did not reach 00B');
  await sleep(1200);
  const r1 = await liftThrow('brenner', '00B 布伦纳');
  if (r1.phase !== '00B') bug('举布伦纳失败后没有回到 00B', { phase: r1.phase });
  if (r1.cast.brenner && Math.abs(r1.cast.brenner.pos[1]) > 0.05) bug('回检查点后布伦纳还悬在空中', { pos: r1.cast.brenner.pos });
  // 回检查点后还能正常推滑块吗
  const s1 = await st();
  if (!s1.tk.allowed) bug('回到 00B 后念力不可用');
  // 隔着观察窗举技师（应该举不起来）
  await aimAtActor('tech');
  const s1b = await st(); note({ techAim: s1b.tk.cand });
  if (s1b.tk.cand === 'npc_carla') bug('隔着观察窗也能用念力举技师（应该被玻璃挡住，或者让玻璃碎掉）');

  // ---------------------------------------------------------------- 2. 00D 举押送员 / 清运员
  mark('2 · 00D 念力举押送员 → 任务失败');
  await skipTo('corridor');
  await waitPhase('00D', 20000); await sleep(1500);
  await liftThrow('orderly', '00D 押送员', [10.6, 1.0]);
  await sleep(1000);
  mark('2b · 00D 举清运员');
  await liftThrow('cleaner', '00D 清运员', [13.0, 4.0]);

  // ---------------------------------------------------------------- 3. 故意被发现
  mark('3 · 00D 故意走到押送员面前被发现');
  await skipTo('corridor'); await sleep(1500);
  await down('KeyW');
  for (let i = 0; i < 40; i++) {
    await ev(`(() => { const P = window.__pro, g = window.__game, e = P.cast.eleven.pos, o = P.cast.orderly.pos; const dx = o.x - e.x, dz = o.z - e.z; g.state.yaw = Math.atan2(-dx, -dz); return 1; })()`);
    if (await ev('!!window.__pro.caught')) break; await T.sleep(250);
  }
  await up('KeyW');
  const caught = await ev('!!window.__pro.caught'); note({ caught });
  await T.shot('00D 被发现');
  if (!caught) bug('走到押送员正面也没被发现');
  await sleep(4000);
  const s3 = await st(); note({ afterCaught: s3 });
  if (s3.phase !== '00D') bug('被发现后没有回到 00D 检查点', { phase: s3.phase });

  // ---------------------------------------------------------------- 4. 撞墙：每个区域 8 个方向
  mark('4 · 撞墙 / 穿模');
  const zones = [['corridor', null], ['outside', null]];
  for (const [cp] of zones) {
    await skipTo(cp); await sleep(1200);
    const start = await ev('window.__pro.cast.eleven.pos.toArray()');
    for (let k = 0; k < 8; k++) {
      await ev(`(() => { const g = window.__game; g.state.yaw = ${k} * Math.PI / 4; return 1; })()`);
      await down('KeyW'); await down('ShiftLeft'); await sleep(2600); await up('ShiftLeft'); await up('KeyW');
      const p = await ev('window.__pro.cast.eleven.pos.toArray().map(v => +v.toFixed(2))');
      note({ wall: cp, dir: k, pos: p, caught: await ev('!!window.__pro.caught') });
      if (await ev('!!window.__pro.caught')) { await sleep(3500); }
      await ev(`(() => { const P = window.__pro; P.cast.eleven.pos.set(${start[0]}, ${start[1]}, ${start[2]}); return 1; })()`);
      await sleep(300);
    }
    await T.shot('撞墙 ' + cp);
  }

  // ---------------------------------------------------------------- 5. 跳过所有过场 + 过场里乱点
  mark('5 · 开场：过场里狂点左键 / E，然后跳过');
  await skipTo('intro'); await sleep(800);
  for (let i = 0; i < 12; i++) { await mouse('mousePressed'); await T.sleep(40); await mouse('mouseReleased'); await tap('KeyE'); await T.sleep(120); }
  await tap('Backspace'); await sleep(600);
  for (let i = 0; i < 6 && !(await phaseIs('00B')); i++) { await tap('Backspace'); await sleep(700); }
  if (!(await waitPhase('00B', 30000))) bug('开场狂点 + 跳过后到不了 00B');
  const s5 = await st(); note({ afterSkipIntro: s5 });
  await T.shot('跳过开场后');
  // 00B 直接推过线，然后 00C 一开始就跳
  await ev('window.__pro.W.sliderX = 0.3');
  if (!(await waitPhase('00C', 20000))) bug('滑块过线后不进 00C');
  await sleep(300); await tap('Backspace'); await sleep(500);
  for (let i = 0; i < 10 && !(await phaseIs('00D')); i++) { await tap('Backspace'); await sleep(800); }
  if (!(await waitPhase('00D', 40000))) bug('00C 跳过后不进 00D');
  const s6 = await st(); note({ afterSkip00C: s6 });
  await T.shot('跳过 00C 后');
  const e6 = s6.eleven;
  if (Math.hypot(e6[0] - 9.2, e6[2] - 2.25) > 0.6) bug('跳过 00C 后十一不在布柜凹位', { pos: e6 });
  const slip = await ev('window.__pro.S ? null : null');

  // ---------------------------------------------------------------- 汇总
  mark('汇总');
  const pr = await ev('window.__probe');
  note({ camInsideWall: pr.camIn.slice(0, 20), camInsideWallCount: pr.camIn.length, fell: pr.fell.slice(0, 10), insideSolid: pr.oob.slice(0, 20), insideSolidCount: pr.oob.length });
  if (pr.camIn.length) bug(`镜头进到墙里 ${pr.camIn.length} 次`, { first: pr.camIn[0] });
  if (pr.fell.length) bug(`十一掉到地面以下 ${pr.fell.length} 次`, { first: pr.fell[0] });
  if (pr.oob.length) bug(`十一站进了实体里 ${pr.oob.length} 次`, { first: pr.oob[0] });
};
