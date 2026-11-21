// Render every room of a location (or a list of locations) with Blender and
// write a comparison manifest the viewer reads.
//
//   node render_all.js Arcade ByersHouse HawkinsLab
//   node render_all.js --all            (every location, slow)
//
// Runs Blender once per room, sequentially; each Blender launch costs ~2 s plus
// render time, so this is meant to be run in the background.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = 'C:/Users/pc/gta-web';
const BLENDER = path.join(ROOT, 'toolchain/blender/blender-4.5.15-windows-x64/blender.exe');
const SCRIPT = path.join(ROOT, 'blender/build_room.py');
const PLAN = path.join(ROOT, 'web/assets/floorplans.json');
// Renders live under web/ so the static server can serve them next to the
// viewer; a directory outside the server root is a 404 in the comparison page.
const OUT = path.join(ROOT, 'web/renders');
const SAMPLES = process.env.SAMPLES || '40';
const WIDTH = process.env.WIDTH || '1200';
// FORCE=1 re-renders rooms that already have images — needed whenever the
// builder changes, since an existing PNG is otherwise treated as up to date.
const FORCE = !!process.env.FORCE;

const plans = JSON.parse(fs.readFileSync(PLAN, 'utf8'));

let targets = process.argv.slice(2);
if (!targets.length || targets[0] === '--all') {
  targets = plans.map(p => p.location);
}

fs.mkdirSync(OUT, { recursive: true });
const manifestPath = path.join(OUT, 'manifest.json');
const manifest = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  : { rooms: [] };
const have = new Set(manifest.rooms.map(r => r.location + '/' + r.room));

let done = 0, total = 0;
for (const loc of targets) {
  const plan = plans.find(p => p.location.toLowerCase() === loc.toLowerCase());
  if (!plan) { console.error('no location ' + loc); continue; }
  total += plan.rooms.length;
}

for (const loc of targets) {
  const plan = plans.find(p => p.location.toLowerCase() === loc.toLowerCase());
  if (!plan) continue;

  for (let i = 0; i < plan.rooms.length; i++) {
    const room = plan.rooms[i];
    const tag = `${plan.location}_${room.name}`;
    if (!FORCE && have.has(plan.location + '/' + room.name) &&
        fs.existsSync(path.join(OUT, tag + '_hero.png'))) {
      done++;
      continue;
    }
    const r = spawnSync(BLENDER, [
      '--background', '--factory-startup', '-P', SCRIPT, '--',
      '--plan', PLAN,
      '--location', plan.location,
      '--room', String(i),
      '--out', OUT,
      '--samples', SAMPLES,
      '--width', WIDTH,
    ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

    const out = (r.stdout || '') + (r.stderr || '');
    const ok = /BUILD_OK/.test(out);
    if (!ok) {
      const m = out.match(/Traceback[\s\S]{0,900}/);
      console.error(`FAIL ${tag}: ${m ? m[0].split('\n').slice(-4).join(' | ') : out.slice(-300)}`);
    } else {
      const stats = (out.match(/BUILD_OK[^\n]*/) || [''])[0];
      const src = path.join(ROOT, 'web/assets/buildings', plan.location, room.name + '.png');
      const entry = {
        location: plan.location,
        room: room.name,
        index: i,
        src: fs.existsSync(src)
          ? `assets/buildings/${plan.location}/${room.name}.png` : null,
        top: `${tag}_top.png`,
        hero: `${tag}_hero.png`,
        stats,
      };
      const at = manifest.rooms.findIndex(x => x.location === plan.location && x.room === room.name);
      if (at >= 0) manifest.rooms[at] = entry; else manifest.rooms.push(entry);
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
      console.log(`OK ${tag}  (${++done}/${total})  ${stats.replace(/BUILD_OK \S+ /, '')}`);
    }
    if (!ok) done++;
  }
}

console.log(`manifest: ${manifest.rooms.length} rooms -> ${manifestPath}`);
