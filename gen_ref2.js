// T-pose reference for 3D reconstruction. pollinations free tier: 1 img / 45 s.
const fs = require('fs');
const path = require('path');
const OUT = path.resolve('dl/refs');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const P = [
  'full body 3d character reference sheet photo, single boy standing alone',
  'T pose, both arms stretched horizontally out to the sides at shoulder height, elbows straight, hands open with fingers visible',
  'legs straight and together, feet apart slightly, standing barefoot on white floor',
  '12 year old slim boy, messy dark brown mop top hair, pale skin, neutral face looking straight at camera',
  'wearing an open brown zip jacket over a red and white striped t-shirt and light blue jeans',
  'plain white seamless background, flat even studio lighting, no shadows, full body in frame with margin',
  'photorealistic, detailed skin and fabric texture, realistic human proportions, orthographic front view'
].join(', ');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const q = encodeURIComponent(P);
  for (const seed of [2201, 2214, 2227]) {
    const url = `https://image.pollinations.ai/prompt/${q}?model=sana&width=832&height=1216&nologo=true&seed=${seed}`;
    const dest = path.join(OUT, `tpose_${seed}.png`);
    for (let a = 0; a < 5; a++) {
      try {
        const res = await fetch(url);
        if (res.status === 402) { await sleep(22000); continue; }
        if (!res.ok) { console.log('FAIL', res.status, seed); break; }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 12000) { console.log('tiny, retry', seed); await sleep(20000); continue; }
        fs.writeFileSync(dest, buf);
        console.log(res.status, (buf.length / 1024).toFixed(0) + ' KB', dest);
        break;
      } catch (e) { console.log('ERR', seed, e.message); await sleep(9000); }
    }
    await sleep(48000);
  }
})();