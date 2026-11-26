// 第三轮：render 是否被调用、调用的是哪个 renderer、画布像素
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.player && window.__lvl.player.ok)`, 120000);
  await T.sleep(8000);
  T.note({ a: await T.ev(`(() => { try {
    const L = window.__lvl, R = L.api.renderer; window.__rc = 0; window.__rs = null;
    const o = R.render.bind(R); R.render = (s, c) => { window.__rc++; window.__rs = [s.type, s.children.length, c.type, c.position.toArray().map(v=>+v.toFixed(1))]; o(s, c); };
    const cvs = [...document.querySelectorAll('canvas')].map(c => [c.width, c.height, c === R.domElement, getComputedStyle(c).display]);
    return { cvs, hasComposer: !!(L.composer || L.api.composer), pr: R.getPixelRatio() };
  } catch (x) { return { err: x.message }; } })()`) });
  await T.sleep(1500);
  T.note({ b: await T.ev(`(() => { try {
    const L = window.__lvl, R = L.api.renderer, gl = R.getContext();
    const px = new Uint8Array(4); gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return { rc: window.__rc, rs: window.__rs, px: [...px], lost: gl.isContextLost(), pres: gl.getContextAttributes().preserveDrawingBuffer, raf: L.paused, phase: L.phase, canMove: L.canMove, inCine: L.inCine };
  } catch (x) { return { err: x.message }; } })()`) });
  await T.shot('1');
};
