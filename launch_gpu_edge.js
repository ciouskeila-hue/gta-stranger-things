// Launch a separate Edge instance WITH hardware acceleration, so WebGPU can be
// probed without disturbing the long-running game browser on port 9222.
const { spawn } = require('child_process');

const PORT = 9338;
const PROFILE = 'C:\\Users\\pc\\gta-web\\.gpuporf';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const args = [
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--window-size=1200,800',
  // deliberately NO --disable-gpu; force the discrete adapter
  '--ignore-gpu-blocklist',
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan,WebGPU',
  '--use-angle=d3d11',
  'about:blank',
];

const p = spawn(EDGE, args, { detached: true, stdio: 'ignore' });
p.unref();
console.log('launched pid', p.pid, 'port', PORT);
