(() => {
  const want = (window.__WANT__ || '').trim();
  const vis = el => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const cands = [...document.querySelectorAll('button, a, div[role=button], span, li')]
    .filter(vis)
    .filter(el => (el.innerText || '').replace(/\s+/g, ' ').trim() === want);
  // prefer the smallest clickable ancestor
  const el = cands.sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height
                                 - b.getBoundingClientRect().width * b.getBoundingClientRect().height)[0];
  if (!el) {
    return { clicked: false, seen: [...document.querySelectorAll('button,a')].filter(vis)
      .map(e => (e.innerText || '').trim()).filter(Boolean).slice(0, 25) };
  }
  el.scrollIntoView({ block: 'center' });
  el.click();
  return { clicked: true, tag: el.tagName, text: (el.innerText || '').trim().slice(0, 40) };
})()