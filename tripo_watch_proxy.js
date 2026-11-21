// Wait until the LAN proxy is back, then drive the whole Tripo pipeline.
//
//   node tripo_watch_proxy.js [--proxy http://host:port] [--wait-min 720]
//
// Why this exists
// ---------------
// studio.tripo3d.ai is not reachable from this machine without the LAN proxy,
// and the proxy host (192.168.0.101:7897) is currently offline. Rather than
// babysit it by hand, this script polls the proxy every 20 s; the moment it
// answers a TLS request to the Tripo domain it launches the three stages that
// already exist (signup -> gen2 -> fetch + unpack) and then exits.
//
// It is deliberately idempotent: an account file that already exists is reused,
// and a model whose .glb is already on disk is skipped.
const net = require('net');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = 'C:\\Users\\pc\\gta-web';
const MODELS = path.join(ROOT, 'models_raw');
const DL = path.join(ROOT, 'dl');

function arg(name, dflt) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}

const PROXY = arg('--proxy', 'http://192.168.0.101:7897');
const WAIT_MIN = +(arg('--wait-min', '720'));
const HOST = PROXY.replace(/^https?:\/\//, '').split(':')[0];
const PORT = +(PROXY.replace(/^https?:\/\//, '').split(':')[1] || 7897);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A raw TCP connect is the cheapest possible liveness probe: no TLS, no HTTP,
// no dependence on whether the proxy itself can reach the outside world.
function tcpAlive(timeoutMs = 2500) {
  return new Promise((resolve) => {
    const s = new net.Socket();
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      s.destroy();
      resolve(v);
    };
    s.setTimeout(timeoutMs);
    s.once('connect', () => finish(true));
    s.once('timeout', () => finish(false));
    s.once('error', () => finish(false));
    s.connect(PORT, HOST);
  });
}

// The proxy being up is not the same as the proxy being able to reach Tripo.
// Ask it for the page through Node's fetch with a ProxyAgent when available.
async function tripoThroughProxy() {
  try {
    const undici = require(path.join(ROOT, 'node_modules', 'undici'));
    const agent = new undici.ProxyAgent(PROXY);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    const r = await undici.fetch('https://studio.tripo3d.ai/zh/generate', {
      dispatcher: agent,
      signal: ctl.signal,
      headers: { 'user-agent': 'Mozilla/5.0' },
    });
    clearTimeout(t);
    return r.ok;
  } catch (e) {
    return false;
  }
}

function loadPrompts() {
  const f = path.join(ROOT, 'tools', 'apkscan', 'tripo_prompts.json');
  if (!fs.existsSync(f)) return [];
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

function accountFile() {
  if (!fs.existsSync(DL)) return null;
  const f = fs.readdirSync(DL).filter((n) => /^tripo_account_\d+\.json$/.test(n));
  return f.length ? path.join(DL, f[0]) : null;
}

function main() {
  return new Promise(() => {});
}

// Stage driver. Each step shells out to the script that already does that one
// job, so this file never reimplements browser automation.
function run(cmd, args, label) {
  console.log(`\n=== ${label} ===`);
  try {
    const out = execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', timeout: 1800000 });
    if (out) console.log(out.slice(-4000));
    return true;
  } catch (e) {
    console.log(`${label} FAILED: ${e.message}`);
    if (e.stdout) console.log(String(e.stdout).slice(-2000));
    if (e.stderr) console.log(String(e.stderr).slice(-2000));
    return false;
  }
}

async function runAll() {
  const prompts = loadPrompts();
  console.log(`prompts: ${prompts.length}`);

  if (!accountFile()) {
    console.log('no saved account — running signup');
    run('node', [path.join(ROOT, 'tripo_signup.js'), '--port', '9335', '--profile', 'edge_tripo'], 'signup');
  } else {
    console.log(`account: ${accountFile()}`);
  }

  for (const p of prompts) {
    const slug = String(p.slug);
    const outGlb = path.join(MODELS, slug + '.glb');
    if (fs.existsSync(outGlb) && fs.statSync(outGlb).size > 1024) {
      console.log(`skip ${slug} (already have ${fs.statSync(outGlb).size} bytes)`);
      continue;
    }
    const urlFile = path.join(MODELS, slug + '.url');
    if (!fs.existsSync(urlFile)) {
      const ok = run('node', [path.join(ROOT, 'tripo_gen2.js'), String(p.prompt), slug, '900'], `gen ${slug}`);
      if (!ok) continue;
    }
    const url = fs.readFileSync(urlFile, 'utf8').trim();
    run('node', [path.join(ROOT, 'tripo_fetch.js'), url, path.join(MODELS, slug + '_meshopt.glb')], `fetch ${slug}`);
    run('node', [path.join(ROOT, 'tripo_unpack.js'),
      path.join(MODELS, slug + '_meshopt.glb'), outGlb, '9000', '0.02'], `unpack ${slug}`);
  }
  console.log('\nall prompts processed');
}

(async () => {
  const deadline = Date.now() + WAIT_MIN * 60000;
  let announced = false;
  while (Date.now() < deadline) {
    if (await tcpAlive()) {
      if (!announced) {
        console.log(`proxy ${HOST}:${PORT} is listening`);
        announced = true;
      }
      if (await tripoThroughProxy()) {
        console.log('Tripo reachable through the proxy — starting pipeline');
        await runAll();
        process.exit(0);
      }
      console.log(`proxy up but Tripo unreachable, retrying (${Math.round((deadline - Date.now()) / 60000)} min left)`);
    } else if (!announced) {
      console.log(`waiting for proxy ${HOST}:${PORT} ...`);
    }
    await sleep(20000);
  }
  console.log('gave up: proxy never came back within the wait window');
  process.exit(2);
})();
