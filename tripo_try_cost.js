// Which generation settings fit inside the 15 remaining credits?
//
// The detailed/quality settings 403 with code 2010. Rather than guess the
// price table (that endpoint needs signed headers), ask the real endpoint with
// progressively cheaper settings and read the code: 0 means accepted (and a
// task really starts), 2010 means still too expensive. Stop at the first
// acceptance so we don't burn credits on guesses.
const PORT = +(process.env.CDP_PORT || 9335);

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const j = JSON.parse(e.data);
    if (j.id && pending.has(j.id)) {
      const { resolve, reject } = pending.get(j.id);
      pending.delete(j.id);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
    }
  });
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    pending.set(my, { resolve, reject });
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => { if (pending.delete(my)) reject(new Error('timeout ' + m)); }, 60000);
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const PROMPT = 'Single-storey suburban house, gabled roof, pale blue clapboard siding, covered timber porch';

  const out = await ev(`(async () => {
    const variants = [
      { name: 'detailed-v3.1', body: { face_limit: 2000000, quad: false, visibility: 'public', model_version: 'v3.1-20260211', generate_parts: false, smart_poly: false, texture: true, delight: true, pbr: true, texture_alignment: 'original_image', texture_quality: 'detailed', geometry_quality: 'detailed', gen_image_model_version: 'flux.1_dev', prompt: ${JSON.stringify(PROMPT)} } },
      { name: 'standard-v3.1', body: { face_limit: 1000000, quad: false, visibility: 'public', model_version: 'v3.1-20260211', generate_parts: false, smart_poly: false, texture: true, delight: true, pbr: true, texture_alignment: 'original_image', texture_quality: 'standard', geometry_quality: 'standard', gen_image_model_version: 'flux.1_dev', prompt: ${JSON.stringify(PROMPT)} } },
      { name: 'standard-v2.5', body: { face_limit: 500000, quad: false, visibility: 'public', model_version: 'v2.5-20250123', generate_parts: false, smart_poly: false, texture: true, pbr: true, texture_alignment: 'original_image', texture_quality: 'standard', geometry_quality: 'standard', prompt: ${JSON.stringify(PROMPT)} } },
    ];
    const results = [];
    for (const v of variants) {
      const r = await fetch('https://api.tripo3d.ai/v2/studio/operation/text_to_model', {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(v.body),
      });
      const text = await r.text();
      results.push({ variant: v.name, status: r.status, body: text.slice(0, 400) });
      if (r.status === 200) break;
    }
    return results;
  })()`);
  for (const r of out) console.log(r.variant, '->', r.status, r.body);
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });