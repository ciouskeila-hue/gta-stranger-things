// Hunt for a reference where the arms are visibly out of the pockets.
//
// pollinations free tier allows one image / 45 s, so this writes however many
// it can and the caller picks the best by eye. Prompt notes: never mention
// skin or barefoot (it drifts to undressed), and describe the arm pose in the
// negative as well as the positive.
const fs = require('fs');
const path = require('path');
const OUT = path.resolve('dl/refs');
const N = +(process.argv[2] || 5);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const P = [
  'full body studio photograph of a 12 year old boy, fully dressed',
  'he stands straight facing the camera with both arms hanging straight down at his sides, away from his body, hands empty and open beside his thighs',
  'NO hands in pockets, NO hands on hips, NO crossed arms',
  'wearing an open brown corduroy jacket over a red and white striped t-shirt, light blue jeans, white sneakers',
  'messy dark brown bowl cut hair, neutral face, looking into the lens',
  'seamless light grey background, soft even light, whole body head to shoes in frame',
  'photorealistic, realistic human proportions, detailed fabric and hair, 3d game character reference shot'
].join(', ');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const q = encodeURIComponent(P);
  for (let i = 0; i < N; i++) {
    const seed = 4400 + i * 29;
    const url = `https://image.pollinations.ai/prompt/${q}?model=sana&width=832&height=1216&nologo=true&seed=${seed}`;
    const dest = path.join(OUT, `arms_${seed}.png`);
    for (let a = 0; a < 4; a++) {
      try {
        const res = await fetch(url);
        if (res.status === 402) { await sleep(23000); continue; }
        if (!res.ok) { console.log('FAIL', res.status, seed); break; }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 12000) { await sleep(21000); continue; }
        fs.writeFileSync(dest, buf);
        console.log('ok', seed, (buf.length / 1024).toFixed(0) + ' KB');
        break;
      } catch (e) { console.log('ERR', seed, e.message); await sleep(9000); }
    }
    await sleep(46000);
  }
  console.log('done');
})();