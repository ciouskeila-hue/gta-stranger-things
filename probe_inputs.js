(() => {
  const out = [];
  const walk = (root, path) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        const r = el.getBoundingClientRect();
        out.push({ path, tag: el.tagName, type: el.type, ph: el.placeholder,
                   w: Math.round(r.width), h: Math.round(r.height),
                   x: Math.round(r.x), y: Math.round(r.y),
                   hidden: el.type === 'hidden' });
      }
      if (el.shadowRoot) walk(el.shadowRoot, path + ' > #shadow(' + el.tagName + ')');
    }
  };
  walk(document, 'doc');
  const frames = [...document.querySelectorAll('iframe')].map(f => ({ src: f.src.slice(0, 80),
    w: Math.round(f.getBoundingClientRect().width) }));
  return { count: out.length, inputs: out, frames };
})()