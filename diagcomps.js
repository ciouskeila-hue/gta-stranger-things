// List building components by size, with the tile images inside each, so it is
// obvious whether a 1x1 "building" is a real shed or a fragment of a larger
// house that a tree split apart.
//   node diagcomps.js <worldDir>
const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8'));
const cat = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_cat.json'), 'utf8'));
const catgid = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_catgid.json'), 'utf8'));
const gids = JSON.parse(fs.readFileSync(path.join(dir, 'gids.json'), 'utf8'));
const W = meta.cols, H = meta.rows;

const seen = new Uint8Array(W * H);
const comps = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const p = y * W + x;
  if (seen[p] || cat[p] !== 'building') continue;
  const q = [p]; seen[p] = 1;
  let x0 = x, x1 = x, y0 = y, y1 = y;
  const cells = [];
  for (let i = 0; i < q.length; i++) {
    const c = q[i], cx = c % W, cy = (c / W) | 0;
    cells.push([cx, cy]);
    if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
    if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const np = ny * W + nx;
      if (seen[np] || cat[np] !== 'building') continue;
      seen[np] = 1; q.push(np);
    }
  }
  const imgs = {};
  for (const [cx, cy] of cells) {
    const g = catgid[cy * W + cx];
    const name = (g && gids[g] ? gids[g].image : '').split('/').pop() || '?';
    const base = name.replace(/-\d+\.png$/, '').replace(/\.png$/, '');
    imgs[base] = (imgs[base] || 0) + 1;
  }
  comps.push({ x0, y0, x1, y1, n: q.length, imgs });
}
comps.sort((a, b) => a.n - b.n);
for (const c of comps) {
  if (c.n > 3) continue;
  const names = Object.entries(c.imgs).map(([k, v]) => `${k}×${v}`).join(' ');
  console.log(`${c.x0},${c.y0} ${c.x1 - c.x0 + 1}x${c.y1 - c.y0 + 1}  ${names}`);
}
console.log('total comps', comps.length, ' size<=3:', comps.filter(c => c.n <= 3).length);
const big = comps.slice().sort((a, b) => b.n - a.n).slice(0, 8);
console.log('largest:');
for (const c of big) console.log(`  ${c.x0},${c.y0} ${c.x1 - c.x0 + 1}x${c.y1 - c.y0 + 1} n=${c.n}  ${Object.entries(c.imgs).map(([k, v]) => k + '×' + v).slice(0, 5).join(' ')}`);