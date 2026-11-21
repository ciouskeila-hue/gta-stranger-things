// Generate photoreal character reference images (free) via pollinations.ai.
//   node gen_ref.js [n] [outPrefix]
// pollinations rate-limits free users to one image / 45 s, and the default
// model 402s — `model=sana` is the free one.
const fs = require('fs');
const path = require('path');

const OUT = path.resolve('dl/refs');
const N = +(process.argv[2] || 1);
const PREFIX = process.argv[3] || 'ref';

const PROMPT = [
  'single subject full body character reference photo',
  'one 12 year old slim boy standing upright facing the camera, arms hanging straight down at his sides, hands open and clearly visible outside his clothing, feet together',
  'messy dark brown mop top hair with a fringe, pale skin, brown eyes, neutral expression looking at camera',
  'outfit: open brown corduroy zip up jacket over a red and white horizontal striped t-shirt, light blue straight leg jeans, white low top sneakers',
  'plain seamless light grey studio backdrop, soft even studio lighting, entire body from top of head to shoes visible with margin',
  'photorealistic photograph, natural skin texture, realistic proportions, shot on 50mm lens, sharp focus, high detail'
].join(', ');

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const q = encodeURIComponent(PROMPT);
  for (let i = 0; i < N; i++) {
    const seed = 701 + i * 13;
    const url = `https://image.pollinations.ai/prompt/${q}?model=sana&width=832&height=1216&nologo=true&seed=${seed}`;
    const dest = path.join(OUT, `${PREFIX}_${seed}.png`);
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await fetch(url);
        if (res.status === 402) {
          const wait = 20 + attempt * 20;
          console.log('rate limited, waiting', wait, 's');
          await sleep(wait * 1000);
          continue;
        }
        if (!res.ok) { console.log('FAIL', res.status, seed); break; }
        const buf = Buffer.from(await res.arrayBuffer());
        fs.writeFileSync(dest, buf);
        console.log(res.status, (buf.length / 1024).toFixed(0) + ' KB', dest);
        break;
      } catch (e) {
        console.log('ERR', seed, e.message);
        await sleep(8000);
      }
    }
    if (i < N - 1) await sleep(50000);
  }
})();