// Clothed T-pose reference for 3D reconstruction.
//
// Prompt discipline, learned the hard way: never say "barefoot", never say
// "skin", always state the full outfit as mandatory and repeat that the figure
// is fully dressed. pollinations' `sana` will otherwise drift to undressed,
// which is both unusable and not something this project will touch.
const fs = require('fs');
const path = require('path');
const OUT = path.resolve('dl/refs');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const P = [
  'full body photograph of a 12 year old boy, fully clothed in jeans and a jacket from neck to ankles',
  'T pose, arms stretched straight out sideways at shoulder height, legs straight and slightly apart, standing upright',
  'he is wearing a brown corduroy zip up jacket, a red and white striped t shirt, light blue straight leg jeans, white sneakers, socks',
  'entire outfit is worn and fully visible, sleeves and trouser cuffs in place',
  'messy dark brown mop top hair, neutral expression, looking straight at camera',
  'plain light grey seamless studio background, flat even studio lighting, full body from head to shoes inside frame',
  'photorealistic photograph, realistic human proportions, detailed fabric texture, front orthographic view, 3d character reference'
].join(', ');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const q = encodeURIComponent(P);
  for (const seed of [3301, 3313]) {
    const url = `https://image.pollinations.ai/prompt/${q}?model=sana&width=832&height=1216&nologo=true&seed=${seed}`;
    const dest = path.join(OUT, `tpose_${seed}.png`);
    for (let a = 0; a < 5; a++) {
      try {
        const res = await fetch(url);
        if (res.status === 402) { await sleep(22000); continue; }
        if (!res.ok) { console.log('FAIL', res.status, seed); break; }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 12000) { await sleep(20000); continue; }
        fs.writeFileSync(dest, buf);
        console.log(res.status, (buf.length / 1024).toFixed(0) + ' KB', dest);
        break;
      } catch (e) { console.log('ERR', seed, e.message); await sleep(9000); }
    }
    await sleep(48000);
  }
})();