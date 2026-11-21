import { connect, evaluate, sleep } from './cdp.mjs';

const c = await connect();
await c.send('Page.enable');
await c.send('Runtime.enable');
await c.send('Page.navigate', { url: 'http://127.0.0.1:8080/play.html' });
await sleep(4000);
const info = await evaluate(c.send, `(() => {
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl2');
  let gpu = 'n/a';
  try { const d = gl.getExtension('WEBGL_debug_renderer_info'); gpu = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown'; } catch(e) {}
  return { gpu, maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE), dpr: devicePixelRatio, size: [innerWidth, innerHeight] };
})()`);
console.log(JSON.stringify(info));
c.close();
process.exit(0);
